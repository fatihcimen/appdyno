// The welcome's moment: the site's dragon flies in, lands and breathes the word alight. The dragon is welcome.mov beside
// these sources, which scripts/render-dragon.py draws from the dragon's model; the fire and the word are drawn here, so
// the word is in the Mac's language. The movie is read off the main thread and starts as it is ready; a person who asked
// for less motion gets its end, still. It is drawn at its own size and made smaller as a whole where the room is narrow.
#import "WelcomeStage.h"
#import "Place.h"
#import "Words.h"
#import <AVFoundation/AVFoundation.h>

const double MVWelcomeWide = 560, MVWelcomeTall = 240, MVWelcomeLow = 96;
/// Where the fire leaves the mouth on the stage, from its top left, as scripts/render-dragon.py says of the movie.
static const NSPoint kMouth = {190, 167};
/// Where the word stands: from just past the mouth to the stage's edge, its middle a little over the mouth.
static const double kWordLeft = 214, kWordMiddle = 140, kWordSize = 50, kWordEnd = 28;
/// The least of its size it is shown at: the word is then as large as a page's title.
static const double kLeast = 0.4;
/// When in the movie the fire burns: the clip's own times, from where it starts in the movie.
static const double kFireFrom = 2.05, kFireUntil = 2.38;
/// How long the word takes to its new place, where a movie that showed no dragon leaves it alone after it was drawn.
static const NSTimeInterval kGlide = 0.25;
/// The movie ends at 3.6 s: its still is a frame before.
const double MVWelcomeStill = 3.55;
/// Where the dragon stands on the stage once it has landed, from its left to its right, as the alpha of the movie's last
/// frame has it: the dragon and its word stand centred as one.
static const double kDragonLeft = 62, kDragonRight = 195.5;

static NSURL *gMovie;

void MVWelcomeMovie(NSURL *movie) {
  gMovie = movie;
}

/// The movie, where the parent named it and it is there.
static NSURL *_Nullable movieURL(void) {
  if (gMovie) return gMovie;
  NSArray<NSString *> *args = NSProcessInfo.processInfo.arguments;
  NSUInteger at = [args indexOfObject:@"--welcome"];
  if (at == NSNotFound || args.count <= at + 1 || ![NSFileManager.defaultManager fileExistsAtPath:args[at + 1]]) return nil;
  return [NSURL fileURLWithPath:args[at + 1]];
}

/// A soft spark of light, for the fire's particles to add up.
static CGImageRef spark(void) {
  static CGImageRef image;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    const int side = 32;
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGContextRef context = CGBitmapContextCreate(NULL, side, side, 8, 0, space, (CGBitmapInfo)kCGImageAlphaPremultipliedLast);
    CGFloat stops[] = {1, 1, 1, 1, 1, 1, 1, 0};
    CGGradientRef glow = CGGradientCreateWithColorComponents(space, stops, NULL, 2);
    CGContextDrawRadialGradient(context, glow, CGPointMake(side / 2.0, side / 2.0), 0, CGPointMake(side / 2.0, side / 2.0), side / 2.0, 0);
    image = CGBitmapContextCreateImage(context);
    CGGradientRelease(glow);
    CGContextRelease(context);
    CGColorSpaceRelease(space);
  });
  return image;
}

/// A colour as it is in the look being drawn in: a layer keeps the one it is given.
static NSColor *here(NSColor *color) {
  return [NSColor colorWithCGColor:color.CGColor] ?: color;
}

@implementation MVWelcomeStage {
  AVPlayer *_player;
  id _fire;
  /// Everything the stage draws, at the movie's own size, made smaller as a whole.
  CALayer *_art, *_dragon;
  NSFont *_font;
  CATextLayer *_dim, *_glow;
  CAGradientLayer *_lit, *_sweep;
  CAEmitterLayer *_flame;
  /// Which showing a movie read off the main thread belongs to: one read for a showing ended starts nothing.
  NSUInteger _showing;
  /// No dragon stands beside the word: there is no movie, or it showed none.
  BOOL _alone;
  /// The word has been put in its place since this showing began; and it is to go to a new one where a person sees it go.
  BOOL _placed, _glides;
}

