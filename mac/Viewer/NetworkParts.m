// Small parts of the Network pane, each a control of the house: a button that is a symbol, and the field that narrows a
// list with its scope beside it. Each is found by a name a real click finds, says what it is to a screen reader, and
// keeps its own ink in a window behind others.
#import "Network.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kSymbolSide = 24;

NSTextView *MVNetworkEditor(NSString *label, NSString *identifier, NSView *__strong *well) {
  NSScrollView *scroll = [NSTextView scrollableTextView];
  NSTextView *text = scroll.documentView;
  text.identifier = identifier;
  text.accessibilityLabel = MVWord(label);
  text.richText = NO;
  text.allowsUndo = YES;
  // Smart punctuation and spelling corrections can change JSON or a header value.
  text.automaticQuoteSubstitutionEnabled = text.automaticDashSubstitutionEnabled = NO;
  text.automaticTextReplacementEnabled = text.automaticSpellingCorrectionEnabled = NO;
  text.font = [NSFont monospacedSystemFontOfSize:12 weight:NSFontWeightRegular];
  text.textColor = text.insertionPointColor = MVInkColor();
  text.textContainerInset = NSMakeSize(5, 8);
  text.drawsBackground = NO;
  scroll.autohidesScrollers = YES;
  *well = MVEditorPlate(scroll);
  return text;
}

@implementation MVSymbolButton {
  NSString *_symbol;
  NSColor *_color;
  CGFloat _size;
}

+ (instancetype)buttonNamed:(NSString *)name symbol:(NSString *)symbol size:(CGFloat)size label:(NSString *)label target:(id)target action:(SEL)action {
  MVSymbolButton *button = MVMadeButton(MVSymbolButton.class, @"", target, action);
  button.identifier = name;
  button.bordered = NO;
  button.imagePosition = NSImageOnly;
  button.toolTip = MVWord(label);
  button.accessibilityLabel = button.toolTip;
  button->_size = size;
  [button paint:symbol color:MVInkColor()];
  [button setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  return button;
}

- (void)paint:(NSString *)symbol color:(NSColor *)color {
  _symbol = [symbol copy];
  _color = color;
  [self.effectiveAppearance performAsCurrentDrawingAppearance:^{
    self.image = MVSymbol(symbol, color, self->_size, NSFontWeightMedium);
  }];
}

/// Its ink is the look's own, and a look that changes draws it again.
- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  if (_symbol) [self paint:_symbol color:_color];
}

- (void)setEnabled:(BOOL)enabled {
  super.enabled = enabled;
  self.alphaValue = enabled ? 1 : 0.4;
}

- (void)setBusy:(BOOL)busy {
  if (busy == _busy) return;
  _busy = busy;
  if (busy && !_spinner) {
    _spinner = [NSProgressIndicator new];
    _spinner.style = NSProgressIndicatorStyleSpinning;
    _spinner.controlSize = NSControlSizeSmall;
    _spinner.displayedWhenStopped = NO;
    _spinner.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:_spinner];
    [NSLayoutConstraint activateConstraints:@[[_spinner.centerXAnchor constraintEqualToAnchor:self.centerXAnchor], [_spinner.centerYAnchor constraintEqualToAnchor:self.centerYAnchor]]];
  }
  self.enabled = !busy;
  // held, it is not dimmed: the spinner is what it says
  if (busy) self.alphaValue = 1;
  self.imagePosition = busy ? NSNoImage : NSImageOnly;
  // hidden when not busy: stopped, it still stood over the symbol and took the click meant for it
  _spinner.hidden = !busy;
  if (busy) [_spinner startAnimation:nil];
  else [_spinner stopAnimation:nil];
}

- (NSSize)intrinsicContentSize {
  return NSMakeSize(kSymbolSide, kSymbolSide);
}

@end

