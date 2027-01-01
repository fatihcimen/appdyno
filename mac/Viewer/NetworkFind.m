// What a person looks for in the Network pane past what its rows say: their words and the scope of what failed are asked
// of the parent once they stop typing, which looks in every request's address, headers and bodies. What it finds stands
// in the list beside what that holds, each request once, with the part that held a word, narrowed by the same words.
#import "NetworkPane.h"
#import "NetworkWhere.h"
#import "Place.h"
#import "Words.h"

/// How long after a person's last key the op is asked.
static const double kSeekSeconds = 0.3;

/// Whether words only go on from others, each from its own: what held the longer held the shorter.
static BOOL continues(NSString *words, NSString *from) {
  NSArray<NSString *> *now = [words componentsSeparatedByString:@" "], *was = [from componentsSeparatedByString:@" "];
  if (now.count < was.count) return NO;
  for (NSUInteger i = 0; i < was.count; i++)
    if (![now[i] hasPrefix:was[i]]) return NO;
  return YES;
}

/// The part of a request that held a word, by the parent's name for it.
static NSString *partNamed(NSString *part) {
  return @{@"sentHeaders": @"in the request headers", @"sent": @"in the request body", @"gotHeaders": @"in the response headers", @"messages": @"in its messages"}[part] ?: @"in the response body";
}

/// What is looked for, in words that are the same where it is: what failed, the words, and the conditions.
static NSString *soughtKey(BOOL failed, NSString *words, NSDictionary *_Nullable where) {
  NSData *asked = where ? [NSJSONSerialization dataWithJSONObject:where options:NSJSONWritingSortedKeys error:nil] : nil;
  return [NSString stringWithFormat:@"%d %@%@", failed, words, asked ? [@"\n" stringByAppendingString:[[NSString alloc] initWithData:asked encoding:NSUTF8StringEncoding] ?: @""] : @""];
}

/// The conditions a search was told with.
static NSDictionary *_Nullable whereOf(NSDictionary *sought) {
  return [sought[@"where"] isKindOfClass:NSDictionary.class] ? sought[@"where"] : nil;
}

/// Whether a condition is of what a capture has only where it was asked to keep it.
static BOOL asksInside(NSArray<NSDictionary<NSString *, NSString *> *> *conditions) {
  for (NSDictionary<NSString *, NSString *> *one in conditions)
    if ([@[@"header", @"sent", @"got", @"json"] containsObject:one[@"field"] ?: @""]) return YES;
  return NO;
}

NSArray<NSString *> *MVNetworkWords(NSString *typed) {
  return [[MVFolded(typed) componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceCharacterSet] filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"length > 0"]];
}

@implementation MVNetworkPane (Finds)

