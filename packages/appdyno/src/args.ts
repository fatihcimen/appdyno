import { parseArgs as read, type ParseArgsConfig } from 'node:util';
import { noFlag } from '@appdyno/cli';

/**
 * A command's words by its flags, as Node reads them: one it does not have is refused with the one that was meant, where
 * Node's own words speak of positional arguments.
 */
export const parseArgs = ((config: ParseArgsConfig = {}) => {
  try {
    return read(config);
  } catch (e) {
    if ((e as { code?: unknown }).code !== 'ERR_PARSE_ARGS_UNKNOWN_OPTION') throw e;
    const options = config.options ?? {};
    const { tokens } = read({ ...config, strict: false, tokens: true });
    const strange = tokens.find((t) => t.kind === 'option' && !Object.hasOwn(options, t.name));
    if (strange?.kind !== 'option') throw e;
    throw Object.assign(new Error(noFlag(strange.rawName, Object.keys(options)), { cause: e }), {
      code: 'ERR_PARSE_ARGS_UNKNOWN_OPTION',
    });
  }
}) as typeof read;
