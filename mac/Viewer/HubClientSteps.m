// What a client's Test finds, a line for each step: its settings file, its server, its last call and a screen it read. A
// person sees which one stands in the way, where one line for all of them said only that something did.
#import "Place.h"
#import "Wait.h"
#import "Words.h"

// a mark takes a spinner's room, so that the words of each line begin at one edge
static const double kMarkSize = 12, kMarkRoom = 16, kMarkGap = 6, kLineGap = 4, kWaitWide = 480;

static NSString *symbolOf(NSString *state) {
  return @{@"ok": @"checkmark", @"failed": @"xmark.octagon.fill"}[state] ?: @"minus";
}

static NSColor *colorOf(NSString *state) {
  if ([state isEqual:@"ok"]) return MVGreen();
  return [state isEqual:@"failed"] ? MVRed() : MVQuietColor();
}

NSView *MVClientSteps(NSArray<NSDictionary *> *steps, NSButton *act) {
  NSMutableArray<NSView *> *lines = [NSMutableArray array];
  for (NSDictionary *step in steps) {
    NSString *state = step[@"state"], *said = MVSentence(step[@"said"] ?: @"");
    if ([state isEqual:@"going"]) {
      MVWaitView *wait = MVNewWait(MVStyleCallout, kWaitWide);
      wait.words = said;
      [lines addObject:wait];
      continue;
    }
    // what is not done is no failure, and stands quieter than what is
    BOOL open = [state isEqual:@"open"], failed = [state isEqual:@"failed"];
    MVInk *mark = [[MVInk alloc] initWithSymbol:symbolOf(state) color:colorOf(state) size:kMarkSize];
    NSTextField *words = MVParagraph(said, open ? MVStyleNote : MVStyleCallout);
    NSStackView *line = [NSStackView stackViewWithViews:@[mark, words]];
    line.spacing = kMarkGap;
    // as tall as one line, at the top: beside the first of words that wrap
    line.alignment = NSLayoutAttributeTop;
    [mark.widthAnchor constraintEqualToConstant:kMarkRoom].active = YES;
    [mark.heightAnchor constraintEqualToConstant:ceil(words.font.ascender - words.font.descender)].active = YES;
    [lines addObject:act && (failed || step[@"read"]) ? MVPlaceRow(line, @[act]) : line];
  }
  return MVPlaceColumn(lines, kLineGap);
}
