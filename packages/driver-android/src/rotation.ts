import { sleep } from '@appdyno/core';
import { DeviceError } from '@appdyno/protocol';
import { putUnderHome } from './home-turn.js';

/** How long the system may take to write a lock of its own after a user rotation, and how often the lock is asked again. */
const HOLDS_MS = 300;
const ASKS = 3;

/** The rotation lock (`1` turns by the sensor) and the user rotation, as `settings get` says them: `null` where unset. */
type Pair = { lock: string; turn: string };

/**
 * What a turn of the screen sets. A Xiaomi, folding or not, keeps the two once more for an inner screen: a turn writes
 * both pairs, and a put of the first left the second turned for good.
 */
const KEYS = [
  'accelerometer_rotation',
  'user_rotation',
  'accelerometer_rotation_inner',
  'user_rotation_inner',
];

/** What follows "(now" is no part of how the screen stands: two readings that differ there alone are alike. */
const SAID =
  /^auto-rotate (\d+|null), rotation (\d+|null)(?: \(now (\d+) and (\d+) for an inner screen\))?$/;

/**
 * Where a put back says itself, the rotation before the lock. The agent undoes a person's turn in a window once the
 * session that turned the screen after it put its own back, which the settings alone do not tell where the system wrote
 * over them. On the device and in the same command, as a host that puts back may have no agent. The agent's `PUT_BACK`.
 */
const PUT_BACK = 'debug.appdyno.turn_back';

/** A value as `get` says one, taken apart. */
function parted(value: string): { screen: Pair; inner?: Pair } | undefined {
  const [, lock, turn, innerLock, innerTurn] = SAID.exec(value) ?? [];
  if (!lock || !turn) return undefined;
  const screen = { lock, turn };
  return innerLock && innerTurn
    ? { screen, inner: { lock: innerLock, turn: innerTurn } }
    : { screen };
}

const put = (key: string, v: string) =>
  v === 'null' ? `settings delete system ${key}` : `settings put system ${key} ${v}`;

/** The device's rotation, read as one value and put back by it. */
export class AndroidRotation {
  constructor(private readonly sh: (command: string) => Promise<string>) {}

  async get() {
    const out = await this.sh(KEYS.map((k) => `settings get system ${k}`).join('; '));
    const [lock = '', turn = '', innerLock = '', innerTurn = ''] = out
      .split('\n')
      .map((l) => l.trim());
    const screen = `auto-rotate ${lock}, rotation ${turn}`;
    const inner = `${screen} (now ${innerLock} and ${innerTurn} for an inner screen)`;
    return SAID.test(inner) ? inner : screen;
  }

  async set(value: string) {
    const was = parted(value);
    if (!was)
      throw new DeviceError('INVALID_ARGUMENT', `orientation: as get reads it, not ${value}`);
    const { screen, inner } = was;
    const locks = [
      put('accelerometer_rotation', screen.lock),
      ...(inner
        ? [put('user_rotation_inner', inner.turn), put('accelerometer_rotation_inner', inner.lock)]
        : []),
    ].join('; ');
    // the user rotation first: the lock's return turns the screen by the sensor, or to it
    const said = `setprop ${PUT_BACK} '${screen.turn} ${screen.lock}'`;
    const puts = `${put('user_rotation', screen.turn)}; ${locks}; ${said}`;
    await (screen.lock === '0' ? putUnderHome(this.sh, puts) : this.sh(puts));
    // the system answers a turn a moment after it, over what was put meanwhile: a Xiaomi with a lock of its own, and
    // SystemUI with a rotation of 0, once a locked screen came to stand upright. Asked again until it holds
    for (let i = 0; i < ASKS; i++) {
      await sleep(HOLDS_MS);
      const now = parted(await this.get());
      // a screen that turns by its sensor holds as asked whatever user rotation the system wrote beside it
      const turned = screen.lock === '1' || now?.screen.turn === screen.turn;
      const alike = now?.inner?.lock === inner?.lock && now?.inner?.turn === inner?.turn;
      if (turned && now?.screen.lock === screen.lock && (!inner || alike)) return;
      await this.sh(turned ? locks : puts);
    }
  }
}
