// What a person does in the Network pane: starts and stops a capture, chooses what it keeps and shows, and acts on the
// capture and on one request, each by the name the parent takes it by.
#import "Defaults.h"
#import "NetworkColumns.h"
#import "NetworkMark.h"
#import "NetworkSources.h"
#import "NetworkWhere.h"
#import "Open.h"
#import "Place.h"
#import "Toast.h"
#import "WindowParts.h"
#import "Words.h"

static NSString *const kBodiesKept = @"networkBodies";

/// Of those chosen, in a file of their own: a HAR, or their endpoints.
static BOOL savesSome(NSString *name) {
  return [name isEqual:@"networkSaveSome"] || [name isEqual:@"networkApi"];
}

@implementation MVNetworkPane (Acts)

/// A menu kept off every screen would open on a person's: a window kept behind opens none, and its items are chosen by name.
- (void)openMenu:(id)sender {
  if (MVPlaceIsBehind()) return;
  [_menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0, NSHeight(_more.bounds) + 4) inView:_more];
}

/// Not while a HAR holds the list: nothing acts on the capture from the file's requests.
- (BOOL)probing {
  return !_har && ([_capturing isEqual:@"probe"] || (_capturing && _own));
}

- (BOOL)holdsMessages {
  return self.probing || _har || _kept;
}

- (BOOL)acts:(NSString *)name {
  return self.probing || (_kept && !_har && ([name isEqual:@"networkSave"] || [name isEqual:@"networkClear"]));
}

- (nullable NSDictionary *)entryOf:(nullable NSString *)key {
  NSUInteger at = MVNetworkPlaceOf(_entries, key);
  return at == NSNotFound ? nil : _entries[at];
}

/// A socket's or a stream's messages, asked of the op while its tab shows, of the capture, of one that was stopped and
/// kept, or of a file: again as more come, as its row counts them, and as a person's words change.
- (void)followMessages {
  NSString *key = _list.selected.key;
  NSDictionary *e = [self entryOf:key];
  // what was asked of one shown before is asked again when it is shown again: the card forgot it as another was chosen
  if (!self.holdsMessages || ![e[@"kind"] isKindOfClass:NSString.class] || ![_detailView.tab isEqual:@"networkMessages"]) {
    _messagesAsked = nil;
    return;
  }
  NSDictionary *counted = [e[@"messages"] isKindOfClass:NSDictionary.class] ? e[@"messages"] : @{};
  NSString *words = _detailView.messageWords;
  NSString *asked = [NSString stringWithFormat:@"%@ %@ %@ %@", key, counted[@"in"], counted[@"out"], words];
  if ([asked isEqual:_messagesAsked]) return;
  _messagesAsked = asked;
  if (words.length) MVPaneSend(self, @{@"op": @"control", @"name": @"networkMessages", @"id": @(key.integerValue), @"words": words});
  else MVPaneSend(self, @{@"op": @"control", @"name": @"networkMessages", @"id": @(key.integerValue)});
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
  // File › Open…, which a file read only needs no capture for
  if (item.action == @selector(openDocument:)) {
    item.title = MVOpenName(MVHarKinds());
    return YES;
  }
  if (item.action == @selector(control:)) return [item.representedObject isEqual:@"find"] && _filter.enabled;
  if (item.action == @selector(toggleBar:)) return MVValidateBarItem(item, _home);
  if (item.action == @selector(toggleSidebar:)) return [self validateSidebar:item];
  NSString *name = item.identifier;
  if (MVNetworkMarkChosen(name)) {
    NSString *key = item.menu.supermenu == _list.rowMenu ? _menuKey : _list.selected.key;
    MVNetworkMarkState(item, [self markOf:key]);
    return ![self whyOff:name on:key];
  }
  // a row's menu acts on the row it opened on; the menu bar's on the request chosen
  if ([MVNetworkDeedNames() containsObject:name]) {
    NSString *key = item.menu == _list.rowMenu ? _menuKey : _list.selected.key;
    BOOL valid = MVNetworkDeedValid(item, [self whyOff:name on:key], _real);
    item.title = [self titleOf:name on:key];
    return valid;
  }
  if ([name isEqual:@"networkRules"]) {
    item.title = MVWord(_onRules ? @"Hide Rules" : @"Show Rules");
    return (self.setsRules && !_har) || _onRules;
  }
  if ([name isEqual:@"networkNew"]) {
    item.toolTip = self.whyNoNew ? MVWord(self.whyNoNew) : nil;
    return !self.whyNoNew;
  }
  if ([name isEqual:@"networkCondition"]) {
    item.toolTip = self.whyNoAsk ? MVWord(self.whyNoAsk) : nil;
    return !self.whyNoAsk;
  }
  if ([name isEqual:@"networkKeptConditions"]) return _conditions.keepsAny && !self.whyNoAsk;
  if ([name isEqual:@"networkGo"]) {
    item.title = _har ? MVWord(@"Close HAR") : MVWord(_capturing ? @"Stop Capture" : @"Start Capture");
    return _har || _go.enabled;
  }
  if ([name isEqual:@"networkRead"]) return !_again.hidden;
  if ([name hasPrefix:@"networkPhone"]) return [self validPhone:item];
  if (item.action == @selector(choiceChosen:)) return [name isEqual:@"networkWay"] ? !_capturing && !_har : self.setsRules && !_har;
  if ([name isEqual:@"networkLayout"]) return [self validateLayout:item];
  if ([name isEqual:@"networkSidebar"]) return [self validateSidebar:item];
  if ([name isEqual:@"networkSpread"]) return [self validateSpread:item];
  if ([name isEqual:@"networkFold"]) {
    BOOL grouped = _list.grouping != MVNetworkGroupingNone;
    item.title = MVWord(grouped && _list.allClosed ? @"Expand All" : @"Collapse All");
    return grouped && !_onRules && _list.rows.count;
  }
  if (item.action == @selector(findChosen:)) return [_detailView finds:item.tag];
  if (item.action == @selector(tabStepped:)) return !_detailView.hidden && _detailView.tabs;
  // a file says nothing of what was done on a device
  if (_har && [name isEqual:@"networkByAct"]) return NO;
  BOOL sorts = [name isEqual:[@"networkSort" stringByAppendingString:_list.sortKey.capitalizedString]];
  item.state = sorts || [name isEqual:MVNetworkGroupingName(_list.grouping)] || (_real && [name isEqual:@"networkReal"]) ? NSControlStateValueOn : NSControlStateValueOff;
  return [self acts:name] || [name hasPrefix:@"networkBy"] || [name hasPrefix:@"networkSort"];
}

