// What a person looks for in the Network pane past what its rows say: their words and the scope of what failed are asked
// of the parent once they stop typing, which looks in every request's address, headers and bodies. What it finds stands
// in the list beside what that holds, each request once, with the part that held a word, narrowed by the same words.
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

/// How long after a person's last key the op is asked.
static const double kSeekSeconds = 0.3;

static const double kNoneWide = 420;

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

@implementation MVNetworkPane (Finds)

/// The words and the scope a person set, asked of the parent once they stop typing, and only where they changed: a read
/// that lists requests runs, and none is asked of a capture that ended.
- (void)seek {
  [_seeking invalidate];
  _seeking = nil;
  NSString *words = [_filter.words stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet];
  BOOL file = self.ofFile;
  // what failed in a file is in its rows, all of which stand here: only words are looked for past them
  NSString *key = [NSString stringWithFormat:@"%d %@", !file && _filter.failedOnly, words];
  if (_insideFor && ![words isEqual:_insideFor] && !continues(words, _insideFor)) _inside = nil;
  if (!words.length) _insideFor = nil;
  if (file) {
    // asked or about to be, nothing is said to match or not till it is answered
    _filter.searching = words.length && ![words isEqual:_insideFor];
    if (!words.length) _soughtKey = nil;
  }
  if ([key isEqual:_soughtKey ?: @"0 "] || !(file || MVNetworkLists(_capturing))) return;
  __weak MVNetworkPane *weak = self;
  _seeking = [NSTimer scheduledTimerWithTimeInterval:kSeekSeconds
                                             repeats:NO
                                               block:^(__unused NSTimer *timer) {
                                                 MVNetworkPane *pane = weak;
                                                 if (!pane) return;
                                                 pane->_soughtKey = key;
                                                 NSMutableDictionary *m = [@{@"op": @"control", @"name": @"networkFind"} mutableCopy];
                                                 if (words.length) m[@"words"] = words;
                                                 if (!file && pane->_filter.failedOnly) m[@"failed"] = @YES;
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
  NSString *key = [NSString stringWithFormat:@"%d %@", [sought[@"failed"] boolValue], words];
  if (words.length && [words isEqual:_filter.words]) [self takeInside:m words:words];
  // some of it may still be to be looked in, which the parent goes on to at once
  if ([key isEqual:_soughtKey] || !MVNetworkLists(_capturing)) _filter.searching = [m[@"searching"] boolValue];
}

/// What the parent found in the headers and bodies for those words, and what it could not look in.
- (void)takeInside:(NSDictionary *)m words:(NSString *)words {
  _inside = [m[@"inside"] isKindOfClass:NSArray.class] ? [m[@"inside"] filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"self isKindOfClass: %@", NSDictionary.class]] : nil;
  _insideFor = words;
  _bare = [m[@"bare"] isKindOfClass:NSNumber.class] ? [m[@"bare"] unsignedIntegerValue] : 0;
  _partly = [m[@"partly"] isKindOfClass:NSNumber.class] ? [m[@"partly"] unsignedIntegerValue] : 0;
  _unlooked = [m[@"unread"] boolValue];
}

/// Still asked, or about to be: nothing is said yet of what the whole capture or the file holds. A capture whose every
/// request stands here, with no headers or bodies kept, was looked through as the words were typed.
- (BOOL)looking {
  return (self.ofFile || _latest || (_keeps && _filter.words.length)) && (_filter.searching || _seeking.valid);
}

- (BOOL)ofFile {
  return _har != nil || (_kept && _keeps);
}

/// What the parent found for the words that stand now: an answer to words typed over since is another search's.
- (void)showInside:(NSDictionary *)m {
  NSDictionary *sought = [m[@"sought"] isKindOfClass:NSDictionary.class] ? m[@"sought"] : @{};
  NSString *words = [sought[@"words"] isKindOfClass:NSString.class] ? sought[@"words"] : @"";
  if (!self.ofFile || ![words isEqual:_filter.words]) return;
  [self takeInside:m words:words];
  _filter.searching = NO;
  [self relist];
  [self layOut];
  [self showDetail:_list.selected.key];
}

/// The list is another source's now: what was looked for in the one before is asked of this one, where words still stand.
- (void)forgetSearch {
  [_seeking invalidate];
  _seeking = nil;
  _inside = nil;
  _soughtKey = _insideFor = nil;
  _filter.searching = NO;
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

/// In place of the list, in the middle of its room: a search's mark, why nothing stands, and what brings it back.
- (NSView *)makeNone {
  NSView *room = [NSView new];
  [room setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  _noneWords = MVText(@"", MVStyleCallout);
  _noneWords.alignment = NSTextAlignmentCenter;
  _noneWords.maximumNumberOfLines = 0;
  _noneWords.lineBreakMode = NSLineBreakByWordWrapping;
  _noneWords.preferredMaxLayoutWidth = kNoneWide;
  NSStackView *all = [NSStackView stackViewWithViews:@[[[MVInk alloc] initWithSymbol:@"magnifyingglass" color:MVQuietColor() size:26], _noneWords, MVPlaceButton(@"Clear Filter", @"networkUnfilter", self, @selector(unfilter:))]];
  all.orientation = NSUserInterfaceLayoutOrientationVertical;
  all.spacing = 12;
  all.identifier = @"networkNone";
  all.translatesAutoresizingMaskIntoConstraints = NO;
  all.hidden = YES;
  _none = all;
  [room addSubview:all];
  [NSLayoutConstraint activateConstraints:@[
    [all.centerXAnchor constraintEqualToAnchor:room.centerXAnchor],
    [all.centerYAnchor constraintEqualToAnchor:room.centerYAnchor],
    [all.widthAnchor constraintLessThanOrEqualToAnchor:room.widthAnchor],
    [all.topAnchor constraintGreaterThanOrEqualToAnchor:room.topAnchor],
  ]];
  return room;
}

- (void)unfilter:(id)sender {
  [_filter clear];
  [_filter focus];
}

/// Why no row stands: still looked for, or nowhere in what was looked in, with what was not: headers and bodies that
/// could not be read, how many requests have less of them than there was, and all of them where a capture keeps none.
- (void)sayNone:(BOOL)none {
  _none.hidden = !none;
  if (!none) return;
  if (self.looking) {
    _noneWords.stringValue = MVWord(_filter.looksInside ? @"Searching headers and bodies" : @"Searching the whole capture");
    return;
  }
  NSMutableArray<NSString *> *says = [NSMutableArray arrayWithObject:MVWord(@"No matching requests.")];
  BOOL words = _filter.words.length > 0;
  if (words && _filter.looksInside && _insideFor.length) {
    [says addObject:MVWord(_unlooked ? @"Headers and bodies could not be searched." : @"Headers and bodies were searched too.")];
    if (_bare) [says addObject:MVFormat(@"Requests without a saved body: %@", @[MVCount(_bare)])];
    if (_partly) [says addObject:MVFormat(@"Requests with headers or a body not saved whole: %@", @[MVCount(_partly)])];
  } else if (words && _capturing) [says addObject:MVWord(@"This capture keeps no headers or bodies. Only the address and the status were searched.")];
  _noneWords.stringValue = [says componentsJoinedByString:@"\n"];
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

/// The requests told, and those the op found past them, each once: found ones that are older stand by when they began.
- (void)join {
  if (!_found.count) {
    _entries = _told;
    return;
  }
  NSMutableSet *held = [NSMutableSet set];
  NSMutableArray<NSDictionary *> *all = [NSMutableArray array];
  for (NSDictionary *e in [_told arrayByAddingObjectsFromArray:_found]) {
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
  if (narrowed && _filter.searching && self.ofFile) return MVWord(@"Searching headers and bodies");
  // every request stands here: what the rows leave is all that match, once their headers and bodies were looked in
  if (narrowed && !_latest && !self.looking) return MVFormat(@"%@ of %@ match", @[MVCount(shown), MVCount(_total)]);
  if (!narrowed) return MVFormat(@"Showing the latest %@ of %@ requests", @[MVCount(_latest), MVCount(_total)]);
  // what failed is counted with each list, and words by the parent alone, once it answers for them
  NSNumber *whole = _filter.failedOnly && !_filter.words.length ? _counts[@"failed"] : self.looking ? nil
                                                                                                    : _matched;
  if ([whole isKindOfClass:NSNumber.class] && whole.unsignedIntegerValue >= shown) return MVFormat(@"%@ of %@ match", @[MVCount(whole.unsignedIntegerValue), MVCount(_total)]);
  return MVFormat(@"At least %@ of %@ match", @[MVCount(shown), MVCount(_total)]);
}

@end
