// AI Clients: every client of the parent's list as it truly stands, what would change before it does, and a way back. All
// that a row knows comes from the parent; the words a client alone has, its name and how to check it, come from there too.
#import "HubPage.h"
#import "Place.h"
#import "Wait.h"
#import "Window.h"
#import "Words.h"

// while this place shows, for a client that connects with nobody touching the window; nothing runs while it does not
static const double kListSeconds = 2;
static const double kLookingWide = 480, kShowSeconds = 0.2, kStateMark = 14;

// `connected` is a call on record, however long ago: no process is watched, so no line says that it is connected now
/// A state is a symbol and a word as well as a colour.
static NSString *symbolOf(NSString *state) {
  return @{@"connected": @"checkmark.circle.fill", @"added": @"arrow.clockwise.circle.fill", @"refused": @"exclamationmark.triangle.fill", @"absent": @"minus.circle", @"browser": @"globe"}[state] ?: @"circle";
}

static NSColor *colorOf(NSString *state) {
  if ([state isEqual:@"connected"]) return MVGreen();
  return [state isEqual:@"added"] || [state isEqual:@"refused"] ? MVMarkAmber() : MVQuietColor();
}

static NSString *stateWords(NSDictionary *row) {
  NSString *state = row[@"state"];
  if ([state isEqual:@"connected"]) return [row[@"lastSaid"] length] ? [NSString stringWithFormat:@"Last call %@", row[@"lastSaid"]] : @"Has called a tool";
  NSDictionary *words = @{@"added": @"Added, restart it", @"open": @"Not added", @"refused": @"Its settings file cannot be edited", @"absent": @"Not installed on this Mac", @"browser": @"Runs in a browser: nothing to add here"};
  return words[state] ?: @"";
}

static NSString *changeLine(NSDictionary *done) {
  NSDictionary *words = @{@"added": @"Added. Restart it to see the change.", @"replaced": @"Updated. Restart it to see the change.", @"removed": @"Removed. Restart it to see the change.", @"undone": @"Undone."};
  return words[done[@"did"]] ?: @"";
}

static NSTextField *line(NSString *text, MVStyle style) {
  return MVParagraph(text, style);
}

static NSString *shownName(NSDictionary *row) {
  return MVSaid(@{@"en": row[@"name"], @"tr": row[@"tr"] ?: row[@"name"]});
}

/// The device a test found free, by its serial: the one whose screen a person can have read next.
static NSString *readOf(NSDictionary *told) {
  return [told[@"steps"] lastObject][@"read"];
}

@implementation MVClientsPane {
  NSStackView *_here, *_browser;
  NSTextField *_awayNames;
  NSView *_awayGroup, *_browserGroup;
  NSStackView *_hereGroup;
  /// Under its heading in the place of the rows, where no client is on this Mac.
  NSTextField *_noneHere;
  /// The server's token and what it means to give it out, from Start on: nothing to know while it is off.
  NSView *_whileOn;
  NSTextField *_listening, *_tokenText;
  MVInk *_serverMark;
  NSButton *_power, *_showToken, *_copyToken, *_copyAddress;
  NSTimer *_timer;
  /// nil till the parent first answers: a Mac with no client and one not looked at yet are told apart.
  NSArray<NSDictionary *> *_rows;
  NSArray<NSString *> *_browserNames;
  NSDictionary *_preview;
  NSMutableDictionary<NSString *, NSDictionary *> *_told;
  NSMutableSet<NSString *> *_trying;
  /// Of those, the ones whose entry was changed meanwhile: what the test finds is of the entry as it was.
  NSMutableSet<NSString *> *_passed;
  NSMutableDictionary<NSString *, NSTextField *> *_stateLines;
  NSString *_address, *_token, *_failure, *_fresh, *_near;
  NSData *_drawn;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _told = [NSMutableDictionary dictionary];
    _stateLines = [NSMutableDictionary dictionary];
    _trying = [NSMutableSet set];
    _passed = [NSMutableSet set];
    MVWaitView *wait = MVNewWait(MVStyleBody, kLookingWide);
    wait.words = MVWord(@"Looking for AI clients on this Mac…");
    _here = MVPlaceColumn(@[wait], 0);
    _awayNames = MVParagraph(@"", MVStyleBody);
    // a client's name is its own
    MVHoldContent(_awayNames);
    _browser = MVPlaceColumn(@[], 0);
    // in the column the rows over it keep for their words, with a mark of its own
    MVInk *none = [[MVInk alloc] initWithSymbol:symbolOf(@"absent") color:MVQuietColor() size:kStateMark];
    _awayGroup = MVPageSection(@"Not on This Mac", @[MVMarkedRow(none, _awayNames, MVPlaceColumn(@[_awayNames, MVParagraph(@"Open one once, and it comes up above.", MVStyleSub)], 1))]);
    _noneHere = MVParagraph(@"No AI client found on this Mac.", MVStyleBody);
    _noneHere.hidden = YES;
    _hereGroup = MVPageSection(@"On This Mac", @[_here, _noneHere]);
    _browserGroup = MVPageSection(@"In a Browser", @[_browser]);
    _awayGroup.hidden = _browserGroup.hidden = YES;
    NSStackView *column = MVPlaceColumn(@[MVPageHead(@"AI Clients", @"Connect an AI app, and it can see and drive your devices."), _hereGroup, _awayGroup, _browserGroup, [self server]], MVPageApart);
    // its head and the clients on this Mac stand in the pass that shows it, and the rest a part a pass after
    MVPlaceLater(column, 2);
    NSScrollView *page = MVPlacePage(column);
    page.frame = self.bounds;
    page.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self addSubview:page];
  }
  return self;
}

