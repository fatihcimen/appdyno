import { esc, PAGE_MARK } from '@appdyno/core';
import {
  driftLines,
  factsOf,
  faultLines,
  failureOf,
  gateLines,
  holdsLines,
  needsLine,
  notable,
  noteLines,
  saidOf,
  unmeasured,
  verdictLine,
  unsureOf,
  verdictSaid,
  verdictWord,
  wordOf,
  type Evidence,
  type RunCase,
  type RunRecord,
} from '@appdyno/flows';
import { reportPage } from '../report-page.js';

const STYLE = `
.verdict{display:inline-block;font-size:1.75rem;font-weight:700;letter-spacing:-.022em;margin:0;padding:.1rem .8rem;border-radius:10px;color:#fff;background:var(--good)}
.verdict.fail{background:var(--critical)}
.verdict.undecided{background:var(--warning)}
table{border-collapse:collapse;font-size:.86rem}th,td{text-align:left;padding:.3rem .8rem;border-bottom:1px solid var(--edge)}
td a{color:inherit}.ok{color:var(--good)}.flaky{color:var(--warning)}
.step.undecided{border-color:var(--warning)}
ul{padding-left:1.2rem;margin:.4rem 0}`;

const pre = (s: string) => `<pre>${esc(s)}</pre>`;

/** A case's place on the page. */
const anchorOf = (r: RunRecord, c: RunCase) => `c${r.cases.indexOf(c) + 1}`;

/** A failed attempt's files, each where the page can show or lead to it. */
function evidenceHtml(e: Evidence) {
  const link = (key: keyof Evidence, says: string) =>
    e[key] === undefined ? [] : [`<a href="${esc(e[key])}">${esc(says)}</a>`];
  const links = [
    ...link('tree', 'the screen as a tree'),
    ...link('log', "the app's last log lines"),
    ...link('crash', 'its crash reports'),
  ];
  return {
    shot: e.shot
      ? `<img alt="the screen at the failure" src="${esc(e.shotMarked ?? e.shot)}">`
      : '',
    rest: [
      ...(e.video === undefined
        ? []
        : [
            `<video controls src="${esc(e.video)}"></video>`,
            '<p class="note">A video is NOT painted over: anything the screen showed is in it.</p>',
          ]),
      ...(links.length > 0 ? [`<p class="note">${links.join(' · ')}</p>`] : []),
    ].join(''),
  };
}

/** The video of each go at a case that passed, kept with `--video always`: a link each. */
const passedVideos = (c: RunCase) =>
  c.attempts
    .filter((a) => a.outcome === 'passed' && a.evidence.video !== undefined)
    .map(
      (a) =>
        `<p class="note"><a href="${esc(String(a.evidence.video))}">${c.attempts.length > 1 ? `attempt ${a.n}'s video` : 'its video'}</a>, NOT painted over</p>`,
    )
    .join('');

function caseHtml(r: RunRecord, c: RunCase) {
  const last = failureOf(c);
  const seen = last ? evidenceHtml(last.evidence) : { shot: '', rest: '' };
  const needs = needsLine(c.needs);
  const changed = Object.entries(c.start.changed).map(([k, v]) => `${k} (${v})`);
  const earlier = c.attempts.filter((a) => a !== last && a.failure);
  // a file a busy host kept from being measured is as undecided as the run, not failed, as its cell in the grid says
  const busy = unmeasured(c);
  const words = [
    `<h3 id="${anchorOf(r, c)}"><span class="${busy ? 'flaky' : 'bad'}">${wordOf(c)}</span>${esc(c.label)} <span class="note">${esc(c.device)}, ${c.ms} ms${c.attempts.length > 1 ? `, ${c.attempts.length} attempts` : ''}</span></h3>`,
    `<p>${esc(saidOf(c))}</p>`,
    ...(last?.failure?.step ? [pre(last.failure.step)] : []),
    ...(last?.failure ? [pre(last.failure.detail)] : []),
    ...(c.teardown && !c.teardown.ok ? [pre(c.teardown.failed.join('\n'))] : []),
    ...(c.cleanup && !c.cleanup.ok ? [pre(c.cleanup.failed.join('\n'))] : []),
    `<p class="note">To run it alone${needs ? `, ${esc(needs)}, then` : ''}:</p>`,
    pre(c.rerun),
    `<p class="note">${esc(
      [
        ...(c.app
          ? [
              `app ${c.app.id}${c.app.version ? ` ${c.app.version}` : ''}${c.app.build ? ` (${c.app.build})` : ''}`,
            ]
          : []),
        changed.length > 0
          ? `changed on the device by this tool when it began: ${changed.join(', ')}`
          : 'nothing on the device had been changed by this tool when it began',
        ...(c.start.setup ? [`after the setup of ${c.start.setup.join(', ')}`] : []),
      ].join(' · '),
    )}</p>`,
    seen.rest,
    ...earlier.map(
      (a) =>
        `<details><summary>attempt ${a.n}: ${esc(a.failure?.message ?? '')}</summary>${pre(a.failure?.detail ?? '')}${evidenceHtml(a.evidence).rest}</details>`,
    ),
    passedVideos(c),
    ...(c.out ? [`<details><summary>the steps that ran</summary>${pre(c.out)}</details>`] : []),
  ].join('');
  return `<article class="step card ${busy ? 'undecided' : 'failed'}"><div>${words}</div>${seen.shot}</article>`;
}

