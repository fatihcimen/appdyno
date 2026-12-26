// The pool in Tools: appdyno's own simulators and emulators for lanes, in three groups: its devices, as `pool status` says
// them; its size, how many of each kind Boot brings up and what a kind's first is copied from; and a run's lanes as they
// go, each under its device. What it runs is the rows' below it, each the command a person would type.
#import "HubPage.h"
#import "Place.h"
#import "Wait.h"
#import "Words.h"

static const double kLaneName = 150, kFromWide = 220, kWaitWide = 320;

/// A size in GB, with the Mac's decimal mark.
static NSString *gb(id mb) {
  return [NSString localizedStringWithFormat:@"%.1f GB", [mb doubleValue] / 1024];
}

/// What runs on what, by the name `pool status` gives a platform.
static NSString *kindOf(NSString *platform) {
  return [platform isEqual:@"android"] ? @"Emulators" : @"Simulators";
}

/// What the pool says of itself where it has no device to list.
static NSView *saying(NSString *words, NSString *_Nullable more) {
  NSTextField *line = MVParagraph(words, MVStyleBody);
  return MVMarkedRow(nil, line, more ? MVPlaceColumn(@[line, MVParagraph(more, MVStyleSub)], 1) : line);
}

/// The pool not read yet, as every wait is shown.
static NSView *reading(void) {
  MVWaitView *wait = MVNewWait(MVStyleBody, kWaitWide);
  wait.words = MVWord(@"Reading the pool");
  return MVMarkedRow(nil, MVText(@"", MVStyleBody), wait);
}

@implementation MVPoolPane {
  NSStackView *_devices, *_boot, *_lanes;
  NSView *_size, *_run;
  NSTextField *_mac, *_named;
  NSDictionary *_pool;
  NSMutableDictionary<NSString *, NSStepper *> *_counts;
  NSMutableDictionary<NSString *, NSTextField *> *_countWords;
  NSMutableDictionary<NSString *, NSPopUpButton *> *_froms;
  NSMutableSet<NSString *> *_touched;
  /// Each lane by the name its lines come under, in the order they came, and what came of a line not yet whole.
  NSMutableArray<NSString *> *_laneOrder;
  NSMutableDictionary<NSString *, NSTextField *> *_laneSaid, *_laneWho;
  NSMutableString *_partial;
}

- (instancetype)init {
  if ((self = [super init])) {
    _counts = [NSMutableDictionary dictionary];
    _countWords = [NSMutableDictionary dictionary];
    _froms = [NSMutableDictionary dictionary];
    _touched = [NSMutableSet set];
    _devices = MVPlaceColumn(@[], 0);
    _boot = MVPlaceColumn(@[], 0);
    _lanes = MVPlaceColumn(@[], 4);
    _mac = MVParagraph(@"", MVStyleSub);
    // numbers this Mac gave, put in the Mac's language as a whole
    MVHoldContent(_mac);
    _named = MVText(@"Devices", MVStyleHeading);
    _size = MVPlaceColumn(@[MVText(@"Size", MVStyleHeading), MVCard(_boot, 4), _mac], 8);
    _run = MVPlaceColumn(@[MVText(@"Lanes", MVStyleHeading), _lanes], 8);
    _run.hidden = YES;
    _view = MVPlaceColumn(@[MVPlaceColumn(@[_named, _devices], 4), _size, _run], 16);
    [self show:@{}];
  }
  return self;
}

- (NSDictionary *)pool {
  return _pool;
}

- (NSUInteger)size {
  return [_pool[@"devices"] count];
}

/// The pool's devices of a platform, and how many of them run.
- (NSUInteger)of:(NSString *)platform running:(BOOL)up {
  NSUInteger n = 0;
  for (NSDictionary *d in _pool[@"devices"])
    if ([d[@"platform"] isEqual:platform] && (!up || [d[@"state"] isEqual:@"running"])) n++;
  return n;
}

