// The Accessibility pane: what `check_screen` finds on the screen shown, as the parent's rules judge it under the
// standard chosen, read once a screen has settled and never while a recording runs. WCAG's failures first, certain
// before likely, then what a person must check, then what the platform and good practice ask, and the criteria no check
// tested: none of it says the app passes. Each row names the element by its words and what it fails; one chosen is
// marked on the device's picture, as the element under the pointer is, and said whole under the list: how sure, what is
// wrong, where to look in the source and how to fix it.
#import "AuditPane.h"
#import "Activity.h"
#import "List.h"
#import "RowCopy.h"
#import "Words.h"

/// The standards `check_screen` takes, by its ids: their names are a standard's, said in no other language.
static NSString *const kStandards[][2] = {
    {@"wcag22-aa", @"WCAG 2.2 AA"},
    {@"wcag21-aa", @"WCAG 2.1 AA"},
    {@"wcag20-aa", @"WCAG 2.0 AA"},
    {@"wcag22-aaa", @"WCAG 2.2 AAA"},
};
enum { kStandardCount = sizeof kStandards / sizeof kStandards[0] };

/// How sure a finding is, in words and with a symbol of its own, as a colour says nothing to many.
static NSString *const kSure[][3] = {
    {@"certain", @"Certain", @"xmark.octagon.fill"},
    {@"likely", @"Likely", @"exclamationmark.triangle.fill"},
    {@"needs-human", @"Needs a person", @"person.fill.questionmark"},
};
enum { kSureCount = sizeof kSure / sizeof kSure[0] };

/// What a project's accessibility baseline file says of a finding: not in it, in it, or let through by a waiver in it.
static NSString *const kBaseline[][2] = {
    {@"new", @"Not in the baseline"},
    {@"known", @"In the baseline"},
    {@"waived", @"Waived"},
};
enum { kBaselineCount = sizeof kBaseline / sizeof kBaseline[0] };

/// A row that opens or closes the group it heads, by the group's English name after this.
static NSString *const kGroup = @"group:";

static NSInteger sureOf(NSDictionary *f) {
  for (NSInteger i = 0; i < kSureCount; i++)
    if ([f[@"confidence"] isEqual:kSure[i][0]]) return i;
  return kSureCount - 1;
}

NSArray *MVAuditList(id value) {
  return [value isKindOfClass:NSArray.class] ? value : @[];
}

/// A finding by its id, and by the setting it was found under where it was: one id may stand under two.
static NSString *keyOf(NSDictionary *f) {
  NSString *id = [f[@"id"] description] ?: @"";
  return f[@"variant"] ? [NSString stringWithFormat:@"%@ %@", id, f[@"variant"]] : id;
}

/// The criteria a finding names, each with its name in WCAG's words; else the platform's or good practice's words.
static NSString *titleOf(NSDictionary *f, NSDictionary *names) {
  NSMutableArray<NSString *> *named = [NSMutableArray array];
  for (id sc in MVAuditList(f[@"criteria"])) [named addObject:names[sc] ? [NSString stringWithFormat:@"%@ %@", sc, names[sc]] : [sc description]];
  if (named.count) return [named componentsJoinedByString:@" · "];
  NSString *words = [f[@"guidance"] description] ?: [f[@"rule"] description];
  return MVCapitalized(MVSentence(words ?: @""));
}

/// What a finding fails, by the criteria's names alone, as a row says it beside the element; else the platform's or good
/// practice's words.
static NSString *namesOf(NSDictionary *f, NSDictionary *names) {
  NSMutableArray<NSString *> *named = [NSMutableArray array];
  for (id sc in MVAuditList(f[@"criteria"])) [named addObject:names[sc] ?: [sc description]];
  return named.count ? [named componentsJoinedByString:@" · "] : titleOf(f, names);
}

/// The element's own words, quoted as it names itself.
static NSString *quoted(NSDictionary *f) {
  return [f[@"label"] length] ? [NSString stringWithFormat:@"“%@”", f[@"label"]] : nil;
}

/// A finding's words as a person reads them: a contrast's figures where the parent gave them, else the tool's own.
static NSString *findingSaid(NSDictionary *f) {
  id said = [f[@"shown"] isKindOfClass:NSString.class] ? f[@"shown"] : f[@"message"];
  return MVCapitalized(MVFindingWords([said description] ?: @""));
}

