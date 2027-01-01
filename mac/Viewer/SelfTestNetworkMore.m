// The Network window's forms and rows as the sweep looks at them, over the requests it has shown: the conditions of the
// list with the form of one.
#import "NetworkPane.h"
#import "NetworkWhere.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

/// A form in a popover over what it was opened from: `named`, a part of it. AppKit keeps a popover within a screen's
/// width, and the window it points from is kept far past one: it stands over it again, as a person has it.
static void lookOver(NSView *from, NSString *named, NSString *surface) {
  __block NSView *part = nil;
  BOOL stands = MVPumpUntil(2, ^BOOL {
    for (NSWindow *window in NSApp.windows)
      if (!part && window.isVisible && window != from.window) part = MVFindNamed(window.contentView, named);
    return part != nil;
  });
  // it grows in as it shows: its picture waits until it stands whole
  MVPump(0.4);
  if (!stands || !part.window) return MVSweepMissing(surface);
  NSRect at = [from.window convertRectToScreen:[from convertRect:from.bounds toView:nil]];
  [part.window setFrameOrigin:NSMakePoint(round(NSMidX(at) - NSWidth(part.window.frame) / 2), NSMinY(part.window.frame))];
  MVSweepLook(part.window, surface);
  [part.window orderOut:nil];
}

static void sweepConditions(MVNetworkPane *pane) {
  MVNetworkWhereBar *bar = [pane valueForKey:@"_conditions"];
  for (NSDictionary *one in @[@{@"field": @"status", @"is": @"is", @"value": @"2xx"}, @{@"field": @"json", @"name": @"$.error.code", @"is": @"there"}, @{@"field": @"ms", @"is": @"over", @"value": @"500 ms"}]) [pane act:@"networkWhere" field:one];
  MVSweepLook(pane.home, @"window: network conditions");
  MVScopeMenu *second = (MVScopeMenu *)MVFindNamed(bar, @"networkWhere.1");
  second.onOpen();
  lookOver(second, @"networkWhereSet", @"popover: network condition");
  [(NSButton *)MVFindNamed(bar, @"networkWhereClear") performClick:nil];
}

void MVSweepNetworkMore(MVNetworkPane *pane) {
  sweepConditions(pane);
}
