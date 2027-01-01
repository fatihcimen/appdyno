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
    _conditions = @[];
  }
  return self;
}

- (void)setFailed:(BOOL)failed {
  _failed = failed;
  _fault = MVNetworkFaultAny;
}

- (void)setFault:(MVNetworkFault)fault {
  _fault = fault;
  if (fault != MVNetworkFaultAny) _failed = YES;
}

- (NSDictionary<NSString *, id> *)where {
  if (!_conditions.count && !_range) return nil;
  NSMutableDictionary<NSString *, id> *where = [@{@"of": _conditions} mutableCopy];
  if (_anyOf && _conditions.count > 1) where[@"any"] = @YES;
  [where addEntriesFromDictionary:_range ?: @{}];
  return where;
}

- (NSString *)alone {
  if (self.where || _mocked || _paused || _kept || _hidden.count || _failed + _chosen.count != 1) return nil;
  return _failed ? @"failed" : _chosen.allKeys.firstObject;
}

- (BOOL)apart {
  return _fault != MVNetworkFaultAny || _mocked || _paused || _kept || _chosen.count || _hidden.count;
}

- (BOOL)known {
  return _kept && !_failed && !_mocked && !_paused;
}

- (BOOL)on {
  return _failed || self.apart || self.where;
}

- (BOOL)takesProblem:(MVRow *)row {
  if (!_failed || !row.bad) return NO;
  return _fault == MVNetworkFaultAny || MVNetworkInside(row.entry) == (_fault == MVNetworkFaultInside);
}

- (BOOL)takes:(MVRow *)row host:(NSString * (^)(void))host type:(NSString * (^)(void))type {
  // how it went: any of those on, and all where none is
  BOOL scoped = _failed || _mocked || _paused || _kept;
  if (scoped && ![self takesProblem:row] && !(_mocked && MVNetworkByRule(row.entry)) && !(_paused && MVNetworkPaused(row.entry)) && !(_kept && row.kept)) return NO;
  // as the parent last said: till it has, and while it is asked again, no request goes for what is not known of it
  if (_fits && self.where && ![_fits containsObject:row.key]) return NO;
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
  self.failed = _mocked = _paused = _kept = NO;
  [_chosen removeAllObjects];
  [_hidden removeAllObjects];
  _conditions = @[];
  _anyOf = NO;
}

@end
