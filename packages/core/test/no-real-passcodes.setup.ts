import { join } from 'node:path';
import { keepPasscodeStateIn } from '../src/passcode-folder.js';

/**
 * Runs in every worker of a unit test run, before any test: the plain state of a saved passcode is one folder of this
 * user's, which does not move with the state folder, so a test would read and write the person's own. It is this run's.
 */
keepPasscodeStateIn(join(process.env.APPDYNO_STATE_DIR ?? '', 'passcode-of-the-run'));
