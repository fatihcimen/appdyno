// The Inspector's Views pane: the app's native views in 3D, as `read_screen` `views` reads them, and the constraints of
// one as the same call with a selector reads them, the lines an agent is given.
#import "Inspector.h"
#import "Outline.h"
#import "PaneHead.h"
#import <SceneKit/SceneKit.h>

NS_ASSUME_NONNULL_BEGIN

/// The views of a read that are drawn: each not hidden, not clear, of some size, in a view that is drawn; a parent before
/// its children, as `read_screen` lists them.
NSIndexSet *MVViewsShown(NSArray<NSDictionary *> *views);
/// How many views a view is inside: a drawn view's parents are all drawn, so its row stands that deep among the drawn.
NSUInteger MVViewDepth(NSArray<NSDictionary *> *views, NSUInteger at);

/// The rows of a read: each view drawn under the view it is in, keyed by its place among the views of its class there,
/// so that a read again of the same screen keeps open what a person opened; a Flutter app's own widgets under their
/// heading, keyed `w:` and their index. `keys` is given each view's key by its index, NSNull for one not drawn.
NSArray<MVOutlineRow *> *MVViewsRows(NSArray<NSDictionary *> *views, NSArray<NSDictionary *> *widgets, NSMutableArray *keys);
/// A view's id, short, its words and its frame, on one line, as its row has them; a widget's file and line, its words and the
/// element that shows them; a figure of a frame as a row says it.
NSString *MVAboutView(NSDictionary *v);
/// A view whole, as the card says it: its class, then a line for each thing known of it, named, and under `heading` what
/// places it, `placed`, as an agent reads it.
NSAttributedString *MVViewSaid(NSDictionary *v, NSString *heading, NSArray<NSString *> *placed);
NSString *MVAboutWidget(NSDictionary *w);
NSString *MVViewsFigure(id value);
/// When a read was, on this Mac's clock, from its time in milliseconds, as the pane says it.
NSString *MVViewsReadAt(NSNumber *read);

/// A read's planes made apart from the scene: asked of it on the main thread, made on any, shown at once.
@interface MVViewsMade : NSObject
@property(nonatomic, readonly) NSArray<NSDictionary *> *views;
/// The planes and their edges made, in a node of their own; on any thread, and once.
- (void)make;
@end

/// The views as planes, one a view at its frame, each lifted over the views drawn under it, cut from one picture of the
/// screen. A drag turns them, a click chooses one.
@interface MVViewsScene : SCNView <SCNSceneRendererDelegate>
/// The views as the parent gives them, and the picture of the screen they are cut from; none: each a tint of its layer.
- (void)showViews:(NSArray<NSDictionary *> *)views picture:(nullable NSImage *)picture;
/// The same in two steps: their planes asked for in the scene's look and spread now, then, made, shown in one go, those
/// shown before gone; a spread moved meanwhile, where it is now.
- (MVViewsMade *)planesOf:(NSArray<NSDictionary *> *)views picture:(nullable NSImage *)picture;
- (void)showMade:(MVViewsMade *)made;
/// The views shown drawn from a picture taken anew, each plane where it stands, the view chosen still chosen.
- (void)showPicture:(nullable NSImage *)picture;
/// How far apart the layers stand, from 0, all in one, to 1.
@property(nonatomic) double spread;
/// How far the views are turned, in degrees: about the vertical, then the horizontal.
- (void)turnTo:(double)yaw pitch:(double)pitch;
@property(nonatomic, readonly) double yaw, pitch;
/// The view chosen, by its index in the views shown; -1 for none. Choosing marks it, and says so to `onChoose`.
@property(nonatomic) NSInteger chosen;
@property(nonatomic, copy, nullable) void (^onChoose)(NSInteger at);
/// The view a click at a point of this view chooses, the nearest drawn there; -1 for none. A click again at the same
/// place chooses the next of all that are drawn there, nearest first.
- (NSInteger)viewAt:(NSPoint)point;
- (NSArray<NSNumber *> *)viewsAt:(NSPoint)point;
/// Where a point of the screen, in tap units, stands in this view as the views face it; and the screen's size in them.
- (NSPoint)pointOf:(NSPoint)tap;
@property(nonatomic, readonly) CGSize screen;
/// How many planes stand, and the layer of a view's, from 0; -1 for one not drawn.
@property(nonatomic, readonly) NSUInteger planes;
- (NSInteger)layerOf:(NSInteger)at;
/// Frames drawn since it was made, for a measure of how fast it turns.
@property(nonatomic, readonly) NSUInteger rendered;
@end

/// The pane: the views in 3D with how far apart their layers stand, over an outline of them a person searches and a
/// screen reader reads, and the one chosen whole, its constraints among it. A view chosen is marked on the device's picture too. Its head says what
/// was read, and why none were, whole, in the band under it; no Refresh, as its views are the screen, read as it changes.
@interface MVViewsPane : NSView <MVWatches, MVHeaded>
/// A view was chosen, with where it stands on the picture; nil: none.
@property(nonatomic, copy, nullable) void (^onMark)(NSDictionary *_Nullable rect);
@property(nonatomic, readonly) MVViewsScene *scene;
/// The rows on the outline's lines now, open or not.
@property(nonatomic, readonly) NSArray<MVOutlineRow *> *rows;
/// What it says of the read, and what it shows of the view chosen.
@property(nonatomic, readonly) NSString *said, *detail;
/// When the views shown were read, as the pane says it; empty with none shown.
@property(nonatomic, readonly) NSString *when;
/// A view chosen, by its index in the views shown, as a click on its plane or its row chooses it.
- (void)choose:(NSInteger)at;
/// A Flutter app's widget chosen, by its index in the widgets read, as a click on its row chooses it.
- (void)chooseWidget:(NSInteger)at;
/// For a test, as a person: the views faced straight, at `spread` where given, and a real click where the screen's point
/// `x`,`y`, in tap units, is drawn. What it chose goes to the parent as a choice does.
- (NSDictionary *)clickAt:(NSDictionary *)m;
@end

NS_ASSUME_NONNULL_END
