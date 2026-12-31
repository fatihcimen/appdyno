// The self test's own hand: a real click let come through and be handled, the window's events pumped for a while, and
// a row of a list by a click, each click's window posed as key as a person's click makes it. And its own preferences.
#import "Defaults.h"
#import "HubParts.h"
#import "Place.h"
#import "ProblemReport.h"
#import "RunPage.h"
#import "SelfTest.h"
#import "SelfTestHub.h"
#import "Settings.h"
#import "WindowParts.h"
#import "Words.h"
#import <objc/runtime.h>

static const double kClickComesSeconds = 3;
/// A click of this group of checks that could not be posted.
static BOOL gRefused;

NSString *MVTestDomain(NSString *group) {
  // a run started by hand names none, and two at once would take away what the other keeps
  NSString *run = MVDefaultsAreATest() ? MVDefaultsDomain() : [NSString stringWithFormat:@"dev.appdyno.selftest.%d", getpid()];
  return [@[run, group] componentsJoinedByString:@"."];
}

void MVClickRefused(void) {
  gRefused = YES;
}

void MVClicksAnew(void) {
  gRefused = NO;
}

void MVCloseLeft(NSArray<NSWindow *> *before) {
  NSArray *kept = @[MVSettings.shared.window ?: NSNull.null, MVProblemWindow() ?: NSNull.null, MVRunPage.shown.window ?: NSNull.null];
  for (NSWindow *window in NSApp.windows)
    if (window.isVisible && [window isKindOfClass:MVOffscreenWindow.class] && ![before containsObject:window] && ![kept containsObject:window]) {
      // a hub's or a device's own window ends the viewer as it closes: this one only goes
      window.delegate = nil;
      window.releasedWhenClosed = NO;
      [window close];
    }
}

NSString *_Nullable MVClicksRefused(void) {
  return gRefused ? MVClicksRefusedWhy : nil;
}

/// A click posted to this process comes back through the window server when it will: a slowed Mac's came up to 443 ms
/// later and was handled up to 893 ms later, where a check after it pumped a fixed 0.1 or 0.3 s (a hosted runner's AI
/// Clients from the guide, a loaded Mac's Inspector tab, each read as not done). A control's own tracking takes the
/// mouse-up while its mouse-down is handled. One that never comes is given up, and what it would have done is not done.
/// A person's click makes its window key before anything in it sees the click, and a table chooses no row on a click in
/// a window that is not: a test's window, kept behind and never key, poses as key from its click's down until the click
/// is handled, and goes back as it was.
void MVClickHandled(int64_t tag) {
  NSDate *end = [NSDate dateWithTimeIntervalSinceNow:kClickComesSeconds];
  BOOL (^mine)(NSEvent *_Nullable, NSEventType) = ^BOOL(NSEvent *e, NSEventType type) {
    return e.type == type && CGEventGetIntegerValueField(e.CGEvent, kCGEventSourceUserData) == tag;
  };
  id<MVKeptBehind> posed = nil;
  while (end.timeIntervalSinceNow > 0) {
    NSEvent *e = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:[NSDate dateWithTimeIntervalSinceNow:0.02] inMode:NSDefaultRunLoopMode dequeue:YES];
    if (!e) continue;
    if (!posed && mine(e, NSEventTypeLeftMouseDown) && [e.window conformsToProtocol:@protocol(MVKeptBehind)] && !((id<MVKeptBehind>)e.window).poses) {
      posed = (id<MVKeptBehind>)e.window;
      posed.poses = YES;
    }
    [NSApp sendEvent:e];
    if (mine(e, NSEventTypeLeftMouseUp) || mine(NSApp.currentEvent, NSEventTypeLeftMouseUp)) break;
  }
  posed.poses = NO;
}

void MVPump(double seconds) {
  NSDate *end = [NSDate dateWithTimeIntervalSinceNow:seconds];
  while (end.timeIntervalSinceNow > 0)
    for (NSEvent *e; (e = [NSApp nextEventMatchingMask:NSEventMaskAny untilDate:[NSDate dateWithTimeIntervalSinceNow:0.02] inMode:NSDefaultRunLoopMode dequeue:YES]);) [NSApp sendEvent:e];
}

