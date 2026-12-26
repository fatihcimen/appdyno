// The ground of a window: one flat colour, so that each word and each state on it reads as its colour was chosen, and a
// device's own colours are its own.
#import "Ground.h"
#import "Window.h"

static const double kGroundSeconds = 0.18, kEdgeAlpha = 0.12;

@implementation MVBackdrop {
  CALayer *_layer;
  __weak NSWindow *_window;
}

- (instancetype)initInView:(NSView *)view window:(NSWindow *)window {
  if ((self = [super init])) {
    _window = window;
    _layer = [CALayer layer];
    _layer.autoresizingMask = kCALayerWidthSizable | kCALayerHeightSizable;
    _layer.frame = view.bounds;
    [view.layer insertSublayer:_layer atIndex:0];
    [self repaint];
    __weak MVBackdrop *weak = self;
    [NSWorkspace.sharedWorkspace.notificationCenter addObserverForName:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification
                                                                object:nil
                                                                 queue:NSOperationQueue.mainQueue
                                                            usingBlock:^(__unused NSNotification *n) {
                                                              [weak settingsChanged];
                                                            }];
  }
  return self;
}

static void drawAgain(NSView *view) {
  view.needsDisplay = YES;
  for (NSView *child in view.subviews) drawAgain(child);
}

/// Colours are read as they are drawn, so a setting that changed needs only a drawing.
- (void)settingsChanged {
  [self repaint];
  drawAgain(_window.contentView);
}

- (void)repaint {
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  [_window.effectiveAppearance performAsCurrentDrawingAppearance:^{
    self->_layer.backgroundColor = (self->_ground == MVGroundPage ? MVPageColor() : MVGroundColor()).CGColor;
  }];
  [CATransaction commit];
}

- (void)setGround:(MVGround)ground {
  if (ground == _ground) return;
  _ground = ground;
  if (MVMoves()) {
    CATransition *fade = [CATransition animation];
    fade.type = kCATransitionFade;
    fade.duration = kGroundSeconds;
    fade.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
    [_layer addAnimation:fade forKey:@"ground"];
  }
  [self repaint];
}

@end

@implementation MVPageGround {
  CALayer *_edge;
}

- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  self.layer.backgroundColor = MVPageColor().CGColor;
  // before macOS 26 the split draws a line there itself
  if (@available(macOS 26.0, *)) {
    if (!_edge) {
      _edge = [CALayer layer];
      _edge.autoresizingMask = kCALayerHeightSizable;
      _edge.frame = CGRectMake(0, 0, 1, NSHeight(self.bounds));
      _edge.zPosition = 1;
      [self.layer addSublayer:_edge];
    }
    _edge.backgroundColor = MVRule(kEdgeAlpha).CGColor;
  }
}
@end
