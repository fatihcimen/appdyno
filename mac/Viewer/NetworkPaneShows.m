// What the parent tells the Network pane, the list the pane makes of it, and the request chosen in that list.
#import "Choices.h"
#import "NetworkColumns.h"
#import "NetworkEditor.h"
#import "NetworkMark.h"
#import "NetworkSources.h"
#import "Place.h"
#import "Toast.h"
#import "Words.h"

/// A list this long has its rows made off the main thread: a HAR of 3,000 made there held it over 100 ms.
static const NSUInteger kRowsApart = 500;

/// A row to each request, those a person keeps with their mark, which a screen reader says last.
static NSArray<MVRow *> *rowsOf(NSArray<NSDictionary *> *entries, NSSet<NSString *> *pins, NSDictionary<NSString *, NSDictionary *> *marks) {
  NSMutableArray<MVRow *> *rows = [NSMutableArray arrayWithCapacity:entries.count];
  [entries enumerateObjectsUsingBlock:^(NSDictionary *e, NSUInteger at, __unused BOOL *stop) {
    if (![e isKindOfClass:NSDictionary.class]) return;
    MVRow *row = MVNetworkRow(e, at);
    row.kept = [pins containsObject:row.key];
    if (row.kept) row.says = [NSString stringWithFormat:@"%@, %@", row.says ?: row.title, MVWord(@"pinned")];
    if (row.key) MVNetworkMarkRow(row, marks[row.key]);
    [rows addObject:row];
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
  MVToastColumn(_detailView, 12);
  __weak MVNetworkPane *weak = self;
  _detailView.onAct = ^(NSString *name) {
    [weak detailAct:name];
  };
  _detailView.onValue = ^(NSString *name, NSString *said) {
    MVNetworkPane *pane = weak;
    if (pane) [pane act:name value:said on:pane->_list.selected.key];
  };
  _detailView.onField = ^(NSString *name, NSDictionary<NSString *, NSString *> *field) {
    [weak act:name field:field];
  };
  _detailView.whyOff = ^NSString *(NSString *name) {
    MVNetworkPane *pane = weak;
    return pane ? [pane whyOff:name on:pane->_list.selected.key] : @"";
  };
  _detailView.onHeld = ^(NSDictionary *control) {
    [weak heldSent:control];
  };
  _detailView.onWritten = ^{
    MVNetworkPane *pane = weak;
    // one sent is shown as the list with it comes, in the place it was written: closed till then, the card would flash
    if (pane && !pane->_sent[@"new"]) [pane showDetail:pane->_list.selected.key];
  };
  // the rules stand in its place while they are open
  if (!_onRules) [_split addSubview:_detailView];
  return _detailView;
}

/// The requests told, and those found past them, as the list's rows. A probe's are read again every few seconds: the
/// one a person reads stays chosen, and stays open.
- (void)showTold {
  [self join];
  NSUInteger told = ++_toldCount;
  NSArray<NSDictionary *> *entries = _entries;
  NSSet<NSString *> *pins = _pins;
  NSDictionary<NSString *, NSDictionary *> *marks = _marks;
  if (entries.count < kRowsApart) return [self showRows:rowsOf(entries, pins, marks)];
  __weak MVNetworkPane *weak = self;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSArray<MVRow *> *rows = rowsOf(entries, pins, marks);
    dispatch_async(dispatch_get_main_queue(), ^{
      MVNetworkPane *pane = weak;
      if (pane && pane->_toldCount == told) [pane placeRows:rows];
    });
  });
}

/// A long list's own place, its bar and its header, stands a pass before the rows in it where none stood: with them, in
/// one pass, a file of 3,000 held the main thread for up to 100 ms. One that no word of the search is in has no such place.
/// The sidebar stands with that place, and its rows have the pass between.
- (void)placeRows:(NSArray<MVRow *> *)rows {
  _allRows = rows;
  if (!_split.hidden || !_homeShown || ![self siftRows].count) return [self showRows:rows];
  NSUInteger told = _toldCount;
  _rowsDue = YES;
  [self layOut];
  __weak MVNetworkPane *weak = self;
  MVInPasses(@[^{
                 MVNetworkPane *pane = weak;
                 if (pane.sourcesStand) [pane->_sources tell];
               },
               ^{
                 MVNetworkPane *pane = weak;
                 if (pane && pane->_toldCount == told) [pane showRows:rows];
               }]);
}

