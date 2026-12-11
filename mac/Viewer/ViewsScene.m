// The Views pane's picture, in SceneKit: a plane for each view drawn, at its frame, lifted over the views drawn under
// it, cut from one picture of the screen, and its edges as lines. The camera looks straight on, with no perspective, so
// a click on a view faced straight is a click on that view at any spread; a drag turns the views about their middle.
#import "ViewsPane.h"
#import "Words.h"
#import <stdatomic.h>

/// The screen's height in the scene, the deepest the layers stand at the most spread, and the room around it all.
static const CGFloat kScreenHigh = 2, kDeepest = 1.6, kRoom = 1.08;
/// What keeps the planes of one layer apart at no spread, in the order they are drawn, as a share of a layer's depth.
static const CGFloat kOrderStep = 1e-4;
/// How far a drag of one point turns the views, and the most either way, in degrees.
static const double kTurnPerPoint = 0.4, kMostYaw = 85, kMostPitch = 70;
/// A share of the screen past which a view that holds nothing is taken for a clear layer over the rest.
static const CGFloat kWholeScreen = 0.9;
/// How near a click is to the last one to be a click again at the same place, in points.
static const CGFloat kSamePlace = 3;
/// What a plane is, to a hit test: its edges are not.
static const NSUInteger kPlaneMask = 1 << 1, kEdgeMask = 1 << 2;

NSIndexSet *MVViewsShown(NSArray<NSDictionary *> *views) {
  NSMutableIndexSet *shown = [NSMutableIndexSet indexSet];
  [views enumerateObjectsUsingBlock:^(NSDictionary *v, NSUInteger at, __unused BOOL *stop) {
    NSDictionary *r = v[@"rect"];
    BOOL drawn = ![v[@"hidden"] boolValue] && (v[@"alpha"] ? [v[@"alpha"] doubleValue] > 0 : YES) && [r[@"width"] doubleValue] > 0 && [r[@"height"] doubleValue] > 0;
    NSNumber *parent = v[@"parent"];
    if (drawn && (!parent || [shown containsIndex:parent.unsignedIntegerValue])) [shown addIndex:at];
  }];
  return shown;
}

NSUInteger MVViewDepth(NSArray<NSDictionary *> *views, NSUInteger at) {
  NSUInteger depth = 0;
  // a parent comes before its children: one at or after is no parent, and a read that said so ends the count
  for (NSNumber *parent = views[at][@"parent"]; [parent isKindOfClass:NSNumber.class] && parent.unsignedIntegerValue < at; parent = views[at][@"parent"]) {
    at = parent.unsignedIntegerValue;
    depth++;
  }
  return depth;
}

static NSRect rectOf(NSDictionary *view) {
  NSDictionary *r = view[@"rect"];
  return NSMakeRect([r[@"x"] doubleValue], [r[@"y"] doubleValue], [r[@"width"] doubleValue], [r[@"height"] doubleValue]);
}

/// The edges of these planes as lines, each where its plane stands: one geometry, drawn at once, where a node of each took
/// a draw of its own. None for no planes.
static SCNGeometry *edgesOf(NSArray<SCNNode *> *planes) {
  if (!planes.count) return nil;
  NSMutableData *corners = [NSMutableData dataWithLength:planes.count * 4 * sizeof(SCNVector3)];
  NSMutableData *lines = [NSMutableData dataWithLength:planes.count * 8 * sizeof(int32_t)];
  SCNVector3 *at = corners.mutableBytes;
  int32_t *line = lines.mutableBytes;
  const int32_t round[] = {0, 1, 1, 2, 2, 3, 3, 0};
  for (NSUInteger i = 0; i < planes.count; i++) {
    SCNNode *node = planes[i];
    SCNPlane *plane = (SCNPlane *)node.geometry;
    SCNVector3 p = node.position;
    CGFloat w = plane.width / 2, h = plane.height / 2;
    at[i * 4] = SCNVector3Make(p.x - w, p.y - h, p.z);
    at[i * 4 + 1] = SCNVector3Make(p.x + w, p.y - h, p.z);
    at[i * 4 + 2] = SCNVector3Make(p.x + w, p.y + h, p.z);
    at[i * 4 + 3] = SCNVector3Make(p.x - w, p.y + h, p.z);
    for (int k = 0; k < 8; k++) line[i * 8 + k] = (int32_t)(i * 4) + round[k];
  }
  SCNGeometrySource *source = [SCNGeometrySource geometrySourceWithVertices:corners.bytes count:planes.count * 4];
  SCNGeometryElement *joined = [SCNGeometryElement geometryElementWithData:lines primitiveType:SCNGeometryPrimitiveTypeLine primitiveCount:planes.count * 4 bytesPerIndex:sizeof(int32_t)];
  return [SCNGeometry geometryWithSources:@[source] elements:@[joined]];
}

