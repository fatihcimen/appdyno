// What the parent tells the Network pane, the list the pane makes of it, and the request chosen in that list; and the
// rules, made as they first show.
#import "Choices.h"
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

/// The card of the request chosen takes this much of the width as it opens; the list and the card keep at least these.
static const double kDetailShare = 0.46, kListLeast = 340, kDetailLeast = 400, kRulesWide = 760;
/// A list this long has its rows made off the main thread: a HAR of 3,000 made there held it over 100 ms.
static const NSUInteger kRowsApart = 500;

static NSArray<MVRow *> *rowsOf(NSArray<NSDictionary *> *entries) {
  NSMutableArray<MVRow *> *rows = [NSMutableArray arrayWithCapacity:entries.count];
  [entries enumerateObjectsUsingBlock:^(NSDictionary *e, NSUInteger at, __unused BOOL *stop) {
    if ([e isKindOfClass:NSDictionary.class]) [rows addObject:MVNetworkRow(e, at)];
  }];
  return rows;
}

@implementation MVNetworkPane (Shows)

/// A request's card under the list, made as the first is chosen: its text views and its buttons, laid out with the pane
/// while it stood hidden, held its first show for a tenth of a second.
- (MVNetworkDetailView *)detailView {
  if (_detailView) return _detailView;
  _detailView = _cardAhead ?: [MVNetworkDetailView new];
  _cardAhead = nil;
  _detailView.hidden = YES;
  __weak MVNetworkPane *weak = self;
  _detailView.onAct = ^(NSString *name) {
    [weak detailAct:name];
  };
  _detailView.whyOff = ^NSString *(NSString *name) {
    MVNetworkPane *pane = weak;
    return pane ? [pane whyOff:name on:pane->_list.selected.key] : @"";
  };
  _detailView.onHeld = ^(NSDictionary *control) {
    [weak heldSent:control];
  };
  [_split addSubview:_detailView];
  return _detailView;
}

/// The requests told, and those found past them, as the list's rows. A probe's are read again every few seconds: the
/// one a person reads stays chosen, and stays open.
- (void)showTold {
  [self join];
  NSUInteger told = ++_toldCount;
  NSArray<NSDictionary *> *entries = _entries;
  if (entries.count < kRowsApart) return [self showRows:rowsOf(entries)];
  __weak MVNetworkPane *weak = self;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSArray<MVRow *> *rows = rowsOf(entries);
    dispatch_async(dispatch_get_main_queue(), ^{
      MVNetworkPane *pane = weak;
      if (pane && pane->_toldCount == told) [pane showRows:rows];
    });
  });
}

- (void)showRows:(NSArray<MVRow *> *)rows {
  _allRows = rows;
  [self listRows];
  [self layOut];
  [self showDetail:_list.selected.key];
  [self followRequests];
  [self makeCardAhead];
}

/// The card made in the pass after a capture's rows first show in the window, ahead of the first request opened: made
/// as that one opened, among 5,000 rows, it held that pass 28 ms more. It stays out of the window, and is not laid out,
/// till that request opens it: laid out hidden where the split held it, its head kept the widths it wrapped at there.
/// Once, and only once rows show: a window with none has no request to open
- (void)makeCardAhead {
  if (_detailView || _cardAsked || !_allRows.count || !_homeShown) return;
  _cardAsked = YES;
  __weak MVNetworkPane *weak = self;
  MVInPasses(@[^{
    MVNetworkPane *pane = weak;
    if (pane && !pane->_detailView && pane->_homeShown) pane->_cardAhead = [MVNetworkDetailView new];
  }]);
}

