// The Device pane: the device's conditions as it reads them, each changed by `set_device`, the op an
// agent calls, so that one record holds what goes back, whoever changed it. What this device cannot do stands disabled with
// the device's own reason, and what a person changes here goes back when the device leaves the window.
#import "DevicePane.h"
#import "DeviceSaid.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kBetween = 10, kHeadingGap = 18;
/// The pane's width for words, and what MVPlaceRow keeps between words and the button at their end.
static const double kPaneWide = 288, kBeforeButton = 14;
/// The main thread's time a pass of the pane's rows may take, their first layouts in it: a quiet Mac adds several rows in
/// one, and a busy one a row a pass.
static const double kPassCpuMs = 8;

@implementation MVDevicePane

@synthesize onSend = _onSend, answer = _answer;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _rows = [NSMutableDictionary dictionary];
    _queue = [NSMutableArray array];
    _reading = MVPaneNote(@"Reading the device");
    NSTextField *back = MVPaneNote(@"What you change here goes back when the device leaves this window.");
    NSSearchField *filter = [self makeFilter];
    NSStackView *column = MVPlaceColumn(@[back, _reading, _none], 8);
    [column setCustomSpacing:kHeadingGap afterView:back];
    [column setCustomSpacing:kHeadingGap afterView:_reading];
    // a preset sets several conditions at once, each by the op as a row sets one, so that each goes back with the rest
    _preset = [NSPopUpButton new];
    _preset.identifier = @"devicePreset";
    _preset.accessibilityLabel = MVWord(@"Presets");
    _apply = MVPlaceButton(@"Apply", @"devicePresetApply", self, @selector(applyPreset:));
    _presetName = MVSendField(@"devicePresetName", @"Name", @"Preset name", self, @selector(savePreset:));
    _save = MVPlaceButton(@"Save Current", @"devicePresetSave", self, @selector(savePreset:));
    _save.toolTip = MVWord(@"Saves what is changed now as a preset under this name");
    [self showPresets:@[]];
    _ordered = [MVConditionRow rowsFor:self];
    _certificate = [[MVCertificateRow alloc] initWithPane:self];
    // each heading with the rows it heads, on a card of their own as a grouped form's are; the presets, which a person
    // makes once, last
    NSMutableArray<NSMutableArray *> *groups = [NSMutableArray array];
    for (MVConditionRow *row in _ordered) {
      _rows[row.name] = row;
      if (row.heading) [groups addObject:[NSMutableArray arrayWithObject:MVPaneHeading(row.heading)]];
      [groups.lastObject addObject:row];
      // a CA trusted is how a proxy reads HTTPS: it stands under the proxy
      if ([row.name isEqual:@"proxy"]) [groups.lastObject addObject:_certificate];
    }
    // the menu takes what the button leaves, as a preset's name is long
    NSStackView *presets = MVPaneRow(@[_preset, _apply]);
    presets.distribution = NSStackViewDistributionFill;
    [_apply setContentHuggingPriority:NSLayoutPriorityDefaultHigh forOrientation:NSLayoutConstraintOrientationHorizontal];
    [groups addObject:[@[MVPaneHeading(@"Presets"), presets, MVPaneRow(@[_presetName, _save])] mutableCopy]];
    // the first pass shows the pane's head; then, once it is first in a window, a heading and its card, and a row a step
    // after, each made as it comes: a row's switch or pop-up takes SwiftUI 5 to 14 ms of the main thread in a real hub
    _later = [self laterFor:groups in:column];
    NSScrollView *scroll = MVPaneScroll(column);
    _answer = [MVAnswerView new];
    _back = MVPlaceButton(@"Restore All", @"deviceBack", self, @selector(putBack:));
    _back.toolTip = MVWord(@"Restores what was changed here, as the device read it before");
    _changes = MVPaneNote(@"");
    MVHoldContent(_changes);
    // its lines wrap at what the button leaves of the pane, not at the whole of it, or its second line is cut
    _changes.preferredMaxLayoutWidth = kPaneWide - _back.fittingSize.width - kBeforeButton;
    // what goes back, by name, and the pane's one button at its trailing edge, as a sheet's are
    NSView *end = MVPlaceRow(_changes, @[_back]);
    NSStackView *foot = MVPlaceColumn(@[MVSeparator(), _answer, end], 8);
    // the filter above the rows, in sight however far they are scrolled, as ⌘F puts the keyboard in it
    for (NSView *part in @[filter, scroll, foot]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:part];
      [part.leadingAnchor constraintEqualToAnchor:self.leadingAnchor].active = YES;
      [part.trailingAnchor constraintEqualToAnchor:self.trailingAnchor].active = YES;
    }
    [NSLayoutConstraint activateConstraints:@[
      [filter.topAnchor constraintEqualToAnchor:self.topAnchor],
      [scroll.topAnchor constraintEqualToAnchor:filter.bottomAnchor
                                       constant:kBetween],
      [foot.topAnchor constraintEqualToAnchor:scroll.bottomAnchor
                                     constant:kBetween],
      [foot.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
    ]];
    [self enable:NO];
  }
  return self;
}

