// Tools: what appdyno does at a terminal, from the window. Each row is a command of the parent's own table, run by the parent
// as a person would run it. A section has its colour, and an index that stays in sight while the page scrolls.
#import "HubParts.h"
#import "RunPage.h"
#import "Window.h"
#import "Words.h"

static const double kFieldWide = 300, kIndexTile = 18, kIndexHigh = 36, kIndexGap = 10;

/// A row: the command's name, its title, what it does, what it cannot run without, and the word on its button.
static NSArray<NSDictionary *> *sections(BOOL fromApp) {
  NSMutableArray *mac = [@[
    @[@"tools", @"Get Trace Tools", @"Fetch Android's trace processor now, before a trace needs it.", @"", @"Get"],
    @[@"clients-preview", @"Add to All AI Clients", @"Show the lines first, then add this server to each client.", @"", @"Show Lines"],
    @[@"update-check", @"Check for Updates", @"Look for a newer release, and change nothing.", @"", @"Check"],
    @[@"update", @"Update", @"Move to the latest release, verified before anything changes.", @"", @"Update"],
  ] mutableCopy];
  if (fromApp) {
    // the app carries its own trace processor, so there is nothing to get
    [mac removeObjectAtIndex:0];
    [mac insertObject:@[@"path-on", @"Add to PATH", @"Put this appdyno on the PATH of every shell.", @"", @"Add"] atIndex:1];
    [mac insertObject:@[@"path-off", @"Take off PATH", @"Take this appdyno off the PATH again.", @"", @"Remove"] atIndex:2];
  }
  return @[
    @{@"title": @"Performance Gate",
      @"symbol": @"gauge.with.dots.needle.33percent",
      @"hue": @0,
      @"rows": @[
        @[@"baseline", @"Save as Baseline", @"Keep the newest runs as what later ones are compared with.", @"a", @"Save"],
        @[@"compare", @"Compare with Baseline", @"Say whether the newest runs got worse.", @"a", @"Compare"],
        @[@"why", @"Find Out Why", @"Find a regression's cause on the device.", @"a", @"Find Out"],
        @[@"survey", @"Measure Everything", @"Run each performance measure on the device in turn, then gather the results in one report page. The app restarts.", @"ad", @"Start"],
      ]},
    @{@"title": @"Flows",
      @"symbol": @"arrow.triangle.branch",
      @"hue": @1,
      @"rows": @[@[@"flows", @"Run Flows", @"Replay every flow in the folder on the device.", @"df", @"Run"]]},
    // appdyno's own simulators and emulators for lanes, with what `pool status` says of them above its rows
    @{@"title": @"Pool",
      @"symbol": @"square.stack.3d.down.right",
      @"hue": @5,
      @"pool": @YES,
      @"rows": @[
        @[@"pool-up", @"Boot the Pool", @"Bring each kind up to its target: the pool's own devices first, then new copies.", @"t", @"Boot"],
        @[@"pool-down", @"Shut Down the Pool", @"Shut down what the pool booted, and keep its copies to boot again.", @"p", @"Shut Down"],
        @[@"pool-remove", @"Remove the Pool", @"Delete the pool's devices and what their apps hold, after you say yes.", @"p", @"Remove…"],
        @[@"lanes", @"Run Flows in Lanes", @"Share a folder's flows among devices, a lane each, and open one page at the end.", @"", @"Run…"],
      ]},
    @{@"title": @"Record",
      @"symbol": @"record.circle",
      @"hue": @2,
      @"rows": @[
        @[@"timeline", @"Timeline", @"Keep video, touches, frames and requests on one clock for 30 s.", @"ad", @"Record"],
        @[@"flight", @"Flight Recorder", @"Keep the last seconds of the app, saved on a crash or a stall, until you stop it.", @"ad", @"Start"],
        @[@"measure", @"Measure While I Test", @"Watch the app while you run your own tests elsewhere, until you stop it.", @"ad", @"Start"],
      ]},
    @{@"title": @"Reports",
      @"symbol": @"chart.bar.doc.horizontal",
      @"hue": @3,
      @"rows": @[@[@"dashboard", @"Dashboard", @"Write one page of what was measured, and open it.", @"", @"Open"]]},
    // the one section whose rows differ from the app or not
    @{@"title": @"This Mac",
      @"symbol": @"desktopcomputer",
      @"hue": @4,
      @"mac": @YES,
      @"rows": mac},
  ];
}

