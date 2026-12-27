import type { UiElement } from './elements.js';
import { appTree, idOf, ownName, type ScreenElement } from './model.js';
import type { ScreenOptions } from './port.js';

/**
 * What of the screen has an id and no words, and takes no touch: a layout, a card, a picture. The list leaves it out, as
 * it says nothing to who reads it, but an id is how an app's own tests name it: one of these is on the screen to a check
 * of it, and to one that it is gone. `listed`: the refs the list has; `covered`: what a panel drawn over it hides.
 */
export function namedByIdAlone(
  elements: UiElement[],
  opts: ScreenOptions,
  listed: ReadonlySet<string>,
  covered: ReadonlyMap<number, number>,
): ScreenElement[] {
  const { items } = appTree(elements, opts, covered, true);
  return [...items.values()].flatMap(({ el, type, role, at }) => {
    const id = idOf(el.identifier);
    const wordless = !ownName(el) || !!opts.port.kindWords?.(el);
    const plain = role === undefined || role === 'image';
    if (!id || !el.ref || !el.rect || !wordless || !plain || listed.has(el.ref)) return [];
    const [x, y] = [Math.round(at.x), Math.round(at.y)];
    const one = { ref: el.ref, role: role ?? type, label: '', id, name: id, rect: el.rect, x, y };
    return [{ ...one, nameKind: 'id' as const, flags: [] }];
  });
}
