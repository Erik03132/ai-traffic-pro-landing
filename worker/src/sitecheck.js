/**
 * Публичная проверка сайта «видит ли вас ИИ-поиск».
 *
 * Отличие от `audit.js`: там одна страница и её содержание, здесь — сайт
 * целиком по открытым данным: robots.txt, llms.txt, sitemap.xml, разметка,
 * структура и страницы-ответы. Клиенту не нужен доступ к сайту — хватает
 * публичного URL.
 *
 * Честность формулировок: это предварительная оценка по открытым данным,
 * а не гарантия попадания в ответы нейросетей. Замер упоминаний в моделях
 * отключён: из окружения Worker нет доступа к внешним ИИ-поискам (ChatGPT,
 * Perplexity, Алиса), а локальная модель без индекса выдала бы выдумку.
 * Поле `mentions` всегда возвращается с `enabled: false` и причиной —
 * страница обязана это показать, а не молчать.
 *
 * Модуль без побочных эффектов: сеть через инжектируемый `fetchImpl`,
 * время через `now`. Тесты (`sitecheck.test.js`) в сеть не ходят.
 */
import { AuditError, parsePage, safeUrl } from './audit.js';

/** Веса блоков. Сумма = 100. Меняете — меняйте `BLOCKS` в тесте. */
export const SITE_BLOCKS = [
  ['ai_access', 'Доступ для ИИ-ботов', 20],
  ['llms', 'llms.txt для нейросетей', 15],
  ['indexable', 'Индексируемость главной', 15],
  ['schema', 'Разметка для машин', 20],
  ['structure', 'Структура и страницы-ответы', 20],
  ['trust', 'Контакты и доверие', 10],
];

/** Боты, которые приводят трафик из ответов нейросетей. */
export const AI_BOTS = [
  'gptbot',
  'oai-searchbot',
  'chatgpt-user',
  'perplexitybot',
  'claudebot',
  'claude-web',
  'ccbot',
  'google-extended',
  'yandexgpt',
  'amazonbot',
  'applebot-extended',
  'bytespider',
];

/** Пути, по которым видно, что на сайте есть готовые ответы. */
const ANSWER_PATHS = [
  [/\/faq/i, 'FAQ'],
  [/\/vopros/i, 'Вопросы'],
  [/\/otvet/i, 'Ответы'],
  [/\/about|o-nas|o-kompanii/i, 'О компании'],
  [/\/uslug|services|\/service/i, 'Услуги'],
  [/\/price|cen|стоимость|tarif/i, 'Цены'],
  [/\/blog|\/stat|\/article/i, 'Блог'],
  [/\/kejs|case|portfolio|raboty/i, 'Кейсы'],
  [/\/contact|kontakt/i, 'Контакты'],
  [/\/help|\/docs|\/support/i, 'Справка'],
];

const MAX_HTML = 600_000;
const MAX_FILE = 120_000;

/**
 * GET с таймаутом и ограничением размера. Возвращает текст или бросает
 * `AuditError` — вызывающий решает, критично это или нет.
 */
async function fetchText(fetchImpl, url, { timeout = 12_000, limit = MAX_HTML, accept } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetchImpl(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'user-agent': 'Mozilla/5.0 (compatible; neyrocite-site-check/1.0; +https://neyrocite.ru/check/)',
        accept: accept || 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok) {
      // 52x/530 — ответ самого Cloudflare «до сайта не дошли»: это не ошибка
      // сайта, а недоступный домен. Сообщение должно объяснять, а не пугать.
      if ([520, 521, 522, 523, 524, 525, 526, 527, 530].includes(res.status)) {
        throw new AuditError('FETCH', 'Сайт недоступен: домен не отвечает или за ним нет сайта');
      }
      throw new AuditError('HTTP', `Сайт ответил ${res.status}`);
    }
    const buffer = await res.arrayBuffer();
    const slice = buffer.byteLength > limit ? buffer.slice(0, limit) : buffer;
    return new TextDecoder('utf-8').decode(slice);
  } finally {
    clearTimeout(timer);
  }
}

/** Мягкий вариант: отсутствие файла — не ошибка сайта, а сигнал. */
async function softText(fetchImpl, url, opts) {
  try {
    return await fetchText(fetchImpl, url, opts);
  } catch {
    return null;
  }
}

