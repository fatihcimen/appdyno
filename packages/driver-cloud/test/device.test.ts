import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildScreen, inCall, must, selectIn, type Device } from '@appdyno/core';
import { androidScreen } from '@appdyno/driver-android';
import { iosScreen } from '@appdyno/driver-apple';
import { DeviceError } from '@appdyno/protocol';
import { CLOUD_KEYS, FakeCloud } from '@appdyno/testing/fake-cloud.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cloudProvider } from '../src/index.js';
import { servicesAt } from './services.js';

let fake: FakeCloud;
beforeEach(async () => {
  fake = await FakeCloud.start();
});
afterEach(() => fake.stop());

const KEYS = {
  BROWSERSTACK_USERNAME: CLOUD_KEYS.user,
  BROWSERSTACK_ACCESS_KEY: CLOUD_KEYS.key,
  LT_USERNAME: CLOUD_KEYS.user,
  LT_ACCESS_KEY: CLOUD_KEYS.key,
};
const idOf = (path: string) =>
  Promise.resolve(path.includes('broken') ? undefined : 'com.example.shop');
const provider = (env: Record<string, string> = KEYS) =>
  cloudProvider({
    screens: { android: androidScreen, ios: iosScreen },
    idOf: { android: idOf, ios: idOf },
    env,
    services: Object.values(servicesAt(fake.url)),
  });

const folder = mkdtempSync(join(tmpdir(), 'cloud-'));
const build = (name: string, holds = name) => {
  const file = join(folder, name);
  writeFileSync(file, holds);
  return file;
};

const PIXEL = 'browserstack:Google Pixel 9-16.0';
const IPHONE = 'testmu:iPhone 17-26';
const started = async (serial = PIXEL) => {
  const device = provider().open(serial);
  await device.apps.install(build(serial === PIXEL ? 'shop.apk' : 'shop.ipa'));
  return device;
};
const failure = (p: Promise<unknown>): Promise<DeviceError> =>
  p.then(
    () => {
      throw new Error('nothing was refused');
    },
    (e: unknown) => e as DeviceError,
  );

describe('installing a build on a device of a service', () => {
  it('sends the file once, says so before it goes, and begins a session with it', async () => {
    const device = provider().open(PIXEL);
    expect((await device.open()).model).toBe('Google Pixel 9');
    expect(fake.requests).toEqual([]);
    const told: string[] = [];
    const answer = await inCall({ progress: (m) => told.push(m) }, () =>
      device.apps.install(build('shop.apk')),
    );
    expect(told[0]).toMatch(/^sending shop\.apk \(.* MB\) to BrowserStack/);
    expect(answer.join('\n')).toMatch(
      /sent shop\.apk .* to BrowserStack\n.*video and logs.*https:\/\/app-automate\.browserstack\.com\/builds\/b1\/sessions\/s1/,
    );
    // the page that opens for anyone who has it is never given
    expect(answer.join('\n')).not.toContain('auth_token');
    expect(fake.uploads).toMatchObject([{ file: 'shop.apk', bytes: 8 }]);
    expect(fake.uploads[0]?.customId).toMatch(/^appdyno-[0-9a-f]{64}$/);

    // the same file again: the session before is ended, and nothing is sent
    expect((await device.apps.install(build('shop.apk'))).join('\n')).toContain('nothing was sent');
    expect(fake.uploads).toHaveLength(1);
    expect(fake.open).toHaveLength(1);
    // another file under the same name is another build
    await device.apps.install(build('shop.apk', 'changed'));
    expect(fake.uploads).toHaveLength(2);
  });

  it('sends it once more where the service lists it and has it no longer', async () => {
    await (await started()).leave?.();
    fake.trouble.goneApp = true;
    const device = await started();
    expect(fake.uploads).toHaveLength(2);
    expect(device.agentUp).toBe(true);
  });

  it('starts none again where a person stopped it on the page as it started', async () => {
    const device = await started();
    await device.leave?.();
    fake.trouble.start = '[BROWSERSTACK_UI_STOPPED] The session was manually stopped';
    const starts = () => fake.requests.filter((r) => r === 'POST /wd/hub/session').length;
    const had = starts();
    const e = await failure(device.apps.install(build('shop.apk')));
    expect(e).toMatchObject({ code: 'CANCELLED' });
    expect(starts()).toBe(had + 1);
    expect(fake.uploads).toHaveLength(1);
  });

  it('refuses before anything is sent: an app not allowed, a file of another kind, one it cannot read', async () => {
    const { apps } = provider().open(PIXEL);
    const no = new DeviceError('POLICY_DENIED', 'not that app');
    const refuse = () => {
      throw no;
    };
    expect(await failure(apps.install(build('shop.apk'), refuse))).toBe(no);
    expect((await failure(apps.install(build('shop.ipa')))).message).toContain('one .apk');
    expect((await failure(apps.install(build('broken.apk')))).message).toContain('is no .apk');
    expect(fake.requests).toEqual([]);
  });

  it('refuses an app that does not install, and nothing is left running', async () => {
    fake.trouble.start =
      '[BROWSERSTACK_APP_UNZIP_FAILED] We were not able to install the app on the device';
    const e = await failure(started());
    expect(e).toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(e.hint).toContain('.ipa');
    expect(fake.open).toEqual([]);
  });
});

