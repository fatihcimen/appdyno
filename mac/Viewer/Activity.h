// The Activity pane's list: a row that draws its own words, as a list of thousands needs.
#import "Network.h"
#import "Outline.h"

NS_ASSUME_NONNULL_BEGIN

/// A time of day as this Mac sets one out, to the second.
NSString *MVClockOf(double ms);
/// A row of the Activity list, a call or the heading of a run of them: its mark, its words, a line beneath and a figure
/// at its end, drawn by itself as a cell of the Network window is, so that a screen of rows is made and drawn in a few
/// milliseconds. A screen reader has its words whole; a heading is a button that opens or closes its run.
@interface MVActivityCell : MVNetworkCell
- (void)showTitle:(NSString *)title line:(NSString *)line end:(nullable NSString *)end mark:(nullable NSImage *)mark heading:(BOOL)heading;
/// The row whole, as a screen reader reads it.
@property(nonatomic, copy) NSString *says;
@property(nonatomic, copy, nullable) void (^onPress)(void);
@end

/// What a test reads of the pane.
@interface MVActivityPane (Apps)
/// The apps the device lists, as the Apps pane is told them: each call names an app by its name, not its id.
- (void)showApps:(NSDictionary *)message;
@end

/// All that happened on the device, and the choice of what of it is listed.
@interface MVActivityPane (Events)
/// An AI client's work alone, as runs of it; and what failed alone.
- (void)showClient;
- (void)showProblems;
- (void)showAll;
/// The list of all of it by time, and a row of it chosen as a click chooses it.
@property(nonatomic, readonly) MVOutline *eventList;
- (void)chooseRow:(NSInteger)row;
@end

@interface MVActivityPane (Seen)
/// Each row as it is drawn, its title and the line beneath it.
- (NSArray<NSString *> *)rowsSeen;
@end

NS_ASSUME_NONNULL_END
