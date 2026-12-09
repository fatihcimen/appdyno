// The Logs pane: the log of the app in front as `logs` reads it, as it comes, and the app's crash reports as `crashes`
// gives them. The parent reads only while the pane shows and is not paused; Clear empties this view, never the device's log.
#import "PaneHead.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

enum { kKeep = 2000,
       kSpare = 500,
       kLevelCount = 5,
       kInfo = 2 };
static const double kLogFont = 10.5, kCrashList = 150, kTextInset = 4;

/// The levels a person chooses from, by what `logs` takes and what a person reads, and the letter a line of each wears.
static NSString *const kLevels[kLevelCount][3] = {{@"verbose", @"Verbose", @"V"}, {@"debug", @"Debug", @"D"}, {@"info", @"Info", @"I"}, {@"warn", @"Warnings", @"W"}, {@"error", @"Errors", @"E"}};

/// A line's time on this Mac's clock, to the millisecond, as a log is read.
static NSDateFormatter *clockFormat(void) {
  static NSDateFormatter *format;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    format = [NSDateFormatter new];
    format.dateFormat = @"HH:mm:ss.SSS";
  });
  return format;
}

/// What a line's words wrap under: a little in, so that a message of several lines reads as one, and only a line's
/// first begins with its time; under its words, past the time, they had half the Inspector's width.
static NSParagraphStyle *hanging(void) {
  static NSMutableParagraphStyle *hang;
  if (hang) return hang;
  NSFont *font = [NSFont monospacedSystemFontOfSize:kLogFont weight:NSFontWeightRegular];
  hang = [NSMutableParagraphStyle new];
  hang.headIndent = 2 * [@"0" sizeWithAttributes:@{NSFontAttributeName: font}].width;
  return hang;
}

/// What a message's lines after its first stand under: as far in as its wrapped ones, not at the card's edge.
static NSParagraphStyle *continued(void) {
  static NSMutableParagraphStyle *under;
  if (under) return under;
  under = [hanging() mutableCopy];
  under.firstLineHeadIndent = under.headIndent;
  return under;
}

/// Text to read, select and copy, on a card that scrolls: a log's lines, or a crash report.
NSTextView *MVReadText(NSString *name, NSString *label, NSView *_Nullable *_Nonnull card) {
  NSScrollView *scroll = [NSTextView scrollableTextView];
  NSTextView *text = scroll.documentView;
  text.identifier = name;
  text.accessibilityLabel = MVWord(label);
  text.editable = NO;
  text.selectable = YES;
  // nobody rewrites a log or a response: Writing Tools, asked of each text view as it is laid out, held a pane's first show
  if (@available(macOS 15.0, *)) text.writingToolsBehavior = NSWritingToolsBehaviorNone;
  text.drawsBackground = NO;
  text.font = [NSFont monospacedSystemFontOfSize:kLogFont weight:NSFontWeightRegular];
  text.textColor = MVInkColor();
  text.textContainerInset = NSMakeSize(kTextInset, kTextInset);
  scroll.drawsBackground = NO;
  scroll.autohidesScrollers = YES;
  *card = MVCardInset(scroll, 2, 2);
  return text;
}

/// Each place a line's words hold what is searched, marked as a Mac's Find marks it: dark letters on its yellow.
static void markFound(NSMutableAttributedString *all, NSUInteger from, NSString *sought) {
  NSString *s = all.string;
  for (NSRange at = sought.length ? [s rangeOfString:sought options:NSCaseInsensitiveSearch range:NSMakeRange(from, s.length - from)] : NSMakeRange(NSNotFound, 0); at.location != NSNotFound; at = [s rangeOfString:sought options:NSCaseInsensitiveSearch range:NSMakeRange(NSMaxRange(at), s.length - NSMaxRange(at))])
    [all addAttributes:@{NSBackgroundColorAttributeName: NSColor.findHighlightColor, NSForegroundColorAttributeName: NSColor.blackColor} range:at];
}

@implementation MVLogPane {
  NSArray<MVAccentButton *> *_sections;
  NSView *_logPart, *_crashPart, *_find, *_buttons, *_logCard, *_slack;
  NSPopUpButton *_level;
  NSSearchField *_search;
  MVSymbolButton *_pause, *_copy;
  /// Whose log it follows, or that it is paused; and what a device says of its log, in the band under.
  MVPaneHead *_head;
  /// What an empty card says: that the log is awaited, or that the search holds no line.
  NSTextField *_crashNote, *_empty;
  NSTextView *_text, *_report;
  MVList *_crashes;
  NSMutableArray<NSDictionary *> *_lines, *_held;
  /// How long each kept line stands in the text: none for one the level or the search leaves out.
  NSMutableArray<NSNumber *> *_shown;
  /// Each kept line's text as it reads with no search, or NSNull where it was made under one: the whole log again after
  /// a search is joined from these, where making each line anew held that pass past 100 ms on a hosted Mac.
  NSMutableArray *_made;
  NSArray<NSDictionary *> *_reports;
  NSString *_app, *_note, *_said;
  BOOL _paused;
}

