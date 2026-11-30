// A row of the Device pane: a condition by the op's name for it, its control, and what the parent last said of it, the
// device's state or why it cannot change it. What a person does with a control goes to the pane, which sends it.
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// A field and a menu at a line's end are one width, so that they start where each other does; a label beside one has what
/// is left of the pane's 288 points and the line's two gaps, and takes a second line where it needs one.
static const double kControlWide = 164, kLabelWide = 288 - kControlWide - 12, kMark = 6;

/// Each row by the op's name for it, under the heading it opens where it opens one, and the one platform it is of where
/// only one has it: until the device is read, a row of another platform's stands hidden.
static const struct {
  const char *name, *title;
  MVRowKind kind;
  const char *heading, *only;
} kRows[] = {
    {"dark_mode", "Dark Mode", MVRowSwitch, "General", NULL},
    {"text_size", "Text Size", MVRowChoice, NULL, NULL},
    {"display", "Display Size", MVRowChoice, NULL, "android"},
    {"locale", "Language and Region", MVRowField, NULL, NULL},
    {"status_bar", "Clean Status Bar", MVRowSwitch, NULL, NULL},
    {"liquid_glass", "Liquid Glass Opacity", MVRowField, NULL, "ios"},
    {"standby", "StandBy", MVRowSwitch, NULL, "ios"},
    {"reduce_motion", "Reduce Motion", MVRowSwitch, "Accessibility", NULL},
    {"increase_contrast", "Increase Contrast", MVRowSwitch, NULL, NULL},
    {"bold_text", "Bold Text", MVRowSwitch, NULL, NULL},
    {"show_borders", "Show Borders", MVRowSwitch, NULL, "ios"},
    {"reduce_transparency", "Reduce Transparency", MVRowSwitch, NULL, "ios"},
    {"animations", "Animations", MVRowSwitch, NULL, "android"},
    {"voiceover", "Screen Reader", MVRowSwitch, NULL, NULL},
    {"color_filter", "Color Filter", MVRowChoice, NULL, NULL},
    {"network", "Network Speed", MVRowChoice, "Network", NULL},
    {"wifi", "Wi-Fi", MVRowSwitch, NULL, "android"},
    {"mobile_data", "Mobile Data", MVRowSwitch, NULL, "android"},
    {"airplane", "Airplane Mode", MVRowSwitch, NULL, "android"},
    {"proxy", "Proxy", MVRowField, NULL, NULL},
    {"battery", "Battery", MVRowField, "Hardware", "android"},
    {"sensor", "Sensors", MVRowField, NULL, "android"},
    {"doze", "Doze", MVRowSwitch, NULL, "android"},
    {"battery_saver", "Battery Saver", MVRowSwitch, NULL, "android"},
    {"thermal", "Thermal State", MVRowChoice, NULL, "ios"},
    {"fold", "Fold", MVRowChoice, NULL, NULL},
    {"location", "Location", MVRowLocation, NULL, NULL},
    {"biometric", "Face ID or Fingerprint", MVRowBiometric, "Events", NULL},
    {"call", "Incoming Call", MVRowCall, NULL, NULL},
    {"sms", "Text Message", MVRowSms, NULL, NULL},
};
enum { kRowCount = sizeof kRows / sizeof kRows[0] };

/// An Android text scale as a percent: 1.15 is 115, where its double times 100 is 114.99999999999999.
static NSString *scalePercent(NSString *scale) {
  return MVPercent(round(scale.doubleValue * 1000) / 10);
}

