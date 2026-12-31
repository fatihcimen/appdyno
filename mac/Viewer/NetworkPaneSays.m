// What the Network pane says: what its capture is doing, in its toolbar; what a way does or the device lacks, in the card
// where no request is listed; how fast the app's network is; and at its foot, what the parent answered.
#import "NetworkPane.h"
#import "Place.h"
#import "Toast.h"
#import "Words.h"

static const double kGoneSeconds = 4;

/// How slow in-app capture makes the app's network: the op's word, its name here, and what a name alone does not say.
static NSString *const kSpeeds[][3] = {
    {@"full", @"Full Speed", @""},
    {@"slow", @"Slow", @""},
    {@"gsm", @"GSM", @""},
    {@"gprs", @"GPRS", @""},
    {@"edge", @"EDGE", @""},
    {@"umts", @"UMTS", @""},
    {@"3g", @"3G", @""},
    {@"hsdpa", @"HSDPA", @""},
    {@"lte", @"LTE", @""},
    {@"lossy", @"Lossy", @"A wait of 50 to 500 ms before each request, and one in ten lost"},
    {@"flaky", @"Flaky", @"Full speed, and one request in five lost"},
    {@"offline", @"Offline", @""},
};

enum { kSpeedCount = sizeof kSpeeds / sizeof kSpeeds[0] };

/// A way to capture as a person reads it: its name, what a capture by it is called, what there is to know before it
/// starts, all it lists, what it does not see, and what it sees in a line of the menu it is chosen from.
typedef struct {
  NSString *via, *name, *title, *words, *lists, *misses, *sees;
} MVWay;

static const MVWay kWays[] = {
    {@"probe", @"In-App Capture (Restarts the App)", @"See this app's requests", @"Starting restarts the app. No proxy and no certificate are needed.", @"Lists each request the app makes through URLSession: method, address, status, time and size. While it is in, the app's own certificate check (pinning) is not asked.", @"Background sessions and Network.framework are not captured.", @"Restarts the app, and lists every request"},
    {@"proxy", @"Proxy", @"See what goes through the proxy", @"Lists what goes through the proxy this device already uses.", @"The list is read from the proxy, where this tool can. HTTPS shows only its host unless the proxy decrypts it.", @"An app that does not use the proxy is not listed.", @"What goes through the device's proxy"},
    {@"bytes", @"Data Totals", @"Count what this app sends and receives", @"Counts what the app sends and receives, with no addresses.", nil, nil, @"Totals alone, with no addresses"},
    {@"packets", @"Packets by Port", @"Count this app's packets", @"Counts the app's packets by port when the capture stops, with no addresses.", nil, nil, @"Counts by port, with no addresses"},
    {@"trace", @"Trace", @"See this app's requests by a trace", @"Lists the app's requests when the capture stops. Stopping takes about a minute, and ends the app.", @"Launches the app again under Instruments' HTTP Traffic, for an app signed for development. Each request has its method, address, status, time and size.", nil, @"Every request, listed once it stops"},
    {@"dart", @"Dart VM", @"See this Flutter app's requests", @"Nothing is restarted, and no proxy or certificate is needed.", @"Lists each request a Flutter debug or profile build makes through dart:io, from its own Dart VM service: method, address, status, time and headers, and bodies where they are kept.", @"Only requests made through dart:io are captured.", @"A Flutter app's requests, with no restart"},
};

enum { kWayCount = sizeof kWays / sizeof kWays[0] };

/// Wi-Fi, which connects an iPhone to appdyno's proxy and is that proxy from then on: no way of an op's.
static const MVWay kWifi = {@"wifi", @"Wi-Fi", @"Connect %@", @"See every app's requests live, over Wi-Fi.", @"While it is on, this Mac listens on its network for the one iPhone that scans its code. The iPhone sends its requests through appdyno's proxy here, and HTTPS is read once it trusts the certificate the code brings.", @"An app that pins its own certificate shows by its host alone.", @"Every app's requests, as they come"};

/// appdyno's own proxy, offered for an iPhone its card paired: the proxy a person set on the phone, which this tool runs.
static const MVWay kOwnProxy = {@"proxy", @"Proxy", @"See what goes through appdyno's proxy", @"Lists what the apps on this iPhone send through appdyno's proxy on this Mac.", @"Each request has its method, address, status, time and size. HTTPS is read whole once the iPhone trusts the certificate its code brought, else by its host.", @"An app that does not use the proxy is not listed.", @"What this iPhone's apps send through this Mac"};

