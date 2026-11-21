// The sheet that makes a new simulator or emulator. It stands at once and asks the hub what can be made, so a tool that
// failed or was slow when the hub started answers now; what goes wrong is said in the sheet, which stays.
#import "Window.h"
#import "Words.h"

@implementation MVNewDevice {
  NSPanel *_sheet;
  NSStackView *_stack;
  NSTextField *_name, *_status, *_why, *_fetch, *_title, *_here;
  NSPopUpButton *_model, *_os;
  NSProgressIndicator *_spin, *_bar;
  NSButton *_create, *_again;
  NSArray<NSDictionary *> *_models, *_systems;
  NSString *_kind;
  BOOL _refused, _making;
  __weak NSWindow *_owner;
}

/// A row a menu item: by the menu, as the button's own add drops an item of the same title, and two runtimes may share
/// one (iOS 27.2 and the iOS 27.2 of a single model), which left an index past the items and Create doing nothing.
static void fill(NSPopUpButton *button, NSArray<NSDictionary *> *rows, NSString * (^title)(NSDictionary *)) {
  [button removeAllItems];
  for (NSDictionary *row in rows) [button.menu addItemWithTitle:title(row) action:nil keyEquivalent:@""];
}

static NSPopUpButton *popUp(NSString *name) {
  NSPopUpButton *button = [NSPopUpButton new];
  button.identifier = name;
  return button;
}

/// An Android system image as a person reads it: `system-images;android-36;google_apis_playstore;arm64-v8a` is Android 16
/// (API 36), Google Play. An iOS runtime's name is that already.
NSString *MVSystemName(NSDictionary *row) {
  NSArray<NSString *> *parts = [[row[@"id"] description] componentsSeparatedByString:@";"];
  if (parts.count < 3 || ![parts[1] hasPrefix:@"android-"]) return row[@"name"] ?: @"";
  NSInteger api = [parts[1] substringFromIndex:8].integerValue;
  NSDictionary<NSNumber *, NSString *> *versions = @{@26: @"8.0",
                                                     @27: @"8.1",
                                                     @28: @"9",
                                                     @29: @"10",
                                                     @30: @"11",
                                                     @31: @"12",
                                                     @32: @"12L",
                                                     @33: @"13",
                                                     @34: @"14",
                                                     @35: @"15",
                                                     @36: @"16",
                                                     @37: @"17"};
  NSDictionary<NSString *, NSString *> *tags = @{@"google_apis_playstore": @"Google Play", @"google_apis": @"Google APIs", @"default": @"AOSP", @"google_atd": @"Google ATD", @"aosp_atd": @"AOSP ATD"};
  NSString *tag = tags[parts[2]] ?: parts[2], *version = versions[@(api)];
  return version ? [NSString stringWithFormat:@"Android %@ (API %ld), %@", version, (long)api, tag] : [NSString stringWithFormat:@"API %ld, %@", (long)api, tag];
}

