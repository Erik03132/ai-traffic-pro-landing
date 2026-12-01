/**
 * LL-2: every published number in the first-hand GEO hub must have a raw-data file.
 * A measurement without its source is a marketing claim, not evidence.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const ROOT = new URL('../', import.meta.url);
const HUB = new URL('docs/GEO-FIRST-HAND.md', ROOT);

test('GEO hub exists and names the measurement method', () => {
  assert.ok(existsSync(HUB), 'нет docs/GEO-FIRST-HAND.md');
  const text = readFileSync(HUB, 'utf8');
  assert.match(text, /5 запросов × 3 прогона/);
  assert.match(text, /Citation Rate/);
  assert.match(text, /даты/);
});

test('GEO hub: raw-data paths referenced in the doc really exist', () => {
  const text = readFileSync(HUB, 'utf8');
  const paths = [...text.matchAll(/`([^`\n]+)`/g)]
    .map((m) => m[1])
    .filter((p) => (p.includes('docs/') || p.includes('src/')) && /\.(md|json|ts)$|\/$/.test(p))
    .map((p) => (p.endsWith('/') ? p.slice(0, -1) : p));
  assert.ok(paths.length >= 4, `мало ссылок на исходники: ${paths.length}`);
  for (const rel of paths) {
    assert.ok(existsSync(new URL(rel, ROOT)), `нет файла ${rel}`);
  }
});

test('GEO hub: cited numbers match the raw measurement table', () => {
  const text = readFileSync(HUB, 'utf8');
  const raw = readFileSync(new URL('docs/seo/ai-visibility-2026-11-22.md', ROOT), 'utf8');
  assert.match(raw, /Citation Rate 0% \(0 из 15\), Brand Mention 13% \(2 из 15\)/);
  assert.match(text, /Citation Rate \*\*0% \(0\/15\)\*\*/);
  assert.match(text, /Brand Mention Rate \*\*13% \(2\/15\)\*\*/);
});

test('GEO hub: publication articles exist and are wired into the blog', () => {
  const index = readFileSync(new URL('src/data/blog/index.ts', ROOT), 'utf8');
  for (const slug of ['zamer-vidimosti-v-neyrosetyah', 'geo-prodvizhenie-checklist', 'skolko-klikov-dayut-ai-otvety']) {
    assert.ok(existsSync(new URL(`src/data/blog/${slug}.ts`, ROOT)), `нет статьи ${slug}`);
    assert.ok(index.includes(`'./${slug}'`), `статья ${slug} не подключена к блогу`);
  }
});

test('GEO hub: client data is declared off-limits without consent', () => {
  const text = readFileSync(HUB, 'utf8');
  assert.match(text, /Только по согласованию/);
  assert.match(text, /клиентские показатели/);
});
