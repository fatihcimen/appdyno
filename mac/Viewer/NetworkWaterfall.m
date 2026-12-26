// How a request's time was spent, on its card in the Network pane: a row for each phase the session measured, its name,
// its bar where it began and as long as it took, and its time. A phase the session had none of has no row: a
// connection that was there already shows the wait and what came, and nothing of a connection made.
#import "Choices.h"
#import "Network.h"
#import "NetworkCard.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kBarHigh = 5, kBarRound = 2.5, kGap = 8, kLeast = 3;

static NSDictionary *nameInk(void) {
  return @{NSFontAttributeName: MVPaneFont(11, NSFontWeightMedium), NSForegroundColorAttributeName: MVQuietColor()};
}

static NSDictionary *timeInk(void) {
  return @{NSFontAttributeName: MVPaneDigits(11, NSFontWeightRegular), NSForegroundColorAttributeName: MVInkColor()};
}

/// A row: its words in the middle of it, at the text size chosen.
static CGFloat rowHigh(void) {
  return ceil(20 * MVPaneTextScale());
}

/// A time as a person reads it beside its name, its figure and unit kept on one line.
static NSString *took(double ms) {
  return [MVNetworkTook(ms) stringByReplacingOccurrencesOfString:@" " withString:@"\u00A0"];
}

@implementation MVWaterfall {
  /// Each row: its name, its time, where it began, and its key in the session's words.
  NSArray<NSArray *> *_rows;
  double _whole;
  BOOL _cache;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _rows = @[];
    [self setContentHuggingPriority:NSLayoutPriorityRequired forOrientation:NSLayoutConstraintOrientationVertical];
  }
  return self;
}

- (BOOL)isFlipped {
  return YES;
}

/// One after another, as the session measured them; a handshake that took no longer than its connection was made within
/// it, as the session and a HAR both count one, and stands at its end.
- (void)showTimings:(NSDictionary *)timings {
  _cache = [timings[@"cache"] boolValue];
  NSMutableArray<NSArray *> *rows = [NSMutableArray array];
  double at = 0, connect = -1;
  for (NSArray *phase in timings && !_cache ? MVNetworkPhases(timings) : @[]) {
    double ms = [phase[1] doubleValue];
    BOOL within = [phase[2] isEqual:@"tls"] && connect >= ms;
    [rows addObject:@[phase[0], phase[1], @(within ? at - ms : at), phase[2]]];
    if (!within) at += ms;
    if ([phase[2] isEqual:@"connect"]) connect = ms;
  }
  _rows = rows;
  _whole = at;
  self.toolTip = timings ? [NSString stringWithFormat:@"%@\n%@", MVNetworkConnection(timings), MVNetworkMeasured(timings)] : nil;
  [self invalidateIntrinsicContentSize];
  self.needsDisplay = YES;
}

- (BOOL)shown {
  return _cache || _rows.count;
}

- (NSString *)said {
  if (_cache) return MVWord(@"From the cache");
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  for (NSArray *row in _rows) [parts addObject:[NSString stringWithFormat:@"%@\u00A0%@", row[0], took([row[1] doubleValue])]];
  return [parts componentsJoinedByString:@"  "];
}

- (NSArray<NSArray<NSNumber *> *> *)spans {
  NSMutableArray *spans = [NSMutableArray array];
  double whole = MAX(_whole, 1);
  for (NSArray *row in _rows) [spans addObject:@[@([row[2] doubleValue] / whole), @([row[1] doubleValue] / whole)]];
  return spans;
}

- (NSSize)intrinsicContentSize {
  return NSMakeSize(NSViewNoIntrinsicMetric, _cache ? rowHigh() : _rows.count * rowHigh());
}

- (void)drawRect:(NSRect)dirty {
  if (_cache) {
    [MVWord(@"From the cache") drawAtPoint:NSMakePoint(0, 2) withAttributes:@{NSFontAttributeName: MVPaneFont(11, NSFontWeightRegular), NSForegroundColorAttributeName: MVQuietColor()}];
    return;
  }
  CGFloat names = 0, times = 0;
  for (NSArray *row in _rows) {
    names = MAX(names, [row[0] sizeWithAttributes:nameInk()].width);
    times = MAX(times, [took([row[1] doubleValue]) sizeWithAttributes:timeInk()].width);
  }
  CGFloat from = ceil(names) + kGap, room = MAX(NSWidth(self.bounds) - from - ceil(times) - kGap, 1);
  double whole = MAX(_whole, 1);
  CGFloat high = rowHigh(), inset = floor((high - MVLineHeight(MVPaneFont(11, NSFontWeightMedium))) / 2);
  [_rows enumerateObjectsUsingBlock:^(NSArray *row, NSUInteger i, __unused BOOL *stop) {
    CGFloat y = i * high, middle = y + (high - kBarHigh) / 2;
    [row[0] drawAtPoint:NSMakePoint(0, y + inset) withAttributes:nameInk()];
    NSString *time = took([row[1] doubleValue]);
    [time drawAtPoint:NSMakePoint(NSWidth(self.bounds) - [time sizeWithAttributes:timeInk()].width, y + inset) withAttributes:timeInk()];
    // the whole of the request faintly under each row, so that where a phase stands reads at a glance
    [[MVQuietColor() colorWithAlphaComponent:0.12] setFill];
    [[NSBezierPath bezierPathWithRoundedRect:NSMakeRect(from, middle, room, kBarHigh) xRadius:kBarRound yRadius:kBarRound] fill];
    NSString *key = row[3];
    BOOL wait = [key isEqual:@"wait"], heavy = [key isEqual:@"connect"] || [key isEqual:@"tls"];
    [(wait ? MVAccent() : [MVQuietColor() colorWithAlphaComponent:heavy ? 0.6 : 0.35]) setFill];
    CGFloat x = MIN(from + [row[2] doubleValue] / whole * room, from + room - kLeast);
    CGFloat wide = MIN(MAX([row[1] doubleValue] / whole * room, kLeast), from + room - x);
    [[NSBezierPath bezierPathWithRoundedRect:NSMakeRect(x, middle, wide, kBarHigh) xRadius:kBarRound yRadius:kBarRound] fill];
  }];
}

- (BOOL)isAccessibilityElement {
  return YES;
}

- (NSAccessibilityRole)accessibilityRole {
  return NSAccessibilityStaticTextRole;
}

- (NSString *)accessibilityLabel {
  return self.said;
}

@end
