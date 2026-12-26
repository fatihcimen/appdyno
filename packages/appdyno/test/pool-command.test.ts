import { expect, it } from 'vitest';
import { poolCommand, statusText, wantedOf } from '../src/pool-command.js';

it('takes each --from for the count named before it, and nothing else', () => {
  expect(
    wantedOf([
      '--ios',
      '2',
      '--from',
      'iPhone 17',
      '--android',
      '1',
      '--from',
      'Pixel_9',
      '--force',
    ]),
  ).toEqual({
    want: { ios: { n: 2, from: 'iPhone 17' }, android: { n: 1, from: 'Pixel_9' } },
    force: true,
  });
  expect(wantedOf(['--android', '3'])).toEqual({ want: { android: { n: 3 } }, force: false });
  for (const words of [
    [],
    ['--force'],
    ['--from', 'iPhone 17', '--ios', '1'],
    ['--ios', 'two'],
    ['--ios=-1'],
    ['--ios', '1', '--ios', '2'],
    ['--ios', '1', '--from', 'a', '--from', 'b'],
  ])
    expect(wantedOf(words)).toBeUndefined();
});

it('says a line a device, a line a waiter, and where the pool’s simulators show', () => {
  const since = '2026-11-18T10:02:00.000Z';
  expect(
    statusText({
      devices: [
        {
          serial: 'E5C1',
          platform: 'ios',
          name: 'appdyno-pool-1',
          from: 'B4SE',
          made: since,
          state: 'running',
          heldBy: { pid: 4121, tool: 'appdyno test', since },
        },
        {
          serial: 'emulator-5560',
          platform: 'android',
          name: 'appdyno-pool-2',
          from: 'Pixel_9',
          made: since,
          state: 'running',
        },
      ],
      waiting: [{ for: 'pool:ios', pid: 4130, tool: 'appdyno mcp', since }],
      host: { freeMb: 12_697, load: 3.21, cores: 10, mostUp: 5 },
    }),
  ).toEqual([
    `appdyno-pool-1 E5C1 ios running, held by pid 4121 (appdyno test) since ${since}; from B4SE`,
    'appdyno-pool-2 emulator-5560 android running, free; from Pixel_9',
    `waiting 1: for pool:ios, pid 4130 (appdyno mcp) since ${since}`,
    'this Mac: 12.4 GB free, load 3.2, 5 devices up at most for its 10 cores',
    'a simulator of the pool shows in Xcode and in xcrun simctl list as appdyno-pool-N',
  ]);
  expect(
    statusText({
      devices: [],
      waiting: [],
      host: { freeMb: 1024, load: 0, cores: 4, mostUp: 2 },
    })[0],
  ).toBe('the pool has no device: appdyno pool up makes them');
});

it('opens nothing for words that make no sense, nor removes without a yes', async () => {
  const said: string[] = [];
  const open = () => {
    throw new Error('no context is opened');
  };
  expect(await poolCommand(['shrink'], open, (l) => said.push(l))).toBe(2);
  expect(await poolCommand(['up', '--from', 'x'], open, (l) => said.push(l))).toBe(2);
  // words piped in are no person: no terminal to say yes at
  expect(await poolCommand(['remove'], open, (l) => said.push(l))).toBe(1);
  expect(said.at(-1)).toBe('nothing removed: a yes at the terminal or --yes removes them');
  expect(said[0]).toMatch(/^usage: appdyno pool up /);
});
