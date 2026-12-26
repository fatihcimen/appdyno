#!/usr/bin/env node
/**
 * Draws the icons a browser, a phone's home screen and a search engine ask for by name, into public/: the mark, as
 * scripts/icon-art.mjs draws it, at 32 and 48 pixels in favicon.ico, and the app's face at 180 for a phone. Needs a
 * Mac, as scripts/build-icons.mjs does.
 *
 *   pnpm --filter @appdyno/site icons
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { faces, render } from '../../scripts/build-icons.mjs';
import { SERVER_ICON, iosIcon } from '../../scripts/icon-art.mjs';

const to = fileURLToPath(new URL('../public/', import.meta.url));
const made = mkdtempSync(join(tmpdir(), 'appdyno-favicon-'));

/** @param {number} px */
const mark = (px) => {
  const png = join(made, `${px}.png`);
  render(SERVER_ICON.replace('<svg ', `<svg width="${px}" height="${px}" `), png);
  return readFileSync(png);
};
/**
 * An .ico of PNGs: a header, an entry of 16 bytes for each picture, then the pictures.
 * @param {[number, Buffer][]} pictures
 */
const ico = (pictures) => {
  const head = Buffer.alloc(6 + 16 * pictures.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pictures.length, 4);
  let at = head.length;
  pictures.forEach(([px, png], i) => {
    const entry = 6 + 16 * i;
    head[entry] = px;
    head[entry + 1] = px;
    head.writeUInt16LE(1, entry + 4);
    head.writeUInt16LE(32, entry + 6);
    head.writeUInt32LE(png.length, entry + 8);
    head.writeUInt32LE(at, entry + 12);
    at += png.length;
  });
  return Buffer.concat([head, ...pictures.map(([, png]) => png)]);
};

writeFileSync(join(to, 'favicon.ico'), ico([32, 48].map((px) => [px, mark(px)])));
render(iosIcon(180, faces().face), join(to, 'apple-touch-icon.png'));
rmSync(made, { recursive: true, force: true });
