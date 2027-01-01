import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAPTURE, span } from '../src/capture.ts';
import { EVENTS, NOW } from '../src/components/mac/sample.ts';

test('the drawn window has every request of the sample capture, among the steps and the log, by time', () => {
  assert.equal(EVENTS.filter((event) => event.kind === 'asked').length, CAPTURE.length);
  for (const kind of ['agent', 'you', 'logged'])
    assert.ok(
      EVENTS.some((event) => event.kind === kind),
      kind,
    );
  const times = EVENTS.map((event) => event.t);
  assert.deepEqual(
    times,
    times.toSorted((a, b) => a - b),
  );
  for (const { t, ms } of EVENTS) assert.ok(t >= 0 && t + ms <= span);
});

test('what failed in it is what failed in the capture, and a line of the log that says so', () => {
  const bad = EVENTS.filter((event) => event.bad);
  assert.equal(
    bad.filter((event) => event.kind === 'asked').length,
    CAPTURE.filter((call) => call.is.includes('bad')).length,
  );
  for (const { came } of bad.filter((event) => event.kind === 'asked'))
    assert.match(came, /^(\d{3})?$/);
  // the moment shown is the one the failed checkout was answered at
  const answered = CAPTURE.find((call) => call.status === 500);
  assert.equal(NOW, (answered?.at ?? 0) + (answered?.ms ?? 0));
});
