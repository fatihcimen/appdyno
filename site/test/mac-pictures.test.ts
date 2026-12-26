import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test("the Mac page shows no popover's picture: the sweep draws one flat, as its glass is not pictured off screen", () => {
  const listed = readFileSync(
    new URL('../src/components/mac/pictures.ts', import.meta.url),
    'utf8',
  );
  assert.doesNotMatch(listed, /surface: 'popover:/);
});
