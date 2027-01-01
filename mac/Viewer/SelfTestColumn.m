// The one column of the Inspector: in every pane the segments, the line of state, what narrows, what it shows and the foot
// at one height each, whatever the pane has been told; and the title of a state on one line in all of them.
#import "SelfTestColumn.h"
#import "AppsPane.h"
#import "AuditPane.h"
#import "DataPane.h"
#import "DesignPane.h"
#import "EmptyState.h"
#import "PaneFrame.h"
#import "PaneHead.h"
#import "SelfTest.h"
#import "SelfTestAudit.h"
#import "SelfTestFlow.h"
#import "SelfTestNetworkCompare.h"
#import "SelfTestPaneTabs.h"
#import "ViewsPane.h"
#import "Window.h"
#import "WindowParts.h"
#import "Words.h"

/// The panes that stand in it, by the index `showPane:` takes.
static const NSInteger kPanes[] = {MVPaneLogs, MVPaneData, MVPaneAccessibility, MVPaneViews, MVPaneDesign, MVPaneDevice, MVPaneApps, MVPaneActivity, MVPaneFlow, MVPaneNetwork, MVPanePerf};
static const size_t kPaneCount = sizeof kPanes / sizeof kPanes[0];

/// How far under the Inspector's top each part's top is, its tabs in the window's bar over it: the segments at 12, the line
/// of state at 44, what narrows at 72 and what the pane shows at 108. A pane with no segments, or with nothing to narrow,
/// has the next part in that one's place.
static const double kSegments = 12, kUnderSegments = 32, kUnderState = 28, kUnderNarrows = 36, kFoot = 48;

/// What a pane is told that its rows have no room for: a long name of an app, and why something cannot be.
static NSString *const kLongName = @"an app of a name longer than the Inspector's one line of state has the room to say";
static NSString *const kRefused = @"The device said no to this, as it does where the app in front is none of yours: open one of your apps on it, then try once more";

/// A view's top under the Inspector's top.
static double under(MVInspector *inspector, NSView *view) {
  return NSMaxY([inspector convertRect:inspector.bounds toView:nil]) - NSMaxY([view convertRect:view.bounds toView:nil]);
}

static NSView *_Nullable segmentsIn(NSView *view) {
  if (view.hidden) return nil;
  if ([view isKindOfClass:MVSegments.class]) return view;
  for (NSView *sub in view.subviews) {
    NSView *found = segmentsIn(sub);
    if (found) return found;
  }
  return nil;
}

static MVEmptyState *_Nullable stateIn(NSView *view) {
  if (view.hidden) return nil;
  if ([view isKindOfClass:MVEmptyState.class]) return (MVEmptyState *)view;
  for (NSView *sub in view.subviews) {
    MVEmptyState *found = stateIn(sub);
    if (found) return found;
  }
  return nil;
}

/// A pane shown and laid out, all it adds in later passes come.
static MVPaneFrame *_Nullable shown(MVWindow *window, NSInteger pane) {
  [window showPane:pane];
  MVPump(0.1);
  MVPumpUntil(3, ^BOOL {
    return !MVPassesDue();
  });
  [window.nsWindow layoutIfNeeded];
  id<MVHeaded> made = (id<MVHeaded>)[window.inspector madePane:pane];
  return made.column;
}

/// Where each part of a pane stands under the Inspector's top, and what of it is out of its place.
static NSString *places(MVInspector *inspector, MVPaneFrame *column, NSMutableArray<NSString *> *wrong) {
  NSView *segments = segmentsIn(inspector);
  double want = kSegments;
  NSMutableArray<NSString *> *at = [NSMutableArray array];
  void (^stands)(NSString *, NSView *, double) = ^(NSString *name, NSView *part, double here) {
    double top = under(inspector, part);
    [at addObject:[NSString stringWithFormat:@"%@ %.1f", name, top]];
    if (fabs(top - here) > 0.5) [wrong addObject:[NSString stringWithFormat:@"%@ at %.1f, not %.0f", name, top, here]];
  };
  if (segments) {
    stands(@"segments", segments, want);
    want += kUnderSegments;
  }
  stands(@"state", column.head, want);
  want += kUnderState;
  if (column.hasNarrows) {
    stands(@"narrows", column.narrows, want);
    want += kUnderNarrows;
  }
  stands(@"shows", column.shows, want);
  for (NSView *part in column.shows.arrangedSubviews)
    if (!part.hidden && fabs(NSWidth([part alignmentRectForFrame:part.frame]) - NSWidth(column.bounds)) > 0.5) [wrong addObject:[NSString stringWithFormat:@"%@ %.0f wide of %.0f", part.className, NSWidth([part alignmentRectForFrame:part.frame]), NSWidth(column.bounds)]];
  if (column.hasFoot) {
    NSRect foot = [column.foot convertRect:column.foot.bounds toView:inspector];
    NSView *rule = column.foot.subviews.firstObject;
    NSRect line = [rule convertRect:rule.bounds toView:inspector];
    BOOL whole = fabs(NSHeight(foot) - kFoot) < 0.5 && fabs(NSMinY(foot)) < 0.5 && fabs(NSMinX(line)) < 0.5 && fabs(NSMaxX(line) - NSWidth(inspector.bounds)) < 0.5;
    for (NSView *over = rule; over && over != inspector; over = over.superview)
      if (over.layer.cornerRadius > 0) [wrong addObject:[NSString stringWithFormat:@"%@ cuts the foot's rule", over.className]];
    if (!whole || fabs(NSMaxY(line) - NSMaxY(foot)) > 0.5) [wrong addObject:[NSString stringWithFormat:@"foot %@ under %@ in %.0f", NSStringFromRect(foot), NSStringFromRect(line), NSWidth(inspector.bounds)]];
  }
  if (NSHeight(column.head.frame) != 24) [wrong addObject:[NSString stringWithFormat:@"state %.0f high", NSHeight(column.head.frame)]];
  return [at componentsJoinedByString:@", "];
}

