/**
 * Рендер отчёта «видит ли вас ИИ-поиск» на клиенте.
 *
 * Один модуль на две страницы: `/check/` (форма) и `/check/result/` (отчёт по
 * ссылке). Всё, что пришло с чужого сайта (title, URL, типы разметки),
 * выводится только через `textContent` — innerHTML здесь был бы XSS.
 *
 * Типы описаны вручную: JSON приходит из Worker, схему TS проверить не может,
 * поэтому недостающие поля обрабатываются как пустые, а не как падение.
 */

export type SiteCheckBlock = { key: string; label: string; score: number; max: number };

export type SiteCheckReport = {
  url: string;
  host: string;
  checked_at: string;
  score: number;
  blocks: SiteCheckBlock[];
  metrics: {
    title: string;
    title_len: number;
    description_len: number;
    h1: number;
    h2: number;
    internal_links: number;
    sitemap_urls: number;
    answer_pages: number;
  };
  site: {
    robots: { found: boolean; declares_ai: boolean; blocks_ai_bots: boolean; blocked: string[]; sitemap_declared: boolean };
    llms: { found: boolean; bytes: number; links: number };
    sitemap: { found: boolean; urls: number };
  };
  schema: { types: string[] };
  answer_pages: { label: string; path: string }[];
  contacts: { phone: boolean; email: boolean; messenger: boolean; privacy: boolean };
  fixes: string[];
  mentions: { enabled: boolean; reason: string };
  disclaimer: string;
};

export type SiteCheckResponse = {
  ok: boolean;
  cached?: boolean;
  id?: string;
  error?: string;
  code?: string;
  report?: SiteCheckReport;
};

