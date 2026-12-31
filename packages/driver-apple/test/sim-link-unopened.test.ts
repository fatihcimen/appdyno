import { DeviceError } from '@appdyno/protocol';
import { expect, it } from 'vitest';
import { Simctl } from '../src/simctl.js';

const UDID = 'C8F701E7-9A02-4465-AC91-F4C85FBA788D';

/** A simctl whose every call fails with these words, as its `exec` gives them. */
const failing = (said: string) =>
  Object.assign(new Simctl({}), {
    exec: () => Promise.reject(new DeviceError('INTERNAL', `simctl openurl: ${said}`)),
  });

it('says of a link whose scheme no app holds that none opens it', async () => {
  // as simctl of Xcode 27.2 said it of an iOS 27.2 simulator
  const none = failing(
    'Underlying error (domain=LSApplicationWorkspaceErrorDomain, code=115): The operation couldn’t be completed. (LSApplicationWorkspaceErrorDomain error 115.)',
  );
  await expect(none.openUrl(UDID, 'acme-shop://cart/3?t=1')).rejects.toMatchObject({
    code: 'NOT_FOUND',
    message: 'no app on this simulator opens acme-shop://',
  });
});

it('leaves another failure of a link as simctl said it', async () => {
  const other = failing('Unable to lookup in current state: Shutdown');
  await expect(other.openUrl(UDID, 'https://acme.test')).rejects.toMatchObject({
    code: 'INTERNAL',
    message: 'simctl openurl: Unable to lookup in current state: Shutdown',
  });
});
