// The Logs pane: the log of the app in front as `logs` reads it, as it comes, and the app's crash reports as `crashes`
// gives them. The parent reads only while the pane shows and is not paused; Clear empties this view, never the device's log.
#import "LogPane.h"
#import "Words.h"

enum { kKeep = 2000,
       kSpare = 500,
       kLevelCount = 5,
       kInfo = 2 };
/// The widest the card's wait stands: its words wrap under that.
static const double kWaitWide = 240;

/// The levels a person chooses from, by what `logs` takes and what a person reads, and the letter a line of each wears.
static NSString *const kLevels[kLevelCount][3] = {{@"verbose", @"Verbose", @"V"}, {@"debug", @"Debug", @"D"}, {@"info", @"Info", @"I"}, {@"warn", @"Warnings", @"W"}, {@"error", @"Errors", @"E"}};

@implementation MVLogPane

@synthesize onSend = _onSend, watching = _watching, head = _head;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _lines = [NSMutableArray array];
    _shown = [NSMutableArray array];
    _made = [NSMutableArray array];
    _hits = [NSMutableArray array];
    _held = [NSMutableArray array];
    // capsules as Flows has them, which hold their strength in a window behind others, as a segmented control does not
    _sections = @[(MVAccentButton *)MVPlaceButton(@"Log", @"logShowLog", self, @selector(sectionChosen:)), (MVAccentButton *)MVPlaceButton(@"Crashes", @"logShowCrashes", self, @selector(sectionChosen:))];
    _sections[1].tag = 1;
    NSStackView *sections = MVPaneRow(_sections);
    _logPart = [self logPart];
    _crashPart = [self crashPart];
    // no Refresh: the log comes as it is written, and a pause holds it
    _head = [[MVPaneHead alloc] initSaying:@"The app's log" refresh:nil target:nil action:nil];
    MVPaneFill(self, @[_head, sections, _logPart, _crashPart], 10);
    [self showSection:NO];
    // the card says what it waits for before the parent's first word, which a slow device keeps for seconds
    [self showEmpty];
  }
  return self;
}

