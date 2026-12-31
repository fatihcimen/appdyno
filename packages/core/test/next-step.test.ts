import { describe, expect, it } from 'vitest';
import { inCall } from '../src/call.js';
import { again, asCommands, nextStep } from '../src/next-step.js';

/** As an agent hears it over MCP, and as a person at a terminal does. */
const both = async (say: () => string) => ({
  agent: await inCall({ callsTools: true }, () => Promise.resolve(say())),
  terminal: await inCall({ client: 'Terminal', yes: '--yes' }, () => Promise.resolve(say())),
});

describe('the next step', () => {
  it('is a call for an agent, and the command at a terminal', async () => {
    expect(
      await both(() => nextStep('run_flow', { action: 'run', file: 'my flows/a.flow', from: 8 })),
    ).toEqual({
      agent: 'run_flow run with file: "my flows/a.flow", from: 8',
      terminal: "appdyno run-flow run 'my flows/a.flow' --from 8",
    });
    expect(
      await both(() =>
        nextStep('check_screen', { check: 'visual_baseline', timeoutMs: 500, inline: false }),
      ),
    ).toEqual({
      agent: 'check_screen visual_baseline with timeoutMs: 500, inline: false',
      terminal: 'appdyno check-screen visual_baseline --timeout-ms 500 --inline false',
    });
  });

  it('gives the shorter command a person types, where there is one', async () => {
    expect(
      await both(() =>
        nextStep(
          'compare_performance',
          { action: 'baseline', replace: true },
          'appdyno perf baseline --replace',
        ),
      ),
    ).toEqual({
      agent: 'compare_performance baseline with replace: true',
      terminal: 'appdyno perf baseline --replace',
    });
  });

  it('gives each value of a flow its own flag, and leaves what is to be filled in out of quotes', async () => {
    expect(await both(() => again({ params: ['USER=…', 'PASSWORD=…'] }))).toEqual({
      agent: 'call again with params: ["USER=…", "PASSWORD=…"]',
      terminal: 'run it again with --param USER=… --param PASSWORD=…',
    });
    expect(await both(() => nextStep('use_device', { app: '<id>' }))).toEqual({
      agent: 'use_device with app: <id>',
      terminal: 'appdyno use-device --app <id>',
    });
    expect(await both(() => again({ devices: ['a', "b's"] }))).toEqual({
      agent: 'call again with devices: ["a", "b\'s"]',
      terminal: `run it again with --devices '["a","b'\\''s"]'`,
    });
  });

  it('is the command where no call is served, as in a test run of the command line', () => {
    expect(nextStep('read_screen')).toBe('appdyno read-screen');
  });
});

describe('a hint read at a terminal', () => {
  const tools = new Map([
    ['manage_app', ['action', 'app']],
    ['use_device', ['device', 'app']],
    ['launch_app', ['app', 'restart', 'probe']],
    ['record_session', ['kind', 'action']],
    ['capture_network', ['action', 'via', 'bodies']],
  ]);

  it('names the commands of its tools, and their flags', () => {
    expect(
      asCommands(
        'manage_app list names the installed apps by id; use_device with app selects one for the calls after',
        tools,
      ),
    ).toBe(
      'appdyno manage-app list names the installed apps by id; appdyno use-device --app selects one for the calls after',
    );
    expect(asCommands('launch_app restart:true probe:true puts it in', tools)).toBe(
      'appdyno launch-app --restart --probe puts it in',
    );
    expect(asCommands('record_session with kind video and action start begins one', tools)).toBe(
      'appdyno record-session --kind video --action start begins one',
    );
    expect(asCommands('capture_network start via=proxy makes one', tools)).toBe(
      'appdyno capture-network start --via proxy makes one',
    );
  });

  it('reads each tool of a sentence with its own arguments', () => {
    expect(asCommands('launch_app with restart and manage_app with app and restart', tools)).toBe(
      'appdyno launch-app --restart and appdyno manage-app --app and restart',
    );
  });

  it('leaves every other word as it is', () => {
    const said = 'the app is gone with action on it: start with bodies kept, and app too';
    expect(asCommands(said, tools)).toBe(said);
    expect(asCommands('appdyno manage-app list, or my_manage_app', tools)).toBe(
      'appdyno manage-app list, or my_manage_app',
    );
  });
});
