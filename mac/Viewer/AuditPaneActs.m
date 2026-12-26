// What a person does in the Accessibility pane beyond reading it: checks the screen again with settings and puts back
// what was not, and chooses the baseline file the app's checks are judged against and writes it, each by the name the
// parent takes it by.
#import "AuditPane.h"
#import "DeviceSaid.h"
#import "Toast.h"
#import "Words.h"

/// What a check with settings sets, as `check_screen` takes them, in the order its menu offers them.
static NSString *const kSettings[][2] = {
    {@"text", @"Largest Text"},
    {@"dark", @"The Other Appearance"},
    {@"contrast", @"Increase Contrast"},
    {@"bold", @"Bold Text"},
    {@"landscape", @"Landscape"},
};
enum { kSettingCount = sizeof kSettings / sizeof kSettings[0] };

/// What a sweep's setting came to, as the scan names it.
static NSString *const kSwept[][2] = {
    {@"checked", @"Checked"},
    {@"not-set", @"Not set"},
    {@"screen-changed", @"The screen changed"},
    {@"failed", @"Failed"},
};
enum { kSweptCount = sizeof kSwept / sizeof kSwept[0] };

@implementation MVKeptSizeChoice
- (NSSize)intrinsicContentSize {
  static NSMutableDictionary<NSString *, NSValue *> *sizes;
  if (!sizes) sizes = [NSMutableDictionary dictionary];
  NSString *key = [NSString stringWithFormat:@"%d %lu %.1f %@\x1e%@", self.pullsDown, (unsigned long)self.controlSize, self.font.pointSize, self.title, [self.itemTitles componentsJoinedByString:@"\x1f"]];
  NSValue *kept = sizes[key];
  if (!kept) sizes[key] = kept = [NSValue valueWithSize:super.intrinsicContentSize];
  return kept.sizeValue;
}
@end

NSString *MVSettingWords(NSString *setting) {
  NSString *name = [setting componentsSeparatedByString:@" "].firstObject;
  for (NSInteger i = 0; i < kSettingCount; i++)
    if ([name isEqual:kSettings[i][0]]) return MVWord(kSettings[i][1]);
  return setting;
}

/// What a setting reads, as the Device pane names it: a scale as a percent, a size by its menu's name, on and off.
static NSString *readWords(NSString *value) {
  NSString *now = [value hasPrefix:@"default (now "] && [value hasSuffix:@")"] ? [value substringWithRange:NSMakeRange(13, value.length - 14)] : value;
  if (now.doubleValue > 0) return MVScalePercent(now);
  NSString *word = @{@"on": @"On", @"yes": @"On", @"dark": @"On", @"off": @"Off", @"no": @"Off", @"light": @"Off", @"default": @"Default"}[now.lowercaseString];
  if (word) return MVWord(word);
  for (NSArray<NSString *> *choice in MVChoicesOf(@"text_size", NO))
    if ([choice[0] isEqual:now]) return MVWord(choice[1]);
  return now;
}

/// Why a setting was not set, or what one not restored reads, in a person's words: the names an agent reads, as
/// `bold_text is on already` or `text_size (was default): it reads 2.0`, are the Device pane's titles here.
static NSString *sweepSaid(NSString *raw) {
  NSArray<NSString *> * (^parts)(NSString *) = ^NSArray<NSString *> *(NSString *pattern) {
    NSTextCheckingResult *m = [[NSRegularExpression regularExpressionWithPattern:pattern options:0 error:nil] firstMatchInString:raw options:0 range:NSMakeRange(0, raw.length)];
    if (!m) return nil;
    NSMutableArray<NSString *> *found = [NSMutableArray array];
    for (NSUInteger i = 1; i < m.numberOfRanges; i++) [found addObject:[raw substringWithRange:[m rangeAtIndex:i]]];
    return found;
  };
  NSArray<NSString *> *m;
  if (parts(@"^\\w+ is on already$")) return MVWord(@"On already");
  if ([raw isEqual:@"the screen is landscape already"]) return MVWord(@"Landscape already");
  if ((m = parts(@"^text is at (.+) already$"))) return [NSString stringWithFormat:MVWord(@"At %@ already"), readWords(m[0])];
  if ((m = parts(@"^(\\w+) \\(was (.+)\\): it reads (.+)$")))
    return [NSString stringWithFormat:MVWord(@"%1$@: was %2$@, reads %3$@"), MVConditionTitle(m[0]), readWords(m[1]), readWords(m[2])];
  if ((m = parts(@"^(\\w+) \\(was (.+)\\): (.+)$"))) return [NSString stringWithFormat:MVWord(@"%1$@: was %2$@; %3$@"), MVConditionTitle(m[0]), readWords(m[1]), MVSentence(m[2])];
  return MVSentence(raw);
}

