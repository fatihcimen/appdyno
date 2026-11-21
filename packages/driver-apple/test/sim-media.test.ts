import { describe, expect, it } from 'vitest';
import type { Simctl } from '../src/simctl.js';
import { addCalls, addSimulatorMedia, CONTACTS_KEEP, PHOTOS_KEEP } from '../src/sim-media.js';

const SIM = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';

describe("a simulator's photos, Live Photos and contacts", () => {
  it('adds a Live Photo by one call of its still and the .mov of its name, and every other file alone', () => {
    // as on iOS 27.2: the pair in one call made one Live Photo, by two calls a photo and a video
    expect(
      addCalls([
        '/p/IMG_1.JPG',
        '/p/a.png',
        '/p/IMG_1.MOV',
        '/p/b.mov',
        '/q/IMG_2.heic',
        '/p/IMG_2.mov',
        '/p/c.vcf',
      ]),
    ).toEqual([
      ['/p/IMG_1.JPG', '/p/IMG_1.MOV'],
      ['/p/a.png'],
      ['/p/b.mov'],
      ['/q/IMG_2.heic'],
      ['/p/IMG_2.mov'],
      ['/p/c.vcf'],
    ]);
  });

  it('says contacts stay as photos do, and counts neither where their rows cannot be read', async () => {
    const ran: string[][] = [];
    const simctl = {
      exec: (args: string[]) => {
        ran.push(args);
        return Promise.resolve(args[0] === 'getenv' ? '/nowhere\n' : '');
      },
    } as unknown as Simctl;
    expect(await addSimulatorMedia(simctl, SIM, ['/p/people.vcf'])).toBe(CONTACTS_KEEP);
    expect(await addSimulatorMedia(simctl, SIM, ['/p/a.jpg', '/p/a.mov', '/p/people.vcf'])).toBe(
      `${PHOTOS_KEEP}; ${CONTACTS_KEEP}`,
    );
    expect(ran.filter((a) => a[0] === 'addmedia')).toEqual([
      ['addmedia', SIM, '/p/people.vcf'],
      ['addmedia', SIM, '/p/a.jpg', '/p/a.mov'],
      ['addmedia', SIM, '/p/people.vcf'],
    ]);
  });
});