/// What each pane is told as a person uses it: whose it is, a count, an answer.
static void tell(MVInspector *inspector, NSInteger pane) {
  if (pane == MVPaneLogs) {
    [inspector.logs show:@{@"op": @"logs",
                           @"reset": @YES,
                           @"app": kLongName}];
    [inspector.logs show:@{@"op": @"logs",
                           @"note": kRefused,
                           @"lines": @[@{@"text": @"first", @"level": @"info"}]}];
  }
  if (pane == MVPaneData) {
    [inspector.data show:@{@"op": @"answer",
                           @"name": @"data",
                           @"part": @"files",
                           @"app": @"dev.app",
                           @"appName": kLongName,
                           @"groups": @[@"group.dev.app"],
                           @"entries": @[@{@"path": @"notes.json",
                                           @"size": @"12 B"}]}];
    [inspector.data show:@{@"op": @"answer",
                           @"name": @"data",
                           @"ok": @NO,
                           @"text": kRefused}];
  }
  if (pane == MVPaneAccessibility) [inspector.audit show:MVAuditCounted(MVAuditOf(3), 1000, 2000, 8, 4)];
  if (pane == MVPaneViews) {
    [inspector.views show:@{@"op": @"answer",
                            @"name": @"views",
                            @"ok": @YES,
                            @"framework": kLongName,
                            @"platform": @"ios",
                            @"views": @[@{@"class": @"UIView",
                                          @"rect": @{@"x": @0, @"y": @0, @"width": @402, @"height": @874}}]}];
    [inspector.views show:@{@"op": @"answer",
                            @"name": @"views",
                            @"read": @1795000000000}];
  }
  if (pane == MVPaneDevice)
    [inspector.device show:@{@"op": @"answer",
                             @"name": @"device",
                             @"platform": @"android",
                             @"read": @YES,
                             @"ok": @NO,
                             @"text": kRefused,
                             @"conditions": @[@{@"name": @"dark_mode",
                                                @"value": @"on",
                                                @"on": @YES,
                                                @"changed": @YES,
                                                @"was": @"off"}]}];
  if (pane == MVPaneApps)
    [inspector.apps showApps:@{@"apps": @[@{@"id": @"dev.app",
                                            @"name": kLongName,
                                            @"own": @YES},
                                          @{@"id": @"com.android.settings", @"name": @"Settings"}],
                               @"note": kRefused,
                               @"caution": @YES}];
  if (pane == MVPaneActivity) [inspector.activity add:@{@"calls": @[@{@"tool": @"tap",
                                                                      @"client": kLongName,
                                                                      @"ok": @YES,
                                                                      @"ms": @3,
                                                                      @"said": @"Tapped Settings"}]}];
  if (pane == MVPaneFlow) {
    NSMutableDictionary *saved = [MVFlowRecording(NO) mutableCopy];
    saved[@"file"] = [NSString stringWithFormat:@"/x/%@.flow", kLongName];
    saved[@"end"] = kRefused;
    [inspector.flow show:saved];
  }
  if (pane == MVPaneNetwork) {
    MVNetworkSide *side = (MVNetworkSide *)[inspector madePane:MVPaneNetwork];
    [side.pane show:MVNetworkProbing(@[MVNetworkRequest(1, @"GET", @"https://api.test/v1/a", 200, 20)])];
    [side.pane show:@{@"op": @"answer",
                      @"name": @"network",
                      @"ok": @NO,
                      @"text": kRefused}];
  }
  if (pane == MVPanePerf) {
    [inspector.perf show:@{@"sample": @{@"app": @"dev.app", @"fps": @60, @"cpuPercent": @3, @"memoryMb": @64}}];
    [inspector.perf showMeasured:@{@"title": @"Launch",
                                   @"ok": @NO,
                                   @"hint": kRefused}];
  }
  if (pane == MVPaneDesign) {
    [inspector.design show:@{@"op": @"answer",
                             @"name": @"design",
                             @"ok": @YES,
                             @"compared": @{@"device": @"iPhone 17 Pro", @"frame": @{@"name": kLongName}, @"rows": @[]}}];
    [inspector.design show:@{@"op": @"answer",
                             @"name": @"design",
                             @"ok": @NO,
                             @"text": kRefused}];
  }
}