/// The words and the scope a person set, asked of the parent once they stop typing, and only where they changed: of a
/// capture whose requests are listed as it runs, of what was kept of one that ended, and of a HAR.
- (void)seek {
  [_seeking invalidate];
  _seeking = nil;
  NSString *words = [_filter.words stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  // what failed in a HAR is in its rows, all of which stand here: only words are looked for past them
  BOOL file = self.ofFile, failed = !_har && _filter.failedOnly;
  NSDictionary *where = _filter.narrow.where;
  NSString *key = soughtKey(failed, words, where);
  // where the conditions alone are others, each of them was set whole: no more keys are waited for
  BOOL whole = [soughtKey(failed, words, nil) isEqual:[_soughtKey ?: @"0 " componentsSeparatedByString:@"\n"].firstObject];
  if (!where) _filter.narrow.fits = nil;
  if (![key isEqual:_soughtKey]) _filter.narrow.safe = nil;
  if (_insideFor && ![words isEqual:_insideFor] && !continues(words, _insideFor)) _inside = nil;
  if (!words.length) _insideFor = nil;
  if (file) {
    // asked or about to be, nothing is said to match or not till it is answered
    _filter.searching = (words.length || failed || where) && ![key isEqual:_foundKey];
    if (!words.length && !failed && !where) {
      _soughtKey = _foundKey = nil;
      if (_found.count) _found = @[];
      _matched = _others = nil;
    }
  }
  if ([key isEqual:_soughtKey ?: @"0 "] || !(file || MVNetworkLists(_capturing))) return;
  __weak MVNetworkPane *weak = self;
  _seeking = [NSTimer scheduledTimerWithTimeInterval:whole ? 0 : kSeekSeconds
                                             repeats:NO
                                               block:^(__unused NSTimer *timer) {
                                                 MVNetworkPane *pane = weak;
                                                 if (!pane) return;
                                                 // ended since: it is asked of what was kept of it, or not at all
                                                 if (pane.ofFile != file || !(file || MVNetworkLists(pane->_capturing))) return [pane seek];
                                                 pane->_soughtKey = key;
                                                 NSMutableDictionary *m = [@{@"op": @"control", @"name": @"networkFind"} mutableCopy];
                                                 if (words.length) m[@"words"] = words;
                                                 if (failed) m[@"failed"] = @YES;
                                                 if (where) m[@"where"] = where;
                                                 MVPaneSend(pane, m);
                                                 // looked for in the whole capture, which may take a while
                                                 pane->_filter.searching = YES;
                                               }];
}

/// A list told: the search asked last is done where the parent read it for the same words and scope, as it says, or
/// where nothing is read for one any more; and what it found in headers and bodies stands with the list.
- (void)searched:(NSDictionary *)m {
  if (self.ofFile) return;
  NSDictionary *sought = [m[@"sought"] isKindOfClass:NSDictionary.class] ? m[@"sought"] : @{};
  NSString *words = [sought[@"words"] isKindOfClass:NSString.class] ? [sought[@"words"] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet] : @"";
  NSString *key = soughtKey([sought[@"failed"] boolValue], words, whereOf(sought));
  if (words.length && [words isEqual:_filter.words]) [self takeInside:m words:words];
  [self takeFits:m of:whereOf(sought)];
  // some of it may still be to be looked in, which the parent goes on to at once
  if ([key isEqual:_soughtKey] || !MVNetworkLists(_capturing)) _filter.searching = [m[@"searching"] boolValue];
}

/// Which requests are as the conditions ask, where the parent judged them by those that stand now; and those conditions
/// as they may be kept.
- (void)takeFits:(NSDictionary *)m of:(nullable NSDictionary *)where {
  MVNetworkNarrow *narrow = _filter.narrow;
  if (!where || ![where isEqual:narrow.where] || ![m[@"fits"] isKindOfClass:NSArray.class]) return;
  narrow.fits = [NSSet setWithArray:[m[@"fits"] valueForKey:@"description"]];
  narrow.safe = [m[@"safe"] isKindOfClass:NSArray.class] ? m[@"safe"] : nil;
  [_conditions tell];
}

/// What the parent found in the headers and bodies for those words, and what it could not look in.
- (void)takeInside:(NSDictionary *)m words:(NSString *)words {
  _inside = [m[@"inside"] isKindOfClass:NSArray.class] ? [m[@"inside"] filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"self isKindOfClass: %@", NSDictionary.class]] : nil;
  _insideFor = words.length ? words : nil;
  _bare = [m[@"bare"] isKindOfClass:NSNumber.class] ? [m[@"bare"] unsignedIntegerValue] : 0;
  _partly = [m[@"partly"] isKindOfClass:NSNumber.class] ? [m[@"partly"] unsignedIntegerValue] : 0;
  _unlooked = [m[@"unread"] boolValue];
}

/// Still asked, or about to be: nothing is said yet of what the whole capture or the file holds. A capture whose every
/// request stands here, with no headers or bodies kept, was looked through as the words were typed.
- (BOOL)looking {
  return (self.ofFile || _latest || _filter.narrow.where || (_keeps && _filter.words.length)) && (_filter.searching || _seeking.valid);
}

- (BOOL)ofFile {
  return _har != nil || _kept;
}

- (void)takeFound:(NSDictionary *)m {
  _found = [m[@"found"] isKindOfClass:NSArray.class] ? m[@"found"] : @[];
  _matched = [m[@"matched"] isKindOfClass:NSNumber.class] ? m[@"matched"] : nil;
  _others = [m[@"others"] isKindOfClass:NSNumber.class] ? m[@"others"] : nil;
}