/// A finding whole, as the card under the list says it: how bad and how sure, what is wrong, where, and how to fix it.
static NSString *wholeOf(NSDictionary *f, NSDictionary *names) {
  // a failure says so, and how sure it is; what a person must check says only that
  NSMutableArray<NSString *> *head = [NSMutableArray arrayWithObject:MVWord(kSure[sureOf(f)][1])];
  if ([f[@"outcome"] isEqual:@"failed"]) [head insertObject:MVWord(@"Failed") atIndex:0];
  for (NSInteger i = 0; i < kBaselineCount; i++)
    if ([f[@"baseline"] isEqual:kBaseline[i][0]]) [head addObject:MVWord(kBaseline[i][1])];
  if (f[@"variant"]) [head addObject:MVSettingWords([f[@"variant"] description])];
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObjects:[head componentsJoinedByString:@" · "], findingSaid(f), nil];
  if (quoted(f)) [lines addObject:MVFormat(@"On the element %@", @[quoted(f)])];
  if ([f[@"count"] integerValue] > 1) [lines addObject:MVFormat(@"%@ the same at this place", @[[f[@"count"] description]])];
  if (f[@"key"]) [lines addObject:MVFormat(@"Search the source for %@", @[[f[@"key"] description]])];
  if (f[@"fix"]) [lines addObject:MVFormat(@"Fix with %@", @[[f[@"fix"] description]])];
  NSArray *advice = MVAuditList(f[@"advisory"]);
  if (advice.count) [lines addObject:MVFormat(@"Also misses, as advice: %@", @[titleOf(@{@"criteria": advice}, names)])];
  return [lines componentsJoinedByString:@"\n"];
}

/// What a check's head counts, or none: `%@ failed, %@ to check by hand`, over what the pane says of where it stands.
static NSString *countWords(NSDictionary *_Nullable m) {
  NSDictionary *counts = m[@"counts"];
  return counts ? MVFormat(@"%@ failed, %@ to check by hand", @[MVCount([counts[@"failed"] unsignedIntegerValue]), MVCount([counts[@"person"] unsignedIntegerValue])]) : @"";
}

/// What the pane says of where an audit stands, by the parent's word for it, and once done how much was tested, that it
/// is no conformance result, and what a baseline file says of it; `told`: the last check that ended, whose findings stay
/// under a screen that has changed ever since.
static NSString *stateWords(NSDictionary *m, NSDictionary *told) {
  NSString *state = [m[@"state"] description] ?: @"";
  if ([state isEqual:@"moving"]) return [NSString stringWithFormat:@"%@\n%@", stateWords(told, nil), MVFormat(@"Checked at %@. The screen has kept changing since", @[MVClockOf([told[@"at"] doubleValue])])];
  if (![state isEqual:@"done"]) return MVWord(@{@"waiting": @"Waiting for the screen to settle", @"reading": @"Auditing the screen shown", @"recording": @"Not read while recording", @"held": @"Waits for the picture, and for a measure to end"}[state] ?: @"");
  NSDictionary *counts = m[@"counts"];
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:MVFormat(@"%@ of %@ criteria tested. Not a conformance result.", @[MVCount([counts[@"tested"] unsignedIntegerValue]), MVCount([counts[@"criteria"] unsignedIntegerValue])])];
  // what is new since the app's baseline file, and what the file asks to be looked at; or why it could not be read
  if (counts[@"fresh"]) [lines addObject:MVFormat(@"%@ new since the baseline", @[MVCount([counts[@"fresh"] unsignedIntegerValue])])];
  if ([m[@"baselineNote"] length]) [lines addObject:MVCapitalized(MVFindingWords([m[@"baselineNote"] description]))];
  if ([m[@"baselineWhy"] length]) [lines addObject:MVCapitalized(MVSentence([m[@"baselineWhy"] description]))];
  if ([m[@"truncated"] boolValue]) [lines addObject:MVWord(@"More were found than listed: the audit stopped at its limit")];
  return [lines componentsJoinedByString:@"\n"];
}

@implementation MVAuditPane

