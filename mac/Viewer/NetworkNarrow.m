// What narrows the Network window's list beside a person's words, and whether a request stands in it.
#import "List.h"
#import "NetworkScope.h"

NSArray<NSString *> *MVNetworkKinds(void) {
  return @[@"method", @"status", @"type", @"host"];
}

BOOL MVNetworkIsOf(NSString *kind, NSString *_Nullable said, NSString *choice) {
  if ([said isEqual:choice]) return YES;
  // a class of statuses, `4xx`, holds each of them
  return [kind isEqual:@"status"] && [choice hasSuffix:@"xx"] && said.length == 3 && [said hasPrefix:[choice substringToIndex:1]];
}

@implementation MVNetworkNarrow

- (instancetype)init {
  if ((self = [super init])) {
    _chosen = [NSMutableDictionary dictionary];
    _hidden = [NSMutableOrderedSet orderedSet];
  }
  return self;
}

- (BOOL)apart {
  return _mocked || _paused || _kept || _chosen.count || _hidden.count;
}

- (BOOL)known {
  return _kept && !_failed && !_mocked && !_paused;
}

- (BOOL)on {
  return _failed || self.apart;
}

- (BOOL)takes:(MVRow *)row host:(NSString * (^)(void))host type:(NSString * (^)(void))type {
  // how it went: any of those on, and all where none is
  BOOL scoped = _failed || _mocked || _paused || _kept;
  if (scoped && !(_failed && row.bad) && !(_mocked && MVNetworkByRule(row.entry)) && !(_paused && MVNetworkPaused(row.entry)) && !(_kept && row.kept)) return NO;
  if (_hidden.count && [_hidden containsObject:host()]) return NO;
  for (NSString *kind in _chosen) {
    NSString *said = [kind isEqual:@"method"] ? row.method : [kind isEqual:@"status"] ? row.code
                                                         : [kind isEqual:@"type"]     ? type()
                                                                                      : host();
    if (!MVNetworkIsOf(kind, said, _chosen[kind])) return NO;
  }
  return YES;
}

- (void)clear {
  _failed = _mocked = _paused = _kept = NO;
  [_chosen removeAllObjects];
  [_hidden removeAllObjects];
}

@end