/// Android's in-app capture goes in another way, and a pin of the app's own is asked there.
static const MVWay kAndroidProbe = {@"probe", @"In-App Capture (Restarts the App)", @"See this app's requests", @"Starting restarts the app's debug build. There is no proxy or certificate to set up.", @"Lists each request the app makes through the system's proxy, as HttpURLConnection and OkHttp do: method, address, status, time and size. A request to a host the app pins a certificate for fails while it is in.", @"Requests that go around the system's proxy are not captured.", @"Restarts the app, and lists every request"};

/// How long a capture lists nothing before the room says what it does not see.
static const double kDoubtSeconds = 10;

/// What a capture by this way is doing, from a time: what a screen reader is told of the line that shows the time gone.
static NSString *const kCapturing[kWayCount] = {@"Capturing in the app since %@", @"Capturing through the proxy since %@", @"Counting bytes since %@", @"Counting packets since %@", @"Recording a trace since %@", @"Capturing from the Dart VM service since %@"};

BOOL MVNetworkLists(NSString *_Nullable via) {
  return [@[@"probe", @"proxy", @"dart"] containsObject:via ?: @""];
}

static NSInteger wayAt(NSString *via) {
  for (NSInteger i = 0; i < kWayCount; i++)
    if ([kWays[i].via isEqual:via]) return i;
  return -1;
}

/// What the app made that no way here sees, by the op's word for each kind, as a person reads it.
static NSString *const kUnseen[][2] = {
    {@"webview", @"web views: %@"},
    {@"background", @"background sessions: %@"},
};

/// Those counts as one line, or none where the app made none of them.
NSString *_Nullable MVNetworkUnseenLine(NSDictionary *unseen) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  for (NSUInteger i = 0; i < sizeof kUnseen / sizeof kUnseen[0]; i++)
    if ([unseen[kUnseen[i][0]] integerValue] > 0) [parts addObject:MVFormat(kUnseen[i][1], @[[unseen[kUnseen[i][0]] description]])];
  return parts.count ? MVFormat(@"Not seen here: %@", @[[parts componentsJoinedByString:@", "]]) : nil;
}

/// A speed set in an agent's own words, as a person reads it: `delayMs=300 loss=5` is 300 ms and 5 % lost.
static NSString *customSpeed(NSString *value) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  for (NSString *word in [value componentsSeparatedByCharactersInSet:NSCharacterSet.whitespaceCharacterSet]) {
    NSArray<NSString *> *pair = [word componentsSeparatedByString:@"="];
    double n = pair.lastObject.doubleValue;
    if (pair.count != 2) [parts addObject:word];
    else if ([pair[0] isEqual:@"delayMs"]) [parts addObject:MVNetworkTook(n)];
    else if ([pair[0] isEqual:@"loss"]) [parts addObject:MVFormat(@"%@ lost", @[MVPercent(n)])];
    else [parts addObject:[NSString stringWithFormat:@"%@/s %@", MVNetworkSize(n), [pair[0] isEqual:@"up"] ? @"↑" : @"↓"]];
  }
  return [parts componentsJoinedByString:@", "];
}

/// The ways beside the one a capture goes by that list requests too, by name; nil where there is none.
static NSString *_Nullable others(NSArray<NSString *> *ways, NSString *capturing) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *via in ways) {
    NSInteger at = wayAt(via);
    if (at >= 0 && kWays[at].lists && ![via isEqual:capturing]) [names addObject:MVNetworkWayName(via)];
  }
  return names.count ? [names componentsJoinedByString:@", "] : nil;
}

/// The time gone since a capture began, as a clock counts it.
static NSString *elapsed(NSDate *since) {
  long s = MAX(0, (long)[MVNow() timeIntervalSinceDate:since]);
  return s < 3600 ? [NSString stringWithFormat:@"%02ld:%02ld", s / 60, s % 60] : [NSString stringWithFormat:@"%ld:%02ld:%02ld", s / 3600, s / 60 % 60, s % 60];
}