- (void)menuChosen:(NSMenuItem *)item {
  [self choose:item.identifier];
}

/// What was sent shows as it was sent, in this window alone and only while a person keeps it so: the pane's own button
/// wears the mark of it, and the request chosen is asked for again.
- (void)setReal:(BOOL)real {
  _real = real;
  _more.symbol = real ? @"eye.circle.fill" : @"ellipsis.circle";
  _more.hue = real ? MVOrange() : nil;
  _more.toolTip = MVWord(real ? @"More. Real values show in this window." : @"More");
  _askedKey = _heldAsked = nil;
  _parts = nil;
}

/// One at a time: a second press would race the first for what the pane says. Each does at once what it says.
- (void)go:(id)sender {
  if (_answer.waiting) return;
  if (_har) return [self closeHar];
  if (_capturing) return [self stop];
  [self start];
}

- (void)start {
  NSInteger chosen = _way.indexOfSelectedItem;
  if (chosen < 0 || chosen >= (NSInteger)_ways.count) return;
  if ([_ways[chosen] isEqual:MVNetworkWifi]) return [self connectPhone];
  _asksStart = YES;
  _pinsLeft = _pins.count;
  _unstarted = nil;
  [self foot:@{@"sending": MVWord(@"Starting the capture")}];
  [self layOut];
  // the box stands where the way chosen keeps them: the probe, a Flutter app's own profile, and appdyno's proxy
  if (!_bodies.hidden && _bodies.state == NSControlStateValueOn) MVPaneSend(self, @{@"op": @"control", @"name": @"networkStart", @"via": _ways[chosen], @"bodies": @YES});
  else MVPaneSend(self, @{@"op": @"control", @"name": @"networkStart", @"via": _ways[chosen]});
}

/// A person's choice of what a capture keeps holds for the next one too; a window kept behind for a test keeps nothing.
- (void)bodiesChosen:(id)sender {
  if (!MVPlaceIsBehind()) [MVDefaults() setBool:_bodies.state == NSControlStateValueOn forKey:kBodiesKept];
}

