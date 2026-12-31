// Tools: what appdyno does at a terminal, from the window. Each row is a command of the parent's own table, run by the parent
// as a person would run it. What they work on is chosen once over them, where what is still to choose is said too.
#import "HubPage.h"
#import "HubParts.h"
#import "Inspector.h"
#import "RunPage.h"
#import "ToolRows.h"
#import "Updates.h"
#import "Window.h"
#import "Words.h"

/// Every control of the form is as wide, so that all three begin at one line; the folder's field, with Choose… beside it.
static const double kFieldWide = 300;

/// A row: the command's name, its title, what it does, what it cannot run without, and the word on its button.
static NSArray<NSDictionary *> *sections(void) {
  return @[
    @{@"title": @"Performance Gate",
      @"rows": @[
        @[@"baseline", @"Save as Baseline", @"Keep the newest runs as what later ones are compared with.", @"a", @"Save"],
        @[@"compare", @"Compare with Baseline", @"Say whether the newest runs got worse.", @"a", @"Compare"],
        @[@"why", @"Find Out Why", @"Find a regression's cause on the device.", @"a", @"Find Out"],
        @[@"survey", @"Measure Everything", @"Run each performance measure on the device in turn, then gather the results in one report page. The app restarts.", @"ad", @"Start"],
      ]},
    @{@"title": @"Flows",
      @"rows": @[@[@"flows", @"Run Flows", @"Replay every flow in the folder on the device.", @"df", @"Run"]]},
    // appdyno's own simulators and emulators for lanes, with what `pool status` says of them above its rows
    @{@"title": @"Pool",
      @"pool": @YES,
      @"rows": @[
        @[@"pool-up", @"Boot the Pool", @"Bring each kind up to its target: the pool's own devices first, then new copies.", @"t", @"Boot"],
        @[@"pool-down", @"Shut Down the Pool", @"Shut down what the pool booted, and keep its copies to boot again.", @"p", @"Shut Down"],
        @[@"pool-remove", @"Remove the Pool", @"Delete the pool's devices and what their apps hold, after you say yes.", @"p", @"Remove…"],
        @[@"lanes", @"Run Flows in Lanes", @"Share a folder's flows among devices, a lane each, and open one page at the end.", @"", @"Run…"],
      ]},
    @{@"title": @"Record",
      @"rows": @[
        @[@"timeline", @"Timeline", @"Keep video, touches, frames and requests on one clock for 30 s.", @"ad", @"Record"],
        @[@"flight", @"Flight Recorder", @"Keep the last seconds of the app, saved on a crash or a stall, until you stop it.", @"ad", @"Start"],
        @[@"measure", @"Measure While I Test", @"Watch the app while you run your own tests elsewhere, until you stop it.", @"ad", @"Start"],
      ]},
    @{@"title": @"Reports",
      @"rows": @[@[@"dashboard", @"Dashboard", @"Write one page of what was measured, and open it.", @"", @"Create"]]},
  ];
}

@interface MVToolsPane () <NSTextFieldDelegate>
@end

@implementation MVToolsPane {
  MVToolRows *_rows;
  NSTextField *_app, *_folder, *_target;
  NSPopUpButton *_device;
  NSArray<NSString *> *_apps;
  NSStackView *_column;
  NSDictionary *_shownDevice;
  MVPoolPane *_pool;
  MVRunSheet *_sheet;
  /// What the run in lanes last asked, for Run Anyway.
  NSDictionary *_lanesAsked;
  /// The sections it adds once in a window, a pass at a time.
  NSArray<dispatch_block_t> *_later;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _column = MVPlaceColumn(@[], MVPageApart);
    NSScrollView *page = MVPlacePage(_column);
    page.frame = self.bounds;
    page.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self addSubview:page];
    _pool = [MVPoolPane new];
    __weak MVToolsPane *weak = self;
    _pool.onCount = ^{
      [weak refreshRows];
    };
    [self build];
  }
  return self;
}

- (void)build {
  _rows = [MVToolRows new];
  __weak MVToolsPane *weak = self;
  _rows.onRun = ^NSDictionary *(MVToolRow *row) {
    return [weak askOf:row];
  };
  NSView *head = MVPageHead(@"Tools", @"What a terminal would do, from here: measure, compare, record and report.");
  [_column addArrangedSubview:head];
  [_column addArrangedSubview:[self subject]];
  [_column setCustomSpacing:16 afterView:head];
  // each section comes in a pass of its own once the page is first in a window, as it fades in, made as it comes: all
  // made at once, and the first shown with the page, held its first pass past 50 ms
  NSMutableArray<dispatch_block_t> *later = [NSMutableArray array];
  for (NSUInteger at = 0; at < sections().count; at++) [later addObject:^{
    [weak addSection:at];
  }];
  _later = later;
  [self refreshRows];
}

/// The section at `at` as the page lists them now, with its rows as they stand.
- (void)addSection:(NSUInteger)at {
  NSDictionary *section = sections()[at];
  NSStackView *rows = MVPageRows([self rowsOf:section], MVPageWords);
  NSStackView *whole = MVPageSection(section[@"title"], section[@"pool"] ? @[_pool.view, rows] : @[rows]);
  if (section[@"pool"]) [whole setCustomSpacing:16 afterView:_pool.view];
  [_column addArrangedSubview:whole];
  [self refreshRows];
}

