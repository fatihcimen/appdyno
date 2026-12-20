// The Logs pane: the log of the app in front as `logs` reads it, as it comes, and the app's crash reports as `crashes`
// gives them. The parent reads only while the pane shows and is not paused; Clear empties this view, never the device's log.
#import "LogPane.h"
#import "Choices.h"
#import "Words.h"

enum { kKeep = 2000,
       kSpare = 500,
       kInfo = 2,
       // the most lines made at once on the main thread: a search of one letter over 2,500 held it 150 ms
       kAtOnce = 300 };
/// The widest the card's wait stands: its words wrap under that.
static const double kWaitWide = 240;
/// How long a search is made before a spinner says so, in seconds: past a hitch.
static const double kSpinAfter = 0.1;

@implementation MVLogPane

@synthesize onSend = _onSend, watching = _watching, head = _head;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _lines = [NSMutableArray array];
    _shown = [NSMutableArray array];
    _made = [NSMutableArray array];
    _hits = [NSMutableArray array];
    _held = [NSMutableArray array];
    _later = [NSMutableArray array];
    _look = [[MVLogLook alloc] initWithSize:MVLogFontSize * MVPaneTextScale()];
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
    _text.font = _report.font = _look.font;
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(fontsChanged:) name:MVPaneFontsChanged object:nil];
  }
  return self;
}

/// The size Settings › Text chose: the log made again at it, off the main thread where it is long, as a search makes it;
/// what was read stays at the top. A line made at the size before is made anew.
- (void)fontsChanged:(NSNotification *)note {
  _look = [[MVLogLook alloc] initWithSize:MVLogFontSize * MVPaneTextScale()];
  // the log's lines carry their own font, made anew below: the crash report's text is plain
  _report.font = _look.font;
  for (NSUInteger i = 0; i < _made.count; i++) _made[i] = NSNull.null;
  [self render];
}

