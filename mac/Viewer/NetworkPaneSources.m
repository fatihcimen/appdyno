// The Network pane's sidebar as the window has it: made with the pane, left of all else in it; told the hosts of the
// capture before the list is narrowed; and standing where there is a list, the window has the room for the list, a
// request's card and it, and a person did not put it away.
#import "Choices.h"
#import "Defaults.h"
#import "Network.h"
#import "NetworkColumns.h"
#import "NetworkSources.h"
#import "Place.h"
#import "Words.h"

/// The window's width from which it stands, and what more of it the text at twice its size asks for: it is known before
/// the list takes a size chosen, by which its own least is. And the sidebar's width at the standard text size, which
/// leaves the list all of its columns in a window as it opens.
static const double kStandsFrom = 1060, kStandsMore = 480, kWide = 200;
static NSString *const kAwayKept = @"networkSidebarHidden", *const kSwitch = @"networkSidebar";

/// Each host's requests and how many of them failed: the whole capture's as the parent counted them, with what is under
/// way here, which it does not count; and those listed of a host it counted none of.
static NSDictionary<NSString *, NSArray<NSNumber *> *> *hostsOf(NSArray<MVRow *> *rows, id _Nullable counted) {
  NSCountedSet<NSString *> *listed = [NSCountedSet set], *failed = [NSCountedSet set], *flying = [NSCountedSet set];
  for (MVRow *row in rows) {
    NSString *host = MVNetworkHostOf(row);
    if (!host.length) continue;
    [listed addObject:host];
    if (row.bad) [failed addObject:host];
    if ([row.entry[@"inFlight"] boolValue]) [flying addObject:host];
  }
  NSMutableDictionary<NSString *, NSArray<NSNumber *> *> *all = [NSMutableDictionary dictionary];
  for (NSString *host in listed) all[host] = @[@([listed countForObject:host]), @([failed countForObject:host])];
  NSDictionary<NSString *, NSArray<NSNumber *> *> *whole = [counted isKindOfClass:NSDictionary.class] ? counted : @{};
  for (NSString *host in whole)
    if ([whole[host] isKindOfClass:NSArray.class] && whole[host].count == 2) all[host] = @[@(whole[host][0].unsignedIntegerValue + [flying countForObject:host]), whole[host][1]];
  return all;
}

@implementation MVNetworkPane (Sources)

