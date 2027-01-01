import type { MirrorStatus } from '@appdyno/core';
import { type MirrorFile, movieInWindow } from '@appdyno/ops';
import type { MovieEnd } from './window-movie.js';

type Stop = () => Promise<Omit<MovieEnd, 'file'>>;

/** The movies of a run that records, one a device: by its session here, or by the window that has the device's stream. */
export class RunMovies {
  private readonly movies = new Map<string, Promise<Stop | undefined>>();
  /** Each end once asked for, which every asker waits for: a device still live as its movie ends begins no other. */
  private readonly ends = new Map<string, Promise<void>>();

  /** `failed`: one that came to nothing, which the run's exit code says. */
  constructor(
    private readonly log: (line: string) => void,
    private readonly failed: () => void,
  ) {}

  /** From a device's first picture on, once. */
  begin(serial: string, file: string, movieTo: (file: string) => Promise<Stop | undefined>) {
    if (this.movies.has(serial)) return;
    this.log(`${serial}: recording to ${file}`);
    this.movies.set(
      serial,
      movieTo(file).catch((e: unknown) => this.none(serial, e)),
    );
  }

  /** In the window of another process, which streams the device, once it records: `over` as its mirror's end reads. */
  async there(window: MirrorFile, file: string) {
    const { serial } = window;
    const movie = await movieInWindow(window, file);
    this.log(`${serial}: recording to ${file}`);
    this.movies.set(serial, Promise.resolve(movie.stop));
    const over = movie.over.then(async () => {
      await this.end(serial);
      return { state: 'stopped', why: 'its movie ended' } as MirrorStatus;
    });
    return { over };
  }

  /** Ended, and said what it came to: once, whoever asks first. */
  end(serial: string) {
    const end = this.ends.get(serial) ?? this.stopped(serial);
    this.ends.set(serial, end);
    return end;
  }

  private async stopped(serial: string) {
    const stop = await this.movies.get(serial);
    const end = await stop?.().catch((e: unknown) => this.none(serial, e));
    if (!end) return;
    if (!end.kept) this.failed();
    this.log(`${serial}: recorded ${end.what}${end.why ? `: ${end.why}` : ''}`);
  }

  get serials() {
    return [...this.movies.keys()];
  }

  private none(serial: string, e: unknown) {
    this.failed();
    this.log(`${serial}: no movie: ${e instanceof Error ? e.message : String(e)}`);
    return undefined;
  }
}
