import { describe, expect, it, vi } from 'vitest';
import { handedBack, heldMarks, marksOf, noteRead } from '../src/hub-marks.js';

/** Who holds each device, as its claim says: two by one agent's server, one by a test run, one by the hub itself. */
const CLAIMS: Record<
  string,
  { pid: number; tool: string; client?: string; as?: string; selected?: boolean }
> = {
  A: { pid: 41, tool: 'appdyno mcp', client: 'Acme Agent', as: 'ios', selected: true },
  B: { pid: 41, tool: 'appdyno mcp', as: 'android' },
  C: { pid: 42, tool: 'appdyno test', selected: true },
  D: { pid: process.pid, tool: 'appdyno hub' },
};

vi.mock('@appdyno/ops', async (actual) => ({
  ...(await actual<typeof import('@appdyno/ops')>()),
  holder: (serial: string) => CLAIMS[serial],
  handoffRequest: (serial: string) => ASKS[serial],
  takenOver: (serial: string) => (serial === 'B' ? { since: 1 } : undefined),
}));

/** What agents ask a person for, by the device. */
const ASKS: Record<string, { id: string; reason: string; client?: string }> = {
  A: { id: 'r1', reason: 'Sign in with the test account', client: 'Acme Agent' },
  E: { id: 'r2', reason: 'Face ID' },
};

describe("the hub's marks", () => {
  it('say who holds a device beside the hub, the name its client gave it, and its default where it holds more', () => {
    const marks = heldMarks(['A', 'B', 'C', 'D', 'E']);
    expect(Object.fromEntries(marks)).toEqual({
      A: { by: 'appdyno mcp', client: 'Acme Agent', as: 'ios', selected: true },
      B: { by: 'appdyno mcp', as: 'android' },
      // the one device of its holder is its default, which says nothing
      C: { by: 'appdyno test' },
    });
  });

  it('say beside the holder what an agent asks a person for there, and that a person has the device', () => {
    expect(Object.fromEntries(marksOf(['A', 'B', 'D', 'E']))).toEqual({
      A: {
        held: { by: 'appdyno mcp', client: 'Acme Agent', as: 'ios', selected: true },
        asks: { reason: 'Sign in with the test account', client: 'Acme Agent' },
      },
      B: { held: { by: 'appdyno mcp', as: 'android' }, taken: true },
      D: {},
      E: { asks: { reason: 'Face ID' } },
    });
  });

  it('say which client could not read the device, until that client reads it or has it', () => {
    const marks = () => marksOf(['F', 'A']);
    noteRead('F', 'Acme Agent', false);
    noteRead('A', 'Acme Agent', false);
    // one that has the device reads it
    expect(marks().get('F')).toEqual({ unread: 'Acme Agent' });
    expect(marks().get('A')).not.toHaveProperty('unread');
    // another client's read says nothing of the one that could not
    noteRead('F', 'Other Agent', true);
    expect(marks().get('F')).toEqual({ unread: 'Acme Agent' });
    noteRead('F', 'Acme Agent', true);
    expect(marks().get('F')).toEqual({});
  });

  it('say to whom the hub gave a device back by itself, by the name its row has', () => {
    expect(handedBack('A', 'iPhone 17 Pro (iOS 27.2)')).toBe(
      'Handed iPhone 17 Pro back to Acme Agent',
    );
    expect(handedBack('B', 'Pixel (work)')).toBe('Handed Pixel (work) back');
    expect(handedBack('E')).toBe('Handed E back');
  });
});
