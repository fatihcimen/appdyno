// The Inspector's Logs, Data and Views panes with a long session's data, each act timed by the longest it holds the main
// thread, from the act to the window drawn and committed, and each pass after it where its work is made off the main
// thread: a log of 10,000 lines coming, a search of one letter over what it keeps and its text made Large and Small
// again; a query's 5,000 rows shown, scrolled to the last and their text made Large and Small again; 3,000 views read,
// read again with a row closed, and searched, and how long each read takes to show. Each is judged by its own budget
// where APPDYNO_SPEED_BUDGETS asks, as the rest of the hub's times are, and never above a load of 60.
#import "SelfTest.h"

/// What a person does to a pane with a long session's data: the longest of three runs, and a fifth more, to the next whole
/// millisecond; none past a hitch. The log: 24.1 coming, 22.2 searched, 17.1 at a text size. The data: 48.6 shown, 9.0
/// scrolled, 27.8 at a text size. The views: 40.9 shown, 21.3 searched, and 93.9 read again, held at 100, the most a pass
/// may hold.
static const double kLogComingMs = 29, kLogSearchMs = 27, kLogSizeMs = 21;
static const double kGridShownMs = 59, kGridScrolledMs = 11, kGridSizeMs = 34;
static const double kViewsShownMs = 50, kViewsAgainMs = 100, kViewsFoundMs = 26;

/// The time `key` took, and its budget.
static NSString *stood(NSDictionary *took, NSString *key, double budget) {
  return [NSString stringWithFormat:@"%@ %.1f ms (budget %.0f ms)", key, [took[key] doubleValue], budget];
}

static BOOL within(NSDictionary *took, NSString *key, double budget) {
  return [took[key] doubleValue] < budget;
}

void MVCheckPanesSpeed(void) {
  MVWindow *window = [MVWindow new];
  window.behind = YES;
  [window configure:@{@"title": @"panes",
                      @"look": @{@"controls": @[@"home"]}}];
  [window.nsWindow setContentSize:NSMakeSize(1200, 800)];
  // what a pane asks goes nowhere: no parent answers here
  for (NSView<MVAsks> *pane in @[window.inspector.logs, window.inspector.data, window.inspector.views])
    pane.onSend = ^(__unused NSDictionary *message) {
    };
  NSDictionary *log = MVLogTimes(window);
  MVJudgeTime(@"speed: a log of 10,000 lines coming, 2,000 a read, each read within its budget", within(log, @"coming", kLogComingMs), stood(log, @"coming", kLogComingMs));
  MVJudgeTime(@"speed: a search of one letter over the 2,500 lines a log keeps, within its budget", within(log, @"letter", kLogSearchMs), stood(log, @"letter", kLogSearchMs));
  MVJudgeTime(@"speed: the log's text made Large and Small again, each within its budget", within(log, @"large", kLogSizeMs) && within(log, @"small", kLogSizeMs), [NSString stringWithFormat:@"%@, %@", stood(log, @"large", kLogSizeMs), stood(log, @"small", kLogSizeMs)]);
  [window showPane:MVPaneData];
  NSDictionary *grid = MVDataGridTimes(window, window.inspector.data);
  MVJudgeTime(@"speed: a query's 5,000 rows shown, and scrolled to the last, each within its budget", within(grid, @"shown", kGridShownMs) && within(grid, @"scrolled", kGridScrolledMs), [NSString stringWithFormat:@"%@, %@", stood(grid, @"shown", kGridShownMs), stood(grid, @"scrolled", kGridScrolledMs)]);
  MVJudgeTime(@"speed: the Data pane's text made Large and Small again with 5,000 rows shown, each within its budget", within(grid, @"large", kGridSizeMs) && within(grid, @"small", kGridSizeMs), [NSString stringWithFormat:@"%@, %@", stood(grid, @"large", kGridSizeMs), stood(grid, @"small", kGridSizeMs)]);
  [window showPane:MVPaneViews];
  NSDictionary *views = MVViewsTimes(window);
  // shortcut: how long the read takes to land is said, not judged, until a settled run beside the main thread's build
  // gives it a budget
  MVJudgeTime(@"speed: 3,000 views read, and read again with a row closed, each holding the main thread within its budget", within(views, @"shown", kViewsShownMs) && within(views, @"again", kViewsAgainMs), [NSString stringWithFormat:@"%@, %@, landed in %.1f ms", stood(views, @"shown", kViewsShownMs), stood(views, @"again", kViewsAgainMs), [views[@"landed"] doubleValue]]);
  MVJudgeTime(@"speed: 3,000 views searched, within its budget", within(views, @"found", kViewsFoundMs), stood(views, @"found", kViewsFoundMs));
  [window.nsWindow orderOut:nil];
}
