// A window's colours as its look turns while it shows, as a Mac turns to dark at dusk: the ring around its device and
// its Inspector's chosen tab are layers, which keep the colour they were given, so each is given it again.
#import "InspectorParts.h"
#import "SelfTest.h"
#import "SelfTestAgent.h"
#import "SelfTestFinish.h"
#import "Window.h"
#import <QuartzCore/QuartzCore.h>

/// Whether a layer's colour is `color` as it is in the look named.
static BOOL isIn(CGColorRef layer, NSColor *color, NSAppearanceName look) {
  __block BOOL same = NO;
  [[NSAppearance appearanceNamed:look] performAsCurrentDrawingAppearance:^{
    same = layer && CGColorEqualToColor(layer, color.CGColor);
  }];
  return same;
}

/// How far a colour stands out on black, as WCAG counts it.
static double onBlack(CGColorRef color) {
  const CGFloat *parts = CGColorGetComponents(color);
  double light = 0, share[] = {0.2126, 0.7152, 0.0722};
  for (int at = 0; at < 3; at++) light += share[at] * (parts[at] <= 0.04045 ? parts[at] / 12.92 : pow((parts[at] + 0.055) / 1.055, 2.4));
  return (light + 0.05) / 0.05;
}

/// The ring stands on the body's black, in whichever look the window is, and none of it on the app's own picture: a brown
/// thread there called for a person in light.
static void checkRingOnBody(MVWindow *window, CAShapeLayer *ring) {
  NSView *frame = [window valueForKey:@"_frame"];
  NSMutableArray<NSString *> *faint = [NSMutableArray array];
  NSDictionary<NSString *, NSColor * (^)(void)> *edges = @{@"driven": ^{return MVAgent();
}
,
    @"yours" : ^{ return MVAccent(); },
               @"asked" : ^{ return MVOrange(); },
                          @"recorded" : ^{ return MVRed(); }
}
;
double least = INFINITY;
for (NSAppearanceName look in @[NSAppearanceNameAqua, NSAppearanceNameDarkAqua])
  for (NSNumber *strong in @[@NO, @YES]) {
    MVTestStrongContrast(strong.boolValue);
    window.nsWindow.appearance = [NSAppearance appearanceNamed:look];
    for (NSString *edge in edges) {
      [(MVFrameView *)frame setEdge:edges[edge]()];
      double out = onBlack(ring.strokeColor);
      least = MIN(least, out);
      if (out < 4.5) [faint addObject:[NSString stringWithFormat:@"%@ in %@%@ %.1f", edge, look, strong.boolValue ? @", more contrast" : @"", out]];
    }
  }
MVTestStrongContrast(-1);
MVCheck(@"look: the ring reads on a device's black body in each look, with more contrast too", !faint.count, faint.count ? [faint componentsJoinedByString:@"; "] : [NSString stringWithFormat:@"%.1f at least", least]);
CGRect screen = NSRectToCGRect(window.screenView.frame), line = CGRectInset(CGPathGetBoundingBox(ring.path), ring.lineWidth / 2, ring.lineWidth / 2);
MVCheck(@"look: none of the ring stands on the picture", CGRectContainsRect(CGRectInset(line, -0.01, -0.01), screen), [NSString stringWithFormat:@"%@ around %@", NSStringFromRect(line), NSStringFromRect(screen)]);
}

void MVCheckLook(void) {
  MVCheckFinish();
  MVCheckFinishPanes();
  MVCheckAgent();
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"look",
                      @"look": @{@"name": @"iPhone 17 Pro", @"frame": @{@"model": @"iPhone 17 Pro", @"platform": @"ios"}}}];
  [window setPicture:CGSizeMake(1206, 2622)];
  window.nsWindow.appearance = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
  [window.nsWindow setContentSize:NSMakeSize(1000, 800)];
  [window showAgent:@{@"driving": @YES,
                      @"client": @"Acme Test Agent"}];
  [window showPane:MVPaneLogs];
  MVPump(0.3);
  CAShapeLayer *ring = [[window valueForKey:@"_frame"] valueForKey:@"_ring"];
  checkRingOnBody(window, ring);
  // with no body around it the ring stands on the stage, in the window's look
  MVFrameView *frame = [window valueForKey:@"_frame"];
  frame.showsFrame = NO;
  [frame setEdge:MVAgent()];
  window.nsWindow.appearance = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
  MVPump(0.1);
  NSView *tab = [window.inspector.tabs valueForKey:@"_plate"];
  NSColor *ground = [MVAccent() colorWithAlphaComponent:MVTabAlpha];
  // light first, whatever look this Mac is in: the app's own look gave the colour, and a dark Mac's showed here
  BOOL ringLight = isIn(ring.strokeColor, MVAgent(), NSAppearanceNameAqua), tabLight = isIn(tab.layer.backgroundColor, ground, NSAppearanceNameAqua);
  window.nsWindow.appearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
  // up to a second: a loaded Mac may give the new look a pass later
  __block BOOL ringDark = NO, tabDark = NO;
  MVPumpUntil(1, ^BOOL {
    ringDark = isIn(ring.strokeColor, MVAgent(), NSAppearanceNameDarkAqua);
    tabDark = isIn(tab.layer.backgroundColor, ground, NSAppearanceNameDarkAqua);
    return ringDark && tabDark;
  });
  NSString *said = [NSString stringWithFormat:@"ring light %@ dark %@; tab light %@ dark %@", ringLight ? @"yes" : @"no", ringDark ? @"yes" : @"no", tabLight ? @"yes" : @"no", tabDark ? @"yes" : @"no"];
  MVCheck(@"look: a window turned from light to dark as it shows gives its device's ring and the plate under its chosen tab their dark colours", ringLight && ringDark && tabLight && tabDark, said);
  [window.nsWindow orderOut:nil];
}
