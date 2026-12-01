import { mkdir, readFile, writeFile } from 'node:fs/promises';
const here = new URL('./', import.meta.url);
const source = await readFile(new URL('index.js', here), 'utf8');
const activities = (await readFile(new URL('activities.js', here), 'utf8')).replace(/^export /gm, '');
const html = await readFile(new URL('../dist/index.html', here), 'utf8');
const bundlingPoint = "import { gameHtml } from './game-html.js';";
if (!source.includes(bundlingPoint) || !html.includes('Online free roam')) {
  throw new Error('Missing Palm Runner Worker HTML entry');
}
const out = new URL('../dist/server/', here);
await mkdir(out, { recursive: true });
await writeFile(new URL('index.js', out), source.replace(bundlingPoint, () => 'const gameHtml = '+JSON.stringify(html)+';').replace("import { roomActivity } from './activities.js';", () => activities));