static SCNMaterial *flat(id contents) {
  SCNMaterial *m = [SCNMaterial material];
  m.lightingModelName = SCNLightingModelConstant;
  m.diffuse.contents = contents;
  m.doubleSided = YES;
  return m;
}

@implementation MVViewsScene {
  SCNNode *_stack, *_eye;
  /// Each view's plane, by its index in the views shown; and each one's layer.
  NSMutableDictionary<NSNumber *, SCNNode *> *_planes;
  NSMutableDictionary<NSNumber *, NSNumber *> *_layers;
  NSArray<NSDictionary *> *_views;
  NSInteger _deepest;
  /// Every plane's edges but the chosen one's, and the chosen one's in its own colour.
  SCNNode *_edges, *_chosenEdges;
  SCNMaterial *_edgeInk, *_chosenInk;
  NSPoint _clicked, _held;
  BOOL _dragged;
  /// Counted on SceneKit's own thread, as it draws.
  _Atomic(NSUInteger) _drawn;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame options:@{SCNPreferredRenderingAPIKey: @(SCNRenderingAPIMetal)}])) {
    self.scene = [SCNScene scene];
    self.backgroundColor = NSColor.clearColor;
    self.antialiasingMode = SCNAntialiasingModeMultisampling4X;
    self.delegate = self;
    _stack = [SCNNode node];
    [self.scene.rootNode addChildNode:_stack];
    SCNCamera *camera = [SCNCamera camera];
    camera.usesOrthographicProjection = YES;
    camera.zNear = 0.1;
    camera.zFar = 40;
    _eye = [SCNNode node];
    _eye.camera = camera;
    _eye.position = SCNVector3Make(0, 0, 10);
    [self.scene.rootNode addChildNode:_eye];
    self.pointOfView = _eye;
    _edgeInk = flat([NSColor colorWithWhite:0.5 alpha:0.55]);
    _chosenInk = flat(MVColorIn(self, MVAccent()));
    _edges = [SCNNode node];
    _edges.categoryBitMask = kEdgeMask;
    [_stack addChildNode:_edges];
    _chosenEdges = [SCNNode node];
    _chosenEdges.categoryBitMask = kEdgeMask;
    [_stack addChildNode:_chosenEdges];
    _planes = [NSMutableDictionary dictionary];
    _layers = [NSMutableDictionary dictionary];
    _views = @[];
    _chosen = -1;
    // a picture to a screen reader, as the pane's list says each view in words
    self.accessibilityElement = YES;
    self.accessibilityRole = NSAccessibilityImageRole;
    self.accessibilityLabel = MVWord(@"The views in 3D: the list below has each of them in words");
    self.identifier = @"viewsScene";
  }
  return self;
}

- (CGSize)screen {
  CGSize size = CGSizeZero;
  for (NSDictionary *v in _views)
    if (!v[@"parent"]) {
      NSRect r = rectOf(v);
      size = CGSizeMake(MAX(size.width, NSMaxX(r)), MAX(size.height, NSMaxY(r)));
    }
  return size;
}

