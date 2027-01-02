// The scope bar over the Network window's list, one row high: how a request went, by a chip each; and at its end how many
// stand in the list and how they stand. Its parts are measured and placed here, each as wide as its words in the
// window's language.
#import "NetworkScope.h"
#import "Choices.h"
#import "List.h"
#import "Place.h"
#import "Words.h"

/// The bar at the pane's own text size, what it has at its sides, and what stands between two of its parts.
static const double kHigh = 32, kSide = 14, kApart = 8;
/// The least width in which each of the four menus stands by itself.
static const double kFourWide = 840;

@interface MVNetworkScope () <MVTakesTextSize>
@end

@implementation MVNetworkScope {
  __weak MVFilterField *_filter;
  __weak MVNetworkTable *_list;
  MVScopeChip *_all, *_failed, *_mocked, *_paused, *_kept, *_compare, *_hidden;
  MVScopeMenu *_group;
  MVScopeKinds *_kinds;
  NSTextField *_few;
  NSLayoutConstraint *_high;
  BOOL _compares;
  /// The text size it stands at, and how it stands from its turn at one just chosen on.
  CGFloat _scale;
  BOOL _lit;
  /// What stands in it, in it only once it first shows.
  NSMutableArray<NSView *> *_parts;
}

- (instancetype)initWithFilter:(MVFilterField *)filter list:(MVNetworkTable *)list {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _filter = filter;
    _list = list;
    _parts = [NSMutableArray array];
    _counts = @{};
    _all = [self chip:@"networkAll" words:@"All" tip:@"Shows every request" symbol:nil hue:nil];
    _failed = [self chip:@"networkFailed" words:@"Problems" tip:@"Shows only what went wrong: HTTP, connection and GraphQL errors" symbol:@"exclamationmark.triangle.fill" hue:MVRed()];
    _mocked = [self chip:@"networkMocked" words:@"Answered by a Rule" tip:@"Shows only the listed requests a rule answered or changed" symbol:@"arrow.triangle.turn.up.right.diamond.fill" hue:MVAgent()];
    _paused = [self chip:@"networkPaused" words:@"Paused" tip:@"Shows only the requests a rule has paused" symbol:@"pause.circle.fill" hue:MVOrange()];
    _kept = [self chip:@"networkKept" words:@"Pinned" tip:@"Shows only the requests you pinned" symbol:@"pin.fill" hue:nil];
    _kinds = [[MVScopeKinds alloc] initWithFilter:filter list:list];
    __weak MVNetworkScope *weak = self;
    _kinds.onChange = ^{
      [weak changed];
    };
    [_parts addObjectsFromArray:_kinds.menus];
    [_parts addObject:_kinds.one];
    _hidden = [MVScopeChip chipNamed:@"networkShowHidden" words:@" " tip:MVWord(@"Shows the requests to the hosts you hid") target:self action:@selector(showHidden:)];
    _hidden.does = MVWord(@"Show");
    _hidden.hidden = YES;
    _compare = [MVScopeChip chipNamed:@"networkCompareChosen" words:MVWord(@"Compare") tip:MVWord(@"Shows what differs between the two chosen requests") target:self action:@selector(act:)];
    _compare.symbol = @"arrow.left.arrow.right";
    _compare.hidden = YES;
    _few = MVText(@"", MVStyleCallout);
    _few.textColor = MVQuietColor();
    _group = [MVScopeMenu menuNamed:@"networkGroupOf" words:MVWord(@"Group") tip:MVWord(@"Groups the list by host, endpoint or action, and sorts it")];
    _group.symbol = @"list.bullet.indent";
    _group.onClear = ^{
      if (weak.onAct) weak.onAct(@"networkByNone");
    };
    [_parts addObjectsFromArray:@[_hidden, _compare, _few, _group]];
    self.hidden = YES;
    self.accessibilityRole = NSAccessibilityGroupRole;
    self.accessibilityLabel = MVWord(@"Filter");
    self.translatesAutoresizingMaskIntoConstraints = NO;
    _high = [self.heightAnchor constraintEqualToConstant:kHigh];
    _high.active = YES;
    [self takeTextSize];
    MVTakeTextSizes(self);
  }
  return self;
}

- (MVScopeChip *)chip:(NSString *)name words:(NSString *)words tip:(NSString *)tip symbol:(nullable NSString *)symbol hue:(nullable NSColor *)hue {
  MVScopeChip *chip = [MVScopeChip chipNamed:name words:MVWord(words) tip:MVWord(tip) target:self action:@selector(scoped:)];
  chip.symbol = symbol;
  chip.hue = hue;
  [_parts addObject:chip];
  return chip;
}

