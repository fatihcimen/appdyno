import { movieAsked, sayMovie } from '@appdyno/ops';
import type { MovieEnd } from './window-movie.js';

type Begin = (
  file: string,
  ended?: (end: MovieEnd) => void,
) => Promise<(() => Promise<MovieEnd>) | undefined>;

/**
 * A movie another process asks this window for, as the window has the device's one stream: begun once it is `live`, and
 * ended as that process asks no more, or has gone. Looked at with each look at the device.
 */
export function movieWhenAsked(serial: string, live: () => boolean, movieTo: Begin) {
  let made: { file: string; stop: ReturnType<Begin> } | undefined;
  const end = async ({ file, stop }: NonNullable<typeof made>) => {
    const ended = await (await stop)?.();
    if (ended) sayMovie(serial, { file, end: said(ended) });
  };
  return () => {
    const file = movieAsked(serial);
    if (file === made?.file) return;
    if (made) void end(made).catch(() => undefined);
    made = undefined;
    if (!file || !live()) return;
    const stop = movieTo(file, (ended) => sayMovie(serial, { file, end: said(ended) })).then(
      (stops) => {
        sayMovie(serial, { file, on: true });
        return stops;
      },
      (e: unknown) => {
        sayMovie(serial, { file, no: e instanceof Error ? e.message : String(e) });
        return undefined;
      },
    );
    made = { file, stop };
  };
}

const said = ({ kept, what, why }: MovieEnd) => ({ kept, what, ...(why && { why }) });
