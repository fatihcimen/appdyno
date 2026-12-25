// Goals: what a person follows from start to end on a device. A row opens one on the device chosen last; its steps then
// stand beside that device, each ticked by what the parent reads there, and the device is never left for a place by it.
#import "HubPage.h"
#import "HubParts.h"
#import "Inspector.h"
#import "Paths.h"
#import "Viewer.h"
#import "Words.h"

static const double kChoiceWide = 360;
static NSString *const kSlowdown = @"check_slowdown", *const kTest = @"make_regression_test";

/// The goals, in the parent's order, by the names it knows them by.
static NSArray<NSDictionary *> *goals(void) {
  return @[
    @{@"path": @"reproduce_bug",
      @"title": @"Reproduce a bug",
      @"symbol": @"ladybug",
      @"open": @"Reproduce the Bug",
      @"about": @"Make the bug happen in the live window. The steps, the seconds before it, the log and any crash are saved in one folder, the steps as a flow you can replay."},
    @{@"path": kSlowdown,
      @"title": @"Did this change slow it down?",
      @"symbol": @"gauge.with.dots.needle.33percent",
      @"about": @"Measure the old build, install the new one and measure it the same way. The result says whether the app got slower, or why that cannot be decided."},
    @{@"path": kTest,
      @"title": @"Turn this flow into a regression test",
      @"symbol": @"checkmark.seal",
      @"open": @"Make the Test",
      @"about": @"Add the flow to your project, remove sensitive values, fix unreliable steps and end with a check. Then confirm that the test passes twice in a row, and copy its command for CI."},
  ];
}

/// Buttons side by side from the leading edge, each its own width in a column that stretches what it holds.
static NSStackView *buttons(NSArray<NSView *> *views) {
  NSStackView *row = [NSStackView stackViewWithViews:views];
  row.spacing = 6;
  return row;
}

/// What a slowdown's button says: what is measured by the choice made.
static NSString *measuresBy(NSString *measure) {
  if ([measure hasSuffix:@".flow"]) return @"Measure the Flow";
  return [measure isEqual:@"scroll"] ? @"Measure Scrolling" : @"Measure Launch Time";
}

static NSString *titleOf(NSString *path) {
  for (NSDictionary *goal in goals())
    if ([goal[@"path"] isEqual:path]) return goal[@"title"];
  return path;
}

@implementation MVGoalsPane {
  NSDictionary *_device, *_named;
  NSTextField *_on;
  NSPopUpButton *_choice;
  NSMutableDictionary<NSString *, NSButton *> *_opens;
  NSMutableDictionary<NSString *, NSTextField *> *_files, *_others;
  NSMutableDictionary<NSString *, NSView *> *_notes;
  /// The flow each goal that takes one was given, and what a slowdown is measured by.
  NSMutableDictionary<NSString *, NSString *> *_flows;
  NSString *_measure, *_asked;
  MVSegments *_measures;
  NSMutableDictionary<NSString *, NSButton *> *_chooses;
  NSMutableDictionary<NSString *, NSView *> *_rows;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _opens = [NSMutableDictionary dictionary];
    _files = [NSMutableDictionary dictionary];
    _others = [NSMutableDictionary dictionary];
    _notes = [NSMutableDictionary dictionary];
    _chooses = [NSMutableDictionary dictionary];
    _rows = [NSMutableDictionary dictionary];
    _flows = [NSMutableDictionary dictionary];
    _measure = @"launch";
    _on = MVParagraph(@"Choose a running device to start a goal.", MVStyleCallout);
    _choice = MVDeviceChoice(self, @selector(deviceChosen:));
    NSStackView *device = [NSStackView stackViewWithViews:@[MVText(@"Device", MVStyleStrong), _choice]];
    device.spacing = 8;
    NSView *head = MVPageHead(@"Goals", @"Work through a goal on a device, one step at a time. appdyno checks each step and ticks it once it is done.");
    NSMutableArray<NSView *> *views = [NSMutableArray array];
    for (NSDictionary *goal in goals()) {
      if (views.count) [views addObject:MVSeparator()];
      [views addObject:[self rowFor:goal]];
    }
    NSStackView *column = MVPlaceColumn([@[head, device, _on] arrayByAddingObjectsFromArray:views], 8);
    [column setCustomSpacing:16 afterView:head];
    // its head and the first goal stand in the pass that shows it, and the rest a goal a pass after
    MVPlaceLater(column, 4);
    NSScrollView *page = MVPlacePage(column);
    page.frame = self.bounds;
    page.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self addSubview:page];
    [self fillDevice:nil];
  }
  return self;
}

