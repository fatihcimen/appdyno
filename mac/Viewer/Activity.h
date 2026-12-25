// The Activity pane's list: a row that draws its own words, as a list of thousands needs.
#import "Network.h"

NS_ASSUME_NONNULL_BEGIN

/// One call, its words made once: a list of thousands draws them, and a search reads them, without saying them again.
@interface MVCall : NSObject
/// What the list knows it by from one telling to the next: its number among the calls the pane took.
@property(nonatomic, copy) NSString *key;
@property(nonatomic) double at, end;
@property(nonatomic) BOOL failed;
@property(nonatomic, copy) NSString *title, *line, *says, *client, *found;
@end

@class MVOutlineRow;

/// Calls close together by one client, under a heading.
@interface MVRun : NSObject
/// What the list knows it by: its first call's, as it began, kept as the oldest calls go.
@property(nonatomic, copy) NSString *key;
@property(nonatomic) NSMutableArray<MVCall *> *calls;
@property(nonatomic) NSUInteger failed;
/// When its latest call ended: a call that comes more than a pause after it begins a run of its own.
@property(nonatomic) double end;
@property(nonatomic, copy) NSString *client;
/// Its heading on the list, once listed.
@property(nonatomic, nullable) MVOutlineRow *row;
@end

/// Calls as the parent tells them, each in a person's words.
NSArray<MVCall *> *MVCallsOf(NSArray *told);
/// A call's words with each app the device lists by its name: `Launched dev.appdyno.fixture` reads Launched appdyno
/// fixture. Words of no dot are an element's, and stay.
void MVNameApps(MVCall *call, NSDictionary<NSString *, NSString *> *names);
/// A time of day as this Mac sets one out, to the second.
NSString *MVClockOf(double ms);
/// Who a run is of, as its heading names it: the client, or an AI client where none said its name.
NSString *MVRunClient(MVRun *run);
/// How many calls a run holds, and what its heading says under that: from when to when, and how many failed.
NSString *MVRunCount(MVRun *run);
NSString *MVRunLine(MVRun *run);
/// A call as Copy puts it on the pasteboard, its row's two lines on one; and a run, its heading's words, then each call,
/// oldest first.
NSString *MVCallText(MVCall *call);
NSString *MVRunText(MVRun *run);

/// A row's height at the size a person chose for the panes' text: 38 points at their own.
CGFloat MVActivityRowHeight(void);
/// A row of the Activity list, a call or the heading of a run of them: its mark, its words, a line beneath and a figure
/// at its end, drawn by itself as a cell of the Network window is, so that a screen of rows is made and drawn in a few
/// milliseconds. A screen reader has its words whole; a heading is a button that opens or closes its run.
@interface MVActivityCell : MVNetworkCell
- (void)showTitle:(NSString *)title line:(NSString *)line end:(nullable NSString *)end mark:(nullable NSImage *)mark heading:(BOOL)heading;
/// The row whole, as a screen reader reads it.
@property(nonatomic, copy) NSString *says;
@property(nonatomic, copy, nullable) void (^onPress)(void);
@end

/// Record Flow and the words beside it, and while it records its steps and when it began, counted each second it shows.
@interface MVActivityPane () {
  NSButton *_record;
  NSTextField *_recording;
  NSArray *_recorded;
  NSDate *_since;
  NSTimer *_tick;
  BOOL _on;
}
@end

/// What the pane makes and asks of it.
@interface MVActivityPane (RecordParts)
- (NSView *)makeRecord;
/// Its time counted while the pane is in a window, and not otherwise.
- (void)keepTime;
@end

/// What a test reads of the pane.
@interface MVActivityPane (Apps)
/// The apps the device lists, as the Apps pane is told them: each call names an app by its name, not its id.
- (void)showApps:(NSDictionary *)message;
@end

@interface MVActivityPane (Seen)
/// Each row as it is drawn, its title and the line beneath it.
- (NSArray<NSString *> *)rowsSeen;
@end

NS_ASSUME_NONNULL_END
