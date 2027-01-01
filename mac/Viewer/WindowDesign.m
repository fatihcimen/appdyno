// A design compared with the screen, over the device: the outlines of what differs, the frame's own picture over the
// screen or beside it, and the compare bar under the device that chooses between them. The parent compared; nothing here
// finds a difference. The frame's picture is read off the main thread, the slider sets one layer's opacity, and each
// outline is a layer set by the picture's fractions, so a picture that moves redraws none of them.
#import "DesignPane.h"
#import "WindowParts.h"
#import "Words.h"

static const double kBarHigh = 36, kBarBelow = 10, kBarSpacing = 10, kSliderWide = 120, kSliderHigh = 20;
/// An outline's line, and the tag of words over it: its height, its symbol's side and its words' size.
static const double kOutline = 2, kTagHigh = 16, kTagMark = 11, kTagPad = 4;
const CGFloat MVDesignTagFont = 11;
/// What Onion Skin starts at: the frame and the screen equally.
static const double kHalf = 0.5;
static NSString *const kModeWords[] = {@"Overlay", @"Onion Skin", @"Side by Side", @"Off"};
enum { kModeCount = sizeof kModeWords / sizeof kModeWords[0] };
/// An outline's words, a kind's own: Differs, Missing or Extra and what it is.
static NSString *const kTagWords[][2] = {{@"differs", @"Differs: %@"}, {@"missing", @"Missing: %@"}, {@"extra", @"Extra: %@"}};

/// The bar's ground: Esc, while its modes or its slider hold the keyboard, closes it.
@interface MVDesignBar : NSView
@property(nonatomic, copy, nullable) void (^onEscape)(void);
@end

@implementation MVDesignBar
- (void)cancelOperation:(id)sender {
  if (self.onEscape) self.onEscape();
}
@end

/// A kind's colour, beside its symbol and its words.
static NSColor *inkOf(NSString *kind) {
  NSColor *color = [kind isEqual:@"missing"] ? MVRed() : [kind isEqual:@"differs"] ? MVOrange()
                                                                                   : MVAccent();
  // the dark look's in either: it stands on a tag that is dark in both, where the light look's own inks were 1.7:1
  __block NSColor *ink = color;
  [[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua] performAsCurrentDrawingAppearance:^{
    ink = [NSColor colorWithCGColor:color.CGColor] ?: color;
  }];
  return ink;
}

/// How far in from the screen's sides a tag at `y` stands, for the screen's rounded corners not to cut it.
static double cornerIn(double y, CGSize size, double radius) {
  double edge = MIN(y, size.height - y - kTagHigh), from = radius - MAX(0, edge);
  return edge >= radius ? 0 : radius - sqrt(MAX(0, radius * radius - from * from)) + 2;
}

/// Where a tag stands: over its outline, else under it, the first in the screen that covers no other outline and no tag
/// placed before it; over it where neither is free, or inside its top where the screen's top leaves no room.
static NSRect tagPlace(NSRect box, double wide, CGSize size, double radius, const NSRect *boxes, const NSRect *tags, NSUInteger at, NSUInteger count) {
  NSRect first = NSZeroRect;
  for (int i = 0; i < 2; i++) {
    double y = i ? NSMinY(box) - kTagHigh - 2 : NSMaxY(box) + 2;
    if (y < 0 || y + kTagHigh > size.height) continue;
    double in = cornerIn(y, size, radius);
    NSRect tag = NSMakeRect(MAX(in, MIN(NSMinX(box), size.width - in - wide)), y, wide, kTagHigh);
    BOOL free = YES;
    for (NSUInteger j = 0; j < count && free; j++) free = (j == at || !NSIntersectsRect(tag, boxes[j])) && (j >= at || !NSIntersectsRect(tag, tags[j]));
    if (free) return tag;
    if (NSIsEmptyRect(first)) first = tag;
  }
  if (!NSIsEmptyRect(first)) return first;
  double y = MAX(0, NSMaxY(box) - kTagHigh - 2), in = cornerIn(y, size, radius);
  return NSMakeRect(MAX(in, MIN(NSMinX(box), size.width - in - wide)), y, wide, kTagHigh);
}

static NSString *tagOf(NSDictionary *row) {
  NSString *pattern = kTagWords[0][1];
  for (size_t i = 0; i < sizeof kTagWords / sizeof kTagWords[0]; i++)
    if ([row[@"kind"] isEqual:kTagWords[i][0]]) pattern = kTagWords[i][1];
  return MVFormat(pattern, @[[row[@"label"] description] ?: @""]);
}

