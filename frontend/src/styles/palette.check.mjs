// `node frontend/src/styles/palette.check.mjs` - WCAG contrast of the light palette (normal, high contrast, colour-blind safe) read straight
// from index.css, and the invariant that dark mode keeps the exact translucent black/white the components used before the inset/hover tokens
// existed. Not imported by the app.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('./index.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

// selector -> { --name: value } of every plain rule (the declarations are all custom properties; no nested blocks)
const rules = {};
for (const [, , selector, body] of css.matchAll(/(^|\n)\s*(@theme|:root[^{]*?)\s*\{([^}]*)\}/g)) {
  rules[selector.trim()] = { ...rules[selector.trim()], ...Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, k, v]) => [k, v.trim()])) };
}

// the cascade for one combination, in the order the stylesheet applies it
function tokens(mode, contrast, palette) {
  const layers = ['@theme', mode === 'dark' ? ':root.dark' : ':root:not(.dark)'];
  const sel = (attr, value) => `:root${mode === 'dark' ? '.dark' : ':not(.dark)'}[data-${attr}='${value}']`;
  if (contrast === 'high') layers.push(sel('contrast', 'high'));
  if (palette === 'colorblind') layers.push(sel('palette', 'colorblind'));
  const t = Object.assign({}, ...layers.map((l) => rules[l] || {}));
  const resolve = (v) => (v.startsWith('var(') ? resolve(t[v.slice(4, -1)]) : v);
  return (name) => resolve(t[`--color-${name}`]);
}

const rgb = (c) => {
  if (c.startsWith('#')) return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  throw new Error(`opaque #rrggbb expected, got ${c}`);
};
const lum = (c) => {
  const [r, g, b] = rgb(c).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const problems = [];
const need = (min, fg, bg, label) => {
  const r = ratio(fg, bg);
  if (r < min) problems.push(`${label}: ${fg} on ${bg} = ${r.toFixed(2)} (< ${min})`);
};

for (const [contrast, palette] of [['normal', 'default'], ['high', 'default'], ['normal', 'colorblind'], ['high', 'colorblind']]) {
  const v = `light/${contrast}/${palette}`;
  const c = tokens('light', contrast, palette);
  // every surface text sits on: strips and dialogs, the page, controls, list headers, groups inside a dialog
  const surfaces = ['radar-panel', 'radar-bg', 'radar-inset', 'radar-inset-strong', 'radar-inset-weak'];
  const texts = ['neutral-100', 'neutral-200', 'neutral-300', 'neutral-400', 'neutral-500', 'radar-cyan', 'radar-amber', 'radar-green', 'radar-green-dim', 'red-400', 'red-500', 'orange-400'];
  for (const s of surfaces) for (const t of texts) need(4.5, c(t), c(s), `${v} text-${t} on ${s}`);
  // black text on the vivid fills (selected states, badges)
  for (const s of ['radar-cyan-solid', 'radar-amber-solid', 'radar-green-solid']) need(4.5, '#000000', c(s), `${v} black on ${s}`);
  // white text on the solid reds/greens (EMERG active, JA/NEIN switches)
  for (const s of ['red-500', 'red-600', 'green-500']) need(4.5, '#ffffff', c(s), `${v} white on ${s}`);
  // emergency/warning boxes: text on the tints
  for (const t of ['red-100', 'red-200', 'red-300']) for (const s of ['red-950', 'red-900']) need(4.5, c(t), c(s), `${v} ${t} on ${s}`);
  for (const t of ['yellow-200', 'yellow-300', 'yellow-400']) need(4.5, c(t), c('yellow-950'), `${v} ${t} on yellow-950`);
  // borders: visible at all, and clearly (UI component 3:1) in high contrast
  need(contrast === 'high' ? 3 : 1.3, c('radar-line'), c('radar-panel'), `${v} border on panel`);
}

assert.deepEqual(problems, [], `\n${problems.join('\n')}\n`);

// dark mode: the new tokens are exactly what the components hard-coded before
const d = tokens('dark', 'normal', 'default');
assert.equal(d('radar-inset-weak'), 'rgb(0 0 0 / 0.2)');
assert.equal(d('radar-inset'), 'rgb(0 0 0 / 0.3)');
assert.equal(d('radar-inset-strong'), 'rgb(0 0 0 / 0.4)');
assert.equal(d('radar-hover'), 'rgb(255 255 255 / 0.05)');
assert.equal(d('radar-field'), '#000000');
for (const hue of ['cyan', 'amber', 'green']) assert.equal(d(`radar-${hue}-solid`), d(`radar-${hue}`), `dark ${hue}-solid is the accent itself`);
const dcb = tokens('dark', 'normal', 'colorblind');
assert.equal(dcb('radar-green-solid'), '#4a90ff', 'the colour-blind dark palette moves the solids with it');

console.log('palette.check.mjs: ok');
