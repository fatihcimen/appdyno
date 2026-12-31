// The one place a device's state is read: a capsule in the toolbar, with a symbol and words for whatever is happening and
// a bar along its foot while a measure runs. The line decides what is said, and the capsule shows it.
#import "WindowParts.h"
#import "Words.h"

static const double kHigh = 28, kMark = 12, kDotMark = 8, kBar = 2, kStepSeconds = 0.15, kWordsSeconds = 0.15, kNoteSeconds = 4, kWidest = MVCapsuleWidest, kInset = 12, kInsetTight = 8, kTurnGrows = 1.4;

@interface MVStatusLine ()
/// The note it says now, whole, capitalised; nil where it says none.
- (nullable NSString *)wholeNote;
/// What it says in fewer words, for a bar with little room: without the stream's numbers, or what its symbol says.
- (NSString *)briefValue;
/// It waits for its picture alone, which a wheel or a card over the device says already.
- (BOOL)awaitsPicture;
/// Where the pointer rests: the note whole, and of a wait what it waits for alone, as the capsule says it waits.
- (nullable NSString *)tipNote;
@end

@implementation MVStatusLine {
  NSString *_note;
}

- (void)say:(NSString *)note {
  _note = note;
  if (self.onChange) self.onChange();
  __weak MVStatusLine *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kNoteSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [weak clear:note];
  });
}

- (void)clear:(NSString *)note {
  if (_note != note) return;
  _note = nil;
  if (self.onChange) self.onChange();
}

- (NSString *)liveWords {
  NSMutableArray<NSString *> *parts = [NSMutableArray arrayWithObject:self.state ?: @"Connecting"];
  // the mirror's own rate, which an app's frames in the Performance pane need not match
  if (self.rate > 0) [parts addObject:[NSString stringWithFormat:@"Mirror %.0f fps", self.rate]];
  if (self.link.length) [parts addObject:self.link];
  return [parts componentsJoinedByString:@" · "];
}

- (NSString *)mainWords {
  if (self.failing) return self.failing;
  // a person asked for, above a recording or an agent at work: what holds the device up. What for is the banner's, and
  // whole where the pointer rests, as a reason of any length ran past the capsule
  if (self.waitsFor) return @"Waits for you";
  if (!self.live) return self.state ?: @"Connecting";
  if (self.measuring) return self.measuring;
  // of what: a flow is recorded beside a movie of the screen, and with the Inspector closed nothing else says so
  if (self.recording) return @"Recording screen";
  if (self.flow) return @"Recording flow";
  if (self.taken) return @"You have the device";
  if (self.tool) return self.client.length ? [NSString stringWithFormat:@"%@ driving", self.client] : @"AI client driving";
  return self.liveWords;
}

/// A source's note as the capsule says it: its words before the first colon or comma, capitalised, where the whole
/// sentence ran past the capsule at the narrow window. The whole is the tooltip's.
static NSString *shortNote(NSString *note) {
  NSRange cut = [note rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@":,(;"]];
  NSString *head = cut.location == NSNotFound ? note : [note substringToIndex:cut.location];
  return MVCapitalized(MVWord([head stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]));
}

- (nullable NSString *)wholeNote {
  // in the window's language, as its short words are
  if (_note) return MVCapitalized(MVSentence(_note));
  return self.waitsFor && !self.failing ? MVFormat(@"Waits for you: %@", @[self.waitsFor]) : nil;
}

- (nullable NSString *)tipNote {
  if (_note || !self.waitsFor || self.failing) return self.wholeNote;
  return MVCapitalized(self.waitsFor);
}

- (NSString *)stringValue {
  if (self.over) return self.over;
  if (_note) return shortNote(_note);
  NSString *main = self.mainWords;
  if (self.failing) return main;
  NSString *beside = self.pairing ?: (self.live ? self.input : nil);
  return beside ? [NSString stringWithFormat:@"%@ · %@", main, beside] : main;
}

- (NSString *)briefValue {
  if (self.over || _note || self.failing || self.waitsFor || !self.live || self.measuring) return self.stringValue;
  if (self.recording || self.flow) return @"Recording";
  if (self.taken) return self.stringValue;
  // the agent's symbol stands before its name
  if (self.tool) return self.client.length ? self.client : self.stringValue;
  return self.pairing ?: self.input      ?
                     : self.state.length ? self.state
                                         : self.stringValue;
}

- (BOOL)awaitsPicture {
  return !_note && !self.live && self.tone == MVToneBusy;
}