@implementation MVDesignShow {
  __weak NSView *_screen, *_stage;
  MVDesignBar *_holder;
  CALayer *_over, *_outlines;
  /// Each outline's place, as fractions of the screen, and its words' width; and the screen's size they were placed in.
  NSArray<NSDictionary *> *_places;
  CGSize _placedIn;
  /// The frame's picture asked for last: one read after another was asked for is let go.
  NSUInteger _asked;
  /// The bar's width with all it holds: one that let its slider go fits again where the stage widens.
  double _wide;
}

- (instancetype)initOver:(NSView *)screen stage:(NSView *)stage {
  if ((self = [super init])) {
    _screen = screen;
    _stage = stage;
    NSMutableArray<NSString *> *names = [NSMutableArray array], *titles = [NSMutableArray array];
    for (NSInteger i = 0; i < kModeCount; i++) {
      [names addObject:[NSString stringWithFormat:@"designMode:%ld", (long)i]];
      [titles addObject:kModeWords[i]];
    }
    _modes = [[MVSegments alloc] initWithNames:names titles:titles];
    _modes.identifier = @"designModes";
    _modes.accessibilityLabel = MVWord(@"How the design stands over the screen");
    _modes.chosen = MVDesignOverlay;
    [_modes.widthAnchor constraintEqualToConstant:_modes.wordsWide].active = YES;
    __weak MVDesignShow *weak = self;
    _modes.onChoose = ^(NSInteger at) {
      weak.mode = (MVDesignMode)at;
    };
    _opacity = [NSSlider sliderWithValue:kHalf minValue:0 maxValue:1 target:self action:@selector(opacityChosen:)];
    _opacity.identifier = @"designOpacity";
    _opacity.continuous = YES;
    _opacity.accessibilityLabel = MVWord(@"Opacity");
    _opacity.toolTip = MVWord(@"How much of the design shows over the screen");
    [_opacity.widthAnchor constraintEqualToConstant:kSliderWide].active = YES;
    // the least a pointer is sure to land on, its track drawn in the middle
    [_opacity.heightAnchor constraintEqualToConstant:kSliderHigh].active = YES;
    _close = [MVSymbolButton buttonNamed:@"designClose" symbol:@"xmark.circle.fill" size:16 label:@"Close" target:self action:@selector(closeBar:)];
    _close.toolTip = MVWord(@"Closes the comparison (Esc)");
    // where the keyboard is not on the device, whose own key Esc is there
    _close.keyEquivalent = @"\e";
    NSStackView *row = [NSStackView stackViewWithViews:@[_modes, _opacity, _close]];
    row.spacing = kBarSpacing;
    row.edgeInsets = NSEdgeInsetsMake(0, kBarSpacing, 0, kBarSpacing);
    // a stage narrower than the bar lets the slider go first
    [row setVisibilityPriority:NSStackViewVisibilityPriorityDetachOnlyIfNecessary forView:_opacity];
    _holder = [MVDesignBar new];
    _holder.onEscape = ^{
      [weak closeBar:nil];
    };
    _holder.accessibilityLabel = MVWord(@"Design compared");
    NSView *glass = MVGlass(row, kBarHigh / 2, YES);
    [_holder addSubview:glass];
    MVPinEdges(glass, _holder);
    _wide = _holder.fittingSize.width;
    _holder.hidden = YES;
    _bar = _holder;
    [stage addSubview:_holder];
    _over = [CALayer layer];
    _over.zPosition = 18;
    _picture = [CALayer layer];
    _picture.contentsGravity = kCAGravityResize;
    _outlines = [CALayer layer];
    [_over addSublayer:_picture];
    [_over addSublayer:_outlines];
    _beside = [CALayer layer];
    _beside.contentsGravity = kCAGravityResize;
    _beside.masksToBounds = YES;
    _over.hidden = _beside.hidden = YES;
    [screen.layer addSublayer:_over];
    [stage.layer addSublayer:_beside];
  }
  return self;
}

- (void)show:(nullable NSDictionary *)compared {
  BOOL moves = (compared != nil) != (_compared != nil) || _mode == MVDesignBeside;
  _compared = compared;
  _picture.contents = _beside.contents = nil;
  NSString *file = [compared[@"picture"] isKindOfClass:NSString.class] ? compared[@"picture"] : nil;
  NSUInteger asked = ++_asked;
  if (file) [self read:file asked:asked];
  // Onion Skin and Side by Side show the frame's own picture: a frame that came with none has only its outlines
  for (NSInteger mode = MVDesignOnion; mode <= MVDesignBeside; mode++) {
    [_modes setEnabled:file != nil at:mode why:file ? nil : MVWord(@"The frame came with no picture of its own")];
  }
  if (!file && (_mode == MVDesignOnion || _mode == MVDesignBeside)) _mode = MVDesignOverlay;
  _holder.hidden = !compared;
  [self outline];
  [self apply];
  if (moves && self.onMove) self.onMove();
  [self layOut];
}