/// The rows a person's words leave: each word in a row's method and address, in its figures or in how it stands, in any
/// case and with or without the marks on a letter; and with the scope on, only what failed. What failed is counted over
/// the whole capture where the parent counted it.
- (void)listRows {
  NSArray<NSString *> *words = [[MVFolded(_filter.words) componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceCharacterSet] filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"length > 0"]];
  NSNumber *failed = [_counts[@"failed"] isKindOfClass:NSNumber.class] ? _counts[@"failed"] : nil;
  _filter.failed = failed ? failed.unsignedIntegerValue : MVNetworkBad(_allRows);
  BOOL scoped = _filter.failedOnly, narrowed = scoped || _filter.words.length;
  // no words, no row's words folded: a file of thousands opened folded each of them in the pass that showed it
  NSArray<MVRow *> *left = !scoped && !words.count ? _allRows : [_allRows filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(MVRow *row, __unused NSDictionary *bindings) {
                                                                            if (scoped && !row.bad) return NO;
                                                                            if (!words.count) return YES;
                                                                            NSString *all = MVFolded([NSString stringWithFormat:@"%@ %@ %@", row.title, row.detail, row.finds ?: @""]);
                                                                            for (NSString *word in words)
                                                                              if (![all containsString:word]) return NO;
                                                                            return YES;
                                                                          }]];
  _cutSays = [self cutSays:left.count narrowed:narrowed];
  // in the order of the column a person sorts by: as each began, the newest last, until they choose another; each host's
  // row counts the whole capture's of it, as the parent counted them, until a person narrows the list
  NSDictionary *hosts = [_counts[@"hosts"] isKindOfClass:NSDictionary.class] ? _counts[@"hosts"] : nil;
  _list.hostCounts = narrowed ? nil : hosts;
  _list.rows = left;
}

/// The filter changed: the list again, and the request chosen as it stands in it; the op is asked past it once typing stops.
- (void)sifted {
  [self seek];
  [self listRows];
  [self layOut];
  [self showDetail:_list.selected.key];
}

/// The request chosen, on its card beside the list: drawn at once from its row, and its parts asked for once, where the
/// capture keeps them. The card takes its room as it opens, and the row it belongs to stays in sight beside it.
- (void)showDetail:(nullable NSString *)key {
  NSDictionary *e = [self entryOf:key];
  if (e) [self detailView];
  BOOL opens = _detailView.hidden && e && !_onRules;
  _detailView.hidden = !e || _onRules;
  if (!e) return [_split adjustSubviews];
  // a text size chosen while the list stood unseen is taken before its columns give the card its room: read before, a
  // Large kept gave the list the whole window and the card none
  if (opens) MVTakeTextSizesNow(self);
  if (_keeps && key && ![key isEqual:_askedKey]) {
    _askedKey = key;
    [self askWhole:key];
  }
  // a request a rule holds has its parts asked for once, to edit, as real or not as the pane shows
  NSString *heldKey = [e[@"holding"] isKindOfClass:NSDictionary.class] ? [key stringByAppendingString:_real ? @" real" : @""] : nil;
  if (heldKey && ![heldKey isEqual:_heldAsked]) MVPaneSend(self, _real ? @{@"op": @"control", @"name": @"networkHeld", @"id": @(key.integerValue), @"real": @YES} : @{@"op": @"control", @"name": @"networkHeld", @"id": @(key.integerValue)});
  _heldAsked = heldKey;
  BOOL has = _parts && [key isEqual:_wholeKey];
  NSMutableDictionary *entry = [e mutableCopy];
  entry[@"id"] = key;
  [self dress:_detailView];
  [_detailView showEntry:entry reading:_keeps && !has];
  if (has) [_detailView showParts:_parts];
  // what its answer said it was, in the list's column of types, as its headers come
  if (has && key && [_parts[@"responseHeaders"] isKindOfClass:NSArray.class])
    for (NSDictionary *header in _parts[@"responseHeaders"])
      if ([header isKindOfClass:NSDictionary.class] && [[header[@"name"] description].lowercaseString isEqual:@"content-type"]) [_list setType:[header[@"value"] description] ofKey:key];
  [self followMessages];
  if (!opens) return;
  [self layoutSubtreeIfNeeded];
  [_split adjustSubviews];
  CGFloat wide = NSWidth(_split.bounds);
  [_split setPosition:MAX(wide - MAX(kDetailLeast, round(wide * kDetailShare)) - _split.dividerThickness, self.listLeast) ofDividerAtIndex:0];
  // once the list has its new height, the row this belongs to comes into sight
  [self layoutSubtreeIfNeeded];
  [_list showSelected];
  MVNetworkTable *list = _list;
  dispatch_async(dispatch_get_main_queue(), ^{
    [list showSelected];
  });
}

- (void)dress:(MVNetworkDetailView *)card {
  card.offWhy = _har ? MVWord(kHarOnly) : _kept ? MVWord(@"The capture ended: copying still works; mocking, pausing and repeating need one that runs")
                                                : nil;
  card.live = self.probing;
  card.why = !_keeps && (self.probing || _kept) ? MVWord(@"Its headers and bodies were not kept. Start a capture with them kept to read them.") : !_capturing && _wasProbe && !_kept ? MVWord(@"The capture has ended, and the headers and bodies it kept went with it.")
                                                                                                                                                                                     : nil;
  card.real = _real;
}

