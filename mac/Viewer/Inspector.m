// The pane beside the device: its readings, its requests, the app's log and data, what an audit finds and its views, the
// device's conditions and apps, a recording and an agent's calls, from the parent by messages; and the stream's numbers,
// from this process. A link or a push to send stands in a panel of its own, whose panes it holds.
#import "Activity.h"
#import "AppsPane.h"
#import "AuditPane.h"
#import "DataPane.h"
#import "DesignPane.h"
#import "InspectorParts.h"
#import "Network.h"
#import "PaneHead.h"
#import "Place.h"
#import "SendPanel.h"
#import "ViewsPane.h"
#import "Window.h"
#import "Words.h"

// seven symbols share the Inspector's width, as the system's own Inspectors set them out: a row of their own, edge to edge
static const double kTabsInset = 10, kInset = 16;

@implementation MVInspector {
  NSView *_paneTool;
  NSView *_panes[MVPanes];
  /// Each placed pane's right edge, no further out than the Inspector's: held by the pane shown, only wished by each one
  /// hidden. None stands short of it.
  NSLayoutConstraint *_paneEnds[MVPanes];
  /// A pane made as it was shown, which stands in the pass after, or as soon as anything asks for it.
  NSView *_unplaced;
  /// What the Performance and Flow panes' rows send to, as they are made.
  __weak id _target;
  MVNumbers *_counted;
  MVSendPanel *_send;
  BOOL _appsShown, _activityAsked;
  /// The recording as the parent last told it, for the AI Client pane whenever it is made.
  NSDictionary *_recording;
  BOOL _open;
}

- (nullable NSString *)stage {
  return self.of.stage;
}

- (instancetype)initWithFrame:(NSRect)frame target:(id)target {
  if ((self = [super initWithFrame:frame])) {
    NSStackView *row = [self makeTabs];
    NSView *rule = MVSeparator();
    _paneName = MVText(@"", MVStyleTitle);
    _paneOf = [self makeOf];
    for (NSView *part in @[row, rule, _paneName, _paneOf]) {
      part.translatesAutoresizingMaskIntoConstraints = NO;
      [self addSubview:part];
    }
    NSView *head = _paneName;
    _counted = [MVNumbers new];
    _numbers = _counted.view;
    _target = target;
    NSMutableArray *rules = [NSMutableArray arrayWithArray:@[
      [row.topAnchor constraintEqualToAnchor:self.topAnchor
                                    constant:8],
      [row.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                        constant:kTabsInset],
      [row.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                         constant:-kTabsInset],
      [rule.topAnchor constraintEqualToAnchor:row.bottomAnchor
                                     constant:8],
      [rule.leadingAnchor constraintEqualToAnchor:self.leadingAnchor],
      [rule.trailingAnchor constraintEqualToAnchor:self.trailingAnchor],
      [head.topAnchor constraintEqualToAnchor:rule.bottomAnchor
                                     constant:10],
      [head.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                         constant:kInset],
      [head.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                          constant:-kInset],
      [_paneOf.topAnchor constraintEqualToAnchor:head.bottomAnchor
                                        constant:1],
      [_paneOf.leadingAnchor constraintEqualToAnchor:head.leadingAnchor],
      [_paneOf.trailingAnchor constraintEqualToAnchor:head.trailingAnchor],
    ]];
    [NSLayoutConstraint activateConstraints:rules];
    // the pane stands a pass after the Inspector: a device's room is its picture and its bar first, so that neither that
    // pass nor this one holds the window for a hitch. One shown meanwhile stands in its place. Asked of the main queue, it
    // came in the same pass 3 times in 10 first opens, which held it 111 to 120 ms
    [self mark:MVPanePerf];
    __weak MVInspector *weak = self;
    MVInPasses(@[^{
      [weak standChosen];
    }]);
  }
  return self;
}

- (void)standChosen {
  if (_panes[_chosen].superview) return;
  MV_PROBE(MVProbeAction(@"first pane", MVNowMs()));
  [self showPane:_chosen];
}

/// The chosen tab's ground in a new look: a layer keeps the colour it was given. It is taken in the Inspector's look,
/// which its tabs share and which has turned by the time it hears.
- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  [self mark:_chosen];
}