- (instancetype)init {
  if ((self = [super initWithFrame:NSMakeRect(0, 0, MVWelcomeWide, MVWelcomeTall)])) {
    self.wantsLayer = YES;
    self.accessibilityElement = YES;
    self.accessibilityRole = NSAccessibilityImageRole;
    self.accessibilityLabel = MVWord(@"Welcome");
    _art = [CALayer layer];
    _art.bounds = CGRectMake(0, 0, MVWelcomeWide, MVWelcomeTall);
    [self.layer addSublayer:_art];
  }
  return self;
}

- (void)layout {
  [super layout];
  // whole, where the room gives it less than its own size either way
  double scale = MIN(1, MIN(self.bounds.size.width / MVWelcomeWide, self.bounds.size.height / (_low ? MVWelcomeLow : MVWelcomeTall)));
  [CATransaction begin];
  [CATransaction setDisableActions:!_glides];
  [CATransaction setAnimationDuration:kGlide];
  [CATransaction setAnimationTimingFunction:[CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseInEaseOut]];
  // what stands is centred on the room: the word alone, or the dragon and its word as one
  double word = _dim.bounds.size.width, from = _alone ? kWordLeft : MIN(kDragonLeft, kWordLeft), to = MAX(_alone ? 0 : kDragonRight, kWordLeft + word);
  // and a word with the stage to itself has its own middle at the stage's
  double up = _low ? kWordMiddle - MVWelcomeTall / 2 : 0;
  _art.position = CGPointMake(NSMidX(self.bounds) + (MVWelcomeWide - from - to) / 2 * scale, NSMidY(self.bounds) + up * scale);
  _art.transform = CATransform3DMakeScale(scale, scale, 1);
  // past what can be read of it nothing of it stands: a smear over the steps says nothing
  _art.hidden = scale < kLeast;
  [CATransaction commit];
  _glides = NO;
  _placed = _dim != nil;
}

- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  [self colour];
}

/// Made anew for each showing: the dragon, the word unlit over its ground, the word in the accent's colours that the fire
/// uncovers, and the fire. Each is made with no colour of its own: `colour` gives them this look's.
- (void)begin {
  [self end];
  NSUInteger showing = ++_showing;
  for (CALayer *old in _art.sublayers.copy) [old removeFromSuperlayer];
  NSURL *movie = movieURL();
  BOOL moves = movie && MVMoves();
  _alone = _low = !movie;
  _placed = NO;
  CGRect all = CGRectMake(0, 0, MVWelcomeWide, MVWelcomeTall);
  if (moves) {
    // its player comes as the movie is read
    AVPlayerLayer *shown = [AVPlayerLayer layer];
    shown.pixelBufferAttributes = @{(id)kCVPixelBufferPixelFormatTypeKey: @(kCVPixelFormatType_32BGRA)};
    _dragon = shown;
  } else _dragon = [CALayer layer];
  _dragon.frame = all;
  [_art addSublayer:_dragon];
  _font = [self wordFont];
  _dim = [self word];
  _dim.opacity = 0.3;
  [_art addSublayer:_dim];
  _glow = [self word];
  _glow.shadowColor = [NSColor colorWithSRGBRed:1 green:0.55 blue:0.15 alpha:1].CGColor;
  _glow.shadowOpacity = 1;
  _glow.shadowRadius = 16;
  _glow.shadowOffset = CGSizeZero;
  _glow.opacity = 0;
  [_art addSublayer:_glow];
  _lit = [CAGradientLayer layer];
  _lit.frame = all;
  _lit.startPoint = CGPointMake(0, 0.5);
  _lit.endPoint = CGPointMake(1, 0.5);
  _lit.mask = [self word];
  CALayer *uncovered = [CALayer layer];
  uncovered.frame = all;
  [uncovered addSublayer:_lit];
  _sweep = [CAGradientLayer layer];
  _sweep.frame = all;
  _sweep.startPoint = CGPointMake(0, 0.5);
  _sweep.endPoint = CGPointMake(1, 0.5);
  _sweep.colors = @[(id)NSColor.blackColor.CGColor, (id)NSColor.blackColor.CGColor, (id)NSColor.clearColor.CGColor];
  _sweep.locations = moves ? @[@0, @0, @0] : @[@0, @1, @1];
  uncovered.mask = _sweep;
  [_art addSublayer:uncovered];
  _flame = [self flame];
  [_art addSublayer:_flame];
  [self colour];
  if (moves) [self play:movie showing:showing];
  else if (movie) [self stillOf:movie showing:showing];
  self.needsLayout = YES;
}

