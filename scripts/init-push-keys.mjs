import webpush from 'web-push';
import {spawnSync} from 'node:child_process';
const keys = webpush.generateVAPIDKeys();
// First deployment only. Do not rerun: replacing VAPID keys invalidates subscriptions.
const result = spawnSync(process.execPath, ['scripts/cf.mjs','secret','bulk','--config','push/wrangler.jsonc'], {
  input: JSON.stringify({VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey}),
  encoding:'utf8'
});
console.log(result.stdout); console.error(result.stderr); process.exit(result.status ?? 1);