/// Its parts stand in it from when it first shows: AppKit measures what is hidden too, and the Network window opened with
/// no request yet drew each part's mark to know its width, a tenth of that pass.
- (void)setHidden:(BOOL)hidden {
  if (!hidden && !self.subviews.count) self.subviews = _parts;
  [super setHidden:hidden];
}

/// The text size chosen again: the bar as high as its chips, and each as wide as its words are now.
- (void)takeTextSize {
  _scale = MVPaneTextScale();
  if (_lit != _light) self.light = _lit;
  _high.constant = round(kHigh * MVPaneTextScale());
  _few.font = MVPaneDigits(12, NSFontWeightRegular);
  for (NSView *part in _parts) {
    [part invalidateIntrinsicContentSize];
    part.needsDisplay = YES;
  }
  self.needsLayout = YES;
}

- (void)compares:(BOOL)two whyOff:(NSString *)why {
  _compares = two;
  _compare.enabled = !why;
  _compare.toolTip = MVWord(why ?: @"Shows what differs between the two chosen requests");
  self.needsLayout = YES;
}

- (void)setConditions:(MVNetworkWhereBar *)conditions {
  _conditions = _kinds.conditions = conditions;
}

- (NSView *)asking {
  return _kinds.one.hidden ? _kinds.menus.firstObject : _kinds.one;
}

- (NSMenu *)arranging {
  return _group.list;
}

/// Grouped, the menu says by what, with the mark that lists the requests with no groups again.
- (void)setGrouping:(MVNetworkGrouping)grouping {
  _grouping = grouping;
  [self nameGroup:NO];
  _group.choice = grouping == MVNetworkGroupingNone ? nil : MVWord(@[@"None", @"Host", @"Endpoint", @"Action"][(NSUInteger)grouping]);
}

/// Its words, or where the bar has no room for them its mark alone; to a screen reader the same.
- (void)nameGroup:(BOOL)brief {
  _group.name = MVWord(_grouping == MVNetworkGroupingNone ? @"Group" : @"Group:");
  NSString *all = _group.choice ? [NSString stringWithFormat:@"%@ %@", _group.name, _group.choice] : _group.name;
  _group.title = brief ? @"" : all;
  _group.accessibilityLabel = all;
}

/// A kind of problem by its row's name in the sidebar.
static NSString *faultNamed(MVNetworkFault fault) {
  return @[@"networkFailed", @"networkCarried", @"networkInside"][(NSUInteger)fault];
}

- (NSUInteger)countOf:(MVNetworkFault)fault {
  return _counts[faultNamed(fault)].unsignedIntegerValue;
}

- (void)count:(NSArray<MVRow *> *)rows total:(NSUInteger)total failed:(NSUInteger)failed inside:(NSUInteger)inside latest:(NSUInteger)latest {
  NSUInteger mocked = 0, paused = 0, kept = 0;
  for (MVRow *row in rows) {
    mocked += MVNetworkByRule(row.entry);
    paused += MVNetworkPaused(row.entry);
    kept += row.kept;
  }
  _counts = @{_all.identifier: @(total), _failed.identifier: @(failed), faultNamed(MVNetworkFaultCarried): @(failed - MIN(inside, failed)), faultNamed(MVNetworkFaultInside): @(inside), _mocked.identifier: @(mocked), _paused.identifier: @(paused), _kept.identifier: @(kept)};
  _all.count = MVCount(total);
  _mocked.count = MVCount(mocked);
  _paused.count = MVCount(paused);
  _kept.count = MVCount(kept);
  // nothing failed: no mark says something did
  _failed.hue = failed ? MVRed() : nil;
  _failed.symbol = failed ? @"exclamationmark.triangle.fill" : nil;
  _kinds.rows = rows;
  _kinds.latest = latest;
  [self showOn];
}

/// Each chip as the filter has it: All while no other is on.
- (void)showOn {
  MVNetworkNarrow *narrow = _filter.narrow;
  NSControlStateValue (^state)(BOOL) = ^(BOOL on) {
    return on ? NSControlStateValueOn : NSControlStateValueOff;
  };
  _failed.state = state(narrow.failed);
  _mocked.state = state(narrow.mocked);
  _paused.state = state(narrow.paused);
  _kept.state = state(narrow.kept);
  // of one kind of them, which the sidebar alone offers, it says which where it stands without it
  _failed.title = MVWord(@[@"Problems", @"HTTP, network", @"GraphQL"][(NSUInteger)narrow.fault]);
  _failed.count = MVCount([self countOf:narrow.fault]);
  _all.state = state(!narrow.failed && !narrow.mocked && !narrow.paused && !narrow.kept);
  NSUInteger hidden = narrow.hidden.count;
  if (hidden) _hidden.title = hidden == 1 ? MVWord(@"1 host hidden") : MVFormat(@"%@ hosts hidden", @[MVCount(hidden)]);
  _hidden.toolTip = hidden ? [narrow.hidden.array componentsJoinedByString:@"\n"] : nil;
  [_kinds showChosen];
  self.needsLayout = YES;
}

