import { handoffRequest, holder, takenOver } from '@appdyno/ops';

/**
 * Who holds a device beside the hub: the command, its client as a person knows it, the name that client gave the device,
 * and where that holder holds more than one, that this is the one its calls act on by default.
 */
export type Held = { by: string; client?: string; as?: string; selected?: true };

/** What a device's row says of the agent on it and of the person: `asks`, what an agent asks a person for there. */
export type Marks = {
  held?: Held;
  asks?: { reason: string; client?: string };
  /** A person has the device: what an agent sends it waits. */
  taken?: true;
  /** The client whose check could not read the device, and has not since. */
  unread?: string;
};

/** Who holds each of these devices beside the hub, as its row says it. */
export function heldMarks(serials: string[]): Map<string, Held> {
  const held = serials.flatMap((serial) => {
    const h = holder(serial);
    return h && h.pid !== process.pid ? [{ serial, h }] : [];
  });
  const several = (pid: number) => held.filter((x) => x.h.pid === pid).length > 1;
  return new Map(
    held.map(({ serial, h }) => [
      serial,
      {
        by: h.tool,
        ...(h.client && { client: h.client }),
        ...(h.as && { as: h.as }),
        ...(h.selected && several(h.pid) && { selected: true as const }),
      },
    ]),
  );
}

/** The client whose last check could not read a device, by the device's serial. */
const unread = new Map<string, string>();

/** What came of a client's check that a person asked to read this device. */
export function noteRead(serial: string, client: string, isRead: boolean) {
  if (!isRead) unread.set(serial, client);
  else if (unread.get(serial) === client) unread.delete(serial);
}

/** What each of these devices' rows says beside what the device is, by its serial. */
export function marksOf(serials: string[]): Map<string, Marks> {
  const held = heldMarks(serials);
  return new Map(
    serials.map((serial) => {
      const h = held.get(serial);
      // one that has the device reads it
      if (h?.client) noteRead(serial, h.client, true);
      const not = unread.get(serial);
      const request = handoffRequest(serial);
      return [
        serial,
        {
          ...(h && { held: h }),
          ...(request && {
            asks: {
              reason: request.reason,
              ...(request.client && { client: request.client }),
            },
          }),
          ...(takenOver(serial) && { taken: true as const }),
          ...(not !== undefined && { unread: not }),
        },
      ];
    }),
  );
}

/** A simulator's or an emulator's system stands in brackets after its name. */
const SYSTEM = / \((?:iOS|Android|API)[^()]*\)$/;

/** That the hub gave a device back by itself, as its session ended with a person still having it: to whom, if known. */
export function handedBack(serial: string, name = serial) {
  const client = holder(serial)?.client;
  return `Handed ${name.replace(SYSTEM, '')} back${client ? ` to ${client}` : ''}`;
}