@interface MVToolsPane () <NSTextFieldDelegate>
@end

@implementation MVToolsPane {
  NSMutableDictionary<NSString *, MVToolRow *> *_rows;
  /// Each section by its place in the index, null until it is made.
  NSMutableArray *_sectionViews;
  NSTextField *_app, *_folder, *_target;
  NSPopUpButton *_device;
  NSArray<NSString *> *_apps;
  NSStackView *_column, *_index;
  NSScrollView *_page;
  NSDictionary *_shownDevice;
  BOOL _fromApp;
  MVPoolPane *_pool;
  MVRunSheet *_sheet;
  /// What the run in lanes last asked, for Run Anyway.
  NSDictionary *_lanesAsked;
  /// The sections it adds once in a window, a pass at a time; This Mac's rows.
  NSArray<dispatch_block_t> *_later;
  NSStackView *_macRows;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _column = MVPlaceColumn(@[], 18);
    _index = [NSStackView stackViewWithViews:@[]];
    _index.spacing = 12;
    _index.edgeInsets = NSEdgeInsetsMake(0, 14, 0, 14);
    _page = MVPlacePage(_column);
    _page.automaticallyAdjustsContentInsets = NO;
    NSView *bar = MVGlass(_index, kIndexHigh / 2, YES);
    for (NSView *part in @[_page, bar]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:part];
    }
    [NSLayoutConstraint activateConstraints:@[
      [bar.topAnchor constraintEqualToAnchor:self.safeAreaLayoutGuide.topAnchor
                                    constant:kIndexGap],
      [bar.centerXAnchor constraintEqualToAnchor:self.centerXAnchor],
      [bar.heightAnchor constraintEqualToConstant:kIndexHigh],
      [_page.topAnchor constraintEqualToAnchor:self.topAnchor],
      [_page.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [_page.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
      [_page.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
    ]];
    _pool = [MVPoolPane new];
    __weak MVToolsPane *weak = self;
    _pool.onCount = ^{
      [weak refreshRows];
    };
    [self build];
  }
  return self;
}

/// The page runs on under the index, and starts below it.
- (void)layout {
  [super layout];
  _page.contentInsets = NSEdgeInsetsMake(self.safeAreaInsets.top + kIndexHigh + kIndexGap, 0, 0, 0);
}

- (void)build {
  _rows = [NSMutableDictionary dictionary];
  _sectionViews = [NSMutableArray array];
  [_column addArrangedSubview:MVPlaceHead(@"wrench.and.screwdriver", MVHueTile(3), @"Tools", @"What a terminal would do, from here: measure, compare, record and report.")];
  [_column addArrangedSubview:[self subjectCard]];
  // the index and each section come a pass each once the page is first in a window, as it fades in, a section made as it
  // comes: all made at once, and the first shown with the page, held its first pass past 50 ms
  NSMutableArray<NSView *> *chips = [NSMutableArray array];
  NSStackView *column = _column, *index = _index;
  NSMutableArray<dispatch_block_t> *later = [NSMutableArray arrayWithObject:^{
    for (NSView *chip in chips) [index addArrangedSubview:chip];
  }];
  __weak MVToolsPane *weak = self;
  [sections(_fromApp) enumerateObjectsUsingBlock:^(NSDictionary *section, NSUInteger at, __unused BOOL *stop) {
    [self->_sectionViews addObject:NSNull.null];
    [later addObject:^{
      [weak addSection:at to:column];
    }];
    [chips addObject:[self indexButton:section at:at]];
  }];
  _later = later;
  [self refreshRows];
}

/// The section at `at` as the page lists them now, with its rows as they stand.
- (void)addSection:(NSUInteger)at to:(NSStackView *)column {
  NSDictionary *section = sections(_fromApp)[at];
  NSStackView *rows = MVPlaceColumn(section[@"pool"] ? @[_pool.view] : @[], 0);
  [self fill:rows with:section];
  if (section[@"mac"]) _macRows = rows;
  NSView *whole = MVPlaceColumn(@[MVText(section[@"title"], MVStyleStrong), MVCard(rows, 2)], 6);
  _sectionViews[at] = whole;
  [column addArrangedSubview:whole];
  [self refreshRows];
}

- (void)fill:(NSStackView *)rows with:(NSDictionary *)section {
  for (NSArray<NSString *> *row in section[@"rows"]) {
    if (rows.arrangedSubviews.count) [rows addArrangedSubview:MVSeparator()];
    [rows addArrangedSubview:[self rowFor:row hue:[section[@"hue"] integerValue]]];
  }
}

- (NSView *)indexButton:(NSDictionary *)section at:(NSUInteger)at {
  NSButton *button = [MVBarButton buttonWithTitle:MVWord(section[@"title"]) target:self action:@selector(indexClicked:)];
  button.identifier = [NSString stringWithFormat:@"index:%lu", (unsigned long)at];
  button.bordered = NO;
  button.font = [NSFont systemFontOfSize:12 weight:NSFontWeightMedium];
  button.contentTintColor = MVInkColor();
  NSStackView *chip = [NSStackView stackViewWithViews:@[MVTile(section[@"symbol"], MVHueTile([section[@"hue"] integerValue]), kIndexTile), button]];
  chip.spacing = 4;
  return chip;
}

- (void)indexClicked:(NSButton *)sender {
  NSView *section = _sectionViews[[sender.identifier substringFromIndex:@"index:".length].integerValue];
  if ([section isKindOfClass:NSView.class]) [section scrollRectToVisible:section.bounds];
}

/// What the rows run on: one app, one device and one folder, chosen once for all of them.
- (NSView *)subjectCard {
  NSString *kept = _app.stringValue;
  _app = [NSTextField textFieldWithString:kept ?: MVFrontAppId() ?
                                                                 : @""];
  _app.identifier = @"app";
  _app.placeholderString = MVWord(@"Choose an app, or type its id");
  // heard by the name beside it, as the placeholder is gone once an app is in it
  _app.accessibilityLabel = MVWord(@"App");
  _app.delegate = self;
  NSButton *list = [MVBarButton buttonWithImage:MVSymbol(@"chevron.down", MVQuietColor(), 11, NSFontWeightSemibold) target:self action:@selector(listApps:)];
  list.bordered = NO;
  list.identifier = @"appList";
  list.accessibilityLabel = MVWord(@"Choose an app, or type its id");
  NSView *appPlate = MVFieldPlate(_app, list);
  [appPlate.widthAnchor constraintEqualToConstant:kFieldWide].active = YES;
  NSString *where = _folder.stringValue;
  _folder = [NSTextField textFieldWithString:where ?: @""];
  _folder.identifier = @"folder";
  _folder.placeholderString = MVWord(@"A folder of .flow files");
  _folder.accessibilityLabel = MVWord(@"Folder");
  _folder.delegate = self;
  NSView *folderPlate = MVFieldPlate(_folder, nil);
  [folderPlate.widthAnchor constraintEqualToConstant:kFieldWide - 86].active = YES;
  _device = MVDeviceChoice(self, @selector(deviceChosen:));
  NSStackView *folder = [NSStackView stackViewWithViews:@[folderPlate, MVPlaceButton(@"Choose…", @"chooseFolder", self, @selector(chooseFolder:))]];
  NSGridView *grid = [NSGridView gridViewWithViews:@[@[MVText(@"App", MVStyleStrong), appPlate], @[MVText(@"Device", MVStyleStrong), _device], @[MVText(@"Folder", MVStyleStrong), folder]]];
  grid.rowSpacing = 8;
  grid.columnSpacing = 12;
  [grid columnAtIndex:0].xPlacement = NSGridCellPlacementTrailing;
  // a name on the line of its field's words, where the top would stand it above them
  grid.yPlacement = NSGridCellPlacementCenter;
  [self fillDevice:_shownDevice];
  // its own width: stretched to a column, what it does with the rest differs from one launch to the next
  NSView *held = [NSView new];
  grid.translatesAutoresizingMaskIntoConstraints = NO;
  [held addSubview:grid];
  [NSLayoutConstraint activateConstraints:@[
    [grid.topAnchor constraintEqualToAnchor:held.topAnchor],
    [grid.bottomAnchor constraintEqualToAnchor:held.bottomAnchor],
    [grid.leadingAnchor constraintEqualToAnchor:held.leadingAnchor],
    [grid.trailingAnchor constraintLessThanOrEqualToAnchor:held.trailingAnchor],
  ]];
  _target = MVParagraph(@"", MVStyleSub);
  // an app's id and a device's name are their own
  MVHoldContent(_target);
  return MVCard(MVPlaceColumn(@[held, _target], 8), 12);
}

- (NSView *)rowFor:(NSArray<NSString *> *)about hue:(NSInteger)hue {
  MVToolRow *row = [[MVToolRow alloc] initWithAbout:about hue:hue owner:self run:@selector(rowClicked:) open:@selector(openClicked:)];
  _rows[about[0]] = row;
  if ([about[0] isEqual:@"clients-preview"]) _rows[@"clients"] = row;
  return row.view;
}

- (void)viewDidMoveToWindow {
  if (!self.window || self.hidden) return;
  MVInPasses(_later);
  _later = nil;
  MVAskClients(@"apps", @{});
  // the pool is told while Tools shows, as other processes boot and hold its devices
  MVAskClients(@"pool", @{@"watch": @YES});
}

/// Chosen again while it still stands in the window, hidden, as a page left a moment ago does (`MVRoomView.gone`).
- (void)viewDidUnhide {
  [self viewDidMoveToWindow];
}

/// And not once it has left for another place, which hides it at once and takes it out a pass or two later: a window
/// that closes ends the hub, and what it asked with it.
- (void)viewDidHide {
  if (self.window.visible) MVAskClients(@"pool", @{@"watch": @NO});
}

- (void)viewWillMoveToWindow:(nullable NSWindow *)window {
  if (!window && self.window.visible && !self.hidden) MVAskClients(@"pool", @{@"watch": @NO});
}

- (MVPoolPane *)poolPane {
  return _pool;
}

- (void)showPool:(NSDictionary *)pool {
  [_pool show:pool];
  [self refreshRows];
}

- (void)fillDevice:(nullable NSDictionary *)device {
  _shownDevice = device;
  _pool.chosen = device[@"id"];
  MVFillDeviceChoice(_device, _devices ?: @[], device, nil);
  [self refreshRows];
}

- (void)setDevices:(NSArray<NSDictionary *> *)devices {
  _devices = [devices copy];
  MVFillDeviceChoice(_device, _devices, _shownDevice, nil);
}

/// The device the tools act on, without its picture: Tools leaves the device free for another tool's test.
- (void)deviceChosen:(NSPopUpButton *)sender {
  NSDictionary *device = sender.selectedItem.representedObject;
  if (device && self.onDevice) self.onDevice(device);
}

- (void)showApps:(NSDictionary *)message {
  _apps = message[@"apps"];
  if (!_app.stringValue.length && _apps.count) _app.stringValue = _apps.firstObject;
  [self refreshRows];
  if ([message[@"fromApp"] boolValue] == _fromApp) return;
  _fromApp = !_fromApp;
  // This Mac's rows alone, made again: the whole page again held the window as long as its first show
  // a section not made yet is made as the page lists it then
  if (!_macRows) return;
  for (NSArray<NSString *> *row in [sections(!_fromApp).lastObject[@"rows"] arrayByAddingObject:@[@"clients"]]) [_rows removeObjectForKey:row[0]];
  for (NSView *view in _macRows.arrangedSubviews.copy) [view removeFromSuperview];
  [self fill:_macRows with:sections(_fromApp).lastObject];
  [self refreshRows];
}

/// What a row lacks first, in a word.
- (nullable NSString *)lackOf:(MVToolRow *)row {
  if ([row.needs containsString:@"a"] && !_app.stringValue.length) return @"Needs an app";
  if ([row.needs containsString:@"d"] && !_shownDevice) return @"Needs a device";
  if ([row.needs containsString:@"f"] && !_folder.stringValue.length) return @"Needs a folder";
  if ([row.needs containsString:@"p"] && !_pool.size) return @"Needs a pool";
  return [row.needs containsString:@"t"] ? _pool.lacks : nil;
}

/// A row says for itself what it lacks.
- (void)refreshRows {
  for (MVToolRow *row in _rows.allValues) [row needs:row.running ? nil : [self lackOf:row]];
  _target.stringValue = MVToolTarget(_app.stringValue, _shownDevice ? MVDeviceRow(_shownDevice).title : nil, MVFrontAppId());
}

- (void)controlTextDidChange:(NSNotification *)notification {
  [self refreshRows];
}

/// The apps the device has, for a click: a menu takes the screen, which a window kept behind never does.
- (void)listApps:(NSButton *)sender {
  if (MVPlaceIsBehind() || !_apps.count) return;
  NSMenu *menu = [[NSMenu alloc] initWithTitle:@""];
  for (NSString *app in _apps) [menu addItemWithTitle:app action:@selector(appPicked:) keyEquivalent:@""].target = self;
  [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, NSHeight(sender.bounds) + 6) inView:sender];
}