/// What the parent found for the words and the scope that stand now: an answer to others is another search's. Of a
/// capture that ended the list has the latest, and those found past them come with the answer.
- (void)showInside:(NSDictionary *)m {
  NSDictionary *sought = [m[@"sought"] isKindOfClass:NSDictionary.class] ? m[@"sought"] : @{};
  NSString *words = [sought[@"words"] isKindOfClass:NSString.class] ? sought[@"words"] : @"";
  BOOL failed = [sought[@"failed"] boolValue];
  NSDictionary *where = whereOf(sought), *stands = _filter.narrow.where;
  if (!self.ofFile || ![words isEqual:_filter.words] || failed != (!_har && _filter.failedOnly) || (where != stands && ![where isEqual:stands])) return;
  [self takeInside:m words:words];
  [self takeFits:m of:where];
  _foundKey = soughtKey(failed, words, where);
  _filter.searching = NO;
  if (!_har) {
    [self takeFound:m];
    [self keepChosen];
    [self showTold];
  }
  [self relist];
  [self layOut];
  [self showDetail:_list.selected.key];
}

/// The list is another source's now: what was looked for in the one before is asked of this one, where words still stand.
- (void)forgetSearch {
  [_seeking invalidate];
  _seeking = nil;
  _inside = nil;
  _soughtKey = _insideFor = _foundKey = nil;
  _filter.searching = NO;
  _filter.narrow.fits = nil;
  // another source's requests go by the same numbers
  _hidden = nil;
  _listSince = nil;
  _narrowed = NO;
}

- (void)relist {
  BOOL narrow = _filter.narrows, widens = _narrowed && !narrow;
  if (narrow && !_narrowed) _widePlace = _list.contentView.bounds.origin;
  _narrowed = narrow;
  NSArray<NSString *> *had = _list.selectedKeys;
  // one chosen since among what the filter left is the choice now
  if (had.count && ![[NSSet setWithArray:had] isSubsetOfSet:[NSSet setWithArray:_hidden ?: @[]]]) _hidden = nil;
  [self listRows];
  if (!_hidden && had.count > _list.selectedKeys.count) _hidden = had;
  if (_hidden) [_list selectKeys:_hidden];
  if (!widens) return;
  _hidden = nil;
  [_list layoutSubtreeIfNeeded];
  [_list.contentView scrollToPoint:_widePlace];
  [_list reflectScrolledClipView:_list.contentView];
  [_list showSelected];
}

- (BOOL)finds:(MVRow *)row words:(NSArray<NSString *> *)words {
  NSString *all = MVFolded([NSString stringWithFormat:@"%@ %@ %@", row.title, row.detail, row.finds ?: @""]);
  BOOL placed = NO;
  for (NSUInteger i = 0; i < words.count; i++) {
    // `#12` is that request alone, and no part of 120
    if ([words[i] rangeOfString:@"^#\\d+$" options:NSRegularExpressionSearch].location != NSNotFound) {
      if (![[words[i] substringFromIndex:1] isEqual:row.key]) return NO;
      continue;
    }
    if ([all containsString:words[i]]) continue;
    NSString *part = i < _inside.count && row.key ? _inside[i][row.key] : nil;
    if (!part) return NO;
    if (placed) continue;
    placed = YES;
    row.aside = row.aside ? [NSString stringWithFormat:@"%@ · %@", row.aside, MVWord(partNamed(part))] : MVWord(partNamed(part));
  }
  return YES;
}

- (nullable NSString *)partFound:(nullable NSString *)key {
  if (!key || ![_insideFor isEqual:_filter.words]) return nil;
  for (NSDictionary<NSString *, NSString *> *word in _inside)
    if (word[key]) return word[key];
  return nil;
}

