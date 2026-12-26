import { DeviceError } from '@appdyno/protocol';
import type { DartVm } from './dart-vm.js';

/** One widget the app's own code made, as Flutter's inspector gives its summary tree. */
export type FlutterWidget = {
  type: string;
  /** Where the app's code made it: its file, from the package's `lib/`, and the line. */
  source?: string;
  /** What a text widget shows. */
  text?: string;
  /** Index of its parent in the list; none for the widget `runApp` was given. */
  parent?: number;
};

/**
 * The app's widgets as its build has them: a page under another stays among them while it is in the app. `left`: how
 * many built before them were left out.
 */
export type FlutterWidgets = { widgets: FlutterWidget[]; left: number };

/** At most this many widgets are taken, and the widgets they are in: the last built. */
export const MAX_WIDGETS = 500;
/** The inspector's group for the ids one read makes, let go after it. */
const GROUP = 'appdyno';

type Node = {
  description?: string;
  widgetRuntimeType?: string;
  creationLocation?: { file?: string; line?: number };
  createdByLocalProject?: boolean;
  textPreview?: string;
  valueId?: string;
  children?: Node[];
};

/** A creation location's file as a path: a `file:` URI's, else as it is given. */
const pathOf = (file: string) =>
  URL.canParse(file) ? decodeURIComponent(new URL(file).pathname) : file;

/** The package a file is in: the folder above its `lib/`, else its own. */
function packageOf(file: string) {
  const path = pathOf(file);
  const lib = path.lastIndexOf('/lib/');
  return path.slice(0, lib > 0 ? lib : path.lastIndexOf('/'));
}

/** Where a node was made, from its package's `lib/`, and the line. */
function sourceOf(node: Node, roots: string[]) {
  const { file, line } = node.creationLocation ?? {};
  if (!file) return undefined;
  const path = pathOf(file);
  const root = roots.find((r) => path.startsWith(`${r}/`));
  const shown = root ? path.slice(root.length + 1).replace(/^lib\//, '') : path;
  return line === undefined ? shown : `${shown}:${String(line)}`;
}

/**
 * The summary tree as a list, each widget after its parent: those the app's code made, a widget of the framework's
 * leaving its children to its nearest of the app's. Past `max`, the last `max` built and the widgets they are in: a page
 * under another is built before it, so the last are the page on top.
 */
export function widgetsOf(tree: Node, roots: string[], max = MAX_WIDGETS): FlutterWidgets {
  const all: FlutterWidget[] = [];
  const walk = (node: Node, parent: number | undefined) => {
    let at = parent;
    if (node.createdByLocalProject) {
      const source = sourceOf(node, roots);
      all.push({
        type: node.widgetRuntimeType ?? node.description ?? '?',
        ...(source && { source }),
        ...(node.textPreview !== undefined && { text: node.textPreview }),
        ...(parent !== undefined && { parent }),
      });
      at = all.length - 1;
    }
    for (const child of node.children ?? []) walk(child, at);
  };
  walk(tree, undefined);
  if (all.length <= max) return { widgets: all, left: 0 };
  const kept = new Set<number>();
  for (let i = all.length - max; i < all.length; i++)
    for (let at: number | undefined = i; at !== undefined && !kept.has(at); at = all[at]?.parent)
      kept.add(at);
  const order = [...kept].sort((a, b) => a - b);
  const index = new Map(order.map((old, i) => [old, i]));
  const widgets = order.map((old) => {
    const { parent, ...w } = all[old] ?? { type: '?' };
    const to = parent === undefined ? undefined : index.get(parent);
    return to === undefined ? w : { ...w, parent: to };
  });
  return { widgets, left: all.length - widgets.length };
}

/**
 * Tells the inspector which package is the app's: the one the widget `runApp` was given was made in. Until it is told, it
 * takes every widget not made in Flutter's own as the app's, which since Material is a package of its own (Flutter 3.50)
 * is ten times as many. It keeps this until the app ends, as DevTools' setting.
 */
async function rootsOf(vm: DartVm, isolateId: string): Promise<string[]> {
  const kept = (await vm.call('ext.flutter.inspector.getPubRootDirectories', { isolateId }))
    .result as string[] | undefined;
  if (kept?.length) return kept;
  const top = (
    await vm.call('ext.flutter.inspector.getRootWidget', { isolateId, objectGroup: GROUP })
  ).result as Node | undefined;
  const children = top?.valueId
    ? ((
        await vm.call('ext.flutter.inspector.getChildrenSummaryTree', {
          isolateId,
          objectGroup: GROUP,
          arg: top.valueId,
        })
      ).result as Node[] | undefined)
    : undefined;
  const file = children?.find((c) => c.creationLocation?.file)?.creationLocation?.file;
  if (!file) return [];
  const root = packageOf(file);
  await vm.call('ext.flutter.inspector.addPubRootDirectories', { isolateId, arg0: root });
  return [root];
}

/**
 * The app's own widgets, by its widget inspector: a debug build's, and one that records where each widget is made, as
 * `flutter run` builds and `flutter build apk --debug` do.
 */
export async function flutterWidgets(vm: DartVm): Promise<FlutterWidgets> {
  const [isolateId] = (await vm.about()).isolates;
  if (!isolateId) throw new DeviceError('NOT_FOUND', 'the Dart VM service runs no isolate');
  const tracked = await vm
    .call('ext.flutter.inspector.isWidgetCreationTracked', { isolateId })
    .catch((e: unknown) => {
      if (e instanceof DeviceError && e.code === 'UNSUPPORTED')
        throw new DeviceError(
          'UNSUPPORTED',
          "this build has no widget inspector, as a profile build has not: the widget tree is a debug build's",
        );
      throw e;
    });
  if (tracked.result !== true)
    throw new DeviceError(
      'UNSUPPORTED',
      "this debug build does not record where its widgets are made: flutter run's builds do; flutter build ios --debug's do not",
    );
  try {
    const roots = await rootsOf(vm, isolateId);
    const { result } = await vm.call('ext.flutter.inspector.getRootWidgetTree', {
      isolateId,
      groupName: GROUP,
      isSummaryTree: 'true',
      withPreviews: 'true',
      fullDetails: 'true',
    });
    return widgetsOf(result ?? {}, roots);
  } finally {
    await vm
      .call('ext.flutter.inspector.disposeGroup', { isolateId, objectGroup: GROUP })
      .catch(() => undefined);
  }
}
