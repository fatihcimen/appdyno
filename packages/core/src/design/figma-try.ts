import { DeviceError } from '@appdyno/protocol';
import { figmaCaller, jsonOf, noteFigmaAnswer, record } from './figma-call.js';
import { figmaLink } from './frame.js';

/** A file's name as Figma gives it, said as one short line of its own. */
const nameOf = (meta: Record<string, unknown>) => {
  const name = record(meta.file)?.name ?? meta.name;
  return typeof name === 'string'
    ? name
        .replace(/\p{Cc}+/gu, ' ')
        .trim()
        .slice(0, 80)
    : '';
};

/**
 * The saved token tried on the file a link names: its details alone, a call of Figma's lightest tier, which reads no
 * frame and keeps nothing but Figma's answer. What it says is what Figma answered: that the token read the file, or
 * the refusal Figma gave, in the words every read of a frame gives it. A scope to comment is the person's word alone:
 * nothing is posted to try it.
 */
export async function tryFigmaToken(link: string): Promise<string> {
  const at = figmaLink(link.trim());
  if (!at)
    throw new DeviceError(
      'INVALID_ARGUMENT',
      'that is no Figma file link',
      "copy a frame's link in Figma, by Copy link to selection",
    );
  const { call } = await figmaCaller(at.fileKey);
  const name = nameOf(await jsonOf(await call(`/v1/files/${at.fileKey}/meta`)));
  const said = name ? `Figma read the details of “${name}”` : "Figma read the file's details";
  noteFigmaAnswer(200, said);
  return said;
}