/// The frame's picture, decoded off the main thread, put in its layers once there unless another was asked for since.
- (void)read:(NSString *)file asked:(NSUInteger)asked {
  __weak MVDesignShow *weak = self;
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)[NSURL fileURLWithPath:file], NULL);
    CGImageRef image = source ? CGImageSourceCreateImageAtIndex(source, 0, (__bridge CFDictionaryRef) @{(id)kCGImageSourceShouldCacheImmediately: @YES}) : NULL;
    if (source) CFRelease(source);
    id contents = CFBridgingRelease(image);
    dispatch_async(dispatch_get_main_queue(), ^{
      [weak took:contents asked:asked];
    });
  });
}

- (void)took:(nullable id)contents asked:(NSUInteger)asked {
  if (asked != _asked) return;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _picture.contents = _beside.contents = contents;
  [CATransaction commit];
}

/// Each difference with a place outlined there, in its kind's colour, under a tag of its symbol and words.
- (void)outline {
  NSView *screen = _screen;
  NSFont *font = [NSFont systemFontOfSize:MVDesignTagFont weight:NSFontWeightSemibold];
  NSMutableArray<CALayer *> *layers = [NSMutableArray array];
  NSMutableArray<NSDictionary *> *places = [NSMutableArray array];
  NSMutableDictionary<NSString *, NSImage *> *marks = [NSMutableDictionary dictionary];
  double scale = screen.window.backingScaleFactor ?: 2;
  for (NSDictionary *row in [_compared[@"rows"] isKindOfClass:NSArray.class] ? _compared[@"rows"] : @[]) {
    NSDictionary *place = [row isKindOfClass:NSDictionary.class] ? MVDesignPlaceOf(row) : nil;
    if (!place) continue;
    NSString *kind = [row[@"kind"] description] ?: @"";
    NSColor *ink = inkOf(kind);
    CALayer *box = [CALayer layer];
    box.borderWidth = kOutline;
    box.cornerRadius = 3;
    box.borderColor = ink.CGColor;
    // a dark edge of its own, for a screen as light as the ink
    box.shadowColor = NSColor.blackColor.CGColor;
    box.shadowOpacity = 0.7F;
    box.shadowRadius = 1;
    box.shadowOffset = CGSizeZero;
    // the tag stands dark whatever the picture, its words white and its symbol in the kind's colour
    CALayer *tag = [CALayer layer];
    tag.backgroundColor = [NSColor colorWithWhite:0 alpha:0.78].CGColor;
    tag.cornerRadius = 4;
    CALayer *mark = [CALayer layer];
    mark.contents = marks[kind] ?: (marks[kind] = MVSymbol(MVDesignSymbol(kind), ink, kTagMark, NSFontWeightSemibold));
    mark.contentsGravity = kCAGravityResizeAspect;
    CATextLayer *words = [CATextLayer layer];
    words.string = tagOf(row);
    words.font = (__bridge CFTypeRef)font;
    words.fontSize = MVDesignTagFont;
    words.foregroundColor = NSColor.whiteColor.CGColor;
    words.contentsScale = scale;
    words.truncationMode = kCATruncationEnd;
    [tag addSublayer:mark];
    [tag addSublayer:words];
    [layers addObjectsFromArray:@[box, tag]];
    double wide = ceil([words.string sizeWithAttributes:@{NSFontAttributeName: font}].width);
    [places addObject:@{@"at": place, @"wide": @(wide)}];
  }
  _places = places;
  _placedIn = CGSizeZero;
  _outlined = places.count;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _outlines.sublayers = layers;
  [CATransaction commit];
}

/// What the mode shows: the outlines, the frame's picture over the screen at the slider's opacity, or beside it.
- (void)apply {
  BOOL shown = _compared != nil;
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _over.hidden = !shown || _mode == MVDesignOff || _mode == MVDesignBeside;
  _outlines.hidden = _mode != MVDesignOverlay;
  _picture.hidden = _mode != MVDesignOnion;
  _picture.opacity = (float)_opacity.doubleValue;
  _beside.hidden = !shown || _mode != MVDesignBeside;
  [CATransaction commit];
  _opacity.enabled = _mode == MVDesignOnion;
  _modes.chosen = _mode;
}

- (void)setMode:(MVDesignMode)mode {
  if (mode == _mode) return;
  BOOL moves = mode == MVDesignBeside || _mode == MVDesignBeside;
  _mode = mode;
  [self apply];
  if (moves && self.onMove) self.onMove();
  [self layOut];
}

