// What a request's card in the Network pane is made of beside its text: its head, how its time was spent, row by row,
// a JSON body as a tree, and a picture.
#import "Choices.h"
#import "Network.h"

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

/// A page of a request's card, under one of its tabs, made as that first shows.
@protocol MVCardPage <NSObject>
/// It shows these parts of the request `entry`; told again of the same request, what was opened, chosen, looked for and in
/// sight stays.
- (void)showParts:(NSDictionary *)parts of:(NSDictionary *)entry;
/// The words the list was searched by, which its find begins with where it has them.
@property(nonatomic, copy) NSString *listWords;
/// Edit's find: the field, the next place, the one before; and whether one would do anything.
- (void)find:(NSTextFinderAction)action;
- (BOOL)finds:(NSTextFinderAction)action;
/// What it shows, as a person reads it.
@property(nonatomic, readonly) NSString *shown;
@end

/// A body of a request, sent or received: a JSON one as a tree, as its text or as its shape, as a person chose last, any
/// other as its text, a picture drawn; under a bar with what it is, what is looked for in it, and Copy.
@interface MVBodyView : NSView <MVTakesTextSize, MVCardPage>
/// It is the body that was sent, and not the one that came back.
@property(nonatomic) BOOL sent;
/// The words in its find field.
@property(nonatomic, copy) NSString *words;
/// A value's requests alone are asked for, or a rule that answers with another in the place of the one at a path; and why
/// no rule can be made now, nil where one can.
@property(nonatomic, copy, nullable) void (^onOnly)(NSString *value);
@property(nonatomic, copy, nullable) void (^onAnswer)(NSString *path);
@property(nonatomic, copy, nullable) NSString *_Nullable (^whyNoRule)(void);
/// What a person makes of one field of the request, by the name of what is made of it: `networkWhere`, a condition of the
/// list. The field is as a condition is of it: `header` or `json`, its name or its path, and its value where that shows.
@property(nonatomic, copy, nullable) void (^onField)(NSString *name, NSDictionary<NSString *, NSString *> *field);
/// There is no body, and it says why; what it says the body is; which place of how many; and the path of the value chosen.
@property(nonatomic, readonly) BOOL isBare;
@property(nonatomic, readonly) NSString *kind, *count, *path;
/// The ink a piece of what it shows is drawn in, where it first stands: for its check.
- (nullable NSColor *)inkOf:(NSString *)piece NS_SWIFT_NAME(ink(of:));
@end

/// A request's headers, what came back and what was sent, each a name and its value, and a find over them.
@interface MVHeadersPage : NSView <MVCardPage>
/// A value's requests alone are asked for.
@property(nonatomic, copy, nullable) void (^onOnly)(NSString *value);
@property(nonatomic, copy, nullable) void (^onField)(NSString *name, NSDictionary<NSString *, NSString *> *field);
/// Which place of how many its find is at.
@property(nonatomic, readonly) NSString *count;
@end

/// What a request sent: what its address asks, what a GraphQL one does, and its body under them.
@interface MVRequestPage : NSView <MVCardPage>
@property(nonatomic, readonly) MVBodyView *body;
@end

/// A socket's or a stream's messages, with the words they are sought by over them.
@interface MVMessagesPage : NSView <MVTakesTextSize, MVCardPage>
/// The messages as the parent gave them last; and whether what keeps them can be read, a capture or a file.
@property(nonatomic, copy, nullable) NSDictionary *said;
@property(nonatomic) BOOL live;
/// They are asked for again: the words they are sought by changed.
@property(nonatomic, copy, nullable) void (^onSeek)(void);
@property(nonatomic, readonly) NSString *words;
/// Another request's now: what was said and sought is let go.
- (void)forget;
@end

/// A request on a card beside an earlier one, or one chosen with it: which it is, what was asked of the parent of the two
/// and what it said. It asks once for each two; what is said of two asked before is let go.
@interface MVCardChanges : NSObject
/// The request shown and those it can be compared with, the one it is first, where a person chooses none; `beside`: that
/// one was chosen in the list beside it.
- (void)show:(NSDictionary *)entry others:(NSArray<NSDictionary *> *)others beside:(nullable NSString *)key;
@property(nonatomic, readonly) NSArray<NSDictionary *> *others;
/// The one it is compared with, by its key: the first, or the one a person chose.
@property(nonatomic, readonly, nullable) NSString *against;
- (void)choose:(NSString *)key;
/// The parent is asked, unless it was of these two; once more as real values show or hide; and what it said, whether
/// that is of these.
- (void)ask;
- (void)askAgain;
/// What it said is let go, and is asked for again; the one a person chose to compare with stays.
- (void)untell;
- (void)forget;
@property(nonatomic, copy, nullable) void (^onAsk)(NSString *key);
- (BOOL)tell:(NSDictionary *)compared;
@property(nonatomic, readonly, nullable) NSDictionary *told;
/// How many places differ, those headers left out that always do; nil till it is known, and where none does.
@property(nonatomic, readonly, nullable) NSString *count;
@end

