import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  captures,
  checkRules,
  checkSentTo,
  HAR_DIR,
  inside,
  ruleId,
  ruleLine,
  rulesFromFile,
  type Policy,
} from '@appdyno/ops';
import type { keptSettings } from './window-network-kept.js';

type Called = { answer: { ok: boolean; text: string }; data: Record<string, unknown> | undefined };

/**
 * The scenarios of the project the hub runs in, as a run's `--scenarios` and a flow's `mock from=` name them: each
 * `.rules` file of its `appdyno-network` folder, by its name. Only their names are read here: the op reads a file's
 * rules as it is chosen, as it does a flow's.
 */
function scenarioNames(policy: Policy): string[] {
  let dir: string;
  try {
    dir = inside(policy, join(process.cwd(), HAR_DIR));
  } catch {
    return [];
  }
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => /\.rules$/i.test(f))
    .map((f) => f.replace(/\.rules$/i, ''))
    .sort((a, b) => a.localeCompare(b));
}

/**
 * A scenario a person chooses, as a flow's next scenario does: the rules of the one chosen before go, each by its id,
 * and the op adds the file's as `mock from=` adds them, after the rules that are there. Rules an agent or a person set
 * stay. It is the person's setting as their own rules are, kept past the capture; its lines are a file's and not
 * theirs, held to what any file of rules may do. What is said is the scenarios there are and the one whose rules hold.
 */
export function paneScenarios(
  serial: string,
  policy: Policy,
  kept: ReturnType<typeof keptSettings>,
  op: (args: Record<string, unknown>) => Promise<Called>,
  answer: (m: Record<string, unknown>) => void,
) {
  const ids = () => kept.lines().map(ruleId);
  /** The file's rules added to the capture that runs: which of its rules they are, or why they are none. */
  const added = async (name: string) => {
    const before = new Set(ids());
    const { answer: said } = await op({ action: 'mock', from: `${name}.rules` });
    return said.ok
      ? kept.lines().filter((line) => !before.has(ruleId(line)))
      : { refused: said.text };
  };
  /** The file's rules while no capture runs, held to what the op asks of them. */
  const readOf = (name: string) => {
    const lines = rulesFromFile(policy, `${name}.rules`).lines.map(ruleLine);
    checkRules(policy, lines);
    checkSentTo(policy, lines);
    const before = new Set(ids());
    return lines.filter((line) => !before.has(ruleId(line)));
  };
  return {
    /** What the pane is told of them: the names there are, and the one chosen while any rule of it holds. */
    said() {
      const names = scenarioNames(policy);
      const now = ids();
      const chosen = kept.now().scenario;
      const holds = chosen?.ids.some((id) => now.includes(id)) === true;
      return {
        ...(names.length > 0 && { scenarios: names }),
        ...(holds && { scenario: chosen.name }),
      };
    },
    /** That scenario's rules in place of the last one's; none, the last one's taken off. */
    async choose(name: string | undefined) {
      const runs = captures.read(serial) !== undefined;
      const { scenario: last, ...was } = kept.now();
      const gone = new Set(last?.ids);
      if (runs)
        for (const id of gone)
          if (ids().includes(id)) await op({ action: 'mock', rule: id, rules: [] });
      const rules = was.rules.filter((line) => !gone.has(ruleId(line)));
      kept.write({ ...was, rules });
      if (!name) {
        answer({ ok: true, text: 'Scenario taken off' });
        return;
      }
      const lines = runs ? await added(name) : readOf(name);
      if ('refused' in lines) {
        answer({ ok: false, text: lines.refused });
        return;
      }
      const scenario = { name, ids: lines.map(ruleId) };
      kept.write({ ...was, rules: [...rules, ...lines], scenario });
      answer({ ok: true, text: 'Scenario set' });
    },
  };
}
