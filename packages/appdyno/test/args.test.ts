import { describe, expect, it } from 'vitest';
import { parseArgs } from '../src/args.js';

const options = {
  device: { type: 'string' },
  json: { type: 'boolean' },
  'no-fetch': { type: 'boolean' },
} as const;

const refused = (...args: string[]) => {
  try {
    return parseArgs({ args, options });
  } catch (e) {
    return e as Error & { code?: string };
  }
};

describe("a command's flags", () => {
  it('are read as they are written', () => {
    expect(parseArgs({ args: ['--device', 'S', '--json'], options }).values).toEqual({
      device: 'S',
      json: true,
    });
  });

  it.each([
    ['--devcie', '--device'],
    ['--jso', '--json'],
    ['--fetch', '--no-fetch'],
  ])('%s asks whether %s was meant', (typed, meant) => {
    expect(refused(typed, 'S')).toMatchObject({
      message: `no ${typed} here. Did you mean ${meant}?`,
      code: 'ERR_PARSE_ARGS_UNKNOWN_OPTION',
    });
  });

  it('are listed where none is near what was typed, whose value is said nowhere', () => {
    expect(refused('--colour=red')).toMatchObject({
      message: 'no --colour here; flags: --device --json --no-fetch',
    });
    expect(refused('-x')).toMatchObject({
      message: 'no -x here; flags: --device --json --no-fetch',
    });
    expect(
      (() => {
        try {
          return parseArgs({ args: ['--x'], options: {} });
        } catch (e) {
          return (e as Error).message;
        }
      })(),
    ).toBe('no --x here: this command takes no flags');
  });

  it("say Node's own words for what else is wrong with them", () => {
    expect(refused('--device')).toMatchObject({ code: 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' });
    expect(refused('stray')).toMatchObject({ code: 'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL' });
  });
});
