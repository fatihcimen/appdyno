// What a request's card in the Network pane is made of beside its text: its head, how its time was spent, row by row,
// a JSON body as a tree, and a picture.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// One value of a JSON body as it was written: its key in its object, or its place in its list; its text where it holds
/// no other value, and the values it holds where it does, in the order they came.
@protocol MVJsonNode <NSObject>
@property(nonatomic, readonly) NSString *key;
/// Where it holds no other value: as it was written, a string in its quotes. An object or a list: its count.
@property(nonatomic, readonly) NSString *text;
@property(nonatomic, readonly, nullable) NSArray<id<MVJsonNode>> *children;
/// The path an agent's `read` `path`, `has=` and `set=` take to it, as `data.items[0].price`; nil where a key on the
/// way has a character such a path cannot hold.
@property(nonatomic, readonly, nullable) NSString *path;
/// What a person copies of it: a string's own characters, else the value as it was sent.
@property(nonatomic, readonly) NSString *value;
@end

/// A JSON object or list whole, every key in its order and every character as it came; nil where the text is not one,
/// is cut, or nests deeper than a person reads.
id<MVJsonNode> _Nullable MVJsonParse(NSString *text);
/// The ink of a value that holds no other, by how it is written: a string, a number, true, false and null each have one.
NSColor *MVJsonInk(NSString *value);

/// A JSON body as a tree beside its text, in the well that shows the text: a switch in the well's corner, and the tree
/// in place of the text while it is on, its rows sought by a person's words.
@interface MVJsonTree : NSView
/// Made the first time a JSON body shows: the switch beside what the well's corner says. `onSwitch` follows a press.
+ (instancetype)treeIn:(NSView *)well beside:(NSView *)corner onSwitch:(void (^)(void))onSwitch;
/// The body shown, or nil where there is none of JSON: the switch then hides, and so does the tree.
- (void)showJson:(nullable NSString *)text;
/// A person's choice, which holds from one request to the next; and whether the tree stands in the well now.
@property(nonatomic) BOOL on;
@property(nonatomic, readonly) BOOL showing;
/// The words its rows are sought by; the rows that show, each as `key: text`, a level in by two spaces; and how many match.
@property(nonatomic, copy) NSString *words;
- (void)seek;
@property(nonatomic, readonly) NSArray<NSString *> *rows;
@property(nonatomic, readonly) NSString *count;
/// Copy Value and Copy Path for the row chosen, or the row its menu opened on.
- (void)copyValue:(nullable NSMenuItem *)item;
- (void)copyPath:(nullable NSMenuItem *)item;
@end

/// Copy Value and Copy Path, as a tree's row menu and the Network menu have them: aimed at `target`, or with none at
/// whatever has the keyboard.
NSArray<NSMenuItem *> *MVJsonTreeItems(id _Nullable target);

/// How a request's time was spent, a row for each phase the session measured: each where it began and as long as it
/// took, on one scale, the wait for the server in the accent. A handshake measured within its connection stands at the
/// end of it, as it happened. One that came from the cache says so in a line of its own.
@interface MVWaterfall : NSView
/// The session's `timings` as the parent gives them; nil, or none: nothing to show, and the view says so by `shown`.
- (void)showTimings:(nullable NSDictionary *)timings;
/// Whether it has a phase or a word to show; and every phase in a line, as a person and a screen reader read it.
@property(nonatomic, readonly) BOOL shown;
@property(nonatomic, readonly) NSString *said;
/// Where each phase's bar begins and how long it is, as parts of the whole, in the order shown: for its check.
@property(nonatomic, readonly) NSArray<NSArray<NSNumber *> *> *spans;
@end

/// Where a request's phases were measured: on the probe's own connection, or as a HAR file has them.
NSString *MVNetworkMeasured(NSDictionary *timings);

/// A picture a request sent or got, in the well in place of its text: drawn whole, as large as it is or as the well.
@interface MVBodyPicture : NSImageView
/// Made as the first shows, in the well, clear of what its corner says.
+ (instancetype)pictureIn:(NSView *)well;
/// Draws the picture the bytes in base64 hold; NO where they hold none that draws, and it shows nothing.
- (BOOL)showBase64:(NSString *)base64;
/// What it is, as its kind and its size in pixels: `PNG · 120 × 80`.
@property(nonatomic, readonly) NSString *said;
@end

/// The head of a request's card: how it ended on a line of its own, whole; its address; and Actions beside it.
@interface MVNetworkHead : NSStackView
- (void)showEntry:(NSDictionary *)entry;
/// A deed of its Actions was chosen, by its name; and whether one acts now, as the pane says.
@property(nonatomic, copy, nullable) void (^onDeed)(NSString *name);
@property(nonatomic, copy, nullable) NSString *_Nullable (^whyOff)(NSString *name);
/// Real values show, which a copy's words say.
@property(nonatomic) BOOL real;
/// What acts on a capture is off while none runs, with why: the capture ended where `why` is nil.
- (void)showLive:(BOOL)live why:(nullable NSString *)why;
/// Its status, its reason and its address, as a person reads them.
@property(nonatomic, readonly) NSString *said;
@end

/// Why a picture's bytes are not there to draw, where the headers say it is one; nil where they do not.
NSString *_Nullable MVNetworkPictureNotKept(id headers, double size);

NS_ASSUME_NONNULL_END
