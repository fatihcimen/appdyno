// The menus of the scope bar: what the listed requests are, by their method, status, type and host, with how many of
// each, made as each menu opens and not as each request comes. One of each kind is chosen at a time.
#import "Choices.h"
#import "List.h"
#import "NetworkColumns.h"
#import "NetworkWhere.h"
#import "Words.h"

/// Each kind's name, the item that chooses none of it, its menu's name to a click, and what it does.
typedef struct {
  const char *kind, *title, *any, *name, *tip;
} MVKindRow;

static const MVKindRow kKinds[] = {
    {"method", "Method", "Any Method", "networkMethodOf", "Shows only the listed requests of one method"},
    {"status", "Status", "Any Status", "networkStatusOf", "Shows only the listed requests of one status"},
    {"type", "Type", "Any Type", "networkTypeOf", "Shows only the listed requests of one type"},
    {"host", "Host", "Any Host", "networkHostOf", "Shows only the listed requests to one host"},
};

static const MVKindRow *rowOf(NSString *kind) {
  for (NSUInteger i = 0; i < sizeof kKinds / sizeof kKinds[0]; i++)
    if ([kind isEqual:@(kKinds[i].kind)]) return &kKinds[i];
  return &kKinds[0];
}

/// An item with how many at its end, all of a menu's under one another.
static NSAttributedString *counted(NSString *words, NSUInteger count, CGFloat wide) {
  NSMutableParagraphStyle *line = [NSMutableParagraphStyle new];
  line.tabStops = @[[[NSTextTab alloc] initWithTextAlignment:NSTextAlignmentRight location:wide options:@{}]];
  NSMutableAttributedString *all = [[NSMutableAttributedString alloc] initWithString:[words stringByAppendingString:@"\t"] attributes:@{NSFontAttributeName: [NSFont menuFontOfSize:0], NSParagraphStyleAttributeName: line}];
  [all appendAttributedString:[[NSAttributedString alloc] initWithString:MVCount(count) attributes:@{NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:NSFont.systemFontSize weight:NSFontWeightRegular], NSParagraphStyleAttributeName: line, NSForegroundColorAttributeName: NSColor.secondaryLabelColor}]];
  return all;
}

@implementation MVScopeKinds {
  __weak MVFilterField *_filter;
  __weak MVNetworkTable *_list;
}

- (instancetype)initWithFilter:(MVFilterField *)filter list:(MVNetworkTable *)list {
  if ((self = [super init])) {
    _filter = filter;
    _list = list;
    _rows = @[];
    _away = @[];
    __weak MVScopeKinds *weak = self;
    NSMutableArray<MVScopeMenu *> *menus = [NSMutableArray array];
    for (NSString *kind in MVNetworkKinds()) {
      const MVKindRow *row = rowOf(kind);
      MVScopeMenu *menu = [MVScopeMenu menuNamed:@(row->name) words:MVWord(@(row->title)) tip:MVWord(@(row->tip))];
      menu.list.identifier = kind;
      menu.list.delegate = self;
      menu.onClear = ^{
        [weak take:nil of:kind];
      };
      [menus addObject:menu];
    }
    _menus = menus;
    _one = [MVScopeMenu menuNamed:@"networkFilterOf" words:MVWord(@"Filter") tip:MVWord(@"Shows only the listed requests of one method, status, type or host")];
    _one.list.delegate = self;
    _one.onClear = ^{
      [weak clearAll];
    };
  }
  return self;
}

- (void)tell {
  [self showChosen];
  if (self.onChange) self.onChange();
}

- (void)take:(nullable NSString *)choice of:(NSString *)kind {
  _filter.narrow.chosen[kind] = choice;
  [self tell];
}

/// What `one` says is chosen, and clears.
- (NSDictionary<NSString *, NSString *> *)saidByOne {
  NSMutableDictionary<NSString *, NSString *> *said = [_filter.narrow.chosen mutableCopy];
  if (_hostSaid) [said removeObjectForKey:@"host"];
  return said;
}

- (void)clearAll {
  [_filter.narrow.chosen removeObjectsForKeys:self.saidByOne.allKeys];
  [self tell];
}

/// Each menu by what is chosen in it, and the one that stands for all four by how many are.
- (void)showChosen {
  NSDictionary<NSString *, NSString *> *chosen = _filter.narrow.chosen;
  for (MVScopeMenu *menu in _menus) menu.choice = chosen[menu.list.identifier];
  chosen = self.saidByOne;
  _one.choice = chosen.count == 1 ? chosen.allValues.firstObject : chosen.count ? MVCount(chosen.count)
                                                                                : nil;
}

