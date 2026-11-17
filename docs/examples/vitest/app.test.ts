import { expect } from 'vitest';
import { test } from './fixtures.js';

test('lists its screens on the first', async ({ device }) => {
  const { elements } = await device.screen();
  expect(elements.map((e) => e.label)).toContain('Form');
});

test('sends what was typed into the form', async ({ device }) => {
  const form = await device.aim({ text: 'Form' });
  await device.tap(form.point, { before: form.on });
  const name = await device.aim({ id: 'name_input' });
  await device.typeText('Ada Lovelace', { at: name.point, replace: true });
  const send = await device.aim({ id: 'submit' });
  await device.tap(send.point, { before: send.on });
  const result = await device.aim({ id: 'result' });
  expect(result.element.label).toBe('Sent: Ada Lovelace');
});