- (void)askIn:(NSWindow *)window kind:(NSString *)kind {
  _kind = kind;
  _owner = window;
  _name = [NSTextField textFieldWithString:@""];
  _name.placeholderString = [kind isEqual:@"simulator"] ? MVWord(@"The model's name") : @"appdyno_emulator";
  // heard by the name beside it, as a placeholder is gone once a name is typed
  _name.accessibilityLabel = MVWord(@"Name");
  _model = popUp(@"model");
  _os = popUp(@"system");
  _os.target = self;
  _os.action = @selector(systemChosen:);
  NSTextField * (^caption)(NSString *) = ^(NSString *text) {
    return [NSTextField labelWithString:text];
  };
  NSGridView *grid = [NSGridView gridViewWithViews:@[@[caption(MVWord(@"Name")), _name], @[caption(MVWord(@"Model")), _model], @[caption([kind isEqual:@"simulator"] ? @"iOS" : @"Android"), _os]]];
  grid.rowSpacing = 12;
  grid.columnSpacing = 8;
  // a caption on the line its control's words stand on, as a form of the system's has it
  grid.rowAlignment = NSGridRowAlignmentFirstBaseline;
  [grid columnAtIndex:0].xPlacement = NSGridCellPlacementTrailing;
  // one edge for the field and both menus, as wide as the widest of them
  [grid columnAtIndex:1].xPlacement = NSGridCellPlacementFill;
  NSButton *cancel = [NSButton buttonWithTitle:MVWord(@"Cancel") target:self action:@selector(cancel:)];
  cancel.keyEquivalent = @"\e";
  cancel.identifier = @"cancel";
  _create = [NSButton buttonWithTitle:MVWord(@"Create") target:self action:@selector(create:)];
  _create.keyEquivalent = @"\r";
  _create.identifier = @"create";
  _again = [NSButton buttonWithTitle:MVWord(@"Try Again") target:self action:@selector(askAgain:)];
  _again.identifier = @"newRetry";
  // at the sheet's trailing edge, the default last, as the system's own sheets stand
  NSStackView *buttons = [NSStackView new];
  [buttons setViews:@[_again, cancel, _create] inGravity:NSStackViewGravityTrailing];
  _title = MVText([kind isEqual:@"simulator"] ? @"New Simulator" : @"New Emulator", MVStyleTitle);
  _title.font = [NSFont systemFontOfSize:15 weight:NSFontWeightSemibold];
  // why the hub makes none under an allow list, said before Create is pressed rather than after, behind the sheet
  _why = MVWrappedText(@"", MVStyleSub);
  _why.identifier = @"newRefused";
  _status = MVWrappedText(@"", MVStyleSub);
  _status.identifier = @"newStatus";
  // what a system to download takes and whose terms, said before Create is pressed, as the press accepts them
  _fetch = MVWrappedText(@"", MVStyleSub);
  _fetch.identifier = @"newFetch";
  _fetch.selectable = YES;
  _fetch.hidden = YES;
  // what is on this Mac already, with the disk each takes and the disk left
  _here = MVWrappedText(@"", MVStyleSub);
  _here.identifier = @"newHere";
  _here.hidden = YES;
  for (NSTextField *field in @[_why, _status, _fetch, _here]) {
    field.maximumNumberOfLines = 0;
    field.preferredMaxLayoutWidth = 340;
  }
  _spin = [NSProgressIndicator new];
  _spin.style = NSProgressIndicatorStyleSpinning;
  _spin.controlSize = NSControlSizeSmall;
  NSStackView *line = [NSStackView stackViewWithViews:@[_spin, _status]];
  line.alignment = NSLayoutAttributeFirstBaseline;
  _bar = [NSProgressIndicator new];
  _bar.style = NSProgressIndicatorStyleBar;
  _bar.indeterminate = NO;
  _bar.maxValue = 1;
  _bar.identifier = @"newProgress";
  _bar.hidden = YES;
  _stack = [NSStackView stackViewWithViews:@[_title, grid, _here, _why, _fetch, line, _bar, buttons]];
  _stack.orientation = NSUserInterfaceLayoutOrientationVertical;
  _stack.alignment = NSLayoutAttributeLeading;
  _stack.spacing = 16;
  _stack.edgeInsets = NSEdgeInsetsMake(20, 20, 20, 20);
  [buttons.trailingAnchor constraintEqualToAnchor:grid.trailingAnchor].active = YES;
  [_bar.widthAnchor constraintEqualToAnchor:grid.widthAnchor].active = YES;
  // its margin at the trailing side too: a stack aligned leading has none of its own there, and the fields, the menus and
  // Create stood against the sheet's edge, cut where an answer came as the sheet still opened
  [_stack.trailingAnchor constraintGreaterThanOrEqualToAnchor:grid.trailingAnchor constant:20].active = YES;
  [_name.widthAnchor constraintGreaterThanOrEqualToConstant:260].active = YES;
  _sheet = [[NSPanel alloc] initWithContentRect:NSMakeRect(0, 0, 380, 220) styleMask:NSWindowStyleMaskTitled backing:NSBackingStoreBuffered defer:NO];
  _sheet.contentView = _stack;
  _sheet.defaultButtonCell = _create.cell;
  [self askAgain:nil];
  [window beginSheet:_sheet completionHandler:nil];
}

/// One state of the sheet: whether it waits, what it says, and whether Create can be pressed.
- (void)say:(NSString *)words waiting:(BOOL)waiting {
  _status.stringValue = words;
  _status.superview.hidden = !words.length;
  _spin.hidden = !waiting;
  waiting ? [_spin startAnimation:nil] : [_spin stopAnimation:nil];
  BOOL filled = _model.numberOfItems > 0 && _os.numberOfItems > 0;
  _create.enabled = !waiting && filled && !_refused;
  _model.enabled = _os.enabled = _name.enabled = !waiting && filled;
  _again.hidden = waiting || filled;
  _bar.hidden = YES;
  [self fit];
}

