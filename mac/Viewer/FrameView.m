// The device around the picture, drawn once per size: a still window costs nothing for having a frame. Its
// keys are views, so that each is hit, hovered, named and pressed as a control is.
#import "Frame.h"
#import "Window.h"

// an agent coming and going: its ring is a state, and says so without a jump
static const double kRingSeconds = 0.24;

// a held side button is the assistant, as on the device
static const double kHoldSeconds = 0.7;
static const double kPressedAlpha = 0.55;
// a key is a few points thick: a hand that slips so far off it presses it still
static const double kSlip = 8;

// its two shadows: how soft, how far down and how dark each is, on a light stage and on a dark one
static const double kNearRadius = 3, kNearOffset = 1, kNearAlpha = 0.2, kDarkNearAlpha = 0.5;
static const double kFarRadius = 24, kFarOffset = 12, kFarAlpha = 0.18, kDarkFarAlpha = 0.5;

static void drop(CALayer *layer, double radius, double offset) {
  layer.masksToBounds = NO;
  layer.shadowColor = NSColor.blackColor.CGColor;
  layer.shadowRadius = radius;
  layer.shadowOffset = CGSizeMake(0, offset);
}

static NSColor *rgb(uint32_t c, double brightness) {
  double k = brightness;
  return [NSColor colorWithSRGBRed:MIN(1, ((c >> 16) & 255) / 255.0 * k) green:MIN(1, ((c >> 8) & 255) / 255.0 * k) blue:MIN(1, (c & 255) / 255.0 * k) alpha:1];
}

static void fillMetal(CGRect rect, uint32_t color, BOOL across) {
  NSGradient *metal = [[NSGradient alloc] initWithColorsAndLocations:rgb(color, 1.75), 0.0, rgb(color, 1.05), 0.16, rgb(color, 0.82), 0.52, rgb(color, 1.0), 0.84, rgb(color, 1.5), 1.0, nil];
  [metal drawInRect:rect angle:across ? 58 : 118];
}

@interface MVFrameKeyView : NSView
@property(nonatomic, copy, nullable) NSString *name;
@property(nonatomic) uint32_t color;
@property(nonatomic) BOOL round;
@property(nonatomic, weak) MVFrameView *owner;
@end

@implementation MVFrameKeyView {
  BOOL _pressed, _over;
  NSTimeInterval _downAt;
}

- (BOOL)isFlipped {
  return YES;
}

- (BOOL)acceptsFirstMouse:(NSEvent *)event {
  return YES;
}

- (void)updateTrackingAreas {
  [super updateTrackingAreas];
  for (NSTrackingArea *old in self.trackingAreas) [self removeTrackingArea:old];
  [self addTrackingArea:[[NSTrackingArea alloc] initWithRect:NSZeroRect options:NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect owner:self userInfo:nil]];
}

- (void)mouseEntered:(NSEvent *)event {
  _over = YES;
  self.needsDisplay = YES;
}

- (void)mouseExited:(NSEvent *)event {
  _over = NO;
  self.needsDisplay = YES;
}

- (void)mouseDown:(NSEvent *)event {
  _pressed = YES;
  _downAt = event.timestamp;
  self.needsDisplay = YES;
}

/// Let go of off it, it is not pressed, as any button of a Mac: a person who thinks better of it slides off.
- (BOOL)holds:(NSEvent *)event {
  return NSPointInRect([self convertPoint:event.locationInWindow fromView:nil], NSInsetRect(self.bounds, -kSlip, -kSlip));
}

- (void)mouseDragged:(NSEvent *)event {
  _pressed = [self holds:event];
  self.needsDisplay = YES;
}

- (void)mouseUp:(NSEvent *)event {
  _pressed = NO;
  self.needsDisplay = YES;
  if (![self holds:event]) return;
  BOOL held = event.timestamp - _downAt >= kHoldSeconds;
  [self.owner press:[self.name isEqual:@"lock"] && held ? @"siri" : self.name];
}

