// A request of the Network window compared with an earlier one of its endpoint, or with the one chosen beside it: the
// parent reads both whole, finds what an agent's `read` with `diff=` finds, made off this Mac's main thread, and gives
// it in parts, hidden values hidden unless a person shows them. The request's card sets them out under Changes. And a
// request sent again: its new row is chosen, and opens there beside the one it came from.
#import "NetworkCard.h"
#import "NetworkPane.h"

static NSString *const kCompare = @"networkCompare";

@implementation MVNetworkPane (Compare)

/// The request chosen beside the one of that key, where a person chose two; nil where not.
- (nullable NSString *)chosenBeside:(nullable NSString *)key {
  NSArray<NSString *> *keys = _list.selectedKeys;
  if (keys.count != 2 || !key || ![keys containsObject:key]) return nil;
  return [keys[0] isEqual:key] ? keys[1] : keys[0];
}

/// Compare stands over the list while two are chosen, off with why where a capture kept nothing to compare.
- (void)sayCompare {
  NSString *key = _list.selected.key;
  BOOL two = [self chosenBeside:key] != nil;
  [_scope compares:two whyOff:two ? [self whyOff:kCompare on:key] : nil];
}

/// Asked of each row as it is made: by which request is the first of its endpoint, found once for a list.
- (nullable NSString *)whyNotCompared:(NSDictionary *)e key:(nullable NSString *)key {
  if (_firstsOf != _entries) {
    _firstsOf = _entries;
    _firsts = MVNetworkFirsts(_entries);
  }
  NSString *own = [e[@"id"] description] ?: key, *first = [e[@"endpoint"] isKindOfClass:NSString.class] ? _firsts[e[@"endpoint"]] : nil;
  BOOL earlier = e[@"again"] || (first && ![first isEqual:own]) || [self chosenBeside:key];
  return !earlier ? @"No earlier request like it. Choose two in the list to compare them." : _keeps ? nil
                                                                                                    : @"Headers and bodies were not saved";
}

- (void)compareOn:(nullable NSString *)key {
  // the rules stand where the card does: they close first, a form being written asking as it does for any other way out
  if (_onRules) {
    __weak MVNetworkPane *weak = self;
    return [_rules leave:^{
      [weak closeRules];
      [weak compareOn:key];
    }];
  }
  // a row's menu acts on the row it opened on, which may be none of those chosen
  if (![self chosenBeside:key] && ![_list.selected.key isEqual:key]) [_list selectKey:key];
  [_detailView openChanges];
}

- (void)setOut:(MVNetworkDetailView *)card key:(NSString *)key entry:(NSDictionary *)entry {
  NSArray<NSDictionary *> *others = MVNetworkEarlier(entry, _entries);
  NSString *beside = card == _detailView ? [self chosenBeside:key] : nil;
  NSDictionary *chosen = beside ? [self entryOf:beside] : nil;
  if (chosen) {
    NSMutableArray<NSDictionary *> *rest = [others mutableCopy];
    [rest removeObjectIdenticalTo:chosen];
    others = [@[chosen] arrayByAddingObjectsFromArray:rest];
  }
  [card.changes show:entry others:others beside:chosen ? beside : nil];
  __weak MVNetworkPane *weak = self;
  card.changes.onAsk = ^(NSString *other) {
    [weak compare:key with:other];
  };
}

/// The earlier as what was and the later as what is, as an agent asks `read id=<later> diff=<earlier>`.
- (void)compare:(NSString *)key with:(NSString *)other {
  NSInteger one = key.integerValue, two = other.integerValue;
  // the card asks by itself: why two cannot be compared is told to it, and not at the window's foot
  NSMutableDictionary *m = [@{@"op": @"control", @"name": kCompare, @"id": @(MAX(one, two)), @"diff": @(MIN(one, two)), @"card": @YES} mutableCopy];
  if (_real) m[@"real"] = @YES;
  MVPaneSend(self, m);
}

/// The row a request sent again made, chosen as the list with it comes, where a person still has the one it came from
/// chosen: one who went on reading another is not taken from it.
- (void)chooseSent {
  NSDictionary *sent = _sent;
  NSString *key = [sent[@"sent"] description];
  if (!key || ![self entryOf:key]) return;
  _sent = nil;
  BOOL listed = [_list.rows indexOfObjectPassingTest:^BOOL(MVRow *row, __unused NSUInteger at, __unused BOOL *stop) {
                  return [row.key isEqual:key];
                }] != NSNotFound;
  if (!listed || ![_list.selectedKeys isEqual:@[[sent[@"id"] description] ?: @""]]) return;
  [_list selectKey:key];
  [_detailView peekChanges];
}

@end