- (NSString *)said:(MVRow *)row of:(NSString *)kind {
  if ([kind isEqual:@"method"]) return row.method ?: @"";
  if ([kind isEqual:@"status"]) return row.code ?: @"";
  return ([kind isEqual:@"type"] ? [_list typeOf:row] : MVNetworkHostOf(row)) ?: @"";
}

/// What there is of a kind, each with how many: statuses by their class and then each, in their order; the rest by how
/// many, the most first.
- (NSArray<NSArray *> *)counted:(NSString *)kind {
  NSCountedSet<NSString *> *all = [NSCountedSet set], *classes = [NSCountedSet set];
  BOOL status = [kind isEqual:@"status"];
  for (MVRow *row in _rows) {
    NSString *said = [self said:row of:kind];
    if (!said.length || (status && !said.integerValue)) continue;
    [all addObject:said];
    if (status) [classes addObject:[[said substringToIndex:1] stringByAppendingString:@"xx"]];
  }
  NSArray<NSArray *> * (^listed)(NSCountedSet<NSString *> *) = ^(NSCountedSet<NSString *> *of) {
    NSMutableArray<NSArray *> *out = [NSMutableArray array];
    for (NSString *each in [of.allObjects sortedArrayUsingComparator:^NSComparisonResult(NSString *a, NSString *b) {
           NSUInteger one = [of countForObject:a], two = [of countForObject:b];
           return status || one == two ? [a localizedStandardCompare:b] : one > two ? NSOrderedAscending
                                                                                    : NSOrderedDescending;
         }]) [out addObject:@[each, @([of countForObject:each])]];
    return out;
  };
  return [listed(classes) arrayByAddingObjectsFromArray:listed(all)];
}

- (NSMenuItem *)add:(NSString *)title to:(NSMenu *)menu kind:(NSString *)kind choice:(nullable NSString *)choice {
  NSMenuItem *item = [menu addItemWithTitle:title action:@selector(chosen:) keyEquivalent:@""];
  item.target = self;
  item.identifier = kind;
  item.representedObject = choice;
  NSString *now = _filter.narrow.chosen[kind];
  item.state = now == choice || [now isEqual:choice] ? NSControlStateValueOn : NSControlStateValueOff;
  return item;
}

/// Said over what a menu counts, where the list is the latest of more.
- (void)sayLatest:(NSMenu *)menu {
  if (!_latest) return;
  [menu addItemWithTitle:MVFormat(@"Of the latest %@ requests", @[MVCount(_latest)]) action:NULL keyEquivalent:@""].enabled = NO;
}

- (void)fill:(NSMenu *)menu kind:(NSString *)kind {
  [self sayLatest:menu];
  [self add:MVWord(@(rowOf(kind)->any)) to:menu kind:kind choice:nil];
  NSArray<NSArray *> *all = [self counted:kind];
  if (all.count) [menu addItem:NSMenuItem.separatorItem];
  CGFloat wide = 0;
  for (NSArray *one in all) wide = MAX(wide, [one[0] sizeWithAttributes:@{NSFontAttributeName: [NSFont menuFontOfSize:0]}].width);
  BOOL inClass = NO;
  for (NSArray *one in all) {
    // a line between the classes and each status
    BOOL group = [one[0] hasSuffix:@"xx"];
    if (inClass && !group) [menu addItem:NSMenuItem.separatorItem];
    inClass = group;
    [self add:one[0] to:menu kind:kind choice:one[0]].attributedTitle = counted(one[0], [one[1] unsignedIntegerValue], ceil(wide) + 56);
  }
}

- (void)menuNeedsUpdate:(NSMenu *)menu {
  [menu removeAllItems];
  if (menu != _one.list) {
    [self fill:menu kind:menu.identifier];
    return [_conditions joinMenu:menu field:menu.identifier];
  }
  for (MVScopeChip *chip in _away) {
    NSMenuItem *item = [menu addItemWithTitle:[@[chip.title, chip.count ?: @"·", chip.does ?: @""] componentsJoinedByString:@" "] action:chip.action keyEquivalent:@""];
    item.target = chip.target;
    item.identifier = chip.identifier;
    item.state = chip.state;
  }
  if (_away.count) [menu addItem:NSMenuItem.separatorItem];
  for (MVScopeMenu *each in _menus) {
    NSMenuItem *item = [menu addItemWithTitle:each.title action:NULL keyEquivalent:@""];
    item.state = each.state;
    item.submenu = [[NSMenu alloc] initWithTitle:each.name];
    [self fill:item.submenu kind:each.list.identifier];
  }
  [_conditions joinMenu:menu field:nil];
}

- (void)chosen:(NSMenuItem *)item {
  [self take:item.representedObject of:item.identifier];
}

@end
