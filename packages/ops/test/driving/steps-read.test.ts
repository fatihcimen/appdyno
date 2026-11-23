import { describe, expect, it } from 'vitest';
import { FakeDevice } from '@appdyno/testing/fake-device.js';
import { connect } from './shared.js';

describe('a batch that fails', () => {
  const failing = async (read: 'none' | 'diff' | 'full') => {
    const { call } = await connect(new FakeDevice());
    return call('run_steps', {
      read,
      steps: [
        { tool: 'tap_screen', selector: { text: 'Form' } },
        { tool: 'tap_screen', selector: { text: 'Kaydet' } },
      ],
    });
  };
  /** The screen as an answer lists it, apart from what a failing step says it found. */
  const SCREEN = /^\d+ elements: /m;

  it('keeps to its own lines with read none, the failing step its whole line', async () => {
    const quiet = await failing('none');
    expect(quiet.data.code).toBe('NOT_FOUND');
    expect(quiet.text).toContain('2. tap_screen failed, the rest were not run: no element matches');
    expect(quiet.text).not.toMatch(SCREEN);
    expect(quiet.data.hint).toMatch(/^read the screen/);
  });

  it('keeps to its own lines where the failing step reads none, whatever the call reads', async () => {
    const { call } = await connect(new FakeDevice());
    for (const step of [
      { tool: 'tap_screen', selector: { text: 'Kaydet' }, read: 'none' },
      // a tool's call as a step, its read its own
      { tool: 'answer_alert', answer: 'Allow', read: 'none' },
    ]) {
      const quiet = await call('run_steps', { steps: [step] });
      expect(quiet.error, step.tool).toBe(true);
      expect(quiet.text, step.tool).not.toMatch(SCREEN);
    }
    // a step that says nothing of it reads as the call does
    const shown = await call('run_steps', {
      read: 'full',
      steps: [{ tool: 'tap_screen', selector: { text: 'Kaydet' } }],
    });
    expect(shown.text).toMatch(SCREEN);
  });

  it('shows the screen with any other read, and says it is above', async () => {
    for (const read of ['diff', 'full'] as const) {
      const shown = await failing(read);
      expect(shown.text, read).toMatch(SCREEN);
      expect(shown.data.hint, read).toMatch(/^the screen now is above/);
    }
  });
});
