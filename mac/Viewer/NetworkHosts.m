// The Network list's hosts: a row for each over its requests, with how many it has and how many failed, which a press on
// it closes over them and opens again. What a person closed stays closed as more comes and in the next capture; while
// words or the scope bar narrow the list every host is open, or what was looked for would stand out of sight.
#import "Choices.h"
#import "NetworkColumns.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

@implementation MVNetworkGroupCell {
  NSTextField *_host, *_failed, *_count;
  MVInk *_mark, *_open, *_closed;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.identifier = @"networkGroup";
    self.accessibilityElement = YES;
    self.accessibilityRole = NSAccessibilityButtonRole;
    _host = MVContentText(@"", MVStyleHeading);
    _host.lineBreakMode = NSLineBreakByTruncatingMiddle;
    [_host setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    _failed = MVContentText(@"", MVStyleSub);
    _count = MVContentText(@"", MVStyleSub);
    _count.textColor = MVQuietColor();
    _mark = [[MVInk alloc] initWithSymbol:@"exclamationmark.triangle.fill" color:MVMarkRed() size:10];
    _open = [[MVInk alloc] initWithSymbol:@"chevron.down" color:MVQuietColor() size:9];
    _closed = [[MVInk alloc] initWithSymbol:@"chevron.right" color:MVQuietColor() size:9];
    for (NSView *view in @[_open, _closed, _host, _mark, _failed, _count]) {
      view.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:view];
      [view.centerYAnchor constraintEqualToAnchor:self.centerYAnchor].active = YES;
    }
    for (NSView *end in @[_mark, _failed, _count]) [end setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationHorizontal];
    [NSLayoutConstraint activateConstraints:@[
      [_open.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                          constant:4],
      [_open.widthAnchor constraintEqualToConstant:12],
      [_closed.centerXAnchor constraintEqualToAnchor:_open.centerXAnchor],
      [_host.leadingAnchor constraintEqualToAnchor:_open.trailingAnchor
                                          constant:6],
      [_count.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                            constant:-8],
      [_failed.trailingAnchor constraintEqualToAnchor:_count.leadingAnchor
                                             constant:-10],
      [_mark.trailingAnchor constraintEqualToAnchor:_failed.leadingAnchor
                                           constant:-3],
      [_mark.widthAnchor constraintEqualToConstant:12],
      [_mark.heightAnchor constraintEqualToConstant:12],
      [_host.trailingAnchor constraintLessThanOrEqualToAnchor:_mark.leadingAnchor
                                                     constant:-8],
    ]];
  }
  return self;
}

- (void)show:(MVRow *)row {
  // at the text size chosen, which may have changed since the cell was made
  _host.font = MVPaneFont(12, NSFontWeightSemibold);
  _failed.font = MVPaneDigits(11, NSFontWeightSemibold);
  _count.font = MVPaneDigits(11, NSFontWeightRegular);
  _host.stringValue = row.title;
  _count.stringValue = MVFormat(row.count == 1 ? @"%@ request" : @"%@ requests", @[MVCount(row.count)]);
  _failed.stringValue = MVFormat(@"%@ failed", @[MVCount(row.failed)]);
  _failed.hidden = _mark.hidden = row.failed == 0;
  _open.hidden = row.closed;
  _closed.hidden = !row.closed;
  self.accessibilityLabel = row.says;
  self.accessibilityValue = MVWord(row.closed ? @"closed" : @"open");
}

- (BOOL)accessibilityPerformPress {
  if (self.onPress) self.onPress(_host.stringValue);
  return self.onPress != nil;
}

- (NSString *)words {
  return [NSString stringWithFormat:@"%@|%@|%@", _host.stringValue, _failed.hidden ? @"" : _failed.stringValue, _count.stringValue];
}
@end

MVRow *MVNetworkGroupRow(NSString *host, NSUInteger count, NSUInteger failed) {
  MVRow *row = [MVRow headerNamed:host];
  // no request's: a request's key is its number
  row.key = [@"host " stringByAppendingString:host];
  row.count = count;
  row.failed = failed;
  NSMutableArray<NSString *> *says = [NSMutableArray arrayWithObjects:host, MVFormat(count == 1 ? @"%@ request" : @"%@ requests", @[MVCount(count)]), nil];
  if (failed) [says addObject:MVFormat(@"%@ failed", @[MVCount(failed)])];
  row.says = [says componentsJoinedByString:@", "];
  return row;
}

@implementation MVNetworkHosts {
  /// The hosts closed; and those closed before the list was narrowed.
  NSMutableSet<NSString *> *_closed, *_before;
  /// Every host of the list last made.
  NSArray<NSString *> *_hosts;
}