describe('driving a phone of a service', () => {
  const see = async (d: Device) =>
    buildScreen(await d.tree(), { port: d.platformScreen, appId: 'com.example.shop' });

  it('reads an Android screen as any other, taps by selector, and tells when it settled', async () => {
    const device = await started();
    const screen = await see(device);
    expect(screen.foreground).toBe('com.example.shop');
    const [button] = selectIn(screen.list, { id: 'sign_in' });
    expect(button).toMatchObject({ role: 'button', label: 'Sign in' });
    const before = (await device.tree()).hash;
    const did = await device.tap({ x: 500, y: 660 }, { read: 'tree', before });
    expect(did.settle?.settled).toBe(true);
    expect(did.hash).not.toBe(before);
    expect(did.tree?.nodes.some((n) => n.t?.startsWith('Welcome'))).toBe(true);
    expect(device.hello).toMatchObject({ osVersion: '16.0', screen: { w: 1080, h: 2424 } });
  });

  it.each([
    [PIXEL, 'sign_in', 100],
    [IPHONE, 'sign-in', 58],
  ])('sees on %s what lies in many views, as a React Native app has them', async (on, id, deep) => {
    fake.trouble.deep = deep;
    const device = await started(on);
    expect(selectIn((await see(device)).list, { id })).toHaveLength(1);
  });

  it('reads an iPhone, whose keys the phone does not have are refused by name', async () => {
    const device = await started(IPHONE);
    const screen = await see(device);
    expect(selectIn(screen.list, { id: 'sign-in' })).toMatchObject([{ role: 'button' }]);
    await device.key('home');
    expect(fake.ran.at(-1)).toMatchObject({
      script: 'mobile: pressButton',
      args: { name: 'home' },
    });
    expect(await failure(device.key('power'))).toMatchObject({ code: 'UNSUPPORTED' });
  });

  it('types into the field with the focus and reads it back, but never a secret', async () => {
    const device = await started();
    const typed = await device.typeText('Ada', { at: { x: 500, y: 460 }, replace: true });
    expect(typed).toMatchObject({ mode: 'setText', verified: true });
    expect((await device.typeText(' L', { submit: true })).submitted).toBe(true);
    const reads = () => fake.requests.filter((r) => r.endsWith('/element/e1/text')).length;
    const had = reads();
    expect((await device.typeText('hunter2', { replace: true, secret: true })).verified).toBe(
      undefined,
    );
    expect(reads()).toBe(had);
    // the services mask what is sent as keys, and no argument of a script: their logs would show it
    expect(JSON.stringify(fake.ran)).not.toContain('hunter2');
    expect(fake.sessions.get('s1')?.typed).toBe('hunter2');
  });

  it('pictures the screen as a PNG, and says so whatever was asked', async () => {
    const { meta, data } = await (await started()).screenshot({ format: 'jpeg' });
    expect(meta).toMatchObject({ format: 'png', w: 2, h: 2 });
    expect(data[0]).toBe(0x89);
  });

  it('is one gesture a request, however many fingers', async () => {
    const device = await started();
    const from = fake.requests.length;
    await device.act(
      {
        kind: 'gesture',
        pointers: [
          [
            { x: 1, y: 1, t: 0 },
            { x: 50, y: 50, t: 200 },
          ],
          [
            { x: 99, y: 99, t: 0 },
            { x: 60, y: 60, t: 200 },
          ],
        ],
      },
      { settle: false },
    );
    const sent = fake.requests.slice(from).filter((r) => r.endsWith('/actions'));
    expect(sent).toHaveLength(1);
  });

  it('refuses what such a phone has no way of, by the code every driver uses', async () => {
    const device = await started();
    const no = [
      device.measure.cpu('com.example.shop'),
      device.settings.set('dark_mode', 'on'),
      device.recorder.start('x.mp4', { maxSeconds: 1 }),
      device.logs({ app: 'com.example.shop', level: 'info', maxLines: 5 }),
      device.apps.downloadData('com.example.shop', folder),
      device.setOrientation(2),
    ];
    for (const p of no) expect(await failure(p)).toMatchObject({ code: 'UNSUPPORTED' });
    expect((await failure(must(no[3], 'the log'))).hint).toContain('/sessions/s1');
    expect(await device.mirror.check()).toMatchObject({ ok: false, need: 'not-supported' });
    expect(device.network).toBeUndefined();
  });

  it('takes of the builds found on this machine an APK alone, as an .app goes on no phone there', () => {
    expect(provider().open(PIXEL).apps.installs).toEqual(['apk']);
    expect(provider().open(IPHONE).apps.installs).toEqual([]);
  });

  it('refuses each call with no session, sending nothing and starting none', async () => {
    const device = provider().open(PIXEL);
    await device.open();
    expect(await device.foreground()).toBeUndefined();
    await device.clearLocation();
    const e = await failure(device.tap({ x: 1, y: 1 }));
    expect(e).toMatchObject({ code: 'DEVICE_GONE', retryable: false, unsent: true });
    expect(e.hint).toContain('installing the build');
    expect(fake.requests).toEqual([]);
  });

  it('marks the session on its page, and gives the device back', async () => {
    const device = await started();
    await device.cloud?.verdict(false, `the button is missing ${CLOUD_KEYS.key}`);
    expect(fake.sessions.get('s1')?.verdicts).toEqual([
      { status: 'failed', reason: 'the button is missing •••' },
    ]);
    expect(await device.leave?.()).toBeUndefined();
    expect(fake.sessions.get('s1')?.ended).toBe('deleted');
    expect(device.cloud?.session?.page).toContain('/sessions/s1');
  });
});

