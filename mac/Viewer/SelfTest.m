// The viewer tested as it runs, with no device and no window but those kept behind: its groups of checks, one after
// another. One JSON line per check, then the verdict.
#import "SelfTest.h"
#import "Choices.h"
#import "FirstRun.h"
#import "Place.h"
#import "SelfTestChosen.h"
#import "SelfTestHub.h"
#import "SelfTestNetworkRules.h"
#import "SelfTestParts.h"
#import "SelfTestTestsPage.h"
#import "SelfTestTimeline.h"
#import "SelfTestWalk.h"
#import "Words.h"

static int gFailed;
/// When the self test began: each line says how far in it came, so a run its time limit ended says where its time went.
static uint64_t gBegan;
/// The check said last in this group: an exception came in the one after it.
static NSString *_Nullable gLastCheck;

static NSNumber *msIn(void) {
  return @((clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - gBegan) / 1000000);
}

void MVCheck(NSString *name, BOOL ok, NSString *_Nullable detail) {
  gLastCheck = name;
  NSString *refused = MVClicksRefused();
  if (!ok && refused) return MVSkip(name, refused);
  if (!ok) gFailed++;
  NSMutableDictionary *line = [@{@"check": name,
                                 @"ok": @(ok),
                                 @"ms": msIn()} mutableCopy];
  if (detail) line[@"detail"] = detail;
  MVEmit(line);
}

void MVSkip(NSString *name, NSString *why) {
  gLastCheck = name;
  MVEmit(@{@"check": name, @"skipped": why, @"ms": msIn()});
}

/// What a group may set for its checks, as the run began: an exception that ended one left them on for every group after
/// it, Turkish for English and its own size of text, and a tap left on by the last took the verdict's own line.
static void switchesBack(void) {
  MVTestTurkish(NO);
  MVTestSlowConnect(0);
  MVTestWithoutColor(-1);
  MVTestStrongContrast(-1);
  MVHoldStill(NO);
  MVTapEmits(nil);
  MVTapAsks(nil);
  MVTipsBehind(NO);
  MVFirstRunToday(nil);
  MVSetPaneText(MVPaneTextSmall);
}

/// A group of checks: one that fails after a click of its own that could not be posted says why, and an exception that
/// ends one fails by the group's name, with the check it came in, never by ending the run, so that the groups after it
/// are still checked: a run whose group ended so once said 1 failed, its checks 1,677 of 2,076. What the group let go of
/// goes at its end, and so do the windows it left ordered in: held to the run's end, by its pool and the app's list of
/// windows, they and all they held came to 7.6 GB.
static void inGroup(const char *body, void (^checks)(void)) {
  if (!MVPartTakes()) return;
  MVClicksAnew();
  @autoreleasepool {
    NSArray<NSWindow *> *before = NSApp.windows ?: @[];
    gLastCheck = nil;
    @try {
      checks();
    } @catch (NSException *e) {
      MVClicksAnew();
      NSString *name = [@(body) stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"^{}; "]];
      NSString *where = gLastCheck ? [NSString stringWithFormat:@"the check after \"%@\"", gLastCheck] : @"its first check";
      MVCheck([NSString stringWithFormat:@"group %@: ended by an exception", name], NO, [NSString stringWithFormat:@"%@: %@, in %@", e.name, e.reason, where]);
    }
    MVCloseLeft(before);
  }
  // ended or thrown, once its windows are gone: a size of text set again lays out every pane still standing
  switchesBack();
}
/// A group named by what it calls, as written: `group(^{ MVCheckStill(); })` is MVCheckStill().
#define group(checks) inGroup(#checks, checks)

