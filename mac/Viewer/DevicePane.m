// The Device pane: the device's conditions as it reads them, each changed by `set_device`, the op an
// agent calls, so that one record holds what goes back, whoever changed it. What this device cannot do stands disabled with
// the device's own reason, and what a person changes here goes back when the device leaves the window.
#import "DeviceCertificate.h"
#import "DeviceSaid.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kBetween = 10, kHeadingGap = 18, kCardTall = 8, kCardSide = 12, kRowGap = 10;
/// The pane's width for words, and what MVPlaceRow keeps between words and the button at their end.
static const double kPaneWide = 288, kBeforeButton = 14;
/// The main thread's time a pass of the pane's rows may take, their first layouts in it: a quiet Mac adds several rows in
/// one, and a busy one a row a pass.
static const double kPassCpuMs = 8;

/// A view, or a row's views, made as they are first wanted.
static NSView *viewOf(id part) {
  return [part isKindOfClass:NSView.class] ? part : [part view];
}

/// A heading and the card its rows stand on, under what went before: the heading nearer what it heads than that.
static void addSection(NSStackView *column, NSView *heading, NSView *card) {
  if (column.arrangedSubviews.count) [column setCustomSpacing:kHeadingGap afterView:column.arrangedSubviews.lastObject];
  [column addArrangedSubview:heading];
  [column addArrangedSubview:card];
  [column setCustomSpacing:6 afterView:heading];
}

/// The rows' column, from its top.
@interface MVDeviceColumn : NSView
@end

@implementation MVDeviceColumn
- (BOOL)isFlipped {
  return YES;
}
@end

@interface MVDevicePane () <MVConditionTarget>
@end

@implementation MVDevicePane {
  NSArray<MVConditionRow *> *_ordered;
  NSMutableDictionary<NSString *, MVConditionRow *> *_rows;
  NSTextField *_reading;
  /// What was changed here, by name, beside Put Back All.
  NSTextField *_changes;
  NSButton *_back;
  NSDictionary *_asked;
  MVCertificateRow *_certificate;
  /// The presets saved, Apply for the one chosen, and a name to save what is set now under.
  NSPopUpButton *_preset;
  NSButton *_apply, *_save;
  NSTextField *_presetName;
  NSString *_platform;
  /// What it adds once first in a window, a pass at a time.
  NSArray<dispatch_block_t> *_later;
  /// The passes its rows took to come, for the self test.
  NSInteger _steps;
}