/// The system's search field, with its mark, its button that empties it and Esc that does, and a search field to
/// VoiceOver; beside it the scope of what failed, the accessory bar's toggle with its mark and how many, on while it
/// narrows the list.
@implementation MVFilterField {
  NSSearchField *_field;
  NSButton *_chip;
  NSProgressIndicator *_spinner;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _field = [NSSearchField new];
    _field.identifier = @"networkFilter";
    _field.placeholderString = MVWord(@"Filter");
    _field.accessibilityLabel = _field.toolTip = MVWord(@"Filter by address, method or status");
    // the list narrows as each word is typed, and the parent is asked past it once typing stops
    _field.sendsSearchStringImmediately = YES;
    _field.target = self;
    _field.action = @selector(changed:);
    _chip = [NSButton buttonWithTitle:MVWord(@"Failed") image:MVSymbol(@"exclamationmark.triangle.fill", MVRed(), 10, NSFontWeightSemibold) target:self action:@selector(scoped:)];
    _chip.identifier = @"networkFailed";
    _chip.buttonType = NSButtonTypePushOnPushOff;
    _chip.bezelStyle = NSBezelStyleAccessoryBar;
    _chip.imagePosition = NSImageLeading;
    _chip.toolTip = MVWord(@"Shows only the requests that failed");
    _chip.hidden = YES;
    [_chip setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    _spinner = [NSProgressIndicator new];
    _spinner.style = NSProgressIndicatorStyleSpinning;
    _spinner.controlSize = NSControlSizeSmall;
    _spinner.displayedWhenStopped = NO;
    _spinner.hidden = YES;
    _spinner.identifier = @"networkSearching";
    _spinner.toolTip = _spinner.accessibilityLabel = MVWord(@"Searching the whole capture");
    NSStackView *row = [NSStackView stackViewWithViews:@[_field, _chip]];
    row.spacing = 6;
    row.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:row];
    [self addSubview:_spinner];
    [NSLayoutConstraint activateConstraints:@[
      [row.topAnchor constraintEqualToAnchor:self.topAnchor],
      [row.bottomAnchor constraintEqualToAnchor:self.bottomAnchor],
      [row.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [row.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
    ]];
  }
  return self;
}

/// The spinner where the field draws its mark, as the field measures it.
- (void)layout {
  [super layout];
  NSRect mark = [self convertRect:[(NSSearchFieldCell *)_field.cell searchButtonRectForBounds:_field.bounds] fromView:_field];
  _spinner.frame = NSMakeRect(round(NSMidX(mark) - 7), round(NSMidY(mark) - 7), 14, 14);
}

- (NSString *)words {
  return [_field.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
}

- (void)setWords:(NSString *)words {
  _field.stringValue = words;
  [self changed:nil];
}

- (BOOL)failedOnly {
  return _chip.state == NSControlStateValueOn;
}

- (void)setFailedOnly:(BOOL)failedOnly {
  _chip.state = failedOnly ? NSControlStateValueOn : NSControlStateValueOff;
  [self changed:nil];
}

/// How many failed, of all that are listed: with none, and the scope off, it stays out of the way.
- (void)setFailed:(NSUInteger)failed {
  _failed = failed;
  _chip.title = [NSString stringWithFormat:@"%@  %@", MVWord(@"Failed"), MVCount(failed)];
  // to VoiceOver its name, and then how many
  _chip.accessibilityLabel = [NSString stringWithFormat:@"%@, %@", MVWord(@"Failed"), MVCount(failed)];
  _chip.hidden = failed == 0 && !self.failedOnly;
}

- (void)focus {
  [self.window makeFirstResponder:_field];
}

- (void)setSearching:(BOOL)searching {
  if (searching == _searching) return;
  _searching = searching;
  // the field's own mark gives way to the spinner, in its place
  ((NSSearchFieldCell *)_field.cell).searchButtonCell.transparent = searching;
  _field.needsDisplay = YES;
  _spinner.hidden = !searching;
  if (searching) [_spinner startAnimation:nil];
  else [_spinner stopAnimation:nil];
}

- (BOOL)enabled {
  return _field.enabled;
}

- (void)setEnabled:(BOOL)enabled {
  _field.enabled = _chip.enabled = enabled;
}

- (void)clear {
  _field.stringValue = @"";
  _chip.state = NSControlStateValueOff;
  [self changed:nil];
}

- (void)setLooksInside:(BOOL)looksInside {
  if (looksInside == _looksInside) return;
  _looksInside = looksInside;
  _field.accessibilityLabel = _field.toolTip = MVWord(looksInside ? @"Filter by address, method, status, headers or body" : @"Filter by address, method or status");
  _spinner.toolTip = _spinner.accessibilityLabel = MVWord(looksInside ? @"Searching headers and bodies" : @"Searching the whole capture");
}

- (void)scoped:(id)sender {
  [self changed:nil];
}

- (void)changed:(id)sender {
  if (self.onChange) self.onChange();
}

@end