/// In place of the list, in the middle of its room: a search's mark, why nothing stands, and what brings it back; where
/// other requests than those the list is narrowed to hold the words, first what shows them.
- (NSView *)makeNone {
  _widen = MVPlacePrimary(@"Show All Matches", @"networkWiden", self, @selector(widen:));
  _unfilter = MVPlaceButton(@"Clear Search", @"networkUnfilter", self, @selector(unfilter:));
  _none = [[MVEmptyState alloc] initWithName:@"networkNone" symbol:@"magnifyingglass" acts:@[_widen, _unfilter] inPane:NO];
  _none.hidden = YES;
  return _none.room;
}

/// Clear Search takes the words away and leaves the scope a person set; Show All, where there are no words, takes that.
- (void)unfilter:(id)sender {
  if (_filter.words.length) _filter.words = @"";
  else [_filter clear];
  [_filter focus];
}

/// The keyboard goes from the search to the list, its choice kept; to what was found, the first of it where none is
/// chosen. With none listed there is nothing to go on to.
- (BOOL)leaveSearch:(BOOL)toFound {
  MVRow *first = _list.rows.firstObject;
  if (!first || _list.hiddenOrHasHiddenAncestor) return NO;
  [_home makeFirstResponder:_list.tableView];
  if (toFound && !_list.selectedKeys.count) [_list selectKey:first.key];
  return YES;
}

/// Every request that holds the words: what narrowed the list beside them goes, and the keyboard is in the list.
- (void)widen:(id)sender {
  [_filter.narrow clear];
  [_filter changed:nil];
  [_home makeFirstResponder:_list.tableView];
}

/// How many requests hold the words past what the list is narrowed to, of those that stand here and of the whole as the
/// parent counted it. `exact`: no more than that do.
- (NSUInteger)othersWith:(NSString *)typed exact:(BOOL *)exact {
  // the parent counted those that fit the conditions alone
  NSNumber *whole = _filter.narrow.where ? nil : _filter.failedOnly ? _others
                                                                    : _matched;
  NSArray<NSString *> *words = MVNetworkWords(typed);
  NSUInteger here = 0;
  for (MVRow *row in _allRows) here += [self finds:row words:words];
  *exact = !_latest || whole;
  return MAX(here, whole.unsignedIntegerValue);
}

/// What no row that the list is narrowed to is, or has of the words.
- (NSString *)noneHas:(NSString *)words {
  NSString *alone = _filter.narrow.alone;
  if ([alone isEqual:@"failed"]) return MVFormat(@"No problem has “%@”", @[words]);
  if ([alone isEqual:@"host"]) return MVFormat(@"No request to %@ has “%@”", @[_filter.narrow.chosen[alone], words]);
  return MVFormat(@"Nothing listed here has “%@”", @[words]);
}

