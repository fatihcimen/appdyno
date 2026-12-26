// A card's line of its last minute: each value as it came, a stutter marked where it fell, and a glow beneath it.
#import "Readings.h"

enum { kHistory = 60,
       kLongest = 600 };
static const double kGlowAlpha = 0.38;

@implementation MVSpark {
  double _values[kLongest];
  char _marks[kLongest];
  int _count;
  double _least, _room;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) _capacity = kHistory;
  return self;
}

- (void)setCapacity:(int)capacity {
  _capacity = MIN(capacity, kLongest);
}

- (void)add:(double)value {
  memmove(_values, _values + 1, sizeof(double) * (_capacity - 1));
  _values[_capacity - 1] = value;
  if (_count < _capacity) _count++;
  BOOL moved = NO;
  for (int i = 0; i < _capacity; i++) moved = moved || _values[i] > 0;
  if (!self.stays) self.hidden = !moved;
  self.needsDisplay = YES;
}

- (void)drawRect:(NSRect)dirty {
  double top = MAX(MAX(self.usual, _least), 1);
  for (int i = 0; i < _capacity; i++) top = MAX(top, _values[i] * (1 + _room));
  NSRect box = self.bounds;
  // a long line starts as wide as a short one: its room is not a reason to squeeze its first minute into a corner
  int span = self.fills ? MAX(_count, 2) : MAX(_count, MIN(_capacity, kHistory));
  double height = box.size.height - 3, step = box.size.width / (span - 1);
  double (^across)(int) = ^(int i) {
    return (i - (self->_capacity - span)) * step;
  };
  double (^level)(double) = ^(double v) {
    return 1.5 + v / top * height;
  };
  [MVRule(0.14) setStroke];
  NSBezierPath *base = [NSBezierPath bezierPath];
  base.lineWidth = 0.5;
  [base moveToPoint:NSMakePoint(0, 0.5)];
  [base lineToPoint:NSMakePoint(box.size.width, 0.5)];
  [base stroke];
  if (self.usual > 0) {
    NSBezierPath *usual = [NSBezierPath bezierPath];
    [usual moveToPoint:NSMakePoint(0, level(self.usual))];
    [usual lineToPoint:NSMakePoint(box.size.width, level(self.usual))];
    CGFloat dashes[] = {3, 3};
    [usual setLineDash:dashes count:2 phase:0];
    [usual stroke];
  }
  NSBezierPath *line = [NSBezierPath bezierPath];
  for (int i = _capacity - _count; i < _capacity; i++) {
    NSPoint p = NSMakePoint(across(i), level(_values[i]));
    if (line.isEmpty) [line moveToPoint:p];
    else [line lineToPoint:p];
  }
  NSColor *ink = self.color ?: MVAccent();
  if (self.glows && _count > 1) {
    NSBezierPath *under = [line copy];
    [under lineToPoint:NSMakePoint(across(_capacity - 1), 0)];
    [under lineToPoint:NSMakePoint(across(_capacity - _count), 0)];
    [under closePath];
    [[[NSGradient alloc] initWithStartingColor:[ink colorWithAlphaComponent:kGlowAlpha] endingColor:[ink colorWithAlphaComponent:0]] drawInBezierPath:under angle:-90];
  }
  [ink setStroke];
  line.lineWidth = self.glows ? 2 : 1.5;
  line.lineJoinStyle = NSLineJoinStyleRound;
  line.lineCapStyle = NSLineCapStyleRound;
  [line stroke];
  if (self.glows && _count) {
    NSPoint end = NSMakePoint(across(_capacity - 1), level(_values[_capacity - 1]));
    [ink setFill];
    [[NSBezierPath bezierPathWithOvalInRect:NSMakeRect(end.x - 5.5, end.y - 2.75, 5.5, 5.5)] fill];
  }
  // a stutter stands where it happened, in the second it happened
  [MVRed() setFill];
  for (int i = _capacity - _count; i < _capacity; i++)
    if (_marks[i]) NSRectFill(NSMakeRect(across(i) - 0.75, 0, 1.5, box.size.height));
}

- (void)mark {
  memmove(_marks, _marks + 1, _capacity - 1);
  _marks[_capacity - 1] = 1;
}

- (void)pass {
  memmove(_marks, _marks + 1, _capacity - 1);
  _marks[_capacity - 1] = 0;
}

@end

@implementation MVSpark (Scale)

- (double)least {
  return _least;
}

- (void)setLeast:(double)least {
  _least = least;
  self.needsDisplay = YES;
}

- (double)room {
  return _room;
}

- (void)setRoom:(double)room {
  _room = room;
  self.needsDisplay = YES;
}

- (void)clear {
  memset(_values, 0, sizeof _values);
  memset(_marks, 0, sizeof _marks);
  _count = 0;
  self.needsDisplay = YES;
}

@end
