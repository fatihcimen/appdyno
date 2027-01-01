// The Apps pane: the device's apps, launched, quit or removed, and a package installed by `manage_app install`, the op an
// agent calls, through the parent: dropped here or on the device, chosen by Install… or from the builds found on this Mac.
#import "AppsPane.h"
#import "EmptyState.h"
#import "List.h"
#import "Open.h"
#import "PaneFrame.h"
#import "PaneHead.h"
#import "Place.h"
#import "Present.h"
#import "RowCopy.h"
#import "Updates.h"
#import "Window.h"
#import "Words.h"

static NSString *const kNoApps = @"square.grid.2x2";
/// How long an app's click is given to come through: a click posted to this process was handled up to 893 ms later on a
/// slowed Mac.
static const double kAppClickSeconds = 3;
static const double kFreshHigh = 20;

/// What `manage_app install` takes, by the name's extension.
static NSArray<NSString *> *packages(void) {
  return @[@"apk", @"aab", @"apks", @"app", @"ipa", @"zip", @"xcarchive"];
}

NSString *_Nullable MVPackageIn(NSPasteboard *board) {
  return MVFileIn(board, packages());
}

void MVChoosePackage(NSWindow *window, void (^chosen)(NSString *path)) {
  if (MVPlaceIsBehind()) return MVOpenOutside(@"install panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  // an app and an archive are folders the panel shows as files
  panel.canChooseDirectories = NO;
  panel.message = MVWord(@"Choose an app to install: .apk, .aab, .apks, .app, .ipa, .zip or .xcarchive");
  [panel beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK) chosen(panel.URL.path);
                }];
}

/// What is done to an app, at the end of its row while it is chosen, in the ink the row's own words have there.
@interface MVAppActs : NSStackView
@property(nonatomic) NSBackgroundStyle backgroundStyle;
@end

@implementation MVAppActs
- (void)setBackgroundStyle:(NSBackgroundStyle)style {
  _backgroundStyle = style;
  NSColor *ink = style == NSBackgroundStyleEmphasized ? NSColor.alternateSelectedControlTextColor : MVInkColor();
  NSArray<NSString *> *symbols = @[@"play.fill", @"stop.fill", @"trash"];
  [self.arrangedSubviews enumerateObjectsUsingBlock:^(NSView *button, NSUInteger at, __unused BOOL *stop) {
    [(MVSymbolButton *)button paint:symbols[at] color:ink];
  }];
}
@end

@interface MVAppsPane () <NSMenuDelegate, NSMenuItemValidation>
@end

@implementation MVAppsPane {
  MVList *_apps;
  /// The app a row's menu was opened for, by its id: rows come and go under an open menu.
  NSString *_menuKey;
  /// In the list's place while it has no row, in a room of its own: the apps are read, none is the person's, or none is
  /// what the filter looks for.
  MVEmptyState *_none;
  NSView *_room;
  NSArray<NSDictionary *> *_appList;
  /// The device is a simulator or an emulator, as the parent tells with its apps; and what removes one of them.
  BOOL _virtual;
  MVSymbolButton *_remove;
  NSMenuItem *_removeItem;
  NSSearchField *_filter;
  NSButton *_choose, *_fresh;
  NSPopUpButton *_builds;
  /// The builds the parent found, nil until it has said; and why it found none, where it says.
  NSArray<NSDictionary *> *_found;
  NSString *_foundWhy;
  /// What it adds once first in a window, a pass at a time.
  NSArray<dispatch_block_t> *_later;
}