@synthesize onSend = _onSend, watching = _watching, head = _head;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _issues = @[];
    _open = [NSMutableSet set];
    // the head is said whole, on as many lines as it takes; its Refresh checks the screen shown again
    _head = [[MVPaneHead alloc] initSaying:@"Checks the screen shown" refresh:@"auditAgain" target:self action:@selector(again:)];
    // over it, once a check is done, what it found: first, and strong
    _counts = MVWrappedText(@"", MVStyleStrong);
    _counts.hidden = YES;
    [_head lead:_counts];
    _standard = [MVKeptSizeChoice new];
    for (NSInteger i = 0; i < kStandardCount; i++) {
      [_standard addItemWithTitle:kStandards[i][1]];
      _standard.lastItem.representedObject = kStandards[i][0];
    }
    _standard.identifier = @"auditStandard";
    _standard.accessibilityLabel = MVWord(@"Standard");
    _standard.toolTip = MVWord(@"What the findings are counted against");
    _standard.target = self;
    _standard.action = @selector(standardChosen:);
    _export = MVPlaceButton(@"Export", @"auditExport", self, @selector(exportScan:));
    _export.toolTip = MVWord(@"Saves the check shown, whole, in a folder on the Desktop");
    _export.enabled = NO;
    _reveal = [MVSymbolButton buttonNamed:@"auditReveal" symbol:@"folder" size:14 label:@"Show in Finder" target:self action:@selector(reveal:)];
    _reveal.hidden = YES;
    _now = MVPaneFoot(@[], @[MVPlaceMain(@"Check Now", @"auditNow", self, @selector(again:))]);
    _now.hidden = YES;
    // the standard at its own width, with ⋯ at the row's end, over what it judges; Export, the pane's primary action, at
    // its foot and trailing, with the folder it last wrote beside it
    NSArray<NSView *> *acts = [self acts];
    NSStackView *standard = MVPaneFoot(@[_standard], @[_more]), *foot = MVPaneFoot(@[_sweepAll], @[_reveal, _export]);
    // a finding of two criteria names both, on two lines where one is too short
    _cardTitle = MVWrappedText(@"", MVStyleStrong);
    _cardTitle.preferredMaxLayoutWidth = 264;
    _cardWords = MVPaneNote(@"");
    _cardWords.maximumNumberOfLines = 0;
    _cardWords.preferredMaxLayoutWidth = 264;
    _cardWords.selectable = YES;
    for (NSTextField *said in @[_cardTitle, _cardWords]) MVHoldContent(said);
    NSStackView *card = MVPaneStack(@[_cardTitle, _cardWords], 4);
    [card setHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _card = MVCardInset(card, 8, 12);
    _card.hidden = YES;
    _none = MVPaneNote(@"");
    _none.maximumNumberOfLines = 0;
    MVHoldContent(_none);
    _none.hidden = YES;
    _unchecked = [[MVEmptyState alloc] initWithName:@"auditNone" symbol:@"accessibility" acts:@[] inPane:YES];
    _room = _unchecked.room;
    [self sayUnchecked];
    _list = [MVList new];
    _list.inColumn = YES;
    _list.rowMenu = MVCopyMenu(_list);
    _list.accessibilityLabel = MVWord(@"Accessibility findings");
    [_list setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
    __weak MVAuditPane *weak = self;
    _list.onSelect = ^(MVRow *row) {
      MVAuditPane *pane = weak;
      // a group opened or closed lists anew, after the choice that asked for it is done
      if ([row.key hasPrefix:kGroup]) return dispatch_async(dispatch_get_main_queue(), ^{
        [pane toggle:[row.key substringFromIndex:kGroup.length]];
      });
      [pane mark:row.key];
    };
    NSStackView *stack = MVPaneFill(self, [[@[_head, _now, standard] arrayByAddingObjectsFromArray:acts] arrayByAddingObjectsFromArray:@[_none, _list, _room, _card, MVPaneGap(), foot]], 10);
    [_card.widthAnchor constraintEqualToAnchor:stack.widthAnchor].active = YES;
  }
  return self;
}

/// A mark stays on the picture only while the pane shows.
- (void)setWatching:(BOOL)watching {
  if (watching == _watching) return;
  _watching = watching;
  MVPaneWatch(self, @"accessibility", watching, nil);
  if (!watching) [self mark:nil];
}

- (void)choose:(nullable NSString *)key {
  [_list selectKey:key];
}

- (void)again:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditAgain"});
}

- (void)standardChosen:(NSPopUpButton *)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditStandard", @"standard": sender.selectedItem.representedObject ?: kStandards[0][0]});
}