static NSString *timeOf(NSDate *when) {
  NSDateFormatter *format = [NSDateFormatter new];
  format.dateStyle = NSDateFormatterNoStyle;
  format.timeStyle = NSDateFormatterShortStyle;
  return [format stringFromDate:when];
}

NSString *MVNetworkWayTitle(NSString *via) {
  if ([via isEqual:MVNetworkWifi]) return MVWord(kWifi.name);
  NSInteger at = wayAt(via);
  return MVWord(at < 0 ? via : kWays[at].name);
}

void MVNetworkFillWays(NSPopUpButton *menu, NSArray<NSString *> *ways, NSString *proxy) {
  [menu removeAllItems];
  for (NSString *via in ways) {
    NSInteger at = wayAt(via);
    BOOL own = [via isEqual:@"proxy"];
    NSString *name = MVNetworkWayName(via), *sees = MVWord([via isEqual:MVNetworkWifi] ? kWifi.sees : at < 0      ? @""
                                                                                                  : own && !proxy ? kOwnProxy.sees
                                                                                                                  : kWays[at].sees);
    [menu addItemWithTitle:own && proxy ? [NSString stringWithFormat:@"%@ %@", name, proxy] : name];
    if (@available(macOS 14.4, *)) menu.lastItem.subtitle = sees;
    else menu.lastItem.toolTip = sees;
  }
}

/// In the window's title a capture is named by its way alone: that it restarts the app is said where it starts.
NSString *MVNetworkWayName(NSString *via) {
  return [via isEqual:@"probe"] ? MVWord(@"In-App Capture") : MVNetworkWayTitle(via);
}

@implementation MVNetworkPane (Says)

- (void)fillSpeeds {
  for (NSInteger i = 0; i < kSpeedCount; i++) {
    [_throttle addItemWithTitle:MVWord(kSpeeds[i][1])];
    if (kSpeeds[i][2].length) _throttle.lastItem.toolTip = MVWord(kSpeeds[i][2]);
  }
}

/// What the pane's foot says: a send under way, or the parent's answer. What went well goes by itself; what did not stays.
- (void)foot:(NSDictionary *)m {
  // and under Start in the Inspector, where Start is pressed with the window shut
  NSArray<MVAnswerView *> *feet = _side ? @[_answer, _side.answer] : @[_answer];
  // a HAR written is a result that passes: said under the list it holds, with Show in Finder, where the foot's line
  // went in 4 s with no way to the file
  NSResponder *asked = _home.isVisible ? _list : _side.window ? _side
                                                              : _side.hostWindow;
  if ([m[@"ok"] boolValue] && [m[@"file"] isKindOfClass:NSString.class] && MVToastSaved(asked, MVSentence([m[@"text"] description] ?: @""), m[@"file"])) {
    for (MVAnswerView *foot in feet) [foot clear];
    return;
  }
  for (MVAnswerView *foot in feet) {
    if (!m.count) [foot clear];
    else if (m[@"sending"]) [foot sending:m[@"sending"] since:m[@"since"]];
    else [foot show:m];
  }
  NSUInteger now = ++_answered;
  if (![m[@"ok"] boolValue]) return;
  __weak MVNetworkPane *weak = self;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kGoneSeconds * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    MVNetworkPane *pane = weak;
    if (pane && pane->_answered == now)
      for (MVAnswerView *foot in feet) foot.hidden = YES;
  });
}

/// A speed chosen is the probe's throttle, by the op an agent sets it with.
- (void)throttleChosen:(id)sender {
  NSInteger at = _throttle.indexOfSelectedItem;
  if (at >= 0 && at < kSpeedCount) MVPaneSend(self, @{@"op": @"control", @"name": @"networkThrottle", @"value": kSpeeds[at][0]});
}

/// The speed the probe holds, chosen in the list: one set in other words, as an agent may, stands there as a person reads it.
- (void)showThrottle:(NSString *)value {
  NSInteger at = 0;
  while (at < kSpeedCount && ![kSpeeds[at][0] isEqual:value]) at++;
  while (_throttle.numberOfItems > kSpeedCount) [_throttle removeItemAtIndex:kSpeedCount];
  if (at == kSpeedCount) {
    [_throttle addItemWithTitle:customSpeed(value)];
    _throttle.lastItem.toolTip = value;
  }
  [_throttle selectItemAtIndex:at];
  _throttle.accessibilityValue = _throttle.titleOfSelectedItem;
}

