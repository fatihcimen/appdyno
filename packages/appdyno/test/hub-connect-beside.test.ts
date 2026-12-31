import { androidProvider } from '@appdyno/driver-android';
import { iphoneProvider, simulatorProvider } from '@appdyno/driver-apple';
import type { ListedPhone, UsbPhone } from '@appdyno/core';
import { phonesIn } from '@appdyno/core';
import { expect, it } from 'vitest';
import { guideFor } from '../src/hub-connect.js';

const providers = [androidProvider(), simulatorProvider(), iphoneProvider()];
const IPHONE: ListedPhone = {
  serial: '00008110-000A1B2C3D4E5F60',
  state: 'usb',
  ready: true,
  model: 'iPhone',
  link: 'USB',
};
const ANDROID: ListedPhone = { serial: 'R58M000', state: 'device', ready: true, model: 'SM-1' };
const iphoneOnBus: UsbPhone = {
  maker: 'apple',
  name: 'iPhone',
  serial: '00008110000A1B2C3D4E5F60',
};
const androidOnBus: UsbPhone = { maker: 'samsung', name: 'Galaxy', serial: 'R58M000' };
const guide = (usb: UsbPhone[], phones: ListedPhone[], has = () => true) =>
  guideFor(providers, { usb, phones, has });

it('guides the Android phone on the cable that adb does not list, beside an iPhone that is ready', () => {
  const said = guide([androidOnBus, iphoneOnBus], [IPHONE]);
  expect(said).toMatchObject({ maker: 'samsung', name: 'Galaxy', ready: false });
  expect(said.steps.find((s) => !s.done)?.id).toBe('developer-options');
});

it('offers adb first where this Mac has none, beside an iPhone that is ready', () => {
  const said = guide([iphoneOnBus, androidOnBus], [IPHONE], () => false);
  expect(said.steps.find((s) => !s.done)?.id).toBe('get-adb');
});

it('stays with the phone it lists where each on the cable is listed, and with one a person has to do something for', () => {
  expect(guide([androidOnBus, iphoneOnBus], [ANDROID, IPHONE])).toMatchObject({
    serial: 'R58M000',
  });
  const locked = { ...IPHONE, ready: false, need: 'not-trusted' as const };
  expect(guide([androidOnBus, iphoneOnBus], [locked])).toMatchObject({ serial: IPHONE.serial });
});

it('guides no phone that this server may not drive', () => {
  const left = { ...ANDROID, allowed: false as const };
  expect(guide([androidOnBus, iphoneOnBus], [left, IPHONE])).toMatchObject({
    serial: IPHONE.serial,
  });
});

it('reads the serial a phone shows on the bus', () => {
  const block = [
    '+-o Galaxy@01100000  <class IOUSBHostDevice>',
    '    "idVendor" = 1256',
    '    "USB Product Name" = "Galaxy"',
    '    "locationID" = 17825792',
    '    "kUSBSerialNumberString" = "R58M000"',
  ].join('\n');
  expect(phonesIn(block)).toEqual([androidOnBus]);
});

it('leaves the steps before Allow to a phone the Android driver lists from the cable alone', () => {
  const listed = (need: 'debugging-off' | 'no-adb') => ({
    serial: 'Y9DE',
    state: need,
    ready: false,
    model: 'REDMI 15C',
    link: 'USB' as const,
    need,
  });
  const steps = (need: 'debugging-off' | 'no-adb') =>
    guideFor(providers, {
      usb: [{ maker: 'xiaomi', name: 'REDMI 15C', serial: 'Y9DE' }],
      phones: [listed(need)],
      has: () => need !== 'no-adb',
    });
  const off = steps('debugging-off');
  expect(off.steps.filter((s) => s.done)).toEqual([]);
  expect([off.steps[0]?.id, off.name, off.ready]).toEqual([
    'developer-options',
    'REDMI 15C',
    false,
  ]);
  // its steps say it, and nothing beside them does
  expect(off.need).toBeUndefined();
  expect(steps('no-adb').steps[0]?.id).toBe('get-adb');
});

it('asks for no switch that the cable shows to be on: a phone adb is silent about is to be plugged in again', () => {
  const guide = guideFor(providers, {
    usb: [
      { maker: 'google', name: 'Pixel 8', serial: 'PX8' },
      { maker: 'xiaomi', name: 'REDMI 15C', serial: 'Y9DE', adb: true },
    ],
    phones: [
      { serial: 'Y9DE', state: 'adb-silent', ready: false, link: 'USB', need: 'adb-silent' },
    ],
    has: () => true,
  });
  // the phone it guides is the one that is listed, not the first on the bus
  expect(guide.maker).toBe('xiaomi');
  expect(guide.steps.flatMap((s) => (s.done ? [s.id] : []))).toEqual([
    'developer-options',
    'usb-debugging',
  ]);
  expect(guide.need).toBe('adb-silent');
});