/** Вердикт по баллу: без обещаний «попадёте в ответы». */
export function verdict(score: number): string {
  if (score >= 80) return 'Технически сайт открыт для ИИ-поиска: основные сигналы на месте.';
  if (score >= 60) return 'Основа есть, но часть сигналов отсутствует — ИИ-поиску не за что зацепиться.';
  if (score >= 40) return 'Сайт читается, но машинных сигналов мало: разметка, llms.txt или страницы-ответы.';
  return 'Сайт почти закрыт для ИИ-поиска: сначала robots.txt, llms.txt и разметка.';
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

/** Строка списка с маркером «✓ / ✗ / —». */
export function factRow(parent: HTMLElement, ok: boolean | null, text: string): void {
  const row = el('li', 'flex gap-2');
  const mark = el('span', 'shrink-0 font-mono', ok === null ? '—' : ok ? '✓' : '✗');
  mark.classList.add(ok === null ? 'text-stone-400' : ok ? 'text-emerald-600' : 'text-terracotta-600');
  const body = el('span', 'text-stone-700', text);
  row.append(mark, body);
  parent.append(row);
}

function blockBars(parent: HTMLElement, blocks: SiteCheckBlock[]): void {
  for (const b of blocks) {
    const row = el('li', 'grid grid-cols-[1fr_auto] items-center gap-3');
    row.append(el('span', 'font-body-sm text-body-sm text-stone-700', b.label));
    row.append(el('span', 'font-mono text-[11px] text-stone-500 tabular-nums', `${b.score}/${b.max}`));
    const bar = el('div', 'col-span-2 h-1.5 rounded-full bg-stone-100 overflow-hidden');
    const fill = el('div', 'h-full rounded-full bg-terracotta-500');
    fill.style.width = `${b.max ? Math.round((b.score / b.max) * 100) : 0}%`;
    bar.append(fill);
    row.append(bar);
    parent.append(row);
  }
}

function section(parent: HTMLElement, title: string): HTMLElement {
  const box = el('div', 'rounded-3xl border border-stone-200 bg-white p-6 sm:p-8 mt-4');
  box.append(el('h2', 'font-headline-sm text-headline-sm text-stone-900 mb-4', title));
  parent.append(box);
  return box;
}

/** Отрисовывает отчёт в контейнер. Контейнер очищается. */
export function renderSiteReport(root: HTMLElement, report: SiteCheckReport): void {
  root.replaceChildren();

  // Балл и вердикт.
  const head = el('div', 'rounded-3xl border border-stone-200 bg-white p-6 sm:p-8');
  const top = el('div', 'flex flex-wrap items-baseline justify-between gap-4 mb-4');
  const scoreBox = el('div');
  scoreBox.append(el('p', 'font-mono text-[11px] uppercase tracking-[0.14em] text-stone-500 mb-2', 'Предварительная оценка'));
  const score = el('p', 'font-display-hero text-[3rem] leading-none text-stone-900');
  score.append(el('span', '', String(report.score)), el('span', 'text-stone-400 text-[1.5rem]', '/100'));
  scoreBox.append(score);
  const verdictEl = el('p', 'font-body-sm text-body-sm text-stone-600 max-w-[22rem]', verdict(report.score));
  top.append(scoreBox, verdictEl);
  head.append(top);
  const when = new Date(report.checked_at);
  head.append(
    el(
      'p',
      'font-body-sm text-body-sm text-stone-500 break-words',
      `${report.host} · проверено ${Number.isNaN(when.getTime()) ? '' : when.toLocaleString('ru-RU')}`,
    ),
  );
  const bars = el('ul', 'space-y-2 mt-6');
  blockBars(bars, report.blocks || []);
  head.append(bars);
  root.append(head);

  // Открытые сигналы: robots, llms, sitemap.
  const access = section(root, 'Доступ для ИИ-поиска');
  const facts = el('ul', 'space-y-2 font-body-sm text-body-sm text-stone-700');
  const { robots, llms, sitemap } = report.site;
  factRow(facts, robots.found, robots.found ? 'robots.txt найден' : 'robots.txt не найден');
  factRow(facts, !robots.blocks_ai_bots, robots.blocks_ai_bots ? `AI-боты закрыты: ${(robots.blocked || []).join(', ')}` : 'AI-боты не заблокированы');
  factRow(facts, robots.declares_ai, robots.declares_ai ? 'AI-боты названы в robots.txt' : 'AI-боты в robots.txt не названы');
  factRow(facts, robots.sitemap_declared, robots.sitemap_declared ? 'sitemap.xml объявлен в robots.txt' : 'sitemap.xml не объявлен в robots.txt');
  factRow(facts, llms.found, llms.found ? `llms.txt найден, ${llms.bytes} символов, ссылок: ${llms.links}` : 'llms.txt нет');
  factRow(facts, sitemap.found, sitemap.found ? `sitemap.xml найден, адресов: ${sitemap.urls}` : 'sitemap.xml не найден');
  access.append(facts);

  // Разметка и структура.
  const schemaBox = section(root, 'Разметка и структура');
  const schemaFacts = el('ul', 'space-y-2 font-body-sm text-body-sm text-stone-700');
  const types = report.schema?.types || [];
  factRow(schemaFacts, types.length > 0, types.length ? `JSON-LD: ${types.join(', ')}` : 'JSON-LD не найден');
  factRow(schemaFacts, report.metrics.h1 === 1, `H1: ${report.metrics.h1}, H2: ${report.metrics.h2}`);
  factRow(schemaFacts, report.metrics.internal_links >= 3, `Внутренних ссылок на главной: ${report.metrics.internal_links}`);
  factRow(schemaFacts, (report.answer_pages || []).length > 0, `Страниц-ответов: ${(report.answer_pages || []).length}`);
  schemaBox.append(schemaFacts);

  if ((report.answer_pages || []).length) {
    const list = el('p', 'font-body-sm text-body-sm text-stone-600 mt-4');
    list.textContent = `Нашли: ${report.answer_pages.map((p) => p.label).join(', ')}.`;
    schemaBox.append(list);
  }

  // Правки.
  const fixesBox = section(root, 'Что исправить');
  if ((report.fixes || []).length) {
    const list = el('ul', 'space-y-3 font-body-sm text-body-sm text-stone-700');
    for (const fix of report.fixes) {
      const li = el('li', 'flex gap-2');
      li.append(el('span', 'shrink-0 text-terracotta-600 font-mono', '—'), el('span', '', fix));
      list.append(li);
    }
    fixesBox.append(list);
  } else {
    fixesBox.append(el('p', 'font-body-sm text-body-sm text-stone-600', 'Критичных правок по открытым данным нет.'));
  }

  // Честная оговорка про упоминания.
  const note = section(root, 'Про замер упоминаний в моделях');
  note.append(
    el(
      'p',
      'font-body-sm text-body-sm text-stone-600',
      report.mentions?.enabled ? 'Замер упоминаний выполнен.' : report.mentions?.reason || 'Замер упоминаний отключён.',
    ),
  );
  note.append(el('p', 'font-body-sm text-body-sm text-stone-500 mt-3', report.disclaimer));
}