- (void)showRows:(NSArray<MVRow *> *)rows {
  _rowsDue = NO;
  _allRows = rows;
  [self listRows];
  [self layOut];
  [self showDetail:_list.selected.key];
  [self followRequests];
  [self chooseSent];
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

- (void)listRows {
  _list.rows = [self siftRows];
}

/// The rows a person's words leave: each word in a row's method and address, in its figures or in how it stands, in any
/// case and with or without the marks on a letter; and with the scope on, only the problems. Those are counted over
/// the whole capture where the parent counted it.
- (NSArray<MVRow *> *)siftRows {
  [self countHosts];
  NSArray<NSString *> *words = MVNetworkWords(_filter.words);
  NSNumber *failed = [_counts[@"failed"] isKindOfClass:NSNumber.class] ? _counts[@"failed"] : nil;
  NSNumber *inside = [_counts[@"graphql"] isKindOfClass:NSNumber.class] ? _counts[@"graphql"] : nil;
  _filter.failed = failed ? failed.unsignedIntegerValue : MVNetworkBad(_allRows);
  BOOL narrowed = _filter.narrows;
  MVNetworkNarrow *narrow = _filter.narrow;
  MVNetworkTable *list = _list;
  NSMutableArray<MVRow *> *left = [NSMutableArray arrayWithCapacity:_allRows.count];
  for (MVRow *row in _allRows) {
    row.aside = MVNetworkAside(row.entry);
    if (narrow.on && ![narrow takes:row
                         host:^{ return MVNetworkHostOf(row); }
                         type:^{ return [list typeOf:row]; }]) continue;
    // no words, no row's words folded: a file of thousands opened folded each of them in the pass that showed it
    if (!words.count || [self finds:row words:words]) [left addObject:row];
  }
  [_scope count:_allRows total:_total failed:_filter.failed inside:failed ? inside.unsignedIntegerValue : MVNetworkInsides(_allRows) latest:_latest];
  _cutSays = [self listSays:left.count];
  if (self.sourcesStand) [_sources tell];
  [_scope say:!narrowed && _latest ? MVFormat(@"Latest %@ of %@ requests", @[MVCount(_latest), MVCount(_total)]) : _cutSays whole:_cutSays];
  // in the order of the column a person sorts by: as each began, the newest last, until they choose another; each group's
  // row counts the whole capture's of it, as the parent counted them, until a person narrows the list
  _list.counts = narrowed ? nil : _counts;
  _list.narrowed = narrowed;
  _list.oneHost = narrow.chosen[@"host"] != nil;
  _list.groups.acts = _acts;
  return left;
}

/// How many stand in the list where that is not all of them. What the scope bar narrows by but the problems is known here
/// of the listed alone: where the capture holds more, what stands is the least there are.
- (nullable NSString *)listSays:(NSUInteger)shown {
  if (!_filter.narrow.apart) return [self cutSays:shown narrowed:_filter.narrows];
  if (!shown) return nil;
  if ([_filter.narrow.alone isEqual:@"failed"] && !_filter.words.length) return MVFormat(@"%@ of %@ match", @[MVCount(MAX(shown, [_scope countOf:_filter.narrow.fault])), MVCount(_total)]);
  return MVFormat(_latest && !_filter.narrow.known ? @"At least %@ of %@ match" : @"%@ of %@ match", @[MVCount(shown), MVCount(_total)]);
}

/// The filter changed: the list again, and the request chosen as it stands in it; the op is asked past it once typing stops.
- (void)sifted {
  NSArray *found = _found;
  [self seek];
  // nothing is looked for in what was kept of a capture any more: what a search found past its list goes with it
  if (_found != found) {
    [self keepChosen];
    [self showTold];
  }
  [self relist];
  [self layOut];
  [self showDetail:_list.selected.key];
}

/// The request chosen, on its card beside the list: drawn at once from its row, and its parts asked for once, where the
/// capture keeps them. The card takes its room as it opens, and the row it belongs to stays in sight beside it.
- (void)showDetail:(nullable NSString *)key {
  NSDictionary *e = [self entryOf:key];
  // a request chosen while the rules stand in the card's place is shown as they close
  if (_onRules) return;
  if (e) [self detailView];
  // a new request being written stands there till another is chosen
  if (e && ![key isEqual:_writtenBeside]) [_detailView leaveNew];
  BOOL writes = _detailView.writes, opens = _detailView.hidden && (e || writes);
  _detailView.hidden = !e && !writes;
  // a text size chosen while the list stood unseen is taken before its columns give the card its room: read before, a
  // Large kept gave the list the whole window and the card none
  if (opens) MVTakeTextSizesNow(self);
  if (writes && opens) [self giveRoom];
  if (!e || !key || writes) return [_split adjustSubviews];
  // one asked for while it waited for its answer is asked for again as that has come; till then its card says how it
  // ended, over what is known of it
  BOOL flies = [e[@"inFlight"] boolValue];
  if (_keeps && key && (![key isEqual:_askedKey] || (_askedFlying && !flies))) {
    _askedKey = key;
    _askedFlying = flies;
    [self askWhole:key];
  }
  BOOL half = !flies && [_parts[@"request"][@"inFlight"] boolValue];
  BOOL has = _parts && [key isEqual:_wholeKey] && !half;
  NSMutableDictionary *entry = [e mutableCopy];
  entry[@"id"] = key;
  entry[@"pinned"] = @([self holds:[self deedKeys:key]]);
  entry[@"mark"] = _marks[key];
  entry[@"came"] = MVNetworkCame(e, _acts);
  [self dress:_detailView];
  _detailView.foundIn = [self partFound:key];
  [self setOut:_detailView key:key entry:entry];
  [_detailView showEntry:entry reading:_keeps && !has];
  // Ask once per pause. Changing Show Real Values clears _heldAsked.
  NSString *heldKey = MVHoldIdentity(entry);
  BOOL ask = heldKey && ![heldKey isEqual:_heldAsked];
  _heldAsked = heldKey;
  if (ask) [self heldSent:@{@"op": @"control", @"name": @"networkHeld", @"id": @(key.integerValue)}];
  if (has) [_detailView showParts:_parts];
  // what its answer said it was, in the list's column of types, as its headers come
  if (has && key && [_parts[@"responseHeaders"] isKindOfClass:NSArray.class])
    for (NSDictionary *header in _parts[@"responseHeaders"])
      if ([header isKindOfClass:NSDictionary.class] && [[header[@"name"] description].lowercaseString isEqual:@"content-type"]) [_list setType:[header[@"value"] description] ofKey:key];
  [self followMessages];
  if (!opens) return;
  [self giveRoom];
  // once the list has its new height, the row this belongs to comes into sight
  [self layoutSubtreeIfNeeded];
  [_list showSelected];
  MVNetworkTable *list = _list;
  dispatch_async(dispatch_get_main_queue(), ^{
    [list showSelected];
  });
}

- (void)dress:(MVNetworkDetailView *)card {
  card.offWhy = _har ? MVWord(kHarOnly) : _kept ? MVWord(@"You can copy and answer it. Pausing and repeating need an active capture.")
                                                : nil;
  card.live = self.probing;
  card.why = !_keeps && (self.probing || _kept) ? MVWord(@"Its headers and bodies were not kept. Start a capture with them kept to read them.") : !_capturing && _wasProbe && !_kept ? MVWord(@"The capture has ended, and the headers and bodies it kept went with it.")
                                                                                                                                                                                     : nil;
  card.real = _real;
  card.listWords = _filter.words;
}

- (void)askWhole:(NSString *)key {
  if (_real) MVPaneSend(self, @{@"op": @"control", @"name": @"networkDetail", @"id": @(key.integerValue), @"real": @YES});
  else MVPaneSend(self, @{@"op": @"control", @"name": @"networkDetail", @"id": @(key.integerValue)});
}

@end
