// A surface held still for its picture, so that each run of the sweep draws it the same: its parts laid out and come,
// what moves to an end stood at its end, what moves on and on, a spinner, stood at its start, and what blinks or comes
// and goes by itself, a field's caret and a scroller that floats over its content, put away while it is taken.
#import "Inspector.h"
#import "Passes.h"
#import "SelfTest.h"
#import "Window.h"
#import <QuartzCore/QuartzCore.h>

/// Whether each Inspector in sight under a view has its pane standing: a closed one shows nothing to wait for.
static BOOL inspectorsSettled(NSView *view) {
  if (view.isHiddenOrHasHiddenAncestor || NSIsEmptyRect(view.visibleRect)) return YES;
  if ([view isKindOfClass:MVInspector.class]) return ((MVInspector *)view).settled;
  for (NSView *child in view.subviews)
    if (!inspectorsSettled(child)) return NO;
  return YES;
}

/// Each surface that did not stand in its time, with its variant.
static NSMutableOrderedSet<NSString *> *gUnstood;

/// A device's body under a view, where one is.
static MVFrameView *_Nullable bodyIn(NSView *view) {
  if ([view isKindOfClass:MVFrameView.class]) return (MVFrameView *)view;
  for (NSView *child in view.subviews) {
    MVFrameView *body = bodyIn(child);
    if (body) return body;
  }
  return nil;
}

/// A device's body drawn a second time in a window the sweep stands for the first time, once its first frame is up.
static void bodyDrawnAgain(NSWindow *window) {
  static NSHashTable<NSWindow *> *stood;
  if (!stood) stood = [NSHashTable weakObjectsHashTable];
  if ([stood containsObject:window]) return;
  [stood addObject:window];
  MVFrameView *body = bodyIn(window.contentView);
  if (!body) return;
  [window displayIfNeeded];
  [CATransaction flush];
  MVPump(0.05);
  // a body's first draw rasterises its straight edge and corners apart from every later draw, and which of the two a
  // picture caught varied by night
  body.needsDisplay = YES;
  for (NSView *part in body.subviews) part.needsDisplay = YES;
  [window displayIfNeeded];
}

/// Where each view under `view` stands, all in one number: a part that moves changes it.
static double placesOf(NSView *view) {
  NSRect at = view.frame;
  double sum = NSMinX(at) + 3 * NSMinY(at) + 5 * NSWidth(at) + 7 * NSHeight(at);
  for (NSView *child in view.subviews) sum += placesOf(child);
  return sum;
}

/// What a window's stand has seen of its views' places, a pass at a time.
typedef struct {
  double places, movedAt;
  int same;
} MVStanding;

// the longest a part the system moves by itself was seen to stand between two of its steps: the slider's knob, from
// 107 ms, with a pass of about 20
static const double kStillSeconds = 0.12;

/// Whether no view of the window moved over the last two passes, a pass a call, nor for `kStillSeconds` once one moved
/// while it stood. A part the system moves into place by itself moves its frame on a clock of its own, which no
/// animation of a layer's says: the slider's knob, a view of its own from macOS 26, slides in over 0.3 s as the Design
/// bar shows, standing up to 107 ms between steps, and its picture caught it short of its place one run in two.
static BOOL stillNow(NSWindow *window, MVStanding *still) {
  double now = placesOf(window.contentView.superview);
  if (now == still->places) still->same++;
  else {
    if (!isnan(still->places)) still->movedAt = CACurrentMediaTime();
    still->same = 0;
  }
  still->places = now;
  return still->same >= 2 && (isnan(still->movedAt) || CACurrentMediaTime() - still->movedAt >= kStillSeconds);
}

void MVSweepStand(NSWindow *window, NSString *named) {
  // the Inspector's pane stands a pass after it is chosen, and lays itself out by the size its window was given in the
  // passes after that: read right after `setContentSize:`, a trend's tooltip was its width's before, now and then
  [window layoutIfNeeded];
  __block BOOL stood = NO;
  // still too, where it is pictured: a picture is the one place a part a point off shows
  BOOL pictured = getenv("APPDYNO_SWEEP_LOOK") != NULL;
  __block MVStanding still = {NAN, NAN, 0};
  MVPumpUntil(3, ^BOOL {
    return stood = inspectorsSettled(window.contentView) && !MVPassesDue() && (!pictured || stillNow(window, &still));
  });
  bodyDrawnAgain(window);
  if (stood) return;
  if (!gUnstood) gUnstood = [NSMutableOrderedSet orderedSet];
  [gUnstood addObject:named];
}

