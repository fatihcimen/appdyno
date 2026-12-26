// `appdyno test` of cloud-run.test.ts on phones of the fake device services, in a process of its own, and its lanes'.
import { DEFAULT_POLICY, secretsOf, ServerContext } from '@appdyno/ops';
import { testCommand } from '../src/test-command.js';
import { fakeServices } from './fake-services.js';

const err = (line: string) => process.stderr.write(`${line}\n`);
// started as the command line is, with the command's word first
process.exitCode = await testCommand(
  process.argv.slice(3),
  (values) =>
    new ServerContext(
      {
        ...DEFAULT_POLICY,
        secrets: secretsOf(),
        // as the command line's own paths are: the whole disk is the person's to name
        writeDirs: ['/'],
        ...(values['allow-cloud'] && { allowCloud: true }),
      },
      [fakeServices(process.env.FAKE_CLOUD_URL ?? '', process.env)],
      { claims: { share: false }, tool: 'appdyno test', say: err },
    ),
  err,
  [process.execPath, process.argv[1] ?? ''],
);
