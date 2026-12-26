import webpush from 'web-push';
import {ORIGIN, DAY, koreanDate, nextRun, validateSettings, validateSubscription, digest, notificationFor} from './core.mjs';

const reply = (body, status = 200) => Response.json(body, {status, headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}});
async function getId(request) {
  const token = request.headers.get('Authorization')?.replace(/^Bearer /, '') || '';
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('이 기기의 알림 인증 정보가 없습니다.');
  return digest(token);
}
export async function api(request, env) {
  const path = new URL(request.url).pathname;
  if (request.method === 'GET' && path === '/api/push/config') return reply({publicKey: env.VAPID_PUBLIC_KEY, enabled: env.PUSH_ENABLED === 'true'});
  if (env.PUSH_ENABLED !== 'true') return reply({error: '무료 운영 설정을 확인 중입니다. 잠시 후 다시 시도해 주세요.'}, 503);
  if (!['POST', 'DELETE'].includes(request.method)) return reply({error: 'Method not allowed'}, 405);
  if (request.headers.get('Origin') !== ORIGIN) return reply({error: '허용되지 않은 요청입니다.'}, 403);
  if (!request.headers.get('Content-Type')?.startsWith('application/json')) return reply({error: 'JSON required'}, 415);
  if (Number(request.headers.get('Content-Length')) > 4096) return reply({error: 'Request too large'}, 413);
  const raw = await request.text();
  if (raw.length > 4096) return reply({error: 'Request too large'}, 413);
  const body = JSON.parse(raw || '{}');
  const id = await getId(request);
  const now = Date.now();
  const current = await env.DB.prepare('SELECT * FROM subscriptions WHERE id = ?').bind(id).first();
  if (path === '/api/push/status') return reply(current ? {subscribed: true, time: current.time, weekdays: !!current.weekdays} : {subscribed: false});
  if (path === '/api/push/subscription' && request.method === 'DELETE') {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM subscriptions WHERE id = ?').bind(id),
      env.DB.prepare('DELETE FROM deliveries WHERE subscription_id = ?').bind(id)
    ]);
    return reply({ok: true});
  }
  if (path === '/api/push/subscription' && request.method === 'POST') {
    const settings = validateSettings(body);
    const sub = validateSubscription(body.subscription);
    // Validate the curve point as well as its encoding before persisting it.
    await crypto.subtle.importKey('raw', Uint8Array.from(atob(sub.keys.p256dh.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), {name: 'ECDH', namedCurve: 'P-256'}, false, []);
    const endpointHash = await digest(sub.endpoint);
    const owner = await env.DB.prepare('SELECT id FROM subscriptions WHERE endpoint_hash = ?').bind(endpointHash).first();
    if (owner && owner.id !== id) return reply({error: '이 브라우저의 기존 구독을 해제한 뒤 다시 신청해 주세요.'}, 409);
    const values = [id, endpointHash, JSON.stringify(sub), settings.time, +settings.weekdays, nextRun(settings.time, settings.weekdays, now), crypto.randomUUID(), now];
    const result = await env.DB.prepare(`INSERT INTO subscriptions (id, endpoint_hash, subscription, time, weekdays, next_at, revision, created_at)
      SELECT ?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM subscriptions) < 1000 OR EXISTS (SELECT 1 FROM subscriptions WHERE id = ?)
      ON CONFLICT(id) DO UPDATE SET endpoint_hash=excluded.endpoint_hash, subscription=excluded.subscription, time=excluded.time, weekdays=excluded.weekdays, next_at=excluded.next_at, revision=excluded.revision`).bind(...values, id).run();
    if (!result.meta.changes) return reply({error: '무료 운영을 위한 신청 한도(1,000기기)에 도달했습니다.'}, 503);
    return reply({ok: true, ...settings});
  }
  if (path === '/api/push/test') {
    if (!current) return reply({error: '알림 받기를 먼저 켜 주세요.'}, 404);
    const claimed = await env.DB.prepare('UPDATE subscriptions SET last_test_at = ? WHERE id = ? AND last_test_at < ?').bind(now, id, now - DAY).run();
    if (!claimed.meta.changes) return reply({error: '무료 운영을 위해 테스트 알림은 기기당 24시간에 한 번 보낼 수 있어요.'}, 429);
    const job = {id: crypto.randomUUID(), subscriptionId: id, revision: current.revision, date: koreanDate(now), notification: {title: '한국 밥상 · 알림 준비 완료', body: '테스트 알림이에요. 설정한 시간에 오늘의 급식을 알려드릴게요.', url: `${ORIGIN}/#notifications`, tag: 'meal-test'}};
    await createJobs(env, [job]);
    return reply({ok: true});
  }
  return reply({error: 'Not found'}, 404);
}
async function createJobs(env, jobs) {
  if (!jobs.length) return;
  // D1 Free allows 50 queries/invocation and 100 bind parameters/query.
  for (let i = 0; i < jobs.length; i += 20) {
    const group = jobs.slice(i, i + 20);
    await env.DB.prepare(`INSERT OR IGNORE INTO deliveries(id, subscription_id, revision, created_at) VALUES ${group.map(() => '(?,?,?,?)').join(',')}`).bind(...group.flatMap(job => [job.id, job.subscriptionId, job.revision, Date.now()])).run();
  }
  for (let i = 0; i < jobs.length; i += 100) await env.SEND_QUEUE.sendBatch(jobs.slice(i, i + 100).map(body => ({body, contentType: 'json'})));
}
export async function schedule(env, now = Date.now()) {
  if (env.PUSH_ENABLED !== 'true') return;
  if (new Date(now).getUTCHours() === 0 && new Date(now).getUTCMinutes() === 0) await env.DB.prepare('DELETE FROM deliveries WHERE created_at < ?').bind(now - 6 * DAY).run();
  const {results} = await env.DB.prepare('SELECT id, time, weekdays, next_at, revision FROM subscriptions WHERE next_at <= ? ORDER BY next_at LIMIT 200').bind(now).all();
  if (!results.length) return;
  const date = koreanDate(now);
  const response = await fetch(`${ORIGIN}/api/meals?date=${date.replaceAll('-', '')}`, {signal: AbortSignal.timeout(10000)});
  if (!response.ok) throw new Error('Meal API unavailable');
  const notification = notificationFor(await response.json(), date);
  const eligible = results.filter(row => koreanDate(row.next_at) === date && now - row.next_at < 2 * 3600000);
  if (notification) await createJobs(env, eligible.map(row => ({id: `${row.id}:${date}`, subscriptionId: row.id, revision: row.revision, date, notification})));
  for (let i = 0; i < results.length; i += 20) {
    const group = results.slice(i, i + 20);
    await env.DB.prepare(`UPDATE subscriptions SET next_at = CASE id ${group.map(() => 'WHEN ? THEN ?').join(' ')} ELSE next_at END WHERE ${group.map(() => '(id = ? AND revision = ? AND next_at = ?)').join(' OR ')}`)
      .bind(...group.flatMap(row => [row.id, nextRun(row.time, !!row.weekdays, now)]), ...group.flatMap(row => [row.id, row.revision, row.next_at])).run();
  }
}
export async function consume(message, env) {
  const job = message.body;
  if (env.PUSH_ENABLED !== 'true' || job.date !== koreanDate()) { message.ack(); return; }
  const sub = await env.DB.prepare('SELECT * FROM subscriptions WHERE id = ?').bind(job.subscriptionId).first();
  if (!sub || sub.revision !== job.revision) { message.ack(); return; }
  const now = Date.now();
  const claim = await env.DB.prepare("UPDATE deliveries SET status = 'sending', lease_until = ? WHERE id = ? AND status != 'sent' AND lease_until <= ?").bind(now + 60000, job.id, now).run();
  if (!claim.meta.changes) {
    const row = await env.DB.prepare('SELECT status FROM deliveries WHERE id = ?').bind(job.id).first();
    if (row?.status === 'sending') message.retry({delaySeconds: 65}); else message.ack();
    return;
  }
  try {
    const subscription = validateSubscription(JSON.parse(sub.subscription));
    const payload = webpush.generateRequestDetails(subscription, JSON.stringify(job.notification), {TTL: 3600, contentEncoding: 'aes128gcm', vapidDetails: {subject: 'mailto:hello@example.com', publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY}});
    const response = await fetch(subscription.endpoint, {...payload, redirect: 'manual', signal: AbortSignal.timeout(15000)});
    console.log('push_status', response.status);
    if ([404, 410].includes(response.status)) {
      await env.DB.batch([env.DB.prepare('DELETE FROM subscriptions WHERE id = ? AND revision = ?').bind(sub.id, sub.revision), env.DB.prepare('DELETE FROM deliveries WHERE subscription_id = ?').bind(sub.id)]);
    } else if (!response.ok) {
      throw new Error(`Push service ${response.status}`);
    }
    await env.DB.prepare("UPDATE deliveries SET status = 'sent', lease_until = 0 WHERE id = ?").bind(job.id).run();
    message.ack();
  } catch (error) {
    console.error('push_failed', error.name);
    await env.DB.prepare("UPDATE deliveries SET status = 'pending', lease_until = 0 WHERE id = ?").bind(job.id).run();
    message.retry({delaySeconds: 60});
  }
}
export default {
  async fetch(request, env) {
    try { return await api(request, env); }
    catch (error) {
      if (error instanceof SyntaxError || /시간|구독|푸시|인증/.test(error.message)) return reply({error: error.message}, 400);
      return reply({error: '알림 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'}, 503);
    }
  },
  async scheduled(event, env) { await schedule(env, event.scheduledTime); },
  async queue(batch, env) { for (const message of batch.messages) await consume(message, env); }
};
