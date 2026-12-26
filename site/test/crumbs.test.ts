import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crumbsOf } from '../src/docs/crumbs.ts';

const trail = (path: string, title: string) =>
  crumbsOf(path, title).itemListElement.map((crumb) => [crumb.position, crumb.name, crumb.item]);

test('a page of the docs stands under the site and the docs, in its language', () => {
  assert.deepEqual(trail('/docs/guides/flows/', 'Flows'), [
    [1, 'appdyno', 'https://appdyno.dev/'],
    [2, 'Docs', 'https://appdyno.dev/docs/'],
    [3, 'Flows', 'https://appdyno.dev/docs/guides/flows/'],
  ]);
  assert.deepEqual(trail('/tr/docs/guides/flows/', 'Flow’lar'), [
    [1, 'appdyno', 'https://appdyno.dev/tr/'],
    [2, 'Belgeler', 'https://appdyno.dev/tr/docs/'],
    [3, 'Flow’lar', 'https://appdyno.dev/tr/docs/guides/flows/'],
  ]);
});

test("the docs' index is the end of its own trail", () => {
  assert.deepEqual(trail('/docs/', 'Documentation'), [
    [1, 'appdyno', 'https://appdyno.dev/'],
    [2, 'Docs', 'https://appdyno.dev/docs/'],
  ]);
  assert.equal(trail('/tr/docs/', 'Belgeler').length, 2);
});
