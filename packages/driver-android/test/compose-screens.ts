import { NODE_FLAGS, type Tree, type WireNode } from '@appdyno/protocol';

/*
 * Screens of Compose in a release build, each as VIEWS_READ prints it and as the agent's tree gives its elements, both
 * written here by hand: each stands in for a recording owed at the device proof (tree.md 5.8) on an API 36 emulator,
 * of the fixture's MixedActivity, a Compose view under a scroll and a Compose dialog. The dumps keep the recorded ones'
 * form (fixtures/views/compose-36.txt), and the trees the agent's: its windows the back first, read breadth first
 * across all of them, a window's root a FrameLayout, Compose's nodes flagged.
 */

export const PKG = 'dev.appdyno.fixture';
const SCREEN: Rect4 = [0, 0, 1080, 2400];
type Rect4 = [number, number, number, number];

/** What VIEWS_READ prints of the fixture's activity, its window over the whole screen, with these views in its content. */
const dumpOf = (activity: string, content: string) => `  Display: mDisplayId=0 (organized)
  mFocusedApp=ActivityRecord{251371602 u0 ${PKG}/.${activity} t15}
  Window #0 Window{5722114 u0 ${PKG}/${PKG}.${activity}}:
    mDisplayId=0 taskId=15 mSession=Session{b60cb11 6618:u0a10213} mClient=android.os.BinderProxy@6500f67
    mAttrs={(0,0)(fillxfill) sim={adjust=pan forwardNavigation} layoutInDisplayCutoutMode=always ty=BASE_APPLICATION wanim=0x103030e
    Frames: parent=[0,0][1080,2400] display=[0,0][1080,2400] frame=[0,0][1080,2400] last=[0,0][1080,2400] insetsChanged=false
@@ activity
TASK 10213:${PKG} id=15 userId=0 displayId=0(type=INTERNAL)
  ACTIVITY ${PKG}/.${activity} efba052 pid=6618 userId=0 uid=10213 displayId=0(type=INTERNAL)
      mResumed=true mStopped=false mFinished=false
    View Hierarchy:
      com.android.internal.policy.DecorView{e9ae2fa V.E...... R....... 0,0-1080,2400 aid=0}[${activity}]
        android.widget.LinearLayout{7700ab V.E...... ........ 0,0-1080,2400}
          android.view.ViewStub{4219308 G.E...... ......I. 0,0-0,0 #10201ed android:id/action_mode_bar_stub}
          android.widget.FrameLayout{d483aa1 V.E...... ........ 0,0-1080,2400 #1020002 android:id/content}
${content}
    Looper (main, tid 2) {6c0d7b4}
`;

/**
 * MixedActivity, minified: a title, a ComposeView of its layout's, which keeps its name and id, holding a Column of a
 * Text, a Button, a password field and an AndroidView of a TextView, and a button under it. R8 named the view Compose
 * draws in `p3`, its holder of views `xr` and the AndroidView's holder `xs`; `android.view.View` is Compose's own.
 * A stand-in for a recording owed at the device proof.
 */
export const MIXED = dumpOf(
  'MixedActivity',
  `            android.widget.LinearLayout{1a2b3c4 V.E...... ........ 0,0-1080,2400}
              android.widget.TextView{2b3c4d5 V.ED..... ........ 32,96-1048,159 #7f050090 app:id/title}
              androidx.compose.ui.platform.ComposeView{3c4d5e6 V.E...... ........ 0,159-1080,1359 #7f050091 app:id/compose}
                p3{4d5e6f7 VFED..... ........ 0,0-1080,1200 aid=1073741824}
                  android.view.View{5e6f708 V.ED..... ........ 0,0-0,0}
                  xr{6f70819 V.E...... ........ 0,0-1080,1200}
                    xs{708192a V.E...... ........ 0,500-1080,700}
                      android.widget.TextView{8192a3b V.ED..... ........ 0,0-1080,200 #7f050092 app:id/interop_text}
              android.widget.Button{92a3b4c VFED..C.. ........ 32,1359-1048,1485 #7f050093 app:id/below}`,
);

/**
 * A screen scrolled 1,000 px down a ScrollView: a banner, then a ComposeView made in code, which R8 named `pi`, laid out
 * at 2,600 and on the screen at 1,600. The banner's place in the dump is where the ComposeView is on the screen. A
 * stand-in for a recording owed at the device proof.
 */
export const SCROLLED = dumpOf(
  'ScrollActivity',
  `            android.widget.ScrollView{1a2b3c4 VFED.V... ........ 0,0-1080,2400}
              android.widget.LinearLayout{2b3c4d5 V.E...... ........ 0,0-1080,3400}
                android.widget.ImageView{3c4d5e6 V.ED..... ........ 0,1600-1080,2400 #7f050094 app:id/banner}
                pi{4d5e6f7 V.E...... ........ 0,2600-1080,3400}
                  p3{5e6f708 VFED..... ........ 0,0-1080,800 aid=1073741824}`,
);

const SHOWN = NODE_FLAGS.visible | NODE_FLAGS.enabled;
const TAPS = SHOWN | NODE_FLAGS.clickable | NODE_FLAGS.focusable;
const COMPOSE = NODE_FLAGS.compose;
const GROUP = 'android.view.ViewGroup';

/** A node of the agent's tree and what it holds. */
type Spec = { c: string; b: Rect4; f?: number; id?: string; t?: string; kids?: Spec[] };
const node = (c: string, b: Rect4, more: Omit<Spec, 'c' | 'b'> = {}): Spec => ({
  c,
  b,
  ...more,
});

