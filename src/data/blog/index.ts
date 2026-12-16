/**
 * Сборка блога: одна статья — один файл `src/data/blog/<slug>.ts`.
 *
 * Порядок в массиве не важен: список статей сортируется по дате на странице
 * `/blog/`, а соседние материалы для блока «Читать дальше» подбираются
 * по `service` (перелинковка «статья → её услуга», задача 2.7 ROADMAP).
 */
import type { Article } from '../types';

import { kakVybratKanal } from './kak-vybrat-kanal-prodvizheniya';
import { kakSostavitBrif } from './kak-sostavit-brif-na-prodvizhenie';
import { kakSchitatOkupaemost } from './kak-schitat-okupaemost-reklamy';
import { geoProvizhenieChecklist } from './geo-prodvizhenie-checklist';
import { kontentPlanDlyaSotssetey } from './kontent-plan-dlya-sotssetey';
import { lendingIliSayt } from './lending-ili-sayt';
import { kakNachatProdavatNaMarketpleysah } from './kak-nachat-prodavat-na-marketpleysah';
import { zayavkiTeryayutsya } from './zayavki-teryayutsya';
import { crmIErpRaznica } from './crm-i-erp-raznica';
import { mediaplanIKontentPlanRaznica } from './mediaplan-i-kontent-plan-raznica';
import { voronkaProdazhKakPostroit } from './voronka-prodazh-kak-postroit';
import { skolkoKlikovDayutAiOtvety } from './skolko-klikov-dayut-ai-otvety';
import { zamerVidimosti } from './zamer-vidimosti-v-neyrosetyah';
import { geoOptimizaciyaChtoEto } from './geo-optimizaciya-chto-eto';
import { dekabrZayavkaDorozhe } from './dekabr-zayavka-dorozhe';
import { chetireCifry } from './chetire-cifry';
import { budget2027 } from './budget-2027';
import { aiPoiskiCitiruyut } from './ai-poiski-citiruyut';
import { chtoNeObeschaem } from './chto-ne-obeschaem';
import { prazdnikiOtklyuchit } from './prazdniki-otklyuchit';
import { neiropoiskDlyaObychnogoSayta } from './neiropoisk-dlya-obychnogo-sayta';
import { kakSdelatChtobyNeyrosetNeVydumyvala } from './kak-sdelat-chtoby-neyroset-ne-vydumyvala';

export const ARTICLES: Article[] = [
  kakSdelatChtobyNeyrosetNeVydumyvala,
  neiropoiskDlyaObychnogoSayta,
  prazdnikiOtklyuchit,
  chtoNeObeschaem,
  aiPoiskiCitiruyut,
  budget2027,
  chetireCifry,
  dekabrZayavkaDorozhe,
  kakVybratKanal,
  kakSostavitBrif,
  kakSchitatOkupaemost,
  geoProvizhenieChecklist,
  kontentPlanDlyaSotssetey,
  lendingIliSayt,
  kakNachatProdavatNaMarketpleysah,
  zayavkiTeryayutsya,
  crmIErpRaznica,
  mediaplanIKontentPlanRaznica,
  voronkaProdazhKakPostroit,
  skolkoKlikovDayutAiOtvety,
  zamerVidimosti,
  geoOptimizaciyaChtoEto,
];

export type { Article };
