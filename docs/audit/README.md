# Аудит AI Bureau — 24.11.2026

Предмет: `https://ai-bureau.online/`. Сравнение: `https://ai-traffic-pro.ru/`.

Прод отдаётся через GitHub Pages. В воркспейсе три кандидата на исходник, и
ни один не совпадает с продом по форме заявки: `~/freelance-2026/ai-bureau/`
(`public/index.html` шлёт на `mailto:`), `~/freelance-2026/ai-bureau/dist/`
(старый домен `ai-bureau.pro`) и `~/freelance-2026/ai-bureau-site/` (TanStack
Start). Строки `id="contactForm"` и `/api/submit`, которые есть на проде, в локальных
копиях не найдены. Ни в одном из трёх нет `AGENTS.md`, `CONTEXT.md`,
`ACTIVE_TASKS.md` и `docs/adr/`. Это факт, не гипотеза.

Статусы в отчёте разделены:

- **Verified** — проверено внешним observable-источником: HTTP-ответ, Lighthouse,
  лог вызовов, содержимое файла, линтер.
- **Fixed** — правка внесена в файл. Self-contained фикс без внешней проверки
  остаётся Fixed, а не Verified.
- **Гипотеза** — проверка не завершена; в план не попадает.

Основной отчёт: `docs/audit/ai-bureau-2026-11-24.md`.
Дорожная карта: `docs/roadmap/ai-bureau-2026-12.md`.

Гипотеза по балансу ProxyAPI снята после входа владельца в кабинет: Verified —
513,19 ₽ за 70 вызовов 24.11.2026, платёж 500 ₽ в тот же день, баланс −13,19 ₽.
Локальный шлюз видел только 370,02 ₽, остальное ушло прямыми вызовами. Детали —
`../seo/proxyapi-ledger-2026-11-24.md`.