- (void)send:(NSString *)name {
  MVPaneSend(self, @{@"op": @"control", @"name": name});
}

/// A deed of the card's head, or of the menu bar: the request it acts on is the one chosen.
- (void)detailAct:(NSString *)name {
  if ([name isEqual:@"networkMessages"]) return [self followMessages];
  if ([name isEqual:@"networkReal"]) return [self choose:name];
  BOOL carded = _detailView && !_detailView.hiddenOrHasHiddenAncestor;
  [self act:name on:_list.selected.key in:carded ? _detailView : _list];
}

/// The menu bar's Network menu, while the window is key; and its File items.
- (void)deedChosen:(NSMenuItem *)item {
  [self detailAct:item.identifier];
}

- (void)fileChosen:(NSMenuItem *)item {
  [self choose:item.identifier];
}

/// What an editor says. It asks for its parts as this window shows values; what it sends says itself how it was shown.
- (void)heldSent:(NSDictionary *)control {
  NSMutableDictionary *m = [control mutableCopy];
  if (_real && [@[@"networkHeld", @"networkRepeatForm"] containsObject:control[@"name"]]) m[@"real"] = @YES;
  MVPaneSend(self, m);
}

/// Edit's find in what the card shows.
- (void)findChosen:(NSMenuItem *)item {
  [_detailView find:item.tag];
}

- (void)tabStepped:(NSMenuItem *)item {
  [_detailView stepTab:item.tag];
}

/// ⌘C in the list: the address of each request chosen, a line each, in the list's order.
- (void)copyChosen {
  NSSet<NSString *> *chosen = [NSSet setWithArray:_list.selectedKeys];
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  for (MVRow *row in _list.shown)
    if (row.key && [chosen containsObject:row.key]) [lines addObject:[self addressShown:row.key]];
  if (!lines.count) return;
  MVCopyText([lines componentsJoinedByString:@"\n"], MVPlaceBoard());
  MVToast(_list, MVWord(@"Copied"), nil, nil);
}

- (void)readAgain:(id)sender {
  [self send:@"networkRead"];
}

- (void)wayChosen:(id)sender {
  _unstarted = nil;
  [self layOut];
}

- (void)chooseRequest:(NSString *)key {
  NSArray<NSString *> *keys = [key componentsSeparatedByString:@","];
  if (keys.count > 1) return [_list selectKeys:keys];
  [_list selectKey:key];
}

/// Esc in the list: the request chosen is left, and its card closes.
- (void)leave {
  [_list selectKey:nil];
  [self showDetail:nil];
}

/// Why a deed on a request listed, or held in a window of its own, is off, or nil where it acts. One place decides it
/// for the card's buttons and its More, a row's menu, the menu bar and its keys, so that none offers what another refuses.
- (nullable NSString *)whyOff:(NSString *)name on:(nullable NSString *)key {
  // of those chosen, what has ended is saved
  if (savesSome(name)) key = [self endedOf:key];
  return [self whyOff:name entry:[self entryOf:key] ?: [self openedEntry:key]];
}