- (void)say:(NSString *)few whole:(NSString *)whole {
  _few.stringValue = few ?: @"";
  _few.toolTip = _few.accessibilityLabel = whole;
  self.needsLayout = YES;
}

/// One at a time: pressed, it is on alone, and pressed again off; with ⌘ it is added to those on, or taken from them.
- (void)scoped:(id)sender {
  // a chip the bar had no room for is pressed by its name in the Filter menu
  NSString *name = [sender identifier];
  MVNetworkNarrow *narrow = _filter.narrow;
  BOOL adds = (NSApp.currentEvent.modifierFlags & NSEventModifierFlagCommand) != 0 && ![name isEqual:_all.identifier];
  BOOL (^next)(MVScopeChip *, BOOL) = ^BOOL(MVScopeChip *chip, BOOL was) {
    return [name isEqual:chip.identifier] ? !was : adds && was;
  };
  narrow.failed = next(_failed, narrow.failed);
  narrow.mocked = next(_mocked, narrow.mocked);
  narrow.paused = next(_paused, narrow.paused);
  narrow.kept = next(_kept, narrow.kept);
  [self changed];
}

- (void)changed {
  [self showOn];
  [_filter changed:nil];
}

- (void)showOnly:(NSString *)chip host:(NSString *)host {
  MVNetworkNarrow *narrow = _filter.narrow;
  narrow.failed = [chip isEqual:_failed.identifier];
  for (NSNumber *fault in @[@(MVNetworkFaultCarried), @(MVNetworkFaultInside)])
    if ([chip isEqual:faultNamed(fault.integerValue)]) narrow.fault = fault.integerValue;
  narrow.mocked = [chip isEqual:_mocked.identifier];
  narrow.paused = [chip isEqual:_paused.identifier];
  narrow.kept = [chip isEqual:_kept.identifier];
  narrow.chosen[@"host"] = host;
  // one hidden, asked for by its name, is shown again: chosen and hidden it would leave a list of none
  if (host) [narrow.hidden removeObject:host];
  [self changed];
}

- (void)hide:(BOOL)hides hosts:(NSArray<NSString *> *)hosts {
  MVNetworkNarrow *narrow = _filter.narrow;
  if (hides) [narrow.hidden addObjectsFromArray:hosts];
  else [narrow.hidden removeObjectsInArray:hosts];
  if (hides && [hosts containsObject:narrow.chosen[@"host"] ?: @""]) narrow.chosen[@"host"] = nil;
  [self changed];
}

- (void)showHidden:(MVScopeChip *)chip {
  chip.state = NSControlStateValueOff;
  [_filter.narrow.hidden removeAllObjects];
  [self changed];
}

- (void)act:(MVScopeChip *)chip {
  if (self.onAct) self.onAct(@"networkCompare");
}

/// What a part takes of the bar. A label's cell takes a little more than its words, which its own measure leaves out.
- (NSSize)sizeOf:(NSView *)part {
  NSSize size = part == _few ? [_few.cell cellSizeForBounds:NSMakeRect(0, 0, 10000, 100)] : part.intrinsicContentSize;
  return NSMakeSize(ceil(size.width), ceil(size.height));
}

/// How wide those of some parts are that show, with what stands between them.
- (CGFloat)wideOf:(NSArray<NSView *> *)parts {
  CGFloat wide = 0;
  for (NSView *part in parts)
    if (!part.hidden) wide += [self sizeOf:part].width + kApart;
  return wide;
}

