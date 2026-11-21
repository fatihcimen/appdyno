// The Apps pane: the device's apps, launched, quit or removed through the parent, which lists them each time it shows.
#import "AppsPane.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

@implementation MVAppsPane {
  MVList *_apps;
  NSView *_noApps, *_appsGap;
  NSArray<NSDictionary *> *_appList;
  NSSearchField *_filter;
  NSTextField *_appsNote;
  NSButton *_launch, *_quit, *_remove;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _filter = [NSSearchField new];
    _filter.placeholderString = MVWord(@"Filter");
    _filter.target = self;
    _filter.action = @selector(filterChanged:);
    _filter.accessibilityLabel = MVWord(@"Filter apps");
    _apps = [MVList new];
    _noApps = MVEmptyCard(@"square.grid.2x2", @"No apps of your own on this device yet.");
    __weak MVAppsPane *weak = self;
    _apps.onSelect = ^(MVRow *row) {
      [weak enableAppButtons:row != nil];
    };
    _appsNote = MVText(@"", MVStyleSub);
    _appsNote.lineBreakMode = NSLineBreakByWordWrapping;
    _appsNote.maximumNumberOfLines = 3;
    MVHoldContent(_appsNote);
    _launch = MVPlaceButton(@"Launch", @"appLaunch", self, @selector(launchApp:));
    _quit = MVPlaceButton(@"Quit", @"appQuit", self, @selector(quitApp:));
    _remove = MVPlaceButton(@"Remove…", @"appRemove", self, @selector(removeApp:));
    NSStackView *buttons = [NSStackView stackViewWithViews:@[_launch, _quit, _remove]];
    buttons.distribution = NSStackViewDistributionFillEqually;
    [self enableAppButtons:NO];
    // the room under the list is the list's while it has rows, and the gap's while it has none: both at once, either took it
    _appsGap = [NSView new];
    [_appsGap setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    [_apps setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    MVPaneFill(self, @[_filter, _noApps, _apps, _appsGap, _appsNote, buttons], 8);
  }
  return self;
}

- (void)enableAppButtons:(BOOL)on {
  _launch.enabled = _quit.enabled = _remove.enabled = on;
}

- (void)showApps:(NSDictionary *)message {
  _appList = [message[@"apps"] isKindOfClass:NSArray.class] ? message[@"apps"] : @[];
  // `Launched Settings` keeps the app's name as it is
  _appsNote.stringValue = MVSentence(message[@"note"] ?: @"");
  [self filterChanged:nil];
}

- (void)filterChanged:(id)sender {
  // the app chosen stays chosen while it is listed: Launch lists the apps again, and Quit comes next
  NSString *chosen = _apps.selected.key;
  NSString *needle = _filter.stringValue;
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  for (NSDictionary *app in _appList) {
    NSString *name = app[@"name"] ?: app[@"id"];
    if (needle.length && ![name localizedStandardContainsString:needle] && ![app[@"id"] localizedStandardContainsString:needle]) continue;
    MVRow *row = [MVRow new];
    row.title = name;
    row.detail = app[@"version"] ? [NSString stringWithFormat:@"%@  ·  %@", app[@"id"], app[@"version"]] : app[@"id"];
    row.symbol = @"app.dashed";
    row.tile = MVHueTile((NSInteger)(name.hash % 6));
    row.key = app[@"id"];
    [rows addObject:row];
  }
  _apps.rows = rows;
  _apps.hidden = rows.count == 0;
  _noApps.hidden = _appsGap.hidden = rows.count > 0;
  [_apps selectKey:chosen];
  [self enableAppButtons:_apps.selected != nil];
}

- (void)pokeApp:(NSString *)app {
  _filter.stringValue = app;
  [self filterChanged:nil];
  [self.window layoutIfNeeded];
  [self.window displayIfNeeded];
  // a row is found only where a person could click it: a list with no room holds rows nobody sees
  BOOL found = _apps.rows.count > 0 && self.window && NSContainsRect(_apps.visibleRect, [_apps convertRect:[(NSTableView *)_apps.documentView rectOfRow:0] fromView:_apps.documentView]);
  if (found) MVRealClick(self.window, [_apps pointOfRow:0]);
  // before macOS 27 a table takes no click a test sends: the row is chosen as that click would have
  if (found && !_apps.selected) [_apps selectKey:_apps.rows[0].key];
  MVEmitFrom(self, @{@"op": @"clicked", @"name": app, @"found": @(found)});
}

- (void)launchApp:(id)sender {
  MVEmitFrom(self, @{@"op": @"app", @"action": @"launch", @"id": _apps.selected.key ?: @""});
}

- (void)quitApp:(id)sender {
  MVEmitFrom(self, @{@"op": @"app", @"action": @"quit", @"id": _apps.selected.key ?: @""});
}

/// As a sheet, never modal over the whole app: a person may be using something else, and this must not take it.
- (void)removeApp:(id)sender {
  MVRow *row = _apps.selected;
  if (!row || !self.window) return;
  NSAlert *alert = [NSAlert new];
  // the app's name as it is: Watch is no word of the window's, and a comma in a name is the name's
  alert.messageText = MVFormat(@"Remove %@?", @[row.title ?: @""]);
  alert.informativeText = MVWord(@"The app and everything it keeps on this device go with it. This cannot be undone.");
  alert.alertStyle = NSAlertStyleWarning;
  NSButton *remove = [alert addButtonWithTitle:MVWord(@"Remove")];
  remove.hasDestructiveAction = YES;
  // by name, as a person's own run and a test press them
  remove.identifier = @"appRemoveConfirm";
  [alert addButtonWithTitle:MVWord(@"Cancel")].identifier = @"appRemoveCancel";
  NSString *key = row.key;
  [alert beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSAlertFirstButtonReturn) MVEmitFrom(self, @{@"op": @"app", @"action": @"remove", @"id": key ?: @""});
                }];
}

@end