- (void)viewDidMoveToWindow {
  [_timer invalidate];
  _timer = nil;
  // a token shown is for the moment it was asked for
  _token = nil;
  [self showToken];
  if (!self.window) return;
  MVAskClients(@"list", @{});
  __weak MVClientsPane *weak = self;
  _timer = [NSTimer scheduledTimerWithTimeInterval:kListSeconds
                                           repeats:YES
                                             block:^(__unused NSTimer *timer) {
                                               if (weak) MVAskClients(@"list", @{});
                                             }];
}

- (void)show:(NSDictionary *)message {
  if (message[@"serverFailed"]) _failure = MVFormat(@"The server could not start: %@", @[message[@"serverFailed"]]);
  if (message[@"rows"]) {
    _rows = message[@"rows"];
    [self endNext];
    _browserNames = message[@"browser"] ?: @[];
    if (message[@"server"]) [self showServer:message[@"server"]];
    if (self.onNotes && message[@"notes"]) self.onNotes(message[@"notes"]);
  }
  if (message[@"preview"]) [self opened:message[@"preview"]];
  if (message[@"done"]) [self changed:message[@"done"]];
  if (message[@"tested"]) [self tested:message[@"tested"]];
  if (message[@"token"]) {
    _token = message[@"token"];
    [self showToken];
  }
  if (message[@"copy"]) [self copied:message[@"copy"]];
  if (self.onDoctor && message[@"doctor"]) self.onDoctor(message[@"doctor"]);
  [self drawRows];
}

/// What comes next for a client added here is over once it calls, or its entry is gone; what was done stands, with Undo.
- (void)endNext {
  for (NSDictionary *row in _rows) {
    NSDictionary *told = _told[row[@"name"]];
    BOOL waits = ![row[@"state"] isEqual:@"open"] && [row[@"last"] ?: NSNull.null isEqual:told[@"last"]];
    if (told[@"prompts"] && !waits) _told[row[@"name"]] = @{@"line": @"Added.", @"backup": told[@"backup"], @"ok": @YES, @"allows": told[@"allows"]};
  }
}

- (void)opened:(NSDictionary *)preview {
  _preview = preview;
  _fresh = preview[@"client"];
  [_told removeObjectForKey:preview[@"client"]];
}

- (void)changed:(NSDictionary *)done {
  _preview = nil;
  _fresh = done[@"client"];
  if ([_trying containsObject:done[@"client"]]) [_passed addObject:done[@"client"]];
  NSMutableDictionary *told = [@{@"line": changeLine(done), @"backup": done[@"backup"] ?: NSNull.null, @"ok": @YES, @"allows": done[@"allows"] ?: @{}} mutableCopy];
  // a restart is not all there is to know of a client just added; a call on record by now is of the time before
  NSDictionary *row = [_rows filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"name == %@", done[@"client"]]].firstObject;
  if ([done[@"did"] isEqual:@"added"]) [told addEntriesFromDictionary:@{@"next": @"Then ask it for something: Help has prompts to copy.", @"prompts": @YES, @"last": row[@"last"] ?: NSNull.null}];
  _told[done[@"client"]] = told;
  MVAnnounce(changeLine(done));
}

