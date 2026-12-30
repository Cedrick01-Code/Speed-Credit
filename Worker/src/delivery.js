import { buildPushPayload } from "@block65/webcrypto-web-push";
const uid = () => crypto.randomUUID();
const nowIso = (date = new Date()) => date.toISOString();
const RETRY_MINUTES = [1, 5, 15, 60, 360];

export async function queueNotificationDeliveries(db, notificationId, userId) {
  const user = await db.prepare("SELECT email,phone FROM User WHERE id=?").bind(userId).first();
  if (!user) return { queued: 0 };
  const stamp = nowIso();
  const statements = [];
  if (user.email) statements.push(db.prepare(`INSERT INTO NotificationDelivery
    (id,notificationId,channel,target,provider,status,attempts,createdAt,nextAttemptAt)
    SELECT ?,?,'EMAIL',?,'email-http','QUEUED',0,?,?
    WHERE NOT EXISTS (SELECT 1 FROM NotificationDelivery WHERE notificationId=? AND channel='EMAIL' AND target=?)
  `).bind(uid(),notificationId,user.email,stamp,stamp,notificationId,user.email));
  if (user.phone) statements.push(db.prepare(`INSERT INTO NotificationDelivery
    (id,notificationId,channel,target,provider,status,attempts,createdAt,nextAttemptAt)
    SELECT ?,?,'WHATSAPP',?,'whatsapp-web-service','QUEUED',0,?,?
    WHERE NOT EXISTS (SELECT 1 FROM NotificationDelivery WHERE notificationId=? AND channel='WHATSAPP' AND target=?)
  `).bind(uid(),notificationId,user.phone,stamp,stamp,notificationId,user.phone));
  const subscriptions = await db.prepare("SELECT endpoint FROM PushSubscription WHERE userId=?").bind(userId).all();
  for (const sub of subscriptions.results ?? []) {
    statements.push(db.prepare(`INSERT OR IGNORE INTO NotificationDelivery
      (id,notificationId,channel,target,provider,status,attempts,createdAt,nextAttemptAt)
      VALUES (?,?,'PUSH',?,'web-push','QUEUED',0,?,?)`)
      .bind(uid(),notificationId,sub.endpoint,stamp,stamp));
  }
  if (statements.length) await db.batch(statements);
  return { queued: statements.length };
}

async function sendDelivery(env, delivery) {
  if (delivery.channel === "PUSH") {
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
      return { ok:false, provider:"web-push", error:"Browser push is not configured." };
    }
    if (!delivery.p256dh || !delivery.auth) {
      return { ok:false, provider:"web-push", error:"Push subscription keys are unavailable.", gone:true };
    }
    try {
      const subscription = {
        endpoint: delivery.target,
        expirationTime: null,
        keys: { p256dh: delivery.p256dh, auth: delivery.auth },
      };
      const init = await buildPushPayload({
        data: { title: delivery.title, body: delivery.message, url: "/" },
        options: { ttl: 86400, urgency: "high" },
      }, subscription, {
        subject: env.VAPID_SUBJECT,
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
      });
      const response = await fetch(delivery.target, init);
      if (response.status === 404 || response.status === 410) {
        return { ok:false, gone:true, provider:"web-push", error:"Push subscription expired or was removed." };
      }
      return { ok:response.ok, provider:"web-push", reference:null, error:response.ok?null:"Push service rejected the delivery." };
    } catch {
      return { ok:false, provider:"web-push", error:"Browser push delivery failed." };
    }
  }
  if (delivery.channel === "EMAIL") {
    if (!env.EMAIL_API_URL || !env.EMAIL_API_KEY || !env.EMAIL_FROM) return { ok:false, provider:"email-http", error:"Email gateway is not configured." };
    try {
      const response = await fetch(env.EMAIL_API_URL, {
        method:"POST",
        headers:{ authorization:"Bearer "+env.EMAIL_API_KEY, "content-type":"application/json", "Idempotency-Key":delivery.id },
        body:JSON.stringify({ from:env.EMAIL_FROM, to:delivery.target, subject:delivery.title, text:delivery.message }),
        signal:AbortSignal.timeout(12000),
      });
      const payload = await response.json().catch(()=>({}));
      return { ok:response.ok, provider:"email-http", reference:payload.id??payload.messageId??null, error:response.ok?null:"Email gateway rejected the delivery." };
    } catch { return { ok:false, provider:"email-http", error:"Email gateway is unavailable." }; }
  }
  if (delivery.channel === "WHATSAPP") {
    if (!env.WHATSAPP_SERVICE_URL || !env.WHATSAPP_SERVICE_SECRET) return { ok:false, provider:"whatsapp-web-service", error:"WhatsApp service is not configured." };
    try {
      const response = await fetch(env.WHATSAPP_SERVICE_URL.replace(/\/$/,"")+"/send-message", {
        method:"POST",
        headers:{ authorization:"Bearer "+env.WHATSAPP_SERVICE_SECRET, "content-type":"application/json" },
        body:JSON.stringify({ to:delivery.target, message:delivery.message, requestId:delivery.id }),
        signal:AbortSignal.timeout(12000),
      });
      const payload = await response.json().catch(()=>({}));
      return { ok:response.ok, provider:"whatsapp-web-service", reference:payload.data?.messageId??payload.messageId??null, error:response.ok?null:"WhatsApp provider rejected the delivery." };
    } catch { return { ok:false, provider:"whatsapp-web-service", error:"WhatsApp service is unavailable." }; }
  }
  return { ok:false, provider:delivery.provider??"unknown", error:"Unsupported notification channel." };
}

