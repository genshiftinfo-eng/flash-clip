import {
  copyFileSync,
  writeFileSync,
  readFileSync,
  mkdirSync,
  rmSync,
  renameSync,
  statSync,
  existsSync,
  cpSync,
  linkSync,
} from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
const dir = 'dist/prepare'
rmSync(dir, { recursive: true, force: true })
mkdirSync(dir, { recursive: true })
const files = [
  [
    'Flash-Clip.zip',
    'Complete bundle',
    'Studio, Chrome extension, source code, instructions and example video.',
  ],
  [
    'flash-clip-chrome.zip',
    'Chrome extension',
    'Extract the ZIP. In chrome://extensions enable Developer mode and load the extracted folder.',
  ],
  [
    'flash-clip-web.zip',
    'Studio for the web',
    'Ready to run. Extract and run node scripts/serve.mjs inside the folder with Node.js 22.14 or later.',
  ],
  [
    'flash-clip-source.zip',
    'Source code',
    'TypeScript workspace, pinned dependencies, tests and build instructions.',
  ],
  ['Lunar-Orbit.mp4', 'Sample export', 'A vertical MP4 rendered in Flash Clip.'],
].filter(([name], i) => !i || existsSync('dist/' + name))
const stage = 'dist/complete'
rmSync(stage, { recursive: true, force: true })
mkdirSync(stage, { recursive: true })
const bundle = stage + '/Flash Clip'
mkdirSync(bundle)
copyFileSync('documentation/real-sites.md', bundle + '/Real website tests.txt')
copyFileSync('documentation/contest-demo.md', bundle + '/Contest walkthrough.txt')
copyFileSync('documentation/spec-audit.md', bundle + '/Specification audit.txt')
copyFileSync('documentation/spec-audit.md', dir + '/spec-audit.txt')
cpSync('dist/chrome', bundle + '/Chrome', { recursive: true })
for (const [name] of files.slice(2)) linkSync('dist/' + name, bundle + '/' + name)
writeFileSync(
  bundle + '/START HERE.txt',
  `FLASH CLIP 0.4.0\n\nSee Contest walkthrough.txt for the local demonstration.\n\n1. Extract the entire Flash Clip folder. Keep it on disk.\n2. In Chrome open chrome://extensions and enable Developer mode.\n3. Click Load unpacked and select the Chrome folder alongside this file.\n4. Pin Flash Clip and choose Open Studio. This copy of Studio runs inside the extension.\n\nTo use Studio without an extension, extract flash-clip-web.zip and read README.md. Source code is supplied separately in flash-clip-source.zip.\n\nOnly save media you are authorized to use.\n`,
)
execFileSync('zip', ['-qr', '-3', resolve(dir, 'Flash-Clip.zip'), 'Flash Clip'], { cwd: stage })
execFileSync('unzip', ['-tq', dir + '/Flash-Clip.zip'])
rmSync(stage, { recursive: true })
const meta = files.map(([name, title, description], i) => {
  if (i) copyFileSync('dist/' + name, dir + '/' + name)
  const size = statSync(dir + '/' + name).size
  const sha = createHash('sha256')
    .update(readFileSync(dir + '/' + name))
    .digest('hex')
  return { name, title, description, size, sha }
})
writeFileSync(dir + '/SHA256SUMS.txt', meta.map((f) => f.sha + '  ' + f.name + '\n').join(''))
writeFileSync(
  dir + '/index.html',
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Downloads · Flash Clip</title>
<style>*{box-sizing:border-box}body{background:#0a0a0a;color:#fafafa;font:15px/1.5 system-ui;margin:0}main{width:min(760px,91vw);margin:clamp(25px,6vh,80px) auto}a{color:inherit}header,article,.buttons{display:flex;align-items:center;justify-content:space-between;gap:16px}header b,header a{display:inline-flex;align-items:center;gap:7px}header b{font-size:21px;letter-spacing:-1px}header a,.retry{font-size:13px;color:#c5c5c5}h1{font-size:clamp(26px,6vw,42px);letter-spacing:-1.5px;margin:40px 0 8px}h2{font-size:17px;letter-spacing:-.35px;margin:0}p{color:#aaa;margin:6px 0;font-size:14px}.items{margin:28px 0 15px}article{padding:23px 2px;border-bottom:1px solid #303030}article:first-child{border-radius:14px;background:#191919;padding:22px;border:1px solid #373737}.buttons{flex-shrink:0;gap:6px;flex-direction:column}.choose{color:#fff;border:1px solid #4a4a4a!important;border-radius:7px;padding:7px 19px}.choose:disabled{opacity:.45}button,.direct{font:600 13px system-ui;cursor:pointer;white-space:nowrap;background:none;border:0}a:focus-visible,button:focus-visible{outline:2px solid white;outline-offset:4px}button:enabled:hover,a:hover{opacity:.8}.direct{background:#f5f5f5;color:#101010;padding:11px 18px;border-radius:8px;text-decoration:none}.retry{font-weight:450;padding:6px 9px;text-decoration:underline;text-underline-offset:3px}.retry:disabled{opacity:.7}output{display:block;font-size:13px}.save{display:inline-block;color:white;font-weight:600;padding:6px 0}footer{font-size:12px;color:#aaa}@media(max-width:570px){article{display:block}.buttons{align-items:start;margin-top:12px;flex-direction:row;align-items:center;justify-content:start;flex-wrap:wrap}article:first-child{padding:18px}}</style>
<main><header><b><svg viewBox="0 0 34 34" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12 1H33L22 12H11L8 16H24L5 34L10 21H0L12 1Z"/></svg>Flash Clip</b><a href="/">Open Studio <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16"><path stroke="currentColor" stroke-width="1.5" d="M3 13 13 3M4 3H13V12" fill="none"/></svg></a></header><h1>Downloads</h1><p>Flash Clip 0.4.0 · Release candidate</p>
<p>Open this page in your computer’s browser. In desktop Chrome, use <b>Save as…</b> to choose a local folder. If a download stalls, choose <b>Transfer in parts</b> to retry in small chunks and verify the file before saving it.</p>
<div class="items">${meta.map((f) => '<article><div><h2>' + f.title + '</h2><p>' + f.description + '</p><output aria-live="polite"></output></div><div class="buttons"><a class="direct" href="/downloads/' + f.name + '" download>↓ Download ' + (f.size / 1048576).toFixed(1) + ' MB</a><button class="retry" data-size="' + f.size + '" data-sha="' + f.sha + '">Transfer in parts</button></div></article>').join('')}</div>
<footer><a href="/downloads/spec-audit.txt">Specification audit</a> · <a href="/downloads/SHA256SUMS.txt">SHA-256 checksums</a> · Use a desktop browser signed in to the same ChatGPT account.</footer></main>
<script>${readFileSync('scripts/parts.js', 'utf8')}</script></html>`,
)
const live = 'dist/delivery',
  old = 'dist/delivery-old'
rmSync(old, { recursive: true, force: true })
if (existsSync(live)) renameSync(live, old)
renameSync(dir, live)
rmSync(old, { recursive: true, force: true })
console.log(
  'Downloads prepared',
  meta.map((f) => f.name),
)
