import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchorOf, clientsOf, setupIn, setupsOf, withClients } from '../src/clients.ts';
import { LANGS } from '../src/site.ts';

// made-up clients: a real one's name is written only where the repository keeps them
const GUIDE = [
  '## On this Mac',
  '### Some Tool and its app',
  'Both read one file, `~/.some/config.toml`.',
  '',
  '1. Run `appdyno install`. By hand, add this to the file:',
  '',
  '   ```toml',
  '   [servers.appdyno]',
  '   command = "npx"',
  '   ```',
  '',
  '2. Check: `some mcp list` shows it as `enabled`.',
  '### Other',
  '1. Run `appdyno install`, or `other mcp add appdyno npx -y appdyno mcp`. It keeps `~/.other/settings.json`.',
  '2. Check: `other mcp list`.',
  '### Other Editor',
  '1. Run `appdyno install`, or add this to `~/Other Editor/mcp.json`:',
  '   ```json',
  '   {}',
  '   ```',
  '2. Check: `MCP: List Servers` in its palette.',
  '### Other Desktop',
  '1. Run `appdyno install`.',
  '## Further on',
].join('\n');

test("a client's setup is its guide section's command, or its file and what goes in it, and its check", () => {
  assert.deepEqual(setupIn(GUIDE, 'Some Tool'), {
    name: 'Some Tool and its app',
    anchor: 'some-tool-and-its-app',
    file: '~/.some/config.toml',
    text: '[servers.appdyno]\ncommand = "npx"',
    check: 'some mcp list',
  });
  assert.deepEqual(setupIn(GUIDE, 'Other'), {
    name: 'Other',
    anchor: 'other',
    add: 'other mcp add appdyno npx -y appdyno mcp',
    check: 'other mcp list',
  });
  assert.equal(setupIn(GUIDE, 'Other Editor').check, 'MCP: List Servers');
  // a section gone, or one with no check, stops the build
  assert.throws(() => setupIn(GUIDE, 'Gone'), /no section for Gone/);
  assert.throws(() => setupIn(GUIDE, 'Other Desktop'), /no command and check/);
  assert.equal(anchorOf("appdyno'yu güncel tutmak"), 'appdynoyu-güncel-tutmak');
});

test('each tested client in the README is set up in the clients guide of each language, and named alike in both', () => {
  for (const lang of LANGS) {
    const { names } = clientsOf(lang);
    assert.ok(names.length > 1, lang);
    assert.equal(setupsOf(lang).length, names.length, lang);
    assert.doesNotMatch(withClients(lang, '{tested}; {untried}'), /[{}]/, lang);
  }
  assert.deepEqual(clientsOf('tr').names, clientsOf('en').names);
});