async function syncWhatsappStatuses(db, env, now) {
  if (!env.WHATSAPP_SERVICE_URL || !env.WHATSAPP_SERVICE_SECRET) return 0;
  const rows = await db.prepare(`SELECT id,providerRef,status,deliveredAt,readAt FROM NotificationDelivery
    WHERE channel='WHATSAPP' AND provider='whatsapp-web-service' AND status IN ('SENT','DELIVERED')
      AND providerRef IS NOT NULL ORDER BY sentAt DESC LIMIT 50`).all();
  let updated = 0;
  for (const row of rows.results??[]) {
    try {
      const response = await fetch(env.WHATSAPP_SERVICE_URL.replace(/\/$/,"")+"/message-status/"+encodeURIComponent(row.providerRef), {
        headers:{ authorization:"Bearer "+env.WHATSAPP_SERVICE_SECRET }, signal:AbortSignal.timeout(8000),
      });
      if (!response.ok) continue;
      const payload = await response.json().catch(()=>({}));
      const state = payload.data?.state??payload.state;
      if (state!=="DELIVERED" && state!=="READ") continue;
      const timestamp = payload.data?.updatedAt??payload.updatedAt??nowIso(now);
      const result = await db.prepare("UPDATE NotificationDelivery SET status=?,deliveredAt=?,readAt=? WHERE id=? AND status IN ('SENT','DELIVERED')")
        .bind(state,state==="DELIVERED"?(row.deliveredAt??timestamp):(row.deliveredAt??timestamp),state==="READ"?timestamp:row.readAt??null,row.id).run();
      if (Number(result.meta?.changes??0)===1) updated++;
    } catch { /* Preserve last known state and retry polling on a later run. */ }
  }
  return updated;
}

export async function processNotificationDeliveries(db, env, now = new Date(), batchSize = 25) {
  if (!db?.prepare || !db?.batch) throw new Error("D1 binding is unavailable.");
  const rows = await db.prepare(`SELECT d.*,n.title,n.message,ps.p256dh,ps.auth FROM NotificationDelivery d
    JOIN Notification n ON n.id=d.notificationId
    LEFT JOIN PushSubscription ps ON ps.endpoint=d.target AND d.channel='PUSH'
    WHERE d.status IN ('QUEUED','FAILED') AND d.attempts < 5
      AND (d.nextAttemptAt IS NULL OR d.nextAttemptAt <= ?)
    ORDER BY d.createdAt ASC LIMIT ?`).bind(nowIso(now),Math.min(100,Math.max(1,batchSize))).all();
  let sent=0,failed=0;
  for (const delivery of rows.results??[]) {
    if (delivery.channel === "PUSH" && (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT)) continue;
    const previousAttempts=Number(delivery.attempts??0),attempt=previousAttempts+1;
    // A short lease prevents overlapping Cron invocations from sending the
    // same delivery concurrently. A crashed attempt becomes eligible again.
    const leaseUntil=new Date(now.getTime()+15*60000).toISOString();
    const claimed=await db.prepare(`UPDATE NotificationDelivery SET nextAttemptAt=?,lastAttemptAt=?
      WHERE id=? AND status IN ('QUEUED','FAILED') AND attempts=?
        AND (nextAttemptAt IS NULL OR nextAttemptAt<=?)`)
      .bind(leaseUntil,nowIso(now),delivery.id,previousAttempts,nowIso(now)).run();
    if(Number(claimed.meta?.changes??0)!==1) continue;
    const result=await sendDelivery(env,delivery);
    const retryAt=result.ok||result.gone||attempt>=5?null:new Date(now.getTime()+RETRY_MINUTES[attempt-1]*60000).toISOString();
    const updated=await db.prepare(`UPDATE NotificationDelivery SET provider=?,status=?,attempts=?,error=?,providerRef=?,sentAt=?,lastAttemptAt=?,nextAttemptAt=?
      WHERE id=? AND status IN ('QUEUED','FAILED') AND attempts=? AND lastAttemptAt=?`)
      .bind(result.provider,result.ok?"SENT":"FAILED",result.gone?5:attempt,result.error,result.reference,result.ok?nowIso(now):delivery.sentAt??null,
        nowIso(now),retryAt,delivery.id,previousAttempts,nowIso(now)).run();
    if(Number(updated.meta?.changes??0)!==1) continue;
    if (result.gone && delivery.channel === "PUSH") {
      await db.prepare("DELETE FROM PushSubscription WHERE endpoint=?").bind(delivery.target).run();
    }
    if (result.ok) sent++; else failed++;
  }
  const statusUpdates=await syncWhatsappStatuses(db,env,now);
  return { scanned:(rows.results??[]).length,sent,failed,statusUpdates };
}
