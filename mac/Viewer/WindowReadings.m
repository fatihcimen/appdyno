// What a window shows of its device's numbers: the readings, a measure under way and its result, the picture's rate.
#import "WindowParts.h"

/// Seconds running a picture moves before the capsule says its rate.
static const int kMovingSeconds = 3;

@implementation MVWindow (Readings)

- (void)showPerf:(NSDictionary *)message {
  if (_hudding) [_hud show:message];
  [_inspector.perf show:message];
}

- (void)showMeasure:(NSDictionary *)message {
  if (!self.inspecting) [self showPane:MVPanePerf];
  if (![message[@"op"] isEqual:@"measured"]) {
    [_inspector.perf showMeasuring:message[@"line"] ?: @""];
    [self sayMeasuring:message[@"line"] ?: @""];
    return;
  }
  [_inspector.perf showMeasured:message];
  [self sayMeasuring:nil];
}

- (void)showStats:(NSDictionary *)stats {
  double shown = [stats[@"shown"] doubleValue];
  [_hud setPictureRate:shown];
  [_inspector.perf setPictureRate:shown];
  [_inspector showStats:stats];
  // the capsule says a rate once the picture has moved a few seconds running: a clock's tick on a still screen widened it
  // for a second and narrowed it again, and the bar was laid out anew each time, 10 to 20 ms of a still second
  _moving = shown > 0 ? _moving + 1 : 0;
  double rate = _moving >= kMovingSeconds ? shown : 0;
  if (_line.rate == rate) return;
  _line.rate = rate;
  [self showState];
}

/// The capsule's words for what a measure says it is at, and how far that is where it counts: `scroll round 3 of 5`.
- (void)sayMeasuring:(nullable NSString *)line {
  double part;
  _line.measuring = MVMeasuringWords(line, &part);
  _line.progress = MAX(part, 0);
  [self showState];
}

@end

NSString *_Nullable MVMeasuringWords(NSString *_Nullable line, double *part) {
  *part = -1;
  if (!line.length) return nil;
  NSRegularExpression *count = [NSRegularExpression regularExpressionWithPattern:@"(\\d+) of (\\d+)" options:0 error:NULL];
  NSTextCheckingResult *found = [count firstMatchInString:line options:0 range:NSMakeRange(0, line.length)];
  if (!found) return line;
  double of = [line substringWithRange:[found rangeAtIndex:2]].doubleValue;
  if (of > 0) *part = [line substringWithRange:[found rangeAtIndex:1]].doubleValue / of;
  // a line that says it measures already is not said so twice
  return [line hasPrefix:@"Measuring "] ? line : [@"Measuring " stringByAppendingString:line];
}