/// What differs between a card's request and another, under a pop-up that names that one and holds the rest.
@interface MVChangesPage : NSView <MVTakesTextSize, MVCardPage>
@property(nonatomic, nullable) MVCardChanges *changes;
/// A person chose another to compare with, by its key.
@property(nonatomic, copy, nullable) void (^onChoose)(NSString *key);
/// A person asked for a rule that gives the request shown the answer of that one, which worked; and why none can be made.
@property(nonatomic, copy, nullable) void (^onAnswer)(NSString *key);
@property(nonatomic, copy, nullable) NSString *_Nullable (^whyNoRule)(void);
/// Each of its rows as Copy writes it.
@property(nonatomic, readonly) NSArray<NSString *> *lines;
@end

/// Which of a list a request can be compared with, the one it is first: the one it was sent again from; of a problem,
/// the last of its endpoint that worked; then the earlier ones there, the latest first. And the first request of each endpoint there, by its key.
NSArray<NSDictionary *> *MVNetworkEarlier(NSDictionary *entry, NSArray<NSDictionary *> *entries);
/// Of a problem, the key of the last request like it that worked, whose answer a rule may give it instead.
NSString *_Nullable MVNetworkWorkedLike(NSDictionary *entry, NSArray<NSDictionary *> *entries);
NSDictionary<NSString *, NSString *> *MVNetworkFirsts(NSArray<NSDictionary *> *entries);

@class MVWaterfall;
/// How a request's time was spent, over when it was made and what is known of its connection.
@interface MVTimingPage : NSView <MVCardPage>
@property(nonatomic, readonly) MVWaterfall *fall;
@end

/// The tabs of the card, in one row on the line its page begins at.
@interface MVCardTabs : NSView <MVTakesTextSize>
/// The tabs there are, by the names of their pages, in the order they stand.
- (void)offer:(NSArray<NSString *> *)names;
@property(nonatomic, readonly) NSArray<NSString *> *offered;
/// The one that shows; and a person chose another, or went to the next one or the one before.
@property(nonatomic, copy) NSString *chosen;
@property(nonatomic, copy, nullable) void (^onChoose)(NSString *name);
- (void)step:(NSInteger)places;
/// How many of what it holds, after its words.
- (void)setCount:(nullable NSString *)count of:(NSString *)name;
@end

/// The next tab of the card and the one before, as the Network menu has them: `tabStepped:` of `target`, by their tags.
NSArray<NSMenuItem *> *MVNetworkTabItems(id target);

/// What is done with a value of a JSON body, as its menu and the Network menu have it: aimed at `target`, or with none at
/// whatever has the keyboard.
NSArray<NSMenuItem *> *MVJsonTreeItems(id _Nullable target);

/// Why a part of a request has no body to show: what came back, or what was sent.
NSString *MVNetworkBodyNone(NSDictionary *parts, NSDictionary *entry, BOOL answer);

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
/// What the session says of its connection, each a name and what it is.
NSArray<NSArray<NSString *> *> *MVNetworkFacts(NSDictionary *timings);

/// A picture a request sent or got, in the well in place of its text: drawn whole, as large as it is or as the well.
@interface MVBodyPicture : NSImageView
/// Draws the picture the bytes in base64 hold; NO where they hold none that draws, and it shows nothing. A large one is
/// decoded off the main thread, and draws as soon as it is.
- (BOOL)showBase64:(NSString *)base64;
/// What it is, as its kind and its size in pixels: `PNG · 120 × 80`.
@property(nonatomic, readonly) NSString *said;
@end

/// The head of a request's card: how it ended, what it is called by, why it failed, and what is done with it most.
@interface MVNetworkHead : NSView <MVTakesTextSize>
- (void)showEntry:(NSDictionary *)entry;
/// A deed was chosen, by a button of its own or in More, by its name; and why one cannot act now, as the pane says.
@property(nonatomic, copy, nullable) void (^onDeed)(NSString *name);
@property(nonatomic, copy, nullable) NSString *_Nullable (^whyOff)(NSString *name);
/// Real values show, which a copy's words say.
@property(nonatomic) BOOL real;
/// What acts on a capture is off while none runs, with why: the capture ended where `why` is nil.
- (void)showLive:(BOOL)live why:(nullable NSString *)why;
/// How high it stands in a card that gives it this width, and is itself this high.
- (CGFloat)highIn:(NSSize)card;
/// How it ended, its figures, its method and path, its host and its reason, as a person reads them, the path whole.
@property(nonatomic, readonly) NSString *said;
@end

/// Why a picture's bytes are not there to draw, where the headers say it is one; nil where they do not.
NSString *_Nullable MVNetworkPictureNotKept(id headers, double size);

NS_ASSUME_NONNULL_END
