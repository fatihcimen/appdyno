// The Logs pane's Crashes: the app's crash reports as `crashes` gives them, one open to its text, and where the whole of
// it is on this Mac.
#import "LogPane.h"
#import "Words.h"

static const double kCrashList = 150;

@implementation MVLogPane (Crashes)

- (NSView *)crashPart {
  _crashNote = MVPaneNote(@"");
  _crashNote.maximumNumberOfLines = 0;
  MVHoldContent(_crashNote);
  _crashes = [MVList new];
  _crashes.accessibilityLabel = MVWord(@"Crash reports");
  [_crashes.heightAnchor constraintEqualToConstant:kCrashList].active = YES;
  __weak MVLogPane *weak = self;
  _crashes.onSelect = ^(MVRow *row) {
    [weak showReport:row.key];
  };
  NSView *card;
  _report = MVReadText(@"crashText", @"The crash report", &card);
  NSStackView *part = MVPaneStack(@[_crashNote, _crashes, card], 8);
  [card setContentHuggingPriority:1 forOrientation:NSLayoutConstraintOrientationVertical];
  return part;
}

- (void)listCrashes:(NSDictionary *)m {
  _reports = [m[@"reports"] isKindOfClass:NSArray.class] ? m[@"reports"] : @[];
  NSMutableArray<MVRow *> *rows = [NSMutableArray array];
  [_reports enumerateObjectsUsingBlock:^(NSDictionary *report, NSUInteger at, __unused BOOL *stop) {
    MVRow *row = [MVRow new];
    row.title = [report[@"reason"] description] ?: @"";
    row.detail = [report[@"at"] description] ?: @"";
    row.symbol = @"exclamationmark.octagon";
    row.tint = MVRed();
    row.key = [NSString stringWithFormat:@"%lu", (unsigned long)at];
    [rows addObject:row];
  }];
  _crashes.rows = rows;
  NSString *note = [m[@"note"] isKindOfClass:NSString.class] ? m[@"note"] : @"";
  // one report stands open: a list with reports needs no word of its own
  if (!note.length && !rows.count) note = @"No crash reports of this app.";
  _crashNote.stringValue = MVSentence(note);
  _crashNote.hidden = !note.length;
  NSString *label = rows.count ? [NSString stringWithFormat:@"Crashes: %lu", (unsigned long)rows.count] : @"Crashes";
  _sections[1].title = MVWord(label);
  [self showReport:nil];
}

/// A report chosen: what `crashes` says of it, and where the whole of it is on this Mac.
- (void)showReport:(nullable NSString *)key {
  NSDictionary *report = key && key.integerValue < (NSInteger)_reports.count ? _reports[key.integerValue] : nil;
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  for (NSString *field in @[@"reason", @"at", @"detail"])
    if ([report[field] length]) [parts addObject:report[field]];
  if ([report[@"file"] length]) [parts addObject:MVFormat(@"The whole report: %@", @[report[@"file"]])];
  if ([report[@"symbolicated"] length]) [parts addObject:MVFormat(@"Named by its symbols: %@", @[report[@"symbolicated"]])];
  _report.string = [parts componentsJoinedByString:@"\n\n"];
  _report.textColor = MVInkColor();
}

@end