/// A pane, made the first time it is wanted: all ten made with the window held its room's first pass for a tenth of a
/// second. Whatever a pane is given, it is given as it is made.
- (NSView *)paneAt:(NSInteger)at {
  if (_panes[at] && _panes[at] == _unplaced) [self placeUnplaced];
  if (_panes[at]) return _panes[at];
  NSView *pane;
  switch (at) {
    case MVPanePerf: pane = [[MVPerfPane alloc] initWithFrame:NSZeroRect target:_target]; break;
    case MVPaneFlow: {
      MVFlowPane *flow = [[MVFlowPane alloc] initWithFrame:NSZeroRect target:_target];
      flow.onClick = _onFlowClick;
      pane = flow;
      break;
    }
    case MVPaneApps: pane = [MVAppsPane new]; break;
    case MVPaneActivity: {
      MVActivityPane *activity = [MVActivityPane new];
      if (_recording) [activity showRecording:_recording];
      pane = activity;
      break;
    }
    case MVPaneLogs: pane = [MVLogPane new]; break;
    case MVPaneNetwork: pane = [MVNetworkSide new]; break;
    case MVPaneAccessibility: {
      MVAuditPane *audit = [MVAuditPane new];
      audit.onMark = _onMark;
      pane = audit;
      break;
    }
    case MVPaneDevice: pane = [MVDevicePane new]; break;
    case MVPaneLinks: pane = [MVLinkPane new]; break;
    case MVPanePush: pane = [MVPushPane new]; break;
    case MVPaneData: pane = [MVDataPane new]; break;
    case MVPaneDesign: {
      MVDesignPane *design = [MVDesignPane new];
      design.onMark = _onMark;
      design.onCompare = _onDesign;
      pane = design;
      break;
    }
    default: {
      MVViewsPane *views = [MVViewsPane new];
      views.onMark = _onMark;
      pane = views;
      break;
    }
  }
  // a pane not shown yet is the Inspector's still: what it sends names the Inspector's device
  pane.nextResponder = self;
  _panes[at] = pane;
  return pane;
}

- (nullable NSView *)madePane:(NSInteger)pane {
  // one still to stand is not placed for this: a pane shown this pass has started no capture, and Flow's is asked here
  // in the pass that shows it
  return _panes[pane];
}

- (void)placeChosen {
  // in the pass after its Inspector, which a device chosen again brings back in the click's own: its Views pane, joining
  // the window's layout there, held that pass 21 ms more. One made as its device left stands then too
  __weak MVInspector *weak = self;
  MVInPasses(@[^{
    MVInspector *me = weak;
    if (!me.superview || me.hidden) return;
    [me placeUnplaced];
    NSView *shown = me->_panes[me->_chosen];
    if (shown && !shown.superview) [me place:shown];
  }]);
}

- (void)letGoOfPane:(NSInteger)pane {
  if (MVSendsFrom(pane)) [_send close];
  [_panes[pane] removeFromSuperview];
  if (_unplaced == _panes[pane]) _unplaced = nil;
  _panes[pane] = nil;
  _paneEnds[pane] = nil;
}

- (MVPerfPane *)perf {
  return (MVPerfPane *)[self paneAt:MVPanePerf];
}

- (MVFlowPane *)flow {
  return (MVFlowPane *)[self paneAt:MVPaneFlow];
}

- (MVAppsPane *)apps {
  return (MVAppsPane *)[self paneAt:MVPaneApps];
}

- (MVActivityPane *)activity {
  return (MVActivityPane *)[self paneAt:MVPaneActivity];
}

- (MVLogPane *)logs {
  return (MVLogPane *)[self paneAt:MVPaneLogs];
}

- (MVNetworkPane *)network {
  return ((MVNetworkSide *)[self paneAt:MVPaneNetwork]).pane;
}

- (nullable NSWindow *)networkWindow {
  return ((MVNetworkSide *)_panes[MVPaneNetwork]).pane.madeHome;
}

- (MVAuditPane *)audit {
  return (MVAuditPane *)[self paneAt:MVPaneAccessibility];
}

- (MVDevicePane *)device {
  return (MVDevicePane *)[self paneAt:MVPaneDevice];
}

- (MVLinkPane *)links {
  return (MVLinkPane *)[self paneAt:MVPaneLinks];
}

- (MVPushPane *)push {
  return (MVPushPane *)[self paneAt:MVPanePush];
}

- (MVSendPanel *)send {
  return _send ?: (_send = [[MVSendPanel alloc] initWithInspector:self]);
}

- (void)closeSend {
  [_send close];
}

- (void)setDeviceName:(nullable NSString *)deviceName {
  _deviceName = [deviceName copy];
  [self sayOf];
  [_send retitle];
}

