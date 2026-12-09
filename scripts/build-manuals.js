// docs/MANUAL.en.md and docs/MANUAL.de.md -> docs/MANUAL.en.pdf and docs/MANUAL.de.pdf (README "Manual").
// Markdown -> HTML with `marked`, HTML -> PDF with the Edge or Chrome that is on the machine (headless, no extra tool).
// The relay offers the PDFs next to AuroraAgent.exe (broker.js /manual/<lang>, scripts/pack-relay.js copies them).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { marked } = require('marked');

const ROOT = path.join(__dirname, '..');
const BROWSERS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];
const browser = process.env.BROWSER_EXE || BROWSERS.find((b) => fs.existsSync(b));
if (!browser) throw new Error('Kein Edge/Chrome gefunden - BROWSER_EXE auf die Programmdatei setzen.');

const CSS = `@page{size:A4;margin:18mm 16mm}
body{font:10.5pt/1.5 "Segoe UI",Arial,sans-serif;color:#1c2024}
h1{font-size:20pt;margin:0 0 .4em;border-bottom:2px solid #0f6d84;padding-bottom:.2em}
h2{font-size:13.5pt;margin:1.4em 0 .4em;color:#0f6d84;break-after:avoid}
code{font:9.5pt Consolas,monospace;background:#f0f0f3;padding:0 .25em}
blockquote{margin:.8em 0;padding:.3em .9em;border-left:3px solid #0f6d84;background:#f0f0f3}
table{border-collapse:collapse;width:100%;margin:.8em 0}th,td{border:1px solid #cdced6;padding:.3em .55em;text-align:left;vertical-align:top}th{background:#f0f0f3}
li{margin:.15em 0}a{color:#0f6d84}`;

for (const lang of ['en', 'de']) {
  const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><style>${CSS}</style><body>${marked.parse(fs.readFileSync(path.join(ROOT, 'docs', `MANUAL.${lang}.md`), 'utf8'))}</body></html>`;
  const tmp = path.join(os.tmpdir(), `manual-${lang}.html`);
  fs.writeFileSync(tmp, html);
  const out = path.join(ROOT, 'docs', `MANUAL.${lang}.pdf`);
  // an own profile folder: an Edge that is already running would swallow the call without writing the file
  const profile = path.join(os.tmpdir(), 'manuals-browser');
  execFileSync(browser, ['--headless=new', '--disable-gpu', '--no-pdf-header-footer', `--user-data-dir=${profile}`, `--print-to-pdf=${out}`, `file:///${tmp.replace(/\\/g, '/')}`], { stdio: 'ignore' });
  // the browser's process can end before the file is complete: wait until it is there and stops growing
  let last = -1;
  for (let i = 0; i < 100; i += 1) {
    const size = fs.existsSync(out) ? fs.statSync(out).size : 0;
    if (size > 0 && size === last) break;
    last = size;
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
  }
  fs.rmSync(tmp);
  fs.rmSync(profile, { recursive: true, force: true });
  console.log(`[manuals] ${path.relative(ROOT, out)} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
}