/// A step of a check with settings as it comes, `Text 2.0: restored`: the setting by its menu's name, as the rows after
/// it say it, and what the op names by an agent's word in a person's: `text` and its value are the agent's.
static NSString *stepSaid(NSString *line) {
  NSRange colon = [line rangeOfString:@": "];
  if (colon.location == NSNotFound) return MVFindingWords(line);
  NSString *setting = [[line substringToIndex:colon.location] componentsSeparatedByString:@" "].firstObject.lowercaseString;
  NSString *name = MVSettingWords(setting), *rest = [line substringFromIndex:NSMaxRange(colon)];
  if ([name isEqual:setting]) return MVFindingWords(line);
  if ([rest hasPrefix:@"not set, "]) return MVFormat(@"%@: not set, %@", @[name, sweepSaid([rest substringFromIndex:9])]);
  if ([rest hasPrefix:@"could not restore "]) return MVFormat(@"%@: could not restore %@", @[name, sweepSaid([rest substringFromIndex:18])]);
  return MVFormat([@"%@: " stringByAppendingString:rest], @[name]);
}

/// A row of words alone, with a symbol where it has one.
static MVRow *lineRow(NSString *title, NSString *detail, NSString *_Nullable symbol) {
  MVRow *row = [MVRow new];
  row.title = title;
  row.detail = detail;
  row.symbol = symbol;
  return row;
}

/// An answer's words as a sentence begins, with what a person can do after them.
static NSString *saidOf(NSDictionary *m) {
  NSString *text = MVCapitalized(MVSentence([m[@"text"] description] ?: @""));
  return m[@"hint"] ? [NSString stringWithFormat:@"%@ %@", text, MVSentence([m[@"hint"] description])] : text;
}

/// What Restore Settings came to: what went back by its menu's name, as Restore All says it, where the op names each
/// as an agent reads it, `restored text_size: 1.0`; the op's own words for the rest, a line each.
static NSString *restoredSaid(NSDictionary *m) {
  NSArray<NSString *> *lines = [[m[@"text"] description] ?: @"" componentsSeparatedByString:@"\n"];
  NSString *first = lines.firstObject ?: @"";
  if (![m[@"ok"] isEqual:@YES] || ![first.lowercaseString hasPrefix:@"restored "]) return saidOf(m);
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *one in [[first substringFromIndex:9] componentsSeparatedByString:@"; "]) [names addObject:MVConditionTitle([one componentsSeparatedByString:@":"].firstObject)];
  NSMutableArray<NSString *> *said = [NSMutableArray arrayWithObject:MVFormat(@"Restored: %@", @[[names componentsJoinedByString:@", "]])];
  for (NSUInteger i = 1; i < lines.count; i++) [said addObject:MVCapitalized(MVSentence(lines[i]))];
  return [said componentsJoinedByString:@"\n"];
}

@implementation MVAuditPane (Acts)

/// An item of ⋯, found by `name` as a real click finds its control.
- (NSMenuItem *)item:(NSString *)title name:(NSString *)name action:(SEL)action in:(NSMenu *)menu {
  NSMenuItem *item = [menu addItemWithTitle:MVWord(title) action:action keyEquivalent:@""];
  item.target = self;
  item.identifier = name;
  return item;
}