/// As tall as its rows, once a line hidden has left: room left over stood under the buttons.
- (void)fit {
  [_stack layoutSubtreeIfNeeded];
  [_sheet setContentSize:_stack.fittingSize];
}

/// What the system chosen downloads before one is made of it, if anything.
- (nullable NSDictionary *)fetchChosen {
  NSInteger at = _os.indexOfSelectedItem;
  NSDictionary *fetch = at >= 0 && (NSUInteger)at < _systems.count ? _systems[(NSUInteger)at][@"fetch"] : nil;
  return [fetch isKindOfClass:NSDictionary.class] ? fetch : nil;
}

/// A system to download says how large and from whom; Google's, that the press accepts its terms, which its button says.
- (void)sayFetch {
  NSDictionary *fetch = [self fetchChosen];
  BOOL apple = [_kind isEqual:@"simulator"];
  NSString *size = MVDecimal([fetch[@"bytes"] doubleValue] / 1e9);
  _fetch.hidden = !fetch;
  _fetch.stringValue = !fetch  ? @""
                       : apple ? MVFormat(@"Making it downloads %@ GB from Apple first, as Xcode does in Settings, Components.", @[size])
                               : MVFormat(@"Making it downloads %@ GB from Google first, and needs %@ GB free while it unpacks. Download and Create accepts Google's Android SDK License Agreement, with its clause on Arm's instruction set for the system image: https://developer.android.com/studio/terms", @[size, MVDecimal([fetch[@"disk"] doubleValue] / 1e9)]);
  _create.title = MVWord(fetch ? @"Download and Create" : @"Create");
  _title.stringValue = MVWord(apple ? @"New Simulator" : fetch ? @"Create an Android Emulator"
                                                               : @"New Emulator");
  [self fit];
}

/// A system as its menu names it: one to download says so, with its size.
static NSString *systemTitle(NSDictionary *row) {
  NSDictionary *fetch = [row[@"fetch"] isKindOfClass:NSDictionary.class] ? row[@"fetch"] : nil;
  return fetch ? MVFormat(@"%@, %@ GB to download", @[MVSystemName(row), MVDecimal([fetch[@"bytes"] doubleValue] / 1e9)]) : MVSystemName(row);
}

/// What is on this Mac of this kind, each with the disk it takes, under the disk left; nothing where the hub read no disk.
static NSString *hereWords(NSDictionary *choices, NSArray<NSDictionary *> *systems) {
  NSNumber *free = [choices[@"free"] isKindOfClass:NSNumber.class] ? choices[@"free"] : nil;
  if (!free) return @"";
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:MVFormat(@"On this Mac, %@ GB free:", @[MVDecimal(free.doubleValue / 1e9)])];
  for (NSDictionary *row in systems)
    if (!row[@"fetch"] && [row[@"bytes"] isKindOfClass:NSNumber.class]) [lines addObject:[NSString stringWithFormat:@"%@  %@ GB", MVSystemName(row), MVDecimal([row[@"bytes"] doubleValue] / 1e9)]];
  return [lines componentsJoinedByString:@"\n"];
}

/// How far along it is: a download fills the bar, and what has no measure, as unpacking, turns the wheel.
- (void)making:(NSDictionary *)making {
  if (![making[@"kind"] isEqual:_kind]) return;
  NSNumber *done = [making[@"done"] isKindOfClass:NSNumber.class] ? making[@"done"] : nil;
  NSArray *percent = @[MVPercent(round(done.doubleValue * 100))];
  NSString *downloading = [_kind isEqual:@"simulator"] ? MVFormat(@"Downloading from Apple, %@", percent) : MVFormat(@"Downloading from Google, %@", percent);
  [self say:done ? downloading : MVWord(@"Making it…") waiting:YES];
  _bar.hidden = !done;
  _bar.doubleValue = done.doubleValue;
  _spin.hidden = done != nil;
  [self fit];
}

