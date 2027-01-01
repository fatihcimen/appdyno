export {
  BROWSER_CLIENTS,
  CLIENTS,
  clientApp,
  clientNamed,
  type Client,
  type Named,
  type Stdio,
} from './clients.js';
export { clientRows, entryCommand, entryEnv, type ClientRow } from './client-state.js';
export { folded, settingFor, settingWords } from './always-allow.js';
export { apply, changes, linesOf, type Outcome } from './client-file.js';
export { fileOf, install, outcomeFor } from './install.js';
export { installInProject } from './project.js';
export type { Found } from './install-end.js';
export { download } from './appcast.js';
export { appCommand, installCheck, installedBy, manifestOf, serverOf } from './installed.js';
export { followMove, putOnPath, takeOffPath } from './on-path.js';
export { commandIn, DOCK_PATH, forTheDock, personPath, personPathSoon } from './person-path.js';
export { verifyRelease, type Run } from './release.js';
export { update } from './update.js';
export * from './commands.js';
export { nearest, noFlag } from './nearest.js';
