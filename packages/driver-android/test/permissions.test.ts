import { describe, expect, it } from 'vitest';
import { AndroidPermissions, answersOf } from '../src/permissions.js';

const APP = 'dev.appdyno.fixture';
const P = 'android.permission.';
const [FINE, COARSE, LOCAL] = [
  'ACCESS_FINE_LOCATION',
  'ACCESS_COARSE_LOCATION',
  'ACCESS_LOCAL_NETWORK',
] as const;

type Held = { granted: boolean; flags: string[] };

/** A package's runtime permissions as an emulator with API 37 printed them, kept as `pm` changes them. */
function device(held: Record<string, Held>) {
  const sent: string[] = [];
  const line = (name: string, h: Held) =>
    `        ${P}${name}: granted=${String(h.granted)}, flags=[ ${[...h.flags, 'USER_SENSITIVE_WHEN_GRANTED', 'USER_SENSITIVE_WHEN_DENIED'].join('|')}]`;
  const dump = () =>
    [
      `Packages:\n  Package [${APP}] (4ad42fa):\n    User 0: ceDataInode=1\n      runtime permissions:`,
      ...Object.entries(held).map(([name, h]) => line(name, h)),
      `\n    User 10: ceDataInode=2\n      runtime permissions:\n        ${P}${FINE}: granted=true, flags=[ USER_SET]`,
    ].join('\n');
  const one = (c: string) => {
    sent.push(c);
    if (c === `dumpsys package ${APP}`) return dump();
    const m = new RegExp(
      `^pm (grant|revoke|set-permission-flags|clear-permission-flags) ${APP} '?${P}(\\w+)'?(.*)$`,
    ).exec(c);
    const h = m && held[m[2] ?? ''];
    if (!m || !h) return '';
    const flags = (m[3] ?? '')
      .trim()
      .split(' ')
      .filter(Boolean)
      .map((f) => f.toUpperCase().replace('-', '_'));
    if (m[1] === 'grant') h.granted = true;
    if (m[1] === 'revoke') h.granted = false;
    if (m[1] === 'set-permission-flags') h.flags = [...new Set([...h.flags, ...flags])];
    if (m[1] === 'clear-permission-flags') h.flags = h.flags.filter((f) => !flags.includes(f));
    return '';
  };
  const sh = (command: string) => Promise.resolve(command.split('; ').map(one).join(''));
  return { permissions: new AndroidPermissions(sh), sent };
}

describe("an Android app's answers to its permissions", () => {
  it("reads the first user's runtime permissions, each with the person's two flags", () => {
    const answers = answersOf(
      `      runtime permissions:\n        ${P}${FINE}: granted=false, flags=[ USER_SET|USER_FIXED|USER_SENSITIVE_WHEN_GRANTED]\n        com.example.OWN: granted=true, flags=[ ]\n\n      runtime permissions:\n        ${P}${COARSE}: granted=true\n`,
    );
    expect([...answers]).toEqual([
      [FINE, { granted: false, flags: ['user-set', 'user-fixed'] }],
      ['com.example.OWN', { granted: true, flags: [] }],
    ]);
  });

  it('takes location back to never asked, both permissions of its prompt, and puts the answers back as they were', async () => {
    const { permissions, sent } = device({
      [FINE]: { granted: false, flags: ['USER_SET', 'USER_FIXED'] },
      [LOCAL]: { granted: false, flags: [] },
      [COARSE]: { granted: true, flags: ['USER_SET'] },
    });
    const was = await permissions.get(APP);
    expect(was).toBe(
      `${FINE}: denied user-set user-fixed; ${LOCAL}: never asked; ${COARSE}: granted user-set`,
    );
    expect(await permissions.set('reset location', APP)).toMatch(/asks for location again/);
    expect(await permissions.get(APP)).toBe(
      `${FINE}: never asked; ${LOCAL}: never asked; ${COARSE}: never asked`,
    );
    // the one never asked was not touched, and each command named the permission whole
    expect(sent.some((c) => c.startsWith('pm ') && c.includes(LOCAL))).toBe(false);
    expect(sent).toContain(`pm revoke ${APP} '${P}${COARSE}'`);
    await permissions.set(was, APP);
    expect(await permissions.get(APP)).toBe(was);
  });

  it('grants by a word what its prompt gives that the app asks for, and leaves what is beyond a grant', async () => {
    const off = () => ({ granted: false, flags: [] });
    const [IMAGES, VIDEO, SELECTED, BACKGROUND] = [
      'READ_MEDIA_IMAGES',
      'READ_MEDIA_VIDEO',
      'READ_MEDIA_VISUAL_USER_SELECTED',
      'ACCESS_BACKGROUND_LOCATION',
    ];
    const { permissions, sent } = device({
      [IMAGES]: off(),
      [VIDEO]: off(),
      [SELECTED]: off(),
      [FINE]: off(),
      [COARSE]: off(),
      [BACKGROUND]: off(),
    });
    await permissions.grant(APP, true, 'photos');
    await permissions.grant(APP, true, 'location');
    expect(await permissions.get(APP)).toBe(
      `${IMAGES}: granted; ${VIDEO}: granted; ${SELECTED}: never asked; ${FINE}: granted; ${COARSE}: granted; ${BACKGROUND}: never asked`,
    );
    // a revoke by the word takes back all its prompt gives, and a name grants what a word leaves
    await permissions.grant(APP, true, `${P}${BACKGROUND}`);
    await permissions.grant(APP, false, 'location');
    expect(sent).toContain(`pm revoke ${APP} '${P}${BACKGROUND}'`);
    expect(await permissions.get(APP)).toMatch(
      `${FINE}: never asked; ${COARSE}: never asked; ${BACKGROUND}: never asked`,
    );
  });

  it('refuses a word it does not know with the words and what the app asks for, and says why the device refused', async () => {
    const { permissions } = device({ [FINE]: { granted: false, flags: [] } });
    await expect(permissions.grant(APP, true, 'videos')).rejects.toThrow(
      `the app asks for no videos: it asks for ${FINE}; a word is one of camera, microphone, location, contacts, notifications, photos`,
    );
    const refused = new AndroidPermissions((c) =>
      Promise.resolve(
        c.startsWith('pm ')
          ? `Exception occurred while executing 'grant':\njava.lang.SecurityException: Package ${APP} has not requested permission x.OWN\n\tat com.android.server`
          : '',
      ),
    );
    await expect(refused.grant(APP, true, 'x.OWN')).rejects.toThrow(
      `x.OWN: java.lang.SecurityException: Package ${APP} has not requested permission x.OWN`,
    );
  });

  it('refuses a permission the app does not ask for, with those it does', async () => {
    const { permissions } = device({ [FINE]: { granted: false, flags: [] } });
    await expect(permissions.set('reset camera', APP)).rejects.toThrow(
      `the app asks for no camera: it asks for ${FINE}`,
    );
    expect(await device({}).permissions.get(APP)).toBe('none asked for');
  });
});
