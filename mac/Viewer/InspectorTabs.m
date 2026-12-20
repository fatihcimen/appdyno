// The Inspector's seven tabs, a symbol each, and the segments of a tab that holds more than one pane: what each is
// called, in the order they stand, which pane each shows, and how a person reaches each by its name in View › Inspector,
// or a tab by ⌥⌘ and its number.
#import "InspectorParts.h"
#import "Words.h"
#import <Carbon/Carbon.h>

static const double kTabHigh = 26, kTabRound = 6, kSegmentsInset = 16;

/// Each tab: the name a click finds it by, its name and symbol, and the panes it holds, the first shown first; a tab of
/// one pane has no segments. Room is left for a third segment.
static const struct {
  const char *identifier, *title, *symbol;
  NSInteger panes[3];
  const char *segments[3];
} kTabs[MVTabs] = {
    {"tabPerformance", "Performance", "gauge.with.dots.needle.67percent", {MVPanePerf, -1, -1}, {NULL}},
    {"tabNetwork", "Network", "network", {MVPaneNetwork, -1, -1}, {NULL}},
    {"tabLogs", "Logs", "text.alignleft", {MVPaneLogs, -1, -1}, {NULL}},
    {"tabData", "Data", "cylinder.split.1x2", {MVPaneData, -1, -1}, {NULL}},
    {"tabScreen", "Screen", "square.3.layers.3d", {MVPaneAccessibility, MVPaneViews, MVPaneDesign}, {"screenAccessibility", "screenViews", "screenDesign"}},
    {"tabDevice", "Device", "slider.horizontal.3", {MVPaneDevice, MVPaneApps, -1}, {"deviceSettings", "deviceApps"}},
    {"tabSteps", "Steps", "point.topleft.down.to.point.bottomright.curvepath", {MVPaneFlow, MVPaneActivity, -1}, {"stepsRecording", "stepsAIClient"}},
};

/// A pane's name as its segment says it, and as View › Inspector does; one alone under its tab is the tab's name.
static NSString *const kPaneTitles[MVPanes] = {@"Performance", @"Flow Recording", @"Apps", @"AI Client", @"Logs", @"Network", @"Accessibility", @"Settings", @"Link", @"Push", @"Views", @"Data", @"Design"};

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

NSArray<NSString *> *MVInspectorNames(void) {
  NSMutableArray *names = [NSMutableArray array];
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    [names addObject:MVTabTitle(tab)];
    if (panesIn(tab) > 1)
      for (NSNumber *pane in MVTabPanes(tab)) [names addObject:MVPaneTitle(pane.integerValue)];
  }
  return names;
}

/// The pane a name in View › Inspector shows: a segment's own, or what its tab showed last; -1 for none.
static NSInteger paneNamed(MVInspector *inspector, NSString *name) {
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    if ([name isEqual:MVTabTitle(tab)]) return inspector->_kept[tab];
    for (NSNumber *pane in MVTabPanes(tab))
      if (panesIn(tab) > 1 && [name isEqual:MVPaneTitle(pane.integerValue)]) return pane.integerValue;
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
    tab.accessibilityRole = NSAccessibilityRadioButtonRole;
    tab.accessibilitySubrole = NSAccessibilityTabButtonSubrole;
    [tab.heightAnchor constraintEqualToConstant:kTabHigh].active = YES;
    [tabs addObject:tab];
  }
  _tabs = tabs;
  NSStackView *row = [NSStackView stackViewWithViews:tabs];
  row.distribution = NSStackViewDistributionFillEqually;
  row.spacing = 1;
  // a tab group, as an NSTabView's is to VoiceOver: "Logs, tab, 3 of 7", and one stop of the keyboard's, ← and → within it
  row.accessibilityElement = YES;
  row.accessibilityRole = NSAccessibilityTabGroupRole;
  row.accessibilityLabel = MVWord(@"Inspector");
  row.accessibilityTabs = tabs;
  return row;
}

/// ← and → choose the tab beside the one with the keyboard, and give it the keyboard, as a tab group's arrows do.
- (void)keyDown:(NSEvent *)event {
  NSUInteger at = [_tabs indexOfObjectIdenticalTo:(id)self.window.firstResponder];
  BOOL arrow = event.keyCode == kVK_LeftArrow || event.keyCode == kVK_RightArrow;
  NSInteger to = (NSInteger)at + (event.keyCode == kVK_LeftArrow ? -1 : 1);
  if (at == NSNotFound || !arrow || to < 0 || to >= MVTabs) return [super keyDown:event];
  [self showPane:_kept[to]];
  [self.window makeFirstResponder:_tabs[(NSUInteger)to]];
}

/// A tab's segments, made as it is first shown, or a pane of it placed, under the lines of its name: a choice then only
/// hides and shows them.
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
    [segments.topAnchor constraintEqualToAnchor:_paneOf.bottomAnchor
                                       constant:6],
    [segments.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                           constant:kSegmentsInset],
    [segments.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                            constant:-kSegmentsInset],
  ]];
  _segments[tab] = segments;
  return segments;
}

- (void)tabChosen:(NSButton *)sender {
  [self showPane:_kept[sender.tag]];
}

- (NSView *)headOver:(NSInteger)pane {
  return [self segmentsOf:MVTabOf(pane)] ?: _paneOf;
}

- (NSTextField *)makeOf {
  NSTextField *line = MVContentText(@"", MVStyleSub);
  line.identifier = @"inspectorOf";
  line.textColor = MVQuietColor();
  // a long name gives way, and how the stream stands stays in sight
  line.lineBreakMode = NSLineBreakByTruncatingMiddle;
  [line setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  return line;
}

- (void)sayState:(NSString *)state {
  _state = [state copy];
  [self sayOf];
}

- (void)sayOf {
  NSMutableArray<NSString *> *says = [NSMutableArray array];
  if (self.deviceName.length) [says addObject:self.deviceName];
  if (_state.length) [says addObject:MVWord(_state)];
  _paneOf.stringValue = [says componentsJoinedByString:@" · "];
  _paneOf.toolTip = _paneOf.stringValue;
}

/// Its tab, its segment and its name say which pane is chosen, and the tab shows it again as it comes back.
- (void)mark:(NSInteger)pane {
  NSInteger chosen = MVTabOf(pane);
  for (NSButton *tab in _tabs) {
    BOOL on = tab.tag == chosen;
    tab.layer.backgroundColor = on ? MVColorIn(self, [MVAccent() colorWithAlphaComponent:0.22]).CGColor : NSColor.clearColor.CGColor;
    tab.image = MVSymbol(@(kTabs[tab.tag].symbol), on ? MVAccent() : MVQuietColor(), 13, on ? NSFontWeightSemibold : NSFontWeightRegular);
    tab.accessibilityValue = @(on);
    // the group is one stop of Tab's, at its tab chosen
    tab.refusesFirstResponder = !on;
  }
  [self segmentsOf:chosen];
  for (NSInteger tab = 0; tab < MVTabs; tab++) {
    _segments[tab].hidden = tab != chosen;
    for (NSInteger at = 0; tab == chosen && at < panesIn(tab); at++)
      if (kTabs[tab].panes[at] == pane) _segments[tab].chosen = at;
  }
  _paneName.stringValue = MVWord(MVTabTitle(chosen));
  _kept[chosen] = pane;
  self.chosen = pane;
}

@end