/// The scene's units of a tap unit: the screen is kScreenHigh tall.
- (CGFloat)unit {
  CGSize s = self.screen;
  return s.height > 0 ? kScreenHigh / s.height : 0;
}

- (void)showViews:(NSArray<NSDictionary *> *)views picture:(nullable NSImage *)picture {
  for (SCNNode *n in _planes.allValues) [n removeFromParentNode];
  [_planes removeAllObjects];
  [_layers removeAllObjects];
  _views = [views copy];
  _chosen = -1;
  _clicked = NSMakePoint(-1e6, -1e6);
  _deepest = 0;
  NSIndexSet *shown = MVViewsShown(_views);
  // a view stands over its parent and over every view drawn before it that it covers any of: each one's frame and layer
  // are read once, where reading them from the views again for each pair held the main thread half a second for 2,000
  __block NSUInteger before = 0;
  NSRect *frames = calloc(MAX(1, shown.count), sizeof(NSRect));
  NSInteger *layers = calloc(MAX(1, shown.count), sizeof(NSInteger));
  [shown enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    NSRect r = rectOf(self->_views[at]);
    NSNumber *parent = self->_views[at][@"parent"];
    NSInteger layer = parent ? self->_layers[parent].integerValue + 1 : 0;
    for (NSUInteger i = 0; i < before; i++)
      if (layers[i] >= layer && NSIntersectsRect(r, frames[i])) layer = layers[i] + 1;
    frames[before] = r;
    layers[before++] = layer;
    self->_layers[@(at)] = @(layer);
    self->_deepest = MAX(self->_deepest, layer);
  }];
  free(frames);
  free(layers);
  CGSize screen = self.screen;
  CGFloat k = self.unit;
  CGImageRef image = [picture CGImageForProposedRect:NULL context:nil hints:nil];
  __block NSInteger order = 0;
  // one picture holds what a view draws and all in it: a view that holds others draws it only as its outline, or the
  // whole screen held by a clear view in front, as a bar's, would stand over all the rest
  NSMutableIndexSet *holding = [NSMutableIndexSet indexSet];
  [shown enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    NSNumber *parent = self->_views[at][@"parent"];
    if (parent) [holding addIndex:parent.unsignedIntegerValue];
  }];
  [shown enumerateIndexesUsingBlock:^(NSUInteger at, __unused BOOL *stop) {
    NSRect r = rectOf(self->_views[at]);
    SCNPlane *plane = [SCNPlane planeWithWidth:r.size.width * k height:r.size.height * k];
    NSInteger layer = self->_layers[@(at)].integerValue;
    // the screen's own view and each that holds no other: its part of the picture, the plane's corners at its frame's.
    // shortcut: one that holds nothing and is nearly the screen's size is taken for a clear layer, as a bar's container
    // over the rest is, and drawn as its outline; a read that said what a view paints would tell them apart
    BOOL whole = r.size.width * r.size.height >= kWholeScreen * screen.width * screen.height;
    BOOL drawn = !self->_views[at][@"parent"] || (![holding containsIndex:at] && !whole);
    SCNMaterial *m = flat(!drawn ? NSColor.clearColor : image ? (__bridge id)image
                                                              : [self tintAt:layer]);
    m.writesToDepthBuffer = drawn;
    m.diffuse.contentsTransform = SCNMatrix4Mult(SCNMatrix4MakeScale(r.size.width / screen.width, r.size.height / screen.height, 1), SCNMatrix4MakeTranslation(r.origin.x / screen.width, r.origin.y / screen.height, 0));
    m.diffuse.wrapS = m.diffuse.wrapT = SCNWrapModeClamp;
    plane.materials = @[m];
    SCNNode *node = [SCNNode nodeWithGeometry:plane];
    node.categoryBitMask = kPlaneMask;
    node.renderingOrder = order++;
    node.name = @(at).stringValue;
    // a clear plane draws nothing and is still there to be clicked: a hit test finds it, hidden
    node.hidden = !drawn;
    node.position = SCNVector3Make((NSMidX(r) - screen.width / 2) * k, (screen.height / 2 - NSMidY(r)) * k, 0);
    self->_planes[@(at)] = node;
    [self->_stack addChildNode:node];
  }];
  [self place];
  [self fit];
}

