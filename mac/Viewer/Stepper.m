// A list that ticks itself: what is done, what is now and what is later, on one line. It stands for the phone's steps and for
// Get Started alike, and it reads as a path to follow, not as a form to fill in.
#import "Place.h"
#import "Words.h"

static const double kRowHigh = 36, kMarkWide = 24, kRadius = 10, kLine = 2, kUnderWords = 8, kFailed = 18;
static const double kPulseSeconds = 1.4, kPulses = 3, kPulseGrows = 1.7, kPassedSeconds = 0.3;

@interface MVStepMark : NSView
@property(nonatomic, copy) NSString *state;
@property(nonatomic) NSUInteger number;
@property(nonatomic) BOOL joinsUp, joinsDown;
/// It has only now been done.
@property(nonatomic) BOOL passed;
@end

@implementation MVStepMark {
  CAShapeLayer *_pulse;
  NSProgressIndicator *_wheel;
  MVInk *_failed;
}

/// On the line of its title, at its top: a step with words under its title is a taller row.
- (NSRect)circle {
  return NSMakeRect(NSMidX(self.bounds) - kRadius, NSMaxY(self.bounds) - kRowHigh / 2 - kRadius, 2 * kRadius, 2 * kRadius);
}

- (void)drawJoints {
  [[MVQuietColor() colorWithAlphaComponent:0.5] setStroke];
  NSRect circle = self.circle;
  double x = NSMidX(self.bounds);
  NSBezierPath *line = [NSBezierPath bezierPath];
  line.lineWidth = kLine;
  if (self.joinsUp) {
    [line moveToPoint:NSMakePoint(x, NSMaxY(circle) + 3)];
    [line lineToPoint:NSMakePoint(x, NSMaxY(self.bounds))];
  }
  if (self.joinsDown) {
    [line moveToPoint:NSMakePoint(x, NSMinY(self.bounds))];
    [line lineToPoint:NSMakePoint(x, NSMinY(circle) - 3)];
  }
  [line stroke];
}

/// A step under way has the system's wheel in its circle's place, and one that failed the mark every failure has.
- (void)setState:(NSString *)state {
  _state = [state copy];
  if ([state isEqual:@"failed"] && !_failed) {
    _failed = [[MVInk alloc] initWithSymbol:@"xmark.octagon.fill" color:MVRed() size:kFailed];
    [self addSubview:_failed];
  }
  if (![state isEqual:@"runs"] || _wheel) return;
  _wheel = [NSProgressIndicator new];
  _wheel.style = NSProgressIndicatorStyleSpinning;
  _wheel.controlSize = NSControlSizeSmall;
  _wheel.accessibilityElement = NO;
  [self addSubview:_wheel];
  [_wheel startAnimation:nil];
}

- (void)drawRect:(NSRect)dirty {
  [self drawJoints];
  NSRect circle = self.circle;
  if (_wheel || _failed) return;
  if ([self.state isEqual:@"done"]) {
    [MVFillFor(MVGreen()) setFill];
    [[NSBezierPath bezierPathWithOvalInRect:circle] fill];
    NSBezierPath *tick = [NSBezierPath bezierPath];
    NSPoint at = NSMakePoint(NSMidX(circle), NSMidY(circle));
    [tick moveToPoint:NSMakePoint(at.x - 5, at.y)];
    [tick lineToPoint:NSMakePoint(at.x - 1.5, at.y - 4)];
    [tick lineToPoint:NSMakePoint(at.x + 5.5, at.y + 4)];
    tick.lineWidth = 2;
    tick.lineCapStyle = NSLineCapStyleRound;
    tick.lineJoinStyle = NSLineJoinStyleRound;
    [NSColor.whiteColor setStroke];
    [tick stroke];
  } else if ([self.state isEqual:@"now"]) {
    NSBezierPath *ring = [NSBezierPath bezierPathWithOvalInRect:NSInsetRect(circle, 1, 1)];
    ring.lineWidth = kLine;
    [MVAccent() setStroke];
    [ring stroke];
    [MVAccent() setFill];
    [[NSBezierPath bezierPathWithOvalInRect:NSInsetRect(circle, 6, 6)] fill];
  } else {
    // a step to come has the same circle as the others, its outline quiet and its number in it: the marks stand as one column
    NSBezierPath *ring = [NSBezierPath bezierPathWithOvalInRect:NSInsetRect(circle, 1, 1)];
    ring.lineWidth = kLine * 0.75;
    [[MVQuietColor() colorWithAlphaComponent:0.5] setStroke];
    [ring stroke];
    NSString *number = [NSString stringWithFormat:@"%lu", (unsigned long)self.number];
    NSDictionary *look = @{NSFontAttributeName: [NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightMedium], NSForegroundColorAttributeName: MVQuietColor()};
    NSSize size = [number sizeWithAttributes:look];
    [number drawAtPoint:NSMakePoint(NSMidX(circle) - size.width / 2, NSMidY(circle) - size.height / 2) withAttributes:look];
  }
}