int MVSelfTest(NSString *fixtures) {
  gBegan = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
  // before any check, so that one failing cannot reach this Mac's pasteboard, which is a person's
  MVPlaceBehind(YES);
  // motion as a Mac with it on has it, whatever this one asks: GitHub's runners ask for less. A check of a cut holds still
  MVHoldStill(NO);
  MVTestMotion();
  // the release's sweep judges the window's times on this Mac, and a sweep for pictures takes them: each asks nothing else
  const char *budgets = getenv("APPDYNO_SPEED_BUDGETS");
  BOOL refused = getenv("APPDYNO_VIEWER_NO_CLICKS") != NULL;
  if (getenv("APPDYNO_SWEEP_LOOK") || budgets || refused) {
    // how smoothly the hub moves, in a process of its own: each warms the other's first times, or leaves a window at work;
    // and on a Mac that gives no leave to click, a bar's buttons and a goal's steps, which once ended the run there
    if (refused) {
      group(^{ MVCheckFrame(); });
      group(^{ MVCheckPaths(); });
    } else if (getenv("APPDYNO_SWEEP_LOOK")) MVCheckSweep(fixtures);
    else if (budgets && !strcmp(budgets, "smooth")) MVCheckSmooth(fixtures);
    else MVCheckSpeed();
    MVCheckNoneOnScreen(@"the run");
    MVPartDone(gFailed);
    return gFailed ? 1 : 0;
  }
  group(^{ MVCheckNals(); });
  group(^{ MVCheckInputMaths(); });
  group(^{ MVCheckTurns(); });
  group(^{ MVCheckStats(); });
  group(^{ MVCheckPixels(); });
  group(^{ MVCheckPipe(); });
  group(^{ MVCheckRecorder(); });
  group(^{ MVCheckKeyboard(); });
  // while the process is young: what it measures is what a long life adds
  group(^{ MVCheckAged(); });
  group(^{ MVCheckFrame(); });
  group(^{ MVCheckLook(); MVCheckChosen(); });
  group(^{ MVCheckWaits(); });
  group(^{ MVCheckToast(); MVCheckTitles(); });
  group(^{ MVCheckPaneHeads(); });
  group(^{ MVCheckPaneParts(); });
  group(^{ MVCheckPerfPane(); });
  group(^{ MVCheckFlow(); });
  group(^{ MVCheckFlowExport(); });
  group(^{ MVCheckShell(); });
  group(^{ MVCheckConnecting(); });
  group(^{ MVCheckInspectorWidth(); });
  group(^{ MVCheckStill(); });
  group(^{ MVCheckFold(); });
  group(^{ MVCheckDots(); });
  group(^{ MVCheckKept(); });
  group(^{ MVCheckPlaces(); });
  group(^{ MVCheckPaths(); });
  group(^{ MVCheckTestsPage(); });
  group(^{ MVCheckTestsBehind(); });
  group(^{ MVCheckTestsChoice(); });
  group(^{ MVCheckTestsFailed(); });
  group(^{ MVCheckTestsBuilds(); });
  group(^{ MVCheckConnect(); });
  group(^{ MVCheckHubDevices(); });
  group(^{ MVCheckHubOpen(); });
  group(^{ MVCheckHarWindow(); });
  group(^{ MVCheckKeys(); });
  group(^{ MVCheckWalkActs(); });
  group(^{ MVCheckMenuWalk(); });
  group(^{ MVCheckBar(); });
  group(^{ MVCheckPlaceDevice(); });
  group(^{ MVCheckNewSystems(); MVCheckLighter(); });
  group(^{ MVCheckUpdates(); });
  group(^{ MVCheckSettings(); });
  group(^{ MVCheckProblem(); });
  group(^{ MVCheckLinks(); });
  group(^{ MVCheckPush(); });
  group(^{ MVCheckPushLines(); });
  group(^{ MVCheckDevice(); });
  group(^{ MVCheckTimeline(); });
  group(^{ MVCheckEvents(); });
  MVPartBegins(2);
  group(^{ MVCheckPanes(); });
  group(^{ MVCheckNetworkRuleForms(fixtures); });
  group(^{ MVCheckNetworkRuleTakes(); MVCheckNetworkProblems(fixtures); MVCheckNetworkStopped(); });
  group(^{ MVCheckViews(fixtures); });
  group(^{ MVCheckOutline(); });
  group(^{ MVCheckData(); });
  group(^{ MVCheckDesign(); });
  group(^{ MVCheckAsk(); });
  group(^{ MVCheckWelcome(fixtures); });
  group(^{ MVCheckRunPage(); });
  group(^{ MVCheckPool(); });
  group(^{ MVCheckSpeed(); });
  group(^{ MVCheckSmooth(fixtures); });
  MVPartBegins(3);
  group(^{ MVCheckSweep(fixtures); });
  group(^{ MVCheckBroken(); });
  group(^{ MVCheckCodec(NO); });
  group(^{ MVCheckCodec(YES); });
  group(^{ MVCheckHevc444(fixtures); });
  // the one way to a board, not the general board's count: that is the whole Mac's, and anything else copying moves it
  MVCheck(@"pasteboard: a viewer kept behind copies to a board of its own", ![MVPlaceBoard().name isEqual:NSPasteboardNameGeneral], nil);
  MVCheckNoneOnScreen(@"the run");
  MVPartDone(gFailed);
  return gFailed ? 1 : 0;
}
