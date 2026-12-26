/** An event past this, with no blank line yet, is said by its start, and the rest of it let go: its connection still passes. */
const MAX_PENDING = 1024 * 1024;

/** A blank line ends an event, whichever line end the server writes. */
const END = /\r\n\r\n|\n\n|\r\r/;

/** One event of a stream: its name where it has one, its data's lines joined, its size as it came. */
export type StreamEvent = { event?: string; data: string; bytes: number };

/**
 * A stream of server-sent events (`text/event-stream`) read as it passes, in chunks that split events anywhere: each
 * event is given once whole, as a browser's EventSource would dispatch it. A comment, or an event with no `data:`, is
 * none; `id:` and `retry:` are the client's and are left.
 */
export class EventReader {
  private rest = '';
  private readonly text = new TextDecoder();

  constructor(private readonly said: (e: StreamEvent) => void) {}

  push(chunk: Buffer) {
    this.rest += this.text.decode(chunk, { stream: true });
    for (let end = END.exec(this.rest); end; end = END.exec(this.rest)) {
      const block = this.rest.slice(0, end.index);
      this.rest = this.rest.slice(end.index + end[0].length);
      this.event(block);
    }
    if (this.rest.length <= MAX_PENDING) return;
    this.event(this.rest);
    this.rest = '';
  }

  private event(block: string) {
    let name: string | undefined;
    const data: string[] = [];
    for (const line of block.split(/\r\n|\r|\n/)) {
      if (line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon < 0 ? line : line.slice(0, colon);
      const value = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
      if (field === 'event') name = value;
      else if (field === 'data') data.push(value);
    }
    if (data.length === 0) return;
    this.said({
      ...(name && { event: name }),
      data: data.join('\n'),
      bytes: Buffer.byteLength(block),
    });
  }
}
