// The Device pane: the device's conditions as it reads them, each changed by `set_device`, the op an
// agent calls, so that one record holds what goes back, whoever changed it. What this device cannot do stands disabled with
// the device's own reason, and what a person changes here goes back when the device leaves the window.
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kBetween = 10, kHeadingGap = 18;
/// The main thread's time a pass of the pane's rows may take, their first layouts in it: a quiet Mac adds several rows in
/// one, and a busy one a row a pass.
static const double kPassCpuMs = 8;

/// A view, or a row's views, made as they are first wanted.
static NSView *viewOf(id part) {
  return [part isKindOfClass:NSView.class] ? part : [part view];
}

/// Views under what went before, a heading at their head nearer what it heads than that.
static void addViews(NSStackView *column, NSArray *parts, BOOL headed) {
  NSMutableArray<NSView *> *views = [NSMutableArray array];
  for (id part in parts) [views addObject:viewOf(part)];
  if (headed) [column setCustomSpacing:kHeadingGap afterView:column.arrangedSubviews.lastObject];
  for (NSView *view in views) [column addArrangedSubview:view];
  if (headed) [column setCustomSpacing:6 afterView:views.firstObject];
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
  NSButton *_back;
  NSDictionary *_asked;
  NSSet<NSString *> *_changedBefore;
  MVCertificateRow *_certificate;
  /// The presets saved, Apply for the one chosen, and a name to save what is set now under.
  NSPopUpButton *_preset;
  NSButton *_apply, *_save;
  NSTextField *_presetName;
  BOOL _android;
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
    // each heading with the rows it heads, a row's views made as it is added
    NSMutableArray<NSMutableArray *> *groups = [NSMutableArray arrayWithObject:[@[MVPaneHeading(@"Presets"), MVPaneRow(@[_preset, _apply]), MVPaneRow(@[_presetName, _save])] mutableCopy]];
    for (MVConditionRow *row in _ordered) {
      _rows[row.name] = row;
      if (row.heading) [groups addObject:[NSMutableArray arrayWithObject:MVPaneHeading(row.heading)]];
      [groups.lastObject addObject:row];
      // a CA trusted is how a proxy reads HTTPS: it stands under the proxy
      if ([row.name isEqual:@"proxy"]) [groups.lastObject addObject:_certificate];
    }
    // the first pass shows the pane's head; then, once it is first in a window, a heading with the row under it, and a row
    // a pass after, each made as it comes: a row's switch or pop-up takes SwiftUI 5 to 14 ms of the main thread in a real
    // hub, and three a pass, with the Presets in the first, held a pass past 50 ms on a Mac with its cores taken
    NSMutableArray<dispatch_block_t> *later = [NSMutableArray array];
    for (NSArray *group in groups) {
      for (NSUInteger from = 0; from < group.count; from += from ? 1 : 2) {
        NSArray *part = [group subarrayWithRange:NSMakeRange(from, MIN(from ? 1 : 2, group.count - from))];
        BOOL headed = from == 0;
        [later addObject:^{
          addViews(column, part, headed);
        }];
      }
    }
    _later = later;
    NSScrollView *scroll = [self scrolling:column];
    _answer = [MVAnswerView new];
    _back = MVPlaceButton(@"Put Back All", @"deviceBack", self, @selector(putBack:));
    // the pane's one button, at its trailing edge, as a sheet's are
    NSStackView *end = [NSStackView new];
    [end addView:_back inGravity:NSStackViewGravityTrailing];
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
  BOOL android = [platform isEqual:@"android"];
  if (android == _android && [(NSPopUpButton *)_rows[@"text_size"].control numberOfItems]) return;
  _android = android;
  for (MVConditionRow *row in _ordered)
    if (row.kind == MVRowChoice) [row offerChoices:android];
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

- (void)show:(NSDictionary *)m {
  if ([m[@"platform"] isKindOfClass:NSString.class]) [self setPlatform:m[@"platform"]];
  if ([m[@"presets"] isKindOfClass:NSArray.class]) [self showPresets:m[@"presets"]];
  for (NSDictionary *said in [m[@"conditions"] isKindOfClass:NSArray.class] ? m[@"conditions"] : @[])
    if ([said isKindOfClass:NSDictionary.class]) _rows[said[@"name"]].said = said;
  NSDictionary *asked = _asked;
  if (m[@"ok"]) {
    _asked = nil;
    for (MVConditionRow *row in _ordered) row.pending = NO;
  }
  // the row a change was asked of first, as what is said of it reads its control
  MVConditionRow *changing = _rows[asked[@"name"]];
  [changing fill];
  // a change the device answered and did not take: the row says what it reads instead, where the change was made
  if (changing && [m[@"ok"] boolValue] && [asked[@"what"] isEqual:@"deviceSet"] && asked[@"value"] && ![changing reads:asked[@"value"]]) {
    changing.warning = MVFormat(@"The device reads %@, not %@", @[changing.state, [changing titleFor:asked[@"value"]]]);
    [changing fill];
  }
  [_certificate show:m];
  if (m[@"conditions"]) _reading.hidden = YES;
  [_answer show:[m[@"ok"] boolValue] && asked ? [self done:asked said:m] : m];
  // every control back to what the device last read, one a person moved while another change was on its way too: its
  // value and whether it can be changed in one step, and a row that stands so already left as it is
  for (MVConditionRow *row in _ordered) [row stand:!_answer.waiting];
  [self enable:!_answer.waiting];
}

/// What was done, in a person's words; the op's own stay for what went wrong.
- (NSDictionary *)done:(NSDictionary *)asked said:(NSDictionary *)m {
  // a certificate's answer is in a person's words already, and its row says whose; a preset's names each condition
  if ([asked[@"what"] hasPrefix:@"deviceCa"] || [asked[@"name"] isEqual:@"preset"]) return m;
  NSMutableDictionary *said = [m mutableCopy];
  MVConditionRow *row = _rows[asked[@"name"]];
  NSString *value = asked[@"value"];
  NSString *words = nil;
  if ([asked[@"what"] isEqual:@"deviceRestore"]) {
    NSMutableArray<NSString *> *back = [NSMutableArray array];
    BOOL left = NO;
    for (MVConditionRow *each in _ordered) {
      if ([_changedBefore containsObject:each.name] && !each.changed) [back addObject:each.title];
      left = left || each.changed;
    }
    if ([_changedBefore containsObject:@"certificate"] && !_certificate.held) [back addObject:MVWord(@"Certificate")];
    left = left || _certificate.held;
    // what could not go back, or another program's, is said by the op whole
    if (left) return m;
    words = back.count ? MVFormat(@"Put back: %@", @[[back componentsJoinedByString:@", "]]) : MVWord(@"Nothing here was changed");
  } else if ([asked[@"what"] isEqual:@"deviceLocation"])
    words = MVWord(value ? @"The location is the real one again" : @"The location is set");
  else if (row.kind == MVRowBiometric)
    words = MVWord([value isEqual:@"match"] ? @"Answered with a match" : @"Answered with no match");
  else if (row.kind == MVRowCall)
    words = MVFormat([value hasPrefix:@"end "] ? @"The call from %@ ended" : @"A call from %@ is coming in", @[asked[@"number"] ?: @""]);
  else if (row.kind == MVRowSms)
    words = MVWord(@"The message came in");
  else if (row.warning)
    words = MVFormat(@"%@ did not change: the device reads %@", @[row.title, row.state]);
  else
    words = MVFormat([m[@"moved"] boolValue] ? @"%@ is now %@" : @"%@ already reads %@", @[row.title, row.state]);
  said[@"text"] = words;
  [said removeObjectForKey:@"hint"];
  return said;
}

/// One change at a time, each control standing as the device last read it until its answer comes.
- (void)enable:(BOOL)on {
  BOOL changed = NO;
  for (MVConditionRow *row in _ordered) {
    [row enable:on];
    changed = changed || row.changed;
  }
  [_certificate enable:on];
  changed = changed || _certificate.held;
  _back.enabled = on && changed;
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
  NSMutableSet<NSString *> *changed = [NSMutableSet set];
  for (MVConditionRow *row in _ordered)
    if (row.changed) [changed addObject:row.name];
  if (_certificate.held) [changed addObject:@"certificate"];
  _changedBefore = changed;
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
  row.field.stringValue = value;
  [self typed:row.field];
}

- (NSString *)shown:(NSString *)name {
  if ([name isEqual:@"certificate"]) return _certificate.shown;
  return _rows[name].shown;
}

@end