- (void)viewDidMoveToWindow {
  [super viewDidMoveToWindow];
  [self addLater];
}

/// Its Inspector back with its device, which left the room before all its rows came.
- (void)viewDidUnhide {
  [super viewDidUnhide];
  [self addLater];
}

/// What is still to come, from the next pass.
- (void)addLater {
  NSMutableArray<dispatch_block_t> *parts = _later;
  _later = nil;
  __weak MVDevicePane *weak = self;
  if (parts) MVInPasses(@[^{ [weak addParts:parts]; }]);
}

/// As many of the parts left as take this pass kPassCpuMs of the main thread with their layout, and the rest on the
/// next wake: one a pass held a simulator's pane unfilled 1.8 s after it opened. Its Inspector hidden, as its device left
/// the room, it keeps them until it is back: they came on in the passes of the next device's choice, one 12 ms more.
- (void)addParts:(NSMutableArray<dispatch_block_t> *)parts {
  _later = parts;
  if (!self.window || self.superview.hidden) return;
  _later = nil;
  _steps++;
  double from = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6;
  while (parts.count) {
    parts.firstObject();
    [parts removeObjectAtIndex:0];
    // its rows laid out here, each switch's and pop-up's first layout SwiftUI's, so that their time is this pass's
    [self layoutSubtreeIfNeeded];
    if (clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6 - from >= kPassCpuMs) break;
  }
  _later = parts.count ? parts : nil;
  [self addLater];
}

/// Every condition as the device reads it now, asked again each time the pane shows: an agent may have changed any.
- (void)ask {
  MVPaneSend(self, @{@"op": @"control", @"name": @"deviceList"});
}

/// Nothing here takes the keyboard first: a switch needs none.
- (void)focus {
}

- (void)setPlatform:(NSString *)platform {
  if ([platform isEqual:_platform]) return;
  _platform = platform;
  for (MVConditionRow *row in _ordered) row.platform = platform;
}

/// The presets as the parent last said them, each by its name, its line under the pointer.
- (void)showPresets:(NSArray *)presets {
  NSString *chosen = _preset.selectedItem.representedObject;
  [_preset removeAllItems];
  for (NSDictionary *one in presets) {
    if (![one isKindOfClass:NSDictionary.class] || ![one[@"name"] isKindOfClass:NSString.class]) continue;
    [_preset addItemWithTitle:one[@"name"]];
    _preset.lastItem.representedObject = one[@"name"];
    _preset.lastItem.toolTip = [one[@"line"] description];
  }
  if (!_preset.numberOfItems) [_preset addItemWithTitle:MVWord(@"No preset saved")];
  if (chosen) [_preset selectItemWithTitle:chosen];
}

- (void)applyPreset:(id)sender {
  NSString *name = _preset.selectedItem.representedObject;
  if (name) [self send:@"deviceSet" args:@{@"name": @"preset", @"value": name} asked:@{@"name": @"preset", @"value": name} saying:MVFormat(@"Applying %@", @[name])];
}

