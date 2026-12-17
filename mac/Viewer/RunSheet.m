// The sheet a run in lanes starts from: a folder of flows, and lanes on the pool's devices of a kind or on devices that
// run, with a shard of the files and the measured ones after. Start asks the hub for `test --parallel` with these; the
// sheet holds nothing a command would not.
#import "Place.h"
#import "Words.h"

static const double kFieldWide = 280;

@interface MVRunSheet () <NSTextFieldDelegate>
@end

@implementation MVRunSheet {
  NSPanel *_sheet;
  __weak NSWindow *_owner;
  NSTextField *_folder, *_count, *_shard;
  NSStepper *_stepper;
  NSPopUpButton *_on;
  NSStackView *_devices, *_lanes;
  NSGridRow *_devicesRow;
  NSButton *_each, *_measure, *_start;
  NSArray<NSDictionary *> *_running;
  void (^_done)(NSDictionary *asked);
}

static NSButton *tick(NSString *title, NSString *name) {
  NSButton *box = [MVBarButton checkboxWithTitle:MVWord(title) target:nil action:nil];
  box.identifier = name;
  return box;
}

- (void)askIn:(NSWindow *)window folder:(NSString *)folder pool:(NSDictionary *)pool done:(void (^)(NSDictionary *asked))done {
  _owner = window;
  _done = done;
  _running = [pool[@"running"] isKindOfClass:NSArray.class] ? pool[@"running"] : @[];
  _folder = [NSTextField textFieldWithString:folder];
  _folder.placeholderString = MVWord(@"A folder of .flow files");
  _folder.identifier = @"runSheetFolder";
  _folder.accessibilityLabel = MVWord(@"Folder");
  _folder.delegate = self;
  [_folder.widthAnchor constraintEqualToConstant:kFieldWide].active = YES;
  NSStackView *where = [NSStackView stackViewWithViews:@[_folder, [self button:@"Choose…" name:@"runSheetChoose" action:@selector(chooseFolder:)]]];
  _on = [NSPopUpButton new];
  _on.identifier = @"runSheetOn";
  _on.accessibilityLabel = MVWord(@"Lanes");
  _on.target = self;
  _on.action = @selector(onChanged:);
  // the pool's kinds it has, then the devices that run
  for (NSString *platform in @[@"ios", @"android"]) {
    NSUInteger n = 0;
    for (NSDictionary *d in pool[@"devices"]) n += [d[@"platform"] isEqual:platform];
    if (n) [_on.menu addItemWithTitle:MVWord([platform isEqual:@"ios"] ? @"The pool's simulators" : @"The pool's emulators") action:nil keyEquivalent:@""].representedObject = @[platform, @(n)];
  }
  [_on.menu addItemWithTitle:MVWord(@"Devices that run") action:nil keyEquivalent:@""];
  _stepper = [NSStepper new];
  _stepper.minValue = 1;
  _stepper.maxValue = 9;
  _stepper.target = self;
  _stepper.action = @selector(countChanged:);
  _stepper.identifier = @"runSheetCount";
  _count = MVText(@"", MVStyleBody);
  MVHoldContent(_count);
  _lanes = [NSStackView stackViewWithViews:@[_count, _stepper]];
  // a tick as wide as its words: a click past them is no click on it
  _devices = [NSStackView new];
  _devices.orientation = NSUserInterfaceLayoutOrientationVertical;
  _devices.alignment = NSLayoutAttributeLeading;
  _devices.spacing = 4;
  for (NSDictionary *d in _running) {
    NSButton *one = [MVBarButton checkboxWithTitle:d[@"name"] ?: d[@"serial"] target:self action:@selector(enable)];
    one.identifier = [@"runSheetDevice:" stringByAppendingString:d[@"serial"]];
    [_devices addArrangedSubview:one];
  }
  _each = tick(@"Every file on each device", @"runSheetEach");
  [_devices addArrangedSubview:_each];
  _shard = [NSTextField textFieldWithString:@""];
  _shard.placeholderString = MVWord(@"None, or i/n as 1/4");
  _shard.identifier = @"runSheetShard";
  _shard.accessibilityLabel = MVWord(@"Shard");
  _shard.delegate = self;
  _measure = tick(@"Measure the files tagged perf after the lanes", @"runSheetMeasure");
  NSGridView *grid = [NSGridView gridViewWithViews:@[@[MVText(@"Folder", MVStyleBody), where], @[MVText(@"Lanes", MVStyleBody), [NSStackView stackViewWithViews:@[_on, _lanes]]], @[NSGridCell.emptyContentView, _devices], @[MVText(@"Shard", MVStyleBody), _shard], @[NSGridCell.emptyContentView, _measure]]];
  grid.rowSpacing = 10;
  _devicesRow = [grid rowAtIndex:2];
  grid.columnSpacing = 8;
  grid.rowAlignment = NSGridRowAlignmentFirstBaseline;
  [grid columnAtIndex:0].xPlacement = NSGridCellPlacementTrailing;
  NSTextField *title = MVText(@"Run Flows in Lanes", MVStyleTitle);
  title.font = [NSFont systemFontOfSize:15 weight:NSFontWeightSemibold];
  NSButton *cancel = [self button:@"Cancel" name:@"runSheetCancel" action:@selector(cancel:)];
  cancel.keyEquivalent = @"\e";
  _start = [self button:@"Start" name:@"runSheetStart" action:@selector(start:)];
  _start.keyEquivalent = @"\r";
  NSStackView *buttons = [NSStackView new];
  [buttons setViews:@[cancel, _start] inGravity:NSStackViewGravityTrailing];
  NSStackView *stack = [NSStackView stackViewWithViews:@[title, grid, buttons]];
  stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  stack.alignment = NSLayoutAttributeLeading;
  stack.spacing = 16;
  stack.edgeInsets = NSEdgeInsetsMake(20, 20, 20, 20);
  [buttons.trailingAnchor constraintEqualToAnchor:grid.trailingAnchor].active = YES;
  _sheet = [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, 460, 300) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  _sheet.contentView = stack;
  _sheet.defaultButtonCell = _start.cell;
  [self onChanged:nil];
  [window beginSheet:_sheet completionHandler:nil];
}