- (void)drawRect:(NSRect)dirty {
  double r = self.round ? self.bounds.size.width / 2 : MIN(self.bounds.size.width, self.bounds.size.height) / 2;
  [NSGraphicsContext saveGraphicsState];
  [[NSBezierPath bezierPathWithRoundedRect:self.bounds xRadius:r yRadius:r] addClip];
  fillMetal(self.bounds, self.color, self.bounds.size.width < self.bounds.size.height);
  if (_over || _pressed) {
    [[NSColor colorWithWhite:_pressed ? 0 : 1 alpha:_pressed ? kPressedAlpha : 0.2] setFill];
    NSRectFillUsingOperation(self.bounds, NSCompositingOperationSourceOver);
  }
  [NSGraphicsContext restoreGraphicsState];
}

- (NSAccessibilityRole)accessibilityRole {
  return NSAccessibilityButtonRole;
}

/// A key no control stands for is a picture's, and no one can press it.
- (BOOL)isAccessibilityElement {
  return self.name != nil;
}

- (BOOL)accessibilityPerformPress {
  [self.owner press:self.name];
  return YES;
}

@end

/// The device's body behind its keys and its picture, in a view of its own: what is drawn in the frame's own layer lies
/// over that layer's shadow and under nothing, and a device has two, the near one this view's.
@interface MVFrameBody : NSView
- (void)lay:(MVFrameLayout)layout spec:(MVFrameSpec)spec pad:(double)pad shows:(BOOL)shows;
@end

@implementation MVFrameBody {
  MVFrameSpec _spec;
  MVFrameLayout _layout;
  double _pad;
  BOOL _shows;
}

- (BOOL)isFlipped {
  return YES;
}

/// A click beside the keys and the picture is the frame's.
- (NSView *)hitTest:(NSPoint)point {
  return nil;
}

- (void)lay:(MVFrameLayout)layout spec:(MVFrameSpec)spec pad:(double)pad shows:(BOOL)shows {
  _layout = layout;
  _spec = spec;
  _pad = pad;
  _shows = shows;
  self.needsDisplay = YES;
}

- (void)drawRect:(NSRect)dirty {
  if (!_shows) return;
  CGRect body = CGRectOffset(CGRectMake(0, 0, _layout.body.width, _layout.body.height), _pad, _pad);
  double outer = MIN(_layout.outer, MIN(body.size.width, body.size.height) / 2 - 1);
  double rim = _spec.rim * _layout.unit;
  NSBezierPath *shell = [NSBezierPath bezierPathWithRoundedRect:body xRadius:outer yRadius:outer];
  [NSGraphicsContext saveGraphicsState];
  [shell addClip];
  fillMetal(body, _spec.color, NO);
  [NSGraphicsContext restoreGraphicsState];
  // the lit edge of the band, inside and out
  [[NSColor colorWithWhite:1 alpha:0.28] setStroke];
  NSBezierPath *edge = [NSBezierPath bezierPathWithRoundedRect:CGRectInset(body, 0.75, 0.75) xRadius:outer - 0.75 yRadius:outer - 0.75];
  edge.lineWidth = 0.75;
  [edge stroke];
  CGRect glass = CGRectInset(body, rim, rim);
  double inner = MAX(outer - rim, 1);
  [[NSColor colorWithWhite:0.02 alpha:1] setFill];
  [[NSBezierPath bezierPathWithRoundedRect:glass xRadius:inner yRadius:inner] fill];
  [[NSColor colorWithWhite:1 alpha:0.07] setStroke];
  NSBezierPath *lip = [NSBezierPath bezierPathWithRoundedRect:CGRectInset(glass, 0.5, 0.5) xRadius:inner - 0.5 yRadius:inner - 0.5];
  lip.lineWidth = 0.5;
  [lip stroke];
  if (_spec.cutout == MVCutoutHomeButton) [self drawSpeaker:CGRectOffset(_layout.screen, _pad, _pad)];
}

- (void)drawSpeaker:(CGRect)screen {
  double unit = _layout.unit;
  BOOL sideways = _layout.body.width > _layout.body.height;
  CGRect slit = sideways ? CGRectMake(screen.origin.x - 36 * unit, CGRectGetMidY(screen) - 24 * unit, 5 * unit, 48 * unit)
                         : CGRectMake(CGRectGetMidX(screen) - 24 * unit, screen.origin.y - 36 * unit, 48 * unit, 5 * unit);
  [[NSColor colorWithWhite:0.16 alpha:1] setFill];
  [[NSBezierPath bezierPathWithRoundedRect:slit xRadius:2.5 * unit yRadius:2.5 * unit] fill];
}