/// A goal on the page's own ground: its title, what it does, what it is told first, and what opens it.
- (NSView *)rowFor:(NSDictionary *)goal {
  NSString *path = goal[@"path"];
  // a page of equal choices has no main act: three filled buttons said that each was
  NSButton *open = MVPlaceButton(goal[@"open"] ?: measuresBy(_measure), [@"goal:" stringByAppendingString:path], self, @selector(openClicked:));
  _opens[path] = open;
  NSTextField *title = MVParagraph(goal[@"title"], MVStyleTitle);
  NSMutableArray<NSView *> *parts = [NSMutableArray arrayWithObjects:title, MVParagraph(goal[@"about"], MVStyleBody), nil];
  if ([path isEqual:kSlowdown]) [parts addObject:buttons(@[[self measureChoice]])];
  NSButton *choose = nil;
  if ([path isEqual:kSlowdown] || [path isEqual:kTest]) {
    choose = MVPlaceButton(@"Choose Flow…", [@"flow:" stringByAppendingString:path], self, @selector(flowClicked:));
    _chooses[path] = choose;
    NSTextField *file = MVParagraph(@"", MVStyleSub);
    // a file's path is a person's own
    MVHoldContent(file);
    _files[path] = file;
    [parts addObject:file];
  }
  [parts addObject:[self noteFor:path]];
  [parts addObject:buttons(choose ? @[choose, open] : @[open])];
  NSStackView *words = MVPlaceColumn(parts, 8);
  [words setCustomSpacing:4 afterView:title];
  _rows[path] = MVMarkedRow(MVPageMark(goal[@"symbol"]), title, words);
  return _rows[path];
}

/// What a slowdown is measured by: a launch, a list scrolled on the screen it is on, or a flow.
- (NSView *)measureChoice {
  _measures = [[MVSegments alloc] initWithNames:@[@"measure:launch", @"measure:scroll", @"measure:flow"] titles:@[@"Launch Time", @"Scrolling", @"A Flow…"]];
  _measures.accessibilityLabel = MVWord(@"What to measure");
  [_measures.widthAnchor constraintEqualToConstant:kChoiceWide].active = YES;
  __weak MVGoalsPane *weak = self;
  _measures.onChoose = ^(NSInteger at) {
    [weak measure:at];
  };
  return _measures;
}

/// Another goal is open on the device: said on the card asked for, with the way to close that one and open this.
- (NSView *)noteFor:(NSString *)path {
  NSTextField *said = MVParagraph(@"", MVStyleSub);
  MVHoldContent(said);
  _others[path] = said;
  NSView *note = MVPlaceColumn(@[said, buttons(@[MVPlaceButton(@"Close It and Open This One", [@"reopen:" stringByAppendingString:path], self, @selector(reopenClicked:))])], 6);
  note.hidden = YES;
  _notes[path] = note;
  return note;
}

/// One that runs here, in no window of its own: a goal is followed where the hub shows it.
static BOOL followable(NSDictionary *device) {
  return [device[@"state"] isEqual:@"running"] && ![device[@"mirrored"] boolValue];
}

- (void)fillDevice:(nullable NSDictionary *)device {
  _named = device;
  _device = followable(device) ? device : nil;
  MVFillDeviceChoice(_choice, _devices ?: @[], _device, ^BOOL(NSDictionary *one) {
    return followable(one);
  });
  // what to do while none can be chosen; the pop-up says which it is on
  _on.hidden = _device != nil;
  [self refresh];
}

- (void)setDevices:(NSArray<NSDictionary *> *)devices {
  _devices = [devices copy];
  // the device named, as the list says it is now: one that stopped is followed no more
  NSDictionary *now = nil;
  for (NSDictionary *device in _devices)
    if ([device[@"id"] isEqual:_named[@"id"]]) now = device;
  [self fillDevice:now];
}

- (void)deviceChosen:(NSPopUpButton *)sender {
  NSDictionary *device = sender.selectedItem.representedObject;
  if (device && self.onDevice) self.onDevice(device);
}

- (void)refresh {
  BOOL byFlow = [_measure hasSuffix:@".flow"];
  _measures.chosen = byFlow ? 2 : [_measure isEqual:@"scroll"];
  _opens[kSlowdown].title = MVWord(measuresBy(_measure));
  _files[kSlowdown].stringValue = byFlow ? _measure : @"";
  // a flow chosen is changed for another by a button of its own, as the choice above already stands on it
  _files[kSlowdown].hidden = _chooses[kSlowdown].hidden = !byFlow;
  _files[kTest].stringValue = _flows[kTest] ?: MVWord(@"No flow chosen");
  for (NSString *path in _opens) _opens[path].enabled = _device && (![path isEqual:kTest] || _flows[kTest]);
}

- (void)measure:(NSInteger)at {
  if (at < 2) _measure = at ? @"scroll" : @"launch";
  // the choice stands where it stood until a file is picked
  [self refresh];
  if (at == 2) [self pickFlowFor:kSlowdown];
}