- (void)fillDevice:(NSDictionary *)device {
  _near = device[@"serial"];
}

- (void)tested:(NSDictionary *)tested {
  NSString *name = tested[@"client"];
  // a change that failed says so with a line of its own; a test's words would take the change's, and its Undo with them
  if ([_passed containsObject:name] && !tested[@"line"]) {
    if ([tested[@"going"] boolValue]) return;
    [_passed removeObject:name];
    [_trying removeObject:name];
    return;
  }
  if (!_told[name]) _fresh = name;
  _told[name] = tested;
  // a step found, with more to come: Test stays under way
  if ([tested[@"going"] boolValue]) return;
  [_trying removeObject:name];
  MVAnnounce(tested[@"said"]);
}

/// All a drawing depends on. How long ago a call was changes at every look, and goes straight into its label.
- (NSData *)drawing {
  NSMutableArray *rows = [NSMutableArray array];
  for (NSDictionary *row in _rows) {
    NSMutableDictionary *still = [row mutableCopy];
    [still removeObjectForKey:@"lastSaid"];
    [rows addObject:still];
  }
  return [NSJSONSerialization dataWithJSONObject:@[rows, _preview ?: @{}, _told, _trying.allObjects] options:NSJSONWritingSortedKeys error:NULL];
}

/// Rows are made again only when what they say changed: a look at the parent must not take a button from under a pointer.
- (void)drawRows {
  if (!_rows) return;
  NSData *now = [self drawing];
  if ([now isEqual:_drawn]) {
    for (NSDictionary *row in _rows) _stateLines[row[@"name"]].stringValue = stateWords(row);
    return;
  }
  _drawn = now;
  [_stateLines removeAllObjects];
  NSMutableArray<NSView *> *here = [NSMutableArray array], *browser = [NSMutableArray array];
  NSMutableArray<NSString *> *away = [NSMutableArray array];
  for (NSDictionary *row in _rows) {
    if ([row[@"state"] isEqual:@"absent"]) [away addObject:shownName(row)];
    else [([_browserNames containsObject:row[@"name"]] ? browser : here) addObject:[self rowFor:row]];
  }
  MVFillPageRows(_here, here, MVPageWords);
  MVFillPageRows(_browser, browser, MVPageWords);
  _awayNames.stringValue = [away componentsJoinedByString:@", "];
  _awayGroup.hidden = away.count == 0;
  _here.hidden = here.count == 0;
  _noneHere.hidden = here.count > 0;
  _browserGroup.hidden = browser.count == 0;
  _fresh = nil;
}

- (NSButton *)button:(NSString *)title do:(NSString *)what for:(NSString *)name {
  return MVPlaceButton(title, [NSString stringWithFormat:@"%@:%@", what, name], self, @selector(rowClicked:));
}

- (NSArray<NSButton *> *)buttonsOf:(NSDictionary *)row browser:(BOOL)browser {
  NSString *state = row[@"state"], *name = row[@"name"];
  NSMutableArray<NSButton *> *buttons = [NSMutableArray array];
  BOOL has = [state isEqual:@"connected"] || [state isEqual:@"added"];
  // one that called and is on no list has no entry to try
  if ((has && row[@"file"]) || browser) {
    NSButton *test = [self button:[_trying containsObject:name] ? @"Testing…" : @"Test" do:@"test" for:name];
    test.enabled = ![_trying containsObject:name];
    [buttons addObject:test];
  }
  if (browser || !row[@"file"]) return buttons;
  if ([row[@"stale"] boolValue]) [buttons addObject:[self button:@"Update" do:@"add" for:name]];
  if (has) [buttons addObject:[self button:@"Remove" do:@"remove" for:name]];
  if ([state isEqual:@"open"]) [buttons addObject:[self button:@"Add" do:@"add" for:name]];
  if ([state isEqual:@"refused"]) [buttons addObject:[self button:@"Show in Finder" do:@"show" for:name]];
  return buttons;
}