/** A window of the activity: its decor, and in its content these. */
const activity = (...kids: Spec[]): Spec =>
  node('android.widget.FrameLayout', SCREEN, {
    kids: [
      node('android.widget.LinearLayout', SCREEN, {
        kids: [node('android.widget.FrameLayout', SCREEN, { id: 'android:id/content', kids })],
      }),
    ],
  });

/** The agent's tree of these windows, the back first, read breadth first across all of them as the agent walks them. */
export function agentTree(roots: Spec[], pkg = PKG): Tree {
  const nodes: WireNode[] = [];
  let level = roots.map((s, w) => ({ s, p: -1, w }));
  while (level.length > 0) {
    const next: typeof level = [];
    for (const { s, p, w } of level) {
      const { c, b, f = SHOWN, id, t } = s;
      const at = nodes.push({ p, w, c, b, f, ...(id && { id }), ...(t && { t }) }) - 1;
      for (const k of s.kids ?? []) next.push({ s: k, p: at, w });
    }
    level = next;
  }
  const top = roots.length - 1;
  return {
    windows: roots.map((s, w) => ({
      type: 1,
      pkg,
      layer: w,
      b: s.b,
      active: w === top,
      focused: w === top,
    })),
    nodes,
    truncated: false,
    elapsedMs: 0,
    hash: '',
  };
}

/**
 * MIXED's elements, the ComposeView by the name Compose gives it from 1.13 on: Compose's root node and the Column's four
 * flagged, the AndroidView's holder and its TextView not. A stand-in for a recording owed at the device proof.
 */
export const MIXED_TREE = agentTree([
  activity(
    node('android.widget.LinearLayout', SCREEN, {
      kids: [
        node('android.widget.TextView', [32, 96, 1048, 159], { id: `${PKG}:id/title`, t: 'Mixed' }),
        node('androidx.compose.ui.platform.ComposeView', [0, 159, 1080, 1359], {
          id: `${PKG}:id/compose`,
          kids: [
            node('android.view.View', [0, 159, 1080, 1359], {
              f: SHOWN | COMPOSE,
              kids: [
                node('android.widget.TextView', [32, 191, 1048, 250], {
                  f: SHOWN | COMPOSE,
                  t: 'Hello',
                }),
                node('android.widget.Button', [32, 282, 1048, 408], {
                  f: TAPS | COMPOSE,
                  t: 'Save',
                }),
                node('android.widget.EditText', [32, 440, 1048, 560], {
                  f: TAPS | NODE_FLAGS.editable | NODE_FLAGS.password | COMPOSE,
                  t: 'hunter2',
                }),
                node('android.view.View', [0, 659, 1080, 859], {
                  f: SHOWN | COMPOSE,
                  kids: [
                    node(GROUP, [0, 659, 1080, 859], {
                      kids: [
                        node('android.widget.TextView', [0, 659, 1080, 859], {
                          id: `${PKG}:id/interop_text`,
                          t: 'From a view',
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        node('android.widget.Button', [32, 1359, 1048, 1485], {
          id: `${PKG}:id/below`,
          f: TAPS,
          t: 'Below',
        }),
      ],
    }),
  ),
]);

/**
 * The Compose start screen of fixtures/views/minified-compose-36.txt (recorded), as its tree would give it: the
 * ComposeView as a `ViewGroup`, as Compose before 1.13 names it to a screen reader, holding Compose's root node.
 * `root`: whether that root node is flagged, as a device has to show; the nodes it holds are either way. The tree is a
 * stand-in for a recording owed at the device proof.
 */
export const startTree = (root = true, more: Spec[] = []) =>
  agentTree([
    activity(
      node(GROUP, SCREEN, {
        kids: [
          node('android.view.View', SCREEN, {
            f: root ? SHOWN | COMPOSE : SHOWN,
            kids: [
              node('android.widget.TextView', [32, 200, 1048, 280], {
                f: SHOWN | COMPOSE,
                t: 'Compose start',
              }),
              node('android.widget.Button', [32, 312, 1048, 438], { f: TAPS | COMPOSE, t: 'Open' }),
            ],
          }),
        ],
      }),
    ),
    ...more,
  ]);

/**
 * A Compose Dialog's window over the whole screen, as big as the activity's: its DialogLayout is no ComposeView. A
 * stand-in for a recording owed at the device proof.
 */
export const DIALOG = node('android.widget.FrameLayout', SCREEN, {
  kids: [
    node(GROUP, SCREEN, {
      kids: [
        node('android.view.View', SCREEN, {
          f: SHOWN | COMPOSE,
          kids: [
            node('android.widget.TextView', [96, 1000, 984, 1080], {
              f: SHOWN | COMPOSE,
              t: 'Delete?',
            }),
            node('android.widget.Button', [96, 1200, 984, 1326], { f: TAPS | COMPOSE, t: 'OK' }),
          ],
        }),
      ],
    }),
  ],
});

/**
 * SCROLLED's elements, on the screen where the scroll put them: the ComposeView at 1,600, its root node flagged. A
 * stand-in for a recording owed at the device proof.
 */
export const SCROLLED_TREE = agentTree([
  activity(
    node('android.widget.ScrollView', SCREEN, {
      f: SHOWN | NODE_FLAGS.scrollable | NODE_FLAGS.focusable,
      kids: [
        node('android.widget.LinearLayout', SCREEN, {
          kids: [
            node('android.widget.ImageView', [0, 600, 1080, 1400], { id: `${PKG}:id/banner` }),
            node(GROUP, [0, 1600, 1080, 2400], {
              kids: [
                node('android.view.View', [0, 1600, 1080, 2400], {
                  f: SHOWN | COMPOSE,
                  kids: [
                    node('android.widget.TextView', [32, 1650, 1048, 1710], {
                      f: SHOWN | COMPOSE,
                      t: 'Below the fold',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  ),
]);