- (void)exportScan:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditExport"});
}

- (void)reveal:(id)sender {
  if (_exported) [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:_exported]]];
}

/// A finding listed, of the screen as it is or of a setting's.
- (nullable NSDictionary *)findingOf:(nullable NSString *)key {
  for (NSDictionary *f in [_issues arrayByAddingObjectsFromArray:MVAuditList(_swept[@"issues"])])
    if ([keyOf(f) isEqual:key]) return f;
  return nil;
}

/// The finding chosen, marked where it stands on the picture and said whole under the list; one with no place, or none,
/// takes the mark away.
- (void)mark:(nullable NSString *)key {
  NSDictionary *f = [self findingOf:key];
  // a setting's finding by the sweep's names, where it gave them
  id from = (f[@"variant"] ? _swept[@"names"] : nil) ?: _told[@"names"];
  NSDictionary *names = [from isKindOfClass:NSDictionary.class] ? from : @{};
  BOOL shown = !_card.hidden;
  _card.hidden = !f;
  _cardTitle.stringValue = f ? titleOf(f, names) : @"";
  _cardWords.stringValue = f ? wholeOf(f, names) : @"";
  // the card takes the list's foot: the row chosen stays in sight above it
  if (f && !shown) dispatch_async(dispatch_get_main_queue(), ^{
    [self->_list showSelected];
  });
  id place = f[@"rect"];
  NSDictionary *rect = [place isKindOfClass:NSDictionary.class] ? place : nil;
  if (!rect && !_marked) return;
  _marked = rect != nil;
  if (!key) [_list selectKey:nil];
  if (self.onMark) self.onMark(rect);
}

/// A group opened or closed, and nothing left chosen: a second click on its row closes what the first opened.
- (void)toggle:(NSString *)group {
  if ([_open containsObject:group]) [_open removeObject:group];
  else [_open addObject:group];
  [self list];
  [_list selectKey:nil];
  [self mark:nil];
}

/// One finding: the element by its words, else what is wrong; then what it fails, how sure, what a baseline file says of
/// it, what changed since the last check, the setting, and how many say the same there. The card under the list says all
/// of it.
- (MVRow *)rowOf:(NSDictionary *)f names:(NSDictionary *)names {
  MVRow *row = [MVRow new];
  NSInteger sure = sureOf(f);
  row.title = quoted(f) ?: findingSaid(f);
  NSMutableArray<NSString *> *parts = [NSMutableArray arrayWithObjects:namesOf(f, names), MVWord(kSure[sure][1]), nil];
  for (NSInteger i = 0; i < kBaselineCount; i++)
    if ([f[@"baseline"] isEqual:kBaseline[i][0]]) [parts addObject:MVWord(kBaseline[i][1])];
  if (f[@"verdict"]) [parts addObject:MVWord([f[@"verdict"] isEqual:@"new"] ? @"New" : @"Still failing")];
  if (f[@"variant"]) [parts addObject:MVSettingWords([f[@"variant"] description])];
  // more that say the same at one place, as a list piles rows while it loads
  if ([f[@"count"] integerValue] > 1) [parts addObject:[NSString stringWithFormat:@"×%@", f[@"count"]]];
  row.detail = [parts componentsJoinedByString:@" · "];
  // two criteria's names and how sure: cut in its middle, the line under lost the end of one and the start of the other.
  // Each part is a chip of its own under the finding's words, as a person reads one at a glance
  row.wraps = row.chips = YES;
  // under the pointer, what the row does not show: its id, as an agent names it. Its words and chips wrap whole
  row.help = MVFormat(@"Finding %@", @[[f[@"id"] description] ?: @""]);
  row.symbol = kSure[sure][2];
  // a failure that is certain is red; one likely, or a person's to check, is orange: each with a symbol of its own
  row.tint = sure == 0 && [f[@"outcome"] isEqual:@"failed"] ? MVRed() : MVOrange();
  row.key = keyOf(f);
  return row;
}