/// What the capture is doing: the time gone beside Stop, and all of it, how many requests with it, under the pointer, to a
/// screen reader and in the Inspector's summary.
- (void)sayState {
  NSInteger chosen = wayAt(_capturing ?: @"");
  BOOL lists = MVNetworkLists(_capturing) || (!_capturing && _allRows.count);
  NSString *first = _har ?: _capturing && chosen >= 0 ? MVFormat(kCapturing[chosen], @[timeOf(_since ?: NSDate.date)])
                        : self.stoppedAt              ?
                                                      : MVWord(@"Network capture is off");
  _stands = lists ? [NSString stringWithFormat:@"%@, %@", first, MVFormat(_total == 1 ? @"%@ request" : @"%@ requests", @[MVCount(_total)])] : first;
  _go.count = _capturing && !_har && !_go.brief ? elapsed(_since ?: NSDate.date) : nil;
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:_go.title];
  // what Start would do, or why it does nothing; and who started what Stop ends, where that was not this window
  if (_capturing) [lines addObject:_stands];
  else [lines addObject:_ways.count ? MVNetworkWayTitle(_ways[(NSUInteger)MAX(0, _way.indexOfSelectedItem)]) : MVWord(_ways ? @"No requests to show on this device" : @"Checking what this device can capture")];
  if (_capturing && _capturedBy) [lines addObject:MVFormat(@"Started by %@", @[_capturedBy])];
  NSString *tip = [lines componentsJoinedByString:@"\n"];
  if (![_go.toolTip isEqual:tip]) _go.toolTip = tip;
  _go.accessibilityLabel = [lines componentsJoinedByString:@", "];
  [_side showState];
}

- (nullable NSString *)stoppedAt {
  return !_capturing && !_har && _stopped && _allRows.count ? MVFormat(@"Stopped at %@", @[timeOf(_stopped)]) : nil;
}

/// The way a capture goes, as this device takes it.
- (MVWay)wayOf:(NSString *)via at:(NSInteger)at {
  if ([via isEqual:MVNetworkWifi]) return kWifi;
  if ([via isEqual:@"proxy"] && !_proxy) return kOwnProxy;
  return _android && [via isEqual:@"probe"] ? kAndroidProbe : kWays[at];
}