- (void)opacityChosen:(NSSlider *)sender {
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _picture.opacity = (float)sender.doubleValue;
  [CATransaction commit];
}

- (void)closeBar:(nullable id)sender {
  [self show:nil];
}

/// Each outline at its place on a screen of that size, and its tag where it covers no other.
- (void)placeIn:(CGSize)size radius:(double)radius {
  _placedIn = size;
  NSArray<CALayer *> *layers = _outlines.sublayers;
  NSUInteger count = _places.count;
  NSMutableData *rects = [NSMutableData dataWithLength:2 * MAX(count, 1) * sizeof(NSRect)];
  NSRect *boxes = rects.mutableBytes, *tags = boxes + count;
  for (NSUInteger i = 0; i < count; i++) boxes[i] = MVMarkFrame(_places[i][@"at"], size);
  for (NSUInteger i = 0; i < count; i++) {
    double wide = MIN(size.width, [_places[i][@"wide"] doubleValue] + kTagHigh + 2 * kTagPad);
    tags[i] = tagPlace(boxes[i], wide, size, radius, boxes, tags, i, count);
    layers[2 * i].frame = boxes[i];
    CALayer *tag = layers[2 * i + 1];
    tag.frame = tags[i];
    tag.sublayers[0].frame = NSMakeRect(kTagPad, (kTagHigh - kTagMark) / 2, kTagMark, kTagMark);
    tag.sublayers[1].frame = NSMakeRect(kTagPad + kTagMark + 3, 1, wide - kTagMark - kTagPad * 2 - 3, kTagHigh - 2);
  }
}

- (void)layOut {
  NSView *screen = _screen, *stage = _stage;
  if (!screen || !stage || !_compared) return;
  CGSize size = screen.bounds.size;
  NSDictionary *place = [_compared[@"place"] isKindOfClass:NSDictionary.class] ? _compared[@"place"] : @{@"x": @0, @"y": @0, @"w": @1, @"h": @1};
  NSRect frame = MVMarkFrame(place, size), at = [screen convertRect:screen.bounds toView:stage];
  [CATransaction begin];
  [CATransaction setDisableActions:YES];
  _over.frame = screen.bounds;
  _outlines.frame = _over.bounds;
  _picture.frame = frame;
  // beside: the frame at the screen's scale, centred in the stage's other half, level with the screen
  _beside.frame = NSMakeRect(round(NSWidth(stage.bounds) * 0.75 - NSWidth(frame) / 2), NSMinY(at) + NSMinY(frame), NSWidth(frame), NSHeight(frame));
  // a whole screen's has the screen's corners, a part's none: square, it stood as another kind of thing beside the phone
  _beside.cornerRadius = CGSizeEqualToSize(frame.size, size) ? screen.layer.cornerRadius : 0;
  // the outlines move with the screen's size alone: a pass that keeps it, as each of the window's layouts does, places none
  if (!CGSizeEqualToSize(size, _placedIn)) [self placeIn:size radius:screen.layer.cornerRadius];
  [CATransaction commit];
  // under the device's middle, and as far from the stage's sides as from its foot
  double wide = MIN(_wide, NSWidth(stage.bounds) - 2 * kBarBelow);
  double x = MAX(kBarBelow, MIN(NSWidth(stage.bounds) - kBarBelow - wide, round(NSMidX(at) - wide / 2)));
  _holder.frame = NSMakeRect(x, self.foot + kBarBelow, wide, kBarHigh);
}

@end

@implementation MVWindow (Design)

- (nullable MVDesignShow *)designShow {
  return _design;
}

- (void)showDesign:(nullable NSDictionary *)compared {
  if (!compared && !_design) return;
  if (!_design) {
    _design = [[MVDesignShow alloc] initOver:_view stage:_stage];
    __weak MVWindow *weak = self;
    _design.onMove = ^{
      [weak layoutPicture];
    };
  }
  [_design show:compared];
}

- (BOOL)designBeside {
  return _design.compared && _design.mode == MVDesignBeside;
}

- (double)designRoom {
  return _design.compared ? kBarHigh + kBarBelow : 0;
}

- (void)layOutDesign {
  // the strip's own foot is its room's, and the timeline under both takes that
  _design.foot = self.agentRoom + MAX(self.timelineTop - kBarBelow, 0);
  [_design layOut];
}

- (void)compareWithDesign {
  [self showPane:MVPaneDesign];
  [_inspector.design focus];
}

- (BOOL)compareDropped:(NSString *)design {
  [self showPane:MVPaneDesign];
  [_inspector.design compare:design];
  return YES;
}

@end