- (MVViewsPane *)views {
  return (MVViewsPane *)[self paneAt:MVPaneViews];
}

- (MVDataPane *)data {
  return (MVDataPane *)[self paneAt:MVPaneData];
}

- (MVDesignPane *)design {
  return (MVDesignPane *)[self paneAt:MVPaneDesign];
}

- (void)setOnDesign:(nullable void (^)(NSDictionary *_Nullable))onDesign {
  _onDesign = [onDesign copy];
  ((MVDesignPane *)_panes[MVPaneDesign]).onCompare = _onDesign;
}

- (void)setOnFlowClick:(nullable void (^)(void))onFlowClick {
  _onFlowClick = [onFlowClick copy];
  ((MVFlowPane *)_panes[MVPaneFlow]).onClick = _onFlowClick;
}

- (void)setOnMark:(nullable void (^)(NSDictionary *_Nullable))onMark {
  _onMark = [onMark copy];
  ((MVAuditPane *)_panes[MVPaneAccessibility]).onMark = _onMark;
  ((MVViewsPane *)_panes[MVPaneViews]).onMark = _onMark;
  ((MVDesignPane *)_panes[MVPaneDesign]).onMark = _onMark;
}

- (id<MVAsks>)answering:(NSString *)name {
  if ([name isEqual:@"device"]) return self.device;
  if ([name isEqual:@"network"]) return self.network;
  if ([name isEqual:@"views"]) return self.views;
  if ([name isEqual:@"apps"]) return self.apps;
  if ([name isEqual:@"data"]) return self.data;
  if ([name isEqual:@"accessibility"]) return self.audit;
  if ([name isEqual:@"design"]) return self.design;
  return [name isEqual:@"push"] ? self.push : self.links;
}

- (BOOL)open {
  return _open;
}

- (void)setOpen:(BOOL)open {
  _open = open;
  [self watchPanes];
}

/// What reads the device runs while its pane shows, and stops when it hides.
- (void)watchPanes {
  // a pane not made yet reads nothing, and is told as it is shown
  ((MVLogPane *)_panes[MVPaneLogs]).watching = _open && _chosen == MVPaneLogs;
  ((MVNetworkSide *)_panes[MVPaneNetwork]).watching = _open && _chosen == MVPaneNetwork;
  ((MVAuditPane *)_panes[MVPaneAccessibility]).watching = _open && _chosen == MVPaneAccessibility;
  ((MVViewsPane *)_panes[MVPaneViews]).watching = _open && _chosen == MVPaneViews;
  ((MVDataPane *)_panes[MVPaneData]).watching = _open && _chosen == MVPaneData;
  ((MVDesignPane *)_panes[MVPaneDesign]).watching = _open && _chosen == MVPaneDesign;
  // the apps are listed again each time they come into sight: one installed or removed since, by an agent or by Xcode,
  // shows as it is
  // and once for Activity, which names an app by the name they list: Apps lists them again as they change
  BOOL apps = _open && _chosen == MVPaneApps, activity = _open && _chosen == MVPaneActivity && !_activityAsked;
  if ((apps && !_appsShown) || activity) MVEmitFrom(self, @{@"op": @"app", @"action": @"list"});
  _appsShown = apps;
  _activityAsked |= activity;
}

- (BOOL)readings {
  return _chosen == MVPanePerf;
}

- (NSInteger)tab {
  return MVTabOf(_chosen);
}

- (BOOL)settled {
  return !_unplaced && _panes[_chosen].superview == self;
}

- (BOOL)flowing {
  return _chosen == MVPaneFlow;
}

- (void)showPane:(NSInteger)pane {
  if (pane < 0 || pane >= MVPanes) return;
  if (MVSendsFrom(pane)) return [self.send show:pane focus:NO];
  [self mark:pane];
  // a pane's own control stands at the end of the line of its name, while it is the pane that shows
  [_paneTool removeFromSuperview];
  BOOL made = _panes[pane] != nil;
  NSView *shown = [self paneAt:pane];
  _paneTool = [self headOf:shown].refresh;
  if (_paneTool) {
    _paneTool.translatesAutoresizingMaskIntoConstraints = NO;
    [self addSubview:_paneTool];
    [NSLayoutConstraint activateConstraints:@[
      [_paneTool.trailingAnchor constraintEqualToAnchor:self.trailingAnchor
                                               constant:-kInset],
      [_paneTool.centerYAnchor constraintEqualToAnchor:_paneName.centerYAnchor],
    ]];
  }
  // one made now stands in the pass after, or as soon as anything asks for it: made, laid out and drawn in one pass, the
  // Network pane's first show held a hub's main thread 27 to 50 ms. Its device gone from the room by then, it stands as
  // the device is back: in the pass after the next device's choice, the Data pane's first layout was that pass's
  if (!shown.superview && !made) {
    [self placeUnplaced];
    _unplaced = shown;
    MVInPasses(@[^{
      if (!self.hidden) [self placeUnplaced];
    }]);
  } else if (!shown.superview) [self place:shown];
  // the Send panel's are its own to show
  for (int i = 0; i < MVPanes; i++)
    if (!MVSendsFrom(i)) {
      _panes[i].hidden = i != pane;
      holdEnd(_paneEnds[i], i == pane);
    }
  [self watchPanes];
  if (self.onPane) self.onPane();
  if (pane == MVPaneDevice) [(id<MVSendPane>)shown ask];
}