- (MVTone)tone {
  if (self.over) return MVToneDrop;
  if (self.failing) return MVToneFailed;
  if (self.waitsFor) return MVToneYou;
  if (self.recording || self.flow) return MVToneBad;
  if (self.stuck) return MVToneNeedsYou;
  if (!self.live || self.measuring) return MVToneBusy;
  if (self.taken) return MVToneYours;
  return self.tool ? MVToneAgent : MVToneLive;
}

@end

/// A state is never a colour alone: each has its symbol, and the capsule has its words.
NSString *MVToneSymbol(MVTone tone) {
  switch (tone) {
    case MVToneLive:
      return @"circle.fill";
    case MVToneBusy:
      return @"arrow.triangle.2.circlepath";
    case MVToneNeedsYou:
      return @"exclamationmark.triangle.fill";
    case MVToneAgent:
      return @"sparkles";
    case MVToneBad:
      return @"record.circle";
    case MVToneFailed:
      return @"exclamationmark.octagon.fill";
    case MVToneYou:
      return @"hand.raised.fill";
    case MVToneYours:
      return @"person.fill";
    case MVToneDrop:
      return @"arrow.down.circle.fill";
  }
}

NSColor *MVToneColor(MVTone tone) {
  switch (tone) {
    case MVToneLive:
      return MVGreen();
    case MVToneBusy:
      return MVInkColor();
    case MVToneNeedsYou:
      return MVOrange();
    case MVToneAgent:
      return MVAgent();
    case MVToneBad:
      return MVRed();
    // apart from a recording's red: no hue of the palette stands clear of the ring's red, orange, purple and accent at
    // once, and orange is the hub's own for a device that stopped
    case MVToneFailed:
    case MVToneYou:
      return MVOrange();
    case MVToneYours:
    case MVToneDrop:
      return MVAccent();
  }
}

/// The words by the room they take: a number of one digit as wide as one of two. A rate that fell under 10 and came back
/// moved a button of the bar out of its overflow and in again.
static NSString *roomOf(NSString *words) {
  return [words stringByReplacingOccurrencesOfString:@"(?<!\\d)\\d(?!\\d)" withString:@"00" options:NSRegularExpressionSearch range:NSMakeRange(0, words.length)];
}

@implementation MVCapsule {
  MVInk *_mark;
  NSTextField *_words;
  NSStackView *_row;
  CALayer *_bar;
  double _part;
  MVTone _tone;
  NSString *_symbol;
  BOOL _shown;
  /// Never shown: the words at the room they take, measured as the field that shows them is.
  NSTextField *_measure;
  /// All it has to say, and the same in fewer words.
  NSString *_whole, *_brief;
  NSLayoutConstraint *_start, *_end;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.bordered = NO;
    self.title = @"";
    self.identifier = @"status";
    self.wantsLayer = YES;
    _mark = [[MVInk alloc] initWithSymbol:MVToneSymbol(MVToneBusy) color:MVToneColor(MVToneBusy) size:kMark];
    _words = MVContentText(@"", MVStyleCallout);
    _measure = MVContentText(@"", MVStyleCallout);
    // each digit as wide as another, as the panes' numbers are
    _words.font = _measure.font = [NSFont monospacedDigitSystemFontOfSize:_words.font.pointSize weight:NSFontWeightRegular];
    _words.wantsLayer = YES;
    // a note longer than the capsule is cut at its end, whole in the tooltip: it stood over the bar's every control
    _words.lineBreakMode = NSLineBreakByTruncatingTail;
    [_words setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    _row = [NSStackView stackViewWithViews:@[_mark, _words]];
    _row.spacing = 6;
    _row.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:_row];
    [NSLayoutConstraint activateConstraints:@[
      [self.heightAnchor constraintEqualToConstant:kHigh],
      [_mark.widthAnchor constraintEqualToConstant:kMark + 2],
      [_row.centerXAnchor constraintEqualToAnchor:self.centerXAnchor],
      [_row.centerYAnchor constraintEqualToAnchor:self.centerYAnchor],
      _start = [_row.leadingAnchor constraintGreaterThanOrEqualToAnchor:self.leadingAnchor
                                                               constant:kInset],
      _end = [_row.trailingAnchor constraintLessThanOrEqualToAnchor:self.trailingAnchor
                                                           constant:-kInset],
    ]];
    _most = CGFLOAT_MAX;
    _whole = _brief = @"";
    _bar = [CALayer layer];
    _bar.anchorPoint = CGPointZero;
    [self.layer addSublayer:_bar];
  }
  return self;
}

/// The room words take in it, whatever their numbers read.
- (double)wideFor:(NSString *)words {
  _measure.stringValue = roomOf(words);
  return (_mark.hidden ? 0 : kMark + 2 + _row.spacing) + ceil(_measure.intrinsicContentSize.width) + 2 * kInset;
}

