import { queueNotificationDeliveries } from "./delivery.js";

const uid = () => crypto.randomUUID();
const iso = (date = new Date()) => date.toISOString();
const dayKey = (date = new Date()) => date.toISOString().slice(0, 10);
const round = (value) => Math.round(value);
const daysBetween = (from, to) => Math.max(0, Math.floor((to.getTime() - from.getTime()) / 86400000));

/**
 * Cumulative monthly-rate target using the legacy penaltyFor proration formula.
 * Unlike the old daily job, apply only the delta beyond penaltyAmount already
 * booked; this avoids charging the full cumulative target again every day.
 */
export function calculatePenaltyDelta({ baseBalance, penaltyRate, daysOverdue, alreadyApplied = 0n }) {
  const balance = BigInt(baseBalance);
  const applied = BigInt(alreadyApplied);
  if (balance <= 0n || !Number.isFinite(Number(penaltyRate)) || penaltyRate <= 0 || daysOverdue <= 0) return 0n;
  const target = BigInt(round(Number(balance) * (Number(penaltyRate) / 100) * (daysOverdue / 30)));
  return target > applied ? target - applied : 0n;
}

async function notify(db, userId, title, message, type, loanId) {
  const notificationId = uid();
  await db.prepare(`INSERT INTO Notification (id,userId,title,message,type,read,loanId,createdAt)
    VALUES (?,?,?,?,?,0,?,?)`).bind(notificationId, userId, title, message, type, loanId, iso()).run();
  await queueNotificationDeliveries(db, notificationId, userId);
}

async function notifyAdmins(db, roles, title, message, type, loanId) {
  const placeholders=roles.map(()=>"?").join(",");
  const admins=await db.prepare(`SELECT id FROM User WHERE role IN (${placeholders}) AND status='ACTIVE'`).bind(...roles).all();
  for(const admin of admins.results??[]) await notify(db,admin.id,title,message,type,loanId);
}

async function claimReminder(db, scheduleId, userId, kind, sentOn) {
  try {
    const result=await db.prepare(`INSERT INTO ReminderLog (id,scheduleId,userId,kind,sentOn,createdAt)
      SELECT ?,?,?,?,?,? WHERE NOT EXISTS (
        SELECT 1 FROM ReminderLog WHERE scheduleId=? AND kind=? AND sentOn=?
      )`).bind(uid(),scheduleId,userId,kind,sentOn,iso(),scheduleId,kind,sentOn).run();
    return Number(result.meta?.changes??0)===1;
  } catch (error) {
    if (/UNIQUE constraint failed|SQLITE_CONSTRAINT/i.test(String(error?.message??error))) return false;
    throw error;
  }
}

export async function runReminderMaintenance(db, now = new Date(), reminderLeadDays = 3) {
  const today=dayKey(now),leadCutoff=new Date(now.getTime()+Math.max(0,Number(reminderLeadDays))*86400000);
  const due=await db.prepare(`SELECT s.*,l.loanNumber,l.clientId FROM LoanSchedule s
    JOIN Loan l ON l.id=s.loanId
    WHERE s.status IN ('UPCOMING','DUE','PARTIALLY_PAID','PAYMENT_UNDER_REVIEW')
      AND s.remainingBalance>0 AND l.status='ACTIVE'
      AND date(s.dueDate)>=date(?) AND date(s.dueDate)<=date(?)
    ORDER BY s.dueDate ASC`).bind(iso(now),iso(leadCutoff)).all();
  let remindersSent=0;
  for(const schedule of due.results??[]){
    const kind=String(schedule.dueDate).slice(0,10)===today?"DUE_TODAY":"PRE_DUE";
    if(!(await claimReminder(db,schedule.id,schedule.clientId,kind,today)))continue;
    await notify(db,schedule.clientId,
      kind==="DUE_TODAY"?`Payment due today for ${schedule.loanNumber}`:`Upcoming payment for ${schedule.loanNumber}`,
      `Installment #${schedule.installmentNumber} of RWF ${Number(schedule.remainingBalance).toLocaleString()} is due on ${new Date(schedule.dueDate).toDateString()}.`,
      "PAYMENT_DUE",schedule.loanId);
    remindersSent++;
  }
  const overdue=await db.prepare(`SELECT s.*,l.loanNumber,l.clientId FROM LoanSchedule s
    JOIN Loan l ON l.id=s.loanId WHERE s.status='OVERDUE' AND s.remainingBalance>0
    ORDER BY s.dueDate ASC`).all();
  let overdueNotices=0;
  for(const schedule of overdue.results??[]){
    if(!(await claimReminder(db,schedule.id,schedule.clientId,"OVERDUE",today)))continue;
    const days=daysBetween(new Date(schedule.dueDate),now);
    await notify(db,schedule.clientId,`Overdue payment on ${schedule.loanNumber}`,
      `Installment #${schedule.installmentNumber} was due on ${new Date(schedule.dueDate).toDateString()} and is still unpaid. RWF ${Number(schedule.remainingBalance).toLocaleString()} outstanding.`,
      "OVERDUE",schedule.loanId);
    await notifyAdmins(db,["LOAN_ADMIN"],`Client overdue on ${schedule.loanNumber}`,
      `Installment #${schedule.installmentNumber} is ${days} days overdue.`,"OVERDUE",schedule.loanId);
    overdueNotices++;
  }
  return {remindersSent,overdueNotices};
}