void MVStillCheck(void) {
  MVCheck(@"sweep: each surface stands before its picture, its panes laid out and each part it adds a pass at a time come", !gUnstood.count, [gUnstood.array componentsJoinedByString:@"; "]);
  gUnstood = nil;
}

/// Each animation in a layer's tree, with the layer it runs on and its key there.
static void eachAnimation(CALayer *layer, void (^each)(CALayer *layer, NSString *key, CAAnimation *animation)) {
  for (NSString *key in layer.animationKeys) each(layer, key, [layer animationForKey:key]);
  for (CALayer *sub in layer.sublayers) eachAnimation(sub, each);
}

/// The window's whole tree of layers, from the one AppKit stands above its frame's.
static CALayer *rootOf(NSWindow *window) {
  CALayer *root = window.contentView.superview.layer;
  while (root.superlayer) root = root.superlayer;
  return root;
}

/// One that never ends, as a spinner's, which repeats as often as a float can count.
static BOOL endless(CAAnimation *animation) {
  return animation.repeatCount > 1e9 || animation.repeatDuration > 1e9;
}

/// Each view under `view` that comes and goes by itself, shown: a field's caret, which blinks in a window that poses as
/// key, and a scroller that floats over its content, which shows as the content moves and goes a moment after.
static void comesAndGoes(NSView *view, NSMutableArray *found) {
  if (view.isHiddenOrHasHiddenAncestor) return;
  // the caret's view is the system's from macOS 14
  Class caret = NSClassFromString(@"NSTextInsertionIndicator");
  if ((caret && [view isKindOfClass:caret]) || ([view isKindOfClass:NSScroller.class] && ((NSScroller *)view).scrollerStyle == NSScrollerStyleOverlay)) [found addObject:view];
  for (NSView *child in view.subviews) comesAndGoes(child, found);
}

/// Where an animation ends, where it says: a layer AppKit fades out stands at what it was before until the fade is done.
static id _Nullable endOf(CAAnimation *animation) {
  if (animation.autoreverses || ![animation isKindOfClass:CAPropertyAnimation.class] || ((CAPropertyAnimation *)animation).additive) return nil;
  if ([animation isKindOfClass:CABasicAnimation.class]) return ((CABasicAnimation *)animation).toValue;
  if ([animation isKindOfClass:CAKeyframeAnimation.class]) return ((CAKeyframeAnimation *)animation).values.lastObject;
  return nil;
}

/// Each animation that moves to an end stood at its end, its layer given the value it ends at. Whether there was any:
/// one ending can start another.
static BOOL endEach(NSWindow *window) {
  __block BOOL any = NO;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  eachAnimation(rootOf(window), ^(CALayer *layer, NSString *key, CAAnimation *animation) {
    if (endless(animation)) return;
    id end = endOf(animation);
    if (end) [layer setValue:end forKeyPath:((CAPropertyAnimation *)animation).keyPath];
    [layer removeAnimationForKey:key];
    any = YES;
  });
  [CATransaction commit];
  return any;
}

NSArray *MVSweepHold(NSWindow *window) {
  NSMutableArray *held = [NSMutableArray array];
  comesAndGoes(window.contentView.superview, held);
  for (NSView *view in held) view.hidden = YES;
  // AppKit's own as well: a toolbar fitting its items to a new width, a scroll view's edge fading in, a window posing
  for (int round = 0; round < 5 && endEach(window); round++) {
    [CATransaction flush];
    MVPump(0.02);
  }
  NSMutableSet<CALayer *> *stood = [NSMutableSet set];
  eachAnimation(rootOf(window), ^(CALayer *layer, __unused NSString *key, CAAnimation *animation) {
    if (!endless(animation) || [stood containsObject:layer]) return;
    [stood addObject:layer];
    [held addObject:@[layer, @(layer.speed), @(layer.timeOffset)]];
    // its time stands where the animation began: the same frame of it in every picture
    layer.speed = 0;
    layer.timeOffset = animation.beginTime;
  });
  [CATransaction flush];
  return held;
}

void MVSweepLetGo(NSArray *held) {
  for (id one in held)
    if ([one isKindOfClass:NSView.class]) ((NSView *)one).hidden = NO;
    else {
      CALayer *layer = one[0];
      layer.speed = [one[1] floatValue];
      layer.timeOffset = [one[2] doubleValue];
    }
}