- (NSView *)makeSources {
  _sourcesAway = [MVDefaults() boolForKey:kAwayKept];
  _sources = [[MVNetworkSources alloc] initWithFilter:_filter scope:_scope];
  _sources.hidden = YES;
  __weak MVNetworkPane *weak = self;
  _sources.onSize = ^{
    [weak fitSources];
  };
  MVTakeTextSizes(self);
  _aside = [MVBarAct actNamed:kSwitch symbol:@"sidebar.leading" words:MVWord(@"Hide Sidebar") target:self action:@selector(toggleSidebar:)];
  _aside.brief = YES;
  NSView *room = [NSView new];
  for (NSView *part in @[_sources, room]) {
    part.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:part];
    [part.topAnchor constraintEqualToAnchor:self.topAnchor].active = YES;
    [part.bottomAnchor constraintEqualToAnchor:self.bottomAnchor].active = YES;
  }
  _sourcesWide = [_sources.widthAnchor constraintEqualToConstant:0];
  [NSLayoutConstraint activateConstraints:@[
    _sourcesWide,
    [_sources.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
    [room.leadingAnchor constraintEqualToAnchor:_sources.trailingAnchor],
    [room.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
  ]];
  return room;
}

- (CGFloat)asideWide {
  return round(kWide * MVPaneTextScale());
}

- (BOOL)roomForSources {
  // columns a person put into a narrow list ask for more than the rule has
  double from = kStandsFrom + kStandsMore * (MVPaneTextScale() - 1);
  return NSWidth(_root.frame) >= MAX(from, self.asideWide + self.besideLeast);
}

- (BOOL)sourcesStand {
  return !_sources.hidden;
}

- (CGFloat)listRoom {
  return NSWidth(_root.frame) - (self.sourcesStand ? _sourcesWide.constant : 0);
}

- (void)fitSources {
  BOOL room = self.roomForSources, any = !_scope.hidden, stands = room && any && !_sourcesAway;
  CGFloat wide = stands ? self.asideWide : 0;
  [self standSwitch:room];
  _aside.enabled = any;
  _aside.toolTip = _aside.accessibilityLabel = MVWord(!any ? @"The sidebar shows once a request is listed" : stands ? @"Hide Sidebar"
                                                                                                                    : @"Show Sidebar");
  if (stands == self.sourcesStand && wide == _sourcesWide.constant) return;
  // the keyboard is in the list, and not in what went
  NSView *keyed = (NSView *)_home.firstResponder;
  if (!stands && [keyed isKindOfClass:NSView.class] && [keyed isDescendantOf:_sources]) [_home makeFirstResponder:_list.tableView];
  _sources.turning = YES;
  _sources.hidden = !stands;
  _sourcesWide.constant = wide;
  _scope.light = stands;
  if (stands) {
    // a text size chosen while it was away
    MVTakeTextSizesNow(_sources);
    [self countHosts];
    // a long list's sidebar has its rows in the next pass
    if (!_rowsDue) [_sources tell];
  }
  // the list has more room now, or less
  [self keepRoom];
  _sources.turning = NO;
  [self fitBar];
}

/// The toolbar for a text size chosen, before the sidebar takes it: its button out of there and the sidebar out of the
/// window, all in one pass, held that one longer than the list's own did.
- (void)takeTextSize {
  [self standSwitch:self.roomForSources];
  [self fitBar];
}

/// The phone at the sidebar's foot, while it is connected or an agent has it so; a file's list is of no phone.
- (void)tellFoot {
  if (!_phone) return;
  if (_side.deviceName.length) _phone.deviceName = _side.deviceName;
  if (!_foot) {
    NSPredicate *ofPhone = [NSPredicate predicateWithFormat:@"identifier BEGINSWITH 'networkPhone'"];
    _foot = [[MVPhoneFoot alloc] initWithItems:[MVNetworkMoreItems(self) filteredArrayUsingPredicate:ofPhone]];
  }
  NSView *foot = !_har && [_foot tell:_phone capturing:_capturing != nil] ? _foot : nil;
  if (_sources.foot != foot) _sources.foot = foot;
}

/// Its button stands at the toolbar's start only where the window has the room for what it shows, as the hub's does: a
/// window at its least has none for one more, and there it would do nothing.
- (void)standSwitch:(BOOL)stands {
  NSToolbar *bar = _home.toolbar;
  if (!bar || bar.customizationPaletteIsRunning) return;
  NSUInteger at = [[bar.items valueForKey:@"itemIdentifier"] indexOfObject:kSwitch];
  if (at != NSNotFound && !stands) [bar removeItemAtIndex:(NSInteger)at];
  if (at == NSNotFound && stands) [bar insertItemWithItemIdentifier:kSwitch atIndex:0];
}

- (void)countHosts {
  // hidden all together, those that come are hidden wherever the sidebar is
  if (!self.sourcesStand && !_sources.hidesServices) return;
  id counted = _counts[@"hosts"];
  if (_sources.countedOf == _allRows && _sources.countedBy == counted) return;
  _sources.countedOf = _allRows;
  _sources.countedBy = counted;
  [_sources tellHosts:hostsOf(_allRows, counted) ofPhone:!_android && !_har];
}

- (void)toggleSidebar:(id)sender {
  if (!self.roomForSources || _scope.hidden) return;
  _sourcesAway = !_sourcesAway;
  // a window kept behind for a test keeps nothing of a person's
  if (!MVPlaceIsBehind() || MVDefaultsAreATest()) [MVDefaults() setBool:_sourcesAway forKey:kAwayKept];
  [self fitSources];
}

- (BOOL)validateSidebar:(NSMenuItem *)item {
  BOOL room = self.roomForSources, any = !_scope.hidden;
  item.title = MVWord(self.sourcesStand ? @"Hide Sidebar" : @"Show Sidebar");
  item.toolTip = !room ? MVWord(@"The window is too narrow for the sidebar") : any ? nil
                                                                                   : MVWord(@"The sidebar shows once a request is listed");
  return room && any;
}

@end
