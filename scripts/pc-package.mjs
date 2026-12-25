// The ready-to-copy package for the pharmacy PC (Windows): npm run pc:package  →  server/package/yamam-pc/
// Everything it needs is inside, so the PC needs no Node, no build and no internet. .github/workflows/pc.yml zips, tests and publishes it.
// Node 22.18+ (reads src/pcGuide.ts directly).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { guideFile } from '../src/pcGuide.ts';

const PB = { v: '0.40.6', sha256: '33a2a1d255cadded77346fc7f5de37dca21ba4bad0d9cae0235a50b3b703d6d9' }; // from its checksums.txt; change both together
const out = 'server/package/yamam-pc';
if (!fs.existsSync('server/pb_public/index.html')) throw new Error('run "npm run server:build" first');
fs.rmSync('server/package', { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
for (const f of ['1-SETUP.bat', '2-START.bat', '3-AI.bat', '4-COPY-TO-USB.bat', 'tools', 'pb_migrations', 'pb_public']) fs.cpSync('server/' + f, path.join(out, f), { recursive: true });
for (const f of fs.readdirSync(out + '/tools')) { const p = `${out}/tools/${f}`; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/\r?\n/g, '\r\n')); }
fs.rmSync(out + '/pb_public/pc.json', { force: true });
fs.writeFileSync(out + '/INSTRUCTIONS-Arabic.html', guideFile(true)); fs.writeFileSync(out + '/INSTRUCTIONS-English.html', guideFile(false));

const zip = path.resolve('server/package/pocketbase.zip');
const res = await fetch(`https://github.com/pocketbase/pocketbase/releases/download/v${PB.v}/pocketbase_${PB.v}_windows_amd64.zip`);
if (!res.ok) throw new Error('PocketBase download: ' + res.status);
const buf = Buffer.from(await res.arrayBuffer());
if (createHash('sha256').update(buf).digest('hex') !== PB.sha256) throw new Error('PocketBase download is not the expected file');
fs.writeFileSync(zip, buf);
execFileSync('unzip', ['-q', '-o', zip, 'pocketbase.exe', 'LICENSE.md', '-d', out]);
fs.renameSync(out + '/LICENSE.md', out + '/tools/POCKETBASE-LICENSE.md'); fs.rmSync(zip);
execFileSync('zip', ['-q', '-r', 'yamam-pc.zip', 'yamam-pc'], { cwd: 'server/package' });
console.log('server/package/yamam-pc.zip', Math.round(fs.statSync('server/package/yamam-pc.zip').size / 1e6) + ' MB');
