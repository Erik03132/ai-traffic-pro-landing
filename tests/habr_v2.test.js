/**
 * LL/Habr: новая версия статьи обязана быть без рекламы п.1 и без копирования
 * блоговой версии. Проверяем текст и КДПВ до публикации.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

const ROOT = new URL('../docs/distribution/habr/', import.meta.url);
const ARTICLE = new URL('zamer-vidimosti-v-neyrosetyah-v2.md', ROOT);
const COVER = new URL('zamer-vidimosti-v-neyrosetyah-v2-cover-780x440.png', ROOT);

test('v2: тело статьи без собственных ссылок, бренда и цен', () => {
  const text = readFileSync(ARTICLE, 'utf8');
  const body = text.split('## Текст статьи (копировать отсюда)')[1];
  assert.ok(body, 'нет секции с текстом статьи');
  for (const banned of ['ai-traffic-pro.ru', 'AI-TRAFFIC-PRO', 'ai-traffic-pro', 'Эрик03132', '29 000', 'закажите']) {
    assert.ok(!body.includes(banned), `в теле статье есть ${banned}`);
  }
  assert.ok(!/\]\(https?:\/\//.test(body), 'в теле есть активные ссылки');
  assert.match(body, /Disclosure/);
});

test('v2: есть новый раздел, отсутствующий в блоговой версии', () => {
  const text = readFileSync(ARTICLE, 'utf8');
  const blog = readFileSync(new URL('../src/data/blog/zamer-vidimosti-v-neyrosetyah.ts', import.meta.url), 'utf8');
  assert.match(text, /223 цитирования/);
  assert.ok(!blog.includes('223 цитирования'), 'новый раздел уже есть в блоге — статья станет копией');
});

test('v2: КДПВ 780×440 лежит рядом и не содержит старого бренда в имени', () => {
  assert.ok(existsSync(COVER), 'нет новой обложки');
  assert.ok(!existsSync(new URL('zamer-vidimosti-v-neyrosetyah-v2-cover-780x440.png.bak', ROOT)));
  const old = new URL('zamer-vidimosti-v-neyrosetyah-cover-780x440.png', ROOT);
  assert.ok(existsSync(old), 'старая обложка должна остаться как запрещённая для публикации');
});