@synthesize onSend = _onSend, head = _head, column = _column;

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  if (!self.window || !_later) return;
  MVInPasses(_later);
  _later = nil;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _filter = MVPaneFilter(@"appFilter", @"Filter apps", self, @selector(filterChanged:));
    _apps = [MVList new];
    _apps.inColumn = YES;
    _apps.accessibilityLabel = MVWord(@"Apps");
    _apps.rowMenu = [self rowMenu];
    _apps.rowMenu.delegate = self;
    _none = [[MVEmptyState alloc] initWithName:@"appsNone" symbol:kNoApps acts:@[] inPane:YES];
    _none.waits = YES;
    [_none say:MVWord(@"Reading the apps") words:@""];
    __weak MVAppsPane *weak = self;
    [_apps openRowsBy:^(MVRow *row) {
      [weak act:@"launch" on:row];
    }];
    [_apps giveActs:[self acts]];
    _choose = MVPlaceMain(@"Install…", @"appInstall", self, @selector(choose:));
    // a pull-down's first item is its title: the builds are put under it as the menu opens
    _builds = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:YES];
    _builds.identifier = @"appBuilds";
    _builds.accessibilityLabel = MVWord(@"Recent builds");
    [_builds addItemWithTitle:MVWord(@"Recent Builds")];
    _builds.menu.delegate = self;
    _fresh = [NSButton checkboxWithTitle:MVWord(@"Fresh install: remove its data first") target:nil action:nil];
    _fresh.identifier = @"appFresh";
    // the least a pointer is sure to land on, its row as tall
    [_fresh.heightAnchor constraintEqualToConstant:kFreshHigh].active = YES;
    // the room under the filter is the list's while it has rows, and what says why there is none's while it has not
    _room = _none.room;
    [_apps setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    _head = [[MVPaneHead alloc] initSaying:@"" refresh:@"appsAgain" target:self action:@selector(list:)];
    // the first pass shows the list and its frame; Install, the builds and Fresh come one a pass into the places kept
    // for them once the pane is first in a window: all in the first, its pull-down's and checkbox's first layouts
    // SwiftUI's, held it 46 to 51 ms of the main thread in a real hub
    NSStackView *adds = [NSStackView new], *acts = [NSStackView new], *fresh = [NSStackView new];
    // as high from the first as the checkbox makes it, so that the list ends where it will
    [fresh.heightAnchor constraintEqualToConstant:kFreshHigh].active = YES;
    _column = [[MVPaneFrame alloc] initIn:self segments:nil head:_head narrows:@[_filter] shows:@[_apps, _room, fresh] adds:@[adds] acts:@[acts]];
    _column.hasNarrows = NO;
    NSButton *choose = _choose, *box = _fresh;
    NSPopUpButton *builds = _builds;
    _later = @[^{ [acts addArrangedSubview:choose]; }, ^{ [adds addArrangedSubview:builds]; }, ^{ [fresh addView:box inGravity:NSStackViewGravityLeading]; }];
    [self registerForDraggedTypes:@[NSPasteboardTypeFileURL]];
    self.wantsLayer = YES;
    [self filterChanged:nil];
  }
  return self;
}

- (MVAnswerView *)answer {
  return _head.band;
}

/// The apps as the device has them now, which the parent tells.
- (void)list:(nullable id)sender {
  MVPaneSend(self, @{@"op": @"app", @"action": @"list"});
}

/// One of a row's buttons, as small as its row's words.
static MVSymbolButton *rowAct(NSString *name, NSString *symbol, NSString *label, id target, SEL action) {
  return [MVSymbolButton buttonNamed:name symbol:symbol size:12 label:label target:target action:action];
}

- (NSView *)acts {
  _remove = rowAct(@"appRemove", @"trash", @"Remove…", self, @selector(removeApp:));
  MVAppActs *acts = [MVAppActs stackViewWithViews:@[rowAct(@"appLaunch", @"play.fill", @"Launch", self, @selector(launchApp:)), rowAct(@"appQuit", @"stop.fill", @"Quit", self, @selector(quitApp:)), _remove]];
  acts.spacing = 0;
  return acts;
}

/// The same by name, under a second click.
- (NSMenu *)rowMenu {
  NSMenu *menu = MVCopyMenu(_apps);
  _removeItem = [[NSMenuItem alloc] initWithTitle:MVWord(@"Remove…") action:@selector(removeApp:) keyEquivalent:@""];
  NSArray *acts = @[
    [[NSMenuItem alloc] initWithTitle:MVWord(@"Launch")
                               action:@selector(launchApp:)
                        keyEquivalent:@""],
    [[NSMenuItem alloc] initWithTitle:MVWord(@"Quit")
                               action:@selector(quitApp:)
                        keyEquivalent:@""],
    NSMenuItem.separatorItem,
    _removeItem,
  ];
  for (NSMenuItem *item in acts.reverseObjectEnumerator) {
    if (item.action) item.target = self;
    [menu insertItem:item atIndex:0];
  }
  return menu;
}