/// What the room says where no request is listed: what the way chosen does, why it did not start, what the device lacks,
/// or that the first request is waited for.
- (void)sayCard:(NSString *)via {
  NSInteger at = wayAt(via ?: @"");
  MVWay way = {0};
  BOOL wifi = [via isEqual:MVNetworkWifi];
  if (at >= 0 || wifi) way = [self wayOf:via at:at];
  BOOL counts = _capturing && !MVNetworkLists(_capturing), waits = _capturing && !counts;
  NSString *title = way.title ?: _needs && _ways ? @"What this device needs"
                                                 : @"No requests to show on this device";
  NSMutableArray<NSString *> *lines = [NSMutableArray array];
  if (way.words) [lines addObject:MVWord(way.words)];
  // a phone set to this Mac's proxy has no network while nothing takes what it sends
  BOOL idle = !_capturing && _phone.paired && [via isEqual:@"proxy"];
  if (idle) [lines setArray:@[MVWord(@"The iPhone sends its requests through this Mac: until a capture starts, they fail.")]];
  if (!_ways && !_capturing) title = @"Checking what this device can capture";
  // a file's own window, as the file is read and after one that could not be: why, where the list would stand
  if (_fileAlone) title = _refused ?: @"Reading the HAR file";
  if (waits) {
    title = _listed ? @"Waiting for the next request" : @"Waiting for the first request";
    [lines setArray:@[MVWord(@"Use the app on the device.")]];
  }
  // what a capture says of itself keeps an address or an app as it came
  // and starts as a sentence does, where the op wrote it as the end of one
  if (_noteSaid.length) {
    NSString *said = MVSentence(_noteSaid);
    [lines setArray:@[[[said substringToIndex:1].localizedUppercaseString stringByAppendingString:[said substringFromIndex:1]]]];
  }
  BOOL doubts = waits && !_listed && way.misses && [self doubtsBy:MVNow()];
  // apart from what to do
  if (doubts) [lines addObject:@""];
  if (doubts) [lines addObject:[NSString stringWithFormat:@"%@ %@", MVWord(@"Not seeing a request?"), MVWord(way.misses)]];
  // the menu of ways is away while a capture runs: what to do about it is said, where another way lists requests
  NSString *beside = doubts ? others(_ways, _capturing) : nil;
  if (beside) [lines addObject:MVFormat(@"Stop this capture to choose another way: %@.", @[beside])];
  // what the app made that this way cannot see, so that an empty list is not read as an app that asked for nothing
  if (_unseen.length && _capturing) [lines addObject:_unseen];
  // what lists no requests says what would, while it counts too; with a way that lists them it is one more thing to know
  BOOL known = way.lists && !_capturing;
  if (_needs && !waits && !known) [lines addObject:MVWord(_needs)];
  if (_unstarted) {
    title = @"The capture did not start";
    [lines setArray:@[_unstarted]];
  }
  NSString *heading = MVWord(title);
  NSString *wrong = wifi && !_unstarted ? self.whyNoWifi : nil;
  if (wrong) [lines setArray:@[wrong]];
  if ((wifi || idle) && !_unstarted) heading = MVFormat(wifi ? @"Connect %@" : @"%@ connected", @[_side.deviceName.length ? _side.deviceName : @"iPhone"]);
  _agent.hidden = !wifi || wrong || _unstarted;
  [_card say:heading words:[lines componentsJoinedByString:@"\n"]];
  BOOL failed = _unstarted || _refused;
  [self markRoom:_card];
  // another try is no beginning
  _begin.begins = !failed;
  _card.waits = waits || (_fileAlone ? !_refused : !_ways && !_capturing);
  NSMutableArray<NSString *> *details = [NSMutableArray array];
  for (NSString *one in @[way.lists ?: @"", way.misses ?: @"", _needs ?: @""])
    if (one.length) [details addObject:MVWord(one)];
  _card.detail = known && !failed ? [details componentsJoinedByString:@" "] : nil;
  if (!_fileAlone) _begin.title = MVWord(_unstarted ? @"Try Again" : wifi ? @"Connect iPhone"
                                                                          : @"Start");
  [self doubtLater:waits && !_listed && !doubts && way.misses];
}

/// What stands in the way of connecting a phone, whole; nil where nothing does.
- (nullable NSString *)whyNoWifi {
  if (_phone.fault) return MVSentence(_phone.fault);
  return _phone.reachable ? nil : MVWord(@"This Mac has no address on a network that a phone can reach");
}

- (void)markRoom:(MVEmptyState *)room {
  BOOL failed = _unstarted || _refused;
  BOOL phone = [self.wayNow isEqual:MVNetworkWifi] || (_phone.paired && [self.wayNow isEqual:@"proxy"]);
  NSString *mark = phone && !_capturing && !_fileAlone ? @"iphone" : @"network";
  [room mark:failed ? @"exclamationmark.triangle" : mark color:failed ? MVMarkAmber() : MVQuietColor()];
}

- (BOOL)doubtsBy:(NSDate *)now {
  return _since && [now timeIntervalSinceDate:_since] >= kDoubtSeconds;
}

- (void)doubtLater:(BOOL)waits {
  if (!waits || _doubts.valid) {
    if (!waits) [_doubts invalidate];
    return;
  }
  __weak MVNetworkPane *weak = self;
  _doubts = [NSTimer scheduledTimerWithTimeInterval:MAX(1, kDoubtSeconds - [MVNow() timeIntervalSinceDate:_since ?: MVNow()])
                                            repeats:NO
                                              block:^(__unused NSTimer *timer) {
                                                [weak layOut];
                                              }];
}

- (void)startAnswered:(NSDictionary *)m {
  BOOL asked = _asksStart;
  _asksStart = NO;
  if (!asked || [m[@"ok"] boolValue] || _allRows.count) return;
  // said where it was started, in the window and in the Inspector, and once
  NSString *why = MVSentence([m[@"text"] description] ?: @""), *hint = MVSentence([m[@"hint"] description] ?: @"");
  _unstarted = hint.length ? [NSString stringWithFormat:@"%@\n%@", why, hint] : why;
  [_answer clear];
  [_side.answer clear];
  [self layOut];
}

@end