- (void)appPicked:(NSMenuItem *)item {
  _app.stringValue = item.title;
  [self refreshRows];
}

- (void)rowClicked:(NSButton *)sender {
  NSString *name = [sender.identifier substringFromIndex:@"run:".length];
  MVToolRow *row = _rows[name];
  if (row.running) return MVAskClients(@"run", @{@"name": row.running, @"stop": @YES});
  if ([self lackOf:row]) return;
  if ([name isEqual:@"pool-remove"]) return [self askRemove];
  // a run in lanes is asked in its sheet; past this Mac's room, the same again goes past it
  if ([name isEqual:@"lanes"]) return row.armed ? [self runLanes:_lanesAsked forced:YES] : [self askLanes];
  NSMutableDictionary *asked = [@{@"name": row.armed && [name isEqual:@"clients-preview"] ? @"clients" : name} mutableCopy];
  if (_app.stringValue.length) asked[@"app"] = _app.stringValue;
  if (_shownDevice) asked[@"device"] = _shownDevice[@"serial"] ?: _shownDevice[@"id"];
  if (_folder.stringValue.length) asked[@"folder"] = _folder.stringValue;
  if ([name isEqual:@"timeline"]) asked[@"seconds"] = @"30";
  if ([name isEqual:@"pool-up"]) [asked addEntriesFromDictionary:_pool.asked];
  if ([name isEqual:@"pool-up"] && row.armed) asked[@"force"] = @YES;
  MVAskClients(@"run", asked);
}

