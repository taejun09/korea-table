import {randomBytes, createECDH} from 'node:crypto';
import assert from 'node:assert/strict';
const base = process.argv[2] || 'https://meal-push.example.workers.dev';
const token = randomBytes(32).toString('base64url');
const ecdh=createECDH('prime256v1');ecdh.generateKeys();
const subscription={endpoint:`https://fcm.googleapis.com/fcm/send/meal-smoke-${crypto.randomUUID()}`,keys:{p256dh:ecdh.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
const call=async(path,body={},method='POST')=>{
  const response=await fetch(`${base}/api/push/${path}`,{method,headers:{Origin:'https://meal.example.com','Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify(body)});
  const data=await response.json();console.log(path, response.status, JSON.stringify(data));return {response,data};
};
try {
  assert.equal((await call('subscription',{subscription,time:'07:30',weekdays:true})).response.status,200);
  assert.equal((await call('status')).data.subscribed,true);
  assert.equal((await call('subscription',{subscription,time:'08:00',weekdays:false})).response.status,200);
  assert.equal((await call('test')).response.status,200);
  assert.equal((await call('test')).response.status,429);
  await new Promise(resolve=>setTimeout(resolve,6000));
  await call('status');
} finally {
  await call('subscription',{},'DELETE');
  assert.equal((await call('status')).data.subscribed,false);
}