- (void)savePreset:(id)sender {
  NSString *name = [_presetName.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  if (!name.length) return [_answer show:@{@"ok": @NO, @"text": MVWord(@"Name the preset first")}];
  [self send:@"deviceSet" args:@{@"name": @"preset", @"title": name} asked:@{@"name": @"preset"} saying:MVFormat(@"Saving %@", @[name])];
}

/// The rows changed here, by name, and the certificate where one put on from here is trusted.
- (NSSet<NSString *> *)changedNow {
  NSMutableSet<NSString *> *changed = [NSMutableSet set];
  for (MVConditionRow *row in _ordered)
    if (row.changed) [changed addObject:row.name];
  if (_certificate.held) [changed addObject:@"certificate"];
  return changed;
}

- (void)show:(NSDictionary *)m {
  NSSet<NSString *> *before = [self changedNow];
  if ([m[@"platform"] isKindOfClass:NSString.class]) [self setPlatform:m[@"platform"]];
  if (m[@"platform"]) _phone = [m[@"phone"] boolValue];
  if ([m[@"presets"] isKindOfClass:NSArray.class]) [self showPresets:m[@"presets"]];
  NSArray *conditions = [m[@"conditions"] isKindOfClass:NSArray.class] ? m[@"conditions"] : @[];
  // each row as the device reads it before what was done is said of it: a preset's answer names them as they stand
  for (NSDictionary *said in conditions)
    if ([said isKindOfClass:NSDictionary.class]) {
      _rows[said[@"name"]].said = said;
      [_rows[said[@"name"]] fill];
    }
  // the read whole: a row it did not name has nothing to wait for, and stands with no value, as one it cannot change
  for (MVConditionRow *row in _ordered)
    if ([m[@"read"] boolValue] && row.unread) row.said = @{@"name": row.name};
  // what was asked, or, of an answer this pane did not ask for, what it answers: another pane's restore, or a change
  // asked before this pane was made
  NSDictionary *asked = _asked;
  NSString *first = [conditions.firstObject isKindOfClass:NSDictionary.class] ? conditions.firstObject[@"name"] : nil;
  if (!asked && m[@"ok"] && [m[@"restore"] boolValue]) asked = @{@"what": @"deviceRestore"};
  if (!asked && m[@"ok"] && m[@"moved"] && first) asked = @{@"what": @"deviceSet", @"name": first};
  // the change answered: its rows wait no more, and those queued behind it wait on
  if (m[@"ok"]) {
    _asked = nil;
    [self markWaiting];
  }
  // the row a change was asked of first, as what is said of it reads its control
  NSString *named = [asked[@"name"] isKindOfClass:NSString.class] ? asked[@"name"] : nil;
  MVConditionRow *changing = named ? _rows[named] : nil;
  // one changed again while this was on its way keeps what the person chose, until its own answer
  if (changing.pending) changing = nil;
  [changing fill];
  // a change the device answered and did not take: the row says what it reads instead, where the change was made
  if (changing && [m[@"ok"] boolValue] && [asked[@"what"] isEqual:@"deviceSet"] && asked[@"value"] && ![changing reads:asked[@"value"]]) {
    changing.warning = MVFormat(@"The device reads %@, not %@", @[changing.state, [changing titleFor:asked[@"value"]]]);
    [changing fill];
  }
  [_certificate show:m];
  [self placeRows];
  // the whole read, or an answer that it could not be
  if ([m[@"read"] boolValue] || m[@"ok"]) _reading.hidden = YES;
  NSDictionary *said = [m[@"ok"] boolValue] && asked ? MVDeviceDone(asked, m, _ordered, before, [self changedNow]) : MVDeviceSpoken(m, _ordered);
  [_answer show:said];
  // a refusal with a change queued behind it stays in sight on its own row, as the band goes on to the next
  if (m[@"ok"] && ![m[@"ok"] boolValue] && _queue.count && changing) {
    changing.warning = MVSentence([said[@"text"] description] ?: @"");
    [changing fill];
  }
  // every control back to what the device last read, its value and whether it can be changed in one step, and a row
  // that stands so already left as it is; a row whose change waits keeps what the person chose
  for (MVConditionRow *row in _ordered)
    if (!row.pending) [row stand:YES];
  [self enable:YES];
  if (m[@"ok"] && _queue.count) [self sendNext];
}

/// Each row takes a change but the one on its way and those queued behind it, which wait with a spinner of their own;
/// what goes back, by name, beside Restore All.
- (void)enable:(BOOL)on {
  NSMutableArray<NSString *> *changed = [NSMutableArray array];
  for (MVConditionRow *row in _ordered) {
    [row enable:on && !row.pending];
    if (row.changed) [changed addObject:row.title];
  }
  [_certificate enable:on];
  if (_certificate.held) [changed addObject:MVWord(@"Certificate")];
  _back.enabled = on && changed.count;
  // two by name at most, in the two lines beside the button, and every one under the pointer
  NSString *all = [changed componentsJoinedByString:@", "];
  NSString *named = changed.count > 2 ? MVFormat(@"%@ and %@ more", @[changed.firstObject, @(changed.count - 1).stringValue]) : all;
  _changes.stringValue = changed.count ? MVFormat(@"Changed here: %@", @[named]) : MVWord(@"Nothing is changed here");
  _changes.toolTip = changed.count > 2 ? all : nil;
  _apply.enabled = _preset.enabled = on && _preset.selectedItem.representedObject != nil;
  _save.enabled = _presetName.enabled = on;
}

/// The rows a change is on its way or queued for turn a spinner of their own: a row by its name, and for Restore All
/// each changed. A row that waits no more stands as the device reads it.
- (void)markWaiting {
  NSMutableArray<NSDictionary *> *all = [_queue mutableCopy];
  if (_asked) [all addObject:@{@"what": _asked[@"what"], @"asked": _asked}];
  NSArray *names = [all valueForKeyPath:@"asked.name"];
  BOOL restore = [[all valueForKey:@"what"] containsObject:@"deviceRestore"];
  for (MVConditionRow *row in _ordered) row.pending = [names containsObject:row.name] || (restore && row.changed);
}

- (void)send:(NSString *)what args:(NSDictionary *)args asked:(NSDictionary *)asked saying:(NSString *)words {
  // a warning goes as the row is changed again; Restore All, each changed's
  MVConditionRow *row = _rows[asked[@"name"]];
  row.warning = nil;
  if ([what isEqual:@"deviceRestore"])
    for (MVConditionRow *each in _ordered) each.warning = nil;
  // one change at a time, as the parent answers them in turn: one asked while another is on its way waits for it, only
  // the last asked of a row kept
  NSDictionary *change = @{@"what": what, @"args": args, @"asked": asked, @"words": words};
  if (_asked) {
    NSUInteger same = row ? [[_queue valueForKeyPath:@"asked.name"] indexOfObject:row.name] : NSNotFound;
    if (same != NSNotFound) [_queue removeObjectAtIndex:same];
    [_queue addObject:change];
    [self markWaiting];
    return [self enable:YES];
  }
  [_queue insertObject:change atIndex:0];
  [self sendNext];
}

/// The change first in the queue, sent.
- (void)sendNext {
  NSDictionary *change = _queue.firstObject;
  [_queue removeObjectAtIndex:0];
  NSMutableDictionary *all = [change[@"asked"] mutableCopy];
  all[@"what"] = change[@"what"];
  _asked = all;
  // its row turns at once, where the answer comes in seconds on a loaded Mac
  [self markWaiting];
  [self enable:YES];
  [_answer sending:change[@"words"]];
  MVPaneSend(self, @{@"op": @"control", @"name": change[@"what"], @"args": change[@"args"]});
}

- (void)set:(NSString *)name to:(NSString *)value {
  if ([name isEqual:@"certificate"]) return [_certificate picked:value];
  MVConditionRow *row = _rows[name];
  if (row.kind == MVRowSwitch) {
    [(NSSwitch *)row.control setState:[value isEqual:@"on"] ? NSControlStateValueOn : NSControlStateValueOff];
    return [self switched:(NSSwitch *)row.control];
  }
  if (row.kind == MVRowChoice) {
    NSPopUpButton *choice = (NSPopUpButton *)row.control;
    NSInteger at = [choice indexOfItemWithRepresentedObject:value];
    if (at >= 0) [choice selectItemAtIndex:at];
    return [self chosen:choice];
  }
  if (row.kind == MVRowSlider) {
    [(NSSlider *)row.control setDoubleValue:value.doubleValue];
    return [self slid:(NSSlider *)row.control];
  }
  row.field.stringValue = value;
  [self typed:row.field];
}

- (NSString *)shown:(NSString *)name {
  if ([name isEqual:@"certificate"]) return _certificate.shown;
  return _rows[name].shown;
}

@end
