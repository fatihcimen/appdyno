// The Accessibility pane: what `check_screen` finds on the screen shown, as the parent's rules judge it under the
// standard chosen, read once a screen has settled and never while a recording runs. WCAG's failures first, certain
// before likely, then what a person must check, then what the platform and good practice ask, and the criteria no check
// tested: none of it says the app passes. A finding chosen is marked on the device's picture, as the element under the
// pointer is.
#import "Place.h"
#import "Window.h"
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
    {@"certain", @"Certain", @"xmark.octagon"},
    {@"likely", @"Likely", @"exclamationmark.triangle"},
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

/// What a sweep's setting came to, as the scan names it.
static NSString *const kSwept[][2] = {
    {@"checked", @"Checked"},
    {@"not-set", @"Not set"},
    {@"screen-changed", @"The screen changed"},
    {@"failed", @"Failed"},
};
enum { kSweptCount = sizeof kSwept / sizeof kSwept[0] };

/// What a check with settings sets, as `check_screen` takes them, in the order its menu offers them; the first sets all.
static NSString *const kSettings[][2] = {
    {@"", @"All Settings"},
    {@"text", @"Largest Text"},
    {@"dark", @"The Other Appearance"},
    {@"contrast", @"Increase Contrast"},
    {@"bold", @"Bold Text"},
    {@"landscape", @"Landscape"},
};
enum { kSettingCount = sizeof kSettings / sizeof kSettings[0] };

/// A row that opens or closes the group it heads, by the group's English name after this.
static NSString *const kGroup = @"group:";

static NSInteger sureOf(NSDictionary *f) {
  for (NSInteger i = 0; i < kSureCount; i++)
    if ([f[@"confidence"] isEqual:kSure[i][0]]) return i;
  return kSureCount - 1;
}

static NSArray *listIn(id value) {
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
  for (id sc in listIn(f[@"criteria"])) [named addObject:names[sc] ? [NSString stringWithFormat:@"%@ %@", sc, names[sc]] : [sc description]];
  if (named.count) return [named componentsJoinedByString:@" · "];
  NSString *words = [f[@"guidance"] description] ?: [f[@"rule"] description];
  return MVSentence(words ?: @"");
}

/// The element's own words, quoted as it names itself.
static NSString *quoted(NSDictionary *f) {
  return [f[@"label"] length] ? [NSString stringWithFormat:@"\"%@\"", f[@"label"]] : nil;
}

/// A row of words alone, with a symbol where it has one.
static MVRow *lineRow(NSString *title, NSString *detail, NSString *_Nullable symbol) {
  MVRow *row = [MVRow new];
  row.title = title;
  row.detail = detail;
  row.symbol = symbol;
  return row;
}

/// What the pane says of where an audit stands, by the parent's word for it, and once done the head of the tool's answer.
static NSString *stateWords(NSDictionary *m) {
  NSString *state = [m[@"state"] description] ?: @"";
  // why it failed names what the device named as it did
  if ([state isEqual:@"failed"]) return MVCapitalized(MVSentence([m[@"why"] description] ?: @""));
  if (![state isEqual:@"done"]) {
    NSDictionary *said = @{@"waiting": @"Waiting for the screen to settle", @"reading": @"Auditing the screen shown", @"recording": @"Not read while recording", @"held": @"Waits for the picture, and for a measure to end"};
    return MVWord(said[state] ?: @"");
  }
  NSString *head = MVSentence([m[@"summary"] description] ?: @"");
  // what a baseline file says of the scan, as the tool's next line says it. shortcut: the parent reads no baseline file
  // yet, so sends none, until where a window finds a project's is decided
  if ([m[@"baseline"] length]) head = [NSString stringWithFormat:@"%@\n%@", head, MVFindingWords([m[@"baseline"] description])];
  if (![m[@"truncated"] boolValue]) return head;
  return [NSString stringWithFormat:@"%@\n%@", head, MVWord(@"More were found than listed: the audit stopped at its limit")];
}

/// The first words of a view, as the card of nothing found has one line to say.
static NSTextField *_Nullable wordsIn(NSView *view) {
  for (NSView *sub in view.subviews) {
    NSTextField *found = [sub isKindOfClass:NSTextField.class] ? (NSTextField *)sub : wordsIn(sub);
    if (found) return found;
  }
  return nil;
}

