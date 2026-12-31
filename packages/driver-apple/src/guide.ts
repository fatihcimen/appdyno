import { needBeside, step, type PhoneLook, type PhoneSteps } from '@appdyno/core';
import { phoneRunner } from './teams.js';
import { pairedPhones } from './wifi-paired.js';

/**
 * A runner's steps: signed for this phone; then, where the phone refused to start it until its developer is trusted, as
 * it does a free team's, that trust, ticked once the runner answered after.
 */
function signingSteps(serial: string) {
  const signed = phoneRunner.read(serial);
  const { untrusted, hello = '' } = signed ?? {};
  return [
    step('signing', signed !== undefined),
    ...(untrusted ? [step('trust-developer', hello > untrusted)] : []),
  ];
}

/** An iPhone's steps: one a driver hears of, or one on the USB bus it has not. */
export function iphoneGuide({ phone, usb, has, ahead }: PhoneLook): PhoneSteps | undefined {
  if (!phone && !ahead && !usb.some((u) => u.maker === 'apple')) return undefined;
  const trusted =
    phone !== undefined && !['not-connected', 'not-trusted'].includes(phone.need ?? '');
  return {
    maker: 'apple',
    hand: 'ios',
    steps: [
      ...(has('xcode') ? [] : [step('get-xcode', false)]),
      step('trust', trusted),
      step('developer-mode', trusted && phone.need !== 'developer-mode-off'),
      // driven with nothing installed, a phone needs the runner only to be measured
      ...(phone && phone.drive !== 'bare' ? signingSteps(phone.serial) : []),
    ],
    ...(phone?.drive && { drive: phone.drive }),
    ...needBeside(phone?.need, ['not-connected', 'not-trusted', 'developer-mode-off']),
    ...(trusted &&
      phone.link === 'USB' && {
        wifi: { way: 'cable', paired: pairedPhones().includes(phone.serial) },
      }),
  };
}