/// The pool's devices go only on the person's yes, in a sheet that says how many and what goes with them.
- (void)askRemove {
  NSAlert *alert = [NSAlert new];
  alert.messageText = MVWord(@"Remove the Pool?");
  alert.informativeText = _pool.size == 1 ? MVWord(@"Its one device is shut down and deleted, with what its apps hold. Nothing else is touched.") : MVFormat(@"Its %@ devices are shut down and deleted, with what their apps hold. Nothing else is touched.", @[@(_pool.size).stringValue]);
  NSButton *remove = [alert addButtonWithTitle:MVWord(@"Remove")];
  remove.identifier = @"poolRemoveGo";
  // Return deletes nothing: only a click on Remove does
  remove.keyEquivalent = @"";
  NSButton *cancel = [alert addButtonWithTitle:MVWord(@"Cancel")];
  cancel.identifier = @"poolRemoveCancel";
  cancel.keyEquivalent = @"\e";
  [alert beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSAlertFirstButtonReturn) MVAskClients(@"run", @{@"name": @"pool-remove",
                                                                                 @"yes": @YES});
                }];
}

- (void)askLanes {
  _sheet = [MVRunSheet new];
  __weak MVToolsPane *weak = self;
  [_sheet askIn:self.window
         folder:_folder.stringValue
           pool:_pool.pool
           done:^(NSDictionary *asked) {
             [weak runLanes:asked forced:NO];
           }];
}