/// A movie that showed no dragon: the word stands alone, centred. Drawn already, it goes there where a person sees it go,
/// unless they asked for less motion; before it is drawn, it is put there.
- (void)alone:(NSUInteger)showing {
  if (showing != _showing) return;
  _alone = YES;
  _glides = _placed && MVMoves();
  self.needsLayout = YES;
}

- (void)end {
  _showing++;
  [_player pause];
  if (_fire) [_player removeTimeObserver:_fire];
  _fire = nil;
  _player = nil;
  if ([_dragon isKindOfClass:AVPlayerLayer.class]) ((AVPlayerLayer *)_dragon).player = nil;
}

/// The word in this look's colours. A layer draws with no look of its own, so each colour is the one it is here, and a
/// change of look is no animation: the room's ground turns in the same pass.
- (void)colour {
  if (!_dim) return;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  [self.effectiveAppearance performAsCurrentDrawingAppearance:^{
    self->_dim.string = [self said:here(MVQuietColor())];
    self->_glow.string = [self said:here(MVHeroMark())];
    self->_lit.colors = @[(id)MVFillFrom().CGColor, (id)MVFillTo().CGColor, (id)MVHeroMark().CGColor];
  }];
  [CATransaction commit];
}

- (NSFont *)wordFont {
  NSFont *font = [NSFont systemFontOfSize:kWordSize weight:NSFontWeightHeavy];
  NSFontDescriptor *round = [font.fontDescriptor fontDescriptorWithDesign:NSFontDescriptorSystemDesignRounded];
  if (round) font = [NSFont fontWithDescriptor:round size:kWordSize];
  // a longer word in another language takes a smaller size, not the dragon's room
  double wide = [MVWord(@"Welcome") sizeWithAttributes:@{NSFontAttributeName: font}].width, room = MVWelcomeWide - kWordLeft - kWordEnd;
  return wide > room ? [NSFont fontWithDescriptor:font.fontDescriptor size:kWordSize * room / wide] : font;
}

- (NSAttributedString *)said:(NSColor *)color {
  return [[NSAttributedString alloc] initWithString:MVWord(@"Welcome") attributes:@{NSFontAttributeName: _font, NSForegroundColorAttributeName: color}];
}

/// The word, as a layer the size it is written, at its place on the stage: in black, as a mask wants it.
- (CATextLayer *)word {
  CATextLayer *text = [CATextLayer layer];
  NSAttributedString *said = [self said:NSColor.blackColor];
  NSSize size = said.size;
  text.string = said;
  text.contentsScale = NSScreen.mainScreen.backingScaleFactor ?: 2;
  text.frame = CGRectMake(kWordLeft, MVWelcomeTall - kWordMiddle - size.height / 2, size.width, size.height);
  return text;
}

/// A short breath of fire from the mouth toward the word, white hot as it leaves and orange as it cools, adding its light.
- (CAEmitterLayer *)flame {
  CAEmitterLayer *flame = [CAEmitterLayer layer];
  flame.frame = CGRectMake(0, 0, MVWelcomeWide, MVWelcomeTall);
  flame.emitterPosition = CGPointMake(kMouth.x, MVWelcomeTall - kMouth.y);
  flame.emitterShape = kCAEmitterLayerPoint;
  flame.renderMode = kCAEmitterLayerAdditive;
  flame.birthRate = 0;
  CAEmitterCell *fire = [CAEmitterCell emitterCell];
  fire.contents = (__bridge id)spark();
  fire.birthRate = 260;
  fire.lifetime = 0.42;
  fire.lifetimeRange = 0.12;
  fire.velocity = 210;
  fire.velocityRange = 50;
  // toward the word's first letters, a little up from the mouth
  fire.emissionLongitude = atan2(kMouth.y - kWordMiddle, kWordLeft + 30 - kMouth.x);
  fire.emissionRange = 0.32;
  fire.scale = 0.5;
  fire.scaleRange = 0.2;
  fire.scaleSpeed = 1.1;
  fire.alphaSpeed = -2.1;
  fire.color = [NSColor colorWithSRGBRed:1 green:0.96 blue:0.82 alpha:1].CGColor;
  fire.redSpeed = -0.2;
  fire.greenSpeed = -1.5;
  fire.blueSpeed = -2.2;
  CAEmitterCell *embers = [CAEmitterCell emitterCell];
  embers.contents = fire.contents;
  embers.birthRate = 40;
  embers.lifetime = 0.8;
  embers.velocity = 150;
  embers.velocityRange = 60;
  embers.emissionLongitude = fire.emissionLongitude;
  embers.emissionRange = 0.6;
  embers.yAcceleration = 90;
  embers.scale = 0.16;
  embers.alphaSpeed = -1.2;
  embers.color = MVHeroMark().CGColor;
  flame.emitterCells = @[fire, embers];
  return flame;
}