@implementation MVAuditPane {
  NSTextField *_state;
  NSButton *_again, *_export, *_restore;
  /// Check With Settings: a menu that pulls down, its title the first item.
  NSPopUpButton *_settings;
  /// The last check with settings: where it stands, its steps as they came, then what the parent answered of it, and of
  /// putting back what it could not.
  NSDictionary *_swept, *_putBack;
  NSMutableArray<NSString *> *_steps;
  NSPopUpButton *_standard;
  MVList *_list;
  NSView *_none;
  NSTextField *_noneWords;
  /// The last audit that listed findings, whole: what was found stands until the next audit begins.
  NSDictionary *_told;
  NSArray<NSDictionary *> *_issues;
  /// The groups a person opened of those that stand closed, by their English names.
  NSMutableSet<NSString *> *_open;
  BOOL _marked;
}

@synthesize onSend = _onSend, watching = _watching;

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _issues = @[];
    _open = [NSMutableSet set];
    _state = MVPaneNote(@"Waiting for the screen to settle");
    _state.maximumNumberOfLines = 0;
    MVHoldContent(_state);
    [_state setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationHorizontal];
    _again = MVPlaceButton(@"Check Again", @"auditAgain", self, @selector(again:));
    _again.toolTip = MVWord(@"Audits the screen shown once more");
    NSStackView *head = [NSStackView stackViewWithViews:@[_state, _again]];
    head.spacing = 8;
    _standard = [NSPopUpButton new];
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
    _settings = [[NSPopUpButton alloc] initWithFrame:NSZeroRect pullsDown:YES];
    [_settings addItemWithTitle:MVWord(@"Check With Settings")];
    for (NSInteger i = 0; i < kSettingCount; i++) {
      [_settings addItemWithTitle:MVWord(kSettings[i][1])];
      _settings.lastItem.representedObject = kSettings[i][0];
    }
    _settings.identifier = @"auditSweep";
    _settings.toolTip = MVWord(@"Checks the screen again under each setting, one at a time, each put back after");
    _settings.target = self;
    _settings.action = @selector(sweepChosen:);
    _restore = MVPlaceButton(@"Put Back Settings", @"auditRestore", self, @selector(restore:));
    _restore.toolTip = MVWord(@"Puts back what changed, as set_device restore does");
    _restore.hidden = YES;
    _steps = [NSMutableArray array];
    NSStackView *tools = [NSStackView stackViewWithViews:@[_standard, _export]];
    tools.spacing = 8;
    _none = MVEmptyCard(@"info.circle", @"");
    _noneWords = wordsIn(_none);
    _none.hidden = YES;
    _list = [MVList new];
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
    // a row of its own: beside the standard and Export its words are cut in a narrow pane
    MVPaneFill(self, @[head, tools, [NSStackView stackViewWithViews:@[_settings, _restore]], _none, _list], 10);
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

- (void)choose:(NSString *)key {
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

- (void)sweepChosen:(NSPopUpButton *)sender {
  NSString *one = sender.selectedItem.representedObject;
  NSMutableArray<NSString *> *settings = [NSMutableArray array];
  for (NSInteger i = 1; i < kSettingCount; i++)
    if (!one.length || [one isEqual:kSettings[i][0]]) [settings addObject:kSettings[i][0]];
  NSString *standard = _standard.selectedItem.representedObject ?: kStandards[0][0];
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditSweep", @"settings": settings, @"standard": standard});
}

/// What the sweep could not put back, put back as `set_device restore` puts it.
- (void)restore:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditRestore"});
  _restore.enabled = NO;
}

/// The parent's answer of a check with settings: it begins, each step as it comes, then how it ended; or what putting
/// back came to.
- (void)swept:(NSDictionary *)m {
  if (m[@"line"]) [_steps addObject:[m[@"line"] description]];
  else if (m[@"restore"]) _putBack = m;
  else {
    if ([m[@"sweep"] isEqual:@"running"]) [_steps removeAllObjects];
    _swept = m;
    _putBack = nil;
  }
  BOOL running = [_swept[@"sweep"] isEqual:@"running"];
  _settings.enabled = !running;
  _restore.hidden = running || !listIn(_swept[@"notRestored"]).count || [_putBack[@"ok"] isEqual:@YES];
  _restore.enabled = YES;
  [self list];
}