export async function runSuspensionMaintenance(db, now = new Date(), suspensionDays = 3) {
  const cutoff=new Date(now.getTime()-Math.max(1,Number(suspensionDays))*86400000).toISOString();
  const users=await db.prepare(`SELECT id FROM User WHERE role='CLIENT' AND firstLoginAt IS NULL
    AND createdAt<? AND status NOT IN ('SUSPENDED','LOCKED')`).bind(cutoff).all();
  let suspended=0;
  for(const user of users.results??[]){
    const stamp=iso(now);
    const result=await db.prepare(`UPDATE User SET status='SUSPENDED',suspendedAt=?,suspensionReason=?,updatedAt=?
      WHERE id=? AND role='CLIENT' AND firstLoginAt IS NULL AND status NOT IN ('SUSPENDED','LOCKED')`)
      .bind(stamp,"No first sign-in within "+suspensionDays+" days.",stamp,user.id).run();
    if(Number(result.meta?.changes??0)!==1)continue;
    await db.prepare("UPDATE Session SET revokedAt=?,revokeReason='NEVER_LOGGED_IN' WHERE userId=? AND revokedAt IS NULL")
      .bind(stamp,user.id).run();
    await db.prepare(`INSERT INTO SecurityEvent (id,userId,actorId,eventType,severity,resource,resourceId,createdAt)
      VALUES (?,?,'system','AUTO_SUSPENDED_NO_LOGIN','MEDIUM','User',?,?)`).bind(uid(),user.id,user.id,stamp).run();
    await notify(db,user.id,"Account suspended",
      "Your account was suspended because it was never signed into within "+suspensionDays+" days of creation. Contact support to reactivate it.","INFO",null);
    suspended++;
  }
  return {suspended};
}

export async function runAuditRetentionMaintenance(db, now = new Date()) {
  const policy=await db.prepare("SELECT auditLogRetentionDays FROM SecurityPolicy WHERE id='GLOBAL_POLICY'").first();
  const retentionDays=Math.max(1,Number(policy?.auditLogRetentionDays??365));
  const cutoff=new Date(now.getTime()-retentionDays*86400000).toISOString();
  const result=await db.prepare("DELETE FROM AuditLog WHERE createdAt<?").bind(cutoff).run();
  return {deleted:Number(result.meta?.changes??0),retentionDays};
}

/**
 * Hourly Cloudflare Cron maintenance. Financial writes use prepared D1
 * statements and a per-installment/per-day transaction idempotency key.
 */
