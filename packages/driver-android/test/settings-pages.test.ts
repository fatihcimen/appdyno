import { describe, expect, it } from 'vitest';
import { ANDROID_PAGES, openSettingsAt } from '../src/settings-pages.js';

describe('the pages of Settings', () => {
  const asked: string[] = [];
  const start = (intent: string) => {
    asked.push(intent);
    return Promise.resolve(undefined);
  };

  it('stops it first, as an intent to it would bring back the page it shows', async () => {
    await openSettingsAt({ page: 'about' }, start);
    await openSettingsAt({ app: 'com.example.app' }, start);
    expect(asked).toEqual([
      '-a android.settings.DEVICE_INFO_SETTINGS',
      '-a android.settings.APPLICATION_DETAILS_SETTINGS -d package:com.example.app',
    ]);
  });

  it("are Android's own: a fingerprint, security and voice input, and none of iOS's names", async () => {
    expect(ANDROID_PAGES).toEqual(
      expect.arrayContaining(['security', 'fingerprint', 'voice_input']),
    );
    for (const ios of ['siri', 'game_center', 'screen_time', 'privacy_photos'])
      expect(ANDROID_PAGES).not.toContain(ios);
    asked.length = 0;
    await openSettingsAt({ page: 'security' }, start);
    await openSettingsAt({ page: 'fingerprint' }, start);
    expect(asked).toEqual([
      '-a android.settings.SECURITY_SETTINGS',
      '-a android.settings.FINGERPRINT_SETTINGS',
    ]);
  });

  it('refuses a page Android has not got as one, and what the device said', async () => {
    await expect(openSettingsAt({ page: 'privacy_photos' }, start)).rejects.toThrow(
      /no privacy_photos page in Settings/,
    );
    await expect(
      openSettingsAt({ page: 'wifi' }, () => Promise.resolve('Error: no activity')),
    ).rejects.toThrow(/no wifi page in Settings: Error: no activity/);
  });
});