BOOL MVPumpUntil(double seconds, BOOL (^done)(void)) {
  NSDate *end = [NSDate dateWithTimeIntervalSinceNow:seconds];
  while (!done() && end.timeIntervalSinceNow > 0) MVPump(0.02);
  return done();
}

// a control gone reads NO for all it is asked, so a check of what it does not do passed where it was not there at all
NSString *MVFoundAs(NSView *_Nullable control, NSView *within) {
  if (!control) return @"gone";
  if (![control isDescendantOf:within]) return @"elsewhere";
  if (control.isHiddenOrHasHiddenAncestor) return @"hidden";
  return [control isKindOfClass:NSControl.class] && !((NSControl *)control).enabled ? @"waits" : @"stands";
}

void MVCheckNoneOnScreen(NSString *after) {
  if (!MVPlaceIsBehind()) return;
  NSMutableArray<NSString *> *shown = [NSMutableArray array];
  for (NSWindow *each in NSApp.windows)
    for (NSScreen *screen in NSScreen.screens)
      if (each.isVisible && (each.occlusionState & NSWindowOcclusionStateVisible) && NSIntersectsRect(each.frame, screen.frame)) {
        [shown addObject:[NSString stringWithFormat:@"%@ %@", each.className, NSStringFromRect(each.frame)]];
        break;
      }
  MVCheck(@"behind: no window of the app stands on a screen", !shown.count, [NSString stringWithFormat:@"after %@: %@", after, [shown componentsJoinedByString:@"; "]]);
}

NSWindow *MVSheetIn(NSWindow *window, double *_Nullable ms) {
  double start = MVNowMs();
  NSRect was = NSZeroRect;
  while (MVNowMs() - start < 5000) {
    MVPump(0.05);
    NSWindow *sheet = window.attachedSheet;
    NSRect now = sheet.isVisible ? sheet.frame : NSZeroRect;
    if (!NSIsEmptyRect(now) && NSEqualRects(now, was)) break;
    was = now;
  }
  if (ms) *ms = MVNowMs() - start;
  MVCheckNoneOnScreen([@"a sheet on " stringByAppendingString:window.identifier ?: window.title]);
  return window.attachedSheet;
}

/// The window that poses as key, whatever AppKit holds of it.
static __weak NSWindow *gPosedKey;

/// Gives a method that answers yes or no a yes more, where `yes` says, and its own answer elsewhere. `with` is what it
/// was asked with, passed on unread: nothing at all, for a method that takes nothing.
static void alsoYes(Class of, SEL asked, BOOL (^yes)(id me)) {
  Method method = class_getInstanceMethod(of, asked);
  BOOL (*was)(id, SEL, void *) = (BOOL (*)(id, SEL, void *))method_getImplementation(method);
  method_setImplementation(method, imp_implementationWithBlock(^BOOL(id me, void *with) {
                             return yes(me) || was(me, asked, with);
                           }));
}

void MVSheetPoseKey(NSWindow *sheet, void (^act)(void)) {
  // by the methods, and by no class made of the sheet's: AppKit watches the frame of a sheet that slides in, through a
  // class KVO makes for it and reads anew at each change, and one that ended its slide under another class was left 0 by
  // 0 points, where no click reached its buttons
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    alsoYes(NSWindow.class, @selector(isKeyWindow), ^BOOL(NSWindow *me) {
      return me == gPosedKey;
    });
    // a button whose act destroys takes no click that only makes its window key, and one in the key window is no such
    alsoYes(NSButton.class, @selector(acceptsFirstMouse:), ^BOOL(NSButton *me) {
      return me.window && me.window == gPosedKey;
    });
  });
  NSWindow *before = gPosedKey;
  gPosedKey = sheet;
  act();
  gPosedKey = before;
}

