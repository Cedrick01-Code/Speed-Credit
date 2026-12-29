/**
 * Pure integer-RWF allocation helpers shared by repayment adjustments and tests.
 * Existing loan-interest and installment-generation formulas are intentionally untouched.
 */
export function planScheduleAdjustment(schedules, amount, type) {
  const requested = BigInt(amount);
  if (requested <= 0n) throw new Error("Adjustment amount must be positive.");
  if (type !== "ADJUSTMENT" && type !== "REVERSAL") throw new Error("Unsupported adjustment type.");
  const ordered = [...schedules].sort((a, b) => {
    const date = String(a.dueDate).localeCompare(String(b.dueDate));
    const number = Number(a.installmentNumber) - Number(b.installmentNumber);
    return type === "REVERSAL" ? -(date || number) : date || number;
  });
  let left = requested;
  const allocations = [];
  for (const schedule of ordered) {
    const capacity = BigInt(type === "REVERSAL" ? schedule.amountPaid : schedule.remainingBalance);
    if (capacity <= 0n) continue;
    const applied = left < capacity ? left : capacity;
    allocations.push({ schedule, applied });
    left -= applied;
    if (left === 0n) break;
  }
  if (left > 0n) throw new Error(type === "REVERSAL"
    ? "Reversal exceeds the amount actually allocated to installments."
    : "Adjustment exceeds the remaining scheduled balance.");
  return allocations;
}

export function calculateScheduleAdjustment(schedule, applied, type, timestamp, nowMs = Date.now()) {
  const amount = BigInt(applied);
  const oldPaid = BigInt(schedule.amountPaid);
  const oldRemaining = BigInt(schedule.remainingBalance);
  if (amount <= 0n) throw new Error("Adjustment allocation must be positive.");
  if (type === "REVERSAL" && amount > oldPaid) throw new Error("Reversal exceeds installment payments.");
  if (type === "ADJUSTMENT" && amount > oldRemaining) throw new Error("Adjustment exceeds installment balance.");
  const amountPaid = type === "REVERSAL" ? oldPaid - amount : oldPaid + amount;
  const remainingBalance = type === "REVERSAL" ? oldRemaining + amount : oldRemaining - amount;
  const status = remainingBalance === 0n ? "PAID" : amountPaid > 0n ? "PARTIALLY_PAID"
    : Date.parse(schedule.dueDate) < nowMs ? "OVERDUE" : "DUE";
  return { amountPaid, remainingBalance, status, paidAt: remainingBalance === 0n ? timestamp : null };
}

/** Read-only reconciliation of loan totals, installment totals and posted ledger. */
export async function getLoanFinancialReconciliation(db, loanId) {
  const loan = await db.prepare("SELECT id,principalAmount,totalInterest,totalPenalties,totalPaid,outstandingBalance FROM Loan WHERE id=?").bind(loanId).first();
  if (!loan) return null;
  const schedule = await db.prepare(`SELECT
      COALESCE(SUM(principalAmount),0) AS principal,
      COALESCE(SUM(interestAmount),0) AS interest,
      COALESCE(SUM(penaltyAmount),0) AS penalties,
      COALESCE(SUM(amountPaid),0) AS paid,
      COALESCE(SUM(remainingBalance),0) AS outstanding
    FROM LoanSchedule WHERE loanId=?`).bind(loanId).first();
  const ledger = await db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN type IN ('REPAYMENT','ADJUSTMENT') THEN amount WHEN type='REVERSAL' THEN -amount ELSE 0 END),0) AS netPaid,
      COALESCE(SUM(CASE WHEN type='PENALTY' THEN amount ELSE 0 END),0) AS penalties
    FROM LoanTransaction WHERE loanId=?`).bind(loanId).first();
  const checks = {
    principal: BigInt(loan.principalAmount) === BigInt(schedule?.principal ?? 0),
    interest: BigInt(loan.totalInterest) === BigInt(schedule?.interest ?? 0),
    penalties: BigInt(loan.totalPenalties) === BigInt(schedule?.penalties ?? 0) && BigInt(loan.totalPenalties) === BigInt(ledger?.penalties ?? 0),
    paid: BigInt(loan.totalPaid) === BigInt(schedule?.paid ?? 0) && BigInt(loan.totalPaid) === BigInt(ledger?.netPaid ?? 0),
    outstanding: BigInt(loan.outstandingBalance) === BigInt(schedule?.outstanding ?? 0),
  };
  const serialize = (value) => Number(value ?? 0);
  return {
    loanId,
    consistent: Object.values(checks).every(Boolean),
    checks,
    loan: { principal: serialize(loan.principalAmount), interest: serialize(loan.totalInterest), penalties: serialize(loan.totalPenalties), paid: serialize(loan.totalPaid), outstanding: serialize(loan.outstandingBalance) },
    schedules: { principal: serialize(schedule?.principal), interest: serialize(schedule?.interest), penalties: serialize(schedule?.penalties), paid: serialize(schedule?.paid), outstanding: serialize(schedule?.outstanding) },
    ledger: { netPaid: serialize(ledger?.netPaid), penalties: serialize(ledger?.penalties) },
  };
}
