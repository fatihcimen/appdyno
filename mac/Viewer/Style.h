// What the hub's panes are made of: its words, its colours, its symbols and how they move.
#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>

NS_ASSUME_NONNULL_BEGIN

/// A view that draws its words itself, with no field to hold them: what a snapshot gives of it, as of a field.
@protocol MVShowsWords <NSObject>
@property(nonatomic, readonly, copy) NSString *shownWords;
@end

/// A view that draws its words itself and knows whether they fit, as a field's cell knows of its own: how wide they are
/// drawn, and whether words of the window's own are wider than the room it gives them. What an app or a server sent,
/// such as an address kept whole at its ends by a cut in its middle, is theirs, and is not cut.
@protocol MVFitsWords <MVShowsWords>
@property(nonatomic, readonly) CGFloat needs;
@property(nonatomic, readonly) BOOL cut;
@end

@class MVStatusLine;

/// Words of the hub's panes.
typedef NS_ENUM(NSInteger, MVStyle) { MVStyleHero,
                                      MVStyleTitle,
                                      MVStyleBody,
                                      MVStyleStrong,
                                      MVStyleCallout,
                                      MVStyleHeading,
                                      MVStyleSub };
NSTextField *MVText(NSString *text, MVStyle style);
NSTextField *MVWrappedText(NSString *text, MVStyle style);
/// Words that came from an app or a device, such as an element's label, an app's or a device's name, an address or a log
/// line, shown as they came: never put in the Mac's language, as "Settings" or "Small" there is a name, not a word of ours.
NSTextField *MVContentText(NSString *text, MVStyle style);
/// Makes a label of the two above show what it is given as it is: content, or words its caller already put in the Mac's
/// language with content in them.
void MVHoldContent(NSTextField *field);
/// A label whose lines wrap, as high as they are at the width the layout gives it, up to `widest`.
void MVWrapsAtItsWidth(NSTextField *field, CGFloat widest);
/// `inner` added to `outer`, edge to edge.
void MVPinEdges(NSView *inner, NSView *outer);
/// A colour as it is, by its look: the system's own fade to 2:1 in the bar of a window behind others, and this does not.
NSColor *MVSolid(NSColor *color);
/// A colour as it is in `view`'s look, fixed: for a layer of it. A layer keeps the colour it is given, and one taken
/// outside drawing is in the app's look, not the window's; so it is given again where the view's look changes.
NSColor *MVColorIn(NSView *view, NSColor *color);
/// Main words.
NSColor *MVInkColor(void);
/// What stands under a main word: it reads at 4.5:1 on any pane, in a window behind others too.
NSColor *MVQuietColor(void);
/// Live or passed, what needs a person, and what failed or got worse: never decoration, and always with a symbol and a word.
NSColor *MVGreen(void);
NSColor *MVOrange(void);
NSColor *MVRed(void);
/// appdyno's own hand: an agent at work, and what a rule or an agent did to a request in the server's place.
NSColor *MVAgent(void);
/// What is chosen, and the one thing a person came to press.
NSColor *MVAccent(void);
NSColor *MVFillFrom(void);
NSColor *MVFillTo(void);
/// What stands out on the accent's own gradient, in either look.
NSColor *MVHeroMark(void);
/// A solid ground of the palette's, for what lies over a device.
NSColor *MVSurface(void);
/// The palette's ground behind the glass, plain: a window of the hub's with cards and no device stands on it.
NSColor *MVGroundColor(void);
/// The one flat ground a table and what it opens are read on, and the ground of what stands a little off it.
NSColor *MVPageColor(void);
NSColor *MVGroupColor(void);
/// What a person asked of the whole Mac. Increase Contrast: stronger lines and marks. Reduce Transparency: plain grounds, solid
/// cards. Differentiate Without Color: what a colour alone would say gets a shape too.
BOOL MVStrongContrast(void);
BOOL MVSolidGrounds(void);
BOOL MVWithoutColor(void);
/// A hue of the palette: a place, a part of a page or a measure wears one. Never a state.
NSColor *MVHue(NSInteger at);
NSColor *MVHueTile(NSInteger at);
/// A card's ground, the light on its rim and its shadow: a fill, as glass is for controls.
NSColor *MVCardFill(void);
NSColor *MVCardEdge(void);
/// The same fill, solid whatever a person asked for: for a card over a picture that moves.
NSColor *MVSurfaceFill(void);
/// A line, at a strength.
NSColor *MVRule(double alpha);
BOOL MVIsDark(NSAppearance *look);