/// Only when a step changes, and only for a few beats: nothing moves at rest.
- (void)ring:(NSColor *)color seconds:(double)seconds beats:(double)beats {
  if (!MVMoves() || _pulse) return;
  self.wantsLayer = YES;
  _pulse = [CAShapeLayer layer];
  CGPathRef path = CGPathCreateWithEllipseInRect(CGRectMake(0, 0, 2 * kRadius, 2 * kRadius), NULL);
  _pulse.path = path;
  CGPathRelease(path);
  _pulse.bounds = CGRectMake(0, 0, 2 * kRadius, 2 * kRadius);
  _pulse.position = CGPointMake(NSMidX(self.circle), NSMidY(self.circle));
  _pulse.fillColor = NSColor.clearColor.CGColor;
  _pulse.strokeColor = MVColorIn(self, color).CGColor;
  _pulse.lineWidth = kLine;
  _pulse.opacity = 0;
  [self.layer addSublayer:_pulse];
  CABasicAnimation *grow = [CABasicAnimation animationWithKeyPath:@"transform.scale"];
  grow.fromValue = @1;
  grow.toValue = @(kPulseGrows);
  CABasicAnimation *fade = [CABasicAnimation animationWithKeyPath:@"opacity"];
  fade.fromValue = @0.8;
  fade.toValue = @0;
  CAAnimationGroup *beat = [CAAnimationGroup animation];
  beat.animations = @[grow, fade];
  beat.duration = seconds;
  beat.repeatCount = beats;
  beat.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
  [_pulse addAnimation:beat forKey:@"pulse"];
}

/// What it draws, in words for a person who hears the window: the step's title is the text beside it.
- (BOOL)isAccessibilityElement {
  return YES;
}

- (NSAccessibilityRole)accessibilityRole {
  return NSAccessibilityStaticTextRole;
}

- (id)accessibilityValue {
  if ([self.state isEqual:@"done"]) return MVWord(@"Done");
  if ([self.state isEqual:@"runs"]) return MVWord(@"Under way…");
  if ([self.state isEqual:@"failed"]) return MVWord(@"Failed");
  return [self.state isEqual:@"now"] ? MVWord(@"Current step") : MVWord(@"Not yet");
}

- (void)layout {
  [super layout];
  _wheel.frame = NSInsetRect(self.circle, 2, 2);
  _failed.frame = NSInsetRect(self.circle, -2, -2);
  // a row grows under its title after the first look: the ring stays on its circle
  _pulse.position = CGPointMake(NSMidX(self.circle), NSMidY(self.circle));
  if ([self.state isEqual:@"now"]) [self ring:MVAccent() seconds:kPulseSeconds beats:kPulses];
  else if (self.passed) [self ring:MVGreen() seconds:kPassedSeconds beats:1];
}

@end

@implementation MVStepper {
  NSString *_drawn;
  NSString *_now;
  NSDictionary<NSString *, NSString *> *_was;
}

