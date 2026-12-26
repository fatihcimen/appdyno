/**
 * The inputs this process has sent each device, from any of its sessions: two clients of one server each have one, and
 * a read one took is not the screen once the other's input went.
 */
const inputsTo = new Map<string, number>();

/** The inputs one session sent its device: what the device had besides came from another session. */
export class InputsSent {
  private own = 0;

  constructor(private readonly serial: string) {}

  /**
   * An input of this session leaves for its device, and is counted again once it is back: a read another session took
   * while it went may hold the screen before it, and is no longer that session's newest.
   */
  sending() {
    this.own++;
    inputsTo.set(this.serial, (inputsTo.get(this.serial) ?? 0) + 1);
  }

  /** The inputs other sessions of this process have sent this device so far. */
  others() {
    return (inputsTo.get(this.serial) ?? 0) - this.own;
  }
}