- (NSView *)logPart {
  _level = [NSPopUpButton new];
  for (int i = 0; i < MVLogLevelCount; i++) [_level addItemWithTitle:MVWord(MVLogLevels[i][1])];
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
  _searching = [NSProgressIndicator new];
  _searching.style = NSProgressIndicatorStyleSpinning;
  _searching.controlSize = NSControlSizeSmall;
  _searching.hidden = YES;
  _searching.identifier = @"logSearching";
  _searching.toolTip = _searching.accessibilityLabel = MVWord(@"Searching the log");
  // symbols on the line of what the pane follows, as a Mac's own log windows have them: the log keeps the room
  _pause = [MVSymbolButton buttonNamed:@"logPause" symbol:@"pause.fill" size:13 label:@"Pause" target:self action:@selector(pause:)];
  _copy = [MVSymbolButton buttonNamed:@"logCopy" symbol:@"doc.on.doc" size:13 label:@"Copy" target:self action:@selector(copyLines:)];
  MVSymbolButton *clear = [MVSymbolButton buttonNamed:@"logClear" symbol:@"trash" size:13 label:@"Clear View" target:self action:@selector(clear:)];
  clear.toolTip = MVWord(@"Empties this view: the device keeps its log");
  NSStackView *buttons = [NSStackView stackViewWithViews:@[_pause, _copy, clear]];
  buttons.spacing = 10;
  _buttons = buttons;
  // the search the pane's width, then the level and what acts on the log on one line: at the Inspector's width the
  // three on one line left the search too narrow for its own word. A view of its own, as the card is, not a stack: a
  // stack hidden and shown again in the column came back at times at its least width, against the column's end
  NSView *find = [NSView new];
  // the count, or the spinner in its place: a stack, which takes no room for the one hidden
  NSStackView *end = [NSStackView stackViewWithViews:@[_searching, _found]];
  for (NSView *view in @[_search, end, _level, buttons]) {
    view.translatesAutoresizingMaskIntoConstraints = NO;
    [find addSubview:view];
  }
  [NSLayoutConstraint activateConstraints:@[
    [_search.topAnchor constraintEqualToAnchor:find.topAnchor],
    [_search.leadingAnchor constraintEqualToAnchor:find.leadingAnchor],
    // how many it found, at the search's end, as a Mac's Find bar counts them
    [end.centerYAnchor constraintEqualToAnchor:_search.centerYAnchor],
    [end.trailingAnchor constraintEqualToAnchor:find.trailingAnchor],
    [_level.topAnchor constraintEqualToAnchor:_search.bottomAnchor
                                     constant:8],
    [_level.leadingAnchor constraintEqualToAnchor:find.leadingAnchor],
    [_level.bottomAnchor constraintEqualToAnchor:find.bottomAnchor],
    [buttons.centerYAnchor constraintEqualToAnchor:_level.centerYAnchor],
    [buttons.trailingAnchor constraintEqualToAnchor:find.trailingAnchor],
    [buttons.leadingAnchor constraintGreaterThanOrEqualToAnchor:_level.trailingAnchor
                                                       constant:8],
  ]];
  // the search to the end, or beside the count: a hidden count keeps its width, and held the search 63 points short
  _toEnd = [_search.trailingAnchor constraintEqualToAnchor:find.trailingAnchor];
  _beside = [_search.trailingAnchor constraintEqualToAnchor:end.leadingAnchor constant:-6];
  _toEnd.active = YES;
  _find = find;
  NSView *card;
  _text = MVReadText(@"logText", @"The app's log", &card);
  _logCard = card;
  [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(sayCopy) name:NSTextViewDidChangeSelectionNotification object:_text];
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
  NSString *level = MVLogLevels[MAX(0, _level.indexOfSelectedItem)][0];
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

/// What Copy would take now, in its name: the lines a selection touches, else each one that shows.
- (void)sayCopy {
  NSRange chosen = _text.selectedRange;
  NSUInteger lines = 0, at = 0;
  for (NSNumber *chars in _shown) {
    NSUInteger end = at + chars.unsignedIntegerValue;
    if (end > at && (!chosen.length || (at < NSMaxRange(chosen) && end > chosen.location))) lines++;
    at = end;
  }
  NSString *many = chosen.length ? @"Copy the %@ lines chosen" : @"Copy all %@ lines shown", *one = chosen.length ? @"Copy the line chosen" : @"Copy the one line shown";
  _copy.toolTip = _copy.accessibilityLabel = lines == 1 ? MVWord(one) : MVFormat(many, @[MVCount(lines)]);
  _copy.enabled = lines > 0;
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
  for (NSMutableArray *kept in @[_lines, _made, _hits, _held, _later]) [kept removeAllObjects];
  // a search under way was of what went
  _generation++;
  _making = NO;
  [self spin:NO];
}

/// An empty card says why: the app's first line is awaited, with a spinner, or the search holds no line of it. Beside
/// the search, how many times what it holds stands in the lines kept.
- (void)showEmpty {
  NSString *sought = _search.stringValue;
  NSUInteger hits = 0;
  for (NSNumber *one in _hits) hits += one.unsignedIntegerValue;
  _found.hidden = !sought.length || !_lines.count;
  [self placeSearch];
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
  [self sayCopy];
}

/// The line that stands at the top of what shows, by its place in what is kept; none where the end of the log shows, as
/// one followed as it comes.
- (NSUInteger)lineAtTop {
  NSRect seen = _text.visibleRect;
  if (NSMaxY(seen) >= NSMaxY(_text.bounds) - _look.size) return NSNotFound;
  NSUInteger at = [_text characterIndexForInsertionAtPoint:NSMakePoint(NSMinX(seen), NSMinY(seen) + _look.size)], chars = 0;
  for (NSUInteger i = 0; i < _shown.count; i++) {
    chars += _shown[i].unsignedIntegerValue;
    if (chars > at) return i;
  }
  return NSNotFound;
}

/// That line at the top again, or the first after it that shows now: what a person read stays where they read it as
/// the search narrows the log or lets it all show again. None, or none after it, and the end shows.
- (void)showLineAtTop:(NSUInteger)line {
  NSUInteger chars = 0;
  for (NSUInteger i = 0; i < _shown.count; i++) {
    if (i >= line && _shown[i].unsignedIntegerValue) return MVLogShowAtTop(_text, chars);
    chars += _shown[i].unsignedIntegerValue;
  }
  [_text scrollToEndOfDocument:nil];
}

/// The log made again under the search: a few hundred lines at once, more off the main thread, where a search of one
/// letter held it 150 ms. Only the newest making shows, and one past a hitch says so with a spinner at the search's end.
- (void)render {
  NSUInteger top = _text.textStorage.length ? [self lineAtTop] : NSNotFound;
  // what came while a making was under way joins the rest, the oldest past what is kept gone
  NSUInteger gone = [self takeLater];
  if (top != NSNotFound) top = top > gone ? top - gone : 0;
  NSArray *lines = [_lines copy], *made = [_made copy];
  NSString *sought = [_search.stringValue copy];
  MVLogLook *look = _look;
  NSUInteger generation = ++_generation;
  if (lines.count <= kAtOnce) return [self showMade:MVLogMake(lines, made, sought, look) top:top];
  _making = YES;
  __weak MVLogPane *weak = self;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    MVLogMade *done = MVLogMake(lines, made, sought, look);
    dispatch_async(dispatch_get_main_queue(), ^{
      MVLogPane *pane = weak;
      if (pane && generation == pane->_generation) [pane showMade:done top:top];
    });
  });
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kSpinAfter * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    MVLogPane *pane = weak;
    if (pane && generation == pane->_generation && pane->_making) [pane spin:YES];
  });
}

