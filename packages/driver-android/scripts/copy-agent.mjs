// Copies the built Android agent into the package (agents/android/agent.apk, with its sha256), and the network probe's
// classes beside it (agents/android/netprobe.dex). A clean clone has neither, and needs no JDK to build the rest: what
// stops a package without them is `prepack` in packages/appdyno.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NATIVE_PARTS } from '@appdyno/core';

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..');
const { agent, netprobe } = NATIVE_PARTS;
const built = join(pkg, '../..', agent.repo, 'agent-debug.apk');
const probe = join(pkg, '../..', netprobe.repo, 'netprobe-release-unsigned.apk');
const out = join(pkg, 'agents', agent.packaged);
if (existsSync(built)) {
  mkdirSync(out, { recursive: true });
  copyFileSync(built, join(out, 'agent.apk'));
  const sha = createHash('sha256').update(readFileSync(built)).digest('hex');
  writeFileSync(join(out, 'agent.apk.sha256'), `${sha}\n`);
  console.log(`agent.apk ${sha.slice(0, 12)}`);
} else console.warn('no Android agent to package: run ./gradlew :agent:assembleDebug in android/');
if (existsSync(probe)) {
  mkdirSync(out, { recursive: true });
  // the classes alone: they are loaded into an app from memory, with no APK around them
  writeFileSync(join(out, 'netprobe.dex'), execFileSync('unzip', ['-p', probe, 'classes.dex']));
  console.log('netprobe.dex');
} else
  console.warn('no network probe to package: run ./gradlew :netprobe:assembleRelease in android/');