@end

@implementation MVFrameView {
  MVFrameSpec _spec;
  MVFrameLayout _layout;
  MVFrameBody *_body;
  double _pad;
  NSMutableArray<MVFrameKeyView *> *_keys;
  CAShapeLayer *_ring;
  /// What the ring says, kept to be given again in a new look.
  NSColor *_edge;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    self.wantsLayer = YES;
    _body = [[MVFrameBody alloc] initWithFrame:self.bounds];
    _body.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    _body.wantsLayer = YES;
    _body.layerContentsRedrawPolicy = NSViewLayerContentsRedrawOnSetNeedsDisplay;
    [self addSubview:_body];
    // as an object lying on the ground under a light from above: a thin shadow where they meet, and a wide soft one below.
    // A flipped view's layer counts from its top down, so that down is above 0: below it, the shadow stood over the device
    drop(self.layer, kFarRadius, kFarOffset);
    drop(_body.layer, kNearRadius, kNearOffset);
    [self shade];
    _keys = [NSMutableArray array];
    _ring = [CAShapeLayer layer];
    _ring.fillColor = NSColor.clearColor.CGColor;
    _ring.lineWidth = 2;
    _ring.hidden = YES;
    _ring.shadowOpacity = 0.6;
    _ring.shadowRadius = 6;
    _ring.shadowOffset = CGSizeZero;
    _ring.zPosition = 10;
    [self.layer addSublayer:_ring];
  }
  return self;
}

- (BOOL)isFlipped {
  return YES;
}

- (BOOL)acceptsFirstMouse:(NSEvent *)event {
  return YES;
}

- (void)press:(nullable NSString *)name {
  if (name) [self.screen pressButton:name];
}

- (CGSize)bodyFor:(CGSize)screen {
  if (!self.showsFrame) return screen;
  MVFrameLayout layout = MVLayOutFrame(self.spec, screen);
  double pad = 4 * layout.unit;
  return CGSizeMake(layout.body.width + 2 * pad, layout.body.height + 2 * pad);
}

- (MVFrameSpec)spec {
  return _spec;
}

- (void)setShowsFrame:(BOOL)shows {
  _showsFrame = shows;
  [self paintEdge];
}

- (void)setSpec:(MVFrameSpec)spec {
  _spec = spec;
  // another body has other keys, made at its next layout
  [self dropKeys];
}

- (void)dropKeys {
  for (MVFrameKeyView *key in _keys) [key removeFromSuperview];
  [_keys removeAllObjects];
}

- (void)layOutScreen:(CGSize)screen in:(NSRect)place {
  _layout = MVLayOutFrame(_spec, screen);
  _pad = self.showsFrame ? 4 * _layout.unit : 0;
  self.frame = place;
  CGRect on = self.showsFrame ? CGRectOffset(_layout.screen, _pad, _pad) : CGRectMake(0, 0, screen.width, screen.height);
  self.screen.frame = on;
  self.screen.layer.cornerRadius = _layout.radius;
  self.screen.layer.masksToBounds = YES;
  [self placeKeys];
  [_body lay:_layout spec:_spec pad:_pad shows:self.showsFrame];
  CGPathRef body = CGPathCreateWithRoundedRect(self.showsFrame ? CGRectOffset(CGRectMake(0, 0, _layout.body.width, _layout.body.height), _pad, _pad) : on, MIN(_layout.outer, _layout.body.width / 2 - 1), MIN(_layout.outer, _layout.body.height / 2 - 1), NULL);
  self.layer.shadowPath = _body.layer.shadowPath = body;
  CGPathRelease(body);
  // on the screen's corners, and where there is a body all of its line on that: a white app swallowed the half of it
  double out = self.showsFrame ? _ring.lineWidth / 2 : 0, r = MIN(_layout.radius, MIN(on.size.width, on.size.height) / 2 - 1) + out;
  CGPathRef ring = CGPathCreateWithRoundedRect(CGRectInset(on, -out, -out), r, r, NULL);
  _ring.path = ring;
  CGPathRelease(ring);
}