/// Its parts from its start and from its end, each as wide as it asks, in the middle of the bar. Where they do not all
/// fit, Group is its mark alone; then the four menus stand in one, and Paused, Answered by a Rule, Pinned and the hosts
/// hidden go into it, then Compare, which a row's menu has too, and the count is the last to go.
- (void)layout {
  [super layout];
  CGFloat room = NSWidth(self.bounds) - 2 * kSide + kApart;
  NSArray<NSView *> *last = @[_group, _few, _compare, _hidden];
  NSArray<MVScopeChip *> *spare = @[_paused, _mocked, _kept, _hidden];
  MVNetworkNarrow *narrow = _filter.narrow;
  // one that holds nothing goes, unless it is what narrows the list
  _mocked.hidden = !_mocked.count.integerValue && !narrow.mocked;
  _paused.hidden = !_paused.count.integerValue && !narrow.paused;
  _kept.hidden = !_kept.count.integerValue && !narrow.kept;
  _few.hidden = !_few.stringValue.length;
  _hidden.hidden = !narrow.hidden.count;
  _compare.hidden = !_compares;
  if (_light) return [self layoutLight:room];
  _all.hidden = _failed.hidden = NO;
  NSArray<NSView *> *firsts = [@[_all, _failed, _mocked, _paused, _kept] arrayByAddingObjectsFromArray:_kinds.menus];
  _kinds.one.hidden = YES;
  [self nameGroup:NO];
  for (NSView *menu in _kinds.menus) menu.hidden = NO;
  NSMutableArray<MVScopeChip *> *away = [NSMutableArray array];
  BOOL four = NSWidth(self.bounds) >= kFourWide;
  if (four && [self wideOf:firsts] + [self wideOf:last] > room) [self nameGroup:YES];
  if (!four || [self wideOf:firsts] + [self wideOf:last] > room) {
    [self nameGroup:NO];
    for (NSView *menu in _kinds.menus) menu.hidden = YES;
    _kinds.one.hidden = NO;
    firsts = @[_all, _failed, _mocked, _paused, _kept, _kinds.one];
    if ([self wideOf:firsts] + [self wideOf:last] > room) [self nameGroup:YES];
    for (MVScopeChip *chip in spare) {
      if (chip.hidden || [self wideOf:firsts] + [self wideOf:last] <= room) continue;
      chip.hidden = YES;
      [away insertObject:chip atIndex:0];
    }
    for (NSView *part in @[_compare, _few])
      if ([self wideOf:firsts] + [self wideOf:last] > room) part.hidden = YES;
  }
  _kinds.away = away;
  [self place:firsts last:last];
}

- (void)setLight:(BOOL)light {
  _lit = light;
  // the sidebar that went at a text size just chosen is a pass before its own turn: every chip was laid out and drawn in
  // both
  if (_scale != MVPaneTextScale()) return;
  _light = _kinds.hostSaid = light;
  [_kinds showChosen];
  self.needsLayout = YES;
}

/// Beside the sidebar, which has a row for each chip and each host: Filter, Group, and a chip only while no one row there
/// says what is on, two of them at once or one beside a host. What has no room goes as in the whole bar.
- (void)layoutLight:(CGFloat)room {
  MVNetworkNarrow *narrow = _filter.narrow;
  NSArray<MVScopeChip *> *chips = @[_failed, _mocked, _paused, _kept];
  NSUInteger on = 0;
  for (MVScopeChip *chip in chips) on += chip.state == NSControlStateValueOn;
  BOOL mixed = on + (narrow.chosen[@"host"] != nil) > 1;
  for (MVScopeChip *chip in chips) chip.hidden = !mixed || chip.state != NSControlStateValueOn;
  for (NSView *menu in _kinds.menus) menu.hidden = YES;
  _all.hidden = YES;
  _kinds.one.hidden = NO;
  NSArray<NSView *> *firsts = [@[_kinds.one, _group] arrayByAddingObjectsFromArray:chips], *last = @[_few, _compare, _hidden];
  [self nameGroup:NO];
  BOOL (^over)(void) = ^BOOL {
    return [self wideOf:firsts] + [self wideOf:last] > room;
  };
  if (over()) [self nameGroup:YES];
  NSMutableArray<MVScopeChip *> *away = [NSMutableArray array];
  for (MVScopeChip *chip in @[_hidden, _kept, _mocked, _paused, _failed]) {
    if (chip.hidden || !over()) continue;
    chip.hidden = YES;
    [away insertObject:chip atIndex:0];
  }
  for (NSView *part in @[_compare, _few])
    if (over()) part.hidden = YES;
  _kinds.away = away;
  [self place:firsts last:last];
}

/// Some from the bar's start and some from its end, the last of them first.
- (void)place:(NSArray<NSView *> *)firsts last:(NSArray<NSView *> *)last {
  CGFloat left = kSide, right = NSWidth(self.bounds) - kSide, middle = NSHeight(self.bounds) / 2;
  for (NSView *part in firsts) {
    if (part.hidden) continue;
    NSSize size = [self sizeOf:part];
    part.frame = NSMakeRect(left, round(middle - size.height / 2), size.width, size.height);
    left += size.width + kApart;
  }
  for (NSView *part in last) {
    if (part.hidden) continue;
    NSSize size = [self sizeOf:part];
    right -= size.width;
    // a label's words stand a point over the middle of its cell, and those of a chip in it
    part.frame = NSMakeRect(right, round(middle - size.height / 2) - (part == _few ? 1 : 0), size.width, size.height);
    right -= kApart;
  }
}

@end
