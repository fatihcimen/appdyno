export type Fields = Record<string, unknown>;
export const JSON_TYPE = 'application/json';
export const PAY = 'https://api.test/v1/pay';
export const named = (headers: Record<string, string>) =>
  Object.entries(headers).map(([name, value]) => ({ name, value }));
export const typed = (type: string) => named({ 'Content-Type': type });
/** An answer of a text, whole, with the type its header says. */
export const content = (text: string, type = JSON_TYPE) => ({
  headers: typed(type),
  content: { size: Buffer.byteLength(text), mimeType: type, text },
});
/** A request of a HAR that says all there is to say, but for what `request`, `response` and `more` change. */
export const entry = (request: Fields = {}, response: Fields = {}, more: Fields = {}) => ({
  startedDateTime: '2026-12-01T12:00:00.000Z',
  time: 10,
  request: { method: 'GET', url: PAY, headers: named({ Accept: '*/*' }), bodySize: 0, ...request },
  response: {
    status: 200,
    ...content('{}'),
    ...response,
  },
  ...more,
});
export const fileOf = (entries: unknown[]) =>
  JSON.stringify({ log: { version: '1.2', creator: { name: 'another', version: '1' }, entries } });
