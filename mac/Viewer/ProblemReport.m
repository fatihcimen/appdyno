// Help, Report a Problem: the hub runs `appdyno record-session bug write`, the command an agent's call is, and this window
// shows the file it wrote, as it is, for a person to read before anything leaves this Mac. Copy puts it on the
// pasteboard, Open GitHub opens a new issue with its title filled in, and nothing is sent by appdyno.
#import "ProblemReport.h"
#import "Inspector.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kWide = 640, kTall = 520;

static MVOffscreenWindow *gWindow;
static NSTextView *gText;
static NSTextField *gNote;
static NSString *gLink;

void MVReportProblem(void) {
  MVAskClients(@"run", @{@"name": @"bug"});
}

@interface MVProblemButtons : NSObject
@end

@implementation MVProblemButtons
- (void)pressed:(NSButton *)sender {
  MVProblemPress(sender.identifier);
}
@end

static MVProblemButtons *gButtons;

/// The window, made once: the report's text, read only, a line saying nothing was sent, and the three buttons.
static void make(void) {
  NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskResizable;
  gWindow = [[MVOffscreenWindow alloc] initWithContentRect:NSMakeRect(200, 160, kWide, kTall) styleMask:style backing:NSBackingStoreBuffered defer:NO];
  gWindow.releasedWhenClosed = NO;
  gWindow.title = MVWord(@"Report a Problem");
  gButtons = [MVProblemButtons new];
  NSScrollView *scroll = [NSTextView scrollableTextView];
  gText = (NSTextView *)scroll.documentView;
  gText.editable = NO;
  gText.font = [NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular];
  gText.accessibilityLabel = MVWord(@"The report");
  gNote = MVPaneNote(@"Nothing was sent. Read it, take out what you would not share, then open GitHub and paste it.");
  NSStackView *buttons = [NSStackView new];
  for (NSArray<NSString *> *b in @[@[@"Copy", @"problemCopy"], @[@"Open GitHub", @"problemOpen"], @[@"Close", @"problemClose"]])
    [buttons addView:MVPlaceButton(b[0], b[1], gButtons, @selector(pressed:)) inGravity:NSStackViewGravityTrailing];
  NSStackView *column = MVPlaceColumn(@[gNote, scroll, buttons], 10);
  column.edgeInsets = NSEdgeInsetsMake(14, 14, 14, 14);
  [scroll.widthAnchor constraintEqualToAnchor:column.widthAnchor constant:-28].active = YES;
  [scroll setContentHuggingPriority:NSLayoutPriorityDefaultLow forOrientation:NSLayoutConstraintOrientationVertical];
  gWindow.contentView = column;
}

BOOL MVProblemHeard(NSDictionary *message) {
  NSDictionary *run = message[@"run"];
  if (![run isKindOfClass:NSDictionary.class] || ![run[@"name"] isEqual:@"bug"]) return NO;
  if (!run[@"code"]) return YES;
  if (!gWindow) make();
  NSString *file = [run[@"file"] isKindOfClass:NSString.class] ? run[@"file"] : nil;
  NSString *text = file ? [NSString stringWithContentsOfFile:file encoding:NSUTF8StringEncoding error:nil] : nil;
  gLink = [run[@"link"] isKindOfClass:NSString.class] ? run[@"link"] : nil;
  // a report that could not be written says what the command said
  gText.string = text ?: ([run[@"line"] isKindOfClass:NSString.class] ? run[@"line"] : MVWord(@"The report could not be written."));
  MVPresent(gWindow, MVPlaceIsBehind() ? MVShowBehind : MVShowFocused);
  return YES;
}

NSWindow *_Nullable MVProblemWindow(void) {
  return gWindow;
}

NSString *MVProblemText(void) {
  return gText.string ?: @"";
}

void MVProblemPress(NSString *name) {
  if ([name isEqual:@"problemCopy"]) {
    // the person's own click, on the pasteboard of this window's place: a window kept behind has one of its own
    NSPasteboard *board = MVPlaceBoard();
    [board clearContents];
    [board setString:gText.string forType:NSPasteboardTypeString];
  } else if ([name isEqual:@"problemOpen"] && gLink) {
    MVOpenOutside(gLink);
  } else if ([name isEqual:@"problemClose"]) {
    [gWindow orderOut:nil];
  }
}