/// What a choice offers, as the op takes it and as a person reads it: a text size is a size on iOS and a scale on Android.
static NSArray<NSArray<NSString *> *> *choicesOf(NSString *name, BOOL android) {
  if ([name isEqual:@"network"]) return @[@[@"full", @"Full Speed"], @[@"slow", @"Slow (EDGE)"]];
  if ([name isEqual:@"fold"]) return @[@[@"open", @"Unfolded"], @[@"closed", @"Folded"]];
  if ([name isEqual:@"display"]) return @[@[@"default", @"Default"], @[@"tablet", @"Tablet"]];
  if ([name isEqual:@"thermal"]) return @[@[@"nominal", @"Nominal"], @[@"fair", @"Fair"], @[@"serious", @"Serious"], @[@"critical", @"Critical"]];
  if ([name isEqual:@"color_filter"])
    return @[@[@"none", @"None"], @[@"grayscale", @"Grayscale"], @[@"protanopia", @"Protanopia"], @[@"deuteranopia", @"Deuteranopia"], @[@"tritanopia", @"Tritanopia"]];
  if (android) {
    NSMutableArray *scales = [NSMutableArray arrayWithObject:@[@"default", @"Default"]];
    for (NSString *scale in @[@"0.85", @"1.0", @"1.15", @"1.3", @"1.5", @"1.8", @"2.0"]) [scales addObject:@[scale, scalePercent(scale)]];
    return scales;
  }
  return @[
    @[@"extra-small", @"Extra Small"], @[@"small", @"Small"], @[@"medium", @"Medium"], @[@"large", @"Large (Default)"], @[@"extra-large", @"Extra Large"],
    @[@"extra-extra-large", @"Extra Extra Large"], @[@"extra-extra-extra-large", @"Extra Extra Extra Large"], @[@"accessibility-medium", @"Accessibility Medium"],
    @[@"accessibility-large", @"Accessibility Large"], @[@"accessibility-extra-large", @"Accessibility Extra Large"],
    @[@"accessibility-extra-extra-large", @"Accessibility Extra Extra Large"], @[@"accessibility-extra-extra-extra-large", @"Accessibility Extra Extra Extra Large"]
  ];
}

/// A foldable's own poses as the op takes them, each in a person's words where it has any: a device lists more than
/// folded and unfolded, and which ones differs by device.
static NSArray<NSArray<NSString *> *> *foldChoices(NSArray *poses) {
  NSDictionary<NSString *, NSString *> *words = @{@"open": @"Unfolded", @"closed": @"Folded", @"half": @"Half Open", @"half_opened": @"Half Open", @"rear_display": @"Rear Display", @"dual": @"Both Displays"};
  NSMutableArray *choices = [NSMutableArray array];
  for (id pose in poses)
    if ([pose isKindOfClass:NSString.class]) [choices addObject:@[pose, words[pose] ?: pose]];
  return choices;
}

/// What a device reads with its state of the moment after it, `default (now 85)`, as what that state is.
static NSString *nowOf(NSString *value) {
  if (![value hasPrefix:@"default (now "] || ![value hasSuffix:@")"]) return value;
  return [value substringWithRange:NSMakeRange(13, value.length - 14)];
}

/// A choice the device reads: as named, by its head (`full (-1)`), as a number (1.0 for 1), or, loosely, by how its name
/// ends (an iPhone's thermal profile).
static BOOL sameChoice(NSString *choice, NSString *read, BOOL loose) {
  NSString *head = [nowOf(read) componentsSeparatedByString:@" ("].firstObject;
  return [choice isEqual:head] || (choice.doubleValue > 0 && choice.doubleValue == head.doubleValue) || (loose && [head.lowercaseString hasSuffix:choice]);
}

/// A field on its plate, `wide` unless it takes what room is left.
static NSTextField *plated(NSTextField *field, double wide, NSMutableArray<NSView *> *views, NSMutableArray<NSControl *> *controls) {
  NSView *plate = MVFieldPlate(field, nil);
  if (wide > 0) [plate.widthAnchor constraintEqualToConstant:wide].active = YES;
  [views addObject:plate];
  [controls addObject:field];
  return field;
}

/// A choice as wide as its row gives it: its height alone is its own, asked of the system once. On macOS 26 a pop-up's size is
/// a layout of SwiftUI's, five milliseconds each, which a width set in advance does not spare.
@interface MVFixedChoice : NSPopUpButton
@end

@implementation MVFixedChoice
- (NSSize)intrinsicContentSize {
  static double high;
  if (!high) high = super.intrinsicContentSize.height;
  return NSMakeSize(NSViewNoIntrinsicMetric, high);
}
@end

/// A switch whose size is asked of the system once: every switch's is the same, and each ask a layout of SwiftUI's.
@interface MVSizedSwitch : NSSwitch
@end

@implementation MVSizedSwitch
- (NSSize)intrinsicContentSize {
  static NSSize size;
  if (!size.width) size = super.intrinsicContentSize;
  return size;
}
@end

@interface MVConditionRow ()
@property(nonatomic) NSTextField *label, *note;
@property(nonatomic) MVInk *mark;
@property(nonatomic) NSProgressIndicator *spin;
/// The label's line, which a spinner joins the first time a change of this row is on its way.
@property(nonatomic) NSStackView *line;
@property(nonatomic) NSArray<NSControl *> *controls;
@end