/// The same, of a request already found: a row's are asked as each row is made, of thousands listed.
- (nullable NSString *)whyOff:(NSString *)name entry:(nullable NSDictionary *)e {
  BOOL marks = MVNetworkMarkChosen(name) || [name isEqual:@"networkColor"] || [name isEqual:@"networkNote"];
  if (!e) return @"Choose a request first";
  // what is compared is read from the parts a capture or a file keeps
  if ([name isEqual:@"networkCompare"]) return [self whyNotCompared:e key:[e[@"id"] description]];
  if ([@[@"networkRequestWindow", @"networkCopyUrl", @"networkOnlyHost", @"networkHideHost"] containsObject:name]) return nil;
  // kept, and saved of a file's too, and of a capture of any kind that lists requests, or that is held here past its stop
  BOOL saves = savesSome(name);
  if (saves || marks || [name isEqual:@"networkPin"]) {
    if (!_har && !_kept && !MVNetworkLists(_capturing)) return _capturing ? @"Only the host is known" : @"Requires an active capture";
    return saves && [e[@"inFlight"] boolValue] ? @"No response yet" : nil;
  }
  BOOL mocks = [name isEqual:@"networkMockFrom"], copies = MVNetworkCopies(name);
  // a file holds each request whole, to copy or to make a rule of; one read with no device chosen has no window for it
  if (_har && !copies && (!mocks || _fileAlone)) return mocks ? kHarNoRule : kHarOnly;
  // a host passed unread has no request to copy or answer to make a rule of
  if ([e[@"how"] isEqual:@"passed"]) return @"Only the host is known";
  // a capture kept past its stop holds each request whole too; the rule's form says that it needs a capture to be set,
  // and one sent again needs the capture itself
  if (!self.probing && !((_har || _kept) && (copies || mocks))) return @"Requires an active capture";
  BOOL repeats = [name isEqual:@"networkRepeat"] || [name isEqual:@"networkEditRepeat"] || [name isEqual:@"networkRepeatSome"];
  if ((repeats || mocks) && [e[@"kind"] isKindOfClass:NSString.class]) return @"WebSockets and streams cannot be repeated or answered by a rule";
  // ⌘↩ is the open form's Save
  if (repeats && _onRules && _rules.editing) return @"Close the open rule first";
  return repeats && [e[@"inFlight"] boolValue] ? @"No response yet" : nil;
}

- (void)act:(NSString *)name on:(nullable NSString *)key {
  [self act:name on:key in:_list];
}

/// What is done to one request, by the name the parent takes it by, or here where the window can do it alone: its
/// address copied, the list narrowed to its host or without it, the request in a window of its own, and compared.
- (void)act:(NSString *)name on:(nullable NSString *)key in:(NSResponder *)at {
  BOOL own = [at isKindOfClass:NSWindow.class];
  NSWindow *window = own ? (NSWindow *)at : _home;
  if ([self whyOff:name on:key]) return;
  NSDictionary *e = [self entryOf:key] ?: [self openedEntry:key];
  NSURL *url = [NSURL URLWithString:MVNetworkPlain(e[@"url"])];
  if ([name isEqual:@"networkRequestWindow"]) return [self openRequest:key];
  if ([name isEqual:@"networkCompare"]) return [self compareOn:key];
  if ([name isEqual:@"networkRepeatSome"]) return e ? [self repeatSome:e at:own ? window.contentView : (NSView *)at] : (void)0;
  // every one chosen from the list, and from a window of its own that request alone
  NSArray<NSString *> *all = !own ? [self deedKeys:key] : key ? @[key]
                                                              : @[];
  if ([name isEqual:@"networkPin"]) return [self turnKept:all];
  if (MVNetworkMarkChosen(name)) return [self mark:all with:@{@"color": MVNetworkMarkChosen(name)}];
  if ([name isEqual:@"networkNote"]) return [self noteOn:all at:own ? window.contentView : (NSView *)at];
  if (savesSome(name)) return [self saveSome:all as:name on:window];
  if ([name isEqual:@"networkCopyUrl"]) {
    MVCopyText([self addressShown:key], MVPlaceBoard());
    MVToast(at, MVWord(@"Copied"), nil, nil);
    return;
  }
  if ([name isEqual:@"networkOnlyHost"]) {
    _filter.words = url.host ?: @"";
    return;
  }
  if ([name isEqual:@"networkHideHost"]) {
    // the host as its column says it, which is what a row is judged by, of a request the list has no more too
    NSString *host = e ? MVNetworkHostOf(MVNetworkRow(e, 0)) : nil;
    if (!host.length) return;
    return [_scope hide:YES hosts:@[host]];
  }
  // a rule that holds what is like it: its requests, or their answers; and its parts for the editor, to send it again
  BOOL answers = [name isEqual:@"networkHoldAnswers"], editing = [name isEqual:@"networkEditRepeat"];
  BOOL copies = MVNetworkCopies(name);
  NSMutableDictionary *m = [@{@"op": @"control", @"name": answers ? @"networkHoldFrom" : editing ? @"networkRepeatForm"
                                                                                                 : name,
                              @"id": @(key.integerValue)} mutableCopy];
  if (answers) m[@"answer"] = @YES;
  if ((copies || editing) && _real) m[@"real"] = @YES;
  if (copies) _copyAt = at;
  MVPaneSend(self, m);
}