export async function runFinancialMaintenance(db, now = new Date(), defaultAfterDays = 90) {
  if (!db?.prepare || !db?.batch) throw new Error("D1 binding is unavailable.");
  const today = dayKey(now);
  const candidates = await db.prepare(`SELECT s.*, l.clientId, l.loanNumber, l.penaltyRate, l.status AS loanStatus,
      l.outstandingBalance AS loanOutstanding, l.totalPenalties AS loanPenalties
    FROM LoanSchedule s JOIN Loan l ON l.id=s.loanId
    WHERE s.status IN ('DUE','UPCOMING','PARTIALLY_PAID','OVERDUE','PAYMENT_UNDER_REVIEW')
      AND s.dueDate < ? AND s.remainingBalance > 0 AND l.status IN ('ACTIVE','OVERDUE')
    ORDER BY s.dueDate ASC`).bind(iso(now)).all();

  let markedOverdue = 0, heldForReview = 0, penaltiesApplied = 0, defaulted = 0, completed = 0;
  for (const schedule of candidates.results ?? []) {
    const pending = await db.prepare(`SELECT id,paymentDate FROM PaymentSubmission
      WHERE scheduleId=? AND status IN ('PENDING_REVIEW','RESUBMITTED')
      ORDER BY createdAt DESC LIMIT 1`).bind(schedule.id).first();
    if (pending) {
      if (Date.parse(pending.paymentDate) <= Date.parse(schedule.dueDate) && schedule.status !== "PAYMENT_UNDER_REVIEW") {
        await db.prepare("UPDATE LoanSchedule SET status='PAYMENT_UNDER_REVIEW',updatedAt=? WHERE id=? AND status=?")
          .bind(iso(now), schedule.id, schedule.status).run();
        heldForReview++;
      }
      // Do not accrue or escalate while any evidence is awaiting human review.
      // If the evidence is rejected, the review route restores DUE/OVERDUE and
      // the next hourly pass resumes the overdue calculation.
      continue;
    }

    if (schedule.status !== "OVERDUE") {
      const changed = await db.prepare("UPDATE LoanSchedule SET status='OVERDUE',updatedAt=? WHERE id=? AND status=?")
        .bind(iso(now), schedule.id, schedule.status).run();
      if (Number(changed.meta?.changes ?? 0) === 1) markedOverdue++;
    }

    const days = daysBetween(new Date(schedule.dueDate), now);
    // Penalty is calculated on the non-penalty balance. penaltyAmount tracks
    // cumulative fees already applied to this installment.
    const currentPenalty = BigInt(schedule.penaltyAmount ?? 0);
    const baseBalance = BigInt(schedule.remainingBalance) - currentPenalty;
    const delta = calculatePenaltyDelta({
      baseBalance: baseBalance > 0n ? baseBalance : 0n,
      penaltyRate: Number(schedule.penaltyRate ?? 0),
      daysOverdue: days,
      alreadyApplied: currentPenalty,
    });
    if (delta <= 0n) continue;

    const key = `penalty:${schedule.id}:${today}`;
    const prior = await db.prepare("SELECT id FROM LoanTransaction WHERE idempotencyKey=? LIMIT 1").bind(key).first();
    if (prior) continue;
    const txId = uid(), stamp = iso(now);
    // The NOT NULL guard rows force the D1 batch to roll back if either
    // balance update loses its optimistic concurrency check.
    let results;
    try {
      results = await db.batch([
        db.prepare(`INSERT INTO LoanTransaction
          (id,loanId,scheduleId,type,amount,reference,reason,idempotencyKey,createdBy,createdAt)
          SELECT ?,?,?, 'PENALTY',?,?,?,?, 'system',?
          WHERE NOT EXISTS (SELECT 1 FROM LoanTransaction WHERE idempotencyKey=?)
            AND EXISTS (SELECT 1 FROM LoanSchedule WHERE id=? AND remainingBalance=? AND penaltyAmount=?)
        `).bind(txId,schedule.loanId,schedule.id,delta.toString(),`PEN-${schedule.id}-${today}`,
          `Late payment penalty for installment #${schedule.installmentNumber} (${days} days overdue)`,key,stamp,key,
          schedule.id,String(schedule.remainingBalance),String(schedule.penaltyAmount ?? 0)),
        db.prepare(`UPDATE LoanSchedule SET penaltyAmount=penaltyAmount+?,remainingBalance=remainingBalance+?,updatedAt=?
          WHERE id=? AND remainingBalance=? AND penaltyAmount=? AND EXISTS
          (SELECT 1 FROM LoanTransaction WHERE idempotencyKey=? AND id=?)
        `).bind(delta.toString(),delta.toString(),stamp,schedule.id,String(schedule.remainingBalance),
          String(schedule.penaltyAmount ?? 0),key,txId),
        db.prepare("INSERT INTO LoanTransaction (id,loanId,type,amount,createdBy,createdAt) SELECT ?,NULL,'PENALTY',0,'system',? WHERE changes()!=1")
          .bind(uid(),stamp),
        db.prepare(`UPDATE Loan SET outstandingBalance=outstandingBalance+?,totalPenalties=totalPenalties+?,updatedAt=?
          WHERE id=? AND EXISTS (SELECT 1 FROM LoanSchedule WHERE id=? AND updatedAt=?)
        `).bind(delta.toString(),delta.toString(),stamp,schedule.loanId,schedule.id,stamp),
        db.prepare("INSERT INTO LoanTransaction (id,loanId,type,amount,createdBy,createdAt) SELECT ?,NULL,'PENALTY',0,'system',? WHERE changes()!=1")
          .bind(uid(),stamp),
      ]);
    } catch (error) {
      if (String(error?.message ?? error).includes("NOT NULL constraint failed: LoanTransaction.loanId")) continue;
      throw error;
    }
    if (Number(results?.[0]?.meta?.changes ?? 0) === 1 &&
        Number(results?.[1]?.meta?.changes ?? 0) === 1 &&
        Number(results?.[3]?.meta?.changes ?? 0) === 1) {
      penaltiesApplied++;
      await notify(db,schedule.clientId,"Late payment penalty applied",
        `A penalty of RWF ${Number(delta).toLocaleString()} was added to ${schedule.loanNumber} installment #${schedule.installmentNumber} (${days} days overdue).`,
        "OVERDUE",schedule.loanId);
    }
  }

  const newlyOverdueLoans = await db.prepare(`SELECT id,clientId,loanNumber FROM Loan
    WHERE status='ACTIVE' AND EXISTS (SELECT 1 FROM LoanSchedule
      WHERE LoanSchedule.loanId=Loan.id AND LoanSchedule.status='OVERDUE')`).all();
  const activeAdmins = await db.prepare("SELECT id FROM User WHERE role='LOAN_ADMIN' AND status='ACTIVE'").all();
  for (const loan of newlyOverdueLoans.results ?? []) {
    const changed = await db.prepare("UPDATE Loan SET status='OVERDUE',updatedAt=? WHERE id=? AND status='ACTIVE'")
      .bind(iso(now),loan.id).run();
    if (Number(changed.meta?.changes ?? 0) !== 1) continue;
    for (const admin of activeAdmins.results ?? []) {
      await notify(db,admin.id,`Client overdue on ${loan.loanNumber}`,
        `Loan ${loan.loanNumber} has at least one overdue installment.`,"OVERDUE",loan.id);
    }
  }

  const defaultCutoff = new Date(now.getTime() - Number(defaultAfterDays) * 86400000).toISOString();
  const defaultCandidates = await db.prepare(`SELECT l.id,l.clientId,l.loanNumber,l.outstandingBalance,
      MIN(s.dueDate) AS oldestDue
    FROM Loan l JOIN LoanSchedule s ON s.loanId=l.id
    WHERE l.status IN ('ACTIVE','OVERDUE') AND l.outstandingBalance>0
      AND s.status='OVERDUE' AND s.dueDate < ?
    GROUP BY l.id,l.clientId,l.loanNumber,l.outstandingBalance`).bind(defaultCutoff).all();
  for (const loan of defaultCandidates.results ?? []) {
    const changed = await db.prepare(`UPDATE Loan SET status='DEFAULTED',defaultedAt=?,updatedAt=?
      WHERE id=? AND status IN ('ACTIVE','OVERDUE') AND outstandingBalance>0`)
      .bind(iso(now),iso(now),loan.id).run();
    if (Number(changed.meta?.changes ?? 0) !== 1) continue;
    defaulted++;
    await db.prepare(`INSERT INTO AuditLog (id,userId,actorId,action,category,severity,outcome,entityType,entityId,metadata,createdAt)
      VALUES (?,?,'system','LOAN_FLAGGED_DEFAULT','FINANCIAL','WARNING','SUCCESS','Loan',?,?,?)`)
      .bind(uid(),loan.clientId,loan.id,JSON.stringify({daysOverdue:daysBetween(new Date(loan.oldestDue),now)}),iso(now)).run();
    const days=daysBetween(new Date(loan.oldestDue),now);
    await notifyAdmins(db,["LOAN_ADMIN","SECURITY_ADMIN"],
      `${loan.loanNumber} is ${days} days overdue (defaulted)`,
      `Loan ${loan.loanNumber} has RWF ${Number(loan.outstandingBalance).toLocaleString()} outstanding; first missed installment was due ${new Date(loan.oldestDue).toDateString()}.`,
      "OVERDUE",loan.id);
    await notify(db,loan.clientId,"Loan flagged as defaulted",
      `Loan ${loan.loanNumber} is ${days} days past due and has been flagged as DEFAULTED. Contact support to arrange settlement.`,
      "OVERDUE",loan.id);
  }

  const settled = await db.prepare(`SELECT id,clientId,loanNumber FROM Loan
    WHERE status IN ('ACTIVE','OVERDUE') AND outstandingBalance<=0`).all();
  for (const loan of settled.results ?? []) {
    const changed = await db.prepare("UPDATE Loan SET status='COMPLETED',updatedAt=? WHERE id=? AND status IN ('ACTIVE','OVERDUE') AND outstandingBalance<=0")
      .bind(iso(now),loan.id).run();
    if (Number(changed.meta?.changes ?? 0) !== 1) continue;
    completed++;
    await notify(db,loan.clientId,"Loan completed",`Loan ${loan.loanNumber} is fully settled.`,"LOAN_COMPLETED",loan.id);
  }

  return { markedOverdue, heldForReview, penaltiesApplied, defaulted, completed, runDate: today };
}
