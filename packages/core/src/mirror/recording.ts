import type { ViewerLink } from './viewer.js';
import type { ViewerSaid } from './viewer-wire.js';

/** What a window says where a movie is asked of it while it makes one: a recorder in another process knows it by this. */
export const RECORDS_ALREADY = "Appdyno's window records this device already";

/** What a movie came to; `why` if it ended early or never began. */
export type RecordingResult = { frames: number; seconds?: number; dropped?: number; why?: string };

/** One movie through a viewer: it starts at a key frame, and the viewer answers for its end. */
export class MirrorRecording {
  private answer: ((r: RecordingResult) => void) | undefined;
  /** What the viewer said of a movie it ended itself: its window closed, or its stream went. */
  private ended: RecordingResult | undefined;
  private unasked: ((r: RecordingResult) => void) | undefined;

  constructor(private readonly viewer: () => ViewerLink | undefined) {}

  /** `unasked` hears of a movie the viewer ended itself, which no stop is then needed for. */
  start(file: string, unasked?: (r: RecordingResult) => void) {
    this.ended = undefined;
    this.unasked = unasked;
    this.viewer()?.send({ op: 'record', file });
  }

  stop(timeoutMs = 60_000): Promise<RecordingResult> {
    return new Promise((resolve) => {
      const { ended } = this;
      this.ended = this.unasked = undefined;
      if (ended) {
        resolve(ended);
        return;
      }
      const viewer = this.viewer();
      if (!viewer) {
        resolve({ frames: 0, why: 'the window had gone' });
        return;
      }
      const timer = setTimeout(() => {
        this.answer = undefined;
        resolve({ frames: 0, why: 'the recording did not end in time' });
      }, timeoutMs);
      this.answer = (r) => {
        clearTimeout(timer);
        resolve(r);
      };
      viewer.send({ op: 'recordStop' });
    });
  }

  onMessage(m: ViewerSaid<'recorded'>) {
    if (this.answer) this.answer(m);
    else {
      this.ended = m;
      this.unasked?.(m);
    }
    this.answer = this.unasked = undefined;
  }

  /** The viewer asked has gone, and nothing else answers its stop. */
  gone() {
    this.answer?.({ frames: 0, why: 'the window had gone' });
    this.answer = undefined;
  }
}
