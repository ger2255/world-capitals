// Writes the file list and a content-based version into service-worker.js.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const workerPath = `${root}/service-worker.js`;
const BLOCK = /\/\* generated:start \*\/[\s\S]*?\/\* generated:end \*\//;
const TEXT = /\.(html|css|js|json|svg)$/;

/** Every file the running game needs, except the service worker itself. */
export function appFiles() {
  const nested = ['css', 'js', 'data', 'assets'].flatMap((dir) =>
    readdirSync(`${root}/${dir}`, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.endsWith('.txt'))
      .map((entry) => `${entry.parentPath}/${entry.name}`.replaceAll('\\', '/').split(`/${dir}/`).pop())
      .map((path) => `${dir}/${path}`),
  );
  return ['index.html', 'manifest.json', ...nested].sort();
}

const lf = (text) => text.replaceAll('\r\n', '\n');
export const currentServiceWorker = () => lf(readFileSync(workerPath, 'utf8'));

export function renderedServiceWorker() {
  const files = appFiles();
  const worker = currentServiceWorker();
  const hash = createHash('sha256').update(worker.replace(BLOCK, ''));
  for (const file of files) {
    const content = readFileSync(`${root}/${file}`);
    hash.update(file).update(TEXT.test(file) ? lf(content.toString('utf8')) : content);
  }
  // './' instead of index.html: many hosts redirect index.html to the folder.
  const urls = files.map((file) => `  '${file === 'index.html' ? './' : file}',`).join('\n');
  const version = hash.digest('hex').slice(0, 12);
  return worker.replace(
    BLOCK,
    `/* generated:start */\nconst VERSION = '${version}';\nconst PRECACHE = [\n${urls}\n];\n/* generated:end */`,
  );
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  writeFileSync(workerPath, renderedServiceWorker());
  console.log(`service-worker.js updated: ${appFiles().length} files`);
}
