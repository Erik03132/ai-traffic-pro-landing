/**
 * Тесты открытых цен и `Offer` в JSON-LD (24.11.2026).
 *
 * Зачем: цена — единственное обещание на сайте, которое проверяется
 * деньгами. Ошибка тут (ноль, отрицательное, «за месяц» вместо «разово»)
 * попадает сразу в три места: страницу услуги, разметку и `/llms-full.txt`,
 * и модель процитирует её как факт. Тест держит данные в согласии.
 *
 * Правка цены = правка `src/data/services/*.ts`, тест проверит форму сам.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { geo } from '../data/services/geo.ts';
import { seo } from '../data/services/seo.ts';
import { smm } from '../data/services/smm.ts';
import { advertising } from '../data/services/advertising.ts';
import { landing } from '../data/services/landing.ts';
import type { Service } from '../data/types.ts';
import { offersLd } from './prices.ts';
import {
  AGENT_HOURS,
  AGENT_PRICES,
  AGENT_ROLES,
  AGENT_TARIFFS,
  type TariffKey,
} from '../data/agent-roles.ts';
import { agentRoleLd } from './agent-roles-ld.ts';

const ALL: Service[] = [geo, seo, smm, advertising, landing];

test('цены: только целые рубли и только «мес» / «разово»', () => {
  for (const s of ALL) {
    for (const p of s.prices ?? []) {
      assert.ok(Number.isInteger(p.from), `${s.slug}: цена не целое число — ${p.from}`);
      assert.ok(p.from > 0, `${s.slug}: цена должна быть больше нуля`);
      assert.ok(['мес', 'разово'].includes(p.unit), `${s.slug}: неизвестный период — ${p.unit}`);
      assert.ok(p.label.trim().length > 0, `${s.slug}: цена без названия`);
    }
  }
});

test('цены: не выше утверждённого потолка', () => {
  // Потолок — решение владельца 08.12.2026 (docs/pricing-and-positioning.md §1,
  // §1.2), а НЕ замер рынка: с этого дня цена не «рынок − 20 %», поэтому цифры
  // ниже — верхняя граница, за которую цена не должна уехать при правке данных.
  // Потолок = действующая цена / 0,8, то есть запас ~25 % на будущее повышение.
  // Публичные ориентиры конкурентов живут в документе, а не здесь:
  // docs/seo/competitor-prices-2026-12-08.md (замер 08.12.2026). Аудит у нас дороже
  // базовых 30–39 тыс. и дешевле расширенного тарифа 79 тыс. — тест это не проверяет.
  const ceiling: Record<string, Record<string, number>> = {
    seo: { 'SEO-продвижение, база': 50_000, 'SEO-продвижение, расширенный': 70_000 },
    geo: { 'GEO-продвижение': 94_000, 'GEO-аудит': 75_000, 'GEO-консультация': 25_000 },
    advertising: { 'Настройка и ведение рекламы': 30_000 },
    landing: { 'Лендинг под ключ': 75_000, 'Сайт компании': 75_000 },
  };

  for (const [slug, prices] of Object.entries(ceiling)) {
    const service = ALL.find((s) => s.slug === slug);
    assert.ok(service, `${slug}: услуга не найдена`);
    for (const [label, max] of Object.entries(prices)) {
      const found: { from: number } | undefined = service.prices?.find((p) => p.label === label);
      assert.ok(found, `${slug}: нет цены «${label}»`);
      assert.ok(found.from < max, `${slug}/${label}: цена ${found.from} выше потолка ${max}`);
    }
  }
});

test('Offer: собирается из данных и несёт период', () => {
  const service = geo;
  const offers = offersLd(service, 'https://neyrocite.ru');
  assert.equal(offers.length, service.prices?.length);
  for (const o of offers) {
    assert.equal(o.priceCurrency, 'RUB');
    assert.ok(o.price > 0);
    assert.ok(['месяц', 'разово'].includes(o.priceSpecification.unitText));
    assert.equal(o.price, o.priceSpecification.price);
  }
  const audit = offers.find((o) => o.name === 'GEO-аудит');
  assert.ok(audit);
  // 08.12.2026 поднимали до 60 000, 10.12.2026 владелец вернул 29 000.
  assert.equal(audit.price, 29_000);
  assert.equal(audit.priceSpecification.unitText, 'разово');
});

test('Offer: нет цен — нет разметки (пустой Offer читается как «бесплатно»)', () => {
  assert.equal(smm.prices, undefined);
  assert.deepEqual(offersLd(smm, 'https://neyrocite.ru'), []);
});

/* ─────────────── Роли-агенты (13.12.2026) ─────────────── */

