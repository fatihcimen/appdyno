// The Network pane's own window, one to a device: as large as a person makes it and kept so, under a toolbar of its own,
// with the pane filling the rest. Closing it hides it and nothing
// more: the capture runs on, and what it listed is there as it opens again. The pane reads the device while this window
// or its summary in the Inspector shows.
#import "Choices.h"
#import "Defaults.h"
#import "NetworkSources.h"
#import "Place.h"
#import "Words.h"

/// What the window opens at, its sidebar, the list and a request beside each other; what it opens at on a screen without
/// that width or that height, its toolbar over it; and the least it takes: room beside a simulator on a small screen.
static const NSSize kOpens = {1280, 800}, kOpensLow = {1180, 760};
static const double kBarHigh = 52, kLeastWide = 760, kLeastTall = 480;

static NSSize opensAt(void) {
  NSSize room = NSScreen.mainScreen.visibleFrame.size;
  return NSMakeSize(room.width < kOpens.width ? kOpensLow.width : kOpens.width, room.height < kOpens.height + kBarHigh ? kOpensLow.height : kOpens.height);
}

/// The window's own view, which names the device the pane's messages are of: its summary's, in that device's Inspector.
/// A window of a file alone has a name of its own.
@interface MVNetworkRoot : NSView <MVStaged>
@property(nonatomic, weak, nullable) NSView *of;
@property(nonatomic, copy, nullable) NSString *named;
@end

@implementation MVNetworkRoot
- (nullable NSString *)stage {
  return _named ?: MVStageOf(_of);
}
@end

@implementation MVNetworkPane (Home)

/// Made with the pane, at the window's size: a pane is told and lays out whether its window is made, shows or not.
- (void)makeRoot {
  MVNetworkRoot *root = [[MVNetworkRoot alloc] initWithFrame:(NSRect){.size = opensAt()}];
  self.translatesAutoresizingMaskIntoConstraints = NO;
  [root addSubview:self];
  [NSLayoutConstraint activateConstraints:@[
    [self.topAnchor constraintEqualToAnchor:root.topAnchor],
    [self.bottomAnchor constraintEqualToAnchor:root.bottomAnchor],
    [self.leadingAnchor constraintEqualToAnchor:root.leadingAnchor],
    [self.trailingAnchor constraintEqualToAnchor:root.trailingAnchor],
  ]];
  // the room a window is given goes to the list: a note above it is as tall as its lines, and grows no window
  [_note setContentHuggingPriority:NSLayoutPriorityDefaultHigh forOrientation:NSLayoutConstraintOrientationVertical];
  [_note setContentCompressionResistancePriority:NSLayoutPriorityWindowSizeStayPut - 1 forOrientation:NSLayoutConstraintOrientationVertical];
  _root = root;
}

/// Made as it is first wanted, and shown only as it is asked for.
- (void)makeHome {
  NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
  MVOffscreenWindow *home = [[MVOffscreenWindow alloc] initWithContentRect:(NSRect){{200, 140}, opensAt()} styleMask:style backing:NSBackingStoreBuffered defer:YES];
  home.releasedWhenClosed = NO;
  // a list whose columns all stand in sight, in its language, with a request open under it
  [home allowContentFrom:NSMakeSize(MAX(kLeastWide, self.listLeast), kLeastTall)];
  home.tabbingMode = NSWindowTabbingModeDisallowed;
  // one flat ground for the list and what it opens, as a person reads them closely
  home.backgroundColor = MVPageColor();
  // and its toolbar on the same one, as the device's window has it: the system's own is another grey in dark
  home.titlebarAppearsTransparent = YES;
  home.delegate = self;
  home.contentView = _root;
  _titled = [[MVWindowTitle alloc] initOfWindow:home];
  home.toolbar = [self newBar];
  // a toolbar put on a window gives what is under it more height than it was made with
  [home setContentSize:opensAt()];
  home.toolbarStyle = NSWindowToolbarStyleUnified;
  _home = home;
  _barStands = YES;
  [self fitSources];
  [self fitBar];
  [self nameHome];
}