/// A group's rows under a heading that counts what they hold, as the head counts it: a row of findings that say the same
/// at one place counts each. One that stands closed until a person opens it is a row to choose.
- (void)add:(NSArray<MVRow *> *)found counted:(NSUInteger)count named:(NSString *)name closed:(BOOL)closed to:(NSMutableArray<MVRow *> *)rows {
  if (!found.count) return;
  NSString *title = [NSString stringWithFormat:@"%@ · %@", MVWord(name), MVCount(count)];
  BOOL open = !closed || [_open containsObject:name];
  if (closed) {
    MVRow *toggle = [MVRow new];
    toggle.title = title;
    toggle.symbol = open ? @"chevron.down" : @"chevron.right";
    toggle.help = MVWord(open ? @"Hides them" : @"Shows them");
    toggle.key = [kGroup stringByAppendingString:name];
    [rows addObject:toggle];
  } else [rows addObject:[MVRow headerNamed:title]];
  if (open) [rows addObjectsFromArray:found];
}

/// What the last check found, by group: WCAG's failures and what a person must check open, the rest a person opens.
- (void)list {
  NSDictionary *names = [_told[@"names"] isKindOfClass:NSDictionary.class] ? _told[@"names"] : @{};
  NSMutableArray<MVRow *> *failed = [NSMutableArray array], *person = [NSMutableArray array], *platform = [NSMutableArray array], *practice = [NSMutableArray array];
  NSArray<NSMutableArray<MVRow *> *> *groups = @[failed, person, platform, practice];
  NSUInteger counted[4] = {0};
  // the parent sends them failed first, certain before likely: a platform's or good practice's are never WCAG's failures
  for (NSDictionary *f in _issues) {
    NSString *kind = [f[@"class"] description];
    NSMutableArray *into = [f[@"outcome"] isEqual:@"failed"] ? failed : person;
    if ([kind isEqual:@"platform"]) into = platform;
    else if (![kind isEqual:@"wcag"]) into = practice;
    [into addObject:[self rowOf:f names:names]];
    counted[[groups indexOfObjectIdenticalTo:into]] += (NSUInteger)MAX(1, [f[@"count"] integerValue]);
  }
  NSMutableArray<MVRow *> *was = [NSMutableArray array];
  for (NSDictionary *f in MVAuditList(_told[@"was"])) {
    MVRow *row = [MVRow new];
    row.title = quoted(f) ?: namesOf(f, names);
    NSString *verdict = MVWord([f[@"verdict"] isEqual:@"fixed"] ? @"Fixed" : @"Gone: its element is not on the screen");
    NSMutableArray<NSString *> *parts = [NSMutableArray arrayWithObjects:verdict, MVFindingWords([f[@"message"] description] ?: @""), nil];
    if (quoted(f)) [parts insertObject:namesOf(f, names) atIndex:0];
    row.detail = [parts componentsJoinedByString:@" · "];
    row.wraps = YES;
    row.help = row.detail;
    row.symbol = @"minus.circle";
    row.tint = MVQuietColor();
    row.key = [@"was:" stringByAppendingString:[f[@"id"] description] ?: @""];
    [was addObject:row];
  }
  NSMutableArray<MVRow *> *untested = [NSMutableArray array];
  for (id sc in MVAuditList(_told[@"untested"])) {
    MVRow *row = [MVRow new];
    row.title = titleOf(@{@"criteria": @[sc]}, names);
    row.detail = @"";
    row.key = [@"untested:" stringByAppendingString:[sc description]];
    [untested addObject:row];
  }
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  [self add:failed counted:counted[0] named:@"Failed" closed:NO to:rows];
  [self add:person counted:counted[1] named:@"For a person to check" closed:NO to:rows];
  [self add:platform counted:counted[2] named:@"Platform guidance" closed:YES to:rows];
  [self add:practice counted:counted[3] named:@"Best practice" closed:YES to:rows];
  [self add:was counted:was.count named:@"Since the last check" closed:NO to:rows];
  [self addSweepTo:rows];
  [self add:untested counted:untested.count named:@"Not tested here" closed:YES to:rows];
  _list.rows = rows;
  _list.hidden = !rows.count;
}

