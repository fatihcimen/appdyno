// The hub's goals: the place that opens one on a device, and the steps that stand beside the device as it is followed.
#import "Place.h"

NS_ASSUME_NONNULL_BEGIN

/// Goals: what a person can follow from start to end, each opened on the device chosen last.
@interface MVGoalsPane : NSView
/// The device a goal opens on: one that runs, else none.
- (void)fillDevice:(nullable NSDictionary *)device;
/// The devices the hub lists, which its head offers, those that run to be chosen; a person's choice there is the hub's.
@property(nonatomic, copy) NSArray<NSDictionary *> *devices;
@property(nonatomic, copy, nullable) void (^onDevice)(NSDictionary *device);
/// A card's Open, with what it asks of the parent: the hub sends it, and stands the device up once it is open.
@property(nonatomic, copy, nullable) void (^onOpen)(NSDictionary *ask);
/// The goal of that name, brought into sight on the page and pointed out: another page led to it.
- (void)showGoal:(NSString *)path;
/// Another goal is open on the device, by its title: the card asked for says so, and offers to close it.
- (void)heardOther:(NSString *)title;
/// For a test: the file a person would pick for a goal, by the goal's name.
- (void)chooseFlow:(NSString *)file for:(NSString *)goal;
@end

/// A goal's steps, beside the device it is followed on, each ticked by what the parent reads there.
@interface MVPathPane : NSView
/// The goal as the parent says it stands; nil: none is open there.
- (void)show:(nullable NSDictionary *)view serial:(NSString *)serial;
/// A step's button opens a pane of the device's Inspector, by the index `showPane:` takes.
@property(nonatomic, copy, nullable) void (^onPane)(NSInteger pane);
/// What the steps show, for a test: each step's title, state and line.
@property(nonatomic, readonly) NSArray<NSDictionary *> *items;
@end

/// What the hub does with a goal: opens it, shows where the device chosen stands in one, and lets it go.
@interface MVHub (Goals)
@property(nonatomic, readonly) MVGoalsPane *goalsPane;
/// What the parent says of a goal on a device.
- (void)showPath:(NSDictionary *)message;
/// A goal's steps stand beside the device chosen, or go: the parent tells the goal of each device as it is chosen.
- (void)standPath:(BOOL)on;
/// Sent to the parent, whose answer stands the device up.
- (void)openGoal:(NSDictionary *)ask;
/// The bar went to the other of two devices standing, with no word to the parent that it was chosen: its goal is asked for.
- (void)askPathOf:(NSString *)serial;
@end

NS_ASSUME_NONNULL_END
