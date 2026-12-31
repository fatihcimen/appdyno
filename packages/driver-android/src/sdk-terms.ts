import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { build, PLATFORM_TOOLS, toolsDir } from './tools.js';

/** The SDK of appdyno's own: what it fetched, apart from any SDK a person has. */
export const fetchedSdk = () => join(toolsDir(), 'android-sdk');

/** The emulator under Google's SDK licence, its arm64 image under the same with a clause on Arm's instruction set. */
export const TERMS = `Google's Android Software Development Kit License Agreement (${PLATFORM_TOOLS.terms}), whose system image for Arm adds a clause on Arm's instruction set`;

/**
 * Each licence what is fetched here comes under, by the digest of its text: what the SDK Manager writes in an SDK's
 * `licenses` folder once a person accepted it, and what a build then downloads by. A text Google changes has another.
 */
const LICENCES = {
  'android-sdk-license': '24333f8a63b6825ea9c5514f83c2829b004d1fee',
  'android-sdk-arm-dbt-license': '859f317696f67ef3d7f30a50a5560e7834b43903',
};
type Licence = keyof typeof LICENCES;

/** This host's: Arm's clause is on images of its processors alone. */
const needed = (): Licence[] => [
  'android-sdk-license',
  ...(build().endsWith('arm64') ? (['android-sdk-arm-dbt-license'] as const) : []),
];

const isIn = (sdk: string, id: Licence) => {
  try {
    return readFileSync(join(sdk, 'licenses', id), 'utf8')
      .split(/\s+/)
      .includes(LICENCES[id]);
  } catch {
    return false;
  }
};

/** Google's terms, where no person has accepted them on this Mac: in the SDK they build with, or here. */
export const termsOpen = (sdk: string) =>
  needed().every((id) => isIn(sdk, id) || isIn(fetchedSdk(), id)) ? '' : TERMS;

/**
 * Keeps a person's yes to Google's terms, as the SDK Manager does, in appdyno's own SDK; returns the folder. The yes is
 * to what an emulator is made of, or to what comes with adb, which has no clause on Arm.
 */
export function acceptTerms(what: 'emulator' | 'adb' = 'emulator') {
  const ids: Licence[] = what === 'adb' ? ['android-sdk-license'] : needed();
  const dir = join(fetchedSdk(), 'licenses');
  mkdirSync(dir, { recursive: true });
  for (const id of ids)
    if (!isIn(fetchedSdk(), id)) writeFileSync(join(dir, id), `\n${LICENCES[id]}`);
  return dir;
}
