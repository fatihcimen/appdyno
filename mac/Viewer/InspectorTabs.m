// The Inspector's seven tabs, and the segments of a tab that holds more than one pane: what each is called, in the order
// they stand, which pane each shows, and how a person reaches each by its name in View › Inspector, or a tab by ⌥⌘ and its
// number.
#import "InspectorParts.h"
#import "PaneFrame.h"
#import "Words.h"

static const double kSegmentsInset = 16, kDim = 0.45;

/// Where a state's title stands, of the column's height; and the least it stands under the tabs: past the segments, the line
/// of state, what narrows and its own mark.
static const double kStateAt = 0.4, kUnderTabs = 180;

/// Each tab: the name a click finds it by, its name and symbol, and the panes it holds, the first shown first; a tab of
/// one pane has no segments. Room is left for a third segment.
static const struct {
  const char *identifier, *title, *symbol;
  NSInteger panes[3];
  const char *segments[3];
} kTabs[MVTabs] = {
    {"tabEvents", "Events", "list.bullet.below.rectangle", {MVPaneActivity, MVPaneFlow, -1}, {"eventsList", "eventsRecording"}},
    {"tabNetwork", "Network", "network", {MVPaneNetwork, -1, -1}, {NULL}},
    {"tabLogs", "Logs", "text.alignleft", {MVPaneLogs, -1, -1}, {NULL}},
    {"tabData", "Data", "cylinder.split.1x2", {MVPaneData, -1, -1}, {NULL}},
    {"tabScreen", "Screen", "square.3.layers.3d", {MVPaneAccessibility, MVPaneViews, MVPaneDesign}, {"screenAccessibility", "screenViews", "screenDesign"}},
    {"tabDevice", "Device", "slider.horizontal.3", {MVPaneDevice, MVPaneApps, -1}, {"deviceSettings", "deviceApps"}},
    {"tabPerformance", "Performance", "gauge.with.dots.needle.67percent", {MVPanePerf, -1, -1}, {NULL}},
};

/// A pane's name as its segment says it, and as View › Inspector does; one alone under its tab is the tab's name.
static NSString *const kPaneTitles[MVPanes] = {@"Performance", @"Flow Recording", @"Apps", @"Events", @"Logs", @"Network", @"Accessibility", @"Settings", @"Link", @"Push", @"Views", @"Data", @"Design"};

static NSInteger panesIn(NSInteger tab) {
  NSInteger count = 0;
  while (count < 3 && kTabs[tab].panes[count] >= 0) count++;
  return count;
}

NSInteger MVTabOf(NSInteger pane) {
  for (NSInteger tab = 0; tab < MVTabs; tab++)
    for (NSInteger at = 0; at < panesIn(tab); at++)
      if (kTabs[tab].panes[at] == pane) return tab;
  return -1;
}

NSString *MVTabTitle(NSInteger tab) {
  return @(kTabs[tab].title);
}

NSString *MVPaneTitle(NSInteger pane) {
  return kPaneTitles[pane];
}

MVPaneTabs *MVMadeTabs(void) {
  NSMutableArray<NSString *> *names = [NSMutableArray array], *titles = [NSMutableArray array], *symbols = [NSMutableArray array];
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    [names addObject:@(kTabs[tab].identifier)];
    [titles addObject:MVTabTitle(tab)];
    [symbols addObject:@(kTabs[tab].symbol)];
  }
  return [[MVPaneTabs alloc] initWithNames:names titles:titles symbols:symbols];
}

MVPaneTabs *MVDimTabs(void) {
  MVPaneTabs *row = MVMadeTabs();
  row.identifier = @"inspectorDim";
  row.alphaValue = kDim;
  row.accessibilityEnabled = NO;
  for (NSButton *tab in row.tabs) {
    tab.enabled = NO;
    // found by its name, a tab is the one that can be pressed
    tab.identifier = nil;
  }
  return row;
}

NSArray<NSNumber *> *MVTabPanes(NSInteger tab) {
  NSMutableArray *panes = [NSMutableArray array];
  for (NSInteger at = 0; at < panesIn(tab); at++) [panes addObject:@(kTabs[tab].panes[at])];
  return panes;
}

NSArray<NSString *> *MVInspectorNames(void) {
  NSMutableArray *names = [NSMutableArray array];
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    [names addObject:MVTabTitle(tab)];
    if (panesIn(tab) > 1)
      for (NSNumber *pane in MVTabPanes(tab)) {
        NSString *title = MVPaneTitle(pane.integerValue);
        if (![names containsObject:title]) [names addObject:title];
      }
  }
  return names;
}

/// The pane a name in View › Inspector shows: a segment's own, or what its tab showed last; -1 for none. A tab called as
/// one of its segments is that segment. A window kept the names of 1.7 for its device: each still shows what it did.
static NSInteger paneNamed(MVInspector *inspector, NSString *name) {
  name = @{@"Steps": @"Flow Recording", @"Flow": @"Flow Recording", @"AI Client": @"Events"}[name] ?: name;
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    for (NSNumber *pane in MVTabPanes(tab))
      if (panesIn(tab) > 1 && [name isEqual:MVPaneTitle(pane.integerValue)]) return pane.integerValue;
    if ([name isEqual:MVTabTitle(tab)]) return inspector->_kept[tab];
  }
  return -1;
}