/// The picture `MVWriteWindowPart` writes, Snapshot.m's, for the caller to let go.
CGImageRef _Nullable MVWindowImageCreate(NSWindow *window, NSRect part) CF_RETURNS_RETAINED;

/// Popovers pictured flat; those whose fill never stood under their words; and those whose glass stood in the fill's own
/// colour already, which no picture tells apart from it.
static NSUInteger gFlats;
static NSMutableArray<NSString *> *gUnfilled, *gAlike;

/// The pixel of `image`, a popover's content as the window server has it, 2 points in from its left edge and half way
/// down, beside its words, in sRGB.
static void marginOf(CGImageRef image, double scale, uint8_t px[4]) {
  CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef one = CGBitmapContextCreate(px, 1, 1, 8, 4, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
  CGColorSpaceRelease(space);
  if (!one) return;
  double high = CGImageGetHeight(image);
  CGContextDrawImage(one, CGRectMake(-round(2 * scale), -floor(high / 2), CGImageGetWidth(image), high), image);
  CGContextRelease(one);
}

/// How far apart two colours stand, in levels of 255, on the channel they differ on most.
static int apart(const uint8_t a[3], const uint8_t b[3]) {
  return MAX(MAX(abs(a[0] - b[0]), abs(a[1] - b[1])), abs(a[2] - b[2]));
}

CGImageRef MVFlatWordsCreate(NSWindow *popover, NSColor *fill, NSString *name) {
  NSView *content = popover.contentView;
  NSRect body = [content convertRect:content.bounds toView:nil];
  double scale = popover.backingScaleFactor;
  NSColor *sRGB = [fill colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
  uint8_t want[3] = {(uint8_t)round(sRGB.redComponent * 255), (uint8_t)round(sRGB.greenComponent * 255), (uint8_t)round(sRGB.blueComponent * 255)};
  uint8_t glass[4] = {0}, got[4] = {0};
  // read as it stands now, not as the last change left the window server: a dark popover pictured just before kept its
  // fill there, and its glass read as the fill let a picture on the glass pass
  [popover displayIfNeeded];
  [CATransaction flush];
  CGImageRef before = content.layer ? MVWindowImageCreate(popover, body) : NULL;
  if (before) marginOf(before, scale, glass);
  if (before) CGImageRelease(before);
  // a dark look's glass, #191919, stands 5 levels from its fill: the picture is taken where its margin is the fill and
  // has moved off the glass, and one whose glass is the fill's own colour is counted as such
  BOOL alike = apart(glass, want) < 2;
  id was = (__bridge id)content.layer.backgroundColor;
  CGImageRef words = NULL;
  gFlats++;
  // the fill set is taken again until the window server's picture stands on it, a second at most: one popover of a
  // sweep's 16 light ones was pictured on its glass, its words dark on dark; a content with no layer has no fill to take
  for (int tries = 0; tries < 20 && content.layer && !words; tries++) {
    content.layer.backgroundColor = fill.CGColor;
    [popover displayIfNeeded];
    [CATransaction flush];
    MVPump(0.05);
    words = MVWindowImageCreate(popover, body);
    if (words) marginOf(words, scale, got);
    if (words && !(apart(got, want) <= 8 && (alike || apart(got, glass) >= 2))) {
      CGImageRelease(words);
      words = NULL;
    }
  }
  content.layer.backgroundColor = (__bridge CGColorRef)was;
  [popover displayIfNeeded];
  [CATransaction flush];
  if (!words) [gUnfilled ?: (gUnfilled = [NSMutableArray array]) addObject:name];
  else if (alike) [gAlike ?: (gAlike = [NSMutableArray array]) addObject:name];
  return words;
}

void MVFlatCheck(void) {
  MVCheck(@"sweep: a popover is pictured on its window's colour, never on its glass, which off every screen is dark", gFlats && !gUnfilled.count, [NSString stringWithFormat:@"%lu pictured flat; not on their fill: %@; on a glass indistinguishable from their fill, %lu: %@", (unsigned long)gFlats, [gUnfilled componentsJoinedByString:@", "] ?: @"none", (unsigned long)gAlike.count, [gAlike componentsJoinedByString:@", "] ?: @"none"]);
  gFlats = 0;
  gUnfilled = gAlike = nil;
}
