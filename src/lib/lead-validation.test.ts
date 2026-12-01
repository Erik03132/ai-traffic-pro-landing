/** UXT-2: валидация заявки — мусор в полях не должен уходить в Worker. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { validateLead } from './lead-validation.ts';

const base = { name: 'Иван', contact: '+7 (495) 923-46-44', consent: true };

test('нормальные данные проходят', () => {
  assert.deepEqual(validateLead(base), {});
});

test('Telegram проходит', () => {
  assert.deepEqual(validateLead({ ...base, contact: '@erik03132' }), {});
});

test('мусор в имени и контакте не проходит', () => {
  const r = validateLead({ ...base, name: '#$%^&*()', contact: '123' });
  assert.ok(r.name, 'имя из символов должно отклоняться');
  assert.ok(r.contact, 'контакт «123» должен отклоняться');
});

test('пустые обязательные поля не проходят', () => {
  const r = validateLead({ ...base, name: '', contact: '' });
  assert.ok(r.name && r.contact);
});

test('без согласия заявка не отправляется', () => {
  const r = validateLead({ ...base, consent: false });
  assert.ok(r.consent);
});

test('короткий телефон и случайный текст не проходят', () => {
  for (const contact of ['123', 'abc', '@@@', '999']) {
    assert.ok(validateLead({ ...base, contact }).contact, `должно падать: ${contact}`);
  }
});