/// The log as it was made, the line read before at the top, and what came meanwhile after it.
- (void)showMade:(MVLogMade *)done top:(NSUInteger)top {
  _making = NO;
  [self spin:NO];
  [_shown setArray:done.shown];
  [_hits setArray:done.hits];
  [_made setArray:done.made];
  // the storage made aside taken whole: set into the one shown, its runs were copied on the main thread, ahead of those
  // that stood, and 2,500 lines held it half a second
  NSTextContentStorage *content = _text.textContentStorage;
  if (content) content.textStorage = done.text;
  else [_text.layoutManager replaceTextStorage:done.text];
  if (top == NSNotFound) [_text scrollToEndOfDocument:nil];
  else [self showLineAtTop:top];
  NSArray *later = [_later copy];
  [_later removeAllObjects];
  if (later.count) [self append:later];
  else [self showEmpty];
}

/// The lines that came while a making was under way, among those kept: how many of the oldest went for them.
- (NSUInteger)takeLater {
  for (NSDictionary *line in _later) {
    if (![line isKindOfClass:NSDictionary.class]) continue;
    [_lines addObject:line];
    [_made addObject:NSNull.null];
  }
  [_later removeAllObjects];
  NSUInteger gone = _lines.count > kKeep + kSpare ? _lines.count - kKeep : 0;
  [_lines removeObjectsInRange:NSMakeRange(0, gone)];
  [_made removeObjectsInRange:NSMakeRange(0, gone)];
  return gone;
}

/// A long log's making past a hitch: a spinner at the search's end, where its count stood.
- (void)spin:(BOOL)on {
  _searching.hidden = !on;
  if (on) {
    _found.hidden = YES;
    [_searching startAnimation:nil];
  } else [_searching stopAnimation:nil];
  [self placeSearch];
}

/// The search the pane's width, or beside its count or spinner.
- (void)placeSearch {
  BOOL beside = !_found.hidden || !_searching.hidden;
  if (_beside.active == beside) return;
  _toEnd.active = _beside.active = NO;
  (beside ? _beside : _toEnd).active = YES;
}

/// New lines at the end, followed there unless a person scrolled up to read; the oldest go past what is kept.
- (void)append:(NSArray *)lines {
  // what comes while the log is made under a search follows it in
  if (_making) return [_later addObjectsFromArray:lines];
  BOOL atEnd = NSMaxY(_text.visibleRect) >= NSMaxY(_text.bounds) - _look.size;
  NSMutableAttributedString *more = [NSMutableAttributedString new];
  for (NSDictionary *line in lines) {
    if (![line isKindOfClass:NSDictionary.class]) continue;
    [_lines addObject:line];
    NSUInteger before = more.length, hits = MVFoundIn(MVLogWords(line), _search.stringValue);
    BOOL plain = !_search.stringValue.length;
    NSAttributedString *one = plain || hits ? MVLogLine(line, _look, _search.stringValue) : nil;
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
    if (!_search.stringValue.length || MVFoundIn(MVLogWords(line), _search.stringValue)) [shown addObject:MVLogWords(line)];
  return shown;
}

@end
