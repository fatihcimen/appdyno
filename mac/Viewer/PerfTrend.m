// The cards of live readings, in the Performance pane and beside a window's device: a figure, its last minute on a chart with a scale, how it stands in words,
// and what it cannot say, in a person's words. Each lays them out and feeds them.
#import "Place.h"
#import "Readings.h"
#import "Words.h"

enum { kSeconds = 60 };
static const double kChartHeight = 34, kPaneWide = 264, kNoteTakes = 20, kFigure = 20;

/// What a line of readings shows, in the order it stands: what it means to a person, and the scale it is drawn on.
typedef struct {
  const char *field, *title, *unit, *about;
  double least, room;
} MVTrendRow;

/// By the colour each has everywhere: the pane's three first.
static const MVTrendRow kTrends[] = {
    {"fps", "Frame rate", "fps", "Frames each second: 60 is smooth on a 60 Hz screen; Still means no motion", 60, 0},
    {"cpuPercent", "CPU", "%", "Share of one core the app uses. Under 60% is good; over 90% slows the app", 100, 0},
    {"memoryMb", "Memory", "MB", "Memory the app holds now. A line that only climbs as steps repeat is a leak", 0, 0.25},
    {"jankyFrames", "Jank", "frames", "Frames that came late each second. More than 3 is poor", 4, 0},
    {"frozenFrames", "Frozen", "frames", "Frames that took longer than 700 ms. A person sees each as a freeze", 1, 0},
    {"networkInKbps", "Network", "kbit/s", "What the app receives each second", 0, 0.25},
};

/// What a source says of a reading it has not, as a person reads it: the words of a tool's own parts are not theirs.
static NSString *const kReasons[][2] = {
    {@"This app runs without the frame probe", @"Its frame rate shows after Measure Scroll, which restarts the app to count its frames."},
    {@"Counting begins", @"Counting starts with the next second."},
    {@"Another measure began counting the frames again", @"Another measure started counting its frames again."},
    {@"Too slow to read each second here", @"This device is too slow to read it each second."},
};

@implementation MVTrend
@end

/// A figure and its minute. What it cannot say stands in the same card, whole in as many lines as
/// it takes: two cut the frame rate's in Turkish after "Ölç'ten sonra", its last word lost.
static MVTrend *trendOf(const MVTrendRow *row, NSInteger hue, CGFloat wide) {
  MVTrend *trend = [MVTrend new];
  trend.field = @(row->field);
  trend.unit = @(row->unit);
  trend.now = MVText(@"–", MVStyleBody);
  trend.now.font = MVRoundedFont(kFigure, NSFontWeightSemibold);
  trend.now.alignment = NSTextAlignmentRight;
  trend.dot = MVHue(hue);
  MVInk *dot = [[MVInk alloc] initWithSymbol:@"circle.fill" color:trend.dot size:8];
  trend.title = MVText(@(row->title), MVStyleCallout);
  NSStackView *name = [NSStackView stackViewWithViews:@[dot, trend.title]];
  name.spacing = 6;
  NSView *top = MVPlaceRow(name, @[trend.now]);
  trend.line = [MVSpark new];
  trend.line.capacity = kSeconds;
  trend.line.stays = YES;
  trend.line.fills = YES;
  trend.line.glows = YES;
  trend.line.color = trend.dot;
  trend.line.least = row->least;
  trend.line.room = row->room;
  [trend.line.heightAnchor constraintEqualToConstant:kChartHeight].active = YES;
  // how it stands, in words and a symbol, and its minute summed up: a chart alone says neither
  trend.seen = [NSMutableArray array];
  trend.mark = [[MVInk alloc] initWithSymbol:@"circle" color:MVQuietColor() size:11];
  trend.state = MVText(@"", MVStyleSub);
  trend.minute = MVText(@"", MVStyleSub);
  // its figures as even as the reading's over it, as they change each second
  trend.minute.font = [NSFont monospacedDigitSystemFontOfSize:trend.minute.font.pointSize weight:NSFontWeightRegular];
  MVHoldContent(trend.minute);
  NSStackView *judged = [NSStackView stackViewWithViews:@[trend.mark, trend.state, trend.minute]];
  judged.spacing = 4;
  [judged setCustomSpacing:8 afterView:trend.state];
  judged.hidden = YES;
  trend.judged = judged;
  trend.why = MVWrappedText(@"", MVStyleSub);
  trend.why.maximumNumberOfLines = 0;
  trend.why.preferredMaxLayoutWidth = wide - kNoteTakes;
  MVInk *note = [[MVInk alloc] initWithSymbol:@"info.circle" color:MVQuietColor() size:11];
  NSStackView *reason = [NSStackView stackViewWithViews:@[note, trend.why]];
  reason.spacing = 6;
  reason.alignment = NSLayoutAttributeTop;
  reason.hidden = YES;
  trend.reason = reason;
  trend.body = MVPlaceColumn(@[top, trend.line, judged, reason], 4);
  trend.about = MVWord(@(row->about));
  return trend;
}