- (void)show:(NSDictionary *)pool {
  _pool = [pool isKindOfClass:NSDictionary.class] ? pool : @{};
  NSArray *devices = [_pool[@"devices"] isKindOfClass:NSArray.class] ? _pool[@"devices"] : @[];
  NSMutableArray<NSView *> *rows = [NSMutableArray array];
  if (!_pool.count) [rows addObject:reading()];
  else if (!devices.count) [rows addObject:saying(@"The pool has no device yet.", [_pool[@"bases"] count] ? nil : @"To add one, this Mac needs a simulator or an emulator that is shut down, to copy.")];
  for (NSDictionary *d in devices) [rows addObject:[self rowOf:d]];
  for (NSDictionary *w in _pool[@"waiting"]) {
    NSTextField *line = MVParagraph(MVFormat(@"Waiting for %@: %@, since %@", @[w[@"for"] ?: @"", w[@"tool"] ?: @"", w[@"since"] ?: @""]), MVStyleSub);
    MVHoldContent(line);
    // a process's id is for whoever looks for it in Activity Monitor: under the pointer, not in the words
    line.toolTip = MVFormat(@"Process ID %@", @[[w[@"pid"] description] ?: @""]);
    [rows addObject:MVMarkedRow(MVPageMark(@"hourglass"), line, line)];
  }
  MVFillPageRows(_devices, rows, devices.count ? MVPageWords : 0);
  NSDictionary *host = _pool[@"host"];
  _mac.stringValue = host ? MVFormat(@"This Mac: %@ free, load %@, at most %@ devices up for its %@ cores", @[gb(host[@"freeMb"]), [NSString localizedStringWithFormat:@"%.1f", [host[@"load"] doubleValue]], [host[@"mostUp"] description], [host[@"cores"] description]]) : @"";
  _mac.hidden = !host;
  [self showBoot];
  _size.hidden = !_counts.count && !host;
  // its simulators stand in Xcode's list too, which is said before a first Boot, where a person decides: under the
  // pointer, as it is no part of what they decide
  _named.toolTip = _counts[@"ios"] ? MVWord(@"Xcode and xcrun simctl list show the pool's simulators, named appdyno-pool-N.") : nil;
}

/// A device of the pool: its name, and beneath it how it stands and who holds it.
- (NSView *)rowOf:(NSDictionary *)d {
  BOOL runs = [d[@"state"] isEqual:@"running"], android = [d[@"platform"] isEqual:@"android"];
  NSTextField *name = MVContentText(d[@"name"] ?: @"", MVStyleBody);
  NSDictionary *by = d[@"heldBy"];
  NSString *held = by ? MVFormat(@"In use by %@ since %@", @[by[@"tool"] ?: @"", by[@"since"] ?: @""]) : MVWord(@"Free");
  NSTextField *stands = MVParagraph([@[MVWord(runs ? @"Running" : @"Shut down"), held] componentsJoinedByString:@" · "], MVStyleSub);
  MVHoldContent(stands);
  if (by) stands.toolTip = MVFormat(@"Process ID %@", @[[by[@"pid"] description] ?: @""]);
  return MVMarkedRow(MVPageMark(android ? @"candybarphone" : @"iphone"), name, MVPlaceColumn(@[name, stands], 1));
}