- (void)stillOf:(NSURL *)movie showing:(NSUInteger)showing {
  AVAssetImageGenerator *frames = [AVAssetImageGenerator assetImageGeneratorWithAsset:[AVURLAsset assetWithURL:movie]];
  frames.requestedTimeToleranceBefore = frames.requestedTimeToleranceAfter = kCMTimeZero;
  __weak MVWelcomeStage *weak = self;
  [frames generateCGImageAsynchronouslyForTime:CMTimeMakeWithSeconds(MVWelcomeStill, 600)
                             completionHandler:^(CGImageRef image, __unused CMTime at, __unused NSError *error) {
                               if (image) CGImageRetain(image);
                               dispatch_async(dispatch_get_main_queue(), ^{
                                 if (!image) return [weak alone:showing];
                                 [weak still:image showing:showing];
                                 CGImageRelease(image);
                               });
                             }];
}

- (void)still:(CGImageRef)image showing:(NSUInteger)showing {
  if (showing == _showing) _dragon.contents = (__bridge id)image;
}

/// The movie's tracks are read off the main thread, which opening it here would hold; the stage stands, the word unlit,
/// until they are in.
- (void)play:(NSURL *)movie showing:(NSUInteger)showing {
  AVURLAsset *asset = [AVURLAsset assetWithURL:movie];
  __weak MVWelcomeStage *weak = self;
  [asset loadTracksWithMediaType:AVMediaTypeVideo
               completionHandler:^(NSArray<AVAssetTrack *> *tracks, __unused NSError *error) {
                 BOOL plays = tracks.count > 0;
                 dispatch_async(dispatch_get_main_queue(), ^{
                   [weak start:asset plays:plays showing:showing];
                 });
               }];
}

/// The movie runs once; the fire and the word go by its clock, so neither runs ahead of the dragon on a slow start.
- (void)start:(AVAsset *)asset plays:(BOOL)plays showing:(NSUInteger)showing {
  if (showing != _showing) return;
  // a movie that is none: the word as it ends, with no dragon
  if (!plays) {
    [self alone:showing];
    return [self light];
  }
  _player = [AVPlayer playerWithPlayerItem:[AVPlayerItem playerItemWithAsset:asset]];
  _player.muted = YES;
  ((AVPlayerLayer *)_dragon).player = _player;
  __weak MVWelcomeStage *weak = self;
  _fire = [_player addBoundaryTimeObserverForTimes:@[[NSValue valueWithCMTime:CMTimeMakeWithSeconds(kFireFrom, 600)]]
                                             queue:dispatch_get_main_queue()
                                        usingBlock:^{
                                          [weak breathe];
                                        }];
  [_player play];
}

/// The word lit whole, with no sweep.
- (void)light {
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _sweep.locations = @[@0, @1, @1];
  [CATransaction commit];
}

- (void)breathe {
  _flame.beginTime = CACurrentMediaTime();
  _flame.birthRate = 1;
  __weak CAEmitterLayer *flame = _flame;
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)((kFireUntil - kFireFrom) * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    flame.birthRate = 0;
  });
  // the word lights from its first letter on, as the fire reaches it
  CABasicAnimation *sweep = [CABasicAnimation animationWithKeyPath:@"locations"];
  sweep.fromValue = @[@0, @0, @0];
  sweep.toValue = @[@0, @1, @1];
  sweep.beginTime = CACurrentMediaTime() + 0.08;
  sweep.duration = 0.55;
  sweep.timingFunction = [CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
  sweep.fillMode = kCAFillModeBackwards;
  _sweep.locations = sweep.toValue;
  [_sweep addAnimation:sweep forKey:@"sweep"];
  CAKeyframeAnimation *glow = [CAKeyframeAnimation animationWithKeyPath:@"opacity"];
  glow.values = @[@0, @0.9, @0];
  glow.keyTimes = @[@0, @0.3, @1];
  glow.duration = 1.2;
  [_glow addAnimation:glow forKey:@"glow"];
}

@end
