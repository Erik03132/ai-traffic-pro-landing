/**
 * Тесты проверки сайта. Сеть не нужна: `fetchImpl` — карта «url → ответ».
 *
 * Проверяем то, что ломается молча: веса блоков, разбор robots.txt (запрет
 * AI-ботам), веса при отсутствии файлов, понятные коды ошибок вместо 500.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { AI_BOTS, SITE_BLOCKS, checkSiteWide, findAnswerPages, parseRobots } from './sitecheck.js';
import { AuditError } from './audit.js';

const HOME = `<!doctype html><html lang="ru"><head>
<title>Нейроцит — продвижение в нейропоиске и AI-видимость</title>
<meta name="description" content="Помогаем сайтам попадать в ответы нейросетей: аудит, контент, замер видимости. Работаем по открытым данным и без обещаний чудес.">
<link rel="canonical" href="https://example.ru/">
<meta property="og:title" content="Нейроцит">
<script type="application/ld+json">{"@context":"https://schema.org","@type":["Organization","WebSite"],"name":"Нейроцит"}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList"}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Service","name":"GEO-аудит"}</script>
</head><body>
<h1>Продвижение сайта в ответах нейросетей</h1>
<h2>Услуги</h2><h2>Кейсы</h2><h2>Цены</h2>
<a href="/faq/">FAQ</a><a href="/about/">О компании</a><a href="/uslugi/">Услуги</a>
<a href="/ceny/">Цены</a><a href="/blog/">Блог</a><a href="/cases/">Кейсы</a>
<a href="/contacts/">Контакты</a><a href="/privacy/">Политика конфиденциальности</a>
<a href="tel:+74951234567">+7 495 123-45-67</a><a href="mailto:hi@example.ru">hi@example.ru</a>
<a href="https://t.me/example">Telegram</a>
</body></html>`;

const ROBOTS_OK = `User-agent: *
Disallow: /admin
Sitemap: https://example.ru/sitemap.xml

User-agent: GPTBot
Allow: /

User-agent: PerplexityBot
Allow: /
`;

const ROBOTS_BLOCK = `User-agent: *
Disallow:

User-agent: GPTBot
Disallow: /
User-agent: CCBot
Disallow: /
`;

const SITEMAP = `<?xml version="1.0"?><urlset>
<loc>https://example.ru/</loc><loc>https://example.ru/faq/</loc><loc>https://example.ru/blog/</loc>
<loc>https://example.ru/cases/</loc><loc>https://example.ru/uslugi/</loc><loc>https://example.ru/ceny/</loc>
</urlset>`;

const LLMS = `# Нейроцит\n\nПомогаем сайтам попадать в ответы нейросетей. Аудит, контент, замер видимости.\n\n## Страницы\n- [Услуги](https://example.ru/uslugi/)\n- [Кейсы](https://example.ru/cases/)\n- [FAQ](https://example.ru/faq/)\n`;

/** Фейковый fetch: отвечает по точному url, иначе 404. */
function fakeFetch(map) {
  return async (url) => {
    const key = String(url);
    const value = map[key];
    if (value === undefined) {
      return new Response('not found', { status: 404 });
    }
    if (value instanceof Error) throw value;
    return new Response(value, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };
}

const FULL = {
  'https://example.ru/': HOME,
  'https://example.ru/robots.txt': ROBOTS_OK,
  'https://example.ru/llms.txt': LLMS,
  'https://example.ru/sitemap.xml': SITEMAP,
};

test('веса блоков в сумме дают 100', () => {
  const total = SITE_BLOCKS.reduce((sum, [, , max]) => sum + max, 0);
  assert.equal(total, 100);
});

test('полный сайт набирает высокий балл и все сигналы', async () => {
  const report = await checkSiteWide('example.ru', { fetchImpl: fakeFetch(FULL) });
  assert.ok(report.score >= 85, `ожидали ≥85, получили ${report.score}`);
  assert.equal(report.site.robots.found, true);
  assert.equal(report.site.robots.blocks_ai_bots, false);
  assert.equal(report.site.llms.found, true);
  assert.equal(report.site.sitemap.urls, 6);
  assert.ok(report.answer_pages.length >= 5);
  assert.deepEqual(report.schema.types.sort(), ['BreadcrumbList', 'FAQPage', 'Organization', 'Service', 'WebSite'].sort());
  assert.equal(report.mentions.enabled, false);
  assert.ok(report.disclaimer.includes('Предварительная оценка'));
});

test('robots.txt с запретом AI-ботам снижает блок доступа и попадает в правки', async () => {
  const report = await checkSiteWide('example.ru', {
    fetchImpl: fakeFetch({ ...FULL, 'https://example.ru/robots.txt': ROBOTS_BLOCK }),
  });
  assert.equal(report.site.robots.blocks_ai_bots, true);
  assert.deepEqual(report.site.robots.blocked, ['gptbot', 'ccbot']);
  const block = report.blocks.find((b) => b.key === 'ai_access');
  assert.ok(block.score <= 9, `ai_access=${block.score}: запрет должен снимать 8 баллов`);
  assert.ok(report.fixes.some((f) => f.includes('закрывает AI-ботов')));
});

test('нет robots/llms/sitemap — понятные правки, а не падение', async () => {
  const report = await checkSiteWide('example.ru', { fetchImpl: fakeFetch({ 'https://example.ru/': HOME }) });
  assert.equal(report.site.robots.found, false);
  assert.equal(report.site.llms.found, false);
  assert.equal(report.site.sitemap.found, false);
  assert.ok(report.fixes.some((f) => f.includes('Добавьте robots.txt')));
  assert.ok(report.fixes.some((f) => f.includes('llms.txt')));
  assert.ok(report.score < 75);
});

test('meta noindex обнуляет индексируемость', async () => {
  const html = HOME.replace('<head>', '<head><meta name="robots" content="noindex,nofollow">');
  const report = await checkSiteWide('example.ru', { fetchImpl: fakeFetch({ ...FULL, 'https://example.ru/': html }) });
  assert.equal(report.blocks.find((b) => b.key === 'indexable').score, 0);
  assert.ok(report.fixes.some((f) => f.includes('noindex')));
});

test('530 от Cloudflare — понятное «домен не отвечает», а не код', async () => {
  const fetch530 = async () => new Response('origin error', { status: 530 });
  await assert.rejects(
    () => checkSiteWide('dead.example', { fetchImpl: fetch530 }),
    (err) => err instanceof AuditError && err.code === 'FETCH' && /недоступен/.test(err.message),
  );
});

test('недоступный сайт — AuditError HTTP, а не сырое исключение', async () => {
  await assert.rejects(
    () => checkSiteWide('down.example', { fetchImpl: fakeFetch({}) }),
    (err) => err instanceof AuditError && err.code === 'HTTP',
  );
});

test('таймаут — код TIMEOUT', async () => {
  const timeoutErr = Object.assign(new Error('aborted'), { name: 'AbortError' });
  await assert.rejects(
    () => checkSiteWide('slow.example', { fetchImpl: fakeFetch({ 'https://slow.example/': timeoutErr }) }),
    (err) => err instanceof AuditError && err.code === 'TIMEOUT',
  );
});

test('локальный адрес запрещён (SSRF)', async () => {
  await assert.rejects(
    () => checkSiteWide('http://127.0.0.1:8080/', { fetchImpl: fakeFetch({}) }),
    (err) => err instanceof AuditError && err.code === 'PRIVATE_HOST',
  );
});

test('parseRobots: Allow: / после Disallow: / снимает запрет', () => {
  const rules = parseRobots('User-agent: GPTBot\nDisallow: /\nAllow: /\n');
  assert.deepEqual(rules.declared, ['gptbot']);
  assert.deepEqual(rules.blocked, []);
});

test('все AI-боты из списка распознаются в robots.txt', () => {
  const text = AI_BOTS.map((b) => `User-agent: ${b}\nDisallow: /`).join('\n\n');
  const rules = parseRobots(text);
  assert.equal(rules.declared.length, AI_BOTS.length);
  assert.equal(rules.blocked.length, AI_BOTS.length);
});

test('findAnswerPages не дублирует метки и берёт sitemap', () => {
  const page = { links: [{ href: '/faq/' }, { href: '/blog/post/' }, { href: '/faq/' }] };
  const pages = findAnswerPages(page, ['https://example.ru/cases/']);
  const labels = pages.map((p) => p.label);
  assert.deepEqual(labels.sort(), ['FAQ', 'Блог', 'Кейсы'].sort());
});
