import { expect, it } from 'vitest';
import { running } from './network-running.js';

const SECRET = 's3cretS3cret42';

it('tells a window the cookies of a request by their names, and a value only to a person who asked for real ones', async () => {
  const p = running(3, () => ({
    requestHeaders: { Cookie: `sid=${SECRET}; theme=dark` },
    responseHeaders: { 'Set-Cookie': `sid=${SECRET}2; Path=/; HttpOnly` },
  }));
  const detail = async (more = {}) => {
    await p.after(() => p.control({ name: 'networkDetail', id: 1, ...more }));
    return (p.last() as { detail?: Record<string, unknown> }).detail;
  };
  const hidden = await detail();
  expect(hidden).toMatchObject({
    requestCookies: [
      { name: 'sid', value: '•••' },
      { name: 'theme', value: '•••' },
    ],
    responseCookies: [{ name: 'sid', value: '•••', about: 'Path=/; HttpOnly' }],
  });
  expect(JSON.stringify(hidden)).not.toContain(SECRET);
  expect(await detail({ real: true })).toMatchObject({
    requestCookies: [{ value: SECRET }, { value: 'dark' }],
    responseCookies: [{ value: `${SECRET}2` }],
  });
});