/// A row's views are made the first time they are wanted, as the pane adds the row in a pass of its own: all the rows made
/// with the pane held its first show past 50 ms. What is said of it before then waits in the row, and stands as it is made.
@implementation MVConditionRow {
  __weak id<MVConditionTarget> _target;
  BOOL _enabled;
  /// The one platform it is of, where only one has it; what its field shows greyed where it can be typed in.
  NSString *_only, *_hint;
  /// What its controls were last filled from, and what they showed then.
  NSDictionary *_filledSaid;
  NSString *_filledWarning, *_filledShows;
  BOOL _filled;
}

@synthesize view = _view, control = _control, field = _field, from = _from;

+ (NSArray<MVConditionRow *> *)rowsFor:(id<MVConditionTarget>)target {
  NSMutableArray *rows = [NSMutableArray array];
  for (int i = 0; i < kRowCount; i++) [rows addObject:[[MVConditionRow alloc] initAt:i target:target]];
  return rows;
}

- (instancetype)initAt:(int)i target:(id<MVConditionTarget>)target {
  if ((self = [super init])) {
    _name = @(kRows[i].name);
    _title = MVWord(@(kRows[i].title));
    _kind = kRows[i].kind;
    _heading = kRows[i].heading ? @(kRows[i].heading) : nil;
    _only = kRows[i].only ? @(kRows[i].only) : nil;
    _target = target;
  }
  return self;
}

- (NSView *)view {
  if (!_view) [self make];
  return _view;
}

- (nullable NSControl *)control {
  return self.view ? _control : nil;
}

- (nullable NSTextField *)field {
  return self.view ? _field : nil;
}

- (nullable NSTextField *)from {
  return self.view ? _from : nil;
}

