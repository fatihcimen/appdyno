// A command an entry could run, for what a client would find. As a stdio server it answers `initialize` and `tools/list`.
// With `FAKE_DEVICES`, a list as `list_devices` gives it, it has that tool and `read_screen` too, which `FAKE_SCREEN` makes
// refuse or never answer; each call is a line of the file `FAKE_CALLS` names. With `http` it stands in for
// `appdyno mcp --http`: it says its address, says a taken port is taken, and ends with stdin.
import { createInterface } from 'node:readline';

const [mode] = process.argv.slice(2);

if (mode === 'http') {
  const port = process.argv[process.argv.indexOf('--http') + 1]?.split(':')[1];
  if (port === process.env.FAKE_TAKEN) {
    process.stderr.write('listen EADDRINUSE: address already in use\n');
    process.exit(1);
  }
  if (process.env.FAKE_ARGS)
    (await import('node:fs')).writeFileSync(process.env.FAKE_ARGS, process.argv.join(' '));
  process.stderr.write(`appdyno mcp: http://127.0.0.1:${String(port)}/mcp\n`);
  process.stdin.resume();
  process.stdin.once('close', () => process.exit(0));
  process.once('SIGTERM', () => process.exit(0));
} else {
  /**
   * @param {unknown} id
   * @param {unknown} result
   */
  const answer = (id, result) =>
    process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id, result })}\n`);
  /** @type {unknown} */
  const devices = process.env.FAKE_DEVICES && JSON.parse(process.env.FAKE_DEVICES);
  const names = ['one', ...(devices ? ['list_devices', 'read_screen'] : [])];
  /**
   * @param {string} name
   * @param {unknown} args
   */
  const called = async (name, args) => {
    if (process.env.FAKE_CALLS)
      (await import('node:fs')).appendFileSync(
        process.env.FAKE_CALLS,
        `${name} ${JSON.stringify(args ?? {})}\n`,
      );
    if (name === 'list_devices')
      return { content: [{ type: 'text', text: 'devices' }], structuredContent: { devices } };
    if (process.env.FAKE_SCREEN === 'slow') return undefined;
    return process.env.FAKE_SCREEN === 'refused'
      ? { isError: true, content: [{ type: 'text', text: 'DEVICE_CLAIMED: another has it' }] }
      : { content: [{ type: 'text', text: 'a screen' }] };
  };
  for await (const line of createInterface({ input: process.stdin })) {
    // what the client under test sends: `params` as `initialize` has it
    /** @type {unknown} */
    const message = JSON.parse(line);
    const { id, method, params } =
      /** @type {{ id: unknown; method: unknown; params: { protocolVersion: unknown; name: string; arguments: unknown } }} */ (
        message
      );
    if (method === 'initialize')
      answer(id, {
        protocolVersion: params.protocolVersion,
        capabilities: { tools: {} },
        serverInfo: { name: 'fake', version: '1' },
      });
    if (method === 'tools/list')
      answer(id, { tools: names.map((name) => ({ name, inputSchema: { type: 'object' } })) });
    if (method === 'tools/call') {
      const result = await called(params.name, params.arguments);
      if (result) answer(id, result);
    }
  }
}
