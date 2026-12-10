/**
 * Pop-up «мини-аудит»: страховки на контракт A/B-теста.
 *
 * Тест статический (читает исходники), потому что проверять срабатывание
 * скролла без браузера — это уже e2e. Здесь ловим самое дорогое: смену порога,
 * потерю закрепления варианта, забытую метку в ссылке и блокировку прокрутки
 * на мобильных.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const POPUP = readFileSync(resolve(ROOT, 'src/components/AuditPopup.astro'), 'utf8');
const BASE = readFileSync(resolve(ROOT, 'src/layouts/Base.astro'), 'utf8');
const INDEX = readFileSync(resolve(ROOT, 'src/pages/index.astro'), 'utf8');

test('порог срабатывания — 60 % глубины прокрутки', () => {
  assert.match(POPUP, /const DEPTH = 0\.6;/);
  assert.match(POPUP, /window\.scrollY \/ scrollable < DEPTH/);
});

test('показ не больше одного раза за сессию — флаг в sessionStorage', () => {
  assert.match(POPUP, /sessionStorage/);
  assert.match(POPUP, /SHOWN_KEY/);
  assert.match(POPUP, /readStore\('session', SHOWN_KEY\) !== '1'/);
});

test('вариант A/B закреплён за пользователем в localStorage', () => {
  assert.match(POPUP, /localStorage/);
  assert.match(POPUP, /AB_KEY = 'ab_mini_audit'/);
  assert.match(POPUP, /Math\.random\(\) < 0\.5 \? 'a' : 'b'/);
});

test('кнопка ведёт в Telegram с меткой варианта start=ab_b', () => {
  assert.match(POPUP, /start=ab_b/);
});

test('прокрутка не блокируется: overflow у body не трогаем', () => {
  assert.doesNotMatch(POPUP, /document\.body\.style\.overflow/);
  assert.doesNotMatch(POPUP, /document\.documentElement\.style\.overflow/);
  assert.match(POPUP, /\{ passive: true \}/);
});

test('закрытие крестиком и по Esc', () => {
  assert.match(POPUP, /audit-popup-close/);
  assert.match(POPUP, /event\.key === 'Escape'/);
});

test('события показа, клика и закрытия уходят в Метрику и dataLayer', () => {
  for (const goal of ['popup_show', 'popup_click', 'popup_close']) {
    assert.match(POPUP, new RegExp(`reachGoal\\('${goal}'`));
    assert.match(POPUP, new RegExp(`toDataLayer\\('${goal}'`));
  }
  assert.match(POPUP, /dataLayer/);
});

test('popup включается только на главной', () => {
  assert.match(BASE, /\{auditPopup && <AuditPopup \/>\}/);
  assert.match(INDEX, /^\s*auditPopup\s*$/m);
});
