// The Network window's toolbar, as a person makes it: the capture, Clear List, the words that narrow the list, how fast
// the app's network is, the rules, where a request's card stands, and More. Each stands in it whatever the capture is
// doing, dimmed where it does nothing now and saying why under the pointer, and each is in the Network menu too, so
// that a person who takes it off the toolbar still has what it does.
#import "BarItem.h"
#import "Choices.h"
#import "Defaults.h"
#import "NetworkSources.h"
#import "Place.h"
#import "WindowParts.h"
#import "Words.h"

/// The search's least width and its most: between them it takes what the other items leave.
static const double kSearchLeast = 180, kSearchMost = 420;
/// The window's width from which its buttons say their words beside their marks, and what more of it the sidebar's button
/// takes: the toolbar is as wide as the window whatever stands under it.
static const double kWordsFrom = 1080, kSwitchTakes = 72;
/// The title has a quarter of the window beside a full toolbar, less this.
static const double kTitleGives = 26;
static NSString *const kKept = @"toolbar.network";
/// Why the speed and the rules are off, where a capture has none.
static NSString *const kNoRules = @"Rules and network speed work with in-app capture and Appdyno's own proxy";

/// The items as they stand for a person who never changed them. The spaces are what parts them into three on the system
/// that puts neighbours on one ground: the capture's, the search, and how the window stands.
static NSArray<NSToolbarItemIdentifier> *standing(void) {
  return @[@"networkCapture", @"networkClear", NSToolbarSpaceItemIdentifier, @"networkFind", NSToolbarFlexibleSpaceItemIdentifier, @"networkSpeed", @"networkRules", @"networkLayout", @"networkMenu"];
}

/// The window's own, at its start where it has the room for the sidebar: no part of what a person made of the toolbar.
static NSString *const kSwitch = @"networkSidebar";

/// And its title, which stands before all but that, on every such window.
static NSString *const kTitle = @"networkTitle";

/// Those of a window of a file alone, which has no capture to start, clear, slow or answer.
static NSArray<NSToolbarItemIdentifier> *ofFile(void) {
  return @[@"networkFind", NSToolbarFlexibleSpaceItemIdentifier, @"networkLayout", @"networkMenu"];
}

/// What each says of itself in the palette, and where the window has no room for it: its words and its mark.
static NSArray<NSString *> *labelOf(NSString *name) {
  NSDictionary *all = @{@"networkCapture": @[@"Capture", @"record.circle"],
                        @"networkClear": @[@"Clear List", @"trash"],
                        @"networkFind": @[@"Search", @"magnifyingglass"],
                        @"networkSpeed": @[@"Network Speed", @"hare"],
                        @"networkRules": @[@"Rules", @"arrow.triangle.turn.up.right.diamond"],
                        @"networkNew": @[@"New Request…", @"square.and.pencil"],
                        @"networkLayout": @[@"Details Under the List", @"rectangle.bottomhalf.inset.filled"],
                        kSwitch: @[@"Sidebar", @"sidebar.leading"],
                        kTitle: @[@"Title", @"textformat"],
                        @"networkMenu": @[@"More", @"ellipsis.circle"]};
  return all[name];
}

/// What it does in the overflow, where the window has no room for it: the Network menu's own item.
static NSMenuItem *overflowOf(NSString *name, id target) {
  NSDictionary *deeds = @{@"networkCapture": @"networkGo", @"networkClear": @"networkClear", @"networkSpeed": @"networkThrottle", @"networkRules": @"networkRules", @"networkNew": @"networkNew", @"networkLayout": @"networkLayout", kSwitch: kSwitch};
  return deeds[name] ? MVNetworkBarItem(deeds[name], target) : nil;
}

/// The first of these that stands whole in this room under a window's title, and the last where none does.
static NSString *fitting(NSArray<NSString *> *says, double room) {
  NSDictionary *look = @{NSFontAttributeName: [NSFont systemFontOfSize:NSFont.smallSystemFontSize]};
  for (NSString *one in says)
    if ([one sizeWithAttributes:look].width <= room) return one;
  return says.lastObject;
}

@implementation MVNetworkPane (Toolbar)

