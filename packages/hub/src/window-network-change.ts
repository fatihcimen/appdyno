import type { ViewerControl } from '@appdyno/core';
import { captures, ruleId, takesRules, type Policy } from '@appdyno/ops';
import {
  joinedWith,
  setAgain,
  without,
  type Change,
  type Kept,
  type keptSettings,
} from './window-network-kept.js';
import { type ChangeOf, type heldBy, RULE_MOVED } from './window-network-rules.js';
import type { paneScenarios } from './window-network-scenarios.js';
import { savedReach, type windowSends } from './window-sends.js';
import { undoable } from './window-undo.js';

type Called = Awaited<ReturnType<ReturnType<typeof windowSends>['call']>>;

export const NO_PROBE = 'Start an in-app capture first';

/** What a person took off of what was kept, in the words the window says it with. */
function dropped(was: Kept, { rules, throttle }: ViewerControl<'networkDrop'>) {
  if (!rules) return 'Full speed again';
  if (throttle && was.throttle) return 'Rules and speed limit removed';
  if (was.rules.length === 0) return 'Setting removed';
  return was.rules.length === 1 ? 'Rule removed' : 'Rules removed';
}

/**
 * What a person changes of the rules, the speed and the rest in the Network window: in the capture that runs, by the op
 * an agent makes the change with, and in what the window keeps for the captures after it; while none runs, in that
 * alone. `again` tells the window what it then has.
 */
export function settingChanges(
  serial: string,
  policy: Policy,
  kept: ReturnType<typeof keptSettings>,
  held: ReturnType<typeof heldBy>,
  scenarios: ReturnType<typeof paneScenarios>,
  /** `saved`: a rule the person saved in the window, which may send to any host and read their own file. */
  op: (args: Record<string, unknown>, saved?: boolean) => Promise<Called>,
  answer: (m: Record<string, unknown>) => void,
  again: () => Promise<void>,
) {
  /** Whether the window has the rule of that id now, of the capture that runs or kept for the next. */
  const holds = (id: unknown) => kept.lines().some((line) => ruleId(line) === id);

  /** The rule a person changed is no longer in the list: nothing is set, and the list as it stands is told again. */
  const moved = async (of: { turn?: number } = {}) => {
    answer({ ok: false, text: RULE_MOVED, ...of });
    await again();
  };

  /** One change; its answer carries `of`, the turn of the Save it is for, and what `back` puts back, where it was made. */
  const change = async (
    args: Change & { action: 'mock' | 'throttle' },
    done: string,
    saved = false,
    { back, apart, ...of }: ChangeOf = {},
  ) => {
    const c = captures.read(serial);
    const did = () => ({
      ok: true,
      text: done,
      ...(back && undoable('networkRuleRemove', back)),
      ...of,
    });
    if (!c) {
      if (args.rule !== undefined && !holds(args.rule)) {
        await moved(of);
        return;
      }
      kept.set(saved ? savedReach(policy) : policy, args);
      answer(did());
      await again();
      return;
    }
    // one that takes no rules: the op would refuse it in words of the probe's
    if (!takesRules(c)) {
      answer({ ok: false, text: NO_PROBE, ...of });
      return;
    }
    const set = await held.changing(async () => {
      const { answer: said, code } = await op(args, saved);
      // the rule named went a moment before: nothing was set. What else is not found, a rule's file, is said as it is
      if (code === 'NOT_FOUND' && args.rule !== undefined && !holds(args.rule)) return false;
      if (said.ok && !apart) kept.made(args);
      answer(said.ok ? did() : { ...said, ...of });
      await again();
      return true;
    });
    if (!set) await moved(of);
  };

  return {
    change,
    moved,
    controls: {
      // a scenario's rules in place of the last one's, by the op as a flow's `mock from=` sets them
      networkScenario: async ({ scenario }: ViewerControl<'networkScenario'>) => {
        const c = captures.read(serial);
        if (c && !takesRules(c)) {
          answer({ ok: false, text: NO_PROBE });
          return;
        }
        const choose = async () => {
          await scenarios.choose(scenario);
          return true;
        };
        try {
          await (c ? held.changing(choose) : choose());
        } finally {
          await again();
        }
      },
      // what the window keeps for the next capture taken off; Undo puts it back, in the capture that runs by then too
      networkDrop: async (parts: ViewerControl<'networkDrop'>) => {
        const was = kept.now();
        kept.write(without(was, parts));
        const back = async () => {
          kept.write(joinedWith(kept.now(), was, parts));
          const c = captures.read(serial);
          if (takesRules(c))
            await held.changing(async () => {
              await setAgain(kept.now(), c, op);
              return true;
            });
          await again();
        };
        answer({ ok: true, text: dropped(was, parts), ...undoable('networkDrop', back) });
        await again();
      },
    },
  };
}
