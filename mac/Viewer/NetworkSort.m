// The order the Network window lists its requests in: by what a column says of each, and those alike as each began. A
// capture tells its list every few seconds and a group opened lists it again, each time sorted whole.
#import "List.h"
#import "NetworkColumns.h"
#import "NetworkOwn.h"

/// A row by what it is sorted by, each a number: read once, not at each comparison.
typedef struct {
  double value;
  NSInteger number;
  NSUInteger at;
} Place;

/// Where each of some words stands among them as a person orders words, the same number for two that read the same: of
/// thousands of requests few hosts and types differ, and a sort compares them once.
static NSDictionary<NSString *, NSNumber *> *ranks(NSSet<NSString *> *words) {
  NSArray<NSString *> *each = [words.allObjects sortedArrayUsingSelector:@selector(localizedStandardCompare:)];
  NSMutableDictionary<NSString *, NSNumber *> *ranks = [NSMutableDictionary dictionaryWithCapacity:each.count];
  NSInteger rank = 0;
  for (NSUInteger i = 0; i < each.count; i++) {
    if (i && [each[i - 1] localizedStandardCompare:each[i]] != NSOrderedSame) rank++;
    ranks[each[i]] = @(rank);
  }
  return ranks;
}

/// What a row says in a column of words; nil in one of figures.
static NSString *_Nullable wordsOf(MVRow *row, NSString *key, BOOL own, NSString *_Nullable (^told)(MVRow *row)) {
  if (own) return told(row) ?: @"";
  if ([key isEqual:@"method"]) return row.method ?: @"";
  if ([key isEqual:@"host"]) return MVNetworkHostOf(row);
  if ([key isEqual:@"path"]) return MVNetworkPathOf(row);
  if ([key isEqual:@"type"]) return MVNetworkTypeOf(row.entry, told(row), NULL);
  return nil;
}

NSArray<NSString *> *MVNetworkSplit(NSArray<MVRow *> *rows, NSString * (^nameOf)(MVRow *row), NSDictionary<NSString *, NSArray<MVRow *> *> **split) {
  NSMutableDictionary<NSString *, NSMutableArray<MVRow *> *> *own = [NSMutableDictionary dictionary];
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (MVRow *row in rows) {
    NSString *name = nameOf(row);
    NSMutableArray<MVRow *> *of = own[name];
    if (!of) {
      own[name] = of = [NSMutableArray array];
      [names addObject:name];
    }
    [of addObject:row];
  }
  *split = own;
  return names;
}

NSArray<MVRow *> *MVNetworkSorted(NSArray<MVRow *> *rows, NSString *key, BOOL up, NSString *_Nullable (^told)(MVRow *row)) {
  NSUInteger count = rows.count;
  if (count < 2) return [rows copy];
  BOOL own = MVNetworkOwnField(key) != nil;
  // its figures in an entry, where it has any: any other column of figures is the order the requests began in
  NSString *figure = @{@"status": @"status",
                       @"size": @"bytes",
                       @"ms": @"ms"}[key];
  NSMutableArray<NSString *> *words = wordsOf(rows[0], key, own, told) ? [NSMutableArray arrayWithCapacity:count] : nil;
  if (words)
    for (MVRow *row in rows) [words addObject:wordsOf(row, key, own, told) ?: @""];
  NSDictionary<NSString *, NSNumber *> *rank = words ? ranks([NSSet setWithArray:words]) : nil;
  Place *places = calloc(count, sizeof(Place));
  NSUInteger at = 0;
  for (MVRow *row in rows) {
    NSNumber *given = row.entry[@"id"];
    // its key is that number in words, which thousands are slow to be read back from
    NSInteger number = [given isKindOfClass:NSNumber.class] ? given.integerValue : row.key.integerValue;
    double value = words ? rank[words[at]].doubleValue : figure ? [row.entry[figure] doubleValue]
                                                                : (double)number;
    places[at] = (Place){value, number, at};
    at++;
  }
  // one that keeps the order of those alike in both, as a list with two of one number may hold
  mergesort_b(places, count, sizeof(Place), ^int(const void *a, const void *b) {
    const Place *x = a, *y = b;
    int said = x->value < y->value ? -1 : x->value > y->value ? 1
                                      : x->number < y->number ? -1
                                                              : x->number > y->number;
    return up ? said : -said;
  });
  NSMutableArray<MVRow *> *out = [NSMutableArray arrayWithCapacity:count];
  for (NSUInteger i = 0; i < count; i++) [out addObject:rows[places[i].at]];
  free(places);
  return out;
}