- (void)showItems:(NSArray<NSDictionary *> *)items {
  NSMutableArray<NSString *> *key = [NSMutableArray array];
  for (NSDictionary *item in items) [key addObject:[NSString stringWithFormat:@"%@=%@=%@=%@=%p=%p", item[@"title"], item[@"state"], item[@"detail"] ?: @"", item[@"wrong"] ?: @"", (void *)item[@"below"], (void *)item[@"end"]]];
  NSString *drawn = [key componentsJoinedByString:@"|"];
  // a look at a phone that changed nothing changes nothing, a pulse least of all
  if ([drawn isEqual:_drawn]) return;
  _drawn = drawn;
  NSDictionary<NSString *, NSString *> *was = _was;
  _was = [NSDictionary dictionaryWithObjects:[items valueForKey:@"state"] forKeys:[items valueForKey:@"title"]];
  for (NSView *view in self.arrangedSubviews) [view removeFromSuperview];
  [items enumerateObjectsUsingBlock:^(NSDictionary *item, NSUInteger at, __unused BOOL *stop) {
    MVStepMark *mark = [MVStepMark new];
    mark.state = item[@"state"];
    mark.number = at + 1;
    // what a window opens on is old news: only a step seen undone can be seen to pass
    mark.passed = [item[@"state"] isEqual:@"done"] && was[item[@"title"]] && ![was[item[@"title"]] isEqual:@"done"];
    mark.joinsUp = at > 0;
    mark.joinsDown = at + 1 < items.count;
    [mark.widthAnchor constraintEqualToConstant:kMarkWide].active = YES;
    [mark.heightAnchor constraintGreaterThanOrEqualToConstant:kRowHigh].active = YES;
    BOOL now = [@[@"now", @"runs", @"failed"] containsObject:item[@"state"]], later = [item[@"state"] isEqual:@"later"];
    NSTextField *words = MVParagraph(item[@"title"], now ? MVStyleStrong : MVStyleBody);
    if (later) words.textColor = MVQuietColor();
    NSStackView *line = [NSStackView stackViewWithViews:@[mark, [self wordsOf:item title:words]]];
    line.spacing = 8;
    line.alignment = NSLayoutAttributeTop;
    line.distribution = NSStackViewDistributionFill;
    // the line that joins the marks runs the row's whole height
    [mark.heightAnchor constraintEqualToAnchor:line.heightAnchor].active = YES;
    NSView *row = MVPlaceRow(line, item[@"end"] ? @[item[@"end"]] : @[]);
    // A column of actions can be taller than the text. Keep the marker
    // aligned to the title and its connecting line continuous across rows.
    [line.heightAnchor constraintEqualToAnchor:row.heightAnchor].active = YES;
    [self addArrangedSubview:row];
    [row.widthAnchor constraintEqualToAnchor:self.widthAnchor].active = YES;
  }];
}

/// A line under a title, which wraps: said where it is made, so an app's name in it stays as it came.
static void addLine(NSStackView *words, NSString *line, NSColor *_Nullable ink) {
  if (!line.length) return;
  NSTextField *said = MVParagraph(@"", MVStyleNote);
  MVHoldContent(said);
  said.stringValue = line;
  if (ink) said.textColor = ink;
  [words addArrangedSubview:said];
  [said.widthAnchor constraintEqualToAnchor:words.widthAnchor].active = YES;
}

/// A title on the line of its mark, and what an item says under it: why it was not done, its `detail`, and its `below`, a
/// view.
- (NSView *)wordsOf:(NSDictionary *)item title:(NSTextField *)title {
  NSStackView *words = [NSStackView stackViewWithViews:@[title]];
  words.orientation = NSUserInterfaceLayoutOrientationVertical;
  words.alignment = NSLayoutAttributeLeading;
  words.spacing = 4;
  CGFloat inset = (kRowHigh - title.fittingSize.height) / 2;
  words.edgeInsets = NSEdgeInsetsMake(inset, 0, inset, 0);
  // it takes the row's width beside the mark, for the title and what is under it to wrap there
  [words setHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationHorizontal];
  [title.widthAnchor constraintEqualToAnchor:words.widthAnchor].active = YES;
  addLine(words, item[@"wrong"], MVRed());
  addLine(words, item[@"detail"], nil);
  NSView *below = item[@"below"];
  if (!below) return words;
  [words addArrangedSubview:below];
  [words setCustomSpacing:kUnderWords afterView:words.arrangedSubviews[words.arrangedSubviews.count - 2]];
  [below.widthAnchor constraintEqualToAnchor:words.widthAnchor].active = YES;
  return words;
}

@end

MVStepper *MVNewStepper(void) {
  MVStepper *stepper = [MVStepper new];
  stepper.orientation = NSUserInterfaceLayoutOrientationVertical;
  stepper.alignment = NSLayoutAttributeLeading;
  stepper.spacing = 0;
  return stepper;
}