/// Made with the pane: what each says is told whether its window is made or not.
- (void)makeBar {
  _go = [MVBarAct actNamed:@"networkGo" symbol:@"record.circle" words:MVWord(@"Start") target:self action:@selector(go:)];
  _shut = [MVBarAct actNamed:@"networkHarClose" symbol:@"xmark.circle" words:MVWord(@"Close HAR") target:self action:@selector(closeHar)];
  _again = [MVBarAct actNamed:@"networkRead" symbol:@"arrow.clockwise" words:MVWord(@"Refresh") target:self action:@selector(readAgain:)];
  _captureRow = [NSStackView stackViewWithViews:@[_go, _shut, _again]];
  _captureRow.spacing = 2;
  _clear = [MVBarAct actNamed:@"networkClear" symbol:@"trash" words:MVWord(@"Clear List") target:self action:@selector(clearList:)];
  _clear.brief = YES;
  _throttle = [MVBarPopUp new];
  _throttle.identifier = @"networkThrottle";
  _throttle.accessibilityLabel = MVWord(@"Network speed");
  _throttle.target = self;
  _throttle.action = @selector(throttleChosen:);
  [self fillSpeeds];
  _ruled = [MVBarAct actNamed:@"networkShowRules" symbol:@"arrow.triangle.turn.up.right.diamond" words:MVWord(@"Rules") target:self action:@selector(turnRules)];
  // it says which of the two shows, as a switch does
  _ruled.buttonType = NSButtonTypePushOnPushOff;
  _compose = [MVBarAct actNamed:@"networkNew" symbol:@"square.and.pencil" words:MVWord(@"New Request…") target:self action:@selector(writeNew)];
  _compose.brief = YES;
  _placed = [MVBarAct actNamed:@"networkLayout" symbol:@"rectangle.righthalf.inset.filled" words:MVWord(@"Details Under the List") target:self action:@selector(turnLayout)];
  _placed.brief = YES;
  _more = [MVBarAct actNamed:@"networkMore" symbol:@"ellipsis.circle" words:MVWord(@"More") target:self action:@selector(openMenu:)];
  _more.brief = YES;
  _filter = [MVFilterField new];
  [_filter.widthAnchor constraintGreaterThanOrEqualToConstant:kSearchLeast].active = YES;
  [_filter.widthAnchor constraintLessThanOrEqualToConstant:kSearchMost].active = YES;
  [_filter setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
}

- (void)clearList:(id)sender {
  [self choose:@"networkClear"];
}

- (NSToolbar *)newBar {
  // one of its own: toolbars of one name follow each other's items, and each device's holds its own pane's views. Named
  // by a count and not by the pane's address, which a pane made after one freed is given again
  static NSUInteger made = 0;
  NSToolbar *bar = [[NSToolbar alloc] initWithIdentifier:[NSString stringWithFormat:@"network.%lu", (unsigned long)++made]];
  bar.delegate = self;
  bar.displayMode = NSToolbarDisplayModeIconOnly;
  bar.allowsUserCustomization = !_fileAlone;
  // its buttons say their own words, where the window has the room
  if (@available(macOS 15, *)) bar.allowsDisplayModeCustomization = NO;
  return bar;
}

/// View › Hide Toolbar, on this window while it is in front.
- (void)toggleBar:(id)sender {
  MVToggleBar(_home);
}

/// The search in the toolbar, for Find: put back where a person took it off, and the toolbar shown where they hid it.
- (void)bringFilter {
  NSToolbar *bar = _home.toolbar;
  if (!bar.visible) MVToggleBar(_home);
  NSArray<NSToolbarItemIdentifier> *items = [bar.items valueForKey:@"itemIdentifier"];
  if ([items containsObject:@"networkFind"]) return;
  // after what stands before it as the toolbar is made, and the space that parts them
  NSUInteger at = 0;
  for (NSString *name in @[kTitle, @"networkCapture", @"networkClear"])
    if ([items containsObject:name]) at = MAX(at, [items indexOfObject:name] + 1);
  if (at < items.count && [items[at] isEqual:NSToolbarSpaceItemIdentifier]) at++;
  [bar insertItemWithItemIdentifier:@"networkFind" atIndex:(NSInteger)at];
}

/// As a person left the toolbar of the last such window, of the items this version has.
- (NSArray<NSToolbarItemIdentifier> *)keptItems {
  if (_fileAlone) return [@[kTitle] arrayByAddingObjectsFromArray:ofFile()];
  NSArray *kept = [MVDefaults() arrayForKey:kKept];
  NSArray *made = [self toolbarAllowedItemIdentifiers:_home.toolbar];
  NSArray *stands = [kept filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(id item, __unused NSDictionary *bindings) {
                            return [made containsObject:item];
                          }]];
  return [@[kTitle] arrayByAddingObjectsFromArray:kept ? stands : standing()];
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarDefaultItemIdentifiers:(NSToolbar *)toolbar {
  // the palette's default set is the toolbar's own; one made stands as a person left the last
  return !toolbar.customizationPaletteIsRunning ? [self keptItems] : [(self.roomForSources ? @[kSwitch, kTitle] : @[kTitle]) arrayByAddingObjectsFromArray:standing()];
}

/// The window goes by its title, whatever a person makes of the rest.
- (NSSet<NSToolbarItemIdentifier> *)toolbarImmovableItemIdentifiers:(NSToolbar *)toolbar {
  return [NSSet setWithObject:kTitle];
}

- (NSArray<NSToolbarItemIdentifier> *)toolbarAllowedItemIdentifiers:(NSToolbar *)toolbar {
  // New Request is a person's to put there: with it, a window at its least has no room for More
  return [standing() arrayByAddingObjectsFromArray:@[@"networkNew", kSwitch, kTitle, NSToolbarSpaceItemIdentifier]];
}

- (nullable NSToolbarItem *)toolbar:(NSToolbar *)toolbar itemForItemIdentifier:(NSToolbarItemIdentifier)name willBeInsertedIntoToolbar:(BOOL)inserted {
  NSDictionary<NSString *, NSView *> *views = @{@"networkCapture": _captureRow, @"networkClear": _clear, @"networkFind": _filter, @"networkSpeed": _throttle, @"networkRules": _ruled, @"networkNew": _compose, @"networkLayout": _placed, @"networkMenu": _more, kSwitch: _aside, kTitle: _titled};
  NSArray<NSString *> *label = labelOf(name);
  if (!label) return nil;
  NSToolbarItem *item = [[MVHeardItem alloc] initWithItemIdentifier:name];
  item.label = item.paletteLabel = MVWord(label[0]);
  // in the palette, what stands for it: the control itself is in one toolbar at a time
  if (!inserted) {
    item.image = MVSystemSymbol(label[1], item.label);
    return item;
  }
  // in a view of its own, which the system gives the ground of its look as it does its own buttons
  item.view = [views[name] isKindOfClass:NSButton.class] ? [NSStackView stackViewWithViews:@[views[name]]] : views[name];
  item.menuFormRepresentation = overflowOf(name, self);
  // at the bar's start, where a Mac app's sidebar is turned, and the title after it, on no ground of a button's
  item.navigational = [@[kSwitch, kTitle] containsObject:name];
  if ([name isEqual:kTitle]) item.bordered = NO;
  // its words are heard as they are: a label would be read with each
  if ([name isEqual:kTitle]) item.label = @"";
  // what goes last where a person puts more there than the window holds
  if ([@[kTitle, @"networkCapture", @"networkFind"] containsObject:name]) item.visibilityPriority = NSToolbarItemVisibilityPriorityHigh;
  return item;
}

/// A person's set is kept for the next window as they change it, in the palette or by a Command-drag; the toolbar put on
/// its window as it is made is no change of theirs. A window kept behind for a test keeps nothing of a person's.
// shortcut: a second device's window open meanwhile stands as it was until it is made again; tell each if a person asks
- (void)barChanged {
  if (!_barStands || _fileAlone || (MVPlaceIsBehind() && !MVDefaultsAreATest())) return;
  __weak MVNetworkPane *weak = self;
  dispatch_async(dispatch_get_main_queue(), ^{
    MVNetworkPane *pane = weak;
    if (!pane || !pane->_home.toolbar) return;
    NSMutableArray *now = [[pane->_home.toolbar.items valueForKey:@"itemIdentifier"] mutableCopy];
    [now removeObjectsInArray:@[kSwitch, kTitle]];
    if ([now isEqual:standing()]) [MVDefaults() removeObjectForKey:kKept];
    else [MVDefaults() setObject:now forKey:kKept];
  });
}

- (void)itemMoved:(NSNotification *)note {
  if (![@[kSwitch, kTitle] containsObject:[note.userInfo[@"item"] itemIdentifier]]) [self barChanged];
}

- (void)toolbarWillAddItem:(NSNotification *)note {
  [self itemMoved:note];
}

- (void)toolbarDidRemoveItem:(NSNotification *)note {
  [self itemMoved:note];
}

/// The words beside the marks where the window has the room for them, and the marks alone where it has not. Beside a HAR
/// the speed and the rules do nothing, and leave the room of their words to the file's name.
- (void)fitBar {
  BOOL brief = NSWidth(_root.frame) < kWordsFrom + (self.roomForSources ? kSwitchTakes : 0);
  for (MVBarAct *one in @[_go, _shut, _again]) one.brief = brief;
  _ruled.brief = _throttle.brief = brief || _har;
  BOOL under = self.cardUnder, room = self.roomBeside;
  _placed.symbol = under ? @"rectangle.bottomhalf.inset.filled" : @"rectangle.righthalf.inset.filled";
  _placed.enabled = room;
  _placed.toolTip = _placed.accessibilityLabel = !room ? MVWord(@"The window is too narrow for the details beside the list") : MVWord(under ? @"Show the Details Beside the List" : @"Show the Details Under the List");
  _titled.most = self.titleRoom;
  [self sayState];
}

- (double)titleRoom {
  return NSWidth(_root.frame) / 4 - kTitleGives;
}

/// What each of them does now, and why one does nothing.
- (void)sayBar {
  BOOL probe = self.probing;
  _go.title = MVWord(_capturing ? @"Stop" : @"Start");
  _go.symbol = _capturing ? @"stop.circle" : @"record.circle";
  _go.hue = _capturing ? nil : MVRed();
  _go.hidden = _har != nil;
  _shut.hidden = !_har;
  // the title is the file's name, which the system cuts where it is longer than the room
  _shut.toolTip = _har ? [NSString stringWithFormat:@"%@\n%@", MVWord(@"Close HAR"), _har] : MVWord(@"Close HAR");
  _again.hidden = !_capturing || probe || _har;
  [self offerGo];
  _clear.enabled = [self acts:@"networkClear"] && _allRows.count;
  _clear.toolTip = MVWord(@"Clear List");
  NSUInteger on = [_rulesSaid filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *rule, __unused NSDictionary *bindings) {
                                return ![rule[@"off"] boolValue];
                              }]]
                      .count;
  _ruled.count = on && !_har ? MVCount(on) : nil;
  _ruled.state = _onRules ? NSControlStateValueOn : NSControlStateValueOff;
  // what a person set stands in the bar while no capture runs too: the next one begins with it
  BOOL sets = self.setsRules && !_har;
  NSString *why = sets ? nil : MVWord(_har ? @"Rules and network speed act on a capture, not on a HAR file" : kNoRules);
  _ruled.toolTip = why ?: MVWord(_onRules ? @"Hide Rules" : @"Show Rules");
  BOOL slowed = sets && _throttle.indexOfSelectedItem > 0;
  _throttle.symbol = slowed ? @"tortoise" : @"hare";
  _throttle.hue = slowed ? MVOrange() : nil;
  _throttle.toolTip = why ?: !slowed   ? MVWord(@"Network speed")
                         : !probe      ? MVFormat(@"%@ in the next capture", @[_throttle.titleOfSelectedItem])
                         : _throttleBy ? MVFormat(@"Slowed by %@", @[_throttleBy])
                                       : MVWord(@"The app's network is slowed");
  _ruled.enabled = sets || _onRules;
  _throttle.enabled = sets;
  _compose.enabled = !self.whyNoNew;
  _compose.toolTip = MVWord(self.whyNoNew ?: @"New Request…");
  [self fitBar];
}

