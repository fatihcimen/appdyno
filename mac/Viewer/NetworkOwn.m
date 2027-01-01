// What a person's own columns of the Network window's list hold, and how they come to stand in it.
#import "NetworkOwn.h"
#import "NetworkColumns.h"
#import "NetworkWidths.h"
#import "Window.h"

const NSUInteger MVNetworkOwnMost = 12;
/// How many requests are asked of at once; and how long an answer is waited for before they are asked of again.
static const NSUInteger kAtOnce = 200;
static const double kAnswerSeconds = 10;
static NSString *const kHeader = @"header", *const kJson = @"json";

NSString *MVNetworkOwnKey(NSDictionary<NSString *, NSString *> *field) {
  return [NSString stringWithFormat:@"%@:%@", field[@"field"], field[@"name"]];
}

NSDictionary<NSString *, NSString *> *MVNetworkOwnField(NSString *key) {
  for (NSString *field in @[kHeader, kJson]) {
    NSString *lead = [field stringByAppendingString:@":"];
    if ([key hasPrefix:lead] && key.length > lead.length) return @{@"field": field,
                                                                   @"name": [key substringFromIndex:lead.length]};
  }
  return nil;
}

NSString *MVNetworkOwnName(NSString *key) {
  NSString *name = MVNetworkOwnField(key)[@"name"] ?: @"";
  return [name hasPrefix:@"$."] ? [name substringFromIndex:2] : name;
}

/// A request in every capture: by its number, where it went and when it began, as another capture numbers its own from 1.
static NSString *rowKey(MVRow *row) {
  return [NSString stringWithFormat:@"%@ %@", MVNetworkTypeKey(row), row.entry[@"at"]];
}

@implementation MVNetworkOwnCells {
  /// What each request said in each column, by its own key and the column's: null where it has nothing there.
  NSMutableDictionary<NSString *, NSMutableDictionary<NSString *, id> *> *_said;
  /// Those asked of now, by their numbers, and when they were.
  NSDictionary<NSString *, NSString *> *_asked;
  NSDate *_askedAt;
  NSArray<MVRow *> *_rows;
}

- (instancetype)init {
  if ((self = [super init])) {
    _columns = @[];
    _rows = @[];
    _said = [NSMutableDictionary dictionary];
  }
  return self;
}

- (void)need:(NSArray<MVRow *> *)rows {
  _rows = rows;
  if (!_columns.count || !self.onAsk || (_asked && -_askedAt.timeIntervalSinceNow < kAnswerSeconds)) return;
  NSMutableDictionary<NSString *, NSString *> *asked = [NSMutableDictionary dictionary];
  NSMutableArray<NSNumber *> *ids = [NSMutableArray array];
  for (MVRow *row in [rows sortedArrayUsingComparator:^NSComparisonResult(MVRow *a, MVRow *b) { return [@(b.key.integerValue) compare:@(a.key.integerValue)]; }]) {
    if (ids.count == kAtOnce) break;
    if ([row.entry[@"inFlight"] boolValue] || MVNetworkPaused(row.entry)) continue;
    NSDictionary *said = _said[rowKey(row)];
    BOOL whole = YES;
    for (NSString *key in _columns) whole = whole && said[key];
    if (whole) continue;
    asked[row.key] = rowKey(row);
    [ids addObject:@(row.key.integerValue)];
  }
  _asked = ids.count ? asked : nil;
  _askedAt = NSDate.date;
  if (!ids.count) return;
  NSMutableArray<NSDictionary *> *fields = [NSMutableArray array];
  for (NSString *key in _columns) [fields addObject:MVNetworkOwnField(key) ?: @{}];
  self.onAsk(fields, ids);
}

- (void)take:(NSDictionary *)told {
  NSArray *columns = [told[@"columns"] isKindOfClass:NSArray.class] ? told[@"columns"] : @[];
  NSDictionary *of = [told[@"of"] isKindOfClass:NSDictionary.class] ? told[@"of"] : @{};
  for (NSString *number in of) {
    NSString *row = _asked[number];
    NSArray *said = [of[number] isKindOfClass:NSArray.class] ? of[number] : @[];
    if (!row || said.count != columns.count) continue;
    NSMutableDictionary<NSString *, id> *has = _said[row] ?: (_said[row] = [NSMutableDictionary dictionary]);
    for (NSUInteger i = 0; i < columns.count; i++) has[MVNetworkOwnKey(columns[i])] = said[i];
  }
  _asked = nil;
  [self need:_rows];
}

- (nullable NSString *)said:(MVRow *)row in:(NSString *)key {
  id said = _said[rowKey(row)][key];
  return [said isKindOfClass:NSString.class] ? said : nil;
}
@end

@implementation MVNetworkTable (Own)

- (void)ownColumns:(NSArray<NSString *> *)keys {
  self.own.columns = keys;
  [self.own need:self.rows];
}

- (BOOL)addColumn:(NSString *)key {
  return [(MVNetworkWidths *)[self valueForKey:@"_widths"] add:key];
}

/// The cells of them filled again in the rows the table holds; and the rows in their new order where one of them gives it.
- (void)showCells:(NSDictionary *)told {
  [self.own take:told];
  if (MVNetworkOwnField(self.sortKey)) {
    self.rows = self.rows;
    return;
  }
  NSArray<NSTableColumn *> *columns = self.tableView.tableColumns;
  [self.tableView enumerateAvailableRowViewsUsingBlock:^(NSTableRowView *view, NSInteger at) {
    if (at < 0 || (NSUInteger)at >= self.shown.count || self.shown[(NSUInteger)at].header) return;
    for (NSUInteger c = 0; c < columns.count && (NSInteger)c < view.numberOfColumns; c++) {
      if (!MVNetworkOwnField(columns[c].identifier)) continue;
      MVNetworkCell *cell = [view viewAtColumn:(NSInteger)c];
      if ([cell isKindOfClass:MVNetworkCell.class]) [self fill:cell key:columns[c].identifier row:self.shown[(NSUInteger)at]];
    }
  }];
}
@end