/// The app an act is on: the row its menu opened on, whichever is chosen, and the chosen one for a button.
- (nullable MVRow *)rowFor:(id)sender {
  if (![sender isKindOfClass:NSMenuItem.class]) return _apps.selected;
  NSString *key = _menuKey;
  for (MVRow *row in _apps.rows)
    if (key && [row.key isEqual:key]) return row;
  return nil;
}

/// A heading's menu, or the empty room's under the list, has no app to act on; the builds' items stand as they are made.
- (BOOL)validateMenuItem:(NSMenuItem *)item {
  return item.menu != _apps.rowMenu || [self rowFor:item] != nil;
}

- (void)act:(NSString *)action on:(nullable MVRow *)row {
  MVEmitFrom(self, @{@"op": @"app", @"action": action, @"id": row.key ?: @""});
}

- (void)showApps:(NSDictionary *)message {
  _appList = [message[@"apps"] isKindOfClass:NSArray.class] ? message[@"apps"] : @[];
  _virtual = [message[@"virtual"] boolValue];
  // three points where it asks first
  _remove.toolTip = _remove.accessibilityLabel = _removeItem.title = MVWord(_virtual ? @"Remove" : @"Remove…");
  // `Launched Settings` stands where an install's outcome does, and never over one under way; one that closed as it
  // started is no success
  if (message[@"note"] && !self.answer.waiting) [self.answer show:@{@"ok": @YES, @"text": message[@"note"], @"caution": message[@"caution"] ?: @NO}];
  _column.hasNarrows = _appList.count > 0;
  [self sayCount];
  [self filterChanged:nil];
}

/// How many the device lists, first and strong, and how many of them are the person's own where the rest are the system's.
- (void)sayCount {
  NSUInteger own = [_appList indexesOfObjectsPassingTest:^BOOL(NSDictionary *app, __unused NSUInteger at, __unused BOOL *stop) {
                     return [app[@"own"] boolValue];
                   }].count;
  NSString *all = _appList.count == 1 ? MVWord(@"1 app") : MVFormat(@"%@ apps", @[MVCount(_appList.count)]);
  if (!_appList.count) [_head say:@""];
  else [_head say:all then:!own || own == _appList.count ? @"" : MVFormat(@", %@ of them yours", @[MVCount(own)])];
}

- (void)filterChanged:(id)sender {
  // the app chosen stays chosen while it is listed: Launch lists the apps again, and Quit comes next
  NSString *chosen = _apps.selected.key;
  NSString *needle = _filter.stringValue;
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  // the person's own apps first, then the system's a simulator lists as well, each by its name
  NSMutableArray<NSDictionary *> *apps = [NSMutableArray array];
  for (NSDictionary *app in _appList) {
    NSString *name = app[@"name"] ?: app[@"id"];
    if (!needle.length || MVHoldsWords(name, needle) || MVHoldsWords(app[@"id"], needle)) [apps addObject:app];
  }
  [apps sortUsingComparator:^NSComparisonResult(NSDictionary *a, NSDictionary *b) {
    BOOL ownA = [a[@"own"] boolValue], ownB = [b[@"own"] boolValue];
    if (ownA != ownB) return ownA ? NSOrderedAscending : NSOrderedDescending;
    return [(a[@"name"] ?: a[@"id"]) localizedStandardCompare:(b[@"name"] ?: b[@"id"])];
  }];
  // headed only where both stand: a list of one kind needs no heading
  BOOL both = [apps.firstObject[@"own"] boolValue] && ![apps.lastObject[@"own"] boolValue];
  BOOL ownBefore = NO;
  for (NSDictionary *app in apps) {
    NSString *name = app[@"name"] ?: app[@"id"];
    BOOL own = [app[@"own"] boolValue];
    if (both && (app == apps.firstObject || own != ownBefore)) [rows addObject:[MVRow headerNamed:MVWord(own ? @"Your Apps" : @"System Apps")]];
    ownBefore = own;
    MVRow *row = [MVRow new];
    row.title = name;
    // a system app's version is the system's, 1.0 on each of a simulator's: only the person's own says one worth reading
    row.detail = own && app[@"version"] ? [NSString stringWithFormat:@"%@  ·  %@", app[@"id"], app[@"version"]] : app[@"id"];
    row.symbol = @"app.dashed";
    row.tile = MVHueTile((NSInteger)(name.hash % 6));
    row.picture = [app[@"icon"] isKindOfClass:NSString.class] ? app[@"icon"] : nil;
    row.key = app[@"id"];
    [rows addObject:row];
  }
  _apps.rows = rows;
  _apps.hidden = rows.count == 0;
  _room.hidden = rows.count > 0;
  if (!rows.count) [self sayNone:needle];
  [_apps selectKey:chosen];
}

