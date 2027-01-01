// What the checks of Tests share: what the page asked of the parent, a press, and what it says.
#import "HubParts.h"
#import "Place.h"

NS_ASSUME_NONNULL_BEGIN

/// All the hub said to its parent, since it was last forgotten.
@interface MVTestsHeard : NSObject
/// What it asked of the hub's services, and what it sent of its own.
@property(nonatomic) NSMutableArray<NSDictionary *> *asks, *sent;
- (nullable NSDictionary *)asked:(NSString *)what;
@property(nonatomic, readonly) NSArray<NSDictionary *> *goals;
- (void)forget;
@end
MVTestsHeard *MVHearTests(void);

NSDictionary *MVTestsDevice(NSString *id, NSString *name, NSString *state);
/// A run, a bug, a slower launch, a run on several devices and a measure that could not be judged, newest first.
NSArray<NSDictionary *> *MVTestsResults(void);
/// Tests' first page, and in SelfTestTestsBehind.m the pages behind it, with what the hub does for them.
void MVCheckTestsPage(void);
void MVCheckTestsBehind(void);
/// The device and the app, chosen on any of its pages.
void MVCheckTestsChoice(void);
/// Run My Tests after a run that failed.
void MVCheckTestsFailed(void);
/// Did the App Get Slower?, by what its two builds are called and how far it is.
void MVCheckTestsBuilds(void);
/// Its first page with results, and the pages behind it as work on them stands, each shown to `look` by its name.
void MVSweepTests(MVHub *hub, void (^look)(NSString *page));
/// Tests chosen, with all its parts come.
void MVOpenTests(MVHub *hub);
void MVPressTests(MVHub *hub, NSString *name);
NSString *MVTestsWords(MVHub *hub);
/// A comparison as the parent tells it: which steps are done, and what is under way or was refused.
void MVTellComparison(MVHub *hub, NSArray<NSString *> *done, NSDictionary *more);
/// The first device's window, stood in the hub's room as its parent stands it there.
MVStage *MVStandTests(MVHub *hub);
/// No word of the window's own is cut on a page made anew, in either language, narrow and as wide as it reads well.
void MVCheckTestsFits(NSString *name, NSView * (^make)(void));

NS_ASSUME_NONNULL_END
