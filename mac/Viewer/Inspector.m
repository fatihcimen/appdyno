// The pane beside the device: what an agent has called, the device's apps, the app's log, its requests and what an audit
// finds, and a link or a push to send, from the parent by messages; and the stream's numbers, from this process.
#import "Place.h"
#import "ViewsPane.h"
#import "Window.h"
#import "Words.h"

// eleven symbols share the Inspector's width, as the system's own Inspectors set them out: a row of their own, edge to edge
static const double kTabHigh = 26, kTabRound = 6, kTabsInset = 10, kInset = 16;

/// The panes in the order their symbols stand, by the index `showPane:` takes.
static const struct {
  const char *identifier, *title, *symbol;
} kTabs[MVPanes] = {
    {"tabPerformance", "Performance", "gauge.with.dots.needle.67percent"},
    {"tabFlows", "Flows", "point.topleft.down.to.point.bottomright.curvepath"},
    {"tabApps", "Apps", "square.grid.2x2"},
    {"tabActivity", "Activity", "clock.arrow.circlepath"},
    {"tabLogs", "Logs", "text.alignleft"},
    {"tabNetwork", "Network", "network"},
    {"tabAccessibility", "Accessibility", "accessibility"},
    {"tabDevice", "Device", "slider.horizontal.3"},
    {"tabLinks", "Links", "link"},
    {"tabPush", "Push", "bell.badge"},
    {"tabViews", "Views", "square.3.layers.3d"},
};

@implementation MVInspector {
  NSArray<NSButton *> *_tabs;
  NSTextField *_paneName;
  NSView *_paneTool;
  NSView *_panes[MVPanes];
  /// What the Performance and Flow panes' rows send to, as they are made.
  __weak id _target;
  MVNumbers *_counted;
  MVList *_apps;
  NSView *_noApps, *_appsGap;
  NSArray<NSDictionary *> *_appList;
  NSSearchField *_filter;
  NSTextField *_appsNote;
  NSButton *_launch, *_quit, *_remove;
  BOOL _appsShown;
  BOOL _open;
}

- (nullable NSString *)stage {
  return self.of.stage;
}

