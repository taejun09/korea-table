import {spawnSync} from 'node:child_process';
const result = spawnSync('npx', ['wrangler', ...process.argv.slice(2)], {stdio: 'inherit'});
process.exit(result.status ?? 1);