/// A plane with no picture, by its layer, in the view's look: SceneKit draws a colour in the Mac's own look, whatever
/// the window's or the app's.
- (NSColor *)tintAt:(NSInteger)layer {
  return MVColorIn(self, [MVAccent() colorWithAlphaComponent:0.15 + 0.6 * layer / MAX(1, _deepest)]);
}

- (void)viewDidChangeEffectiveAppearance {
  [super viewDidChangeEffectiveAppearance];
  _chosenInk.diffuse.contents = MVColorIn(self, MVAccent());
  for (NSNumber *at in _planes) {
    SCNMaterial *m = _planes[at].geometry.firstMaterial;
    if (!_planes[at].hidden && [m.diffuse.contents isKindOfClass:NSColor.class]) m.diffuse.contents = [self tintAt:_layers[at].integerValue];
  }
}

- (NSUInteger)planes {
  return _planes.count;
}

- (NSInteger)layerOf:(NSInteger)at {
  NSNumber *layer = _layers[@(at)];
  return layer ? layer.integerValue : -1;
}

/// Each plane at its layer's depth, as spread says, its edges with it, and the views turned about the middle of that depth.
- (void)place {
  CGFloat gap = _spread * kDeepest / MAX(1, _deepest);
  NSUInteger count = MAX(1, _planes.count);
  [SCNTransaction begin];
  SCNTransaction.animationDuration = 0;
  for (NSNumber *at in _planes) {
    SCNNode *node = _planes[at];
    SCNVector3 p = node.position;
    node.position = SCNVector3Make(p.x, p.y, _layers[at].integerValue * gap + node.renderingOrder * kOrderStep / count);
  }
  _stack.pivot = SCNMatrix4MakeTranslation(0, 0, _deepest * gap / 2);
  [self edge];
  [self turn];
  [SCNTransaction commit];
}

/// The planes' edges where they stand, the chosen one's apart.
- (void)edge {
  NSMutableArray<SCNNode *> *rest = [NSMutableArray arrayWithCapacity:_planes.count];
  for (NSNumber *at in _planes)
    if (at.integerValue != _chosen) [rest addObject:_planes[at]];
  _edges.geometry = edgesOf(rest);
  _edges.geometry.materials = @[_edgeInk];
  SCNNode *chosen = _planes[@(_chosen)];
  _chosenEdges.geometry = edgesOf(chosen ? @[chosen] : @[]);
  _chosenEdges.geometry.materials = @[_chosenInk];
}

/// A turn moves the stack, and no plane in it.
- (void)turn {
  _stack.eulerAngles = SCNVector3Make(_pitch * M_PI / 180, _yaw * M_PI / 180, 0);
}

/// The camera takes in the whole screen, whichever way the pane is shaped.
- (void)fit {
  CGSize s = self.screen;
  CGFloat k = self.unit, wide = self.bounds.size.width, high = self.bounds.size.height;
  if (wide <= 0 || high <= 0 || k <= 0) return;
  _eye.camera.orthographicScale = kRoom * MAX(s.height * k, s.width * k * high / wide) / 2;
}

- (void)setFrameSize:(NSSize)size {
  [super setFrameSize:size];
  [self fit];
}

- (void)setSpread:(double)spread {
  _spread = MAX(0, MIN(1, spread));
  [self place];
}

