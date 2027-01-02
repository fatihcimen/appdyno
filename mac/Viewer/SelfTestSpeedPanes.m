// The Inspector's Logs, Data and Views panes with a long session's data, each act timed by the longest it holds the main
// thread, from the act to the window drawn and committed, and each pass after it where its work is made off the main
// thread: a log of 10,000 lines coming, a search of one letter over what it keeps and its text made Large and Small
// again; a query's 5,000 rows shown, scrolled to the last and their text made Large and Small again; 3,000 views read,
// read again with a row closed, and searched, and how long each read takes to show. Each is judged by its own budget
// where APPDYNO_SPEED_BUDGETS asks, as the rest of the hub's times are, and never above a load of 60. Then the pages of
// Tests behind its first, as each is first opened.
#import "SelfTest.h"
#import "SelfTestTestsPage.h"

/// What a person does to a pane with a long session's data: the longest of three runs, and a fifth more, to the next whole
/// millisecond; none past a hitch. The log: 24.1 coming, 22.2 searched, 17.1 at a text size. The data: 48.6 shown, 9.0
/// scrolled, 27.8 at a text size. The views: 40.9 shown, 21.3 searched, and 93.9 read again, held at 100, the most a pass
/// may hold.
static const double kLogComingMs = 29, kLogSearchMs = 27, kLogSizeMs = 21;
static const double kGridShownMs = 59, kGridScrolledMs = 11, kGridSizeMs = 34;
static const double kViewsShownMs = 50, kViewsAgainMs = 100, kViewsFoundMs = 26;
/// A page of Tests, or a part a person opens on it: a pass a person does not feel.
static const double kTestsPageMs = 50;

/// The time `key` took, and its budget.
static NSString *stood(NSDictionary *took, NSString *key, double budget) {
  return [NSString stringWithFormat:@"%@ %.1f ms (budget %.0f ms)", key, [took[key] doubleValue], budget];
}

static BOOL within(NSDictionary *took, NSString *key, double budget) {
  return [took[key] doubleValue] < budget;
}

/// Each page behind the first of Tests as it is first opened, and what a person opens on it: its parts come a pass each,
/// and the longest pass of each act is what is felt.
static void checkTestsPages(void) {
  MVHub *hub = MVOpenHub(NO);
  MVTestsPane *tests = hub.testsPane;
  NSDictionary *device = MVTestsDevice(@"SIM-A", @"iPhone 17", @"running");
  [hub show:@{@"devices": @[device]}];
  MVOpenTests(hub);
  [tests fillDevice:device];
  [tests chooseApp:@"com.acme.shop" folder:@"/flows"];
  // both builds measured: the page then has its answer over its steps, the most it holds
  [tests showResults:@{@"rows": MVTestsResults(),
                       @"flows": @{@"folder": @"/flows", @"count": @6},
                       @"compared": @{@"app": @"com.acme.shop", @"measure": @"launch", @"stands": @"compared", @"verdict": @"slower", @"percent": @18, @"before": @812, @"now": @958, @"unit": @"ms", @"samples": @{@"before": @15, @"now": @5}, @"runs": @3, @"at": @1}}];
  void (^press)(NSString *) = ^(NSString *name) {
    NSButton *button = MVFindControl(tests, name);
    [button sendAction:button.action to:button.target];
  };
  // as a person comes to it: the first page whole, which those behind it are made after
  MVPumpUntil(5, ^BOOL {
    return !MVPassesDue();
  });
  NSArray<NSString *> *acts = @[@"run", @"on:several", @"testsRegression", @"slower", @"testsMeasures"];
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  double longest = 0;
  for (NSString *act in acts) {
    double ms = MVLongestPassMs(
        nil, ^{ [@[@"run", @"slower"] containsObject:act] ? [tests openPage:act] : press(act); }, ^{ MVPumpUntil(5, ^BOOL { return !MVPassesDue(); }); MVPump(0.05); });
    longest = MAX(longest, ms);
    [said addObject:[NSString stringWithFormat:@"%@ %.1f", act, ms]];
  }
  // a time is of what came: every part of both pages stood
  BOOL came = [tests.page isEqual:@"slower"] && MVFindControl(tests, @"testsWhy") && MVFindControl(tests, @"run:dashboard");
  MVJudgeTime(@"speed: each page behind Tests' first and each part opened on it, the first time, within a pass a person does not feel", came && longest < kTestsPageMs, [NSString stringWithFormat:@"%@ ms, each its longest pass (budget %.0f ms), all came %d", [said componentsJoinedByString:@", "], kTestsPageMs, came]);
  [hub.room.window orderOut:nil];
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
  checkTestsPages();
}