/// The apps are read before anything says there are none; then none of the person's own, or none the filter finds.
- (void)sayNone:(NSString *)sought {
  BOOL told = _appList != nil, any = sought.length && _appList.count;
  _none.waits = !told;
  [_none mark:any ? @"magnifyingglass" : kNoApps color:MVQuietColor()];
  if (!told) return [_none say:MVWord(@"Reading the apps") words:@""];
  if (any) return [_none say:MVFormat(@"No app matches “%@”", @[sought]) words:@""];
  [_none say:MVWord(@"No apps of your own yet") words:MVWord(@"Drop a build here, or choose Install…")];
}

- (void)pokeApp:(NSString *)app {
  _filter.stringValue = app;
  [self filterChanged:nil];
  [self.window layoutIfNeeded];
  [self.window displayIfNeeded];
  // a row is found only where a person could click it: a list with no room holds rows nobody sees
  NSTableView *table = _apps.documentView;
  BOOL found = _apps.rows.count > 0 && self.window && NSContainsRect(_apps.visibleRect, [_apps convertRect:NSInsetRect([table rectOfRow:0], MVRowInset, 0) fromView:table]);
  if (!found) return MVEmitFrom(self, @{@"op": @"clicked", @"name": app, @"found": @NO});
  // a person's click makes the window key before its table sees it, and a table chooses no row on a click in a window
  // that is not: a test's window, kept behind and never key, poses as key until the click is answered
  id<MVKeptBehind> kept = [self.window conformsToProtocol:@protocol(MVKeptBehind)] ? (id<MVKeptBehind>)self.window : nil;
  BOOL pose = kept && !kept.poses;
  kept.poses = YES;
  MVRealClick(self.window, [_apps pointOfRow:0]);
  void (^answered)(void) = ^{
    if (pose) kept.poses = NO;
  };
  [self answerApp:app key:_apps.rows[0].key until:[NSDate dateWithTimeIntervalSinceNow:kAppClickSeconds] done:answered];
}

/// Whether the app's row is chosen, said once it is or once its click has had the time to come through, `done` first: an
/// answer that said found alone let a test go on as if a click that chose nothing had chosen it.
- (void)answerApp:(NSString *)app key:(NSString *)key until:(NSDate *)until done:(void (^)(void))done {
  BOOL chosen = [_apps.selected.key isEqual:key];
  if (!chosen && until.timeIntervalSinceNow > 0) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.02 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      [self answerApp:app key:key until:until done:done];
    });
    return;
  }
  done();
  MVEmitFrom(self, MVClickAnswer(@{@"op": @"clicked", @"name": app, @"found": @YES, @"chosen": @(chosen)}));
}

- (void)launchApp:(id)sender {
  [self act:@"launch" on:[self rowFor:sender]];
}

- (void)quitApp:(id)sender {
  [self act:@"quit" on:[self rowFor:sender]];
}

/// At once on a simulator or an emulator. What an app keeps on a phone may be a person's own and nothing brings it back:
/// asked there, as a sheet, never modal over the whole app.
- (void)removeApp:(id)sender {
  MVRow *row = [self rowFor:sender];
  if (!row || !self.window) return;
  if (_virtual) return [self act:@"remove" on:row];
  NSAlert *alert = [NSAlert new];
  // the app's name as it is: Watch is no word of the window's, and a comma in a name is the name's
  alert.messageText = MVFormat(@"Remove %@?", @[row.title ?: @""]);
  alert.informativeText = MVWord(@"The app and everything it keeps on this device go with it. This cannot be undone.");
  alert.alertStyle = NSAlertStyleWarning;
  NSButton *remove = [alert addButtonWithTitle:MVWord(@"Remove")];
  remove.hasDestructiveAction = YES;
  // by name, as a person's own run and a test press them
  remove.identifier = @"appRemoveConfirm";
  MVAlertCancel(alert, @"appRemoveCancel");
  [alert beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSAlertFirstButtonReturn) [self act:@"remove" on:row];
                }];
}