MVTrend *MVTrendOf(NSString *field, CGFloat wide) {
  for (size_t i = 0; i < sizeof kTrends / sizeof kTrends[0]; i++)
    if ([field isEqual:@(kTrends[i].field)]) return trendOf(&kTrends[i], (NSInteger)i, wide);
  return nil;
}

NSArray<NSString *> *MVTrendFields(void) {
  return @[@"fps", @"jankyFrames", @"frozenFrames", @"cpuPercent", @"memoryMb", @"networkInKbps"];
}

NSArray<MVTrend *> *MVTrends(void) {
  NSMutableArray<MVTrend *> *trends = [NSMutableArray array];
  for (NSString *field in @[@"fps", @"cpuPercent", @"memoryMb"]) {
    MVTrend *trend = MVTrendOf(field, kPaneWide);
    trend.view = MVCard(trend.body, 10);
    trend.view.toolTip = trend.about;
    [trends addObject:trend];
  }
  return trends;
}

NSString *MVReasonOf(NSDictionary *sample, NSString *field) {
  NSString *why = sample[@"absent"][field];
  if (![why isKindOfClass:NSString.class] || !why.length) return @"";
  if ([sample[@"app"] length]) why = [why stringByReplacingOccurrencesOfString:sample[@"app"] withString:@"This app"];
  why = [[why substringToIndex:1].uppercaseString stringByAppendingString:[why substringFromIndex:1]];
  for (size_t i = 0; i < sizeof kReasons / sizeof kReasons[0]; i++)
    if ([why isEqual:kReasons[i][0]]) return kReasons[i][1];
  return why;
}

/// A figure with no unit, as the minute's low and high are said.
static NSString *figureOf(double v) {
  return v >= 100 || v == round(v) ? [NSString stringWithFormat:@"%.0f", v] : MVDecimal(v);
}

void MVJudge(MVTrend *trend, double value, NSDictionary *sample) {
  [trend.seen addObject:@(value)];
  if (trend.seen.count > kSeconds) [trend.seen removeObjectAtIndex:0];
  MVLiveState state = [trend.field isEqual:@"fps"] ? MVFramesState(sample) : MVStateOf(trend.field, value);
  NSString *symbol = MVLiveSymbol(state);
  trend.mark.hidden = trend.state.hidden = !symbol;
  if (symbol) [trend.mark paint:symbol color:MVLiveColor(state)];
  trend.state.stringValue = MVLiveWords(state);
  trend.state.textColor = MVLiveColor(state);
  NSNumber *low = [trend.seen valueForKeyPath:@"@min.self"], *high = [trend.seen valueForKeyPath:@"@max.self"];
  // frames are drawn only while something moves: a still second's 0 in the average read as a slow app
  NSArray<NSNumber *> *moved = [trend.field isEqual:@"fps"] ? [trend.seen filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"self > 0"]] : trend.seen;
  // added here: a collection's own average throws at a number past the size its decimals hold, and stopped the app
  double sum = 0;
  for (NSNumber *one in moved) sum += one.doubleValue;
  NSString *mean = moved.count ? MVReadingWords(round(sum / moved.count * 10) / 10, trend.unit) : @"";
  NSArray *figures = @[figureOf(low.doubleValue), figureOf(high.doubleValue), mean];
  trend.minute.stringValue = trend.seen.count < 2             ? @""
                             : !moved.count                   ? MVWord(@"Last minute: still")
                             : moved.count < trend.seen.count ? MVFormat(@"Last minute: %@–%@, average %@ while something moved", figures)
                                                              : MVFormat(@"Last minute: %@–%@, average %@", figures);
  trend.judged.hidden = !symbol && trend.seen.count < 2;
}

void MVClearTrend(MVTrend *trend) {
  [trend.line clear];
  [trend.seen removeAllObjects];
  trend.judged.hidden = YES;
}
