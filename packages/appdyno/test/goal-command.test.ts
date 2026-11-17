import { describe, expect, it } from 'vitest';
import { goalCommand } from '../src/goal-command.js';

describe('appdyno goal', () => {
  it('takes one goal by its name, and says what it takes before any device is asked', async () => {
    for (const words of [[], ['reproduce'], ['reproduce_bug', 'check_slowdown']]) {
      const said: string[] = [];
      const code = await goalCommand(
        words,
        () => {
          throw new Error('no device is asked for a word that names no goal');
        },
        (s) => said.push(s),
      );
      expect(code, words.join(' ')).toBe(2);
      expect(said.join('\n')).toContain(
        'usage: appdyno goal reproduce_bug|check_slowdown|make_regression_test',
      );
    }
  });
});