- (NSWindow *)home {
  if (!_home) [self makeHome];
  return _home;
}

- (nullable NSWindow *)madeHome {
  return _home;
}

- (nullable MVNetworkSide *)side {
  return _side;
}

- (void)setSide:(nullable MVNetworkSide *)side {
  _side = side;
  // what the pane says goes as its device's from the first, its window open or not: the summary watches through it
  ((MVNetworkRoot *)_root).of = side;
}

- (nullable NSString *)fileAlone {
  return _fileAlone;
}

- (void)setFileAlone:(nullable NSString *)name {
  _fileAlone = [name copy];
  ((MVNetworkRoot *)_root).named = name;
  // the one filled button is the way to a file, as it is to a capture in a device's window
  _begin.title = MVWord(@"Open HAR or Report…");
  _begin.action = @selector(openDocument:);
  [self layOut];
}

- (nullable void (^)(void))onClosed {
  return _onClosed;
}

- (void)setOnClosed:(nullable void (^)(void))closed {
  _onClosed = [closed copy];
}

/// Shown where a person asked, or behind every window where a test does; its frame is kept by the device it is of.
- (void)openWindow:(BOOL)open {
  if (!open) return [_home close];
  [self home];
  NSString *stage = MVStageOf(self) ?: @"";
  _home.identifier = [@"appdynoNetwork:" stringByAppendingString:stage];
  [self nameHome];
  BOOL behind = MVPlaceIsBehind();
  // a test's run keeps no frame, and one kept behind has none to keep
  if (!behind && !MVDefaultsAreATest() && !_home.frameAutosaveName.length) _home.frameAutosaveName = [@"network " stringByAppendingString:stage];
  // a person asked for it: to the front, as the one place that takes the keyboard does it
  if (!_home.isVisible || !behind) MVPresent((MVOffscreenWindow *)_home, behind ? MVShowBehind : MVShowFocused);
  // a text size chosen while it was closed, in what it shows first
  MVTakeTextSizesNow(self);
  [self fitSources];
  _homeShown = YES;
  [self watchAgain];
  [self keepTime];
  if (_filter.enabled && !behind) [_home makeFirstResponder:_list.tableView];
}

/// Made, shown, laid out and drawn in one pass, a window held the main thread 81 to 112 ms, the click's own.
- (void)openWindowThen:(nullable dispatch_block_t)then {
  if (_home) {
    [self openWindow:YES];
    if (then) then();
    return;
  }
  [self home];
  __weak MVNetworkPane *weak = self;
  MVInPasses(@[^{
    MVNetworkPane *pane = weak;
    // its device may have gone since, and its window with it
    if (!pane || !pane->_root) return;
    [pane openWindow:YES];
    if (then) then();
  }]);
}

- (void)windowDidResize:(NSNotification *)note {
  [self fitSources];
  [self keepRoom];
  [self fitBar];
  [self nameHome];
}

/// Covered, minimized, hidden with the app or on another Space, and seen again: its time gone stops and starts.
- (void)windowDidChangeOcclusionState:(NSNotification *)note {
  [self keepTime];
}

- (void)windowWillClose:(NSNotification *)note {
  _homeShown = NO;
  [self watchAgain];
  if (!_fileAlone) return;
  // the parent lets go of the file, and the window of its pane: a file opened again is read again
  MVPaneSend(self, @{@"op": @"control", @"name": @"networkHar"});
  if (_onClosed) _onClosed();
}

- (BOOL)summaryShown {
  return _summaryShown;
}

- (void)setSummaryShown:(BOOL)shown {
  _summaryShown = shown;
  [self watchAgain];
}

- (void)watchAgain {
  self.watching = _summaryShown || _homeShown;
}

/// Its device has gone: the window closes, and lets go of the pane it holds.
- (void)leaveHome {
  [self closeRequests];
  _home.delegate = nil;
  [_home close];
  _home.contentView = nil;
  // the view it stands in holds it, and it that view
  [self removeFromSuperview];
  _root = nil;
}

@end