/// The parent's `audit`: where it stands, the standard it judged by, and what it found once done; or its answer of a
/// check with settings.
- (void)show:(NSDictionary *)m {
  if ([m[@"op"] isEqual:@"answer"]) return [self swept:m];
  NSString *state = [m[@"state"] description] ?: @"";
  _audit = m;
  NSInteger chosen = [_standard indexOfItemWithRepresentedObject:m[@"standard"]];
  if (chosen >= 0) [_standard selectItemAtIndex:chosen];
  // what was found stands, dimmed, until the next audit's result takes its place: a re-check of the screen a person is
  // fixing empties nothing they read. Export saves the check under way, so it waits for it
  BOOL reading = [state isEqual:@"reading"];
  // what a write came to stands until the check after it begins
  if (reading) [_head clear];
  if ([@[@"done", @"failed", @"reading"] containsObject:state]) {
    [self mark:nil];
    if (!reading) {
      _told = m;
      _issues = MVAuditList(m[@"issues"]);
      [self list];
    }
  }
  _list.alphaValue = reading ? 0.5 : 1;
  _now.hidden = ![state isEqual:@"moving"];
  [self sayState];
  [self enableActs];
  // a re-check runs by itself as the screen changes: Refresh shows it reads, and waits for it
  _head.refresh.busy = reading;
  _export.enabled = !reading && [[_told[@"summary"] description] length] > 0;
  // a button held while the check runs says what it waits for
  _export.toolTip = MVWord(reading ? @"Waits for the check under way, then saves it" : @"Saves the check shown, whole, in a folder on the Desktop");
  // nothing listed is no pass: it says what was not tested, with no mark of success
  _none.hidden = ![state isEqual:@"done"] || _issues.count;
  _none.stringValue = MVFormat(@"No failure found by these checks. %@ criteria were not tested here.", @[MVCount(MVAuditList(m[@"untested"]).count)]);
}

/// With no check of this screen to list: what the next one waits for, or why there was none.
- (void)sayUnchecked {
  NSString *state = [_audit[@"state"] description] ?: @"waiting";
  BOOL failed = [state isEqual:@"failed"], moving = [state isEqual:@"moving"];
  _unchecked.waits = [@[@"waiting", @"reading"] containsObject:state];
  [_unchecked mark:failed ? @"exclamationmark.triangle" : @"accessibility" color:failed ? MVOrange() : MVQuietColor()];
  if (failed) return [_unchecked say:MVWord(@"The screen was not checked") words:MVCapitalized(MVSentence([_audit[@"why"] description] ?: @""))];
  if (moving) return [_unchecked say:MVWord(@"The screen keeps changing") words:MVWord(@"It is checked by itself once it stands still.")];
  [_unchecked say:stateWords(@{@"state": state}, nil) words:[state isEqual:@"waiting"] ? MVWord(@"The check starts by itself.") : @""];
}

- (void)sayState {
  // the last check's, over a screen that has kept changing since
  NSDictionary *done = [_audit[@"state"] isEqual:@"done"] ? _audit : [_audit[@"state"] isEqual:@"moving"] ? _told
                                                                                                          : nil;
  _counts.stringValue = countWords(done);
  _counts.hidden = !_counts.stringValue.length;
  // the baseline file's path is long, and is asked for seldom: under the pointer
  _counts.toolTip = _head.line.toolTip = [[done[@"baselineFile"] description] stringByAbbreviatingWithTildeInPath];
  BOOL any = [[_told[@"summary"] description] length] > 0;
  _room.hidden = any;
  [_head say:any ? stateWords(_audit, _told) : MVWord(@"Checks the screen shown")];
  if (!any) [self sayUnchecked];
}

- (NSArray<MVRow *> *)rows {
  return _list.rows;
}

- (NSString *)nameOf:(NSDictionary *)f {
  id from = _told[@"names"];
  NSDictionary *names = [from isKindOfClass:NSDictionary.class] ? from : @{};
  // one the baseline file holds, by its element as the file names it
  NSString *what = quoted(f) ?: ([f[@"anchor"] length] ? [f[@"anchor"] description] : findingSaid(f));
  return [NSString stringWithFormat:@"%@ · %@", what, namesOf(f, names)];
}

- (NSString *)said {
  return _counts.hidden ? _head.said : [NSString stringWithFormat:@"%@\n%@", _counts.stringValue, _head.said];
}

/// The card's words wrap at the width the pane has: an Inspector beside scroll bars that always show, as a mouse's Mac
/// has them, is narrower than 288 points, and words wrapped at 288 there were cut. The head's wrap at theirs by themselves.
- (void)layout {
  CGFloat at = NSWidth(self.bounds) - 24;
  for (NSTextField *said in @[_cardTitle, _cardWords])
    if (at > 0 && said.preferredMaxLayoutWidth != at) said.preferredMaxLayoutWidth = at;
  [super layout];
}

@end
