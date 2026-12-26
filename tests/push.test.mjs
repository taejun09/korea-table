import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createECDH, randomBytes} from 'node:crypto';
import webpush from 'web-push';
import worker, {api, schedule, consume} from '../push/worker.mjs';
import {ORIGIN, DAY, koreanDate, nextRun, validateSettings, validateSubscription, notificationFor, digest} from '../push/core.mjs';

class DB {
  count = 0;
  constructor() { this.db = new DatabaseSync(':memory:'); this.db.exec(readFileSync(new URL('../push/schema.sql', import.meta.url), 'utf8')); }
  prepare(sql) {
    const parent = this;
    return {args: [], bind(...args) { this.args = args; assert.ok(args.length <= 100); return this; },
      async first() { parent.count++; return parent.db.prepare(sql).get(...this.args) || null; },
      async all() { parent.count++; return {results: parent.db.prepare(sql).all(...this.args)}; },
      async run() { parent.count++; const result = parent.db.prepare(sql).run(...this.args); return {meta: {changes: Number(result.changes)}}; }
    };
  }
  async batch(statements) { const out=[]; for (const s of statements) out.push(await s.run()); return out; }
}
function subscription(suffix = 'test') {
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
  return {endpoint: `https://fcm.googleapis.com/fcm/send/${suffix}`, keys: {p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url')}};
}
function setup() {
  const jobs=[];
  return {DB: new DB(), PUSH_ENABLED:'true', ...Object.fromEntries(Object.entries(webpush.generateVAPIDKeys()).map(([k,v])=>[k === 'publicKey' ? 'VAPID_PUBLIC_KEY':'VAPID_PRIVATE_KEY',v])), SEND_QUEUE:{async sendBatch(messages) { jobs.push(...messages.map(m=>m.body)); }}, jobs};
}
const token = randomBytes(32).toString('base64url');
const request = (path, body = {}, method = 'POST', auth = token) => new Request(`${ORIGIN}/api/push/${path}`, {method, headers:{Origin:ORIGIN,'Content-Type':'application/json',Authorization:`Bearer ${auth}`},body:JSON.stringify(body)});
const mealData = {mealServiceDietInfo:[{}, {row:[{MMEAL_SC_CODE:'2',MMEAL_SC_NM:'중식',DDISH_NM:'밥(1.2)<br/>국<br/>김치'}]}]};

test('KST date, next minute, day rollover and weekend skipping',()=>{
  assert.equal(koreanDate(Date.parse('2026-09-03T15:00:00Z')), '2026-09-04');
  assert.equal(new Date(nextRun('07:30',true,Date.parse('2026-09-04T00:00:00Z'))).toISOString(),'2026-09-06T22:30:00.000Z');
  assert.equal(new Date(nextRun('07:30',false,Date.parse('2026-09-04T00:00:00Z'))).toISOString(),'2026-09-04T22:30:00.000Z');
  assert.throws(()=>validateSettings({time:'25:00',weekdays:true}));
  assert.throws(()=>validateSettings({time:'07:30',weekdays:'yes'}));
});
test('subscription URL allowlist prevents SSRF and rejects corrupt keys',()=>{
  const sub = subscription();
  assert.equal(validateSubscription(sub).endpoint, sub.endpoint);
  for(const endpoint of ['https://127.0.0.1','http://fcm.googleapis.com/x','https://fcm.googleapis.com.evil.com/x','https://evil.com','https://fcm.googleapis.com:8443/x']) assert.throws(()=>validateSubscription({...sub,endpoint}));
  assert.throws(()=>validateSubscription({...sub,keys:{auth:'x',p256dh:'x'}}));
});
test('menu summary distinguishes no-meal days from upstream errors',()=>{
  assert.match(notificationFor(mealData,'2026-09-03').body,/밥 · 국 · 김치/);
  assert.equal(notificationFor({RESULT:{CODE:'INFO-200'}},'2026-09-03'),null);
  assert.throws(()=>notificationFor({RESULT:{CODE:'ERROR-300'}},'2026-09-03'));
});
test('anonymous subscribe, reload, update, ownership, test throttle and delete',async()=>{
  const env=setup(); const sub=subscription();
  assert.equal((await api(request('subscription',{subscription:sub,time:'07:30',weekdays:true}),env)).status,200);
  const state=await (await api(request('status'),env)).json(); assert.equal(state.subscribed,true); assert.equal(state.time,'07:30');
  assert.equal((await api(request('subscription',{subscription:sub,time:'08:10',weekdays:false}),env)).status,200);
  assert.equal((await api(request('subscription',{subscription:sub,time:'08:10',weekdays:false},'POST',randomBytes(32).toString('base64url')),env)).status,409);
  assert.equal((await api(request('test'),env)).status,200); assert.equal(env.jobs.length,1);
  assert.equal((await api(request('test'),env)).status,429);
  assert.equal((await api(request('subscription',{},'DELETE'),env)).status,200);
  assert.equal((await (await api(request('status'),env)).json()).subscribed,false);
  assert.equal(env.DB.db.prepare('SELECT COUNT(*) AS n FROM deliveries').get().n,0);
});
test('cross origin, missing auth and kill switch fail closed',async()=>{
  const env=setup(); const r=request('status'); r.headers.set('Origin','https://evil.com');
  assert.equal((await api(r,env)).status,403);
  assert.equal((await worker.fetch(request('status',{},'POST','invalid'),env)).status,400);
  env.PUSH_ENABLED='false'; assert.equal((await api(request('status'),env)).status,503);
});
test('scheduler batches 200 users within free D1 query limits and suppresses duplicate jobs',async()=>{
  const env=setup(); const now=Date.parse('2026-09-03T22:30:00Z'); const sub=subscription();
  for(let i=0;i<200;i++) env.DB.db.prepare('INSERT INTO subscriptions VALUES(?,?,?,?,?,?,?,?,?)').run(`id${i}`,`ep${i}`,JSON.stringify(sub),'07:30',1,now,`rev${i}`,now,0);
  const original=globalThis.fetch;globalThis.fetch=async()=>Response.json(mealData);
  try { await schedule(env,now); assert.equal(env.jobs.length,200); assert.ok(env.DB.count<=50); await schedule(env,now);assert.equal(env.jobs.length,200); }
  finally { globalThis.fetch=original; }
});
test('no meal skips delivery, upstream failure leaves schedule retryable',async()=>{
  const env=setup(); const now=Date.now(); await api(request('subscription',{subscription:subscription(),time:'07:30',weekdays:true}),env);
  env.DB.db.prepare('UPDATE subscriptions SET next_at=?').run(now);
  const original=globalThis.fetch;globalThis.fetch=async()=>Response.json({RESULT:{CODE:'ERROR-300'}});
  try {
    await assert.rejects(schedule(env,now)); assert.equal(env.DB.db.prepare('SELECT next_at FROM subscriptions').get().next_at,now);
    globalThis.fetch=async()=>Response.json({RESULT:{CODE:'INFO-200'}}); await schedule(env,now);assert.equal(env.jobs.length,0);assert.ok(env.DB.db.prepare('SELECT next_at FROM subscriptions').get().next_at>now);
  } finally {globalThis.fetch=original;}
});
test('push is aes128gcm, sent once, and queued jobs stop after unsubscribe',async()=>{
  const env=setup(); await api(request('subscription',{subscription:subscription(),time:'07:30',weekdays:true}),env); await api(request('test'),env);
  let sends=0,acks=0;const original=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{sends++;assert.equal(options.headers['Content-Encoding'] || options.headers['content-encoding'],'aes128gcm');assert.equal(options.redirect,'manual');return new Response(null,{status:201});};
  const message={body:env.jobs[0],ack(){acks++;},retry(){assert.fail('unexpected retry');}};
  try { await consume(message,env);await consume(message,env);assert.equal(sends,1);assert.equal(acks,2);await api(request('subscription',{},'DELETE'),env);await consume(message,env);assert.equal(sends,1); }
  finally {globalThis.fetch=original;}
});
test('expired push subscription is removed and transient failures retry',async()=>{
  const env=setup(); await api(request('subscription',{subscription:subscription(),time:'07:30',weekdays:true}),env); await api(request('test'),env);
  const original=globalThis.fetch;let retries=0;let acks=0;const message={body:env.jobs[0],ack(){acks++;},retry(){retries++;}};
  try { globalThis.fetch=async()=>new Response(null,{status:503});await consume(message,env);assert.equal(retries,1);globalThis.fetch=async()=>new Response(null,{status:410});await consume(message,env);assert.equal(acks,1);assert.equal(env.DB.db.prepare('SELECT COUNT(*) AS n FROM subscriptions').get().n,0); }
  finally {globalThis.fetch=original;}
});
