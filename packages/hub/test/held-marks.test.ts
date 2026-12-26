import { describe, expect, it, vi } from 'vitest';
import { heldMarks } from '../src/hub-list.js';

/** Who holds each device, as its claim says: two by one agent's server, one by a test run, one by the hub itself. */
const CLAIMS: Record<string, { pid: number; tool: string; as?: string; selected?: boolean }> = {
  A: { pid: 41, tool: 'appdyno mcp', as: 'ios', selected: true },
  B: { pid: 41, tool: 'appdyno mcp', as: 'android' },
  C: { pid: 42, tool: 'appdyno test', selected: true },
  D: { pid: process.pid, tool: 'appdyno hub' },
};

vi.mock('@appdyno/ops', async (actual) => ({
  ...(await actual<typeof import('@appdyno/ops')>()),
  holder: (serial: string) => CLAIMS[serial],
}));

describe("the hub's marks", () => {
  it('say who holds a device beside the hub, the name its client gave it, and its default where it holds more', () => {
    const marks = heldMarks(['A', 'B', 'C', 'D', 'E']);
    expect(Object.fromEntries(marks)).toEqual({
      A: { by: 'appdyno mcp', as: 'ios', selected: true },
      B: { by: 'appdyno mcp', as: 'android' },
      // the one device of its holder is its default, which says nothing
      C: { by: 'appdyno test' },
    });
  });
});
