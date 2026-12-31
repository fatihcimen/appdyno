import { needBeside, step, type PhoneLook, type PhoneSteps } from '@appdyno/core';
import { silentNeed } from './unheard.js';

/** An Android's steps: a phone a driver hears of, or one on the USB bus that adb has not heard of. */
export function androidGuide({ phone, usb, has, ahead }: PhoneLook): PhoneSteps | undefined {
  const ours =
    usb.find((u) => u.serial !== undefined && u.serial === phone?.serial) ??
    usb.find((u) => u.maker !== 'apple');
  if (!phone && !ours && !ahead) return undefined;
  const maker = ours?.maker ?? 'other';
  // listed by adb: one listed from its cable alone has these steps before it
  const heard = phone !== undefined && !silentNeed(phone.state);
  const on = heard || ours?.adb === true;
  const { input = '', install = '' } = phone?.switches ?? {};
  return {
    maker,
    hand: 'android',
    steps: [
      ...(has('adb') ? [] : [step('get-adb', false)]),
      // from a Mac these two are one state: the phone shows no part for adb
      step('developer-options', on, false),
      step('usb-debugging', on, false),
      step('allow', phone?.state === 'device'),
      // a phone of another maker has no such switches, and says so by reading nothing
      ...(maker === 'xiaomi' || input || install
        ? [
            step('xiaomi-security', input === '1', false),
            step('xiaomi-install', install === '1', false),
          ]
        : []),
    ],
    ...needBeside(phone?.need, ['not-trusted', 'debugging-off', 'no-adb']),
    ...(phone?.state === 'device' &&
      phone.link === 'USB' && {
        wifi: { way: 'code', paired: phone.onWifi === true },
      }),
  };
}