/// A line for each kind this Mac can have in the pool: how many Boot brings up, and, where the pool has none of it yet,
/// what its first is copied from: one chosen in its menu, else the device chosen last where it is one.
- (void)showBoot {
  NSMutableDictionary<NSString *, NSMutableArray<NSDictionary *> *> *bases = [NSMutableDictionary dictionary];
  for (NSDictionary *b in _pool[@"bases"]) {
    if (!bases[b[@"platform"]]) bases[b[@"platform"]] = [NSMutableArray array];
    [bases[b[@"platform"]] addObject:b];
  }
  for (NSString *platform in @[@"ios", @"android"]) {
    BOOL has = [self of:platform running:NO] > 0;
    if (!has && !bases[platform].count) {
      [self forget:platform];
      continue;
    }
    if (!_counts[platform]) [self lineFor:platform];
    // one more than runs of a kind the pool has; of one it has none of, none, but a first simulator for a pool of none
    if (![_touched containsObject:platform]) _counts[platform].integerValue = has ? (NSInteger)[self of:platform running:YES] + 1 : !self.size && [platform isEqual:@"ios"];
    [self sayCount:platform];
    NSPopUpButton *from = _froms[platform];
    from.hidden = has;
    // the same menu stays, and a person's choice in it: it is made again only when what can be copied changed
    NSArray *ids = [bases[platform] valueForKey:@"id"] ?: @[];
    if ([[from.itemArray valueForKey:@"representedObject"] isEqual:ids]) continue;
    NSString *was = from.selectedItem.representedObject;
    [from removeAllItems];
    for (NSDictionary *b in bases[platform]) {
      [from.menu addItemWithTitle:b[@"name"] ?: @"" action:nil keyEquivalent:@""].representedObject = b[@"id"];
      if ([b[@"id"] isEqual:was ?: self.chosen]) [from selectItem:from.lastItem];
    }
  }
}

- (void)lineFor:(NSString *)platform {
  NSStepper *count = [NSStepper new];
  count.minValue = 0;
  count.maxValue = 9;
  count.identifier = [@"poolCount:" stringByAppendingString:platform];
  count.target = self;
  count.action = @selector(countChanged:);
  count.accessibilityLabel = MVWord(kindOf(platform));
  _counts[platform] = count;
  _countWords[platform] = MVText(@"", MVStyleBody);
  MVHoldContent(_countWords[platform]);
  NSPopUpButton *from = [NSPopUpButton new];
  from.identifier = [@"poolFrom:" stringByAppendingString:platform];
  from.accessibilityLabel = MVWord(@"Copied from");
  from.toolTip = from.accessibilityLabel;
  _froms[platform] = from;
  // a simulator's name says its system too, past the room its row has
  [from.widthAnchor constraintLessThanOrEqualToConstant:kFromWide].active = YES;
  NSView *line = MVFormRow(kindOf(platform), @[from, _countWords[platform], count]);
  line.identifier = [@"poolBoot:" stringByAppendingString:platform];
  [_boot addArrangedSubview:line];
}

- (void)forget:(NSString *)platform {
  for (NSView *line in _boot.arrangedSubviews)
    if ([line.identifier isEqual:[@"poolBoot:" stringByAppendingString:platform]]) [line removeFromSuperview];
  [_counts removeObjectForKey:platform];
  [_countWords removeObjectForKey:platform];
  [_froms removeObjectForKey:platform];
}

/// A count a person set is theirs from then on.
- (void)countChanged:(NSStepper *)sender {
  NSString *platform = [sender.identifier substringFromIndex:@"poolCount:".length];
  [_touched addObject:platform];
  [self sayCount:platform];
  if (self.onCount) self.onCount();
}

- (nullable NSString *)lacks {
  if (!_pool.count) return @"Reading the pool";
  if (!_counts.count) return @"Nothing to copy";
  return self.asked.count ? nil : @"Set a target";
}

- (void)sayCount:(NSString *)platform {
  _countWords[platform].stringValue = MVFormat(@"Target %@ · Running %@", @[@(_counts[platform].integerValue).stringValue, @([self of:platform running:YES]).stringValue]);
}

/// A kind's count, where Boot brings any up, and what its first is copied from, where the pool has none of it.
- (nullable NSString *)countOf:(NSString *)platform {
  NSInteger n = _counts[platform].integerValue;
  return n > 0 ? @(n).stringValue : nil;
}

- (nullable NSString *)fromOf:(NSString *)platform {
  NSPopUpButton *from = _froms[platform];
  return [self countOf:platform] && !from.hidden ? from.selectedItem.representedObject : nil;
}