- (NSView *)rowFor:(NSDictionary *)row {
  NSString *name = row[@"name"];
  BOOL browser = [_browserNames containsObject:name];
  // how it stands is the row's own mark
  MVInk *state = [[MVInk alloc] initWithSymbol:symbolOf(row[@"state"]) color:colorOf(row[@"state"]) size:kStateMark];
  _stateLines[name] = MVText(stateWords(row), MVStyleSub);
  // a client's name is its own, or the one the parent gives in Turkish
  NSTextField *title = MVContentText(shownName(row), MVStyleBody);
  NSMutableArray<NSView *> *buttons = [NSMutableArray array];
  for (NSButton *button in [self buttonsOf:row browser:browser]) [buttons addObject:MVSaidOf(button, shownName(row))];
  NSMutableArray<NSView *> *parts = [NSMutableArray arrayWithObject:MVPlaceRow(MVPlaceColumn(@[title, _stateLines[name]], 1), buttons)];
  NSMutableArray<NSView *> *below = [NSMutableArray array];
  if ([_preview[@"client"] isEqual:name]) [below addObject:[self previewOf:_preview]];
  if (_told[name]) [below addObject:[self toldOf:_told[name] row:row]];
  // each client keeps its own in another hidden folder. What a parser made of the file is under the pointer: the words
  // of a program say nothing of what to do
  BOOL refused = [row[@"state"] isEqual:@"refused"] && row[@"file"];
  if (refused) [below addObject:line(MVFormat(@"Correct %@, and Appdyno can be added here.", @[[row[@"file"] stringByAbbreviatingWithTildeInPath]]), MVStyleSub)];
  if (refused && row[@"why"]) title.toolTip = state.toolTip = _stateLines[name].toolTip = below.lastObject.toolTip = MVSentence(row[@"why"]);
  else if (row[@"why"]) [below addObject:line(MVSentence(row[@"why"]), MVStyleSub)];
  if (below.count) {
    NSView *more = MVPlaceColumn(below, 8);
    [parts addObject:more];
    more.wantsLayer = YES;
    // only what just came: a row drawn again for another's sake stays as it stood
    if ([_fresh isEqual:name]) MVFade(more.layer, 0, 1, kShowSeconds);
  }
  return MVMarkedRow(state, title, MVPlaceColumn(parts, refused ? 2 : 8));
}

/// The exact lines, before anything happens to the file.
- (NSView *)previewOf:(NSDictionary *)preview {
  NSString *name = preview[@"client"];
  BOOL remove = [preview[@"remove"] boolValue], update = [preview[@"did"] isEqual:@"replaced"];
  NSString *lead = remove ? @"Takes this out of %@:" : update ? @"Changes this in %@:"
                                                              : @"Adds this to %@:";
  NSTextField *where = line([NSString stringWithFormat:lead, [preview[@"file"] stringByAbbreviatingWithTildeInPath]], MVStyleSub);
  NSView *lines = MVCard(MVCodeText([preview[@"lines"] componentsJoinedByString:@"\n"]), 8);
  NSTextField *promise = line([preview[@"backup"] boolValue] ? @"Nothing else changes, and a changed file keeps a backup beside it." : @"Nothing else changes.", MVStyleSub);
  NSStackView *buttons = [NSStackView stackViewWithViews:@[]];
  [buttons addView:[NSView new] inGravity:NSStackViewGravityLeading];
  NSButton *cancel = [self button:@"Cancel" do:@"cancel" for:name];
  cancel.keyEquivalent = @"\e";
  [buttons addView:cancel inGravity:NSStackViewGravityTrailing];
  NSButton *apply = MVPlacePrimary(remove ? @"Remove" : update ? @"Update"
                                                               : @"Add",
                                   [@"apply:" stringByAppendingString:name], self, @selector(rowClicked:));
  apply.keyEquivalent = @"\r";
  apply.hasDestructiveAction = remove;
  [buttons addView:apply inGravity:NSStackViewGravityTrailing];
  return MVPlaceColumn(@[where, lines, promise, buttons], 6);
}