NSMenu *MVInspectorMenu(SEL action) {
  NSMenu *menu = [[NSMenu alloc] initWithTitle:MVWord(@"Inspector")];
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    NSMenuItem *item = [menu addItemWithTitle:MVWord(MVTabTitle(tab)) action:action keyEquivalent:@(tab + 1).stringValue];
    item.keyEquivalentModifierMask = NSEventModifierFlagCommand | NSEventModifierFlagOption;
    item.representedObject = [@"pane:" stringByAppendingString:MVTabTitle(tab)];
    if (panesIn(tab) < 2) continue;
    for (NSNumber *pane in MVTabPanes(tab)) {
      // the tab's own item is the segment called as it is
      if ([MVPaneTitle(pane.integerValue) isEqual:MVTabTitle(tab)]) continue;
      NSMenuItem *segment = [menu addItemWithTitle:MVWord(MVPaneTitle(pane.integerValue)) action:action keyEquivalent:@""];
      segment.indentationLevel = 1;
      segment.representedObject = [@"pane:" stringByAppendingString:MVPaneTitle(pane.integerValue)];
    }
  }
  return menu;
}

@implementation MVInspector (Views)

- (NSInteger)paneNamed:(NSString *)name {
  return paneNamed(self, name);
}

- (BOOL)shows:(NSString *)name {
  NSInteger tab = MVTabOf(self.chosen);
  return tab >= 0 && ([name isEqual:MVTabTitle(tab)] || (panesIn(tab) > 1 && [name isEqual:MVPaneTitle(self.chosen)]));
}

@end

@implementation MVInspector (Column)

/// Of the slot's whole height, the window's bar over the Inspector with it: that is the column a person sees. In a short
/// window it is what stands clear under the most a pane has over what it shows, so that it is one height there too.
- (double)stateLine {
  NSView *slot = self.superview ?: self;
  double over = NSHeight(slot.bounds) - NSHeight(self.frame), under = _ruleTop.constant + kUnderTabs;
  return MAX(kStateAt * NSHeight(slot.bounds) - over, under);
}

@end

@implementation MVInspector (Tabs)

- (MVPaneTabs *)makeTabs {
  for (NSInteger i = 0; i < MVTabs; i++) _kept[i] = kTabs[i].panes[0];
  MVPaneTabs *row = MVMadeTabs();
  __weak MVInspector *weak = self;
  row.onChoose = ^(NSInteger at) {
    MVInspector *me = weak;
    if (me) [me showPane:me->_kept[at]];
  };
  return row;
}

/// A tab's segments, made as it is first shown, or a pane of it placed, under the tabs: a choice then only hides and shows
/// them.
- (nullable MVSegments *)segmentsOf:(NSInteger)tab {
  if (tab < 0 || panesIn(tab) < 2 || _segments[tab]) return tab < 0 ? nil : _segments[tab];
  NSMutableArray *names = [NSMutableArray array], *titles = [NSMutableArray array];
  for (NSInteger at = 0; at < panesIn(tab); at++) {
    [names addObject:@(kTabs[tab].segments[at])];
    [titles addObject:MVPaneTitle(kTabs[tab].panes[at])];
  }
  MVSegments *segments = [[MVSegments alloc] initWithNames:names titles:titles];
  segments.accessibilityLabel = MVWord(MVTabTitle(tab));
  // the tab over it has the same words
  NSUInteger same = [titles indexOfObject:MVTabTitle(tab)];
  if (same != NSNotFound) [segments setHeard:MVWord(@"Events List") at:(NSInteger)same];
  segments.hidden = YES;
  __weak MVInspector *weak = self;
  segments.onChoose = ^(NSInteger at) {
    [weak showPane:kTabs[tab].panes[at]];
  };
  segments.translatesAutoresizingMaskIntoConstraints = NO;
  [self addSubview:segments];
  [NSLayoutConstraint activateConstraints:@[
    [segments.topAnchor constraintEqualToAnchor:_rule.bottomAnchor
                                       constant:11],
    [segments.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                           constant:kSegmentsInset],
    [segments.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                            constant:-kSegmentsInset],
  ]];
  _segments[tab] = segments;
  return segments;
}

- (NSView *)headOver:(NSInteger)pane {
  return [self segmentsOf:MVTabOf(pane)] ?: _rule;
}

- (void)roomForTabs:(double)room {
  if (_ruleTop.constant != room) _ruleTop.constant = room;
}

/// Its tab and its segment say which pane is chosen, and the tab shows it again as it comes back.
- (void)mark:(NSInteger)pane {
  NSInteger chosen = MVTabOf(pane);
  _kept[chosen] = pane;
  self.chosen = pane;
  self.tabs.chosen = chosen;
  [self segmentsOf:chosen];
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    _segments[tab].hidden = tab != chosen;
    for (NSInteger at = 0; tab == chosen && at < panesIn(tab); at++)
      if (kTabs[tab].panes[at] == pane) _segments[tab].chosen = at;
  }
}

@end