- (instancetype)initWithFrame:(NSRect)frame target:(id)target {
  if ((self = [super initWithFrame:frame])) {
    NSMutableArray *tabs = [NSMutableArray array];
    for (NSInteger i = 0; i < MVPanes; i++) {
      // not by `buttonWithImage:`, which sizes each by the system's cell, ten times over as a room opens: a tab's size is
      // the row's share
      NSButton *tab = [[MVBarButton alloc] initWithFrame:NSZeroRect];
      tab.imagePosition = NSImageOnly;
      tab.target = self;
      tab.action = @selector(tabChosen:);
      tab.bordered = NO;
      tab.wantsLayer = YES;
      tab.layer.cornerRadius = kTabRound;
      tab.layer.cornerCurve = kCACornerCurveContinuous;
      tab.tag = i;
      tab.identifier = @(kTabs[i].identifier);
      tab.toolTip = MVWord(@(kTabs[i].title));
      tab.accessibilityLabel = tab.toolTip;
      [tab.heightAnchor constraintEqualToConstant:kTabHigh].active = YES;
      [tabs addObject:tab];
    }
    _tabs = tabs;
    NSStackView *row = [NSStackView stackViewWithViews:tabs];
    row.distribution = NSStackViewDistributionFillEqually;
    row.spacing = 2;
    NSView *rule = MVSeparator();
    _paneName = MVText(@"", MVStyleTitle);
    for (NSView *part in @[row, rule, _paneName]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:part];
    }
    NSView *head = _paneName;
    _counted = [MVNumbers new];
    _numbers = _counted.view;
    _target = target;
    NSMutableArray *rules = [NSMutableArray arrayWithArray:@[
      [row.topAnchor constraintEqualToAnchor:self.topAnchor
                                    constant:8],
      [row.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                        constant:kTabsInset],
      [row.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                         constant:-kTabsInset],
      [rule.topAnchor constraintEqualToAnchor:row.bottomAnchor
                                     constant:8],
      [rule.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [rule.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
      [head.topAnchor constraintEqualToAnchor:rule.bottomAnchor
                                     constant:12],
      [head.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                         constant:kInset],
      [head.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                          constant:-kInset],
    ]];
    [NSLayoutConstraint activateConstraints:rules];
    // the pane stands a pass after the Inspector: a device's room is its picture and its bar first, so that neither that
    // pass nor this one holds the window for a hitch. One shown meanwhile stands in its place
    [self mark:MVPanePerf];
    __weak MVInspector *weak = self;
    dispatch_async(dispatch_get_main_queue(), ^{
      [weak standChosen];
    });
  }
  return self;
}

- (void)standChosen {
  if (_panes[_chosen].superview) return;
  MV_PROBE(MVProbeAction(@"first pane", MVNowMs()));
  [self showPane:_chosen];
}

/// A pane, made the first time it is wanted: all ten made with the window held its room's first pass for a tenth of a
/// second. Whatever a pane is given, it is given as it is made.
- (NSView *)paneAt:(NSInteger)at {
  if (_panes[at]) return _panes[at];
  NSView *pane;
  switch (at) {
    case MVPanePerf: pane = [[MVPerfPane alloc] initWithFrame:NSZeroRect target:_target]; break;
    case MVPaneFlow: {
      MVFlowPane *flow = [[MVFlowPane alloc] initWithFrame:NSZeroRect target:_target];
      flow.onClick = _onFlowClick;
      pane = flow;
      break;
    }
    case MVPaneApps: pane = [self appsPane]; break;
    case MVPaneActivity: pane = [MVActivityPane new]; break;
    case MVPaneLogs: pane = [MVLogPane new]; break;
    case MVPaneNetwork: pane = [MVNetworkPane new]; break;
    case MVPaneAccessibility: {
      MVAuditPane *audit = [MVAuditPane new];
      audit.onMark = _onMark;
      pane = audit;
      break;
    }
    case MVPaneDevice: pane = [MVDevicePane new]; break;
    case MVPaneLinks: pane = [MVLinkPane new]; break;
    case MVPanePush: pane = [MVPushPane new]; break;
    default: {
      MVViewsPane *views = [MVViewsPane new];
      views.onMark = _onMark;
      pane = views;
      break;
    }
  }
  // a pane not shown yet is the Inspector's still: what it sends names the Inspector's device
  pane.nextResponder = self;
  _panes[at] = pane;
  return pane;
}

- (nullable NSView *)madePane:(NSInteger)pane {
  return _panes[pane];
}

- (MVPerfPane *)perf {
  return (MVPerfPane *)[self paneAt:MVPanePerf];
}

- (MVFlowPane *)flow {
  return (MVFlowPane *)[self paneAt:MVPaneFlow];
}

- (MVActivityPane *)activity {
  return (MVActivityPane *)[self paneAt:MVPaneActivity];
}

- (MVLogPane *)logs {
  return (MVLogPane *)[self paneAt:MVPaneLogs];
}

- (MVNetworkPane *)network {
  return (MVNetworkPane *)[self paneAt:MVPaneNetwork];
}

- (MVAuditPane *)audit {
  return (MVAuditPane *)[self paneAt:MVPaneAccessibility];
}

- (MVDevicePane *)device {
  return (MVDevicePane *)[self paneAt:MVPaneDevice];
}

- (MVLinkPane *)links {
  return (MVLinkPane *)[self paneAt:MVPaneLinks];
}

- (MVPushPane *)push {
  return (MVPushPane *)[self paneAt:MVPanePush];
}

- (MVViewsPane *)views {
  return (MVViewsPane *)[self paneAt:MVPaneViews];
}

- (void)setOnFlowClick:(nullable void (^)(void))onFlowClick {
  _onFlowClick = [onFlowClick copy];
  ((MVFlowPane *)_panes[MVPaneFlow]).onClick = _onFlowClick;
}

- (void)setOnMark:(nullable void (^)(NSDictionary *_Nullable))onMark {
  _onMark = [onMark copy];
  ((MVAuditPane *)_panes[MVPaneAccessibility]).onMark = _onMark;
  ((MVViewsPane *)_panes[MVPaneViews]).onMark = _onMark;
}

- (NSView *)appsPane {
  _filter = [NSSearchField new];
  _filter.placeholderString = MVWord(@"Filter");
  _filter.target = self;
  _filter.action = @selector(filterChanged:);
  _filter.accessibilityLabel = MVWord(@"Filter apps");
  _apps = [MVList new];
  _noApps = MVEmptyCard(@"square.grid.2x2", @"No apps of your own on this device yet.");
  __weak MVInspector *weak = self;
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
  NSStackView *stack = [NSStackView stackViewWithViews:@[_filter, _noApps, _apps, _appsGap, _appsNote, buttons]];
  stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  stack.alignment = NSLayoutAttributeWidth;
  stack.spacing = 8;
  return stack;
}

- (void)enableAppButtons:(BOOL)on {
  _launch.enabled = _quit.enabled = _remove.enabled = on;
}

- (id<MVAsks>)answering:(NSString *)name {
  if ([name isEqual:@"device"]) return self.device;
  if ([name isEqual:@"network"]) return self.network;
  if ([name isEqual:@"views"]) return self.views;
  return [name isEqual:@"push"] ? self.push : self.links;
}

- (BOOL)open {
  return _open;
}

- (void)setOpen:(BOOL)open {
  _open = open;
  [self watchPanes];
}

/// What reads the device runs while its pane shows, and stops when it hides.
- (void)watchPanes {
  // a pane not made yet reads nothing, and is told as it is shown
  ((MVLogPane *)_panes[MVPaneLogs]).watching = _open && _chosen == MVPaneLogs;
  ((MVNetworkPane *)_panes[MVPaneNetwork]).watching = _open && _chosen == MVPaneNetwork;
  ((MVAuditPane *)_panes[MVPaneAccessibility]).watching = _open && _chosen == MVPaneAccessibility;
  ((MVViewsPane *)_panes[MVPaneViews]).watching = _open && _chosen == MVPaneViews;
  // the apps are listed again each time they come into sight: one installed or removed since, by an agent or by Xcode,
  // shows as it is
  BOOL apps = _open && _chosen == MVPaneApps;
  if (apps && !_appsShown) MVEmitFrom(self, @{@"op": @"app", @"action": @"list"});
  _appsShown = apps;
}

- (BOOL)readings {
  return _chosen == MVPanePerf;
}

- (BOOL)flowing {
  return _chosen == MVPaneFlow;
}

- (void)tabChosen:(NSButton *)sender {
  [self showPane:sender.tag];
}

/// Its tab and its name say which pane is chosen.
- (void)mark:(NSInteger)pane {
  for (NSButton *tab in _tabs) {
    BOOL chosen = tab.tag == pane;
    tab.layer.backgroundColor = chosen ? [MVAccent() colorWithAlphaComponent:0.22].CGColor : NSColor.clearColor.CGColor;
    tab.image = MVSymbol(@(kTabs[tab.tag].symbol), chosen ? MVAccent() : MVQuietColor(), 13, chosen ? NSFontWeightSemibold : NSFontWeightRegular);
    tab.accessibilityValue = chosen ? MVWord(@"selected") : nil;
  }
  _paneName.stringValue = MVWord(@(kTabs[pane].title));
  _chosen = pane;
}

- (void)showPane:(NSInteger)pane {
  [self mark:pane];
  // a pane's own control stands at the end of the line of its name, while it is the pane that shows
  [_paneTool removeFromSuperview];
  NSView *shown = [self paneAt:pane];
  _paneTool = [shown conformsToProtocol:@protocol(MVTitled)] ? ((id<MVTitled>)shown).titleTool : nil;
  if (_paneTool) {
    _paneTool.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:_paneTool];
    [NSLayoutConstraint activateConstraints:@[
      [_paneTool.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                               constant:-kInset],
      [_paneTool.centerYAnchor constraintEqualToAnchor:_paneName.centerYAnchor],
    ]];
  }
  if (!shown.superview) [self place:shown];
  for (int i = 0; i < MVPanes; i++) _panes[i].hidden = i != pane;
  [self watchPanes];
  if (self.onPane) self.onPane();
  if (pane == MVPaneLinks || pane == MVPanePush || pane == MVPaneDevice) [(id<MVSendPane>)shown ask];
}

/// A pane stands in the Inspector from the first time it is shown: all ten laid out as it first opened held the window
/// for a quarter of a second.
- (void)place:(NSView *)pane {
  pane.translatesAutoresizingMaskIntoConstraints = NO;
  [self addSubview:pane];
  [NSLayoutConstraint activateConstraints:@[
    [pane.topAnchor constraintEqualToAnchor:_paneName.bottomAnchor
                                   constant:12],
    [pane.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                       constant:kInset],
    [pane.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                        constant:-kInset],
    [pane.bottomAnchor constraintEqualToAnchor:self.bottomAnchor
                                      constant:-kInset],
  ]];
}

- (void)showStats:(NSDictionary *)stats {
  [_counted showStats:stats];
}

- (void)addActivity:(NSDictionary *)call {
  [self.activity add:call];
}

- (void)showApps:(NSDictionary *)message {
  [self paneAt:MVPaneApps];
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
  [self paneAt:MVPaneApps];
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