/// Start and Stop take a press where there is a way to capture and nothing sent is still to be answered.
- (void)offerGo {
  // Wi-Fi is no way where this Mac has no address the phone can reach, and with its page up there is nothing to start
  BOOL wifi = !_capturing && [self.wayNow isEqual:MVNetworkWifi];
  _go.enabled = !_answer.waiting && (_capturing || _ways.count) && (!wifi || (_phone.reachable && !self.connects));
  _begin.enabled = _go.enabled || _refused;
}

/// What the window lists, in its title, and what of: the app, on its device, by the way it is captured, in as many words
/// as stand there whole; or a HAR by its file's name.
- (void)nameHome {
  if (_har || _fileAlone) {
    _home.title = _har ?: _asked ?
                                 : MVWord(@"HAR file");
    _home.subtitle = MVWord(@"HAR · Read Only");
    return;
  }
  NSString *name = _side.deviceName, *way = _capturing ? MVNetworkWayName(_capturing) : nil, *state = way ?: self.stoppedAt;
  _home.title = _app ?: MVWord(@"Network");
  if (!name.length || !state) {
    _home.subtitle = name.length ? name : state ?
                                                : @"";
    return;
  }
  NSMutableArray<NSString *> *says = [NSMutableArray arrayWithObject:[NSString stringWithFormat:@"%@ · %@", name, state]];
  if ([_capturing isEqual:@"probe"]) [says addObject:[NSString stringWithFormat:@"%@ · %@", name, MVWord(@"In-App")]];
  // a way is under the pointer on Stop as well; that the capture stopped, and when, is said here alone
  [says addObject:way ? name : state];
  _home.subtitle = fitting(says, self.titleRoom);
}

@end