/// The head a pane wears, where it wears one.
- (nullable MVPaneHead *)headOf:(nullable NSView *)pane {
  return [pane conformsToProtocol:@protocol(MVHeaded)] ? ((id<MVHeaded>)pane).head : nil;
}

- (BOOL)canRefresh {
  return [self headOf:_panes[_chosen]].canRefresh;
}

- (void)refreshPane {
  [[self headOf:_panes[_chosen]] refreshNow];
}

- (void)placeUnplaced {
  NSView *pane = _unplaced;
  _unplaced = nil;
  if (pane && !pane.superview) [self place:pane];
}

/// Only the pane shown sizes the Inspector: one hidden may stand wider than it, below what holds the Inspector's width,
/// and never narrower. Held by every pane once shown, Settings' rows in Turkish kept it 6 points wider on Views.
static void holdEnd(NSLayoutConstraint *_Nullable end, BOOL shown) {
  NSLayoutPriority want = shown ? NSLayoutPriorityRequired : NSLayoutPriorityDefaultLow - 10;
  // a pane an Inspector let go of while another device's stood (WindowInspector) is placed again with an end of its own:
  // its old one, held between views no longer in one window, would throw as it came back
  if (!end || end.priority == want || [(NSView *)end.firstItem superview] != end.secondItem) return;
  // a constraint goes between required and not only while it stands aside
  end.active = NO;
  end.priority = want;
  end.active = YES;
}

/// A pane stands in the Inspector from the first time it is shown, under its tab's segments or the line of its name: all
/// ten laid out as it first opened held the window for a quarter of a second.
- (void)place:(NSView *)pane {
  NSInteger at = 0;
  while (at < MVPanes && _panes[at] != pane) at++;
  pane.translatesAutoresizingMaskIntoConstraints = NO;
  [self addSubview:pane];
  NSLayoutConstraint *end = [pane.trailingAnchor constraintLessThanOrEqualToAnchor:self.trailingAnchor constant:-kInset];
  if (pane.hidden) end.priority = NSLayoutPriorityDefaultLow - 10;
  if (at < MVPanes) _paneEnds[at] = end;
  [NSLayoutConstraint activateConstraints:@[
    // hidden too, as wide as the Inspector at least: one let go narrower wrapped its words there, and kept them so as it
    // showed again
    [pane.trailingAnchor constraintGreaterThanOrEqualToAnchor:self.trailingAnchor
                                                     constant:-kInset],
    [pane.topAnchor constraintEqualToAnchor:[self headOver:at].bottomAnchor
                                   constant:12],
    [pane.leadingAnchor constraintEqualToAnchor:self.leadingAnchor
                                       constant:kInset],
    end,
    [pane.bottomAnchor constraintEqualToAnchor:self.bottomAnchor
                                      constant:-kInset],
  ]];
}

- (void)showStats:(NSDictionary *)stats {
  [_counted showStats:stats];
}

- (void)addActivity:(NSDictionary *)call {
  [self.activity add:call];
}

- (void)showRecording:(NSDictionary *)message {
  _recording = message;
  [(MVActivityPane *)_panes[MVPaneActivity] showRecording:message];
}

- (void)showApps:(NSDictionary *)message {
  [self.apps showApps:message];
  [self.activity showApps:message];
  // and the Push and Links panes' chevrons, where they are made
  [(MVPushPane *)_panes[MVPanePush] showApps:message];
  [(MVLinkPane *)_panes[MVPaneLinks] showApps:message];
}

- (void)pokeApp:(NSString *)app {
  [self.apps pokeApp:app];
}

@end