/// A check with settings: its steps while it runs; then what each setting came to, what was not put back, plainly, and
/// what a setting showed that the screen as it is does not.
- (void)addSweepTo:(NSMutableArray<MVRow *> *)rows {
  if (!_swept) return;
  NSMutableArray<MVRow *> *steps = [NSMutableArray array];
  if ([_swept[@"sweep"] isEqual:@"running"]) {
    for (NSString *line in _steps) [steps addObject:lineRow(MVFindingWords(line), @"", nil)];
    if (!steps.count) [steps addObject:lineRow(MVWord(@"Auditing the screen shown"), @"", nil)];
    return [self add:steps counted:steps.count named:@"Checking with settings" closed:NO to:rows];
  }
  for (NSDictionary *ran in listIn(_swept[@"ran"])) {
    NSString *outcome = [ran[@"outcome"] description] ?: @"";
    for (NSInteger i = 0; i < kSweptCount; i++)
      if ([outcome isEqual:kSwept[i][0]]) outcome = MVWord(kSwept[i][1]);
    NSString *why = ran[@"why"] ? [NSString stringWithFormat:@"%@ · %@", outcome, MVSentence([ran[@"why"] description])] : outcome;
    [steps addObject:lineRow([NSString stringWithFormat:@"%@ %@", ran[@"setting"] ?: @"", ran[@"value"] ?: @""], why, @"slider.horizontal.3")];
  }
  // what was not put back is said plainly, each with what it reads now, and Put Back Settings stands beside it
  for (NSString *left in listIn(_swept[@"notRestored"])) {
    MVRow *row = lineRow(MVWord(@"Not put back"), MVSentence(left), @"exclamationmark.triangle");
    row.tint = MVOrange();
    [steps addObject:row];
  }
  NSString *why = _swept[@"hint"] ? MVSentence([_swept[@"hint"] description]) : @"";
  if ([_swept[@"ok"] isEqual:@NO]) [steps addObject:lineRow(MVCapitalized(MVSentence([_swept[@"text"] description] ?: @"")), why, @"xmark.circle")];
  else if (!listIn(_swept[@"notRestored"]).count) [steps addObject:lineRow(MVWord(@"All put back"), @"", @"arrow.uturn.backward")];
  else if (!_putBack) [steps addObject:lineRow(MVWord(@"Not all put back"), MVWord(@"Put Back Settings puts back what changed, as set_device restore does"), nil)];
  if (_putBack) [steps addObject:lineRow(MVCapitalized(MVSentence([_putBack[@"text"] description] ?: @"")), @"", [_putBack[@"ok"] isEqual:@YES] ? @"arrow.uturn.backward" : @"xmark.circle")];
  [self add:steps counted:listIn(_swept[@"ran"]).count named:@"Settings checked" closed:NO to:rows];
  NSDictionary *names = [_swept[@"names"] isKindOfClass:NSDictionary.class] ? _swept[@"names"] : @{};
  NSMutableArray<MVRow *> *found = [NSMutableArray array];
  for (NSDictionary *f in listIn(_swept[@"issues"])) [found addObject:[self rowOf:f names:names]];
  if ([_swept[@"truncated"] boolValue]) [found addObject:lineRow(MVWord(@"More were found than listed: the audit stopped at its limit"), @"", nil)];
  [self add:found counted:listIn(_swept[@"issues"]).count named:@"Found under a setting" closed:NO to:rows];
}

- (nullable NSDictionary *)findingOf:(nullable NSString *)key {
  for (NSDictionary *f in _issues)
    if ([keyOf(f) isEqual:key]) return f;
  return nil;
}