/** A line that ends in a page's address, as a device service's session, leads there. */
const linked = (line: string) => line.replace(/https:\/\/\S+$/, '<a href="$&">$&</a>');

/** Every file against every device, each cell leading to its case. */
function gridHtml(r: RunRecord) {
  const devices = [...new Set(r.cases.map((c) => c.device))];
  const labels = [...new Set(r.cases.map((c) => c.label))];
  const cell = (label: string, device: string) => {
    const c = r.cases.find((x) => x.label === label && x.device === device);
    if (!c) return '<td class="note">not on it</td>';
    // a file a busy host kept from being measured is as undecided as the run, not failed
    const busy = unmeasured(c);
    const failed = c.outcome !== 'passed' && c.outcome !== 'flaky' && !busy;
    const word = c.outcome === 'not_run' ? 'not run' : c.outcome;
    const gate = busy ? undefined : c.measured?.outcome;
    return `<td class="${failed ? 'bad' : c.outcome === 'flaky' || busy ? 'flaky' : 'ok'}"><a href="#${anchorOf(r, c)}">${word}</a>${c.teardown && !c.teardown.ok ? ' <span class="bad">teardown failed</span>' : ''}${c.cleanup && !c.cleanup.ok ? ' <span class="bad">cleanup failed</span>' : ''}${gate === 'regression' || gate === 'inconclusive' ? ` <span class="${gate === 'regression' ? 'bad' : 'flaky'}">measured: ${gate}</span>` : ''}${c.drift ? ' <span class="flaky">drift</span>' : ''}</td>`;
  };
  return [
    '<table>',
    `<tr><th>file</th>${devices.map((d) => `<th>${esc(d)}</th>`).join('')}</tr>`,
    ...labels.map((l) => `<tr><td>${esc(l)}</td>${devices.map((d) => cell(l, d)).join('')}</tr>`),
    '</table>',
  ];
}

/**
 * A whole run as one page: the verdict, what was tested and on what, what the folder holds, every file against every
 * device, then the cases to look at, failed first, each with its step, its error, its picture and the command that
 * runs it alone; the passed ones folded. Its pictures and videos are files beside it, so the folder is the report.
 */
export function testPage(r: RunRecord) {
  const look = notable(r);
  const passed = r.cases.filter((c) => !look.includes(c));
  const body = [
    `<header class="bar"><h1>${PAGE_MARK}appdyno <span>test report</span></h1></header>`,
    `<p class="verdict${{ FAIL: ' fail', INCONCLUSIVE: ' undecided', PASS: unsureOf(r) ? ' undecided' : '' }[verdictWord(r)]}">${verdictSaid(r)}</p>`,
    ...(r.why.length > 0 ? [`<p class="bad">${esc(r.why.join('; '))}</p>`] : []),
    ...noteLines(r).map((l) => `<p class="flaky">${esc(l)}</p>`),
    `<p class="facts">${esc(verdictLine(r))}</p>`,
    ...[...gateLines(r), ...driftLines(r)].map((l) => `<p class="facts">${esc(l)}</p>`),
    // the sweep's table, its columns lined up as the terminal shows them
    ...[faultLines(r.cases).join('\n')].flatMap((t) => (t ? [`<pre>${esc(t)}</pre>`] : [])),
    `<ul class="note">${factsOf(r)
      .map((f) => `<li>${linked(esc(f))}</li>`)
      .join(
        '',
      )}<li>${esc(`${r.began} to ${r.ended}`)}</li>${r.command.length > 0 ? `<li>${esc(r.command.join(' '))}</li>` : ''}</ul>`,
    '<h2>What this folder holds</h2>',
    `<ul class="note">${holdsLines(r.contents)
      .map((l) => `<li>${esc(l)}</li>`)
      .join('')}</ul>`,
    '<p class="note">Read that before you send it to anyone. This page alone is not the report: its pictures and videos are files beside it, and <code>appdyno test share</code> packs the folder, with the kinds you choose left out.</p>',
    '<h2>Files and devices</h2>',
    ...gridHtml(r),
    `<h2>To look at (${look.length})</h2>`,
    ...(look.length === 0
      ? [
          `<p class="note">no file failed, and none was flaky${gateLines(r).length > 0 ? ': what the gate said of the measured files is above' : ''}</p>`,
        ]
      : []),
    ...look.map((c) => caseHtml(r, c)),
    `<details><summary>Passed (${passed.length})</summary>`,
    ...passed.map(
      (c) =>
        `<h3 id="${anchorOf(r, c)}">${esc(c.label)} <span class="note">${esc(c.device)}, ${c.ms} ms</span></h3>${passedVideos(c)}${c.out ? pre(c.out) : ''}`,
    ),
    '</details>',
  ];
  return reportPage(`appdyno test ${verdictSaid(r)}`, body.join('\n'), STYLE);
}