- (NSDictionary *)asked {
  NSMutableDictionary *asked = [NSMutableDictionary dictionary];
  asked[@"ios"] = [self countOf:@"ios"];
  asked[@"iosFrom"] = [self fromOf:@"ios"];
  asked[@"android"] = [self countOf:@"android"];
  asked[@"androidFrom"] = [self fromOf:@"android"];
  return asked;
}

/// A run of the lanes as it goes: each whole line under the lane it came from, a lane named by its number until it says
/// which device it leased; the lines without a lane, at the end, are the run's own.
- (void)heard:(NSDictionary *)run {
  if (run[@"started"]) {
    for (NSView *view in _lanes.arrangedSubviews) [view removeFromSuperview];
    _laneOrder = [NSMutableArray array];
    _laneSaid = [NSMutableDictionary dictionary];
    _laneWho = [NSMutableDictionary dictionary];
    _partial = [NSMutableString string];
    _run.hidden = NO;
  }
  NSString *text = run[@"text"] ?: (run[@"line"] ? [run[@"line"] stringByAppendingString:@"\n"] : nil);
  if (!text || !_partial) return;
  [_partial appendString:text];
  NSArray<NSString *> *lines = [_partial componentsSeparatedByString:@"\n"];
  [_partial setString:lines.lastObject];
  for (NSString *line in [lines subarrayWithRange:NSMakeRange(0, lines.count - 1)]) [self take:line];
}

- (void)take:(NSString *)line {
  NSRegularExpression *laned = [NSRegularExpression regularExpressionWithPattern:@"^\\[([^\\]]+)\\] +(.*)$" options:0 error:NULL];
  NSTextCheckingResult *m = [laned firstMatchInString:line options:0 range:NSMakeRange(0, line.length)];
  if (!m) {
    // the run's own last lines: a lane's, by its number, and the host's
    if ([line hasPrefix:@"lane "] || [line hasPrefix:@"host load "]) [self say:@"" line:line];
    return;
  }
  NSString *name = [line substringWithRange:[m rangeAtIndex:1]], *said = [line substringWithRange:[m rangeAtIndex:2]];
  // `[lane 2] emulator-5556:` names the device a lane of the pool leased: its row goes by that name from here
  if ([name hasPrefix:@"lane "] && [said hasSuffix:@":"] && ![said hasPrefix:@"pool"]) {
    NSString *device = [said substringToIndex:said.length - 1];
    if (_laneSaid[name]) {
      _laneSaid[device] = _laneSaid[name];
      [_laneSaid removeObjectForKey:name];
      _laneOrder[[_laneOrder indexOfObject:name]] = device;
      _laneWho[device] = _laneWho[name];
      _laneWho[device].stringValue = device;
    }
    name = device;
  }
  [self say:name line:[said stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet]];
}

/// A lane's newest line, beside its name; a line of the run's own stands whole.
- (void)say:(NSString *)name line:(NSString *)line {
  NSString *key = name.length ? name : line;
  NSTextField *said = _laneSaid[key];
  if (!said) {
    said = MVContentText(@"", MVStyleSub);
    [said setContentCompressionResistancePriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
    said.lineBreakMode = NSLineBreakByTruncatingMiddle;
    NSTextField *who = MVContentText(name, MVStyleBody);
    [who.widthAnchor constraintEqualToConstant:kLaneName].active = YES;
    who.lineBreakMode = NSLineBreakByTruncatingMiddle;
    NSStackView *row = [NSStackView stackViewWithViews:name.length ? @[who, said] : @[said]];
    row.spacing = 8;
    [_lanes addArrangedSubview:row];
    _laneSaid[key] = said;
    _laneWho[key] = who;
    [_laneOrder addObject:key];
  }
  said.stringValue = line;
  said.toolTip = line;
}

- (NSArray<NSString *> *)laneLines {
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  for (NSString *key in _laneOrder) [all addObject:[NSString stringWithFormat:@"%@ %@", key, _laneSaid[key].stringValue]];
  return all;
}

@end