- (NSView *)logPart {
  _level = [NSPopUpButton new];
  for (int i = 0; i < kLevelCount; i++) [_level addItemWithTitle:MVWord(kLevels[i][1])];
  [_level selectItemAtIndex:kInfo];
  _level.identifier = @"logLevel";
  _level.accessibilityLabel = MVWord(@"Lowest level shown");
  _level.target = self;
  _level.action = @selector(levelChosen:);
  [_level setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  _search = [NSSearchField new];
  _search.identifier = @"logSearch";
  _search.placeholderString = MVWord(@"Search");
  _search.accessibilityLabel = MVWord(@"Search the log");
  _search.target = self;
  _search.action = @selector(searched:);
  _found = MVPaneNote(@"");
  _found.identifier = @"logFound";
  _found.hidden = YES;
  [_found setContentCompressionResistancePriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
  // symbols on the line of what the pane follows, as a Mac's own log windows have them: the log keeps the room
  _pause = [MVSymbolButton buttonNamed:@"logPause" symbol:@"pause.fill" size:13 label:@"Pause" target:self action:@selector(pause:)];
  _copy = [MVSymbolButton buttonNamed:@"logCopy" symbol:@"doc.on.doc" size:13 label:@"Copy" target:self action:@selector(copyLines:)];
  _copy.toolTip = MVWord(@"Copies the lines chosen, or all that show");
  MVSymbolButton *clear = [MVSymbolButton buttonNamed:@"logClear" symbol:@"trash" size:13 label:@"Clear" target:self action:@selector(clear:)];
  clear.toolTip = MVWord(@"Empties this view: the device keeps its log");
  NSStackView *buttons = [NSStackView stackViewWithViews:@[_pause, _copy, clear]];
  buttons.spacing = 10;
  _buttons = buttons;
  // the search the pane's width, then the level and what acts on the log on one line: at the Inspector's width the
  // three on one line left the search too narrow for its own word. A view of its own, as the card is, not a stack: a
  // stack hidden and shown again in the column came back at times at its least width, against the column's end
  NSView *find = [NSView new];
  for (NSView *view in @[_search, _found, _level, buttons]) {
    view.translatesAutoresizingMaskIntoConstraints = NO;
    [find addSubview:view];
  }
  [NSLayoutConstraint activateConstraints:@[
    [_search.topAnchor constraintEqualToAnchor:find.topAnchor],
    [_search.leadingAnchor constraintEqualToAnchor:find.leadingAnchor],
    // how many it found, at the search's end, as a Mac's Find bar counts them
    [_found.centerYAnchor constraintEqualToAnchor:_search.centerYAnchor],
    [_found.trailingAnchor constraintEqualToAnchor:find.trailingAnchor],
    [_search.trailingAnchor constraintEqualToAnchor:_found.leadingAnchor
                                           constant:-6],
    [_level.topAnchor constraintEqualToAnchor:_search.bottomAnchor
                                     constant:8],
    [_level.leadingAnchor constraintEqualToAnchor:find.leadingAnchor],
    [_level.bottomAnchor constraintEqualToAnchor:find.bottomAnchor],
    [buttons.centerYAnchor constraintEqualToAnchor:_level.centerYAnchor],
    [buttons.trailingAnchor constraintEqualToAnchor:find.trailingAnchor],
    [buttons.leadingAnchor constraintGreaterThanOrEqualToAnchor:_level.trailingAnchor
                                                       constant:8],
  ]];
  _find = find;
  NSView *card;
  _text = MVReadText(@"logText", @"The app's log", &card);
  _logCard = card;
  _empty = MVPaneNote(@"");
  _empty.alignment = NSTextAlignmentCenter;
  _waiting = MVNewWait(MVStyleSub, kWaitWide);
  for (NSView *note in @[_empty, _waiting]) {
    note.translatesAutoresizingMaskIntoConstraints = NO;
    [card addSubview:note];
    [NSLayoutConstraint activateConstraints:@[
      [note.centerXAnchor constraintEqualToAnchor:card.centerXAnchor],
      [note.centerYAnchor constraintEqualToAnchor:card.centerYAnchor],
      [note.widthAnchor constraintLessThanOrEqualToAnchor:card.widthAnchor
                                                 constant:-24],
    ]];
  }
  // what takes the room where no log comes, as the log's card does where one does
  _slack = [NSView new];
  _slack.hidden = YES;
  [_slack setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  NSStackView *part = MVPaneStack(@[find, card, _slack], 8);
  [card setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  return part;
}

/// What the parent reads: the log while the pane shows and runs, at the level chosen; told once for each change.
- (void)say {
  BOOL on = _watching && !_paused;
  NSString *level = kLevels[MAX(0, _level.indexOfSelectedItem)][0];
  NSString *now = on ? level : nil;
  if (now == _said || [now isEqual:_said]) return;
  // a pane never shown has nothing to stop
  BOOL told = _said != nil || on;
  _said = now;
  if (told) MVPaneWatch(self, @"logs", on, level);
}

- (void)setWatching:(BOOL)watching {
  _watching = watching;
  [self say];
}

- (void)sectionChosen:(NSButton *)sender {
  [self showSection:sender.tag == 1];
}

/// The log, or the crash reports, the first `crashes` lists open to its text.
- (void)showSection:(BOOL)crashes {
  for (MVAccentButton *section in _sections) {
    BOOL chosen = (section.tag == 1) == crashes;
    section.hue = chosen ? MVAccent() : nil;
    section.accessibilityValue = chosen ? MVWord(@"selected") : nil;
  }
  _logPart.hidden = crashes;
  _crashPart.hidden = !crashes;
  if (crashes && !_crashes.selected && _crashes.rows.count) [_crashes selectKey:_crashes.rows.firstObject.key];
}

- (void)levelChosen:(id)sender {
  [self say];
}

- (void)searched:(id)sender {
  [self render];
}

/// A pause holds what comes, and the parent stops reading; a resume shows what was held and reads on from there.
- (void)pause:(id)sender {
  _paused = !_paused;
  [_pause paint:_paused ? @"play.fill" : @"pause.fill" color:MVInkColor()];
  _pause.toolTip = _pause.accessibilityLabel = MVWord(_paused ? @"Resume" : @"Pause");
  if (!_paused) {
    NSArray *held = [_held copy];
    [_held removeAllObjects];
    [self append:held];
  }
  [self sayAbout];
  [self say];
}

/// This view only: the device's log is the device's, and nothing here asks it to clear.
- (void)clear:(id)sender {
  [self forget];
  [self render];
}

/// The whole lines a selection touches, else every line that shows.
- (void)copyLines:(id)sender {
  NSString *all = _text.string;
  NSRange chosen = _text.selectedRange;
  NSString *text = chosen.length ? [all substringWithRange:[all lineRangeForRange:chosen]] : all;
  if (!text.length) return;
  MVCopyText(text, MVPlaceBoard());
  MVSayCopied(_copy);
}

/// What it keeps of the lines goes, as the device's log is not asked to.
- (void)forget {
  for (NSMutableArray *kept in @[_lines, _made, _hits, _held]) [kept removeAllObjects];
}

/// How many times a line holds what is searched: the same reading as the marks in its text, in the Mac's language.
- (NSUInteger)hitsIn:(NSDictionary *)line {
  NSString *text = [line[@"text"] isKindOfClass:NSString.class] ? line[@"text"] : @"";
  return MVFoundIn(text, _search.stringValue);
}

/// A line as it reads: its time, quiet, and the letter of its level, then its words, wrapped under themselves; a
/// warning and an error in their colours, their letter in bold, so that the level reads without its colour too.
- (NSAttributedString *)textOf:(NSDictionary *)line {
  static NSFont *font, *bold;
  if (!font) {
    font = [NSFont monospacedSystemFontOfSize:MVLogFontSize weight:NSFontWeightRegular];
    bold = [NSFont monospacedSystemFontOfSize:MVLogFontSize weight:NSFontWeightBold];
  }
  NSString *level = [line[@"level"] isKindOfClass:NSString.class] ? line[@"level"] : @"";
  NSString *letter = @" ";
  for (int i = 0; i < kLevelCount; i++)
    if ([level isEqual:kLevels[i][0]]) letter = kLevels[i][2];
  BOOL loud = [level isEqual:@"error"] || [level isEqual:@"warn"];
  NSColor *ink = [level isEqual:@"error"] ? MVRed() : [level isEqual:@"warn"] ? MVOrange()
                                                                              : MVInkColor();
  NSString *time = [line[@"at"] isKindOfClass:NSNumber.class] ? [MVLogClock() stringFromDate:[NSDate dateWithTimeIntervalSince1970:[line[@"at"] doubleValue] / 1000]] : nil;
  NSString *head = time ? [NSString stringWithFormat:@"%@ %@  ", time, letter] : [letter stringByAppendingString:@"  "];
  NSString *text = [line[@"text"] isKindOfClass:NSString.class] ? line[@"text"] : @"";
  NSMutableAttributedString *all = [[NSMutableAttributedString alloc] initWithString:[head stringByAppendingFormat:@"%@\n", text]
                                                                          attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: ink, NSParagraphStyleAttributeName: MVLogHanging()}];
  [all addAttribute:NSForegroundColorAttributeName value:MVQuietColor() range:NSMakeRange(0, head.length)];
  // logcat's lines of one time, process and tag come as one, a line each: they read as one message, as a wrapped one does
  NSRange first = [text rangeOfString:@"\n"];
  if (first.location != NSNotFound) [all addAttribute:NSParagraphStyleAttributeName value:MVLogContinued() range:NSMakeRange(head.length + NSMaxRange(first), all.length - head.length - NSMaxRange(first))];
  NSRange mark = NSMakeRange(head.length - 3, 1);
  [all addAttributes:@{NSForegroundColorAttributeName: loud ? ink : MVQuietColor(), NSFontAttributeName: loud ? bold : font} range:mark];
  MVMarkFound(all, head.length, _search.stringValue);
  return all;
}

/// An empty card says why: the app's first line is awaited, with a spinner, or the search holds no line of it. Beside
/// the search, how many times what it holds stands in the lines kept.
- (void)showEmpty {
  NSString *sought = _search.stringValue;
  NSUInteger hits = 0;
  for (NSNumber *one in _hits) hits += one.unsignedIntegerValue;
  _found.hidden = !sought.length || !_lines.count;
  _found.stringValue = !hits ? MVWord(@"No matches") : hits == 1 ? MVWord(@"1 match")
                                                                 : MVFormat(@"%@ matches", @[MVCount(hits)]);
  BOOL any = _text.textStorage.length > 0;
  BOOL waits = !any && !_lines.count;
  _waiting.words = waits ? MVWord(@"Waiting for the app's first line…") : @"";
  // its time from when the card began to wait, as every wait says it past 3 s
  if (waits && !_waiting.since) _waiting.since = [NSDate date];
  if (!waits) _waiting.since = nil;
  _waiting.hidden = !waits;
  _empty.hidden = any || !_lines.count;
  _empty.stringValue = sought.length ? MVFormat(@"No line holds “%@”", @[sought]) : @"";
}

/// The line that stands at the top of what shows, by its place in what is kept; none where the end of the log shows, as
/// one followed as it comes.
- (NSUInteger)lineAtTop {
  NSRect seen = _text.visibleRect;
  if (NSMaxY(seen) >= NSMaxY(_text.bounds) - MVLogFontSize) return NSNotFound;
  NSUInteger at = [_text characterIndexForInsertionAtPoint:NSMakePoint(NSMinX(seen), NSMinY(seen) + MVLogFontSize)], chars = 0;
  for (NSUInteger i = 0; i < _shown.count; i++) {
    chars += _shown[i].unsignedIntegerValue;
    if (chars > at) return i;
  }
  return NSNotFound;
}

/// That line at the top again, or the first after it that shows now: what a person read stays where they read it as
/// the search narrows the log or lets it all show again. None, or none after it, and the end shows.
- (void)showLineAtTop:(NSUInteger)line {
  [_text scrollToEndOfDocument:nil];
  NSUInteger chars = 0;
  for (NSUInteger i = 0; i < _shown.count; i++) {
    if (i >= line && _shown[i].unsignedIntegerValue) return [_text scrollRangeToVisible:NSMakeRange(chars, 0)];
    chars += _shown[i].unsignedIntegerValue;
  }
}

- (void)render {
  NSUInteger top = _text.textStorage.length ? [self lineAtTop] : NSNotFound;
  BOOL plain = !_search.stringValue.length;
  NSMutableAttributedString *all = [NSMutableAttributedString new];
  [_shown removeAllObjects];
  [_hits removeAllObjects];
  for (NSUInteger i = 0; i < _lines.count; i++) {
    NSUInteger before = all.length, hits = plain ? 0 : [self hitsIn:_lines[i]];
    if (plain || hits) {
      NSAttributedString *one = plain && _made[i] != NSNull.null ? _made[i] : [self textOf:_lines[i]];
      if (plain) _made[i] = one;
      [all appendAttributedString:one];
    }
    [_shown addObject:@(all.length - before)];
    [_hits addObject:@(hits)];
  }
  [_text.textStorage setAttributedString:all];
  if (top == NSNotFound) [_text scrollToEndOfDocument:nil];
  else [self showLineAtTop:top];
  [self showEmpty];
}

/// New lines at the end, followed there unless a person scrolled up to read; the oldest go past what is kept.
- (void)append:(NSArray *)lines {
  BOOL atEnd = NSMaxY(_text.visibleRect) >= NSMaxY(_text.bounds) - MVLogFontSize;
  NSMutableAttributedString *more = [NSMutableAttributedString new];
  for (NSDictionary *line in lines) {
    if (![line isKindOfClass:NSDictionary.class]) continue;
    [_lines addObject:line];
    NSUInteger before = more.length, hits = [self hitsIn:line];
    BOOL plain = !_search.stringValue.length;
    NSAttributedString *one = plain || hits ? [self textOf:line] : nil;
    if (one) [more appendAttributedString:one];
    [_made addObject:one && plain ? one : NSNull.null];
    [_shown addObject:@(more.length - before)];
    [_hits addObject:@(hits)];
  }
  // the oldest go from the text's start by the room each took there: the whole text made anew held a busy app's read
  // three times as long as another, past 100 ms on a busy Mac
  NSUInteger gone = _lines.count > kKeep + kSpare ? _lines.count - kKeep : 0, chars = 0;
  for (NSUInteger i = 0; i < gone; i++) chars += _shown[i].unsignedIntegerValue;
  [_lines removeObjectsInRange:NSMakeRange(0, gone)];
  [_shown removeObjectsInRange:NSMakeRange(0, gone)];
  [_made removeObjectsInRange:NSMakeRange(0, gone)];
  [_hits removeObjectsInRange:NSMakeRange(0, gone)];
  if (!more.length && !chars) return [self showEmpty];
  NSTextStorage *text = _text.textStorage;
  [text beginEditing];
  [text deleteCharactersInRange:NSMakeRange(0, chars)];
  [text appendAttributedString:more];
  [text endEditing];
  if (atEnd) [_text scrollToEndOfDocument:nil];
  [self showEmpty];
}

/// The parent's `logs`: lines as they come, a new start for another app or level, and what it cannot read.
- (void)show:(NSDictionary *)m {
  if ([m[@"reset"] boolValue]) {
    _app = [m[@"app"] isKindOfClass:NSString.class] ? m[@"app"] : nil;
    [self forget];
    [self render];
  }
  if ([m[@"note"] isKindOfClass:NSString.class]) {
    _note = m[@"note"];
    // a device that gives no log at all: its note alone, and what works on a log hidden, until another note comes
    BOOL none = [m[@"none"] boolValue];
    _find.hidden = _buttons.hidden = _logCard.hidden = none;
    _slack.hidden = !none;
  }
  NSArray *lines = [m[@"lines"] isKindOfClass:NSArray.class] ? m[@"lines"] : @[];
  if (_paused) [_held addObjectsFromArray:lines];
  else [self append:lines];
  [self sayAbout];
}

/// The head: paused; else whose log it is, as it comes, where a device says nothing of it; and what a device says of its
/// log, whole, in the band under.
- (void)sayAbout {
  // the app's name, and what a device says of its log, keep its words as they are
  BOOL follows = _app.length && !_note.length;
  [_head say:_paused ? MVWord(@"Paused") : follows ? MVFormat(@"The log of %@, as it comes", @[_app])
                                                   : MVWord(@"The app's log")];
  if (_note.length) [_head tell:MVSentence(_note) what:@"" tone:MVAnswerCaution];
  else [_head clear];
}

- (void)showCrashes:(NSDictionary *)m {
  [self listCrashes:m];
}

- (NSArray<MVRow *> *)crashRows {
  return _crashes.rows;
}

- (NSArray<NSString *> *)shownLines {
  NSMutableArray<NSString *> *shown = [NSMutableArray array];
  for (NSDictionary *line in _lines)
    if (!_search.stringValue.length || [self hitsIn:line]) [shown addObject:[line[@"text"] isKindOfClass:NSString.class] ? line[@"text"] : @""];
  return shown;
}

@end