@synthesize onSend = _onSend, watching = _watching, head = _head;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _lines = [NSMutableArray array];
    _shown = [NSMutableArray array];
    _made = [NSMutableArray array];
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
  for (NSView *view in @[_search, _level, buttons]) {
    view.translatesAutoresizingMaskIntoConstraints = NO;
    [find addSubview:view];
  }
  [NSLayoutConstraint activateConstraints:@[
    [_search.topAnchor constraintEqualToAnchor:find.topAnchor],
    [_search.leadingAnchor constraintEqualToAnchor:find.leadingAnchor],
    [_search.trailingAnchor constraintEqualToAnchor:find.trailingAnchor],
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
  _empty.translatesAutoresizingMaskIntoConstraints = NO;
  [card addSubview:_empty];
  [NSLayoutConstraint activateConstraints:@[
    [_empty.centerXAnchor constraintEqualToAnchor:card.centerXAnchor],
    [_empty.centerYAnchor constraintEqualToAnchor:card.centerYAnchor],
    [_empty.widthAnchor constraintLessThanOrEqualToAnchor:card.widthAnchor
                                                 constant:-24],
  ]];
  // what takes the room where no log comes, as the log's card does where one does
  _slack = [NSView new];
  _slack.hidden = YES;
  [_slack setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  NSStackView *part = MVPaneStack(@[find, card, _slack], 8);
  [card setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  return part;
}

- (NSView *)crashPart {
  _crashNote = MVPaneNote(@"");
  _crashNote.maximumNumberOfLines = 0;
  MVHoldContent(_crashNote);
  _crashes = [MVList new];
  _crashes.accessibilityLabel = MVWord(@"Crash reports");
  [_crashes.heightAnchor constraintEqualToConstant:kCrashList].active = YES;
  __weak MVLogPane *weak = self;
  _crashes.onSelect = ^(MVRow *row) {
    [weak showReport:row.key];
  };
  NSView *card;
  _report = MVReadText(@"crashText", @"The crash report", &card);
  NSStackView *part = MVPaneStack(@[_crashNote, _crashes, card], 8);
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
  [_lines removeAllObjects];
  [_made removeAllObjects];
  [_held removeAllObjects];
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

- (BOOL)passes:(NSDictionary *)line {
  NSString *needle = _search.stringValue;
  return !needle.length || [line[@"text"] localizedCaseInsensitiveContainsString:needle];
}

/// A line as it reads: its time, quiet, and the letter of its level, then its words, wrapped under themselves; a
/// warning and an error in their colours, their letter in bold, so that the level reads without its colour too.
- (NSAttributedString *)textOf:(NSDictionary *)line {
  static NSFont *font, *bold;
  if (!font) {
    font = [NSFont monospacedSystemFontOfSize:kLogFont weight:NSFontWeightRegular];
    bold = [NSFont monospacedSystemFontOfSize:kLogFont weight:NSFontWeightBold];
  }
  NSString *level = [line[@"level"] isKindOfClass:NSString.class] ? line[@"level"] : @"";
  NSString *letter = @" ";
  for (int i = 0; i < kLevelCount; i++)
    if ([level isEqual:kLevels[i][0]]) letter = kLevels[i][2];
  BOOL loud = [level isEqual:@"error"] || [level isEqual:@"warn"];
  NSColor *ink = [level isEqual:@"error"] ? MVRed() : [level isEqual:@"warn"] ? MVOrange()
                                                                              : MVInkColor();
  NSString *time = [line[@"at"] isKindOfClass:NSNumber.class] ? [clockFormat() stringFromDate:[NSDate dateWithTimeIntervalSince1970:[line[@"at"] doubleValue] / 1000]] : nil;
  NSString *head = time ? [NSString stringWithFormat:@"%@ %@  ", time, letter] : [letter stringByAppendingString:@"  "];
  NSString *text = [line[@"text"] isKindOfClass:NSString.class] ? line[@"text"] : @"";
  NSMutableAttributedString *all = [[NSMutableAttributedString alloc] initWithString:[head stringByAppendingFormat:@"%@\n", text]
                                                                          attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: ink, NSParagraphStyleAttributeName: hanging()}];
  [all addAttribute:NSForegroundColorAttributeName value:MVQuietColor() range:NSMakeRange(0, head.length)];
  // logcat's lines of one time, process and tag come as one, a line each: they read as one message, as a wrapped one does
  NSRange first = [text rangeOfString:@"\n"];
  if (first.location != NSNotFound) [all addAttribute:NSParagraphStyleAttributeName value:continued() range:NSMakeRange(head.length + NSMaxRange(first), all.length - head.length - NSMaxRange(first))];
  NSRange mark = NSMakeRange(head.length - 3, 1);
  [all addAttributes:@{NSForegroundColorAttributeName: loud ? ink : MVQuietColor(), NSFontAttributeName: loud ? bold : font} range:mark];
  markFound(all, head.length, _search.stringValue);
  return all;
}

/// An empty card says why: the log is awaited, or the search holds no line of it.
- (void)showEmpty {
  BOOL any = _text.textStorage.length > 0;
  _empty.hidden = any;
  if (any) return;
  _empty.stringValue = _search.stringValue.length && _lines.count ? MVFormat(@"No line holds “%@”", @[_search.stringValue]) : MVWord(@"Waiting for the app's log");
}

- (void)render {
  BOOL plain = !_search.stringValue.length;
  NSMutableAttributedString *all = [NSMutableAttributedString new];
  [_shown removeAllObjects];
  for (NSUInteger i = 0; i < _lines.count; i++) {
    NSUInteger before = all.length;
    if ([self passes:_lines[i]]) {
      NSAttributedString *one = plain && _made[i] != NSNull.null ? _made[i] : [self textOf:_lines[i]];
      if (plain) _made[i] = one;
      [all appendAttributedString:one];
    }
    [_shown addObject:@(all.length - before)];
  }
  [_text.textStorage setAttributedString:all];
  [_text scrollToEndOfDocument:nil];
  [self showEmpty];
}

/// New lines at the end, followed there unless a person scrolled up to read; the oldest go past what is kept.
- (void)append:(NSArray *)lines {
  BOOL atEnd = NSMaxY(_text.visibleRect) >= NSMaxY(_text.bounds) - kLogFont;
  NSMutableAttributedString *more = [NSMutableAttributedString new];
  for (NSDictionary *line in lines) {
    if (![line isKindOfClass:NSDictionary.class]) continue;
    [_lines addObject:line];
    NSUInteger before = more.length;
    NSAttributedString *one = [self passes:line] ? [self textOf:line] : nil;
    if (one) [more appendAttributedString:one];
    [_made addObject:one && !_search.stringValue.length ? one : NSNull.null];
    [_shown addObject:@(more.length - before)];
  }
  // the oldest go from the text's start by the room each took there: the whole text made anew held a busy app's read
  // three times as long as another, past 100 ms on a busy Mac
  NSUInteger gone = _lines.count > kKeep + kSpare ? _lines.count - kKeep : 0, chars = 0;
  for (NSUInteger i = 0; i < gone; i++) chars += _shown[i].unsignedIntegerValue;
  [_lines removeObjectsInRange:NSMakeRange(0, gone)];
  [_shown removeObjectsInRange:NSMakeRange(0, gone)];
  [_made removeObjectsInRange:NSMakeRange(0, gone)];
  if (!more.length && !chars) return;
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
    [_lines removeAllObjects];
    [_made removeAllObjects];
    [_held removeAllObjects];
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
  _reports = [m[@"reports"] isKindOfClass:NSArray.class] ? m[@"reports"] : @[];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  [_reports enumerateObjectsUsingBlock:^(NSDictionary *report, NSUInteger at, __unused BOOL *stop) {
    MVRow *row = [MVRow new];
    row.title = [report[@"reason"] description] ?: @"";
    row.detail = [report[@"at"] description] ?: @"";
    row.symbol = @"exclamationmark.octagon";
    row.tint = MVRed();
    row.key = [NSString stringWithFormat:@"%lu", (unsigned long)at];
    [rows addObject:row];
  }];
  _crashes.rows = rows;
  NSString *note = [m[@"note"] isKindOfClass:NSString.class] ? m[@"note"] : @"";
  // one report stands open: a list with reports needs no word of its own
  if (!note.length && !rows.count) note = @"No crash reports of this app.";
  _crashNote.stringValue = MVSentence(note);
  _crashNote.hidden = !note.length;
  NSString *label = rows.count ? [NSString stringWithFormat:@"Crashes: %lu", (unsigned long)rows.count] : @"Crashes";
  _sections[1].title = MVWord(label);
  [self showReport:nil];
}

/// A report chosen: what `crashes` says of it, and where the whole of it is on this Mac.
- (void)showReport:(nullable NSString *)key {
  NSDictionary *report = key && key.integerValue < (NSInteger)_reports.count ? _reports[key.integerValue] : nil;
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  for (NSString *field in @[@"reason", @"at", @"detail"])
    if ([report[field] length]) [parts addObject:report[field]];
  if ([report[@"file"] length]) [parts addObject:MVFormat(@"The whole report: %@", @[report[@"file"]])];
  if ([report[@"symbolicated"] length]) [parts addObject:MVFormat(@"Named by its symbols: %@", @[report[@"symbolicated"]])];
  _report.string = [parts componentsJoinedByString:@"\n\n"];
  _report.textColor = MVInkColor();
}

- (NSArray<NSString *> *)shownLines {
  NSMutableArray<NSString *> *shown = [NSMutableArray array];
  for (NSDictionary *line in _lines)
    if ([self passes:line]) [shown addObject:[line[@"text"] isKindOfClass:NSString.class] ? line[@"text"] : @""];
  return shown;
}

- (NSArray<MVRow *> *)crashRows {
  return _crashes.rows;
}

@end