- (void)turnTo:(double)yaw pitch:(double)pitch {
  _yaw = MAX(-kMostYaw, MIN(kMostYaw, yaw));
  _pitch = MAX(-kMostPitch, MIN(kMostPitch, pitch));
  [SCNTransaction begin];
  SCNTransaction.animationDuration = 0;
  [self turn];
  [SCNTransaction commit];
}

- (void)setChosen:(NSInteger)chosen {
  _chosen = _planes[@(chosen)] ? chosen : -1;
  [self edge];
}

- (NSArray<NSNumber *> *)viewsAt:(NSPoint)point {
  NSArray<SCNHitTestResult *> *hits = [self hitTest:point options:@{SCNHitTestOptionSearchMode: @(SCNHitTestSearchModeAll), SCNHitTestOptionCategoryBitMask: @(kPlaneMask), SCNHitTestOptionIgnoreHiddenNodes: @NO, SCNHitTestRootNodeKey: _stack}];
  // the planes all face one way: the nearest along the click is the one standing furthest out
  NSArray<SCNHitTestResult *> *near = [hits sortedArrayUsingComparator:^NSComparisonResult(SCNHitTestResult *a, SCNHitTestResult *b) {
    return a.node.position.z == b.node.position.z ? NSOrderedSame : a.node.position.z > b.node.position.z ? NSOrderedAscending
                                                                                                          : NSOrderedDescending;
  }];
  NSMutableArray<NSNumber *> *views = [NSMutableArray array];
  for (SCNHitTestResult *hit in near) [views addObject:@(hit.node.name.integerValue)];
  return views;
}

- (NSInteger)viewAt:(NSPoint)point {
  NSNumber *front = [self viewsAt:point].firstObject;
  return front ? front.integerValue : -1;
}

- (NSPoint)pointOf:(NSPoint)tap {
  CGSize s = self.screen;
  CGFloat k = self.unit;
  SCNVector3 on = [_stack convertPosition:SCNVector3Make((tap.x - s.width / 2) * k, (s.height / 2 - tap.y) * k, 0) toNode:nil];
  SCNVector3 seen = [self projectPoint:on];
  return NSMakePoint(seen.x, seen.y);
}

/// A click in a window behind others chooses at once, as a person who clicks a view means it.
- (BOOL)acceptsFirstMouse:(nullable NSEvent *)event {
  return YES;
}

/// A drag turns the views, and never moves a window that a drag on its background moves.
- (BOOL)mouseDownCanMoveWindow {
  return NO;
}

- (void)mouseDown:(NSEvent *)event {
  _dragged = NO;
  _held = [self convertPoint:event.locationInWindow fromView:nil];
}

- (void)mouseDragged:(NSEvent *)event {
  _dragged = YES;
  // by where the pointer is, as an event a test posts carries no delta
  NSPoint at = [self convertPoint:event.locationInWindow fromView:nil];
  [self turnTo:_yaw + (at.x - _held.x) * kTurnPerPoint pitch:_pitch - (at.y - _held.y) * kTurnPerPoint];
  _held = at;
}

- (void)mouseUp:(NSEvent *)event {
  if (_dragged) return;
  NSPoint at = [self convertPoint:event.locationInWindow fromView:nil];
  NSArray<NSNumber *> *under = [self viewsAt:at];
  // a click again where the last one was chooses the view behind the one chosen, as a clear one in front holds them all
  NSUInteger was = hypot(at.x - _clicked.x, at.y - _clicked.y) <= kSamePlace ? [under indexOfObject:@(_chosen)] : NSNotFound;
  _clicked = at;
  self.chosen = under.count ? under[was == NSNotFound ? 0 : (was + 1) % under.count].integerValue : -1;
  if (self.onChoose) self.onChoose(_chosen);
}

- (void)renderer:(__unused id<SCNSceneRenderer>)renderer didRenderScene:(__unused SCNScene *)scene atTime:(__unused NSTimeInterval)time {
  atomic_fetch_add(&_drawn, 1);
}

- (NSUInteger)rendered {
  return atomic_load(&_drawn);
}

@end
