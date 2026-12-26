import { arch } from 'node:os';
import { download, hostOs } from '@appdyno/core';

const SYS_IMG = 'https://dl.google.com/android/repository/sys-img';

/** The lists of Google's system images, by their folder: with Google APIs, with Google Play, and AOSP's own. */
const LISTS = ['google_apis', 'google_apis_playstore', 'android'];

/** The oldest Android whose images are offered: 9, the oldest one Google's arm64 images of each kind have. */
const OLDEST_API = 28;

/** The licences these images come under, whose words the person's yes accepts: the SDK's, and its clause on Arm's. */
const TERMS = new Set(['android-sdk-license', 'android-sdk-arm-dbt-license']);

/**
 * One of Google's images, as its list says: its sdkmanager id, its revision, and its zip, which `sha1` checks.
 * `folder` is what the zip holds, and `at` where that goes in an SDK.
 */
export type ListedImage = {
  id: string;
  what: string;
  url: string;
  bytes: number;
  /**
   * shortcut: Google's list gives no unpacked size, so it is the zip's times 2.5, as the images here unpack to 2.3 to
   * 2.5 times their zip; read the zip's own entries, if one unpacks to more.
   */
  unpacked: number;
  sha1: string;
  folder: string;
  at: string;
};

/** This host's ABI and its name in the lists' archives, which give a zip of its own to a host now and then. */
const host = () => ({
  abi: arch() === 'arm64' ? 'arm64-v8a' : 'x86_64',
  os: hostOs() === 'darwin' ? 'macosx' : 'linux',
});

const tag = (block: string, name: string) =>
  new RegExp(`<${name}>([^<]*)</${name}>`).exec(block)?.[1]?.trim();

/** A revision as one number to compare: 36 r7.1 before r7.2. */
const revisionOf = (block: string) => {
  const r = /<revision>([^]*?)<\/revision>/.exec(block)?.[1] ?? '';
  return ['major', 'minor', 'micro'].reduce((all, k) => all * 1000 + Number(tag(r, k) ?? 0), 0);
};

/**
 * The images of one list, `xml`, from the folder `folder`, this host can run and a person would choose: those of the
 * stable channel, of this host's ABI, Android 9 or newer, no preview, canary or SDK extension, under the licences
 * whose words a yes accepts; one revision of each, the newest.
 */
export function imagesOf(xml: string, folder: string, on = host()): ListedImage[] {
  const stable = /<channel id="([^"]+)">stable<\/channel>/.exec(xml)?.[1];
  const newest = new Map<string, { revision: number; image: ListedImage }>();
  for (const [, id = '', block = ''] of xml.matchAll(
    /<remotePackage path="([^"]+)">([^]*?)<\/remotePackage>/g,
  )) {
    const [, api = '', kind = '', abi = ''] = id.split(';');
    const level = Number(tag(block, 'api-level'));
    const license = /<uses-license ref="([^"]+)"/.exec(block)?.[1] ?? '';
    if (
      // the id is the folder it is unpacked into, under the tools folder and nowhere else
      !id.split(';').every((part) => /^[\w.-]+$/.test(part) && !part.includes('..')) ||
      abi !== on.abi ||
      !/^android-\d+(\.\d+)?$/.test(api) ||
      !(level >= OLDEST_API) ||
      !TERMS.has(license) ||
      !block.includes(`<channelRef ref="${stable ?? 'channel-0'}"/>`)
    )
      continue;
    // the zip for this host, or the one for every host
    const archive = [...block.matchAll(/<archive>([^]*?)<\/archive>/g)]
      .map((m) => m[1] ?? '')
      .find((a) => (tag(a, 'host-os') ?? on.os) === on.os);
    const bytes = Number(archive && tag(archive, 'size'));
    const sha1 = archive && /<checksum type="sha1">([0-9a-f]{40})<\/checksum>/.exec(archive)?.[1];
    const file = archive && tag(archive, 'url');
    if (!bytes || !sha1 || !file || file.includes('/')) continue;
    const revision = revisionOf(block);
    if ((newest.get(id)?.revision ?? -1) >= revision) continue;
    const display = tag(block, 'display') ?? kind;
    newest.set(id, {
      revision,
      image: {
        id,
        what: `the system image of Android API ${api.slice('android-'.length)} with ${display}, revision ${String(Math.floor(revision / 1e6))}`,
        url: `${SYS_IMG}/${folder}/${file}`,
        bytes,
        unpacked: Math.round(bytes * 2.5),
        sha1,
        folder: abi,
        at: id.split(';').join('/'),
      },
    });
  }
  return [...newest.values()].map((n) => n.image);
}

const LIST_MS = 15_000;
/** How long a list read stands: Google's change a few times a month. */
const KEPT_MS = 3_600_000;

let read: { at: number; images: Promise<{ images: ListedImage[]; unread?: string }> } | undefined;

/**
 * The images Google lists for this host, the oldest Android first, read once an hour at most; a list that could not be
 * read is said in `unread`, and the others stand.
 */
export function listedImages() {
  if (read && Date.now() - read.at < KEPT_MS) return read.images;
  const images = Promise.all(
    LISTS.map((folder) =>
      download(`${SYS_IMG}/${folder}/sys-img2-3.xml`, LIST_MS).then(
        (xml): { images: ListedImage[]; unread?: string } => ({
          images: imagesOf(xml.toString(), folder),
        }),
        (e: unknown) => ({ images: [], unread: e instanceof Error ? e.message : String(e) }),
      ),
    ),
  ).then((lists) => {
    const unread = lists.flatMap((l) => (l.unread ? [l.unread] : []));
    // one that failed is read again at the next ask
    if (unread.length > 0) read = undefined;
    const images = lists
      .flatMap((l) => l.images)
      .sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
    return { images, ...(unread.length > 0 && { unread: unread.join('; ') }) };
  });
  read = { at: Date.now(), images };
  return images;
}

/** Forgets the lists read, for a test. */
export const forgetLists = () => (read = undefined);