enum { MVGroundBlooms = 6 };
/// A glow on a ground: where, how far and how strongly, from the window's top left.
typedef struct {
  float x, y, reach, strength;
  uint32_t color;
} MVGroundBloom;
typedef struct {
  uint32_t ground;
  int count;
  MVGroundBloom blooms[MVGroundBlooms];
} MVGroundPlan;
/// The palette's ground for a look, its colours turned for a place.
void MVGroundOf(BOOL dark, NSInteger place, MVGroundPlan *plan);
/// A few pixels of it, for a layer to stretch. Caller owns it.
CGImageRef MVPaintGround(const MVGroundPlan *plan) CF_RETURNS_RETAINED;
/// A still fine grain, as a layer's colour.
CGColorRef MVGrain(void);
/// A symbol in its own ink: AppKit dims a template in a window behind others, and leaves this as it is.
NSImage *_Nullable MVSymbol(NSString *name, NSColor *color, CGFloat size, NSFontWeight weight);
/// A symbol drawn by itself: in a window behind others AppKit fades every image in the bar, whatever its ink, and not this.
@interface MVInk : NSView
- (instancetype)initWithSymbol:(NSString *)symbol color:(NSColor *)color size:(CGFloat)size;
- (void)paint:(NSString *)symbol color:(NSColor *)color;
@property(nonatomic) CGFloat size;
@end

/// Words for a screen reader, in the Mac's language.
void MVAnnounce(NSString *words);
/// What a screen reader was last told, for a test.
NSString *_Nullable MVLastAnnounced(void);
/// One small spring for something found: nothing for a person who asked for less motion.
/// Once, from this scale to its own, about its centre.
void MVPulse(NSView *view, double scale);
/// A spring that comes to rest, and where the system has none, below macOS 14, the same move eased.
CABasicAnimation *MVSpring(NSString *keyPath, double seconds, double bounce);
/// Whether a person has left motion on.
BOOL MVMoves(void);
/// As if a person had asked for less motion, or had not: a test's way to either, as that setting is the whole Mac's.
/// Held, a clock stands too, at the moment it was held, so that a time gone reads the same in each picture of it.
void MVHoldStill(BOOL held);
/// Now, as a clock that says the time gone counts it: the moment motion was held, while a test holds it.
NSDate *MVNow(void);
/// Opacity to `to`; at once for a person who asked for less motion.
void MVFade(CALayer *layer, double from, double to, double seconds);
/// What is drawn next comes in over what was, under `key`; at once for a person who asked for less motion.
void MVCrossfade(CALayer *layer, NSString *key, double seconds);

/// A click on a window not in use is the click a person meant: without this its first click on any control only made the
/// window the one in use, with nothing to show for it, and this window is usually not the one in use.
@interface MVBarButton : NSButton
@end

/// What a device is at, in the toolbar. A click on it shows the stream's numbers.
@interface MVCapsule : MVBarButton
- (void)show:(MVStatusLine *)line;
/// What it says now.
@property(nonatomic, readonly) NSString *words;
/// How wide its words make it, and its fewer ones, said where the bar has no room for all: all are where the pointer rests.
@property(nonatomic, readonly) double needs, briefNeeds;
/// The widest it may stand on the bar as it is, unlimited where the bar says nothing; and the least its fewer words have
/// even so, where the bar lets a control go before them.
@property(nonatomic) double most, least;
/// Live, with nothing beside it: its symbol is enough where the device's name needs the room.
@property(nonatomic, readonly) BOOL calm;
@end

/// The status capsule at its widest, which a bar's title leaves room for.
static const double MVCapsuleWidest = 220;
/// And with its symbol alone.
static const double MVCapsuleLeast = 38;

NS_ASSUME_NONNULL_END
