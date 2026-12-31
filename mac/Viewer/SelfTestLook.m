// A window's colours as its look turns while it shows, as a Mac turns to dark at dusk: the ring around its device and
// its Inspector's chosen tab are layers, which keep the colour they were given, so each is given it again.
#import "InspectorParts.h"
#import "SelfTest.h"
#import "SelfTestAgent.h"
#import "SelfTestFinish.h"
#import <QuartzCore/QuartzCore.h>

/// Whether a layer's colour is `color` as it is in the look named.
static BOOL isIn(CGColorRef layer, NSColor *color, NSAppearanceName look) {
  __block BOOL same = NO;
  [[NSAppearance appearanceNamed:look] performAsCurrentDrawingAppearance:^{
    same = layer && CGColorEqualToColor(layer, color.CGColor);
  }];
  return same;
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
  NSView *tab = [window.inspector valueForKey:@"_plate"];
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