- (void)runLanes:(NSDictionary *)asked forced:(BOOL)forced {
  _lanesAsked = asked;
  NSMutableDictionary *run = [asked mutableCopy];
  if (forced) run[@"force"] = @YES;
  MVAskClients(@"run", run);
}

- (void)openClicked:(NSButton *)sender {
  NSString *file = _rows[[sender.identifier substringFromIndex:@"open:".length]].file;
  if (file) MVOpenPage(file);
}

- (void)chooseFolder:(id)sender {
  // a panel takes the keyboard, which a window kept behind never does
  if (MVPlaceIsBehind()) return MVOpenOutside(@"folder panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.canChooseDirectories = YES;
  panel.canChooseFiles = NO;
  [panel beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer != NSModalResponseOK) return;
                  self->_folder.stringValue = panel.URL.path;
                  [self refreshRows];
                }];
}

- (void)heard:(NSDictionary *)run {
  NSString *name = run[@"name"];
  MVToolRow *row = _rows[name];
  if (!row) return;
  // the pool's rows run on devices of their own, not on the one chosen
  BOOL pooled = [name hasPrefix:@"pool-"] || [name isEqual:@"lanes"];
  if ([name isEqual:@"lanes"]) [_pool heard:run];
  if (run[@"started"]) [row began:run device:_shownDevice && !pooled ? MVDeviceRow(_shownDevice).title : nil];
  if (run[@"text"]) [row heardText:run[@"text"]];
  if (run[@"line"]) [row heardText:[run[@"line"] stringByAppendingString:@"\n"]];
  if (!run[@"code"]) return;
  [row ended:run];
  [self refreshRows];
  BOOL good = [run[@"code"] intValue] == 0, stopped = [run[@"stopped"] boolValue];
  if (good && !stopped && [name isEqual:@"clients-preview"]) [row armAs:@"Add to All"];
  // past this Mac's room the command said its numbers, which Show Details shows, and the same button goes past it
  if (!good && pooled && [row.said containsString:@"--force goes past it"]) [row armAs:[name isEqual:@"lanes"] ? @"Run Anyway" : @"Boot Anyway"];
  // the pool as a command left it, at once
  if (pooled && self.window) MVAskClients(@"pool", @{@"watch": @YES});
  // a page asked for by name opens as it is done, and a run's in lanes as it ends, failed or not; any other waits for a click
  if (good && row.file && [name isEqual:@"dashboard"]) MVOpenOutside(row.file);
  if (row.file && [name isEqual:@"lanes"]) MVOpenPage(row.file);
}

- (void)chooseApp:(NSString *)app folder:(NSString *)folder {
  _app.stringValue = app;
  _folder.stringValue = folder;
  [self refreshRows];
}

@end