/// What came of a change or a test: what it found, whether the client asks before a tool now, and what to do next.
- (NSView *)toldOf:(NSDictionary *)told row:(NSDictionary *)row {
  NSMutableArray<NSView *> *parts = [NSMutableArray array];
  NSString *said = told[@"said"] ?: told[@"line"];
  BOOL ok = [told[@"ok"] boolValue];
  // what a test found that Update fixes, a click away: it shows the lines first, as Add does
  NSButton *act = [told[@"fix"] boolValue] ? [self button:@"Update" do:@"add" for:row[@"name"]] : nil;
  if (readOf(told) && ![_trying containsObject:row[@"name"]]) act = [self button:@"Read Its Screen" do:@"read" for:row[@"name"]];
  MVInk *mark = [[MVInk alloc] initWithSymbol:ok ? @"checkmark" : @"xmark.octagon.fill" color:ok ? MVGreen() : MVRed() size:12];
  NSTextField *words = line(said, MVStyleCallout);
  NSStackView *first = [NSStackView stackViewWithViews:@[mark, words]];
  first.spacing = 6;
  first.alignment = NSLayoutAttributeCenterY;
  if (row[@"undo"] && [row[@"undo"] boolValue] && told[@"line"]) [first addView:[self button:@"Undo" do:@"undo" for:row[@"name"]] inGravity:NSStackViewGravityTrailing];
  NSArray<NSDictionary *> *steps = told[@"steps"];
  [parts addObject:steps.count ? MVClientSteps(steps, act) : first];
  NSTextField *next = [told[@"next"] length] ? line(told[@"next"], MVStyleSub) : nil;
  if (next) [parts addObject:told[@"prompts"] ? MVPlaceRow(next, @[MVSaidOf([self button:@"Open Help" do:@"prompts" for:row[@"name"]], shownName(row))]) : next];
  if ([told[@"tail"] length]) [parts addObject:MVCard(MVCodeText(told[@"tail"]), 8)];
  if ([told[@"backup"] isKindOfClass:NSString.class]) [parts addObject:line([NSString stringWithFormat:@"Backup: %@", [told[@"backup"] stringByAbbreviatingWithTildeInPath]], MVStyleSub)];
  if (ok && ![told[@"going"] boolValue] && row[@"check"] && ![row[@"state"] isEqual:@"open"]) [parts addObject:MVNoteText([[NSString stringWithFormat:@"%@ %@ %@", MVSaid(told[@"allows"] ?: @{}), MVWord(@"To check:"), MVSaid(row[@"check"])] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet])];
  return MVPlaceColumn(parts, 4);
}

- (void)rowClicked:(NSButton *)sender {
  NSRange split = [sender.identifier rangeOfString:@":"];
  NSString *what = [sender.identifier substringToIndex:split.location], *name = [sender.identifier substringFromIndex:NSMaxRange(split)];
  if ([what isEqual:@"cancel"]) {
    _preview = nil;
    return [self drawRows];
  }
  if ([what isEqual:@"show"]) return [self showFileOf:name];
  if ([what isEqual:@"prompts"]) return self.onPrompts ? self.onPrompts() : (void)0;
  if ([what isEqual:@"add"] || [what isEqual:@"remove"]) return MVAskClients(@"preview", @{@"client": name, @"remove": @([what isEqual:@"remove"])});
  if ([what isEqual:@"apply"]) return MVAskClients(@"change", @{@"client": name, @"remove": _preview[@"remove"] ?: @NO});
  if ([what isEqual:@"undo"]) return MVAskClients(@"undo", @{@"client": name});
  if ([what isEqual:@"test"] || [what isEqual:@"read"]) {
    NSMutableDictionary *asked = [@{@"client": name} mutableCopy];
    // the device its button named, whose screen a person asks for; what the test found stands till then
    if ([what isEqual:@"read"]) asked[@"read"] = readOf(_told[name]);
    else [_told removeObjectForKey:name];
    if (_near) asked[@"near"] = _near;
    [_trying addObject:name];
    [self drawRows];
    MVAskClients(@"test", asked);
  }
}

/// The settings file a person has to correct, where Finder shows it, a hidden folder's too.
- (void)showFileOf:(NSString *)name {
  for (NSDictionary *row in _rows) {
    if (![row[@"name"] isEqual:name] || !row[@"file"]) continue;
    if (MVPlaceIsBehind()) return MVOpenOutside(row[@"file"]);
    return [NSWorkspace.sharedWorkspace activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:row[@"file"]]]];
  }
}

