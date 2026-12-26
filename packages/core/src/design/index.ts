import { DeviceError } from '@appdyno/protocol';
import { type DesignFrame, frameOfJson } from './frame.js';
import { frameOfMetadata } from './frame-xml.js';

export * from './compare.js';
export * from './delta-e.js';
export * from './figma-api.js';
export { lastFigmaAnswer, SAVE_FIGMA_TOKEN, waitWords } from './figma-call.js';
export { postFigmaComment } from './figma-comment.js';
export { figmaWays, type FigmaWays } from './figma-given.js';
export * from './figma-token.js';
export { tryFigmaToken } from './figma-try.js';
export * from './frame.js';
export * from './frame-a11y.js';
export { attributesOf as xmlAttributes, frameOfMetadata, tagsOf as xmlTags } from './frame-xml.js';
export * from './pictures.js';

/**
 * A design's frame from a file's text: the XML of Figma's get_metadata, or JSON (appdyno's frame, Figma's REST nodes
 * answer, one node of its document). `nodeId` picks one frame of an answer that holds more, `url` gives each node its link.
 */
export function frameOfText(text: string, nodeId?: string, url?: string): DesignFrame {
  if (text.trimStart().startsWith('<')) return frameOfMetadata(text, url);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new DeviceError(
      'INVALID_ARGUMENT',
      "a design file is JSON (appdyno's frame, or Figma's REST nodes answer) or the XML of Figma's get_metadata; this is neither",
    );
  }
  return frameOfJson(value, nodeId, url);
}
