// Help, Report a Problem: the report `record_session` `kind: bug` writes, shown whole before anything leaves this Mac.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Asks the hub to write the report: the same command an agent's call runs, `appdyno record-session bug write`.
void MVReportProblem(void);
/// What the hub said, where it is the report's: it shows the file it wrote, with Copy and Open GitHub. Nothing is sent.
BOOL MVProblemHeard(NSDictionary *message);
/// The window of the report, once one has shown, and its text.
NSWindow *_Nullable MVProblemWindow(void);
NSString *MVProblemText(void);
/// Its buttons, by their names: `problemCopy`, `problemOpen`, `problemClose`.
void MVProblemPress(NSString *name);

NS_ASSUME_NONNULL_END
