import {mkdtemp, cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dest = await mkdtemp(join(tmpdir(), 'meal-release-'));
for (const file of ['index.html', 'img', 'notifications.js', 'notifications.css', 'sw.js', '_headers']) {
  await cp(new URL(`../${file}`, import.meta.url), join(dest, file), {recursive: true});
}
console.log(dest);
