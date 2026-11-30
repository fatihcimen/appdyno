import type { AuditIssue } from '@appdyno/protocol';
import { expect, it } from 'vitest';
import { evaluate, must, scanSummary, type LastScan, type UiElement } from '../../src/index.js';
import { CONTEXT, el, ELEMENTS, OBSERVED } from './screen.js';

const APP = 'dev.appdyno.fixture';
const of = (rule: string, scan: { issues: { rule: string; id: string }[] }) =>
  must(
    scan.issues.find((f) => f.rule === rule),
    rule,
  ).id;
const since = (text: string[]) => text.find((l) => l.startsWith('since the last scan'));

// a11y-core §5.2: scan, change the source, rebuild, scan; each scan after the first says what changed, by id
it('says after each rebuild what was fixed, is still failing, is new and is gone', () => {
  const scan = (issues: AuditIssue[], elements: UiElement[], last?: LastScan) =>
    evaluate({ ...OBSERVED, issues }, { ...CONTEXT, elements, ...(last && { last }) });
  const text = (s: ReturnType<typeof scan>) => scanSummary(s.scan, { unit: 'dp', app: APP });

  const first = scan(OBSERVED.issues, ELEMENTS);
  expect(since(text(first))).toBeUndefined();
  const named = of('name', first.scan);
  const faint = of('text-contrast', first.scan);
  const icon = of('nontext-contrast', first.scan);
  const twice = of('duplicate-name', first.scan);
  const clipped = first.scan.issues.filter((f) => f.rule === 'text-clipped').map((f) => f.id);
  const small = of('target-size', first.scan);
  expect(first.scan.issues.find((f) => f.id === named)?.fix?.grep).toBe(
    '@+id/a11y_icon or R.id.a11y_icon',
  );

  // the icon named in its layout: its finding goes, the element stays
  const iconNamed = ELEMENTS.map((e) =>
    e.identifier?.endsWith(':id/a11y_icon') ? { ...e, label: 'Search' } : e,
  );
  const second = scan(
    OBSERVED.issues.filter((i) => i.rule !== 'name'),
    iconNamed,
    first.record,
  );
  const still = second.scan.issues.map((f) => f.id);
  expect([...still].sort()).toEqual([faint, icon, twice, small, ...clipped].sort());
  const said =
    /^since the last scan of (\S+): fixed (\w+); still failing ([\w ]+); new none; gone none$/.exec(
      since(text(second)) ?? '',
    );
  expect([said?.[1], said?.[2]]).toEqual([APP, named]);
  // in the order the last scan kept them, which is not the answer's
  expect(said?.[3]?.split(' ').sort()).toEqual([...still].sort());
  expect(second.scan.issues.every((f) => f.verdict === 'stillFailing')).toBe(true);

  // the faint text taken out of the layout and a new unnamed button put in: gone, never fixed, and new
  const faintAt = ELEMENTS.findIndex((e) => e.identifier?.endsWith(':id/a11y_faint'));
  const added = el('android.widget.ImageButton', [40, 800, 60, 60], {
    identifier: 'dev.appdyno.fixture:id/a11y_new',
    clickable: true,
  });
  const third = scan(
    [
      ...OBSERVED.issues.filter((i) => !['name', 'text-contrast'].includes(i.rule)),
      {
        ...must(
          OBSERVED.issues.find((i) => i.rule === 'name'),
          'name',
        ),
        b: [40, 800, 100, 860],
        element: { c: added.type, id: 'dev.appdyno.fixture:id/a11y_new' },
      },
    ],
    [...iconNamed.filter((_, i) => i !== faintAt), added],
    second.record,
  );
  const fresh = must(
    third.scan.issues.find((f) => f.rule === 'name'),
    'the new one',
  );
  expect(fresh.verdict).toBe('new');
  expect(since(text(third))).toMatch(
    new RegExp(`: fixed none; still failing [\\w ]+; new ${fresh.id}; gone ${faint}$`),
  );
  expect(since(text(third))).not.toContain(named);
});