/// A goal another page led to: in sight, on the accent a moment, and the keyboard's where it goes from control to control.
- (void)showGoal:(NSString *)path {
  NSView *row = _rows[path];
  if (!row || !self.window) return;
  __weak MVGoalsPane *weak = self;
  // the page's last goals come a pass each after its first
  if (!row.window) return MVInPasses(@[^{
    [weak showGoal:path];
  }]);
  [self layoutSubtreeIfNeeded];
  [row scrollRectToVisible:row.bounds];
  MVPointOut(row);
  if (_opens[path].canBecomeKeyView) [self.window makeFirstResponder:_opens[path]];
  MVAnnounce(titleOf(path));
}

- (void)flowClicked:(NSButton *)sender {
  [self pickFlowFor:[sender.identifier substringFromIndex:@"flow:".length]];
}

/// A panel takes the keyboard, which a window kept behind never does: a test gives the file as a person would pick it.
- (void)pickFlowFor:(NSString *)goal {
  if (MVPlaceIsBehind()) return MVOpenOutside(@"flow panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = @[@"flow"];
#pragma clang diagnostic pop
  [panel beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK) [self chooseFlow:panel.URL.path for:goal];
                }];
}

- (void)chooseFlow:(NSString *)file for:(NSString *)goal {
  if ([goal isEqual:kSlowdown]) _measure = file;
  else _flows[goal] = file;
  [self refresh];
}

- (void)openClicked:(NSButton *)sender {
  NSString *path = [sender.identifier substringFromIndex:@"goal:".length];
  if (!_device) return;
  NSMutableDictionary *ask = [@{@"op": @"hub", @"action": @"path", @"do": @"open", @"serial": _device[@"serial"] ?: _device[@"id"], @"path": path} mutableCopy];
  // the app in front is the parent's to read: what the window knows of it is its name, never its id
  if ([path isEqual:kSlowdown]) ask[@"measure"] = _measure;
  if (_flows[path]) ask[@"flow"] = _flows[path];
  _asked = path;
  for (NSView *note in _notes.allValues) note.hidden = YES;
  if (self.onOpen) self.onOpen(ask);
}

- (void)heardOther:(NSString *)path {
  if (!_asked) return;
  _others[_asked].stringValue = MVFormat(@"%@ is open on this device.", @[MVWord(titleOf(path))]);
  _notes[_asked].hidden = NO;
}

/// The goal open on the device is closed first: the parent takes the two in the order they are sent.
- (void)reopenClicked:(NSButton *)sender {
  if (!_device) return;
  MVEmit(@{@"op": @"hub", @"action": @"path", @"do": @"close", @"serial": _device[@"serial"] ?: _device[@"id"]});
  [self openClicked:_opens[[sender.identifier substringFromIndex:@"reopen:".length]]];
}

@end

@implementation MVHub (Goals)

/// Goals' page, and the steps of a goal that stand beside a device, made as either is first asked for.
- (MVGoalsPane *)goalsPane {
  if (_goals) return _goals;
  _goals = [MVGoalsPane new];
  _path = [MVPathPane new];
  __weak MVHub *weak = self;
  _goals.onOpen = ^(NSDictionary *ask) {
    [weak openGoal:ask];
  };
  _goals.onDevice = ^(NSDictionary *device) {
    [weak placeChose:device];
  };
  _path.onPane = ^(NSInteger pane) {
    [weak openPane:pane];
  };
  if (_devices) _goals.devices = _devices;
  return _goals;
}

- (void)openGoal:(NSDictionary *)ask {
  _pathOpening = ask[@"serial"];
  MVEmit(ask);
}

- (void)openPane:(NSInteger)pane {
  [(MVWindow *)((MVRoomView *)_room).holder showPane:pane];
}

/// The other of two took the bar: its goal's steps stand beside it, not the first one's.
- (void)askPathOf:(NSString *)serial {
  [self standPath:NO];
  MVEmit(@{@"op": @"hub", @"action": @"path", @"do": @"state", @"serial": serial});
}

- (void)standPath:(BOOL)on {
  MVRoomView *room = (MVRoomView *)_room;
  if (on && !_path.superview) [room addSubview:_path];
  if (!on) [_path removeFromSuperview];
  room.path = on ? _path : nil;
  room.needsLayout = YES;
}

- (void)showPath:(NSDictionary *)message {
  NSString *serial = message[@"serial"];
  BOOL asked = [serial isEqual:_pathOpening];
  if (asked) _pathOpening = nil;
  if ([message[@"other"] isKindOfClass:NSString.class]) {
    if (asked) [self.goalsPane heardOther:message[@"other"]];
    return;
  }
  NSDictionary *view = [message[@"view"] isKindOfClass:NSDictionary.class] ? message[@"view"] : nil;
  // only the answer to an open just asked for stands the device up: a goal told of otherwise takes no one from a place
  for (NSDictionary *device in _devices)
    if (asked && view && [(device[@"serial"] ?: device[@"id"]) isEqual:serial]) [self showDevice:device];
  if (![serial isEqual:_chosen]) return;
  [self goalsPane];
  [_path show:view serial:serial];
  [self standPath:view != nil];
}

@end
