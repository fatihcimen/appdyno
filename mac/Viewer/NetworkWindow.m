// The Network pane's own window, one to a device: as large as a person makes it and kept so, with what the capture is
// doing, the sections and the filter in its toolbar, and the pane filling the rest. Closing it hides it and nothing
// more: the capture runs on, and what it listed is there as it opens again. The pane reads the device while this window
// or its summary in the Inspector shows.
#import "Choices.h"
#import "Defaults.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

static const double kWide = 1180, kTall = 760, kLeastWide = 1100, kLeastTall = 480, kInset = 14;
/// No most, as AppKit itself says a window that may grow as it likes.
static const double kNoMost = 100000;
/// The capture's row and the filter in the toolbar, and what a HAR's row gives the filter of its own.
static const double kCaptureWide = 290, kFilterWide = 210, kHarGives = 84;

/// The window's own view, which names the device the pane's messages are of: its summary's, in that device's Inspector.
@interface MVNetworkRoot : NSView <MVStaged>
@property(nonatomic, weak, nullable) NSView *of;
@end

@implementation MVNetworkRoot
- (nullable NSString *)stage {
  return MVStageOf(_of);
}
@end

/// The toolbar's items, by their names: the capture's row at the start, the sections in the middle, the filter at the end.
static NSArray<NSToolbarItemIdentifier> *items(void) {
  return @[@"networkCapture", NSToolbarFlexibleSpaceItemIdentifier, @"networkSections", NSToolbarFlexibleSpaceItemIdentifier, @"networkFind", @"networkMenu"];
}

@implementation MVNetworkPane (Home)

/// Made with the pane, at the window's size: a pane is told and lays out whether its window is made, shows or not.
- (void)makeRoot {
  MVNetworkRoot *root = [[MVNetworkRoot alloc] initWithFrame:NSMakeRect(0, 0, kWide, kTall)];
  self.translatesAutoresizingMaskIntoConstraints = NO;
  [root addSubview:self];
  [NSLayoutConstraint activateConstraints:@[
    [self.topAnchor constraintEqualToAnchor:root.topAnchor
                                   constant:kInset],
    [self.bottomAnchor constraintEqualToAnchor:root.bottomAnchor
                                      constant:-kInset],
    [self.leadingAnchor constraintEqualToAnchor:root.leadingAnchor
                                       constant:kInset],
    [self.trailingAnchor constraintEqualToAnchor:root.trailingAnchor
                                        constant:-kInset],
  ]];
  // the capture's row has room for its time and its count beside its buttons, the sections for their names and counts,
  // and the filter for a few words: each as wide at any size of the window, which at its least has room for them all, so
  // that none goes into the toolbar's overflow
  _captureWide = [_captureRow.widthAnchor constraintEqualToConstant:kCaptureWide];
  _captureWide.active = YES;
  [_sections.widthAnchor constraintEqualToConstant:250].active = YES;
  _filterWide = [_filter.widthAnchor constraintEqualToConstant:kFilterWide];
  _filterWide.active = YES;
  // the room a window is given goes to the list: a note above it is as tall as its lines, and grows no window
  [_note setContentHuggingPriority:NSLayoutPriorityDefaultHigh forOrientation:NSLayoutConstraintOrientationVertical];
  [_note setContentCompressionResistancePriority:NSLayoutPriorityWindowSizeStayPut - 1 forOrientation:NSLayoutConstraintOrientationVertical];
  _root = root;
}

/// Made as it is first wanted, and shown only as it is asked for.
- (void)makeHome {
  NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
  MVOffscreenWindow *home = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(200, 140, kWide, kTall) styleMask:style backing:NSBackingStoreBuffered defer:YES];
  home.releasedWhenClosed = NO;
  // its toolbar's items whole, and a request open beside a list whose columns all stand in sight, in its language
  home.contentMinSize = NSMakeSize(MAX(kLeastWide, self.leastWide + 2 * kInset), kLeastTall);
  // what a half of a full screen may hold of it, said: unsaid, AppKit worked out the same by all the window's constraints
  // after each event it took as key, most of the pass of a click in it
  home.minFullScreenContentSize = home.contentMinSize;
  home.maxFullScreenContentSize = NSMakeSize(kNoMost, kNoMost);
  home.tabbingMode = NSWindowTabbingModeDisallowed;
  // its cards are the Inspector's, which stand out of a ground and not of a white window
  home.backgroundColor = MVGroundColor();
  home.delegate = self;
  home.contentView = _root;
  // one of its own: toolbars of one name follow each other's items, and each device's holds its own pane's views. Named
  // by a count and not by the pane's address, which a pane made after one freed is given again
  static NSUInteger made = 0;
  NSToolbar *bar = [[NSToolbar alloc] initWithIdentifier:[NSString stringWithFormat:@"network.%lu", (unsigned long)++made]];
  bar.delegate = self;
  bar.displayMode = NSToolbarDisplayModeIconOnly;
  bar.allowsUserCustomization = NO;
  home.toolbar = bar;
  home.toolbarStyle = NSWindowToolbarStyleUnified;
  _home = home;
  [self showBar];
  [self nameHome];
}

/// What the window lists, in its title: a HAR by its file's name, and the app's requests by the device they are of.
- (void)nameHome {
  _home.title = _har ?: MVWord(@"Network");
  _home.subtitle = _har ? MVWord(@"HAR file") : _side.deviceName ?
                                                                 : @"";
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarDefaultItemIdentifiers:(NSToolbar *)toolbar {
  return items();
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarAllowedItemIdentifiers:(NSToolbar *)toolbar {
  return items();
}

- (nullable NSToolbarItem *)toolbar:(NSToolbar *)toolbar itemForItemIdentifier:(NSToolbarItemIdentifier)name willBeInsertedIntoToolbar:(BOOL)flag {
  NSDictionary<NSString *, NSView *> *views = @{@"networkCapture": _captureRow, @"networkSections": _sections, @"networkFind": _filter, @"networkMenu": _more};
  NSDictionary<NSString *, NSString *> *labels = @{@"networkCapture": @"Capture", @"networkSections": @"Requests", @"networkFind": @"Filter", @"networkMenu": @"More"};
  if (!views[name]) return nil;
  NSToolbarItem *item = [[NSToolbarItem alloc] initWithItemIdentifier:name];
  item.label = MVWord(labels[name]);
  item.view = views[name];
  return item;
}

/// A toolbar item stands only where what it holds does: an empty one is no control to press.
- (void)showBar {
  // a HAR's row has Close HAR and a count alone: what a capture's has beside them is the search's, which is what a file
  // is opened for
  CGFloat gives = _har ? kHarGives : 0;
  _captureWide.constant = kCaptureWide - gives;
  _filterWide.constant = kFilterWide + gives;
  if (@available(macOS 15, *))
    for (NSToolbarItem *item in _home.toolbar.items)
      if (item.view) item.hidden = item.view.hidden;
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
  _homeShown = YES;
  [self watchAgain];
  [self keepTime];
  if (_filter.enabled && !behind) [_home makeFirstResponder:_list.tableView];
}

- (void)windowDidResize:(NSNotification *)note {
  [self keepColumns];
}

/// Covered, minimized, hidden with the app or on another Space, and seen again: its time gone stops and starts.
- (void)windowDidChangeOcclusionState:(NSNotification *)note {
  [self keepTime];
}

- (void)windowWillClose:(NSNotification *)note {
  _homeShown = NO;
  [self watchAgain];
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
