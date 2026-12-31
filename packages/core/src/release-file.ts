import { z } from 'zod';
import { downloadPinned } from './download.js';

/**
 * A file a release attaches, as the package of that release names it: its sha256 comes with the package, and not from
 * where the file does.
 */
export const ReleaseFile = z.object({
  version: z.string(),
  file: z.string().regex(/^[\w.-]+$/),
  sha256: z.string(),
  bytes: z.number(),
});
export type ReleaseFile = z.infer<typeof ReleaseFile>;

const RELEASES = 'https://github.com/fatihcimen/appdyno/releases/download';
const FETCH_MS = 120_000;

/** Whether a person asked that this process fetch nothing by itself. */
export const fetchesNothing = () => process.env.APPDYNO_NO_FETCH === '1';

/** The file from its release's page, whole; one whose hash is not the package's is refused, and never used. */
export function fromRelease({ version, file, sha256 }: ReleaseFile) {
  const base = process.env.APPDYNO_RELEASE_URL ?? `${RELEASES}/v${version}`;
  return downloadPinned(`${base}/${file}`, sha256, FETCH_MS);
}
