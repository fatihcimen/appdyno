// What a person does in the Network pane: starts and stops a capture, chooses what it keeps and shows, and acts on the
// capture and on one request, each by the name the parent takes it by.
#import "Defaults.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

static NSString *const kBodiesKept = @"networkBodies";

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

- (BOOL)acts:(NSString *)name {
  return self.probing || (_kept && !_har && ([name isEqual:@"networkSave"] || [name isEqual:@"networkClear"]));
}

- (nullable NSDictionary *)entryOf:(nullable NSString *)key {
  NSUInteger at = [_entries indexOfObjectPassingTest:^BOOL(NSDictionary *one, NSUInteger i, __unused BOOL *stop) {
    return [one isKindOfClass:NSDictionary.class] && [MVNetworkKey(one, i) isEqual:key];
  }];
  return at == NSNotFound ? nil : _entries[at];
}

/// A socket's or a stream's messages, asked of the op while its tab shows and a capture that keeps them runs: again as
/// more come, as its row counts them, and as a person's words change.
- (void)followMessages {
  NSString *key = _list.selected.key;
  NSDictionary *e = [self entryOf:key];
  // what was asked of one shown before is asked again when it is shown again: the card forgot it as another was chosen
  if (!self.probing || ![e[@"kind"] isKindOfClass:NSString.class] || _detailView.section != 3) {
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
  if (item.menu == _list.rowMenu) return YES;
  NSString *name = item.identifier;
  BOOL on = [name isEqual:@"networkReal"] ? _real : [name isEqual:@"networkByTime"] ? _byTime
                                                                                    : [name isEqual:@"networkByHost"] && !_byTime;
  item.state = on ? NSControlStateValueOn : NSControlStateValueOff;
  return [self acts:name] || [name hasPrefix:@"networkBy"] || [name isEqual:@"networkHarOpen"];
}

- (void)menuChosen:(NSMenuItem *)item {
  [self choose:item.identifier];
}

/// What was sent shows as it was sent, in this window alone and only while a person keeps it so: the pane's own button
/// wears the mark of it, and the request chosen is asked for again.
- (void)setReal:(BOOL)real {
  _real = real;
  [_more paint:real ? @"eye.circle.fill" : @"ellipsis.circle" color:real ? MVOrange() : MVInkColor()];
  _more.toolTip = MVWord(real ? @"More. Real values show in this window." : @"More");
  _askedKey = _heldAsked = nil;
  _parts = nil;
}

/// One at a time: a second press would race the first for what the pane says. Stop asks first where it would end what
/// a person may not mean to lose.
- (void)go:(id)sender {
  if (_answer.waiting) return;
  if (_har) return [self closeHar];
  if (_capturing) return [self askStop];
  NSInteger chosen = _way.indexOfSelectedItem;
  if (chosen < 0 || chosen >= (NSInteger)_ways.count) return;
  _go.enabled = NO;
  [self foot:@{@"sending": MVWord(@"Starting the capture")}];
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

/// A button of the detail's head: the request it shows is the one chosen.
- (void)detailAct:(NSString *)name {
  if ([name isEqual:@"networkFull"]) return [self openFull:!_full];
  if ([name isEqual:@"networkMessages"]) return [self followMessages];
  [self act:name on:_list.selected.key];
}

- (void)heldSent:(NSDictionary *)control {
  NSMutableDictionary *m = [control mutableCopy];
  if (_real) m[@"real"] = @YES;
  MVPaneSend(self, m);
}

- (void)openFull:(BOOL)full {
  _full = full && _list.selected;
  [self layOut];
  [self showDetail:_list.selected.key];
}

- (void)sectionChosen:(NSInteger)at {
  _onRules = at == 1;
  [self layOut];
  [self showDetail:_list.selected.key];
}

- (void)readAgain:(id)sender {
  [self send:@"networkRead"];
}

- (void)wayChosen:(id)sender {
  [self layOut];
}

/// A host's heading clicked: its requests close under it, or open again.
- (void)toggle:(NSString *)host {
  if ([_closed containsObject:host]) [_closed removeObject:host];
  else [_closed addObject:host];
  [self listRows];
  [self layOut];
  [self showDetail:_list.selected.key];
}

- (void)chooseRequest:(NSString *)key {
  [_list selectKey:key];
}

/// Esc in the list: a request opened full goes back under the list; otherwise the request chosen is left, and its card closes.
- (void)leave {
  if (_full) return [self openFull:NO];
  [_list selectKey:nil];
  [self showDetail:nil];
}

/// What is done to one request, by the name the parent takes it by, or here where the window can do it alone: its
/// address copied, and the list narrowed to its host.
- (void)act:(NSString *)name on:(nullable NSString *)key {
  NSDictionary *e = [self entryOf:key];
  if (!e) return;
  NSURL *url = [NSURL URLWithString:[e[@"url"] description] ?: @""];
  if ([name isEqual:@"networkCopyUrl"]) return MVCopyText(url.absoluteString ?: @"", MVPlaceBoard());
  if ([name isEqual:@"networkOnlyHost"]) {
    _filter.words = url.host ?: @"";
    return;
  }
  if (!self.probing) return;
  // a rule that holds what is like it: its requests, or their answers; and its parts for the editor, to send it again
  BOOL answers = [name isEqual:@"networkHoldAnswers"], editing = [name isEqual:@"networkEditRepeat"];
  NSMutableDictionary *m = [@{@"op": @"control", @"name": answers ? @"networkHoldFrom" : editing ? @"networkRepeatForm"
                                                                                                 : name,
                              @"id": @(key.integerValue)} mutableCopy];
  if (answers) m[@"answer"] = @YES;
  if (([name isEqual:@"networkCurl"] || editing) && _real) m[@"real"] = @YES;
  MVPaneSend(self, m);
}

/// What there is to do with a request, each by its name here and the words a person reads: the same in the menu of a
/// row and for a screen reader. What reads the capture is offered only while one runs.
- (NSArray<NSArray<NSString *> *> *)deeds {
  NSMutableArray<NSArray<NSString *> *> *deeds = [NSMutableArray array];
  if (self.probing) [deeds addObjectsFromArray:@[@[@"networkCurl", _real ? @"Copy as cURL with Real Values" : @"Copy as cURL"], @[@"networkMockFrom", @"Mock This Answer"], @[@"networkHoldFrom", @"Hold Requests Like This"], @[@"networkHoldAnswers", @"Hold Answers Like This"]]];
  [deeds addObjectsFromArray:@[@[@"networkCopyUrl", @"Copy Address"], @[@"networkOnlyHost", @"Show Only This Host"]]];
  return deeds;
}

- (NSArray<NSAccessibilityCustomAction *> *)actionsOn:(NSString *)key {
  NSMutableArray<NSAccessibilityCustomAction *> *actions = [NSMutableArray array];
  __weak MVNetworkPane *weak = self;
  for (NSArray<NSString *> *deed in self.deeds)
    [actions addObject:[[NSAccessibilityCustomAction alloc] initWithName:MVWord(deed[1])
                                                                 handler:^BOOL {
                                                                   [weak act:deed[0] on:key];
                                                                   return YES;
                                                                 }]];
  return actions;
}

/// The menu of a row, made as it opens for the row it opens on: rows are read again under an open menu, and the one
/// clicked is kept by its own name.
- (void)menuNeedsUpdate:(NSMenu *)menu {
  if (menu != _list.rowMenu) return;
  [menu removeAllItems];
  _menuKey = _list.clickedKey;
  if (!_menuKey || [_menuKey hasPrefix:@"host "]) return;
  for (NSArray<NSString *> *deed in self.deeds) {
    NSMenuItem *item = [menu addItemWithTitle:MVWord(deed[1]) action:@selector(rowChosen:) keyEquivalent:@""];
    item.target = self;
    item.identifier = deed[0];
  }
}

- (void)rowChosen:(NSMenuItem *)item {
  [self act:item.identifier on:_menuKey];
}

@end