/// No more than a bar can spare a note, whose end is cut.
- (NSSize)intrinsicContentSize {
  double stands = _needs <= _most ? _needs : MIN(_briefNeeds, MAX(_most, _least));
  return NSMakeSize(_words.hidden ? MVCapsuleLeast : MIN(stands, kWidest), kHigh);
}

- (void)setMost:(double)most {
  if (most == _most) return;
  _most = most;
  [self fitWords];
}

- (void)setLeast:(double)least {
  if (least == _least) return;
  _least = least;
  [self fitWords];
}

/// All its words, where it may stand so wide; else the fewer, or its symbol alone where the device is only live.
- (void)fitWords {
  BOOL cut = _needs > _most;
  NSString *words = cut ? _brief : _whole;
  if (![words isEqual:_words.stringValue]) _words.stringValue = words;
  _words.hidden = cut && _calm && _briefNeeds > MAX(_most, _least);
  // where the room is short its ends are too: a word a letter longer in one language kept a control out of the bar
  _start.constant = cut ? kInsetTight : kInset;
  _end.constant = -_start.constant;
  [self invalidateIntrinsicContentSize];
}

/// What the line says, in the window's language. A client's name, and what a note names, such as an app or an element,
/// keep their words. The line joins its own with ` · `, and each is a sentence: a sentence keeps the parts it was sent
/// joined as they came.
static NSString *saidOf(NSString *value) {
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSString *part in [value componentsSeparatedByString:@" · "]) [said addObject:MVSentence(part)];
  return [said componentsJoinedByString:@" · "];
}

- (void)setProgress:(double)part {
  _part = part;
  [CATransaction begin];
  // a linear step for each sample, or at once for a person who asked for less motion
  [CATransaction setAnimationDuration:kStepSeconds];
  [CATransaction setAnimationTimingFunction:[CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionLinear]];
  [CATransaction setDisableActions:!MVMoves()];
  _bar.hidden = part <= 0;
  [self placeBar];
  [CATransaction commit];
  [self paintBar];
}

/// Along the foot, inside the round ends.
- (void)placeBar {
  NSRect all = NSInsetRect(self.bounds, kInset, 0);
  double foot = self.flipped ? NSMaxY(all) - kBar : 0;
  _bar.frame = [self convertRectToLayer:NSMakeRect(NSMinX(all), foot, NSWidth(all) * MIN(MAX(_part, 0), 1), kBar)];
}

- (void)layout {
  [super layout];
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  [self placeBar];
  [CATransaction commit];
}

/// The bar in the capsule's look, as it shows and as the look changes: a layer keeps the colour it was given.
- (void)paintBar {
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _bar.backgroundColor = MVColorIn(self, MVAccent()).CGColor;
  [CATransaction commit];
}

- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  [self paintBar];
}

- (void)show:(MVStatusLine *)line {
  NSString *words = saidOf(line.stringValue);
  MVTone tone = line.tone;
  // what holds the device up, where it says: a lock, a moon, a cable
  NSString *symbol = tone == MVToneNeedsYou && line.need ? MVNeedSymbol(line.need) : MVToneSymbol(tone);
  BOOL turned = _shown && tone != _tone;
  _calm = tone == MVToneLive && !line.input && !line.pairing;
  if (!_shown || tone != _tone || ![symbol isEqual:_symbol]) {
    _mark.size = tone == MVToneLive ? kDotMark : kMark;
    [_mark paint:symbol color:MVToneColor(tone)];
    _tone = tone;
    _symbol = symbol;
  }
  // a wheel turns where the picture is to come, and is the louder of the two: here the same is said in quiet words, with
  // no turning arrows of its own beside them
  _mark.hidden = line.awaitsPicture;
  _words.textColor = line.awaitsPicture ? MVQuietColor() : MVInkColor();
  if (turned) MVPulse(_mark, kTurnGrows);
  if ([words isEqual:_whole]) return [self setProgress:line.progress];
  // a state that changed crosses over, and a reading that changed is a number, once a second, and only changes
  if (turned) MVCrossfade(_words.layer, @"words", kWordsSeconds);
  _whole = words;
  _brief = saidOf(line.briefValue);
  _needs = [self wideFor:_whole];
  _briefNeeds = MIN([self wideFor:_brief] - 2 * (kInset - kInsetTight), _needs);
  [self fitWords];
  _shown = YES;
  // a note is said short, and whole where the pointer rests and to VoiceOver
  self.toolTip = line.tipNote ?: words;
  self.accessibilityLabel = line.wholeNote ?: words;
  [self setProgress:line.progress];
}

- (NSString *)words {
  return _words.stringValue;
}

@end