describe('the devices the services offer', () => {
  it('lists none until one is in use, and those offered when asked, by every word', async () => {
    const p = provider();
    expect(await p.list()).toEqual([]);
    const ids = async (words: string) => (await p.cloud?.offered(words))?.map((d) => d.id);
    expect(await ids('pixel')).toEqual([PIXEL, 'testmu:Pixel 9-16']);
    expect(await ids('testmu ios')).toEqual([IPHONE]);
    expect(await p.cloud?.offered('testmu ios')).toMatchObject([{ busy: true }]);
    const device = p.open(PIXEL);
    expect(await p.list()).toEqual([]);
    await device.apps.install(build('shop.apk'));
    expect(await p.list()).toMatchObject([{ serial: PIXEL, state: 'cloud', ready: true }]);
  });

  it('names the variables where no key is set, and what an id must hold', async () => {
    const e = await failure(must(provider({}).cloud, 'the services').offered('pixel'));
    expect(e).toMatchObject({ code: 'PERMISSION_REQUIRED' });
    expect(e.message).toMatch(/BROWSERSTACK_USERNAME and BROWSERSTACK_ACCESS_KEY.*LT_USERNAME/);
    expect(() => provider({}).open(IPHONE)).toThrow(/LT_|TestMu needs a user name/);
    expect(() => provider().open('testmu:Pixel')).toThrow(/does not name a device and its version/);
    expect(provider().handles('emulator-5554')).toBe(false);
  });
});
