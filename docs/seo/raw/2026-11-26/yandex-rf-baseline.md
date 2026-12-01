# РФ-базовая линия GEO/поиска — 26.11.2026

**Эгресс:** RU, 95.154.153.47, Воскресенск, МО (проверено `ipinfo.io` после отключения VPN).
**Источник 1:** Яндекс.Вебмастер, «Статистика поисковых запросов», аккаунт `erik031@yandex.ru`,
сайт `https:ai-traffic-pro.ru:443`, период 22.10–22.11.2026, все устройства, все локации.

| Показатель | Значение |
|---|---|
| Все запросы — показы | 2 |
| Все запросы — клики | 0 |
| CTR | 0% |
| По фразам | данных нет (домену 28 дней) |

Ограничение: API с токеном `YANDEX_WM_TOKEN` отдаёт 403 — у приложения нет scope
`COMMON` (есть только `ALL_SCOPES, HOST_LIST, EXTERNAL_LINKS`). Цифры сняты через
живую сессию Вебмастера в браузере, не через API. Регион в отчёте — `ALL_LOCATIONS_ORGANIC`,
то есть пока **не РФ-фильтр**; РФ-фильтр поставить отдельно.

**Источник 2:** Яндекс.Поиск, те же 5 формулировок, `lr=213` (Москва), 1 прогон на запрос,
авторизованная сессия, RF-эгресс. Ниже — домены из выдачи (первые 15, без yandex-сервисов).

| Запрос | Наш домен в выдаче | Быстрый ответ ИИ | Домены в выдаче (топ) |
|---|---|---|---|
| AI-TRAFFIC-PRO маркетинговое агентство | **да** | да | kinetica.su, trafficpro.agency, astraffic.pro, alltrafficpro.com, trafficpro.online, vk.ru, trafficprolead.ru, habr.com, ai.realbrand.pro, trafficshark.pro, rivox.io |
| как попасть в ответы нейросетей GEO продвижение | нет | да | developers.sber.ru, companies.rbc.ru, callibri.ru, vverh.digital, habr.com, web-canape.ru, ashmanov.com, blog.promopult.ru, secrets.tbank.ru, thecode.media, dzen.ru |
| как посчитать окупаемость рекламы ROMI | нет | да | secrets.tbank.ru, bitrix24.by, direct.yandex.ru, kokoc.com, andata.ru, kontur.ru, carrotquest.io, rbc.ru, rutube.ru, vk.ru |
| маркетинговое агентство полного цикла Россия | нет | да | blog.click.ru, unisender.com, workspace.ru, mediakod.ru, serenity.agency, cmsmagazine.ru, allmight.ru, senceprod.ru, pressstartdigital.ru, vc.ru, growmatrix.ru |
| llms.txt зачем нужен сайту | нет | да | cinar.ru, manzadey.ru, semenov.pro, cs-cart.ru, pr-cy.ru, megagroup.ru, 1ps.ru, diplodoc.com, tapbox.ru, kokoc.com, habr.com, dzen.ru |

**Выводы по снимку:**
- Брендовый запрос в Яндексе **уже показывает наш домен** — в отличие от архивного замера
  через `gpt-5-mini` (0 цитирований). Старый замер не подтверждает РФ-выводы.
- По четырём коммерческим/контентным запросам нас в выдаче нет; доминируют русскоязычные
  площадки (хабры, Дзен, блоги, документация) — та же закономерность «цитируют разборы».
- У брендового запроса сохраняются lookalike-домены (`trafficpro.agency`, `alltrafficpro.com`,
  `trafficprolead.ru`) — работа по `sameAs` и разграничению имён актуальна и в РФ.

**Ограничения (HT-3):** 1 прогон на запрос, а не 3; «Быстрый ответ ИИ» зафиксирован как
наличие блока, его текст не сохранён; выдача зависит от региона/даты и персонализации
сессии. Это снимок, не тренд. Повтор — через 3–4 недели по тем же формулировкам (ATP-G8).