- (NSArray<NSView *> *)rowsOf:(NSDictionary *)section {
  NSMutableArray<NSView *> *rows = [NSMutableArray array];
  for (NSArray<NSString *> *about in section[@"rows"]) [rows addObject:[_rows add:about].view];
  return rows;
}

/// What the rows run on: one app, one device and one folder, chosen once for all of them.
- (NSView *)subject {
  NSString *kept = _app.stringValue;
  _app = [NSTextField textFieldWithString:kept ?: MVFrontAppId() ?
                                                                 : @""];
  _app.identifier = @"app";
  _app.placeholderString = MVWord(@"Choose an app, or type its id");
  // heard by the name beside it, as the placeholder is gone once an app is in it
  _app.accessibilityLabel = MVWord(@"App");
  _app.delegate = self;
  NSView *appPlate = MVAppPlate(_app, @"appList", self, @selector(listApps:));
  [appPlate.widthAnchor constraintEqualToConstant:kFieldWide].active = YES;
  NSString *where = _folder.stringValue;
  _folder = [NSTextField textFieldWithString:where ?: @""];
  _folder.identifier = @"folder";
  _folder.placeholderString = MVWord(@"A folder of .flow files");
  _folder.accessibilityLabel = MVWord(@"Folder");
  _folder.delegate = self;
  NSView *folderPlate = MVFieldPlate(_folder, nil);
  [folderPlate setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  _device = MVDeviceChoice(self, @selector(deviceChosen:));
  [_device.widthAnchor constraintEqualToConstant:kFieldWide].active = YES;
  NSStackView *folder = [NSStackView stackViewWithViews:@[folderPlate, MVPlaceButton(@"Choose…", @"chooseFolder", self, @selector(chooseFolder:))]];
  [folder.widthAnchor constraintEqualToConstant:kFieldWide].active = YES;
  [self fillDevice:_shownDevice];
  _target = MVParagraph(@"", MVStyleCallout);
  _target.textColor = MVQuietColor();
  // an app's id and a device's name are their own
  MVHoldContent(_target);
  return MVPlaceColumn(@[MVFormBox(@[MVFormRow(@"App", @[appPlate]), MVFormRow(@"Device", @[_device]), MVFormRow(@"Folder", @[folder])]), _target], 8);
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
}

/// What a row lacks first, in a word.
- (nullable NSString *)lackOf:(MVToolRow *)row {
  if ([row.needs containsString:@"a"] && !_app.stringValue.length) return @"Needs an app";
  if ([row.needs containsString:@"d"] && !_shownDevice) return @"Needs a device";
  if ([row.needs containsString:@"f"] && !_folder.stringValue.length) return @"Needs a folder";
  if ([row.needs containsString:@"p"] && !_pool.size) return @"Needs a pool";
  return [row.needs containsString:@"t"] ? _pool.lacks : nil;
}

/// What is still to choose is said once over the rows, and by each button that waits for it.
- (void)refreshRows {
  for (MVToolRow *row in _rows.all) [row needs:row.running ? nil : [self lackOf:row]];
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

/// What a row's run asks with; nil where it lacks something, or a sheet asks first.
- (nullable NSDictionary *)askOf:(MVToolRow *)row {
  NSString *name = row.name;
  if ([self lackOf:row]) return nil;
  if ([name isEqual:@"pool-remove"]) {
    [self askRemove];
    return nil;
  }
  if ([name isEqual:@"lanes"]) {
    // a run in lanes is asked in its sheet; past this Mac's room, the same again goes past it
    if (row.armed) [self runLanes:_lanesAsked forced:YES];
    else [self askLanes];
    return nil;
  }
  NSMutableDictionary *asked = [@{@"name": name} mutableCopy];
  if (_app.stringValue.length) asked[@"app"] = _app.stringValue;
  if (_shownDevice) asked[@"device"] = _shownDevice[@"serial"] ?: _shownDevice[@"id"];
  if (_folder.stringValue.length) asked[@"folder"] = _folder.stringValue;
  if ([name isEqual:@"timeline"]) asked[@"seconds"] = @"30";
  if ([name isEqual:@"pool-up"]) [asked addEntriesFromDictionary:_pool.asked];
  if ([name isEqual:@"pool-up"] && row.armed) asked[@"force"] = @YES;
  return asked;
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
  MVAlertCancel(alert, @"poolRemoveCancel");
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
  // the pool's rows run on devices of their own, not on the one chosen
  BOOL pooled = [name hasPrefix:@"pool-"] || [name isEqual:@"lanes"];
  if ([name isEqual:@"lanes"]) [_pool heard:run];
  MVToolRow *row = [_rows heard:run on:_shownDevice && !pooled ? MVDeviceRow(_shownDevice).title : nil];
  if (!row) return;
  [self refreshRows];
  BOOL good = [run[@"code"] intValue] == 0;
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