/** Домен без www — один лимит «1 проверка в сутки» на сайт. */
export function hostKey(url) {
  return url.hostname.toLowerCase().replace(/^www\./, '');
}

/**
 * Разбор robots.txt: какие AI-боты названы и какие из них получают Disallow: /.
 * Группы читаем построчно — полноценный парсер не нужен, важны явные запреты.
 */
export function parseRobots(text) {
  const out = { declared: [], blocked: [], sitemaps: 0 };
  if (!text) return out;
  const lines = text.split(/\r?\n/).map((l) => l.replace(/#.*$/, '').trim());
  let agents = [];
  let disallowAll = false;
  const flush = () => {
    for (const agent of agents) {
      const low = agent.toLowerCase();
      if (AI_BOTS.includes(low)) {
        if (!out.declared.includes(low)) out.declared.push(low);
        if (disallowAll && !out.blocked.includes(low)) out.blocked.push(low);
      }
    }
    agents = [];
    disallowAll = false;
  };
  for (const line of lines) {
    if (!line) continue;
    const [rawKey, ...rest] = line.split(':');
    const key = rawKey.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (key === 'user-agent') {
      if (disallowAll) flush();
      agents.push(value.toLowerCase());
    } else if (key === 'disallow') {
      if (value === '/') disallowAll = true;
    } else if (key === 'sitemap') {
      out.sitemaps += 1;
    } else if (key === 'allow') {
      // Allow: / при Disallow: / — бот не заблокирован целиком.
      if (value === '/') disallowAll = false;
    }
  }
  flush();
  return out;
}

/** Типы JSON-LD со страницы: `Organization`, `FAQPage`, `Article` и т. д. */
export function schemaTypes(page) {
  const types = new Set();
  for (const raw of page.ldjson || []) {
    const text = String(raw || '');
    const re = /"@type"\s*:\s*(?:"([^"]+)"|\[([^\]]+)\])/g;
    let m;
    while ((m = re.exec(text))) {
      if (m[1]) types.add(m[1]);
      if (m[2]) {
        for (const part of m[2].split(',')) {
          const name = part.trim().replace(/^"|"$/g, '');
          if (name) types.add(name);
        }
      }
    }
  }
  return [...types];
}

/** Страницы-ответы: ищем в ссылках главной и в sitemap.xml. */
export function findAnswerPages(page, sitemapUrls = []) {
  const found = new Map();
  const consider = (link) => {
    if (!link) return;
    for (const [re, label] of ANSWER_PATHS) {
      if (re.test(link) && !found.has(label)) found.set(label, link);
    }
  };
  for (const { href } of page.links || []) consider(String(href || ''));
  for (const loc of sitemapUrls) consider(String(loc || ''));
  return [...found.entries()].map(([label, path]) => ({ label, path: String(path).slice(0, 200) }));
}

/**
 * Главная проверка. `fetchImpl` и `now` инжектируются ради тестов.
 * Ошибки сети/адреса — `AuditError` с кодом, их разбирает обработчик маршрута.
 */
export async function checkSiteWide(rawUrl, { fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  const url = safeUrl(rawUrl);
  const origin = url.origin;
  const startedAt = now();

  let html;
  try {
    html = await fetchText(fetchImpl, url.href, { timeout: 15_000, accept: 'text/html,application/xhtml+xml' });
  } catch (err) {
    if (err instanceof AuditError) throw err;
    if (err && err.name === 'AbortError') throw new AuditError('TIMEOUT', 'Сайт не ответил за 15 секунд');
    throw new AuditError('FETCH', 'Не удалось загрузить сайт — проверьте адрес');
  }

  // Служебные файлы качаем параллельно: их отсутствие — сигнал, а не сбой.
  const [robotsText, llmsText, sitemapText] = await Promise.all([
    softText(fetchImpl, `${origin}/robots.txt`, { timeout: 6000, limit: MAX_FILE, accept: 'text/plain' }),
    softText(fetchImpl, `${origin}/llms.txt`, { timeout: 6000, limit: MAX_FILE, accept: 'text/plain' }),
    softText(fetchImpl, `${origin}/sitemap.xml`, { timeout: 6000, limit: MAX_FILE, accept: 'application/xml,text/xml' }),
  ]);

  const page = parsePage(html || '');
  const robots = parseRobots(robotsText);
  const sitemapUrls = sitemapText ? (sitemapText.match(/<loc>([^<]+)<\/loc>/gi) || []).map((s) => s.replace(/<\/?loc>/gi, '').trim()) : [];
  const answerPages = findAnswerPages(page, sitemapUrls);
  const types = schemaTypes(page);
  const htmlLow = String(html || '').toLowerCase();

  const has = (name) => types.some((t) => t.toLowerCase() === name.toLowerCase());
  const title = (page.title || '').trim();
  const description = String(page.meta?.description || '').trim();
  const metaRobots = String(page.meta?.robots || '').toLowerCase();
  const noindex = metaRobots.includes('noindex');
  const canonical = String(page.canonical || '').trim();
  const h1 = (page.headings || []).filter((h) => h.level === 1).length;
  const h2 = (page.headings || []).filter((h) => h.level === 2).length;
  const internalLinks = new Set(
    (page.links || [])
      .map((l) => String(l.href || ''))
      .filter((href) => href.startsWith('/') || href.startsWith(origin)),
  );

  // Контакты и доверие: телефон, почта, мессенджер, политика.
  const contacts = {
    phone: /href=["']tel:/i.test(html || '') || /\+7[\s(-]?\d{3}/.test(html || ''),
    email: /href=["']mailto:/i.test(html || '') || /[\w.+-]+@[\w-]+\.[\w.-]{2,}/.test(html || ''),
    messenger: /(t\.me\/|wa\.me\/|whatsapp|telegram)/i.test(htmlLow),
    privacy: /(политик[аи]\s+конфиденциальности|privacy|cookie)/i.test(htmlLow),
  };

  const s = {};

  // 1. Доступ для ИИ-ботов (20): нет robots.txt — боты всё равно ходят, но
  // правила не заданы; критичен именно запрет Disallow: / для AI-ботов.
  s.ai_access =
    (robotsText ? 5 : 0) +
    (robots.blocked.length === 0 ? 8 : 0) +
    (robots.declared.length > 0 ? 4 : 0) +
    (robots.sitemaps > 0 ? 3 : 0);

  // 2. llms.txt (15): файл-визитка для нейросетей.
  const llmsBytes = llmsText ? llmsText.length : 0;
  const llmsLinks = llmsText ? (llmsText.match(/\[[^\]]+\]\(https?:[^)]+\)/g) || []).length : 0;
  s.llms = (llmsText ? 8 : 0) + (llmsBytes >= 200 ? 4 : 0) + (llmsLinks >= 3 ? 3 : 0);

  // 3. Индексируемость (15): noindex на главной обнуляет блок целиком.
  s.indexable = noindex
    ? 0
    : (title.length >= 10 && title.length <= 80 ? 5 : title ? 2 : 0) +
      (description.length >= 50 ? 5 : description ? 2 : 0) +
      (canonical ? 3 : 0) +
      (/<html[^>]+lang=/i.test(html || '') ? 2 : 0);

  // 4. Разметка (20): машинно-читаемые сущности важнее ключевых слов.
  s.schema =
    (has('Organization') || has('LocalBusiness') ? 6 : 0) +
    (has('WebSite') ? 3 : 0) +
    (has('FAQPage') ? 4 : 0) +
    (has('BreadcrumbList') ? 3 : 0) +
    (has('Article') || has('BlogPosting') || has('Service') || has('Product') ? 4 : 0);

  // 5. Структура и страницы-ответы (20).
  s.structure =
    (h1 === 1 ? 4 : 0) +
    (sitemapUrls.length >= 5 ? 4 : sitemapUrls.length >= 1 ? 2 : 0) +
    (answerPages.length >= 3 ? 7 : answerPages.length >= 1 ? 4 : 0) +
    (internalLinks.size >= 10 ? 5 : internalLinks.size >= 3 ? 3 : 0);

  // 6. Контакты и доверие (10).
  s.trust =
    (contacts.phone ? 3 : 0) + (contacts.email ? 3 : 0) + (contacts.messenger ? 2 : 0) + (contacts.privacy ? 2 : 0);

  const blocks = SITE_BLOCKS.map(([key, label, max]) => ({ key, label, score: s[key] ?? 0, max }));
  const score = blocks.reduce((sum, b) => sum + b.score, 0);

  const fixes = buildFixes({ robotsText, robots, llmsText, llmsBytes, noindex, title, description, canonical, types, h1, sitemapUrls, answerPages, internalLinks, contacts });

  return {
    url: url.href,
    host: hostKey(url),
    checked_at: new Date(startedAt).toISOString(),
    score,
    blocks,
    metrics: {
      title: title.slice(0, 120),
      title_len: title.length,
      description_len: description.length,
      h1,
      h2,
      internal_links: internalLinks.size,
      sitemap_urls: sitemapUrls.length,
      answer_pages: answerPages.length,
    },
    site: {
      robots: {
        found: robotsText !== null,
        declares_ai: robots.declared.length > 0,
        blocks_ai_bots: robots.blocked.length > 0,
        blocked: robots.blocked,
        sitemap_declared: robots.sitemaps > 0 || (robotsText ? /sitemap:/i.test(robotsText) : false),
      },
      llms: { found: llmsText !== null, bytes: llmsBytes, links: llmsLinks },
      sitemap: { found: sitemapText !== null, urls: sitemapUrls.length },
    },
    schema: { types: types.slice(0, 20) },
    answer_pages: answerPages.slice(0, 6),
    contacts,
    fixes,
    mentions: {
      enabled: false,
      reason:
        'Замер упоминаний в моделях отключён: у проверки нет доступа к внешним ИИ-поискам (ChatGPT, Perplexity, Алиса). Оценка построена на открытых технических данных.',
    },
    disclaimer:
      'Предварительная оценка по открытым данным. Это не гарантия попадания в ответы нейросетей и не SEO-аудит.',
  };
}

/** Правки в порядке влияния: сначала то, что реально закрывает сайт от ИИ. */
function buildFixes({ robotsText, robots, llmsText, llmsBytes, noindex, title, description, canonical, types, h1, sitemapUrls, answerPages, internalLinks, contacts }) {
  const fixes = [];
  if (!robotsText) fixes.push('Добавьте robots.txt: сейчас правила обхода для ботов не заданы.');
  else if (robots.blocked.length) fixes.push(`robots.txt закрывает AI-ботов (${robots.blocked.join(', ')}) — уберите Disallow: / для этих групп.`);
  else if (!robots.declared.length) fixes.push('Назовите в robots.txt AI-ботов (GPTBot, PerplexityBot, ClaudeBot, CCBot): сейчас они не упомянуты.');
  if (robotsText && !robots.sitemaps) fixes.push('Укажите sitemap.xml в robots.txt: строки `Sitemap:` нет.');
  if (!llmsText) fixes.push('Добавьте llms.txt: короткое описание компании и ссылки на ключевые страницы для нейросетей.');
  else if (llmsBytes < 200) fixes.push('llms.txt слишком короткий — добавьте описание и 3–5 ссылок на ключевые страницы.');
  if (noindex) fixes.push('На главной стоит meta robots noindex — сайт закрыт от поиска и ИИ. Снимите запрет.');
  if (!title) fixes.push('Нет `<title>` — непонятно, о чём сайт.');
  if (!description) fixes.push('Нет meta description — сниппет в ответе соберётся случайно.');
  if (!canonical) fixes.push('Нет canonical — поиск не уверен, какая версия страницы основная.');
  if (!(types.some((t) => /Organization|LocalBusiness/i.test(t)))) fixes.push('Добавьте JSON-LD Organization/LocalBusiness: название, адрес, телефон, сайт.');
  if (!types.some((t) => /FAQPage/i.test(t))) fixes.push('Оформите частые вопросы как FAQPage — это готовый источник ответа.');
  if (h1 !== 1) fixes.push('На главной должен быть один H1 с прямым описанием, чем вы занимаетесь.');
  if (!sitemapUrls.length) fixes.push('Добавьте sitemap.xml — поиску сложнее обойти разделы.');
  if (!answerPages.length) fixes.push('Нет страниц-ответов (FAQ, «О компании», услуги, цены, кейсы) — ИИ нечего цитировать.');
  if (internalLinks.size < 3) fixes.push('Мало внутренних ссылок: свяжите главную с услугами, ценами и кейсами.');
  if (!contacts.phone && !contacts.email) fixes.push('На главной нет телефона и почты — снижается доверие и точность сущности.');
  return fixes;
}
