// Two requests chosen in the Network window, compared: the parent reads both whole and gives the lines an agent's `read`
// with `diff=` gives, made off this Mac's main thread, hidden values hidden unless a person shows them. They stand in a
// sheet on the window, each place two requests differ on a line of its own, as `path: was → now`.
#import "NetworkPane.h"
#import "Place.h"
#import "Words.h"

static NSString *const kSheet = @"networkCompare";
static const double kWide = 640, kTall = 420, kInset = 20;

/// A sheet Esc closes, as Done does.
@interface MVCompareSheet : NSPanel
@end

@implementation MVCompareSheet
- (void)cancelOperation:(id)sender {
  [self.sheetParent endSheet:self];
}

- (void)done:(id)sender {
  [self.sheetParent endSheet:self];
}
@end

/// The lines as a person reads them: where two differ in the quiet ink, what each was in the main one; the first, how
/// many differ, apart.
static NSAttributedString *setOut(NSArray<NSString *> *lines) {
  NSFont *font = [NSFont monospacedSystemFontOfSize:11 weight:NSFontWeightRegular];
  NSMutableAttributedString *out = [NSMutableAttributedString new];
  [lines enumerateObjectsUsingBlock:^(NSString *line, NSUInteger at, __unused BOOL *stop) {
    NSRange colon = at ? [line rangeOfString:@": "] : NSMakeRange(NSNotFound, 0);
    NSString *place = colon.location == NSNotFound ? @"" : [line substringToIndex:NSMaxRange(colon)];
    NSString *rest = [line substringFromIndex:place.length];
    [out appendAttributedString:[[NSAttributedString alloc] initWithString:place attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: MVQuietColor()}]];
    [out appendAttributedString:[[NSAttributedString alloc] initWithString:[rest stringByAppendingString:at ? @"\n" : @"\n\n"] attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: at ? MVInkColor() : MVQuietColor()}]];
  }];
  return out;
}

@implementation MVNetworkPane (Compare)

/// The two chosen, the earlier as what was and the later as what is, as an agent asks `read id=<later> diff=<earlier>`.
- (void)compareChosen {
  NSArray<NSString *> *keys = _list.selectedKeys;
  if (keys.count != 2) return;
  NSInteger one = keys[0].integerValue, two = keys[1].integerValue;
  NSMutableDictionary *m = [@{@"op": @"control", @"name": @"networkCompare", @"id": @(MAX(one, two)), @"diff": @(MIN(one, two))} mutableCopy];
  if (_real) m[@"real"] = @YES;
  MVPaneSend(self, m);
}

- (void)showCompare:(NSDictionary *)compare {
  NSWindow *home = self.home;
  // one at a time: a new answer takes the place of the one before
  if ([home.attachedSheet.identifier isEqual:kSheet]) [home endSheet:home.attachedSheet];
  NSArray<NSString *> *lines = [compare[@"lines"] isKindOfClass:NSArray.class] ? compare[@"lines"] : @[];
  MVCompareSheet *sheet = [[MVCompareSheet alloc] initWithContentRect:NSMakeRect(0, 0, kWide, kTall) styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskResizable backing:NSBackingStoreBuffered defer:YES];
  sheet.identifier = kSheet;
  sheet.releasedWhenClosed = NO;
  sheet.contentMinSize = NSMakeSize(480, 300);
  NSTextField *title = MVContentText(MVFormat(@"What differs between #%@ and #%@", @[[compare[@"diff"] description] ?: @"", [compare[@"id"] description] ?: @""]), MVStyleStrong);
  NSScrollView *scroll = [NSTextView scrollableTextView];
  NSTextView *text = scroll.documentView;
  text.identifier = @"networkCompareLines";
  text.accessibilityLabel = MVWord(@"What differs");
  text.editable = NO;
  text.selectable = YES;
  text.textContainerInset = NSMakeSize(4, 8);
  [text.textStorage setAttributedString:setOut(lines)];
  scroll.borderType = NSLineBorder;
  scroll.autohidesScrollers = YES;
  [scroll setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  NSButton *done = [NSButton buttonWithTitle:MVWord(@"Done") target:sheet action:@selector(done:)];
  done.identifier = @"networkCompareDone";
  done.keyEquivalent = @"\r";
  NSStackView *foot = [NSStackView stackViewWithViews:@[[NSView new], done]];
  NSStackView *column = MVPaneStack(@[title, scroll, foot], 12);
  column.edgeInsets = NSEdgeInsetsMake(kInset, kInset, kInset, kInset);
  sheet.contentView = column;
  [home beginSheet:sheet completionHandler:nil];
}

@end
