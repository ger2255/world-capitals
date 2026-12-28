// Copies only what a web host needs into dist/.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { appFiles, renderedServiceWorker } from './update-precache.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const licences = ['assets/flags/LICENSE.txt', 'assets/fonts/LICENSE.txt'];
rmSync(`${root}/dist`, { recursive: true, force: true });
for (const file of [...appFiles(), ...licences]) {
  mkdirSync(dirname(`${root}/dist/${file}`), { recursive: true });
  cpSync(`${root}/${file}`, `${root}/dist/${file}`);
}
writeFileSync(`${root}/service-worker.js`, renderedServiceWorker());
cpSync(`${root}/service-worker.js`, `${root}/dist/service-worker.js`);
console.log('dist/ is ready to upload');