- (NSArray<NSView *> *)acts {
  _more = [[MVKeptSizeChoice alloc] initWithFrame:NSZeroRect pullsDown:YES];
  _more.menu.autoenablesItems = NO;
  // a pull-down's first item is its face: the mark alone, as a toolbar's ⋯ is
  NSMenuItem *face = [_more.menu addItemWithTitle:@"" action:nil keyEquivalent:@""];
  face.image = [NSImage imageWithSystemSymbolName:@"ellipsis.circle" accessibilityDescription:nil];
  ((NSPopUpButtonCell *)_more.cell).arrowPosition = NSPopUpNoArrow;
  // with no arrow it is as tall as its mark alone: as tall as the standard's choice beside it
  [_more.heightAnchor constraintEqualToConstant:24].active = YES;
  _more.identifier = @"auditMore";
  _more.accessibilityLabel = MVWord(@"More");
  _more.toolTip = MVWord(@"A check with one setting, and the baseline file");
  _sweepAll = MVPlaceButton(@"Check With Settings…", @"auditSweep", self, @selector(sweepAll:));
  _sweepAll.toolTip = MVWord(@"Checks the screen under each setting in turn, restoring each one after");
  NSMenu *one = [NSMenu new];
  one.autoenablesItems = NO;
  for (NSInteger i = 0; i < kSettingCount; i++) [self item:kSettings[i][1] name:[@"auditSweep:" stringByAppendingString:kSettings[i][0]] action:@selector(sweepChosen:) in:one].representedObject = kSettings[i][0];
  _sweepOne = [_more.menu addItemWithTitle:MVWord(@"Check With One Setting") action:nil keyEquivalent:@""];
  _sweepOne.submenu = one;
  [_more.menu addItem:NSMenuItem.separatorItem];
  _baseline = [self item:@"Baseline…" name:@"auditBaselineChoose" action:@selector(openBaseline:) in:_more.menu];
  _update = [self item:@"Update Baseline…" name:@"auditBaselineUpdate" action:@selector(updateBaseline:) in:_more.menu];
  _update.toolTip = MVWord(@"Writes this screen's findings to the baseline file, so only new ones count");
  _restore = MVPlaceButton(@"Restore Settings", @"auditRestore", self, @selector(restore:));
  _restore.toolTip = MVWord(@"Restores each setting the check changed");
  _restore.hidden = YES;
  // a check with settings under way says its step and its time, with Stop: the rows under say each step as it came
  _sweeping = MVNewWait(MVStyleSub, MVInspectorWidth);
  [_sweeping stopWith:@"Stop" name:@"auditSweepStop" target:self action:@selector(stopSweep:)];
  _sweeping.hidden = YES;
  _steps = [NSMutableArray array];
  [self enableActs];
  return @[_sweeping, _restore];
}

/// What stands to be done now: a sweep or a write while none runs, a baseline once a check names the app; and the wait
/// of one that runs.
- (void)enableActs {
  BOOL running = [_swept[@"sweep"] isEqual:@"running"];
  NSString *file = [_audit[@"baselineFile"] description];
  _sweepAll.enabled = _sweepOne.enabled = !running;
  for (NSMenuItem *one in _sweepOne.submenu.itemArray) one.enabled = !running;
  _restore.hidden = running || !MVAuditList(_swept[@"notRestored"]).count || [_putBack[@"ok"] isEqual:@YES];
  BOOL reading = [_audit[@"state"] isEqual:@"reading"];
  NSString *about = file.length ? file : MVWord(@"Chooses the baseline file this app's checks are judged against");
  _baseline.enabled = !reading && [[_told[@"summary"] description] length] > 0;
  _baseline.toolTip = reading ? MVWord(@"Waits for the check under way") : about;
  _update.enabled = file.length && !running;
  _update.hidden = !file.length;
  if (running && _sweeping.hidden) {
    _sweeping.since = [NSDate date];
    _sweeping.stop.enabled = YES;
  }
  _sweeping.hidden = !running;
  if (running && _sweeping.stop.enabled) _sweeping.words = _steps.count ? stepSaid(_steps.lastObject) : MVWord(@"Checking with settings");
}

/// Every setting, or the one chosen: asked first, as each changes the device until it is restored.
- (void)sweepAll:(id)sender {
  [self sweepOf:nil];
}

- (void)sweepChosen:(NSMenuItem *)sender {
  [self sweepOf:sender.representedObject];
}