/// The finding chosen, marked where it stands on the picture; one with no place, or none, takes the mark away.
- (void)mark:(nullable NSString *)key {
  id place = [self findingOf:key][@"rect"];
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

/// One finding: what it names, then how sure, what a baseline file says of it, what changed since the last check, the setting, the measure and the
/// element's own words; all of it, and what to search the source for, under the pointer.
- (MVRow *)rowOf:(NSDictionary *)f names:(NSDictionary *)names {
  MVRow *row = [MVRow new];
  NSInteger sure = sureOf(f);
  row.title = titleOf(f, names);
  NSMutableArray<NSString *> *parts = [NSMutableArray arrayWithObject:MVWord(kSure[sure][1])];
  for (NSInteger i = 0; i < kBaselineCount; i++)
    if ([f[@"baseline"] isEqual:kBaseline[i][0]]) [parts addObject:MVWord(kBaseline[i][1])];
  if (f[@"verdict"]) [parts addObject:MVWord([f[@"verdict"] isEqual:@"new"] ? @"New" : @"Still failing")];
  if (f[@"variant"]) [parts addObject:[f[@"variant"] description]];
  [parts addObject:MVFindingWords([f[@"message"] description] ?: @"")];
  if (quoted(f)) [parts addObject:quoted(f)];
  // more that say the same at one place, as a list piles rows while it loads
  if ([f[@"count"] integerValue] > 1) [parts addObject:[NSString stringWithFormat:@"×%@", f[@"count"]]];
  row.detail = [parts componentsJoinedByString:@" · "];
  NSMutableArray<NSString *> *help = [NSMutableArray arrayWithObjects:row.title, row.detail, MVFormat(@"Finding %@", @[[f[@"id"] description] ?: @""]), nil];
  if (f[@"key"]) [help addObject:MVFormat(@"Search the source for %@", @[[f[@"key"] description]])];
  if (f[@"fix"]) [help addObject:MVFormat(@"Fix with %@", @[[f[@"fix"] description]])];
  NSArray *advice = listIn(f[@"advisory"]);
  if (advice.count) [help addObject:MVFormat(@"Also misses, as advice: %@", @[titleOf(@{@"criteria": advice}, names)])];
  row.help = [help componentsJoinedByString:@"\n"];
  row.symbol = kSure[sure][2];
  row.tint = MVOrange();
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
  for (NSDictionary *f in listIn(_told[@"was"])) {
    MVRow *row = [MVRow new];
    row.title = titleOf(f, names);
    NSString *verdict = MVWord([f[@"verdict"] isEqual:@"fixed"] ? @"Fixed" : @"Gone: its element is not on the screen");
    NSMutableArray<NSString *> *parts = [NSMutableArray arrayWithObjects:verdict, MVFindingWords([f[@"message"] description] ?: @""), nil];
    if (quoted(f)) [parts addObject:quoted(f)];
    row.detail = [parts componentsJoinedByString:@" · "];
    row.help = row.detail;
    row.symbol = @"minus.circle";
    row.tint = MVQuietColor();
    row.key = [@"was:" stringByAppendingString:[f[@"id"] description] ?: @""];
    [was addObject:row];
  }
  NSMutableArray<MVRow *> *untested = [NSMutableArray array];
  for (id sc in listIn(_told[@"untested"])) {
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
  NSInteger chosen = [_standard indexOfItemWithRepresentedObject:m[@"standard"]];
  if (chosen >= 0) [_standard selectItemAtIndex:chosen];
  // what was found stands until the next audit begins: it is of a screen that may be gone
  if ([@[@"done", @"failed", @"reading"] containsObject:state]) {
    [self mark:nil];
    _told = m;
    _issues = listIn(m[@"issues"]);
    [self list];
  }
  _state.stringValue = stateWords(m);
  _again.enabled = ![state isEqual:@"reading"];
  _export.enabled = [[_told[@"summary"] description] length] > 0;
  // nothing listed is no pass: the card says what was not tested, with no mark of success
  _none.hidden = ![state isEqual:@"done"] || _issues.count;
  _noneWords.stringValue = MVFormat(@"No failure found by these checks. %@ criteria were not tested here.", @[MVCount(listIn(m[@"untested"]).count)]);
}

- (NSArray<MVRow *> *)rows {
  return _list.rows;
}

- (NSString *)said {
  return _state.stringValue;
}

@end