@synthesize onSend = _onSend, answer = _answer;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _rows = [NSMutableDictionary dictionary];
    _reading = MVPaneNote(@"Reading the device");
    NSTextField *back = MVPaneNote(@"What you change here goes back when the device leaves this window.");
    NSStackView *column = MVPlaceColumn(@[back, _reading], 8);
    [column setCustomSpacing:kHeadingGap afterView:back];
    [column setCustomSpacing:kHeadingGap afterView:_reading];
    // a preset sets several conditions at once, each by the op as a row sets one, so that each goes back with the rest
    _preset = [NSPopUpButton new];
    _preset.identifier = @"devicePreset";
    _preset.accessibilityLabel = MVWord(@"Presets");
    _apply = MVPlaceButton(@"Apply", @"devicePresetApply", self, @selector(applyPreset:));
    _presetName = MVSendField(@"devicePresetName", @"Name", @"Preset name", self, @selector(savePreset:));
    _save = MVPlaceButton(@"Save Current", @"devicePresetSave", self, @selector(savePreset:));
    _save.toolTip = MVWord(@"Saves what is changed now, as the device reads it, as a preset under this name");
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
    NSMutableArray<dispatch_block_t> *later = [NSMutableArray array];
    for (NSArray *group in groups) {
      NSStackView *rows = MVPlaceColumn(@[], kRowGap);
      NSView *card = MVCardInset(rows, kCardTall, kCardSide);
      [later addObject:^{
        addSection(column, group.firstObject, card);
      }];
      for (NSUInteger at = 1; at < group.count; at++) {
        id part = group[at];
        [later addObject:^{
          [rows addArrangedSubview:viewOf(part)];
        }];
      }
    }
    _later = later;
    NSScrollView *scroll = [self scrolling:column];
    _answer = [MVAnswerView new];
    _back = MVPlaceButton(@"Put Back All", @"deviceBack", self, @selector(putBack:));
    _back.toolTip = MVWord(@"Puts back what was changed here, as the device read it before");
    _changes = MVPaneNote(@"");
    MVHoldContent(_changes);
    // its lines wrap at what the button leaves of the pane, not at the whole of it, or its second line is cut
    _changes.preferredMaxLayoutWidth = kPaneWide - _back.fittingSize.width - kBeforeButton;
    // what goes back, by name, and the pane's one button at its trailing edge, as a sheet's are
    NSView *end = MVPlaceRow(_changes, @[_back]);
    NSStackView *foot = MVPlaceColumn(@[MVSeparator(), _answer, end], 8);
    for (NSView *part in @[scroll, foot]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:part];
      [part.leadingAnchor constraintEqualToAnchor:self.leadingAnchor].active = YES;
      [part.trailingAnchor constraintEqualToAnchor:self.trailingAnchor].active = YES;
    }
    [NSLayoutConstraint activateConstraints:@[
      [scroll.topAnchor constraintEqualToAnchor:self.topAnchor],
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
  if (!self.window || !_later) return;
  NSMutableArray<dispatch_block_t> *parts = [_later mutableCopy];
  _later = nil;
  __weak MVDevicePane *weak = self;
  MVInPasses(@[^{
    [weak addParts:parts];
  }]);
}

/// As many of the parts left as take this pass kPassCpuMs of the main thread with their layout, and the rest on the
/// next wake: one a pass held a simulator's pane unfilled 1.8 s after it opened.
- (void)addParts:(NSMutableArray<dispatch_block_t> *)parts {
  _steps++;
  double from = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6;
  while (parts.count) {
    parts.firstObject();
    [parts removeObjectAtIndex:0];
    // its rows laid out here, each switch's and pop-up's first layout SwiftUI's, so that their time is this pass's
    [self layoutSubtreeIfNeeded];
    if (clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) / 1e6 - from >= kPassCpuMs) break;
  }
  if (!parts.count) return;
  __weak MVDevicePane *weak = self;
  MVInPasses(@[^{
    [weak addParts:parts];
  }]);
}

/// The column in what room the pane has, scrolled when it runs past it, as wide as the pane.
- (NSScrollView *)scrolling:(NSView *)column {
  NSScrollView *scroll = [NSScrollView new];
  scroll.drawsBackground = NO;
  scroll.hasVerticalScroller = YES;
  scroll.autohidesScrollers = YES;
  NSView *page = [MVDeviceColumn new];
  page.translatesAutoresizingMaskIntoConstraints = NO;
  column.translatesAutoresizingMaskIntoConstraints = NO;
  [page addSubview:column];
  scroll.documentView = page;
  NSClipView *clip = scroll.contentView;
  [NSLayoutConstraint activateConstraints:@[
    [page.topAnchor constraintEqualToAnchor:clip.topAnchor],
    [page.leadingAnchor constraintEqualToAnchor:clip.leadingAnchor],
    [page.widthAnchor constraintEqualToAnchor:clip.widthAnchor],
    [column.topAnchor constraintEqualToAnchor:page.topAnchor],
    [column.leadingAnchor constraintEqualToAnchor:page.leadingAnchor],
    [column.trailingAnchor constraintEqualToAnchor:page.trailingAnchor],
    [column.bottomAnchor constraintEqualToAnchor:page.bottomAnchor],
  ]];
  return scroll;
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
  // what was asked, or, of an answer this pane did not ask for, what it answers: another pane's put back, or a change
  // asked before this pane was made
  NSDictionary *asked = _asked;
  NSString *first = [conditions.firstObject isKindOfClass:NSDictionary.class] ? conditions.firstObject[@"name"] : nil;
  if (!asked && m[@"ok"] && [m[@"restore"] boolValue]) asked = @{@"what": @"deviceRestore"};
  if (!asked && m[@"ok"] && m[@"moved"] && first) asked = @{@"what": @"deviceSet", @"name": first};
  if (m[@"ok"]) {
    _asked = nil;
    for (MVConditionRow *row in _ordered) row.pending = NO;
  }
  // the row a change was asked of first, as what is said of it reads its control
  NSString *named = [asked[@"name"] isKindOfClass:NSString.class] ? asked[@"name"] : nil;
  MVConditionRow *changing = named ? _rows[named] : nil;
  [changing fill];
  // a change the device answered and did not take: the row says what it reads instead, where the change was made
  if (changing && [m[@"ok"] boolValue] && [asked[@"what"] isEqual:@"deviceSet"] && asked[@"value"] && ![changing reads:asked[@"value"]]) {
    changing.warning = MVFormat(@"The device reads %@, not %@", @[changing.state, [changing titleFor:asked[@"value"]]]);
    [changing fill];
  }
  [_certificate show:m];
  // the whole read, or an answer that it could not be
  if ([m[@"read"] boolValue] || m[@"ok"]) _reading.hidden = YES;
  [_answer show:[m[@"ok"] boolValue] && asked ? MVDeviceDone(asked, m, _ordered, before, [self changedNow]) : MVDeviceSpoken(m, _ordered)];
  // every control back to what the device last read, one a person moved while another change was on its way too: its
  // value and whether it can be changed in one step, and a row that stands so already left as it is
  for (MVConditionRow *row in _ordered) [row stand:!_answer.waiting];
  [self enable:!_answer.waiting];
}