- (void)sweepOf:(nullable NSString *)one {
  NSMutableArray<NSString *> *settings = [NSMutableArray array];
  for (NSInteger i = 0; i < kSettingCount; i++)
    if (!one.length || [one isEqual:kSettings[i][0]]) [settings addObject:kSettings[i][0]];
  [self askSweep:settings];
}

/// The settings a person agreed to, checked under each in turn.
- (void)sweep:(NSArray<NSString *> *)settings {
  NSMutableDictionary *m = [@{@"op": @"control", @"name": @"auditSweep", @"settings": settings, @"standard": _standard.selectedItem.representedObject ?: @""} mutableCopy];
  if ([_audit[@"baselineFile"] length]) m[@"baseline"] = _audit[@"baselineFile"];
  MVPaneSend(self, m);
}

/// Stop: the setting under way is restored and what was checked before it is told; the wait says so until it is.
- (void)stopSweep:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditSweepStop"});
  _sweeping.stop.enabled = NO;
  _sweeping.words = MVWord(@"Stopping…");
}

/// What the sweep could not restore, restored as `set_device restore` restores it.
- (void)restore:(id)sender {
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditRestore"});
  _restore.enabled = NO;
}

/// A JSON file chosen, as a project keeps its baseline in `.appdyno/a11y-baseline.json`. A panel takes the keyboard,
/// which a window kept behind never does: a test gives the file as a person would pick it.
- (void)openBaseline:(id)sender {
  if (MVPlaceIsBehind()) return MVOpenOutside(@"baseline panel");
  NSOpenPanel *panel = [NSOpenPanel openPanel];
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
  panel.allowedFileTypes = @[@"json"];
#pragma clang diagnostic pop
  panel.showsHiddenFiles = YES;
  NSString *file = [_audit[@"baselineFile"] description];
  if (file.length) panel.directoryURL = [NSURL fileURLWithPath:file.stringByDeletingLastPathComponent];
  [panel beginSheetModalForWindow:self.window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseOK) [self chooseBaseline:panel.URL.path];
                }];
}

- (void)chooseBaseline:(NSString *)file {
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditBaseline", @"file": file});
}

/// Update Baseline…: what it would put in and take out is asked of the parent first, and the person asked with it.
- (void)updateBaseline:(id)sender {
  if (![_audit[@"baselineFile"] length]) return;
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditBaselinePreview"});
  _update.enabled = NO;
}

/// The person's yes is the consent to write it: the parent's policy may still refuse the folder, and says so.
- (void)writeBaseline {
  NSString *file = [_audit[@"baselineFile"] description];
  if (!file.length) return;
  MVPaneSend(self, @{@"op": @"control", @"name": @"auditBaselineUpdate", @"file": file, @"standard": _standard.selectedItem.representedObject ?: @""});
  _update.enabled = NO;
  // its answer comes into the band anew, though it say what the last one said
  [_head clear];
}

- (void)swept:(NSDictionary *)m {
  if (m[@"line"]) [_steps addObject:[m[@"line"] description]];
  else if (m[@"restore"]) _putBack = m;
  else if (m[@"exported"]) {
    _exported = [m[@"exported"] description];
    _reveal.hidden = NO;
    _reveal.toolTip = [NSString stringWithFormat:@"%@\n%@", MVWord(@"Show in Finder"), [_exported stringByAbbreviatingWithTildeInPath]];
    // what was saved is said once, under the toolbar, with Show in Finder: under the head the next check took it away in
    // seconds. The folder button beside Export stays, as the folder does
    MVToastSaved(self.window, MVFormat(@"Saved to the Desktop as %@", @[_exported.lastPathComponent]), _exported);
  } else if (m[@"baselinePreview"]) {
    _update.enabled = YES;
    NSDictionary *preview = m[@"baselinePreview"];
    if ([preview[@"ok"] isEqual:@YES]) [self askUpdate:preview];
    else [_head tell:MVCapitalized(MVSentence([preview[@"text"] description] ?: @"")) what:@"" tone:MVAnswerFailed];
  } else if (m[@"baselineWrite"]) {
    // what the write put in and took out, or the refusal whole with what to do, in the band under the head
    BOOL wrote = [m[@"ok"] isEqual:@YES];
    NSString *text = [m[@"text"] description] ?: @"";
    [_head tell:wrote ? MVFindingWords(text) : MVCapitalized(MVSentence(text)) what:wrote || !m[@"hint"] ? @"" : MVSentence([m[@"hint"] description]) tone:wrote ? MVAnswerDone : MVAnswerFailed];
  } else {
    if ([m[@"sweep"] isEqual:@"running"]) [_steps removeAllObjects];
    _swept = m;
    _putBack = nil;
  }
  [self enableActs];
  _restore.enabled = YES;
  [self list];
}

