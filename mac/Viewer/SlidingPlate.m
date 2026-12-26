// A plate that slides under the one chosen of a few. It takes no click: what stands on it does.
#import "SlidingPlate.h"
#import "Style.h"

static const double kSlides = 0.18;

@implementation MVSlidingPlate {
  NSColor * (^_fill)(BOOL);
}

- (instancetype)initWithFill:(NSColor * (^)(BOOL))fill round:(CGFloat)round {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _fill = [fill copy];
    self.wantsLayer = YES;
    self.layer.cornerRadius = round;
    self.layer.cornerCurve = kCACornerCurveContinuous;
  }
  return self;
}

- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVColorIn(self, _fill(MVIsDark(self.effectiveAppearance))).CGColor;
}

- (NSView *)hitTest:(NSPoint)point {
  return nil;
}

- (void)slideTo:(NSRect)now {
  NSRect was = self.frame;
  if (NSEqualRects(was, now) || NSIsEmptyRect(now)) return;
  self.frame = now;
  if (NSIsEmptyRect(was) || !self.window || !MVMoves()) return;
  for (NSString *path in @[@"position", @"bounds"]) {
    CABasicAnimation *move = [CABasicAnimation animationWithKeyPath:path];
    CGPoint anchor = self.layer.anchorPoint;
    NSPoint from = NSMakePoint(NSMinX(was) + anchor.x * NSWidth(was), NSMinY(was) + anchor.y * NSHeight(was));
    move.fromValue = [path isEqual:@"position"] ? [NSValue valueWithPoint:from] : [NSValue valueWithRect:NSMakeRect(0, 0, NSWidth(was), NSHeight(was))];
    move.duration = kSlides;
    move.timingFunction = MVSettles();
    [self.layer addAnimation:move forKey:path];
  }
}

@end