- (void)askWhole:(NSString *)key {
  if (_real) MVPaneSend(self, @{@"op": @"control", @"name": @"networkDetail", @"id": @(key.integerValue), @"real": @YES});
  else MVPaneSend(self, @{@"op": @"control", @"name": @"networkDetail", @"id": @(key.integerValue)});
}

/// The rules, made as they first show or are asked of, with what the parent said of them: their form's choices and boxes,
/// laid out with the pane while they stood hidden, held its first show for 60 ms.
- (MVNetworkRules *)rules {
  if (_rules) return _rules;
  _rules = [MVNetworkRules new];
  __weak MVNetworkPane *weak = self;
  _rules.onSend = ^(NSDictionary *message) {
    MVPaneSend(weak, message);
  };
  _rules.onDone = ^{
    [weak sectionChosen:0];
  };
  _rules.hidden = YES;
  // as wide as a form reads at, in the middle of what the window gives it
  NSView *place = [NSView new];
  place.hidden = YES;
  _rules.translatesAutoresizingMaskIntoConstraints = NO;
  [place addSubview:_rules];
  NSLayoutConstraint *fill = [_rules.widthAnchor constraintEqualToAnchor:place.widthAnchor];
  // under what keeps the window's size: above it, the window would shrink to the form's widest
  fill.priority = NSLayoutPriorityWindowSizeStayPut - 1;
  [NSLayoutConstraint activateConstraints:@[
    [_rules.topAnchor constraintEqualToAnchor:place.topAnchor],
    [_rules.bottomAnchor constraintEqualToAnchor:place.bottomAnchor],
    [_rules.centerXAnchor constraintEqualToAnchor:place.centerXAnchor],
    [_rules.widthAnchor constraintLessThanOrEqualToConstant:kRulesWide],
    [_rules.widthAnchor constraintLessThanOrEqualToAnchor:place.widthAnchor],
    fill,
  ]];
  _rulesPlace = place;
  [_column insertArrangedSubview:place atIndex:[_column.arrangedSubviews indexOfObject:_slack]];
  // the column's own alignment holds no view put in it later
  [place.widthAnchor constraintEqualToAnchor:_column.widthAnchor].active = YES;
  [_rules show:_rulesSaid];
  [_rules showStrict:_strictSaid unmatched:_unmatchedSaid];
  [_rules showScenarios:_scenariosSaid ?: @[] chosen:_scenarioSaid];
  return _rules;
}

- (CGFloat)listLeast {
  NSTableView *table = _list.tableView;
  CGFloat wide = _list.scrollerStyle == NSScrollerStyleLegacy ? [NSScroller scrollerWidthForControlSize:NSControlSizeRegular scrollerStyle:NSScrollerStyleLegacy] : 0, now = 0;
  for (NSTableColumn *column in table.tableColumns) {
    wide += column.minWidth + table.intercellSpacing.width;
    now += column.width + table.intercellSpacing.width;
  }
  // and the room its style keeps at each row's ends, which no call names: read off the table as it was last laid out,
  // its columns filling it
  return MAX(wide + MAX(NSWidth(table.frame) - now, 0), kListLeast);
}

- (CGFloat)leastWide {
  return self.listLeast + _split.dividerThickness + kDetailLeast;
}

/// The list keeps every column in sight and the card its head and its buttons, however the line between them is moved.
- (CGFloat)splitView:(NSSplitView *)split constrainMinCoordinate:(CGFloat)least ofSubviewAt:(NSInteger)divider {
  return self.listLeast;
}

- (CGFloat)splitView:(NSSplitView *)split constrainMaxCoordinate:(CGFloat)most ofSubviewAt:(NSInteger)divider {
  return MAX(NSWidth(split.bounds) - kDetailLeast, self.listLeast);
}

/// No room kept for a card that is closed: the list takes the whole width again, its edge under Group's.
- (BOOL)splitView:(NSSplitView *)split shouldHideDividerAtIndex:(NSInteger)divider {
  return !_detailView || _detailView.hidden;
}

/// And as the window is made narrower: the card beside the list gives the room, which the window keeps for it.
- (void)keepColumns {
  if (_split.subviews.count < 2 || !_detailView || _detailView.hidden) return;
  [self.window layoutIfNeeded];
  CGFloat least = self.listLeast;
  if (NSWidth(_split.subviews.firstObject.frame) < least - 0.5) [_split setPosition:least ofDividerAtIndex:0];
}

@end
