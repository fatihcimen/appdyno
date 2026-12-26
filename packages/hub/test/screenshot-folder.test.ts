import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { SCREENSHOT_FOLDER_GONE, savedWords, screenshotFolder } from '../src/controls.js';

const root = mkdtempSync(join(tmpdir(), 'appdyno-shots-'));
const shut = join(root, 'shut');
afterAll(() => {
  if (existsSync(shut)) chmodSync(shut, 0o700);
  rmSync(root, { recursive: true, force: true });
});

describe('the folder a window names for screenshots', () => {
  it('is taken only as an absolute path to a folder there that may be written to', () => {
    const folder = join(root, 'Shots');
    mkdirSync(folder);
    expect(screenshotFolder(folder)).toBe(folder);
  });

  it('is no folder where it names a file, nothing, a relative path, or what is not a path', () => {
    const file = join(root, 'shot.png');
    writeFileSync(file, '');
    expect(screenshotFolder(file)).toBeUndefined();
    expect(screenshotFolder(join(root, 'gone'))).toBeUndefined();
    expect(screenshotFolder('Shots')).toBeUndefined();
    expect(screenshotFolder('../Shots')).toBeUndefined();
    expect(screenshotFolder({ path: root })).toBeUndefined();
    expect(screenshotFolder(undefined)).toBeUndefined();
  });

  it('is none where it cannot be written to, and none is ever made', () => {
    mkdirSync(shut);
    chmodSync(shut, 0o500);
    expect(screenshotFolder(shut)).toBeUndefined();
    expect(screenshotFolder(join(root, 'never'))).toBeUndefined();
    expect(existsSync(join(root, 'never'))).toBe(false);
  });
});

describe('where a screenshot went, in words', () => {
  it('names the folder chosen, or says why it went to the Desktop', () => {
    expect(savedWords('/Users/a/Shots', '/Users/a/Shots', false)).toBe('Saved to Shots');
    expect(savedWords('/Users/a/Shots', '/Users/a/Shots', true)).toBe('Saved to Shots and copied');
    expect(savedWords(undefined, undefined, false)).toBe('Saved to the Desktop');
    expect(savedWords(undefined, undefined, true)).toBe('Saved to the Desktop and copied');
    expect(savedWords('/Users/a/gone', undefined, false)).toBe(
      `Saved to the Desktop: ${SCREENSHOT_FOLDER_GONE}`,
    );
    expect(savedWords('/Users/a/gone', undefined, true)).toBe(
      `Saved to the Desktop and copied: ${SCREENSHOT_FOLDER_GONE}`,
    );
  });
});
