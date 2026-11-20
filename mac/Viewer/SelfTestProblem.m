// Help, Report a Problem: the hub is asked for the report an agent's call writes, the file is shown whole, Copy goes to
// the window's own board, Open GitHub opens the link the command gave, and nothing else leaves.
#import "HubParts.h"
#import "Place.h"
#import "ProblemReport.h"
#import "SelfTest.h"
#import "Settings.h"
#import "Words.h"

void MVCheckProblem(void) {
  MVHub *hub = [[MVHub alloc] initWithShow:MVShowBehind poses:NO];
  NSMenu *help = MVHubMenu(hub).itemArray.lastObject.submenu;
  NSMenuItem *item = [help itemWithTitle:MVWord(@"Report a Problem…")];
  MVCheck(@"problem: the hub's Help has Report a Problem", item.target == MVAppItems.shared && item.action == @selector(reportProblem:), [[help.itemArray valueForKey:@"title"] componentsJoinedByString:@"|"]);
  __block NSDictionary *asked;
  MVTapAsks(^(NSDictionary *message) {
    asked = message;
  });
  [MVAppItems.shared reportProblem:nil];
  MVTapAsks(nil);
  MVCheck(@"problem: it asks the hub to run the report an agent's record_session bug writes", [asked[@"do"] isEqual:@"run"] && [asked[@"name"] isEqual:@"bug"], asked.description);
  NSString *file = [NSTemporaryDirectory() stringByAppendingPathComponent:@"appdyno-selftest-bug.md"];
  NSString *report = @"# appdyno problem report\n\n- tap_screen 120 ms: NOT_FOUND\n";
  [report writeToFile:file atomically:YES encoding:NSUTF8StringEncoding error:nil];
  NSString *link = @"https://github.com/fatihcimen/appdyno/issues/new?template=bug_report.yml&title=tap_screen";
  MVCheck(@"problem: a run's start shows nothing yet", MVProblemHeard(@{@"run": @{@"name": @"bug", @"started": @YES}}) && !MVProblemWindow().visible, nil);
  MVCheck(@"problem: another run's word is not the report's", !MVProblemHeard(@{@"run": @{@"name": @"flows", @"code": @0}}), nil);
  MVProblemHeard(@{@"run": @{@"name": @"bug", @"code": @0, @"file": file, @"link": link}});
  MVCheck(@"problem: the report is shown whole, as the file holds it", MVProblemWindow().visible && [MVProblemText() isEqual:report], MVProblemText());
  MVProblemPress(@"problemCopy");
  MVCheck(@"problem: Copy puts it on the window's own board", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:report] && ![MVPlaceBoard().name isEqual:NSPasteboardNameGeneral], nil);
  MVProblemPress(@"problemOpen");
  MVCheck(@"problem: Open GitHub opens the new issue's link, its title filled in", [MVLastOpened() isEqual:link], MVLastOpened());
  MVProblemPress(@"problemClose");
  MVCheck(@"problem: Close puts it away", !MVProblemWindow().visible, nil);
  [NSFileManager.defaultManager removeItemAtPath:file error:nil];
}
