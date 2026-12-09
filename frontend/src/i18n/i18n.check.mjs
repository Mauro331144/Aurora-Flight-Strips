// `node frontend/src/i18n/i18n.check.mjs` - the translator, the German dictionary, and that every t('...') of the
// source has its German text. Not imported by the app, so it never reaches the bundle.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTranslator } from './index.js';
import { DE } from './de.js';

// --- the translator ---
const dict = { Runway: 'Bahn', 'Wind {dir}/{kt} kt': 'Wind {dir}/{kt} kt (DE)', Odd: 'constructor' };
const en = createTranslator('en', dict);
const de = createTranslator('de', dict);
assert.equal(en('Runway'), 'Runway', 'English: the text as written');
assert.equal(de('Runway'), 'Bahn');
assert.equal(de('Not translated yet'), 'Not translated yet', 'a missing text shows in English');
assert.equal(de('constructor'), 'constructor', 'the dictionary is no prototype lookup');
assert.equal(de('toString'), 'toString');
assert.equal(en('Wind {dir}/{kt} kt', { dir: 250, kt: 12 }), 'Wind 250/12 kt');
assert.equal(de('Wind {dir}/{kt} kt', { dir: 250, kt: 12 }), 'Wind 250/12 kt (DE)');
assert.equal(en('{a} and {b}', { a: 1 }), '1 and {b}', 'a value that is not given leaves its placeholder');
assert.equal(en('{a}', { a: 0 }), '0', '0 is a value');
assert.equal(en('{__proto__} {constructor}', {}), '{__proto__} {constructor}');
assert.equal(en('No placeholders {here}'), 'No placeholders {here}', 'no values: the text as it is');

// --- the dictionary: both sides carry the same {placeholders} ---
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
for (const [english, german] of Object.entries(DE)) {
  assert.ok(english === english.trim() && english.length > 0, `"${english}": no empty key, no spaces at the edges`);
  assert.ok(typeof german === 'string' && german.trim().length > 0, `"${english}": German text missing`);
  assert.equal(placeholders(german), placeholders(english), `"${english}": the {placeholders} differ from the German text`);
}

// --- every t('...') of the source is a plain literal and has its German text ---
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
(function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    if (fs.statSync(file).isDirectory()) {
      if (path.basename(file) !== 'i18n') walk(file);
    } else if (/\.(jsx?)$/.test(name)) files.push(file);
  }
})(src);

const CALL = /\bt\(\s*/g;
const problems = [];
let calls = 0;
for (const file of files) {
  const code = fs.readFileSync(file, 'utf8');
  for (const match of code.matchAll(CALL)) {
    const start = match.index + match[0].length;
    const quote = code[start];
    const line = code.slice(0, match.index).split('\n').length;
    const where = `${path.relative(src, file)}:${line}`;
    if (code.slice(match.index, match.index + 80).includes('i18n-dynamic')) continue;
    if (!['"', "'", '`'].includes(quote)) {
      problems.push(`${where}: t() needs a text in quotes (a name or an expression cannot be looked up)`);
      continue;
    }
    let i = start + 1;
    let text = '';
    while (i < code.length && code[i] !== quote) {
      if (code[i] === '\\') {
        text += code[i + 1] === 'n' ? '\n' : code[i + 1];
        i += 2;
      } else {
        if (quote === '`' && code[i] === '$' && code[i + 1] === '{') break;
        text += code[i];
        i += 1;
      }
    }
    const after = code.slice(i + 1).match(/^\s*([,)])/);
    if (code[i] !== quote || !after) {
      problems.push(`${where}: t() takes ONE plain text - no \${} (use {name} and the second argument) and no "+"`);
      continue;
    }
    calls += 1;
    if (!Object.hasOwn(DE, text)) problems.push(`${where}: no German text for "${text}"`);
  }
}
assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);

console.log(`i18n.check.mjs: ok (${Object.keys(DE).length} German texts, ${calls} t() calls)`);
