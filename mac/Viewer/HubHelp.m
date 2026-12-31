// Help: what appdyno is, what every word in the hub means, its keys, and what to do when something fails. It needs no
// network. What to ask an AI client for is on AI Clients, beside the client it is pasted into.
#import "HubHelpParts.h"
#import "HubPage.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

static const double kShowSeconds = 0.2;

NSButton *MVSaidOf(NSButton *button, NSString *what) {
  button.accessibilityLabel = [NSString stringWithFormat:@"%@, %@", button.title, what];
  return button;
}

/// Words, each beside what it means.
static NSView *pairs(NSArray<NSArray<NSString *> *> *all) {
  NSMutableArray<NSView *> *rows = [NSMutableArray array];
  for (NSArray<NSString *> *pair in all) [rows addObject:MVPairRow(pair[0], pair[1])];
  return MVPageRows(rows, 0);
}

@implementation MVHelpPane {
  NSStackView *_checks, *_open;
  NSTextField *_openAsked;
  NSInteger _openPane;
  MVFilled *_filled;
  NSButton *_doctor;
}

- (instancetype)initWithFrame:(NSRect)frame {
  if ((self = [super initWithFrame:frame])) {
    _checks = MVPlaceColumn(@[], 6);
    _open = MVPlaceColumn(@[], 8);
    _open.identifier = @"helpOpen";
    _open.hidden = YES;
    _openPane = -1;
    NSView *head = MVPageHead(@"Help", @"What each word means, and what to do when something fails.");
    NSView *about = [self about];
    NSStackView *column = MVPlaceColumn(@[head, about, _open, [self meanings], [self keys], [self failing]], MVPageApart);
    // what the page is for and what the app is are one thing to read
    [column setCustomSpacing:8 afterView:head];
    // its head and what it is stand in the pass that shows it, and the rest a part a pass after: the whole page in that
    // pass held it past a hitch
    MVPlaceLater(column, 3);
    NSScrollView *page = MVPlacePage(column);
    page.frame = self.bounds;
    page.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [self addSubview:page];
    [self fillDevice:nil app:nil];
  }
  return self;
}

- (void)fillOpen:(NSInteger)pane {
  _openPane = pane;
  _openAsked = nil;
  for (NSView *view in _open.arrangedSubviews) [view removeFromSuperview];
  _open.hidden = pane < 0;
  if (pane < 0) return;
  NSString *title = MVWord(MVPaneTitle(pane));
  NSMutableArray<NSView *> *lines = [NSMutableArray array];
  for (NSArray<NSString *> *pair in MVHelpMeanings())
    if ([pair.firstObject isEqual:title]) [lines addObject:MVParagraph(pair.lastObject, MVStyleBody)];
  NSStackView *head = [NSStackView stackViewWithViews:@[MVText(title, MVStyleStrong)]];
  [head addView:[NSView new] inGravity:NSStackViewGravityTrailing];
  [lines insertObject:head atIndex:0];
  NSString *asked = MVHelpAsked(pane, _filled);
  if (asked) {
    _openAsked = MVParagraph(asked, MVStyleCallout);
    MVHoldContent(_openAsked);
    _openAsked.selectable = YES;
    [head addView:MVSaidOf(MVPlaceButton(@"Copy", @"copyPrompt:open", self, @selector(copyOpen:)), title) inGravity:NSStackViewGravityTrailing];
    [lines addObject:MVPlaceColumn(@[MVText(@"To ask your AI client:", MVStyleSub), _openAsked], 1)];
  }
  [_open addArrangedSubview:MVText(@"What You Have Open", MVStyleTitle)];
  [_open addArrangedSubview:MVPlaceColumn(lines, 6)];
}

- (void)copyOpen:(NSButton *)sender {
  MVCopyText(_openAsked.stringValue, MVPlaceBoard());
  MVSayCopied(sender);
}

- (NSView *)about {
  NSTextField *about = MVParagraph(@"appdyno lets an AI client see and drive your iPhones, Android phones, simulators and emulators from this Mac. It taps, types, reads the screen and measures how fast your app really is, and it shows all of that here as it happens. Everything runs on this Mac, with no account and no telemetry.", MVStyleBody);
  about.textColor = MVQuietColor();
  return about;
}

- (void)fillDevice:(nullable NSDictionary *)device app:(nullable NSString *)app {
  _filled = [[MVFilled alloc] initWithDevice:device app:app];
  if (_openAsked) _openAsked.stringValue = MVHelpAsked(_openPane, _filled) ?: @"";
}

- (NSView *)meanings {
  return MVPageSection(@"What Each Panel and Number Means", @[MVParagraph(@"A real device is needed for real measurement. A simulator or an emulator measures this Mac, so its numbers compare only with themselves. Real frame rates, frozen frames, hitches and energy need a phone.", MVStyleBody), pairs(MVHelpMeanings())]);
}

- (NSView *)keys {
  return MVPageSection(@"Keys", @[pairs(MVHelpKeys())]);
}

- (NSView *)failing {
  _doctor = MVPlaceButton(@"Run Doctor", @"runDoctor", self, @selector(runDoctor:));
  NSView *lead = MVPlaceRow(MVParagraph(@"Doctor checks this Mac and says what it lacks, as appdyno doctor does in a terminal.", MVStyleBody), @[_doctor]);
  return MVPageSection(@"When Something Fails", @[lead, _checks, pairs(MVHelpFailures())]);
}

- (void)runDoctor:(NSButton *)sender {
  _doctor.enabled = NO;
  _doctor.title = MVWord(@"Checking…");
  MVAskClients(@"doctor", @{});
}

- (void)showDoctor:(NSArray<NSDictionary *> *)checks {
  _doctor.enabled = YES;
  _doctor.title = MVWord(@"Run Doctor");
  for (NSView *view in _checks.arrangedSubviews) [view removeFromSuperview];
  for (NSDictionary *check in checks) {
    BOOL ok = [check[@"ok"] boolValue], warn = [check[@"warn"] boolValue];
    MVInk *mark = [[MVInk alloc] initWithSymbol:ok ? @"checkmark.circle.fill" : warn ? @"exclamationmark.triangle.fill"
                                                                                     : @"xmark.octagon.fill"
                                          color:ok ? MVGreen() : warn ? MVMarkAmber()
                                                                      : MVRed()
                                           size:13];
    [mark.widthAnchor constraintEqualToConstant:18].active = YES;
    // whole and as Doctor said it: a line cut at its end lost what is wrong, which stands there
    NSTextField *found = MVParagraph(@"", MVStyleCallout);
    MVHoldContent(found);
    found.stringValue = [NSString stringWithFormat:@"%@: %@", check[@"name"], check[@"detail"]];
    NSMutableArray<NSView *> *words = [NSMutableArray arrayWithObject:found];
    if ([check[@"fix"] length]) [words addObject:MVParagraph(check[@"fix"], MVStyleSub)];
    NSStackView *row = [NSStackView stackViewWithViews:@[mark, MVPlaceColumn(words, 1)]];
    row.spacing = 6;
    row.alignment = NSLayoutAttributeTop;
    [_checks addArrangedSubview:row];
  }
  _checks.wantsLayer = YES;
  MVFade(_checks.layer, 0, 1, kShowSeconds);
  MVAnnounce(@"Doctor has finished");
}

@end