/// A failure in a person's words: what went wrong, then what to do.
static NSString *problemWords(NSDictionary *problem) {
  NSString *said = MVSentence(problem[@"said"] ?: @""), *fix = MVCapitalized(MVSentence(problem[@"fix"] ?: @""));
  return fix.length ? [NSString stringWithFormat:@"%@.\n%@.", said, fix] : said;
}

- (void)askAgain:(id)sender {
  [self say:MVWord(@"Reading what this Mac can make…") waiting:YES];
  MVEmit(@{@"op": @"hub", @"action": @"choices", @"kind": _kind});
}

- (void)heard:(NSDictionary *)choices {
  NSDictionary *mine = choices[_kind];
  if (![mine isKindOfClass:NSDictionary.class]) return;
  NSString *refused = [mine[@"refused"] isKindOfClass:NSString.class] ? mine[@"refused"] : @"";
  _refused = refused.length > 0;
  _why.stringValue = MVSentence(refused);
  _why.hidden = !_refused;
  _models = [mine[@"models"] isKindOfClass:NSArray.class] ? mine[@"models"] : @[];
  _systems = [mine[@"systems"] isKindOfClass:NSArray.class] ? mine[@"systems"] : @[];
  fill(_os, _systems, ^(NSDictionary *row) {
    return systemTitle(row);
  });
  _here.stringValue = hereWords(mine, _systems);
  _here.hidden = !_here.stringValue.length;
  // the newest comes last, and is the one a newest model runs on
  if (_systems.count) [_os selectItemAtIndex:(NSInteger)_systems.count - 1];
  [self systemChosen:nil];
  NSDictionary *problem = [mine[@"problem"] isKindOfClass:NSDictionary.class] ? mine[@"problem"] : nil;
  [self say:problem ? problemWords(problem) : @"" waiting:NO];
}

/// The models the system chosen runs, as most pairs of a model and a system fail: the one chosen stays where it can.
- (NSArray<NSDictionary *> *)modelsFor:(nullable NSDictionary *)system {
  NSArray *runs = [system[@"models"] isKindOfClass:NSArray.class] ? system[@"models"] : nil;
  if (!runs) return _models;
  return [_models filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *model, __unused NSDictionary *bindings) {
                    return [runs containsObject:model[@"id"]];
                  }]];
}

- (void)systemChosen:(id)sender {
  NSInteger at = _os.indexOfSelectedItem;
  NSArray<NSDictionary *> *models = [self modelsFor:at >= 0 ? _systems[(NSUInteger)at] : nil];
  NSString *was = _model.indexOfSelectedItem >= 0 ? _model.selectedItem.representedObject : nil;
  fill(_model, models, ^(NSDictionary *row) {
    return (NSString *)row[@"name"];
  });
  [_model.itemArray enumerateObjectsUsingBlock:^(NSMenuItem *item, NSUInteger i, __unused BOOL *stop) {
    item.representedObject = models[i][@"id"];
    if ([item.representedObject isEqual:was]) [self->_model selectItem:item];
  }];
  _create.enabled = _model.numberOfItems > 0 && !_refused;
  [self sayFetch];
}

- (void)failed:(nullable NSDictionary *)problem {
  _making = NO;
  [self say:problemWords(problem ?: @{}) waiting:NO];
}

- (void)done {
  _making = NO;
  [_owner endSheet:_sheet];
}

- (void)setName:(NSString *)name {
  _name.stringValue = name;
}

/// What it was making stops with it: a download left to go on made and started one after the sheet had gone.
- (void)cancel:(id)sender {
  if (_making) MVEmit(@{@"op": @"hub", @"action": @"cancel", @"kind": _kind});
  _making = NO;
  [_owner endSheet:_sheet];
}

/// The sheet stays until the hub says it made one, or why not.
- (void)create:(id)sender {
  if (_model.indexOfSelectedItem < 0 || _os.indexOfSelectedItem < 0 || !_create.enabled) return;
  NSMutableDictionary *ask = [@{@"op": @"hub", @"action": @"new", @"kind": _kind, @"name": _name.stringValue, @"model": _model.selectedItem.representedObject ?: @"", @"system": _systems[(NSUInteger)_os.indexOfSelectedItem][@"id"]} mutableCopy];
  // the person read what it downloads and whose terms, and pressed the button that says so
  if ([self fetchChosen]) ask[@"fetch"] = @YES;
  MVEmit(ask);
  _making = YES;
  [self say:MVWord(@"Making it…") waiting:YES];
}

@end
