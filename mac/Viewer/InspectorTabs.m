// The Inspector's seven tabs, a symbol each, and the segments of a tab that holds more than one pane: what each is
// called, in the order they stand, and which pane each shows.
#import "InspectorParts.h"
#import "Words.h"

static const double kTabHigh = 26, kTabRound = 6, kSegmentsInset = 16, kToolRoom = 36;

/// Each tab: the name a click finds it by, its name and symbol, and the panes it holds, the first shown first; a tab of
/// one pane has no segments. Room is left for a third segment. `tool`: a pane of it has a Refresh at the end of the line
/// its segments stand in.
static const struct {
  const char *identifier, *title, *symbol;
  NSInteger panes[3];
  const char *segments[3];
  BOOL tool;
} kTabs[MVTabs] = {
    {"tabPerformance", "Performance", "gauge.with.dots.needle.67percent", {MVPanePerf, -1, -1}, {NULL}, NO},
    {"tabNetwork", "Network", "network", {MVPaneNetwork, -1, -1}, {NULL}, NO},
    {"tabLogs", "Logs", "text.alignleft", {MVPaneLogs, -1, -1}, {NULL}, NO},
    {"tabData", "Data", "cylinder.split.1x2", {MVPaneData, -1, -1}, {NULL}, NO},
    {"tabScreen", "Screen", "square.3.layers.3d", {MVPaneAccessibility, MVPaneViews, -1}, {"screenAccessibility", "screenViews"}, YES},
    {"tabDevice", "Device", "slider.horizontal.3", {MVPaneDevice, MVPaneApps, -1}, {"deviceSettings", "deviceApps"}, NO},
    {"tabSteps", "Steps", "point.topleft.down.to.point.bottomright.curvepath", {MVPaneFlow, MVPaneActivity, -1}, {"stepsRecording", "stepsAIClient"}, NO},
};

/// A pane's name as its segment says it, and as View › Inspector does; one alone under its tab is the tab's name.
static NSString *const kPaneTitles[MVPanes] = {@"Performance", @"Recording", @"Apps", @"AI Client", @"Logs", @"Network", @"Accessibility", @"Settings", @"Link", @"Push", @"Views", @"Data"};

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

NSArray<NSNumber *> *MVTabPanes(NSInteger tab) {
  NSMutableArray *panes = [NSMutableArray array];
  for (NSInteger at = 0; at < panesIn(tab); at++) [panes addObject:@(kTabs[tab].panes[at])];
  return panes;
}

@implementation MVInspector (Tabs)

- (NSStackView *)makeTabs {
  NSMutableArray *tabs = [NSMutableArray array];
  for (NSInteger i = 0; i < MVTabs; i++) {
    _kept[i] = kTabs[i].panes[0];
    // not by `buttonWithImage:`, which sizes each by the system's cell, seven times over as a room opens: a tab's size is
    // the row's share
    NSButton *tab = [[MVBarButton alloc] initWithFrame:NSZeroRect];
    tab.imagePosition = NSImageOnly;
    tab.target = self;
    tab.action = @selector(tabChosen:);
    tab.bordered = NO;
    tab.wantsLayer = YES;
    tab.layer.cornerRadius = kTabRound;
    tab.layer.cornerCurve = kCACornerCurveContinuous;
    tab.tag = i;
    tab.identifier = @(kTabs[i].identifier);
    tab.toolTip = MVWord(MVTabTitle(i));
    tab.accessibilityLabel = tab.toolTip;
    [tab.heightAnchor constraintEqualToConstant:kTabHigh].active = YES;
    [tabs addObject:tab];
  }
  _tabs = tabs;
  NSStackView *row = [NSStackView stackViewWithViews:tabs];
  row.distribution = NSStackViewDistributionFillEqually;
  row.spacing = 1;
  return row;
}

/// A tab's segments, made as it is first shown, or a pane of it placed, in the line of its name, which they stand in place
/// of, with room left at their end for a pane's Refresh: a choice then only hides and shows them.
- (nullable MVSegments *)segmentsOf:(NSInteger)tab {
  if (tab < 0 || panesIn(tab) < 2 || _segments[tab]) return tab < 0 ? nil : _segments[tab];
  NSMutableArray *names = [NSMutableArray array], *titles = [NSMutableArray array];
  for (NSInteger at = 0; at < panesIn(tab); at++) {
    [names addObject:@(kTabs[tab].segments[at])];
    [titles addObject:MVPaneTitle(kTabs[tab].panes[at])];
  }
  MVSegments *segments = [[MVSegments alloc] initWithNames:names titles:titles small:YES];
  segments.hidden = YES;
  __weak MVInspector *weak = self;
  segments.onChoose = ^(NSInteger at) {
    [weak showPane:kTabs[tab].panes[at]];
  };
  segments.translatesAutoresizingMaskIntoConstraints = NO;
  [self addSubview:segments];
  [NSLayoutConstraint activateConstraints:@[
    [segments.centerYAnchor constraintEqualToAnchor:_paneName.centerYAnchor],
    [segments.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                           constant:kSegmentsInset],
    [segments.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                            constant:-kSegmentsInset - (kTabs[tab].tool ? kToolRoom : 0)],
  ]];
  _segments[tab] = segments;
  return segments;
}

- (void)tabChosen:(NSButton *)sender {
  [self showPane:_kept[sender.tag]];
}

/// What a pane stands under: its tab's segments, or the line of its name.
- (NSView *)headOver:(NSInteger)pane {
  return [self segmentsOf:MVTabOf(pane)] ?: _paneName;
}

/// Its tab, its segment and its name say which pane is chosen, and the tab shows it again as it comes back.
- (void)mark:(NSInteger)pane {
  NSInteger chosen = MVTabOf(pane);
  for (NSButton *tab in _tabs) {
    BOOL on = tab.tag == chosen;
    tab.layer.backgroundColor = on ? [MVAccent() colorWithAlphaComponent:0.22].CGColor : NSColor.clearColor.CGColor;
    tab.image = MVSymbol(@(kTabs[tab.tag].symbol), on ? MVAccent() : MVQuietColor(), 13, on ? NSFontWeightSemibold : NSFontWeightRegular);
    tab.accessibilityValue = on ? MVWord(@"selected") : nil;
  }
  [self segmentsOf:chosen];
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    _segments[tab].hidden = tab != chosen;
    for (NSInteger at = 0; tab == chosen && at < panesIn(tab); at++)
      if (kTabs[tab].panes[at] == pane) _segments[tab].chosen = at;
  }
  _paneName.stringValue = MVWord(MVTabTitle(chosen));
  _paneName.hidden = panesIn(chosen) > 1;
  _kept[chosen] = pane;
  self.chosen = pane;
}

@end
