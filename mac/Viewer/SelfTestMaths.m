// The arithmetic a window rests on, checked with no device and no window: a turned picture's corners, a point of the
// view as the device's, a Mac key as the device's, the stream's counts, and how a time is judged.
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestTime.h"
#import <Carbon/Carbon.h>

/// Where the surface's corner that upright has at its top left comes to in the picture's parent.
static NSPoint uprightTopLeft(int turns, CGSize parent) {
  CALayer *root = [CALayer layer];
  root.frame = CGRectMake(0, 0, parent.width, parent.height);
  CALayer *picture = [CALayer layer];
  [root addSublayer:picture];
  MVLayoutTurned(picture, parent, turns);
  CGSize b = picture.bounds.size;
  // in layer coordinates, y up: what is a turned surface's corner, as a sideways picture has it
  CGPoint corner[4] = {{0, b.height}, {b.width, b.height}, {b.width, 0}, {0, 0}};
  return [root convertPoint:corner[turns] fromLayer:picture];
}

void MVCheckTurns(void) {
  // a guest turned once draws its top left at the surface's top right: a turn stands that at the picture's
  CGSize wide = {200, 100};
  NSPoint a = uprightTopLeft(1, wide);
  MVCheck(@"turns: one, the corner comes to the top left", fabs(a.x) < 1e-6 && fabs(a.y - 100) < 1e-6, NSStringFromPoint(a));
  NSPoint b = uprightTopLeft(3, wide);
  MVCheck(@"turns: three, the corner comes to the top left", fabs(b.x) < 1e-6 && fabs(b.y - 100) < 1e-6, NSStringFromPoint(b));
  CGSize tall = {100, 200};
  NSPoint c = uprightTopLeft(2, tall);
  MVCheck(@"turns: two, the corner comes to the top left", fabs(c.x) < 1e-6 && fabs(c.y - 200) < 1e-6, NSStringFromPoint(c));
  NSPoint d = uprightTopLeft(0, tall);
  MVCheck(@"turns: none, it stays", fabs(d.x) < 1e-6 && fabs(d.y - 200) < 1e-6, NSStringFromPoint(d));
}

void MVCheckInputMaths(void) {
  double x, y;
  CGSize device = {1080, 2400};
  BOOL inside = MVNormalize(NSMakePoint(135, 300), NSMakeSize(270, 600), device, &x, &y);
  MVCheck(@"map: the middle is the middle", inside && fabs(x - 0.5) < 1e-6 && fabs(y - 0.5) < 1e-6, nil);
  MVNormalize(NSMakePoint(0, 600), NSMakeSize(270, 600), device, &x, &y);
  MVCheck(@"map: the view's top left is the device's", fabs(x) < 1e-6 && fabs(y) < 1e-6, nil);
  // a picture narrower than the view: the bars at its sides are no part of the device
  BOOL bar = MVNormalize(NSMakePoint(10, 300), NSMakeSize(600, 600), device, &x, &y);
  MVCheck(@"map: nothing outside the picture", !bar, nil);
  inside = MVNormalize(NSMakePoint(300, 300), NSMakeSize(600, 600), device, &x, &y);
  MVCheck(@"map: inside a picture with bars", inside && fabs(x - 0.5) < 1e-6, nil);
  MVCheck(@"map: no picture yet is no touch", !MVNormalize(NSMakePoint(1, 1), NSMakeSize(10, 10), CGSizeZero, &x, &y), nil);
  MVCheck(@"keys: return, delete, arrows", MVUsageOfKeyCode(kVK_Return) == 0x28 && MVUsageOfKeyCode(kVK_Delete) == 0x2a && MVUsageOfKeyCode(kVK_UpArrow) == 0x52 && MVUsageOfKeyCode(kVK_ANSI_A) == 0, nil);
  MVCheck(@"keys: typed text", MVIsTypedText(@"a", 0) && MVIsTypedText(@"ş", 0) && !MVIsTypedText(@"a", NSEventModifierFlagCommand) && !MVIsTypedText(@"\r", 0) && !MVIsTypedText(@"", 0), nil);
}

void MVCheckStats(void) {
  MVCheckLeastMs();
  MVStats *stats = [MVStats new];
  for (int i = 1; i <= 100; i++) [stats arrived:1000 captureMs:i];
  [stats dropped:2];
  NSDictionary *r = stats.report;
  MVCheck(@"stats: counts and percentiles", [r[@"arrived"] intValue] == 100 && [r[@"dropped"] intValue] == 2 && [r[@"captureP50"] doubleValue] == 51 && [r[@"captureP95"] doubleValue] == 96 && [r[@"decodeP50"] doubleValue] == -1, r.description);
  MVCheck(@"stats: start anew", [stats.report[@"arrived"] intValue] == 0, nil);
  MVCheck(@"stats: what it costs", [r[@"rssMb"] doubleValue] > 0 && [r[@"footprintMb"] doubleValue] > 0 && [r[@"fds"] intValue] > 0, nil);
  for (int i = 0; i < 10000; i++) [stats arrived:1 captureMs:i];
  MVCheck(@"stats: bounded", [stats.report[@"arrived"] intValue] == 10000, nil);
}
