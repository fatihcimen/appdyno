import { rmSync } from 'node:fs';
import type { Device, ViewerControl } from '@appdyno/core';
import { byOwnProxy, captures, heldCa, keepCa, readCa, ToolError } from '@appdyno/ops';

/** What an op answered, and its data where it gave any. */
type Called = { answer: { ok: boolean; text: string; hint?: string }; data: unknown };
type Call = (
  name: string,
  op: string,
  args: Record<string, unknown>,
  app?: string,
  theirs?: boolean,
) => Promise<Called>;

export const TRUSTED = 'The certificate is trusted on this device';
export const TRUSTED_ALREADY =
  'The device trusted it already. It was not put there from here, and it stays';
export const TAKEN_BACK = 'The certificate was taken back';
export const STILL_HELD = 'It is still trusted: another program holds it, or the device kept it';
export const NONE_HELD = 'No certificate was put on this device from here';

/** The CA of the capture appdyno's proxy runs for the device, where one runs. */
const captureCa = (serial: string) => {
  const c = captures.read(serial);
  const ca = byOwnProxy(c) ? c?.handle?.ca : undefined;
  return typeof ca === 'string' ? ca : undefined;
};

/** What the Device pane's certificate row shows: the CA this tool put on the device, and whether the capture's can be. */
export function certificateNow(serial: string) {
  const held = heldCa(serial);
  return { ...(held && { held }), ...(captureCa(serial) && { capture: true }) };
}

/**
 * The Device pane's Trust a Certificate: a CA a person picked, read and shown whole before anything is done with it,
 * then put on the device by `set_device certificate`, the op an agent calls, the click on Trust being the yes it asks
 * for. The file is a person's, anywhere on this Mac: a copy of the certificate alone is kept where the op reads, as the
 * one shown, by its SHA-256, and goes once the op has read it. The row shows what the op wrote down, never an answer's
 * word for it.
 */
export function certificateSends(
  device: Device,
  call: Call,
  tell: (name: string, m: Record<string, unknown>) => void,
) {
  const { serial } = device;
  /** The file a person named: `appdyno` is the capture's own CA. */
  const fileOf = (file: string) => {
    if (file !== 'appdyno') return file;
    const ca = captureCa(serial);
    if (!ca) throw new ToolError("No capture by appdyno's proxy runs on this device", 'NOT_FOUND');
    return ca;
  };
  /** The op's answer, in a person's words where it did what was asked, with what the row shows now. */
  const answered = (answer: Called['answer'], done: string) =>
    tell('device', {
      ...answer,
      ...(answer.ok && { text: done }),
      certificate: certificateNow(serial),
    });

  return {
    /** A file a person picked, as it is: whose, until when, its SHA-256, and where only a person can, their steps. */
    deviceCaRead: async ({ args }: ViewerControl<'deviceCaRead'>) => {
      const file = String(args.file);
      try {
        const certificates = device.settings.certificates;
        if (!certificates)
          throw new ToolError('This device takes no CA certificate from appdyno', 'UNSUPPORTED');
        const at = fileOf(file);
        const ca = readCa(at);
        // the steps name the file the person sends the device; the capture's CA sits beside its key, so a person is
        // given a copy of the certificate alone, named by it, to send
        let path = at;
        let steps = await certificates.cannot(path);
        if (steps && file === 'appdyno') {
          path = keepCa(
            at,
            ca.sha256,
            `ca-${ca.sha256.replaceAll(':', '').slice(0, 12).toLowerCase()}.pem`,
          );
          steps = await certificates.cannot(path);
        }
        tell('device', {
          ca: {
            file,
            path,
            who: ca.who,
            valid: ca.valid,
            sha256: ca.sha256,
            ...(steps && { steps }),
          },
        });
      } catch (e) {
        tell('device', { ok: false, text: (e as Error).message });
      }
    },

    /** The one the person was shown, by its SHA-256, trusted: their click is the yes the op would ask for. */
    deviceCaTrust: async ({ args }: ViewerControl<'deviceCaTrust'>) => {
      const file = String(args.file);
      const sha256 = String(args.sha256);
      let kept: string | undefined;
      try {
        if (file === 'appdyno' && readCa(fileOf(file)).sha256 !== sha256)
          throw new ToolError("The capture's CA is not the one that was read", 'INVALID_ARGUMENT');
        kept = file === 'appdyno' ? undefined : keepCa(file, sha256);
        const value = kept ?? 'appdyno';
        const { answer, data } = await call(
          'device',
          'set_device',
          { name: 'certificate', value },
          undefined,
          true,
        );
        // what went on is what the person was shown, or it comes off again
        if (answer.ok && (data as { value?: unknown } | undefined)?.value !== sha256) {
          await call('device', 'set_device', { name: 'certificate', value: 'none' });
          throw new ToolError(
            'The device was given another certificate, and it was taken back',
            'INTERNAL',
          );
        }
        answered(answer, heldCa(serial)?.sha256 === sha256 ? TRUSTED : TRUSTED_ALREADY);
      } catch (e) {
        tell('device', {
          ok: false,
          text: (e as Error).message,
          certificate: certificateNow(serial),
        });
      } finally {
        if (kept) rmSync(kept, { force: true });
      }
    },

    /** What this tool put on the device, taken back; one another process holds stays, and is said to. */
    deviceCaBack: async () => {
      const was = heldCa(serial);
      const { answer } = await call('device', 'set_device', { name: 'certificate', value: 'none' });
      answered(answer, !was ? NONE_HELD : heldCa(serial) ? STILL_HELD : TAKEN_BACK);
    },
  };
}