static MVWindow *windowOf(NSSize size) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"column",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:size];
  return window;
}

/// Each part in its place as the pane first shows, in both languages, and no part moved by what it is told.
static void checkPlaces(void) {
  NSMutableArray<NSString *> *wrong = [NSMutableArray array], *moved = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    MVWindow *window = windowOf(NSMakeSize(1100, 800));
    [window showPane:kPanes[0]];
    MVInspectorAt(window, MVInspectorWidth);
    for (size_t i = 0; i < kPaneCount; i++) {
      NSString *name = [MVPaneTitle(kPanes[i]) stringByAppendingString:turkish.boolValue ? @" in Turkish" : @""];
      MVPaneFrame *column = shown(window, kPanes[i]);
      if (!column) {
        [wrong addObject:[name stringByAppendingString:@": in no column"]];
        continue;
      }
      NSMutableArray<NSString *> *out = [NSMutableArray array];
      NSString *before = places(window.inspector, column, out);
      BOOL narrows = column.hasNarrows;
      tell(window.inspector, kPanes[i]);
      MVPump(0.05);
      [window.nsWindow layoutIfNeeded];
      NSString *after = places(window.inspector, column, out);
      if (out.count) [wrong addObject:[NSString stringWithFormat:@"%@: %@", name, [out componentsJoinedByString:@"; "]]];
      if (narrows == column.hasNarrows && ![before isEqual:after]) [moved addObject:[NSString stringWithFormat:@"%@: %@, then %@", name, before, after]];
      double wide = NSWidth(window.inspector.frame);
      if (fabs(wide - MVInspectorWidth) > 0.5) [wrong addObject:[NSString stringWithFormat:@"%@: the Inspector %.0f wide", name, wide]];
    }
    [window.nsWindow orderOut:nil];
  }
  MVTestTurkish(NO);
  MVCheck(@"column: in every pane the segments, the state, what narrows, what it shows and the foot stand at one height each", !wrong.count, [wrong componentsJoinedByString:@" | "]);
  MVCheck(@"column: no part moves as a pane is told a name, a count or why it cannot", !moved.count, [moved componentsJoinedByString:@" | "]);
}

/// The title of the state each pane first shows, on one line in all, in a tall window and a short one: 40% of the column's
/// height where that is clear of the parts over it.
static void checkStates(void) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  BOOL one = YES, placed = YES;
  for (NSNumber *high in @[@1000, @800, @520]) {
    MVWindow *window = windowOf(NSMakeSize(1100, high.doubleValue));
    double first = -1;
    for (size_t i = 0; i < kPaneCount; i++) {
      shown(window, kPanes[i]);
      MVEmptyState *state = stateIn([window.inspector madePane:kPanes[i]]);
      if (!state) continue;
      NSView *slot = window.inspector.superview;
      NSRect title = [state.title convertRect:state.title.bounds toView:nil], all = [slot convertRect:slot.bounds toView:nil];
      double line = state.title.font.ascender - state.title.font.descender;
      double middle = NSMaxY(all) - NSMaxY(title) + line / 2;
      [said addObject:[NSString stringWithFormat:@"%@ %.1f of %.0f", MVPaneTitle(kPanes[i]), middle, NSHeight(all)]];
      if (first < 0) first = middle;
      one = one && fabs(middle - first) < 1;
      if (high.integerValue >= 800) placed = placed && fabs(middle - 0.4 * NSHeight(all)) < 1;
    }
    [window.nsWindow orderOut:nil];
  }
  MVCheck(@"column: the title of a state stands on one line in every pane, at 40% of the column's height", one && placed && said.count, [said componentsJoinedByString:@", "]);
}

/// Told what it lists, a pane puts its state away, whose room then has no height of its own. A state that asked for more
/// room in the middle than on its line went from one to the other at each pass, until AppKit gave up on the window: in a
/// low one, and sooner in Turkish, whose words take more lines.
static void checkSettles(void) {
  NSMutableArray<NSString *> *loops = [NSMutableArray array];
  for (NSNumber *turkish in @[@NO, @YES]) {
    MVTestTurkish(turkish.boolValue);
    for (NSNumber *high in @[@420, @540, @620]) {
      for (size_t i = 0; i < kPaneCount; i++) {
        MVWindow *window = windowOf(NSMakeSize(700, high.doubleValue));
        shown(window, kPanes[i]);
        @try {
          tell(window.inspector, kPanes[i]);
          MVPump(0.03);
        } @catch (NSException *why) {
          [loops addObject:[NSString stringWithFormat:@"%@ at %@: %@", MVPaneTitle(kPanes[i]), high, [why.reason substringToIndex:MIN(why.reason.length, 60)]]];
        }
        [window.nsWindow orderOut:nil];
      }
    }
  }
  MVTestTurkish(NO);
  MVCheck(@"column: a pane told what it lists comes to rest in a low window, in both languages", !loops.count, [loops componentsJoinedByString:@" | "]);
}

void MVCheckColumn(void) {
  checkPlaces();
  checkStates();
  checkSettles();
}
