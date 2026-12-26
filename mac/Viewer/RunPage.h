// The run page: a test run's own page in a window of the app, with Share and Run Again at its head.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Opens a page a command wrote: a test run's on the run page, where its folder holds the run's record, any other outside.
void MVOpenPage(NSString *file);
/// What a run in `folder` is named by: its project's folder, where the run's own stands under one of appdyno's names in it,
/// and any other folder of a run, as a copy a person was sent, by its own name.
NSString *MVRunProject(NSString *folder);
/// What the hub said, where it is the run page's: what its folder holds, or how its Share or Run Again went.
BOOL MVRunPageHeard(NSDictionary *message);
/// A control of the run page, or of the sheet on it, by a real click, as a test names it: a name of the page's begins
/// `page`, and `pageAgain:<n>` is the run's file `n` in Run Again's list. `page` opens a page as Run Flows' Open does.
BOOL MVRunPagePoke(NSDictionary *message);

/// The window of the run page, once one has opened.
@interface MVRunPage : NSObject
@property(class, nonatomic, readonly, nullable) MVRunPage *shown;
@property(nonatomic, readonly) NSWindow *window;
/// The page it shows, where its web view stands now, and the facts of its run as the hub sent them.
@property(nonatomic, readonly, copy) NSString *file;
@property(nonatomic, readonly, nullable) NSURL *pageURL;
/// The web view that shows it.
@property(nonatomic, readonly) NSView *web;
@property(nonatomic, readonly, nullable) NSDictionary *facts;
/// Run Again's list: a file on a device each, tagged with its number in the run.
@property(nonatomic, readonly) NSMenu *cases;
/// What it last said of a Share or a Run Again.
@property(nonatomic, readonly) NSString *status;
@end

NS_ASSUME_NONNULL_END