/// One change at a time, each control standing as the device last read it until its answer comes; what goes back, by
/// name, beside Put Back All.
- (void)enable:(BOOL)on {
  NSMutableArray<NSString *> *changed = [NSMutableArray array];
  for (MVConditionRow *row in _ordered) {
    [row enable:on];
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

- (void)send:(NSString *)what args:(NSDictionary *)args asked:(NSDictionary *)asked saying:(NSString *)words {
  if (_answer.waiting) return;
  NSMutableDictionary *all = [asked mutableCopy];
  all[@"what"] = what;
  _asked = all;
  [self enable:NO];
  [_answer sending:words];
  // the row it is on its way for turns at once, where the answer comes in seconds on a loaded Mac; Put Back All, each changed
  MVConditionRow *row = _rows[asked[@"name"]];
  row.warning = nil;
  row.pending = YES;
  if ([what isEqual:@"deviceRestore"])
    for (MVConditionRow *each in _ordered) {
      each.warning = nil;
      each.pending = each.changed;
    }
  MVPaneSend(self, @{@"op": @"control", @"name": what, @"args": args});
}

- (MVConditionRow *)rowOf:(NSControl *)control {
  NSArray<NSString *> *parts = [control.identifier componentsSeparatedByString:@":"];
  return _rows[parts.count > 1 && [parts[0] isEqual:@"condition"] ? parts[1] : parts.firstObject];
}

/// A condition to a value, as the op takes it.
- (void)set:(MVConditionRow *)row value:(NSString *)value {
  [self send:@"deviceSet" args:@{@"name": row.name, @"value": value} asked:@{@"name": row.name, @"value": value} saying:MVFormat(@"Setting %@", @[row.title])];
}

- (void)switched:(NSSwitch *)sender {
  [self set:[self rowOf:sender] value:sender.state == NSControlStateValueOn ? @"on" : @"off"];
}

- (void)chosen:(NSPopUpButton *)sender {
  [self set:[self rowOf:sender] value:sender.selectedItem.representedObject ?: @""];
}

/// A slider's value as the op takes an opacity, a dot before its two places whatever the Mac's language.
- (void)slid:(NSSlider *)sender {
  [self set:[self rowOf:sender] value:[NSString stringWithFormat:@"%.2f", sender.doubleValue]];
}

- (void)typed:(NSTextField *)sender {
  MVConditionRow *row = [self rowOf:sender];
  NSString *text = [row.field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
  if (row.kind == MVRowField) return [self set:row value:text.length || ![row.name isEqual:@"proxy"] ? text : @"none"];
  if (row.kind == MVRowLocation) return [self locate:text];
  if (row.kind == MVRowCall) return [self call:text act:@"call"];
  [self message];
}

- (void)pressed:(NSButton *)sender {
  MVConditionRow *row = [self rowOf:sender];
  NSString *what = [sender.identifier componentsSeparatedByString:@":"].lastObject;
  NSString *number = [row.field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  if (row.kind == MVRowBiometric)
    [self send:@"deviceSet" args:@{@"name": @"biometric", @"value": what} asked:@{@"name": row.name, @"value": what} saying:MVWord([NSString stringWithFormat:@"Sending %@", sender.title])];
  else if (row.kind == MVRowLocation && [what isEqual:@"route"])
    [self pickRoute];
  else if (row.kind == MVRowLocation)
    [self send:@"deviceLocation" args:@{@"clear": @YES} asked:@{@"name": row.name, @"value": @"clear"} saying:MVWord(@"Setting the location")];
  else if (row.kind == MVRowCall)
    [self call:number act:what];
  else
    [self message];
}

/// A GPX route a person picks, played on the device at its own times until it is cleared or put back.
- (void)pickRoute {
  // a panel takes the keyboard, which a window kept behind never does
  if (MVPlaceIsBehind()) return MVOpenOutside(@"route panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
  panel.canChooseDirectories = NO;
  panel.message = MVWord(@"Choose a route, as a GPX file");
  [panel beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK)
                    [self send:@"deviceLocation" args:@{@"route": panel.URL.path} asked:@{@"name": @"location"} saying:MVWord(@"Setting the location")];
                }];
}

/// A place by its latitude and longitude, as a map writes them.
- (void)locate:(NSString *)text {
  NSArray<NSString *> *parts = [text componentsSeparatedByString:@","];
  NSNumberFormatter *number = [NSNumberFormatter new];
  number.locale = [NSLocale localeWithLocaleIdentifier:@"en_US_POSIX"];
  NSNumber *lat = parts.count == 2 ? [number numberFromString:[parts[0] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]] : nil;
  NSNumber *lon = parts.count == 2 ? [number numberFromString:[parts[1] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]] : nil;
  if (!lat || !lon) return [_answer show:@{@"ok": @NO, @"text": MVWord(@"Give a latitude and a longitude, such as 41.0082, 28.9784")}];
  [self send:@"deviceLocation" args:@{@"lat": lat, @"lon": lon} asked:@{@"name": @"location"} saying:MVWord(@"Setting the location")];
}

/// A call by the button pressed: one comes in from the number, is answered, or ends.
- (void)call:(NSString *)number act:(NSString *)act {
  NSString *value = [act isEqual:@"call"] ? number : [NSString stringWithFormat:@"%@ %@", act, number];
  [self send:@"deviceSet" args:@{@"name": @"call", @"value": value} asked:@{@"name": @"call", @"value": value, @"number": number} saying:MVWord([NSString stringWithFormat:@"Sending %@", _rows[@"call"].title])];
}

- (void)message {
  MVConditionRow *row = _rows[@"sms"];
  NSString *from = [row.from.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  // an empty field sends what it shows greyed, in the window's language
  NSString *words = row.field.stringValue.length ? row.field.stringValue : MVWord(@"Sent from the window");
  NSMutableDictionary *args = [NSMutableDictionary dictionaryWithDictionary:@{@"name": @"sms", @"value": words}];
  if (from.length) args[@"title"] = from;
  [self send:@"deviceSet" args:args asked:@{@"name": @"sms"} saying:MVWord([NSString stringWithFormat:@"Sending %@", row.title])];
}

/// Everything this session changed, by `set_device restore`: what another program changed stays, as it puts it back.
- (void)putBack:(id)sender {
  [self send:@"deviceRestore" args:@{} asked:@{} saying:MVWord(@"Putting back what changed")];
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