/// How dark its shadows are on the stage of the look it stands in: on a dark one a light shadow is none.
- (void)shade {
  BOOL dark = MVIsDark(self.effectiveAppearance);
  self.layer.shadowOpacity = dark ? kDarkFarAlpha : kFarAlpha;
  _body.layer.shadowOpacity = dark ? kDarkNearAlpha : kNearAlpha;
}

/// The body's keys made once, and moved as the window or the Inspector beside it moves the device: made again at each
/// step, they took a tenth of the main thread while a person resized a window with a device streaming in it.
- (void)placeKeys {
  if (!self.showsFrame) return [self dropKeys];
  __block NSUInteger at = 0;
  BOOL made = _keys.count > 0;
  [self eachKey:^(NSString *_Nullable name, CGRect place, BOOL round) {
    if (made) self->_keys[at++].frame = place;
    else [self addKey:name at:place round:round];
  }];
}

/// Each key of the body, in order, where this layout puts it.
- (void)eachKey:(void (^)(NSString *_Nullable name, CGRect place, BOOL round))key {
  for (int i = 0; i < _spec.keyCount; i++) {
    MVFrameKey one = _spec.keys[i];
    key(one.name ? @(one.name) : nil, CGRectOffset(MVFrameKeyRect(_layout, one), _pad, _pad), NO);
  }
  if (_spec.cutout != MVCutoutHomeButton) return;
  double across = 52 * _layout.unit;
  CGRect screen = _layout.screen;
  BOOL sideways = _layout.body.width > _layout.body.height;
  CGRect place = sideways
                     ? CGRectMake(CGRectGetMaxX(screen) + (_layout.body.width - CGRectGetMaxX(screen) - across) / 2 - 2 * _layout.unit, CGRectGetMidY(screen) - across / 2, across, across)
                     : CGRectMake(CGRectGetMidX(screen) - across / 2, CGRectGetMaxY(screen) + (_layout.body.height - CGRectGetMaxY(screen) - across) / 2 - 2 * _layout.unit, across, across);
  key(@"home", CGRectOffset(place, _pad, _pad), YES);
}

- (void)addKey:(nullable NSString *)name at:(CGRect)place round:(BOOL)round {
  MVFrameKeyView *view = [[MVFrameKeyView alloc] initWithFrame:place];
  view.name = name;
  view.color = _spec.color;
  view.round = round;
  view.owner = self;
  view.toolTip = name ? MVControlTitle(name) : nil;
  view.accessibilityLabel = name ? MVControlTitle(name) : nil;
  [_keys addObject:view];
  // beneath the picture: the body's edge covers the key's inner half
  [self addSubview:view positioned:NSWindowBelow relativeTo:self.screen];
}

- (void)setEdge:(NSColor *)color {
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  BOOL was = !_ring.hidden && _ring.opacity > 0;
  if (color) {
    _edge = color;
    [self paintEdge];
    _ring.hidden = NO;
  }
  [CATransaction commit];
  if (was != (color != nil)) MVFade(_ring, was ? 1 : 0, color ? 1 : 0, kRingSeconds);
}

/// The ring in the window's look: taken at the app's, it kept a light window's colour in a dark one, and the old look's
/// as the Mac turned to dark at dusk. On a device's body it stands on black whatever that look is, as a light look's
/// colours do not: there a brown one called for a person at 3:1, and at 2.2:1 for who asks for more contrast.
- (void)paintEdge {
  NSColor *ink = !_edge ? nil : self.showsFrame ? MVOnBlack(_edge)
                                                : MVColorIn(self, _edge);
  _ring.strokeColor = ink.CGColor;
  _ring.shadowColor = ink.CGColor;
}

- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  [self paintEdge];
  [self shade];
  [CATransaction commit];
}

- (void)mouseDown:(NSEvent *)event {
  [self.screen mouseDown:event];
}

- (void)mouseDragged:(NSEvent *)event {
  [self.screen mouseDragged:event];
}

- (void)mouseUp:(NSEvent *)event {
  [self.screen mouseUp:event];
}

- (NSMenu *)menuForEvent:(NSEvent *)event {
  return [self.screen deviceMenu];
}

@end
