/**
 * JSON-LD для страниц ролей-агентов.
 *
 * Отдельным модулем по той же причине, что `prices.ts`: разметку надо
 * проверить тестом без сборки страниц (`node --test` не тянет .astro).
 *
 * Правила (§6 п. 2 документа):
 *  - `Service` + `Offer` с ценой, валютой и периодом — цена одна, из данных;
 *  - `provider` — `Organization`, не `Person`: роль это программа, а работы
 *    выполняет команда по договору с ИП;
 *  - `FAQPage` — по вопросам самой страницы, не по общему FAQ сайта.
 */
import {
  AGENT_PRICES,
  AGENT_TARIFF_NAMES,
  type AgentRole,
  type TariffKey,
} from '../data/agent-roles.ts';

/** Разметка одной страницы роли: Service с тремя Offer + FAQPage. */
export function agentRoleLd(role: AgentRole, siteUrl: string) {
  const url = `${siteUrl}/agenty/${role.slug}/`;

  const offers = role.tariffs.map((t) => {
    const key: TariffKey = t.key;
    const price = AGENT_PRICES[key];
    return {
      '@type': 'Offer',
      name: `${role.name}, ступень «${AGENT_TARIFF_NAMES[key]}»: ${t.volume}`,
      url,
      price,
      priceCurrency: 'RUB',
      availability: 'https://schema.org/InStock',
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price,
        priceCurrency: 'RUB',
        unitText: 'месяц',
      },
      seller: { '@id': `${siteUrl}/#organization` },
    };
  });

  const service = {
    '@context': 'https://schema.org',
    '@type': 'Service',
    '@id': `${url}#service`,
    name: `${role.name} — ${role.profession}`,
    serviceType: `ИИ-агент: ${role.profession}`,
    description: role.seoDescription,
    url,
    areaServed: 'RU',
    availableLanguage: 'ru',
    /* Обязательно Organization: роль — программа, сотрудником она не является. */
    provider: { '@id': `${siteUrl}/#organization` },
    offers,
  };

  const faq = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: role.faq.map((item) => ({
      '@type': 'Question',
      name: item.q,
      acceptedAnswer: { '@type': 'Answer', text: item.a },
    })),
  };

  return [service, faq];
}