/// Why no row stands: still looked for, or nowhere in what was looked in, with what was not: headers and bodies that
/// could not be read, how many requests have less of them than there was, and all of them where a capture keeps none.
- (void)sayNone:(BOOL)none {
  _none.hidden = !none;
  if (!none) return;
  NSString *words = [_filter.words stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  _unfilter.title = MVWord(words.length ? @"Clear Search" : @"Show All");
  _none.waits = self.looking;
  BOOL exact = YES;
  NSUInteger others = words.length && _filter.narrow.on && !self.looking ? [self othersWith:words exact:&exact] : 0;
  _widen.hidden = !others;
  if (self.looking) return [_none say:MVWord(_filter.looksInside ? @"Searching headers and bodies" : @"Searching the whole capture") words:@""];
  NSMutableArray<NSString *> *says = [NSMutableArray array];
  if (others) {
    NSArray<NSString *> *many = @[MVCount(others)];
    _widen.title = exact ? MVFormat(others == 1 ? @"Show %@ Match" : @"Show %@ Matches", many) : MVWord(@"Show All Matches");
    [says addObject:exact ? MVFormat(others == 1 ? @"It is in %@ other request." : @"It is in %@ other requests.", many) : MVWord(@"Other requests have it.")];
  }
  if (words.length && _filter.looksInside && _insideFor.length) {
    if (_unlooked || !others) [says addObject:MVWord(_unlooked ? @"Headers and bodies could not be searched." : @"Headers and bodies were searched too.")];
    if (_bare) [says addObject:MVFormat(@"Requests without a saved body: %@", @[MVCount(_bare)])];
    if (_partly) [says addObject:MVFormat(@"Requests with headers or a body not saved whole: %@", @[MVCount(_partly)])];
  } else if ((words.length || asksInside(_filter.narrow.conditions)) && !_keeps && (_capturing || _kept)) [says addObject:MVWord(@"This capture keeps no headers or bodies. Only the address and the status were searched.")];
  NSString *plain = MVWord([_filter.narrow.alone isEqual:@"failed"] ? @"No problems" : @"No matching requests");
  [_none say:!words.length ? plain : others ? [self noneHas:words]
                                            : MVFormat(@"No request has “%@”", @[words])
       words:[says componentsJoinedByString:@"\n"]];
}

/// One that a person reads, edits or compares, whether it was among the latest or found past them, is kept beside what is
/// told next of the same capture: closed with the list's end, a draft in its card went with it. A list that is all the
/// capture has, as after Clear List, keeps none.
- (void)keepChosen {
  BOOL same = _since && [_since isEqual:_listSince];
  _listSince = _since;
  NSArray<NSString *> *chosen = [_list.selectedKeys arrayByAddingObjectsFromArray:_hidden ?: @[]];
  if (!same || !_latest || !chosen.count) return;
  _found = [_found arrayByAddingObjectsFromArray:[_entries filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *e, __unused NSDictionary *bindings) {
                                                             return [e isKindOfClass:NSDictionary.class] && [e[@"id"] isKindOfClass:NSNumber.class] && [chosen containsObject:[e[@"id"] stringValue]];
                                                           }]]];
}

/// The requests told, and those kept and those the op found past them, each once: older ones stand by when they began.
- (void)join {
  if (!_found.count && !_past.count) {
    _entries = _told;
    return;
  }
  NSMutableSet *held = [NSMutableSet set];
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSDictionary *e in [[_told arrayByAddingObjectsFromArray:_past ?: @[]] arrayByAddingObjectsFromArray:_found]) {
    if (![e isKindOfClass:NSDictionary.class]) continue;
    if (e[@"id"] && [held containsObject:e[@"id"]]) continue;
    if (e[@"id"]) [held addObject:e[@"id"]];
    [all addObject:e];
  }
  _entries = [all sortedArrayWithOptions:NSSortStable
                         usingComparator:^NSComparisonResult(NSDictionary *a, NSDictionary *b) {
                           return [@([a[@"id"] integerValue]) compare:@([b[@"id"] integerValue])];
                         }];
}

/// What the note says of the list where it is the latest of more: how many it shows, or how many of the whole match
/// what a person looks for, the parent's count where it knows all they said. The window matches words of its own too, as a
/// reason in its language: where the parent counted fewer, what stands here is the least there are.
- (nullable NSString *)cutSays:(NSUInteger)shown narrowed:(BOOL)narrowed {
  if (!narrowed && !_latest) return nil;
  if (narrowed && !shown) return nil;
  if (narrowed && _filter.searching && self.ofFile) return MVWord(_filter.looksInside ? @"Searching headers and bodies" : @"Searching the whole capture");
  // every request stands here: what the rows leave is all that match, once their headers and bodies were looked in
  if (narrowed && !_latest && !self.looking) return MVFormat(@"%@ of %@ match", @[MVCount(shown), MVCount(_total)]);
  if (!narrowed) return MVFormat(@"Showing the latest %@ of %@ requests", @[MVCount(_latest), MVCount(_total)]);
  // what failed is counted with each list, and words by the parent alone, once it answers for them
  NSNumber *whole = _filter.failedOnly && !_filter.words.length && !_filter.narrow.where ? _counts[@"failed"] : self.looking ? nil
                                                                                                                             : _matched;
  if ([whole isKindOfClass:NSNumber.class] && whole.unsignedIntegerValue >= shown) return MVFormat(@"%@ of %@ match", @[MVCount(whole.unsignedIntegerValue), MVCount(_total)]);
  return MVFormat(@"At least %@ of %@ match", @[MVCount(shown), MVCount(_total)]);
}

@end
