/** How long a listing waits for one answer before it goes on: simctl's first after a boot takes seconds. */
const WAIT_MS = 3_000;

/**
 * What the sidebar asks of tools and phones, one question at a time for each of them, so that a slow one holds no other
 * row up: its last answer stands meanwhile. A question is waited for once, by the listing that asked it; those after it
 * take the answer when it is there.
 */
export class Asked<K, V> {
  private readonly asking = new Map<K, { since: number; answer: Promise<V> }>();
  private readonly answered = new Map<K, V>();

  /** `ask` is given the last answer. `waiting`: it is asked still, and `said` is what it said before, if anything. */
  async of(
    key: K,
    ask: (last: V | undefined) => Promise<V>,
  ): Promise<{ said?: V; waiting: boolean }> {
    const asked = this.asking.get(key) ?? {
      since: Date.now(),
      answer: ask(this.answered.get(key)),
    };
    this.asking.set(key, asked);
    // one refused once its listing has gone on is told to the next
    asked.answer.catch(() => undefined);
    const left = Math.max(0, asked.since + WAIT_MS - Date.now());
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<undefined>((go) => {
      timer = setTimeout(go, left, undefined);
    });
    try {
      const done = await Promise.race([asked.answer.then((said) => ({ said })), late]);
      if (done) {
        this.asking.delete(key);
        this.answered.set(key, done.said);
        return { said: done.said, waiting: false };
      }
    } catch (e) {
      this.asking.delete(key);
      throw e;
    } finally {
      // one left behind held the hub up for the rest of its 3 s, its window long closed
      clearTimeout(timer);
    }
    const last = this.answered.get(key);
    return { ...(last !== undefined && { said: last }), waiting: true };
  }
}
