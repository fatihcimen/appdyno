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

void MVSweepStand(NSWindow *window, NSString *named) {
  // the Inspector's pane stands a pass after it is chosen, and lays itself out by the size its window was given in the
  // passes after that: read right after `setContentSize:`, a trend's tooltip was its width's before, now and then
  [window layoutIfNeeded];
  __block BOOL stood = NO;
  MVPumpUntil(3, ^BOOL {
    return stood = inspectorsSettled(window.contentView) && !MVPassesDue();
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