/// A check with settings: its steps while it runs; then what each setting came to, what was not restored, plainly, and
/// what a setting showed that the screen as it is does not.
- (void)addSweepTo:(NSMutableArray<MVRow *> *)rows {
  if (!_swept) return;
  NSMutableArray<MVRow *> *steps = [NSMutableArray array];
  if ([_swept[@"sweep"] isEqual:@"running"]) {
    for (NSString *line in _steps) [steps addObject:lineRow(stepSaid(line), @"", nil)];
    if (!steps.count) [steps addObject:lineRow(MVWord(@"Auditing the screen shown"), @"", nil)];
    return [self add:steps counted:steps.count named:@"Checking with settings" closed:NO to:rows];
  }
  for (NSDictionary *ran in MVAuditList(_swept[@"ran"])) {
    NSString *outcome = [ran[@"outcome"] description] ?: @"";
    for (NSInteger i = 0; i < kSweptCount; i++)
      if ([outcome isEqual:kSwept[i][0]]) outcome = MVWord(kSwept[i][1]);
    NSString *why = ran[@"why"] ? [NSString stringWithFormat:@"%@ · %@", outcome, sweepSaid([ran[@"why"] description])] : outcome;
    [steps addObject:lineRow(MVSettingWords([ran[@"setting"] description] ?: @""), why, @"slider.horizontal.3")];
  }
  // what was not restored is said plainly, each with what it reads now, and Restore Settings stands beside it
  NSArray *left = MVAuditList(_swept[@"notRestored"]);
  for (NSString *one in left) {
    MVRow *row = lineRow(MVWord(@"Not restored"), sweepSaid(one), @"exclamationmark.triangle");
    row.tint = MVOrange();
    [steps addObject:row];
  }
  // a Stop says so, what was checked before it standing: the op's own words of a call stopped are an agent's
  if ([_swept[@"sweep"] isEqual:@"stopped"]) [steps addObject:lineRow(MVWord(@"Stopped"), MVWord(@"Nothing was checked with settings"), @"stop.circle")];
  else if ([_swept[@"stopped"] boolValue]) [steps addObject:lineRow(MVWord(@"Stopped"), MVWord(@"The rest were not tried"), @"stop.circle")];
  if ([_swept[@"ok"] isEqual:@NO] && ![_swept[@"sweep"] isEqual:@"stopped"]) [steps addObject:lineRow(saidOf(_swept), @"", @"xmark.circle")];
  else if (!left.count) [steps addObject:lineRow(MVWord(@"All restored"), @"", @"arrow.uturn.backward")];
  else if (!_putBack) [steps addObject:lineRow(MVWord(@"Not all restored"), MVWord(@"Restore Settings restores each setting the check changed"), nil)];
  if (_putBack) [steps addObject:lineRow(restoredSaid(_putBack), @"", [_putBack[@"ok"] isEqual:@YES] ? @"arrow.uturn.backward" : @"xmark.circle")];
  [self add:steps counted:MVAuditList(_swept[@"ran"]).count named:@"Settings checked" closed:NO to:rows];
  NSDictionary *names = [_swept[@"names"] isKindOfClass:NSDictionary.class] ? _swept[@"names"] : @{};
  NSMutableArray<MVRow *> *found = [NSMutableArray array];
  for (NSDictionary *f in MVAuditList(_swept[@"issues"])) [found addObject:[self rowOf:f names:names]];
  if ([_swept[@"truncated"] boolValue]) [found addObject:lineRow(MVWord(@"More were found than listed: the audit stopped at its limit"), @"", nil)];
  [self add:found counted:MVAuditList(_swept[@"issues"]).count named:@"Found under a setting" closed:NO to:rows];
}

@end
