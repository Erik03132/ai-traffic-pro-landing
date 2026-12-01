/**
 * UXT-2: минимальная валидация заявки до POST.
 *
 * Раньше проверялась только непустота: «123» и «#$%^&*()» уходили в Worker
 * и Telegram как настоящие контакты. Здесь — только sanity-проверки, чтобы
 * не отсечь нормальные телефоны и @Telegram.
 */
export interface LeadFields {
  name: string;
  contact: string;
  consent: boolean;
}

export type LeadErrors = Partial<Record<keyof LeadFields, string>>;

const LETTERS = /[A-Za-zА-Яа-яЁё]/g;
const PHONE = /^[+\d][\d\s()+.-]{9,20}$/;
/** @ обязателен: иначе «abc» неотличимо от мусора в поле контакта. */
const TELEGRAM = /^@[A-Za-z][A-Za-z0-9_]{1,31}$/;

export function validateLead(data: LeadFields): LeadErrors {
  const errors: LeadErrors = {};
  const name = (data.name ?? '').trim();
  const contact = (data.contact ?? '').trim();

  if ((name.match(LETTERS) ?? []).length < 2) {
    errors.name = 'Укажите имя буквами — так проще ответить.';
  }

  const digits = contact.replace(/\D/g, '');
  const phone = PHONE.test(contact) && digits.length >= 10 && digits.length <= 15;
  if (!phone && !TELEGRAM.test(contact)) {
    errors.contact = 'Укажите телефон (от 10 цифр) или Telegram (@имя).';
  }

  if (!data.consent) {
    errors.consent = 'Нужно согласие на обработку персональных данных.';
  }

  return errors;
}