/// A panel takes the keyboard, which a window kept behind never does: a test gives the file as a drop would.
- (void)choose:(id)sender {
  MVChoosePackage(self.window, ^(NSString *path) {
    [self install:path];
  });
}

- (void)install:(NSString *)path {
  if (self.answer.waiting) return;
  [self.answer sending:MVFormat(@"Installing %@", @[path.lastPathComponent])];
  [self enableInstall];
  MVPaneSend(self, @{@"op": @"control", @"name": @"appInstall", @"path": path, @"fresh": @(_fresh.state == NSControlStateValueOn)});
}

/// One install at a time: a second would race the first for what the pane says.
- (void)enableInstall {
  _choose.enabled = _builds.enabled = !self.answer.waiting;
}

- (void)show:(NSDictionary *)m {
  if (m[@"builds"]) {
    _found = [m[@"builds"] isKindOfClass:NSArray.class] ? m[@"builds"] : @[];
    _foundWhy = [m[@"buildsWhy"] isKindOfClass:NSString.class] ? m[@"buildsWhy"] : nil;
    return [self fillBuilds];
  }
  [self.answer show:m];
  [self enableInstall];
  // what was installed is listed with the rest
  if ([m[@"ok"] boolValue]) [self list:nil];
}

/// The builds found, asked again each time the menu opens: what it held last stands until the answer comes. A row's keeps
/// the app it opens for.
- (void)menuNeedsUpdate:(NSMenu *)menu {
  if (menu == _apps.rowMenu) {
    _menuKey = _apps.clickedKey;
    return;
  }
  [self fillBuilds];
  MVPaneSend(self, @{@"op": @"control", @"name": @"appBuilds"});
}

- (NSMenuItem *)said:(NSString *)words {
  NSMenuItem *item = [_builds.menu addItemWithTitle:words action:nil keyEquivalent:@""];
  item.enabled = NO;
  return item;
}

/// Those this device takes first, then the rest under a heading: each by its name, its kind and its age.
- (void)fillBuilds {
  NSMenu *menu = _builds.menu;
  while (menu.numberOfItems > 1) [menu removeItemAtIndex:1];
  if (!_found) [self said:MVWord(@"Looking for builds…")];
  else if (!_found.count) [self said:MVSentence(_foundWhy ?: @"No builds found on this Mac")];
  for (NSNumber *fits in @[@YES, @NO]) {
    BOOL headed = fits.boolValue;
    for (NSDictionary *build in _found) {
      if ([build[@"fits"] boolValue] != fits.boolValue) continue;
      if (!headed) [self said:MVWord(@"Not for this device")];
      headed = YES;
      NSString *title = [NSString stringWithFormat:@"%@  ·  %@  ·  %@", build[@"name"], MVWord([build[@"kind"] description]), MVSentence([build[@"age"] description])];
      NSMenuItem *item = [menu addItemWithTitle:title action:@selector(installBuild:) keyEquivalent:@""];
      item.target = self;
      item.representedObject = build[@"path"];
      item.toolTip = build[@"path"];
    }
  }
}

- (void)installBuild:(NSMenuItem *)item {
  [self install:[item.representedObject description]];
}

- (NSArray<NSString *> *)buildsShown {
  NSMutableArray *titles = [NSMutableArray array];
  for (NSMenuItem *item in _builds.menu.itemArray) [titles addObject:item.title];
  return titles;
}

/// Where a drop would land is ringed while one is over it, as the system's own drop targets are, and only then: a round
/// corner cuts the foot's rule, which runs past the pane to the Inspector's edges.
- (void)ring:(BOOL)on {
  self.layer.borderColor = MVColorIn(self, MVAccent()).CGColor;
  self.layer.borderWidth = on ? 2 : 0;
  self.layer.cornerRadius = on ? 10 : 0;
}

- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender {
  BOOL takes = MVPackageIn(sender.draggingPasteboard) && !self.answer.waiting;
  [self ring:takes];
  return takes ? NSDragOperationCopy : NSDragOperationNone;
}

- (void)draggingExited:(nullable id<NSDraggingInfo>)sender {
  [self ring:NO];
}

- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
  NSString *path = MVPackageIn(sender.draggingPasteboard);
  [self ring:NO];
  if (!path || self.answer.waiting) return NO;
  [self install:path];
  return YES;
}

@end
