import { z } from 'zod';
import type { Pieces } from '../catalog.js';
import { mergeOp } from '../merge.js';
import { CHANGE_HINT, DESTRUCTIVE, READ, ToolError } from '../tool.js';

export const listDevices = ({
  list_devices: all,
  device_info: one,
}: Pick<Pieces, 'list_devices' | 'device_info'>) =>
  mergeOp({
    name: 'list_devices',
    title: 'List devices',
    description:
      "List connected phones, simulators and emulators. Returns each one's serial, state, model, whether this server may drive it, who holds it, what blocks it and the fix. selected: true: only the device in use, with OS, screen, agent version and the app in front. To pick one: use_device; one not running: manage_simulator.",
    words: {
      selected: 'only the device in use, in full',
      cloud: 'instead, BrowserStack and TestMu phones, as pixel 16',
    },
    input: z
      .object({ selected: z.boolean().optional(), cloud: z.string().max(100).optional() })
      .strict(),
    annotations: READ,
    parts: [all, one],
    pick: ({ selected, cloud }) => (selected ? [one, {}] : [all, { cloud }]),
  });

/** A fixed place as a caller writes it: 41.01,28.98. */
const PLACE = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/;

export const setDevice = ({
  device_setting: setting,
  set_orientation: turn,
  set_location: place,
  clipboard,
}: Pick<Pieces, 'device_setting' | 'set_orientation' | 'set_location' | 'clipboard'>) =>
  mergeOp({
    name: 'set_device',
    title: 'Device conditions',
    description:
      "Set or read a device condition: dark mode, landscape, GPS location, clipboard, Face ID or fingerprint, memory warning, shake, text size, locale, slow network, battery. With no value it reads, but restore, shake, unlock and memory_warning act. What it sets goes back at the session's end or by restore; the clipboard and one-time acts, as a call, do not. App permissions are manage_app's, the device to drive use_device's. Returns the value; orientation the screen too.",
    words: {
      name: 'restore: put all back; preset: several at once',
      title: 'sms: the sender; preset: the name to save it by',
    },
    input: z
      .object({
        name: z.enum([
          'orientation',
          'location',
          'clipboard',
          // photos into the gallery are transfer_files' to move
          ...setting.input.shape.name.exclude(['media']).options,
        ]),
        value: z
          .string()
          .max(2_000)
          .optional()
          .describe(
            `orientation: ${turn.input.shape.orientation.unwrap().options.join(', ')}; location: lat,lon, a .gpx route, none; clipboard: its text. ${String(setting.input.shape.value.unwrap().description)}`,
          ),
        ...setting.input.omit({ name: true, value: true }).shape,
        app: setting.input.shape.app.describe('locale, app settings; default: the selected app'),
        read: turn.input.shape.read,
      })
      .strict(),
    annotations: DESTRUCTIVE,
    parts: [setting, turn, place, clipboard],
    // the screen is read after a turn alone: a condition answers with its value
    pick: ({ name, value, read, ...a }) => {
      switch (name) {
        case 'orientation':
          return [turn, { ...a, orientation: value, read }, { orientation: 'value' }];
        case 'clipboard':
          return [clipboard, { ...a, text: value }, { text: 'value' }];
        case 'location': {
          // no value reads what this tool fixed, as a device does not tell its location back
          if (value === undefined) return [place, a];
          if (value === 'none') return [place, { ...a, clear: true }];
          if (/\.gpx$/i.test(value)) return [place, { ...a, route: value }];
          const at = PLACE.exec(value);
          if (!at)
            throw new ToolError(
              'location takes value lat,lon, as 41.01,28.98, a .gpx file, or none',
              'INVALID_ARGUMENT',
              CHANGE_HINT,
              false,
            );
          return [place, { ...a, lat: Number(at[1]), lon: Number(at[2]) }];
        }
        default:
          return [setting, { ...a, name, value }];
      }
    },
  });