void MVPumpUntilOpen(MVHub *hub) {
  MVPumpUntil(5, ^BOOL {
    return hub.opened && !MVPassesDue();
  });
}

MVHub *MVOpenHub(BOOL poses) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:poses];
  MVPumpUntilOpen(hub);
  return hub;
}

/// What the Activity pane is told is listed on a later turn of the main queue: 9 ms later on an idle Mac, 33 ms and up to
/// 121 ms on its slow cores alone. A hosted runner, its cores taken by the tests run beside it, came to that turn after a
/// fixed 50 ms pump had ended, and the rows read as none.
BOOL MVPumpUntilLines(MVActivityPane *pane, NSUInteger lines) {
  return MVPumpUntil(5, ^BOOL {
    return pane.lines >= lines;
  });
}

void MVCheckClickAnswer(void) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 200, 100) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  NSButton *button = [NSButton buttonWithTitle:@"Trial" target:nil action:nil];
  button.frame = NSMakeRect(20, 20, 100, 30);
  [window.contentView addSubview:button];
  MVPresent(window, MVShowBehind);
  NSDictionary *answer = MVClickControl(window, button, @"trial");
  // a test that reads `found` alone waited out its time for what the click would have done, and said nothing of why
  MVCheck(@"clicks: a click's answer says it was refused, and why, where macOS posts no click of this process, and only there", [answer[@"refused"] isEqual:MVClicksRefusedWhy] == !MVMayClick(), answer.description);
  [window close];
}

void MVCheckSheetPose(void) {
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 600, 400) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  MVPresent(window, MVShowBehind);
  NSAlert *alert = [NSAlert new];
  alert.messageText = @"Trial";
  NSButton *sure = [alert addButtonWithTitle:@"Trial"];
  sure.hasDestructiveAction = YES;
  [alert beginSheetModalForWindow:window completionHandler:nil];
  NSWindow *sheet = alert.window;
  MVPump(0.02);
  NSSize whole = sheet.frame.size;
  BOOL before = sheet.isKeyWindow;
  __block BOOL posed = NO;
  // past the end of its slide, whatever this Mac's takes
  MVSheetPoseKey(sheet, ^{
    posed = sheet.isKeyWindow;
    MVPump(0.4);
  });
  NSSize now = sheet.frame.size;
  MVCheck(@"clicks: a sheet that slides in while it poses as key answers as key until then alone, and keeps its size", !before && posed && !sheet.isKeyWindow && whole.width > 0 && NSEqualSizes(whole, now), [NSString stringWithFormat:@"key %d, then %d, then %d; %@, then %@", before, posed, sheet.isKeyWindow, NSStringFromSize(whole), NSStringFromSize(now)]);
  MVSheetPoseKey(sheet, ^{
    MVClickControl(sheet, sure, @"trial");
  });
  BOOL took = MVPumpUntil(5, ^BOOL {
    return !window.attachedSheet;
  });
  MVCheckRowClick(@"clicks: a button whose act destroys takes a click in a sheet that poses as key", took, nil);
  if (window.attachedSheet) [window endSheet:sheet returnCode:NSModalResponseAbort];
  MVPump(0.1);
  [window close];
}

/// The place of the row of that title in `list`; NSNotFound, and a failure that names the list, where none has it.
static NSUInteger rowTitled(id list, NSString *title) {
  NSUInteger at = [[[list rows] valueForKey:@"title"] indexOfObject:MVWord(title)];
  if (at == NSNotFound) MVCheck([NSString stringWithFormat:@"rows: a row titled %@ stands in its list", MVWord(title)], NO, [NSString stringWithFormat:@"no row titled %@ in %@, in %@", MVWord(title), NSStringFromClass([list class]), [list window].title ?: @"no window"]);
  return at;
}

BOOL MVPokeListRow(id list, NSString *title) {
  NSUInteger at = rowTitled(list, title);
  if (at == NSNotFound || !MVMayClick()) return NO;
  NSWindow *window = [list window];
  [window layoutIfNeeded];
  [window displayIfNeeded];
  MVRealClick(window, [list pointOfRow:at]);
  return YES;
}