test('роли-агенты: цена ступени не выше потолка, часовой бюджет = сумма часов', () => {
  // Потолок — та же логика, что у услуг: действующая цена / 0,8 (запас ~25 %
  // на повышение). Лестница одна на три роли — 25 000 / 45 000 / 75 000 ₽/мес.
  const ceiling: Record<TariffKey, number> = { basic: 31_250, work: 56_250, max: 93_750 };

  for (const t of AGENT_TARIFFS) {
    assert.ok(Number.isInteger(t.price), `ступень ${t.key}: цена не целое число`);
    assert.ok(t.price > 0, `ступень ${t.key}: цена должна быть больше нуля`);
    assert.ok(t.price < ceiling[t.key], `ступень ${t.key}: цена ${t.price} выше потолка ${ceiling[t.key]}`);
    assert.equal(t.price, AGENT_PRICES[t.key], `ступень ${t.key}: цена в тарифе разошлась с AGENT_PRICES`);
    assert.equal(t.hours, AGENT_HOURS[t.key], `ступень ${t.key}: часы в тарифе разошлись с AGENT_HOURS`);
  }

  const num = (s: string) => Number.parseFloat(String(s).replace(',', '.'));
  for (const role of AGENT_ROLES) {
    // Сумма часов в разложении обязана равняться часовому бюджету ступени:
    // иначе «10 / 18 / 30 ч» и таблица тарифа противоречат друг другу.
    for (const [key, col] of [
      ['basic', 'basic'],
      ['work', 'work18'],
      ['max', 'max'],
    ] as const) {
      assert.equal(role.tariffs.length, 3, `${role.slug}: ступеней должно быть три`);
      const sum = Math.round(role.hours.reduce((a, h) => a + num(h[col]), 0) * 10) / 10;
      assert.equal(sum, AGENT_HOURS[key], `${role.slug}/${key}: сумма часов ${sum} ≠ ${AGENT_HOURS[key]}`);
      assert.equal(num(role.doesTotals[col]), AGENT_HOURS[key], `${role.slug}/${key}: итог в данных разошёлся с бюджетом`);
    }
    // Тексты обязаны остаться такими, как в документе: 6–7 границ, 4 примера.
    assert.ok(role.limits.length >= 4, `${role.slug}: границ «не делает» меньше четырёх`);
    assert.equal(role.examples.length, 4, `${role.slug}: примеров должно быть четыре`);
    for (const ex of role.examples) {
      assert.ok(ex.badge.trim().length > 0, `${role.slug}/${ex.title}: пример без пометки «пример задачи»`);
    }
  }
});

test('роли-агенты: Offer несёт цену, валюту и период; Person в разметке нет', () => {
  for (const role of AGENT_ROLES) {
    const [service, faq] = agentRoleLd(role, 'https://neyrocite.ru') as unknown as [
      Record<string, any>,
      Record<string, any>,
    ];
    assert.equal(service['@type'], 'Service', `${role.slug}: ожидался Service`);
    assert.equal(service.provider['@id'], 'https://neyrocite.ru/#organization', `${role.slug}: provider не Organization`);
    assert.equal(service.offers.length, 3, `${role.slug}: у Service должно быть три Offer`);
    for (const offer of service.offers) {
      assert.ok(Number.isInteger(offer.price) && offer.price > 0, `${role.slug}: Offer без цены`);
      assert.equal(offer.priceCurrency, 'RUB', `${role.slug}: валюта не RUB`);
      assert.equal(offer.priceSpecification.unitText, 'месяц', `${role.slug}: период не «месяц»`);
      assert.equal(offer.price, offer.priceSpecification.price, `${role.slug}: цена Offer разошлась с priceSpecification`);
      assert.match(offer.availability, /schema\.org\/InStock$/, `${role.slug}: нет availability`);
    }
    assert.equal(faq['@type'], 'FAQPage', `${role.slug}: ожидался FAQPage`);
    assert.equal(faq.mainEntity.length, role.faq.length, `${role.slug}: FAQPage не совпадает с вопросами страницы`);
    // Роль — программа: ни Person, ни «сотрудник» в разметке.
    const raw = JSON.stringify([service, faq]);
    assert.ok(!raw.includes('"Person"'), `${role.slug}: в разметке есть Person`);
  }
});

test('роли-агенты: стоп-лист формулировок не пролез в тексты', () => {
  // §6 п. 4 документа: эти фразы на страницах ролей запрещены — они обещают
  // то, чего роль не делает. Проверка по данным, потому что страницы читают
  // только их (в .astro текстов нет).
  const forbidden = [
    'комплексный подход',
    'заменит сотрудник',
    'сократит штат',
    'гарантируем попадание',
    'топ-1 алисы',
    '+30% к конверсии',
    'лидер рынка',
    'единственные на рынке',
  ];
  for (const role of AGENT_ROLES) {
    const raw = JSON.stringify(role).toLowerCase();
    for (const phrase of forbidden) {
      assert.ok(!raw.includes(phrase), `${role.slug}: запрещённая формулировка «${phrase}»`);
    }
    // «под ключ» допустимо только с описанием объёма — в ролях не используется вовсе.
    assert.ok(!raw.includes('под ключ'), `${role.slug}: «под ключ» без объёма`);
  }
});
