// The app's own question, for a client that cannot ask: a sheet on the device's window with Allow Once and Deny and
// nothing more, as allowing ahead is the flag a person gives when they start the server. Its words are in the window's
// language, and what changes in them, an app's name or a link, stays as it came.
#import "Window.h"
#import "Words.h"

static NSString *const kSheet = @"approval";

@implementation MVWindow (Approval)

/// Each device's own, as two in a room share one window.
- (NSString *)approvalSheetName {
  return [kSheet stringByAppendingString:MVStageOf(self.screenView) ?: @""];
}

- (void)askApproval:(NSDictionary *)m {
  NSWindow *window = self.nsWindow;
  NSString *name = [self approvalSheetName];
  // answered, out of time or asked anew elsewhere: the question standing goes, and says nothing
  for (NSWindow *sheet in window.sheets)
    if ([sheet.identifier isEqual:name]) [window endSheet:sheet returnCode:NSModalResponseAbort];
  NSString *asked = m[@"id"];
  if (!asked || !window) return;
  NSAlert *alert = [NSAlert new];
  alert.alertStyle = NSAlertStyleWarning;
  // the title is what a person answers; the tool asked for, by its name, is the agent's word and no person's
  alert.messageText = MVSentence([m[@"doing"] ?: @"" stringByAppendingString:@"?"]);
  NSString *device = m[@"device"] ?: @"";
  NSString *asks = [m[@"client"] length] ? MVFormat(@"%@ asks for this on %@.", @[m[@"client"], device]) : MVFormat(@"An agent asks for this on %@.", @[device]);
  alert.informativeText = [@[MVSentence([m[@"lost"] ?: @"" stringByAppendingString:@"."]), asks] componentsJoinedByString:@"\n\n"];
  // Deny stands first, so Return says no: a yes is a click on a button of its own
  [alert addButtonWithTitle:MVWord(@"Deny")].identifier = @"approvalDeny";
  [alert addButtonWithTitle:MVWord(@"Allow Once")].identifier = @"approvalAllow";
  alert.window.identifier = name;
  NSView *view = self.screenView;
  [alert beginSheetModalForWindow:window
                completionHandler:^(NSModalResponse answer) {
                  if (answer == NSModalResponseAbort) return;
                  // a boolean on the wire, as the server takes nothing less for a yes
                  MVEmitFrom(view, @{@"op": @"done",
                                     @"id": asked,
                                     @"allow": answer == NSAlertSecondButtonReturn ? @YES : @NO});
                }];
  [self raise];
  if ([m[@"sound"] boolValue]) {
    [[NSSound soundNamed:@"Glass"] play];
    [NSApp requestUserAttention:NSCriticalRequest];
  }
}

@end