BOOL MVPokeRow(MVHub *hub, NSString *title) {
  return MVPokeListRow(MVHubListOf(hub, MVWord(title)), title);
}

void MVChooseRowForSetUp(id list, NSString *title) {
  NSUInteger at = rowTitled(list, title);
  if (at == NSNotFound) return;
  MVRow *row = [list rows][at];
  // laid out and drawn as a person would see it first; the keyboard left where it was, as a pane moves it on a choice
  NSWindow *window = [list window];
  [window layoutIfNeeded];
  [window displayIfNeeded];
  void (^pressed)(MVRow *) = [list isKindOfClass:MVList.class] ? ((MVList *)list).onClick : nil;
  if (pressed) return pressed(row);
  [list selectKey:row.key];
}

void MVChooseHubRowForSetUp(MVHub *hub, NSString *title) {
  MVChooseRowForSetUp(MVHubListOf(hub, MVWord(title)), title);
}

void MVCheckRowClick(NSString *name, BOOL ok, NSString *_Nullable detail) {
  if (MVMayClick()) MVCheck(name, ok, detail);
  else MVSkip(name, MVClicksRefusedWhy);
}

/// A button in a table's one row, AppKit's own, as an outline's disclosure triangle is: for the trial below.
@interface MVRowButtonTrial : NSObject <NSTableViewDataSource, NSTableViewDelegate>
@property(nonatomic) BOOL pressed;
@end

@implementation MVRowButtonTrial
- (NSInteger)numberOfRowsInTableView:(NSTableView *)tableView {
  return 1;
}
- (NSView *)tableView:(NSTableView *)tableView viewForTableColumn:(NSTableColumn *)column row:(NSInteger)row {
  NSView *cell = [[NSView alloc] initWithFrame:NSMakeRect(0, 0, 300, 24)];
  NSButton *button = [NSButton buttonWithTitle:@"Trial" target:self action:@selector(press:)];
  button.frame = NSMakeRect(4, 0, 80, 24);
  [cell addSubview:button];
  return cell;
}
- (void)press:(id)sender {
  self.pressed = YES;
}
@end

/// Whether a button in a table's row takes the click this test sends. A row's own click goes by the table's tracking,
/// which the trial above finds this macOS gives no test click; a control in the row tracks the click itself, and may
/// take one all the same. Tried once, as the trial above is.
static BOOL rowButtonsTakeClicks(void) {
  static int took = -1;
  if (took >= 0) return took;
  MVOffscreenWindow *window = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(0, 0, 320, 200) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  window.releasedWhenClosed = NO;
  NSTableView *table = [[NSTableView alloc] initWithFrame:window.contentView.bounds];
  NSTableColumn *column = [[NSTableColumn alloc] initWithIdentifier:@"trial"];
  column.width = 300;
  [table addTableColumn:column];
  table.rowHeight = 24;
  MVRowButtonTrial *rows = [MVRowButtonTrial new];
  table.dataSource = rows;
  table.delegate = rows;
  window.contentView = table;
  MVPresent(window, MVShowBehind);
  [table reloadData];
  [window layoutIfNeeded];
  [window displayIfNeeded];
  NSView *button = [table viewAtColumn:0 row:0 makeIfNecessary:YES].subviews.firstObject;
  NSRect at = [button convertRect:button.bounds toView:nil];
  MVRealClick(window, NSMakePoint(NSMidX(at), NSMidY(at)));
  for (int i = 0; i < 50 && !rows.pressed; i++) MVPump(0.02);
  took = rows.pressed;
  [window close];
  return took;
}

void MVCheckRowButtonClick(NSString *name, BOOL ok, NSString *_Nullable detail) {
  if (rowButtonsTakeClicks()) MVCheck(name, ok, detail);
  else MVSkip(name, MVMayClick() ? @"this macOS gives a button in a table's row no click a test sends, only a person's" : MVClicksRefusedWhy);
}