/// A value of a body on a card: the requests that hold it alone, or a rule that answers with another in its place; or
/// the key of a request, whose answer a rule is to give this one.
- (void)act:(NSString *)name value:(NSString *)said on:(nullable NSString *)key {
  if ([name isEqual:@"networkOnlyValue"]) {
    // a search is of words: a value of several lines is found by them all
    _filter.words = [[said componentsSeparatedByCharactersInSet:NSCharacterSet.newlineCharacterSet] componentsJoinedByString:@" "];
    return;
  }
  if ([self whyOff:@"networkMockFrom" on:key]) return;
  NSMutableDictionary *control = [@{@"op": @"control",
                                    @"name": @"networkMockFrom",
                                    @"id": @(key.integerValue)} mutableCopy];
  if ([name isEqual:@"networkAnswerLike"]) control[@"like"] = @(said.integerValue);
  else control[@"path"] = said;
  MVPaneSend(self, control);
}

- (NSArray<NSAccessibilityCustomAction *> *)actionsOn:(MVRow *)row {
  NSMutableArray<NSAccessibilityCustomAction *> *actions = [NSMutableArray array];
  __weak MVNetworkPane *weak = self;
  NSString *key = row.key;
  NSDictionary *e = row.entry ?: [self entryOf:key];
  for (NSString *name in MVNetworkDeedNames())
    if (![name isEqual:@"networkColor"] && ![self whyOff:name entry:e]) [actions addObject:[[NSAccessibilityCustomAction alloc] initWithName:[self titleOf:name on:key]
                                                                                                                                     handler:^BOOL {
                                                                                                                                       [weak act:name on:key];
                                                                                                                                       return YES;
                                                                                                                                     }]];
  return actions;
}

/// The menu of a row, made as it opens for the row it opens on: rows are read again under an open menu, and the one
/// clicked is kept by its own name.
- (void)menuNeedsUpdate:(NSMenu *)menu {
  if ([menu.identifier isEqual:@"networkColumns"]) return [_list.columnMenu.delegate menuNeedsUpdate:menu];
  if ([menu.identifier isEqual:@"networkKeptConditions"]) return [_conditions fillKept:menu];
  if (menu.identifier) return [self fillChoices:menu];
  if (menu != _list.rowMenu) return;
  [menu removeAllItems];
  _menuKey = _list.clickedKey;
  if (!_menuKey) return;
  for (NSMenuItem *item in MVNetworkDeedsMenu(@"", self, @selector(rowChosen:)).itemArray) {
    [item.menu removeItem:item];
    // the row clicked is the list's, whose ⌘C copies the address and whose Space keeps
    if ([item.identifier isEqual:@"networkCopyUrl"]) item.keyEquivalent = @"c";
    if ([item.identifier isEqual:@"networkPin"]) {
      item.keyEquivalent = @" ";
      item.keyEquivalentModifierMask = 0;
    }
    [menu addItem:item];
  }
}

/// A menu of what a pop-up of the window offers, the network's speed or the way to capture, as it has them now.
- (void)fillChoices:(NSMenu *)menu {
  NSPopUpButton *of = [menu.identifier isEqual:@"networkWay"] ? _way : _throttle;
  [menu removeAllItems];
  for (NSMenuItem *one in of.itemArray) {
    NSMenuItem *item = [menu addItemWithTitle:one.title action:@selector(choiceChosen:) keyEquivalent:@""];
    item.target = self;
    item.identifier = menu.identifier;
    item.toolTip = one.toolTip;
    if (@available(macOS 14.4, *)) item.subtitle = one.subtitle;
    item.tag = [of indexOfItem:one];
    item.state = item.tag == of.indexOfSelectedItem ? NSControlStateValueOn : NSControlStateValueOff;
  }
  if (!of.numberOfItems) [menu addItemWithTitle:MVWord(_ways ? @"No requests to show on this device" : @"Checking what this device can capture") action:NULL keyEquivalent:@""];
}

- (void)choiceChosen:(NSMenuItem *)item {
  NSPopUpButton *of = [item.identifier isEqual:@"networkWay"] ? _way : _throttle;
  [of selectItemAtIndex:item.tag];
  [of sendAction:of.action to:of.target];
}

- (void)rowChosen:(NSMenuItem *)item {
  [self act:item.identifier on:_menuKey];
}

@end
