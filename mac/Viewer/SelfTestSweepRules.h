// The sweep's rules on what a person who hears the window is told, and on a fold's triangle, in a file of their own
// beside the sweep.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@class MVHub, MVWindow;

/// Every control under a view that shows and that a person who hears the window would hear nothing of.
void MVSweepUnheard(NSView *view, NSMutableOrderedSet<NSString *> *found);
/// Every field under a view whose hint is wider than its room for it: a hint that ends in an ellipsis hints at half.
void MVSweepHints(NSView *view, NSMutableArray<NSString *> *cut);
/// The first rule finds a switch, a pop-up, a field and a slider with no label on the control, whatever they hold.
void MVCheckUnheardRule(void);
/// What an element VoiceOver meets answers when asked, if it is of the kind asked for, or nil: a proxy AppKit stands in
/// for a cell answers some questions only.
id _Nullable MVAnswer(id element, SEL question, Class kind);
/// Every button under a view drawn as AppKit's disclosure triangle, but an outline's own, by `surface`: it holds a key's
/// press 138 ms as it turns, and sends its action only then, where MVFoldButton turns at once.
void MVSweepTurning(NSView *view, NSString *surface, NSMutableOrderedSet<NSString *> *found);

/// AI Clients as the parent lists them, a client of each state.
NSDictionary *MVTestClients(void);
/// A Test of the second of them, a line for each step, its screen's as named: `going`, `open` with a device to read, or `failed`.
NSDictionary *MVTestSteps(NSString *screen);

/// How a picture's name says its look.
NSString *MVSweepLookNamed(NSAppearanceName appearance);
/// The numbers beside a device in a window of its own, awaited and then read.
void MVSweepNumbers(MVWindow *window);
/// SelfTestLighter.m's: a light device's features, open in the sheet that makes one, and in the sheet of one that exists.
void MVSweepLighter(MVHub *hub, NSWindow *window);
/// Devices an agent holds, as the hub stands while one drives them, beside one that a client could not read.
void MVSweepHeld(MVHub *hub, NSArray<NSDictionary *> *devices);
/// Help as it stands with two of its topics open: each is closed until it is pressed.
void MVSweepTopics(MVHub *hub, NSWindow *window);

NS_ASSUME_NONNULL_END