- (NSButton *)button:(NSString *)title name:(NSString *)name action:(SEL)action {
  NSButton *button = [MVBarButton buttonWithTitle:MVWord(title) target:self action:action];
  button.identifier = name;
  return button;
}

/// The pool's kind lanes take a count, as many as it has; devices that run are ticked one by one.
- (void)onChanged:(id)sender {
  NSArray *pool = _on.selectedItem.representedObject;
  _lanes.hidden = !pool;
  // a row of the grid keeps its room while what it holds is hidden: the row itself goes
  _devicesRow.hidden = pool != nil;
  if (pool) {
    _stepper.maxValue = [pool[1] doubleValue];
    _stepper.integerValue = [pool[1] integerValue];
    [self countChanged:nil];
  }
  [self enable];
  // as tall as what shows: a line hidden leaves no room, and one shown has its own
  [_sheet.contentView layoutSubtreeIfNeeded];
  [_sheet setContentSize:_sheet.contentView.fittingSize];
}

- (void)countChanged:(id)sender {
  NSInteger n = _stepper.integerValue;
  _count.stringValue = n == 1 ? MVWord(@"1 lane") : MVFormat(@"%@ lanes", @[@(n).stringValue]);
}

- (NSArray<NSString *> *)devices {
  NSArray *pool = _on.selectedItem.representedObject;
  if (pool) return @[[NSString stringWithFormat:@"pool:%@:%ld", pool[0], (long)_stepper.integerValue]];
  NSMutableArray<NSString *> *ticked = [NSMutableArray array];
  for (NSButton *one in _devices.arrangedSubviews)
    if (one != _each && one.state == NSControlStateValueOn) [ticked addObject:[one.identifier substringFromIndex:@"runSheetDevice:".length]];
  return ticked;
}

/// Start once there is a folder and a lane, and a shard is none or one of `i/n`.
- (void)enable {
  NSString *shard = _shard.stringValue;
  BOOL shardOk = !shard.length || [shard rangeOfString:@"^[1-9][0-9]*/[1-9][0-9]*$" options:NSRegularExpressionSearch].location != NSNotFound;
  _start.enabled = _folder.stringValue.length && self.devices.count > 0 && shardOk;
}

- (void)controlTextDidChange:(NSNotification *)notification {
  [self enable];
}

- (void)chooseFolder:(id)sender {
  // a panel takes the keyboard, which a window kept behind never does
  if (MVPlaceIsBehind()) return MVOpenOutside(@"folder panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.canChooseDirectories = YES;
  panel.canChooseFiles = NO;
  [panel beginSheetModalForWindow:_sheet
                completionHandler:^(NSModalResponse answer) {
                  if (answer != NSModalResponseOK) return;
                  self->_folder.stringValue = panel.URL.path;
                  [self enable];
                }];
}

- (void)cancel:(id)sender {
  [_owner endSheet:_sheet];
}

/// Only what a command takes: a folder, lanes, and a shard and measuring where asked.
- (void)start:(id)sender {
  NSArray<NSString *> *devices = self.devices;
  if (!_start.enabled) return;
  NSMutableDictionary *asked = [@{@"name": @"lanes", @"folder": _folder.stringValue, @"devices": [devices componentsJoinedByString:@","]} mutableCopy];
  if (!_devicesRow.hidden && _each.state == NSControlStateValueOn) asked[@"each"] = @YES;
  if (_shard.stringValue.length) asked[@"shard"] = _shard.stringValue;
  if (_measure.state == NSControlStateValueOn) asked[@"measure"] = @YES;
  [_owner endSheet:_sheet];
  _done(asked);
}

@end
