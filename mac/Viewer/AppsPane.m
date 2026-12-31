// The Apps pane: the device's apps, launched, quit or removed, and a package installed by `manage_app install`, the op an
// agent calls, through the parent: dropped here or on the device, chosen by Install… or from the builds found on this Mac.
#import "AppsPane.h"
#import "EmptyState.h"
#import "List.h"
#import "Open.h"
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

@synthesize onSend = _onSend;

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
    [_fresh.heightAnchor constraintGreaterThanOrEqualToConstant:20].active = YES;
    _answer = [MVAnswerView new];
    // the room under the filter is the list's while it has rows, and what says why there is none's while it has not
    _room = _none.room;
    [_apps setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    NSStackView *stack = MVPaneFill(self, @[_filter, _apps, _room], 8);
    // what installs stands off the list, whether it has rows or not
    for (NSView *over in @[_apps, _room]) [stack setCustomSpacing:12 afterView:over];
    // the first pass shows the filter and the list; Install with the builds, and Fresh with the answer
    // come a part a pass once the pane is first in a window: all in the first, its pull-down's and checkbox's first
    // layouts SwiftUI's, held it 46 to 51 ms of the main thread in a real hub
    NSMutableArray<dispatch_block_t> *later = [NSMutableArray array];
    for (NSArray<NSView *> *part in @[@[MVPaneRow(@[_choose, _builds])], @[MVPaneOwnWidth(_fresh), _answer]])
      [later addObject:^{
        for (NSView *view in part) [stack addArrangedSubview:view];
      }];
    _later = later;
    [self registerForDraggedTypes:@[NSPasteboardTypeFileURL]];
    // where a drop would land is ringed while one is over it, as the system's own drop targets are
    self.wantsLayer = YES;
    self.layer.cornerRadius = 8;
    [self filterChanged:nil];
  }
  return self;
}

- (NSView *)acts {
  _remove = [MVSymbolButton buttonNamed:@"appRemove" symbol:@"trash" size:12 label:@"Remove…" target:self action:@selector(removeApp:)];
  MVAppActs *acts = [MVAppActs stackViewWithViews:@[
    [MVSymbolButton buttonNamed:@"appLaunch"
                         symbol:@"play.fill"
                           size:12
                          label:@"Launch"
                         target:self
                         action:@selector(launchApp:)],
    [MVSymbolButton buttonNamed:@"appQuit"
                         symbol:@"stop.fill"
                           size:12
                          label:@"Quit"
                         target:self
                         action:@selector(quitApp:)],
    _remove,
  ]];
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
  if (message[@"note"] && !_answer.waiting) [_answer show:@{@"ok": @YES, @"text": message[@"note"], @"caution": message[@"caution"] ?: @NO}];
  [self filterChanged:nil];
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
  if (_answer.waiting) return;
  [_answer sending:MVFormat(@"Installing %@", @[path.lastPathComponent])];
  [self enableInstall];
  MVPaneSend(self, @{@"op": @"control", @"name": @"appInstall", @"path": path, @"fresh": @(_fresh.state == NSControlStateValueOn)});
}

/// One install at a time: a second would race the first for what the pane says.
- (void)enableInstall {
  _choose.enabled = _builds.enabled = !_answer.waiting;
}

- (void)show:(NSDictionary *)m {
  if (m[@"builds"]) {
    _found = [m[@"builds"] isKindOfClass:NSArray.class] ? m[@"builds"] : @[];
    _foundWhy = [m[@"buildsWhy"] isKindOfClass:NSString.class] ? m[@"buildsWhy"] : nil;
    return [self fillBuilds];
  }
  [_answer show:m];
  [self enableInstall];
  // what was installed is listed with the rest
  if ([m[@"ok"] boolValue]) MVPaneSend(self, @{@"op": @"app", @"action": @"list"});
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

- (NSDragOperation)draggingEntered:(id<NSDraggingInfo>)sender {
  BOOL takes = MVPackageIn(sender.draggingPasteboard) && !_answer.waiting;
  self.layer.borderColor = MVColorIn(self, MVAccent()).CGColor;
  self.layer.borderWidth = takes ? 2 : 0;
  return takes ? NSDragOperationCopy : NSDragOperationNone;
}

- (void)draggingExited:(nullable id<NSDraggingInfo>)sender {
  self.layer.borderWidth = 0;
}

- (BOOL)performDragOperation:(id<NSDraggingInfo>)sender {
  self.layer.borderWidth = 0;
  NSString *path = MVPackageIn(sender.draggingPasteboard);
  if (!path || _answer.waiting) return NO;
  [self install:path];
  return YES;
}

@end
