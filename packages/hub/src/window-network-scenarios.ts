import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { captures, HAR_DIR, inside, ruleId, type Policy } from '@appdyno/ops';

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
 * A scenario a person chooses for the capture, as a flow's next scenario does: the rules of the one chosen before go,
 * each by its id, and the op adds the file's as `mock from=` adds them, after the rules that are there. Rules an agent
 * or a person set stay. What is said is the scenarios there are and the one whose rules still hold.
 */
export function paneScenarios(
  serial: string,
  policy: Policy,
  op: (args: Record<string, unknown>) => Promise<Called>,
  answer: (m: Record<string, unknown>) => void,
) {
  let chosen: { name: string; ids: string[] } | undefined;
  const ids = () => (captures.read(serial)?.rules ?? []).map(ruleId);
  return {
    /** What the pane is told of them: the names there are, and the one chosen while any rule of it holds. */
    said() {
      const names = scenarioNames(policy);
      const now = ids();
      const holds = chosen?.ids.some((id) => now.includes(id)) === true;
      return {
        ...(names.length > 0 && { scenarios: names }),
        ...(holds && chosen && { scenario: chosen.name }),
      };
    },
    /** That scenario's rules in place of the last one's; none, the last one's taken off. */
    async choose(name: string | undefined) {
      for (const id of chosen?.ids ?? []) {
        if (ids().includes(id)) await op({ action: 'mock', rule: id, rules: [] });
      }
      chosen = undefined;
      if (!name) {
        answer({ ok: true, text: 'Scenario taken off' });
        return;
      }
      const before = new Set(ids());
      const { answer: said } = await op({ action: 'mock', from: `${name}.rules` });
      if (!said.ok) {
        answer(said);
        return;
      }
      chosen = { name, ids: ids().filter((id) => !before.has(id)) };
      answer({ ok: true, text: 'Scenario set' });
    },
  };
}
