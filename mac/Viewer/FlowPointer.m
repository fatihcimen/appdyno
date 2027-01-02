// What is under the pointer while the Flow pane records or is looked at: the element's words, what it is, what a click there
// does as a person chose it, and its contrast.
#import "FlowPane.h"
#import "Place.h"
#import "Words.h"

/// The Inspector's width less what its pane and the card leave at the sides, until the pane is laid out.
static const CGFloat kCardWords = 264;
/// What the card leaves at both sides of its words.
static const CGFloat kCardSides = 24;

/// What a click does, by the place chosen in its menu; nil: it touches the device.
static NSString *clickNamed(NSInteger at) {
  return at == 1 ? @"copy" : at == 2 ? @"assert"
                                     : nil;
}

/// What an element is, by the role a tool reads it as, in a person's words.
static NSString *roleWords(NSString *role) {
  NSDictionary *words = @{@"button": @"Button", @"link": @"Link", @"switch": @"Switch", @"checkbox": @"Checkbox", @"radio": @"Radio button", @"textField": @"Text field", @"cell": @"Cell", @"slider": @"Slider", @"tab": @"Tab", @"image": @"Image", @"heading": @"Heading", @"text": @"Text"};
  return MVWord(words[role] ?: @"Element");
}

@implementation MVFlowPointer {
  NSTextField *_what, *_kind, *_does, *_contrast;
  NSPopUpButton *_choice;
  NSInteger _clickChosen;
  /// The element under the pointer as the parent last said it.
  NSDictionary *_element;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _what = MVText(@"", MVStyleStrong);
    _what.lineBreakMode = NSLineBreakByTruncatingTail;
    _kind = MVPaneNote(@"");
    _kind.lineBreakMode = NSLineBreakByTruncatingMiddle;
    // what a click does names the element, whose words may be long: said whole, on a second line where it needs one
    _does = MVPaneNote(@"");
    _does.maximumNumberOfLines = 0;
    _does.preferredMaxLayoutWidth = kCardWords;
    _contrast = MVPaneNote(@"");
    _contrast.maximumNumberOfLines = 0;
    _contrast.preferredMaxLayoutWidth = kCardWords;
    // what is under the pointer is the app's: each is said by what sets it
    for (NSTextField *said in @[_what, _kind, _does, _contrast]) MVHoldContent(said);
    NSStackView *card = MVPaneStack(@[_what, _kind, _does, _contrast], 3);
    // as wide as the column, whatever its words
    [card setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    // named, and each choice in whole words: three segments under two others said neither what they choose nor for what
    _choice = [MVTitlesPopUp new];
    _choice.identifier = @"clickDoes";
    for (NSString *says in @[@"Tap", @"Copy How to Find It", @"Check It Is There"]) {
      [_choice addItemWithTitle:MVWord(says)];
      _choice.lastItem.identifier = [NSString stringWithFormat:@"clickDoes:%ld", (long)_choice.numberOfItems - 1];
    }
    _choice.accessibilityLabel = MVWord(@"What a click on the device does");
    _choice.target = self;
    _choice.action = @selector(chosen:);
    // it takes the row past its name
    [_choice setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSTextField *named = MVText(MVWord(@"A click will"), MVStyleBody);
    [named setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    NSStackView *row = [NSStackView stackViewWithViews:@[named, _choice]];
    row.spacing = 8;
    // a pass after the pane, its room kept: a pop-up is laid out for 3.6 ms, and a recording's pane comes with its steps
    _clicks = MVPlaceColumn(@[row], 0);
    [_clicks.heightAnchor constraintGreaterThanOrEqualToConstant:_choice.intrinsicContentSize.height].active = YES;
    MVPlaceLater(_clicks, 0);
    NSView *plate = MVCardInset(card, 8, 12);
    self.orientation = NSUserInterfaceLayoutOrientationVertical;
    self.alignment = NSLayoutAttributeWidth;
    self.spacing = 6;
    // each takes the column's width, the heading too, which else keeps to its words' and stands at the column's end
    for (NSView *part in @[MVPaneHeading(@"Under the pointer"), plate]) {
      [part setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
      [self addArrangedSubview:part];
    }
    [plate.widthAnchor constraintEqualToAnchor:self.widthAnchor].active = YES;
    [self show:@{}];
  }
  return self;
}

- (nullable NSString *)does {
  return clickNamed(_clickChosen);
}

- (void)chosen:(id)sender {
  [self choose:clickNamed(_choice.indexOfSelectedItem) ?: @""];
}

- (void)choose:(NSString *)does {
  _clickChosen = [does isEqual:@"copy"] ? 1 : [does isEqual:@"assert"] ? 2
                                                                       : 0;
  [_choice selectItemAtIndex:_clickChosen];
  [self show:_element ?: @{}];
  if (self.onChoose) self.onChoose();
}

- (NSString *)shown {
  return [NSString stringWithFormat:@"%@ | %@ | %@ | %@", _what.stringValue, _kind.stringValue, _does.stringValue, _contrast.stringValue];
}

- (void)wrapAt:(CGFloat)wide {
  for (NSTextField *said in @[_does, _contrast])
    if (said.preferredMaxLayoutWidth != wide - kCardSides) said.preferredMaxLayoutWidth = wide - kCardSides;
}

- (void)show:(NSDictionary *)m {
  _element = m;
  NSString *role = [m[@"role"] description], *label = [m[@"label"] description], *id = [m[@"id"] description];
  BOOL named = role != nil, any = m[@"tap"] != nil;
  // its words and id are the app's, as a tool reads them: only what it is and what a click does are said
  NSString *name = label.length ? label : id ?
                                             : (named ? roleWords(role) : @"");
  _what.stringValue = named ? (label.length ? label : id ?
                                                         : MVWord(@"with no words"))
                            : MVWord(any ? @"Nothing named here" : @"Nothing yet");
  // a place nothing names is said by what a click there does alone
  _kind.stringValue = named ? (id && label.length ? [NSString stringWithFormat:@"%@ · %@", roleWords(role), id] : roleWords(role)) : any ? @""
                                                                                                                                         : MVWord(@"Move the pointer over the device.");
  _kind.hidden = !_kind.stringValue.length;
  NSString *does = @"";
  if (_clickChosen == 0) does = named ? MVFormat(@"A click taps “%@”", @[name]) : MVWord(@"A click taps this point of the screen");
  if (_clickChosen == 1) does = named ? MVFormat(@"A click copies how to find “%@”", @[name]) : MVWord(@"Nothing here to copy");
  if (_clickChosen == 2) does = named ? MVFormat(@"A click adds a check that “%@” shows", @[name]) : MVWord(@"Nothing here to check");
  _does.stringValue = any ? does : @"";
  _does.hidden = !any;
  NSArray *issues = [m[@"contrast"] isKindOfClass:NSArray.class] ? m[@"contrast"] : @[];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSString *issue in issues) [said addObject:MVFindingWords(issue)];
  NSString *contrast = m[@"contrastNote"] ? MVCapitalized(MVSentence(m[@"contrastNote"])) : MVWord(@"No contrast issue");
  if (said.count) contrast = [said componentsJoinedByString:@"\n"];
  _contrast.stringValue = named ? contrast : @"";
  _contrast.hidden = !named;
  _contrast.textColor = issues.count ? MVOrange() : MVQuietColor();
}

@end