- (instancetype)init {
  if ((self = [super init])) {
    _closed = [NSMutableSet set];
    _hosts = @[];
  }
  return self;
}

- (void)setNarrowed:(BOOL)narrowed {
  if (narrowed == _narrowed) return;
  _narrowed = narrowed;
  if (narrowed) {
    _before = _closed;
    _closed = [NSMutableSet set];
  } else _closed = _before;
}

- (void)turn:(NSString *)host {
  if ([_closed containsObject:host]) [_closed removeObject:host];
  else [_closed addObject:host];
}

- (BOOL)open:(NSString *)host {
  BOOL was = [_closed containsObject:host];
  [_closed removeObject:host];
  return was;
}

- (BOOL)anyClosed {
  return _closed.count > 0;
}

- (BOOL)allClosed {
  return _hosts.count && [[NSSet setWithArray:_hosts] isSubsetOfSet:_closed];
}

- (void)closeAll:(BOOL)closed {
  if (closed) [_closed addObjectsFromArray:_hosts];
  else [_closed removeAllObjects];
}

- (NSArray<MVRow *> *)rowsOf:(NSArray<MVRow *> *)rows by:(NSString * (^)(MVRow *row))hostOf counts:(nullable NSDictionary<NSString *, NSArray<NSNumber *> *> *)counts down:(BOOL)down all:(NSArray<MVRow *> **)all {
  NSMutableDictionary<NSString *, NSMutableArray<MVRow *> *> *of = [NSMutableDictionary dictionary];
  NSMutableArray<MVRow *> *out = [NSMutableArray arrayWithCapacity:rows.count + 16], *every = [NSMutableArray arrayWithCapacity:rows.count];
  for (MVRow *row in rows) {
    NSString *host = hostOf(row);
    if (!host.length) {
      [out addObject:row];
      [every addObject:row];
      continue;
    }
    if (!of[host]) of[host] = [NSMutableArray array];
    [of[host] addObject:row];
  }
  _hosts = [of.allKeys sortedArrayUsingComparator:^NSComparisonResult(NSString *a, NSString *b) {
    NSComparisonResult said = [a localizedStandardCompare:b];
    return down ? -said : said;
  }];
  for (NSString *host in _hosts) {
    NSArray<NSNumber *> *counted = counts[host];
    BOOL whole = [counted isKindOfClass:NSArray.class] && counted.count == 2;
    MVRow *head = MVNetworkGroupRow(host, whole ? counted[0].unsignedIntegerValue : of[host].count, whole ? counted[1].unsignedIntegerValue : MVNetworkBad(of[host]));
    head.closed = [_closed containsObject:host];
    [out addObject:head];
    if (!head.closed) [out addObjectsFromArray:of[host]];
    [every addObjectsFromArray:of[host]];
  }
  *all = every;
  return out;
}

@end

@implementation MVNetworkTable (Hosts)

- (BOOL)narrowed {
  return self.groups.narrowed;
}

- (void)setNarrowed:(BOOL)narrowed {
  self.groups.narrowed = narrowed;
}

- (BOOL)allClosed {
  return self.groups.allClosed;
}

- (void)closeAll:(BOOL)closed {
  [self.groups closeAll:closed];
  [self turned];
}

- (void)pressed:(id)sender {
  NSInteger at = self.tableView.clickedRow;
  MVRow *row = at >= 0 && at < (NSInteger)self.shown.count ? self.shown[(NSUInteger)at] : nil;
  if (!row.header) return;
  if (NSApp.currentEvent.modifierFlags & NSEventModifierFlagOption) return [self closeAll:!row.closed];
  [self turnHost:row.title];
}

- (void)turnHost:(NSString *)host {
  [self.groups turn:host];
  [self turned];
}

/// The rows as the hosts are closed now, the list standing where it stood. What was chosen under one that closed is
/// chosen no more, which is told as a person's own choice is.
- (void)turned {
  NSUInteger chosen = self.selectedKeys.count;
  [self take:self.rows];
  if (chosen != self.selectedKeys.count && self.onSelect) self.onSelect(self.selected);
}

- (void)reveal:(NSArray<NSString *> *)keys {
  // most lists have none closed, and one of thousands is chosen in with each arrow key
  if (!self.byHost || !self.groups.anyClosed) return;
  NSSet<NSString *> *asked = [NSSet setWithArray:keys];
  BOOL opened = NO;
  for (MVRow *row in self.rows)
    if ([asked containsObject:row.key]) opened |= [self.groups open:[self hostOf:row]];
  if (opened) [self turned];
}

@end