- (void)make {
  _label = MVText(_title, MVStyleBody);
  [_label setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  if (_kind == MVRowChoice || _kind == MVRowField) {
    _label.usesSingleLineMode = NO;
    _label.cell.wraps = YES;
    _label.lineBreakMode = NSLineBreakByWordWrapping;
    _label.maximumNumberOfLines = 2;
    _label.preferredMaxLayoutWidth = kLabelWide;
  }
  _mark = [[MVInk alloc] initWithSymbol:@"circle.fill" color:MVAccent() size:kMark];
  _mark.toolTip = MVWord(@"Changed here: it goes back when the device leaves this window");
  _mark.hidden = YES;
  [_mark.widthAnchor constraintEqualToConstant:kMark + 2].active = YES;
  NSArray<NSView *> *ends = [self controlsFor:_target];
  // what takes more than one control has a line of its own under the label, but a message's sender, on the label's line
  NSUInteger onLine = _kind < MVRowLocation ? ends.count : _kind == MVRowSms ? 1
                                                                             : 0;
  NSView *gap = [NSView new];
  [gap setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
  // the mark stands right after the words it marks, and the control at the line's end
  NSStackView *line = [NSStackView stackViewWithViews:[@[_label, _mark, gap] arrayByAddingObjectsFromArray:[ends subarrayWithRange:NSMakeRange(0, onLine)]]];
  line.spacing = 6;
  _line = line;
  _note = MVPaneNote(@"");
  // why it cannot names a value, such as a proxy's address, as the device has it
  MVHoldContent(_note);
  _note.hidden = YES;
  NSMutableArray<NSView *> *parts = [NSMutableArray arrayWithObject:line];
  if (onLine < ends.count) {
    NSStackView *under = [NSStackView stackViewWithViews:[ends subarrayWithRange:NSMakeRange(onLine, ends.count - onLine)]];
    under.spacing = 6;
    [parts addObject:under];
  }
  [parts addObject:_note];
  _view = MVPlaceColumn(parts, 4);
  if (_platform) self.platform = _platform;
  [self fill];
  [self enable:_enabled];
  if (_pending) self.pending = YES;
}

/// Its control, by its kind: one on the label's line, or a line of its own for what takes more than one.
- (NSArray<NSView *> *)controlsFor:(id<MVConditionTarget>)target {
  NSString *named = [@"condition:" stringByAppendingString:_name];
  NSMutableArray<NSView *> *views = [NSMutableArray array];
  NSMutableArray<NSControl *> *controls = [NSMutableArray array];
  void (^button)(NSString *, NSString *) = ^(NSString *title, NSString *what) {
    NSButton *pressed = MVPlaceButton(title, [NSString stringWithFormat:@"%@:%@", self->_name, what], target, @selector(pressed:));
    [views addObject:pressed];
    [controls addObject:pressed];
  };
  if (_kind == MVRowSwitch) {
    _control = [MVSizedSwitch new];
    _control.action = @selector(switched:);
  } else if (_kind == MVRowChoice) {
    _control = [MVFixedChoice new];
    _control.action = @selector(chosen:);
    [_control.widthAnchor constraintEqualToConstant:kControlWide].active = YES;
  } else if (_kind == MVRowField) {
    // an example in the window's language: a language and region as Android and set_device write one
    _hint = @{@"locale": @"en-US", @"proxy": @"host:port", @"battery": @"0–100, unplugged", @"sensor": @"light 250", @"liquid_glass": @"0–1"}[_name];
    _field = plated(MVSendField(named, _hint, _title, target, @selector(typed:)), kControlWide, views, controls);
  } else if (_kind == MVRowLocation) {
    _field = plated(MVSendField(named, @"41.0082, 28.9784", @"Latitude, longitude", target, @selector(typed:)), 0, views, controls);
    button(@"Route…", @"route");
    button(@"Clear", @"clear");
  } else if (_kind == MVRowBiometric) {
    button(@"Match", @"match");
    button(@"No Match", @"nomatch");
  } else if (_kind == MVRowCall) {
    _field = plated(MVSendField(named, @"+15551234567", @"Phone number", target, @selector(typed:)), 0, views, controls);
    button(@"Call", @"call");
    button(@"Answer", @"accept");
    button(@"End", @"end");
  } else {
    _from = plated(MVSendField([named stringByAppendingString:@":from"], @"From", @"From", target, @selector(typed:)), kControlWide, views, controls);
    // what an empty field sends, in the window's language
    _field = plated(MVSendField(named, @"Sent from the window", @"Message", target, @selector(typed:)), 0, views, controls);
    button(@"Send", @"send");
  }
  if (_control) {
    _control.target = target;
    _control.identifier = named;
    _control.accessibilityLabel = _title;
    [views addObject:_control];
    [controls addObject:_control];
  }
  _controls = controls;
  return views;
}

- (void)setPlatform:(NSString *)platform {
  _platform = [platform copy];
  if (_kind == MVRowChoice) [self offer:choicesOf(_name, [platform isEqual:@"android"])];
  // whether it stands at all is the platform's until the device is read
  _filled = NO;
  [self fill];
}

- (void)offer:(NSArray<NSArray<NSString *> *> *)options {
  NSPopUpButton *choice = (NSPopUpButton *)_control;
  [choice removeAllItems];
  for (NSArray<NSString *> *option in options) {
    [choice addItemWithTitle:MVWord(option[1])];
    choice.lastItem.representedObject = option[0];
  }
}

- (BOOL)changed {
  return [_said[@"changed"] boolValue];
}

- (void)stand:(BOOL)on {
  [self fill];
  [self enable:on];
}

/// What its control shows of what a fill sets, read as it is: a person may have moved it, or its menu been offered anew.
- (NSString *)shows {
  if (_kind == MVRowSwitch) return [(NSSwitch *)_control state] == NSControlStateValueOn ? @"on" : @"off";
  NSPopUpButton *choice = _kind == MVRowChoice ? (NSPopUpButton *)_control : nil;
  if (choice) return [NSString stringWithFormat:@"%@ of %ld", choice.selectedItem.representedObject, (long)choice.numberOfItems];
  return _kind == MVRowField ? _field.stringValue : @"";
}

/// As the parent said it, unless it stands so already: every row set again, with each answer, had the pane draw each again.
- (void)fill {
  BOOL same = [_said isEqual:_filledSaid] || _said == _filledSaid;
  BOOL warned = [_warning isEqual:_filledWarning] || _warning == _filledWarning;
  if (_filled && same && warned && [self.shows isEqual:_filledShows]) return;
  [self fillControls];
  if (!_view) return;
  _filled = YES;
  _filledSaid = _said;
  _filledWarning = _warning;
  _filledShows = self.shows;
}

/// As the parent said it: its state, or why the device cannot change it, and whether it was changed here.
- (void)fillControls {
  NSString *why = [_said[@"why"] isKindOfClass:NSString.class] ? _said[@"why"] : @"";
  NSString *value = [_said[@"value"] isKindOfClass:NSString.class] ? _said[@"value"] : nil;
  _can = !why.length && (_kind >= MVRowLocation || value);
  // a condition the device has none of, its platform's or its kind's, has no row: before the read, by its platform
  _view.hidden = _said ? [_said[@"absent"] boolValue] : _only && _platform && ![_only isEqual:_platform];
  // why it cannot be changed, else that the device did not take a change of it
  _note.stringValue = why.length ? MVSentence(MVCapitalized(why)) : _warning ?
                                                                             : @"";
  _note.textColor = why.length ? MVQuietColor() : MVOrange();
  _note.hidden = !_note.stringValue.length;
  // what to type shows where something can be typed: before the read it would read as the device's own
  if (_kind == MVRowField) _field.placeholderString = _can ? MVWord(_hint) : nil;
  _label.textColor = _can ? MVInkColor() : MVQuietColor();
  _mark.hidden = !self.changed;
  if (!value) return;
  if (_kind == MVRowSwitch) [(NSSwitch *)_control setState:[_said[@"on"] boolValue] ? NSControlStateValueOn : NSControlStateValueOff];
  if (_kind == MVRowField) _field.stringValue = [_name isEqual:@"proxy"] && [value isEqual:@"none"] ? @"" : nowOf(value);
  if (_kind != MVRowChoice) return;
  NSPopUpButton *choice = (NSPopUpButton *)_control;
  // the device's own poses where it lists them, each time: another device may stand in this row next
  NSArray *own = [_said[@"choices"] isKindOfClass:NSArray.class] ? _said[@"choices"] : nil;
  if ([_name isEqual:@"fold"]) [self offer:own.count ? foldChoices(own) : choicesOf(_name, NO)];
  // by its name before by how a name ends, which extra-extra-large shares with large
  for (NSNumber *loose in @[@NO, @YES])
    for (NSInteger i = 0; i < choice.numberOfItems; i++)
      if (sameChoice([choice itemAtIndex:i].representedObject, value, loose.boolValue)) return [choice selectItemAtIndex:i];
  // what the device reads that no choice is, as it reads it: an Android scale as a percent, as the choices are
  NSString *read = nowOf(value);
  [choice addItemWithTitle:[_name isEqual:@"text_size"] && read.doubleValue > 0 ? scalePercent(read) : read];
  choice.lastItem.representedObject = nowOf(value);
  [choice selectItem:choice.lastItem];
}

- (void)enable:(BOOL)on {
  _enabled = on;
  for (NSControl *control in _controls)
    if (control.enabled != (on && _can)) control.enabled = on && _can;
}

- (NSString *)state {
  [self view];
  if (_kind == MVRowSwitch) return MVWord([(NSSwitch *)_control state] == NSControlStateValueOn ? @"On" : @"Off");
  if (_kind == MVRowChoice) return [(NSPopUpButton *)_control titleOfSelectedItem] ?: @"";
  return _field.stringValue;
}

- (void)setPending:(BOOL)pending {
  _pending = pending;
  // made the first time it turns: a spinner for each row, made with the pane, held its first show some 9 ms longer
  if (pending && !_spin && _line) {
    _spin = [NSProgressIndicator new];
    _spin.style = NSProgressIndicatorStyleSpinning;
    _spin.controlSize = NSControlSizeSmall;
    _spin.accessibilityLabel = MVWord(@"Changing");
    [_line insertArrangedSubview:_spin atIndex:2];
  }
  _spin.hidden = !pending;
  if (pending) [_spin startAnimation:nil];
  else [_spin stopAnimation:nil];
}

- (BOOL)reads:(NSString *)value {
  NSString *read = [_said[@"value"] isKindOfClass:NSString.class] ? _said[@"value"] : nil;
  // a field's value is read in the device's own form (a locale, a level of the moment), so only a switch and a choice tell
  if (!read || (_kind != MVRowSwitch && _kind != MVRowChoice)) return YES;
  if (_kind == MVRowSwitch) return [_said[@"on"] boolValue] == [value isEqual:@"on"];
  // an iPhone's thermal profile goes by how its name ends, which a text size cannot
  return sameChoice(value, read, ![_name isEqual:@"text_size"]);
}

- (NSString *)titleFor:(NSString *)value {
  [self view];
  if (_kind == MVRowSwitch) return MVWord([value isEqual:@"on"] ? @"On" : @"Off");
  NSPopUpButton *choice = _kind == MVRowChoice ? (NSPopUpButton *)_control : nil;
  NSInteger at = [choice indexOfItemWithRepresentedObject:value];
  return choice && at >= 0 ? [choice itemAtIndex:at].title : value;
}

- (NSString *)shown {
  [self view];
  if (_view.hidden) return @"absent";
  if (!_can) return [@"disabled: " stringByAppendingString:_note.stringValue];
  if (_kind == MVRowSwitch) return [(NSSwitch *)_control state] == NSControlStateValueOn ? @"on" : @"off";
  if (_kind == MVRowChoice) return [(NSPopUpButton *)_control selectedItem].representedObject ?: @"";
  return _field.stringValue ?: @"";
}

@end
