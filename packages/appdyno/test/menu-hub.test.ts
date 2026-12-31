import { execFileSync, spawn } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hostCan } from '@appdyno/core';
import { beforeAll, describe, expect, it, vi } from 'vitest';

const repo = join(import.meta.dirname, '../../..');

/**
 * The menu bar's app with no item in the menu bar and no window: each word on its command line is done 0.3 s after the
 * one before it. It is the app's own code, its `main` alone taken by this one.
 */
const DRIVEN = `#define main AppMain
#import "${join(repo, 'mac/App/Menu.m')}"
#undef main

@interface AppMenu (Driven)
- (void)openHub;
- (void)windowIsUp;
- (void)tellHub:(NSString *)name info:(NSDictionary *)info;
@end

int main(int argc, char **argv) {
  @autoreleasepool {
    [NSApplication sharedApplication];
    AppMenu *menu = [AppMenu new];
    [menu setValue:@YES forKey:@"behind"];
    for (int i = 1; i < argc; i++) {
      if (!strcmp(argv[i], "open")) [menu openHub];
      // as its window says that it hears the app, which is told to every app of this Mac
      if (!strcmp(argv[i], "window-up")) [menu windowIsUp];
      if (!strcmp(argv[i], "settings")) [menu tellHub:@"dev.appdyno.test.driven" info:nil];
      [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.3]];
    }
    [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:2.5]];
    printf("pending: %s\\n", [[[menu valueForKey:@"pending"] firstObject] UTF8String] ?: "none");
    [menu applicationWillTerminate:[NSNotification notificationWithName:@"end" object:nil]];
  }
  return 0;
}
`;

/**
 * A hub that writes a line as it begins and has no window: the first ends 1.5 s on, as one whose window was closed.
 * Beside a file `stays` it goes on until its stdin ends, as the hub does with the app that started it.
 */
const HUB = `#!/bin/sh
echo "$*" >> "$0.calls"
[ -e "$0.stays" ] && { cat > /dev/null; echo ended >> "$0.ended"; exit 0; }
[ "$(wc -l < "$0.calls")" -gt 1 ] && exec sleep 5
exec sleep 1.5
`;

describe.runIf(hostCan('hub'))("the menu bar's app, asked for its hub as that one ends", () => {
  let built = '';
  beforeAll(() => {
    built = join(mkdtempSync(join(tmpdir(), 'appdyno-menu-')), 'menu');
    writeFileSync(`${built}.m`, DRIVEN);
    const viewer = ['Updates', 'Defaults'].map((f) => join(repo, `mac/Viewer/${f}.m`));
    execFileSync('/bin/sh', [
      '-c',
      'exec xcrun clang -w -fobjc-arc -mmacosx-version-min=13.5 -framework AppKit -o "$@" ' +
        `'${join(repo, 'mac/App')}'/{MenuDevices,Run}.m '${join(repo, 'mac/Viewer')}'/Words*.m`,
      'sh',
      built,
      `${built}.m`,
      ...viewer,
    ]);
  }, 120_000);

  /** The app in a folder of its own, with a hub's stand-in beside it. */
  const started = (stays: boolean, words: string[]) => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-menu-run-'));
    const app = join(dir, 'menu');
    execFileSync('cp', [built, app]);
    mkdirSync(join(dir, 'bin'));
    writeFileSync(join(dir, 'bin/appdyno'), HUB);
    chmodSync(join(dir, 'bin/appdyno'), 0o755);
    if (stays) writeFileSync(join(dir, 'bin/appdyno.stays'), '');
    const child = spawn(app, words, { stdio: ['ignore', 'pipe', 'inherit'] });
    return { child, hub: join(dir, 'bin/appdyno') };
  };

  /** What the app did: each hub it started, and what it still keeps for the hub's window to be told. */
  const did = async (...words: string[]) => {
    const { child, hub } = started(false, words);
    let said = '';
    child.stdout.on('data', (d) => (said += String(d)));
    await new Promise((ended) => child.on('exit', ended));
    const hubs = readFileSync(`${hub}.calls`, 'utf8').trim().split('\n');
    return { hubs: hubs.length, pending: /pending: (.*)/.exec(said)?.[1] };
  };

  it('opens it again once it ended', async () => {
    expect(await did('open', 'window-up', 'open')).toEqual({ hubs: 2, pending: 'none' });
  });

  it('keeps what was asked of its window for the one that comes', async () => {
    expect(await did('open', 'window-up', 'settings')).toEqual({
      hubs: 2,
      pending: 'dev.appdyno.test.driven',
    });
  });

  it('opens none by itself, where a person closed it or asked while its window was still coming', async () => {
    expect((await did('open', 'window-up')).hubs).toBe(1);
    expect((await did('open', 'open', 'window-up')).hubs).toBe(1);
  });

  it('opens none by itself once the window it was asked for came back', async () => {
    // the window gone and asked for, then up again, as after a crash the hub makes good: a person closes that one later
    expect((await did('open', 'window-up', 'open', 'window-up')).hubs).toBe(1);
  });

  it('takes its hub with it where it is killed', async () => {
    const { child, hub } = started(true, ['open', 'window-up']);
    await vi.waitFor(() => expect(readFileSync(`${hub}.calls`, 'utf8')).toContain('hub'), 5_000);
    expect(readFileSync(`${hub}.calls`, 'utf8')).toContain('--end-with-parent');
    expect(existsSync(`${hub}.ended`)).toBe(false);
    child.kill('SIGKILL');
    await vi.waitFor(() => expect(existsSync(`${hub}.ended`)).toBe(true), 5_000);
  });
});
