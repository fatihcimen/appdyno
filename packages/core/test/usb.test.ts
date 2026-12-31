import { describe, expect, it } from 'vitest';
import { phonesIn } from '../src/usb.js';

const block = (
  name: string,
  vendor: number,
  location: number,
) => `+-o ${name}@1  <class IOUSBHostDevice>
    {
      "idVendor" = ${vendor}
      "USB Product Name" = "${name}"
      "locationID" = ${location}
    }
`;

/** A part of a device, as the bus prints it beneath: its place and maker are the device's, and it has no serial. */
const part = (
  name: string,
  vendor: number,
  location: number,
  kind: number,
  under = 0,
) => `  +-o ${name}@0  <class IOUSBHostInterface>
      {
        "idVendor" = ${vendor}
        "USB Product Name" = "${name}"
        "locationID" = ${location}
        "bInterfaceClass" = ${kind}
        "bInterfaceSubClass" = ${under}
      }
`;
const withSerial = (of: string, serial: string) =>
  of.replace('"locationID"', `"kUSBSerialNumberString" = "${serial}"\n      "locationID"`);

describe('phones on a USB bus', () => {
  it('keeps the serial of a phone, which its parts beneath it do not repeat', () => {
    const phone = withSerial(block('REDMI 15C', 0x2717, 1), 'Y9DE');
    expect(phonesIn(phone + part('REDMI 15C', 0x2717, 1, 255))).toEqual([
      { maker: 'xiaomi', name: 'REDMI 15C', serial: 'Y9DE' },
    ]);
  });

  it('knows a phone whose USB debugging is on by the part it shows for it', () => {
    const phone = block('REDMI 15C', 0x2717, 1);
    const files = part('REDMI 15C', 0x2717, 1, 6, 1);
    const adb = part('REDMI 15C', 0x2717, 1, 255, 66);
    expect(phonesIn(phone + files)).toEqual([{ maker: 'xiaomi', name: 'REDMI 15C' }]);
    // in whichever order it shows them
    for (const parts of [files + adb, adb + files])
      expect(phonesIn(phone + parts)).toEqual([{ maker: 'xiaomi', name: 'REDMI 15C', adb: true }]);
  });

  it("takes a phone maker's disk, printer, hub or headset for no phone", () => {
    for (const kind of [3, 7, 8, 9])
      expect(phonesIn(block('PSSD T7', 0x04e8, 1) + part('PSSD T7', 0x04e8, 1, kind))).toEqual([]);
    // what a phone shows with its debugging off: its files, by the class of a camera
    expect(phonesIn(block('SM-S928B', 0x04e8, 1) + part('SM-S928B', 0x04e8, 1, 6))).toHaveLength(1);
  });

  it('finds a phone by who made it, and who makes a Samsung or a Xiaomi matters', () => {
    expect(phonesIn(block('SM-S928B', 0x04e8, 1) + block('2312DRA50G', 0x2717, 2))).toEqual([
      { maker: 'samsung', name: 'SM-S928B' },
      { maker: 'xiaomi', name: '2312DRA50G' },
    ]);
  });

  it('takes what is not a phone for nothing: a hub, or a keyboard of the same maker as an iPhone', () => {
    expect(phonesIn(block('USB 2.0 Hub', 6720, 1) + block('Magic Keyboard', 0x05ac, 2))).toEqual(
      [],
    );
    expect(phonesIn(block('iPhone', 0x05ac, 3))).toEqual([{ maker: 'apple', name: 'iPhone' }]);
  });

  it('counts a device once, though it stands under its hub and again by itself', () => {
    expect(phonesIn(block('Pixel 8', 0x18d1, 7) + block('Pixel 8', 0x18d1, 7))).toHaveLength(1);
  });

  it('says nothing of a bus with nothing on it', () => {
    expect(phonesIn('')).toEqual([]);
  });
});