/// The server a client in a browser needs: how it stands and Start Server, and the rest once it is asked for. A page of
/// words of what a token gives stood under a server that was off.
- (NSView *)server {
  _serverMark = [[MVInk alloc] initWithSymbol:@"circle" color:MVQuietColor() size:kStateMark];
  _listening = MVText(@"Off", MVStyleBody);
  // an address, and what failed, as they are
  MVHoldContent(_listening);
  _power = MVPlaceButton(@"Start Server", @"serverPower", self, @selector(powerClicked:));
  _copyAddress = MVPlaceButton(@"Copy Address", @"copyAddress", self, @selector(copyAddress:));
  _copyAddress.hidden = YES;
  NSView *state = MVMarkedRow(_serverMark, _listening, MVPlaceRow(_listening, @[_copyAddress, _power]));
  _tokenText = MVCodeText(@"");
  _showToken = MVPlaceButton(@"Show", @"showToken", self, @selector(tokenClicked:));
  _copyToken = MVPlaceButton(@"Copy", @"copyToken", self, @selector(copyToken:));
  NSButton *renew = MVPlaceButton(@"New Token", @"newToken", self, @selector(renewClicked:));
  NSView *token = MVPlaceRow(MVPlaceColumn(@[MVText(@"Token", MVStyleBody), _tokenText], 2), @[_showToken, _copyToken, renew]);
  [self showToken];
  NSStackView *all = MVPlaceColumn(@[MVCard(token, 8), MVText(@"What a token gives", MVStyleStrong), MVParagraph(@"Whoever has the address and the token drives your devices. Not just one app: they can read whatever a screen shows, type, install and remove apps, open links, change settings, and read and write files on this Mac where a tool takes a path.", MVStyleCallout), MVText(@"What a tunnel means", MVStyleStrong), MVParagraph(@"This server listens on this Mac alone, and a browser client runs in its maker's cloud. A tunnel, which you run and stop yourself, gives the server a public address. The client's maker sees what the tools return, so assume it sees the screen.", MVStyleCallout), MVParagraph(@"Use a test device with test accounts, and stop the tunnel when you are done. If the address or the token got out, make a new token.", MVStyleCallout), MVParagraph(@"One client at a time: once it has called a tool, it holds the server until 10 minutes after its last call.", MVStyleCallout)], 8);
  for (NSUInteger at = 1; at < 5; at += 2) [all setCustomSpacing:4 afterView:all.arrangedSubviews[at]];
  for (NSUInteger at = 0; at < 4; at += 2) [all setCustomSpacing:16 afterView:all.arrangedSubviews[at]];
  all.hidden = YES;
  _whileOn = all;
  NSTextField *about = MVParagraph(@"For an AI client in a browser.", MVStyleBody);
  NSStackView *section = MVPageSection(@"HTTP Server", @[about, state, all]);
  [section setCustomSpacing:0 afterView:about];
  return section;
}

- (void)showServer:(NSDictionary *)server {
  _address = server[@"address"];
  BOOL on = _address.length > 0;
  if (on) _failure = nil;
  [_serverMark paint:on ? @"circle.fill" : _failure ? @"xmark.octagon.fill"
                                                    : @"circle"
               color:on ? MVGreen() : _failure ? MVRed()
                                               : MVQuietColor()];
  NSString *listening = _failure ?: MVWord(@"Off");
  if (on) listening = MVFormat(@"Listening on %@", @[_address]);
  _listening.stringValue = listening;
  BOOL starting = [server[@"starting"] boolValue];
  _power.title = MVWord(on ? @"Stop Server" : starting ? @"Starting…"
                                                       : @"Start Server");
  _power.enabled = !starting;
  _copyAddress.hidden = !on;
  // read before the address can be copied, as it starts
  _whileOn.hidden = !on && !starting;
}

- (void)showToken {
  _tokenText.stringValue = _token ?: @"••••••••••••••••••••••••";
  _showToken.title = MVWord(_token ? @"Hide" : @"Show");
  _tokenText.accessibilityLabel = MVWord(_token ? @"Token" : @"Token, hidden");
}

- (void)powerClicked:(id)sender {
  _failure = nil;
  MVAskClients(_address.length ? @"stop" : @"start", @{});
}

- (void)tokenClicked:(id)sender {
  if (!_token) return MVAskClients(@"token", @{});
  _token = nil;
  [self showToken];
}

- (void)copyToken:(id)sender {
  MVAskClients(@"copyToken", @{});
}

- (void)renewClicked:(id)sender {
  _token = nil;
  [self showToken];
  MVAskClients(@"renewToken", @{});
}

- (void)copyAddress:(NSButton *)sender {
  if (!_address) return;
  MVCopyText(_address, MVPlaceBoard());
  MVSayCopied(sender);
}

/// A clipboard manager is asked not to keep this.
- (void)copied:(NSString *)text {
  NSPasteboard *board = MVPlaceBoard();
  MVCopyText(text, board);
  [board setString:@"" forType:@"org.nspasteboard.ConcealedType"];
  MVSayCopied(_copyToken);
}

@end
