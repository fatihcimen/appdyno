import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inCall, runBuild } from '../src/index.js';

const WORDS = { step: /^STEP \w+/, error: /^bad/ };
/** A project folder whose Gradle wrapper is this script. */
const project = (script?: string) => {
  const dir = mkdtempSync(join(tmpdir(), 'appdyno-build-'));
  if (script !== undefined)
    writeFileSync(join(dir, 'gradlew'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  return dir;
};
const gradle = (script: string) => runBuild('./gradlew', [], WORDS, project(script));

describe('runBuild', () => {
  it('tells each step once, in order', async () => {
    const said: string[] = [];
    await inCall({ progress: (m) => said.push(m) }, () =>
      gradle('echo STEP one; echo STEP one; echo noise; echo STEP two 1>&2'),
    );
    expect(said).toEqual(['STEP one', 'STEP two']);
  });

  it('says what the build said was wrong, or how it ended', async () => {
    await expect(gradle('echo bad thing; exit 3')).rejects.toMatchObject({
      code: 'BUILD_FAILED',
      message: 'the build failed:\nbad thing',
    });
    await expect(gradle('exit 3')).rejects.toMatchObject({
      code: 'BUILD_FAILED',
      message: 'the build failed:\n./gradlew ended with 3',
    });
  });

  it('stops the build when the client cancels', async () => {
    const stop = new AbortController();
    const running = inCall({ signal: stop.signal }, () => gradle('exec sleep 30'));
    stop.abort();
    await expect(running).rejects.toMatchObject({ code: 'CANCELLED' });
  });

  it('says so when the tool is not there', async () => {
    await expect(runBuild('./gradlew', [], WORDS, project())).rejects.toMatchObject({
      code: 'UNSUPPORTED',
    });
  });
});
