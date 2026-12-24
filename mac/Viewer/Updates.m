// What a look for a release found, in a person's words: the app's own process and the hub's window say it alike.
#import "Updates.h"
#import "Words.h"
#import <AppKit/AppKit.h>

/// What the command said, as wide as an alert's words stand and a few lines high, scrolled past that.
static const double kDetailsWide = 360, kDetailsHigh = 120, kDetailsGap = 8;

/// A failure of the network, by the code the command gives it, or by the system's own word for one that it passes on.
static BOOL offline(NSString *said) {
  return [said rangeOfString:@"\\(OFFLINE\\)|\\b(ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|ENETDOWN)\\b" options:NSRegularExpressionSearch].location != NSNotFound;
}

/// What a person reads of a failure: no network said as such, else the command's own hint, which it writes to a person,
/// under its line `appdyno: what failed (CODE)`. Its line, its code and the rest stay behind Show Details.
static NSString *failureWords(NSString *said) {
  if (!said.length) return MVWord(@"appdyno gave no answer.");
  if (offline(said)) return MVWord(@"Appdyno could not reach its releases. Try again once this Mac is online.");
  NSArray<NSString *> *lines = [said componentsSeparatedByString:@"\n"];
  NSUInteger at = [lines indexOfObjectWithOptions:NSEnumerationReverse
                                      passingTest:^BOOL(NSString *line, __unused NSUInteger i, __unused BOOL *stop) {
                                        return [line hasPrefix:@"appdyno: "];
                                      }];
  NSString *hint = at != NSNotFound && at + 1 < lines.count ? [lines[at + 1] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet] : @"";
  return hint.length ? [MVCapitalized(MVSentence(hint)) stringByAppendingString:@"."] : MVWord(@"Show Details says what appdyno said.");
}

/// What follows `label` on its line.
static NSString *_Nullable lineOf(NSArray<NSString *> *lines, NSString *label) {
  for (NSString *line in lines)
    if ([line hasPrefix:label]) return [line substringFromIndex:label.length];
  return nil;
}

NSDictionary<NSString *, NSString *> *MVUpdateWords(NSString *said) {
  NSArray<NSString *> *lines = [said componentsSeparatedByString:@"\n"];
  NSString *have = [lineOf(lines, @"installed: ") componentsSeparatedByString:@","].firstObject, *latest = lineOf(lines, @"latest: ");
  // a refusal says its code last, which is no word of a person's
  NSString *raw = lineOf(lines, @"would refuse: ");
  NSString *refused = [raw stringByReplacingOccurrencesOfString:@" \\([A-Z_]+\\)$" withString:@"" options:NSRegularExpressionSearch range:NSMakeRange(0, raw.length)];
  // what it would do, which is to download the app's image, or to verify a package and upgrade it
  if (latest && !refused && lineOf(lines, @"would ")) return @{@"title": MVFormat(@"Appdyno %@ is available", @[latest]),
                                                               @"text": MVFormat(@"You have %@. It is downloaded and checked, then Appdyno opens again.", @[have ?: @"?"]),
                                                               @"offer": latest};
  if (have && lineOf(lines, @"nothing to do: ")) return @{@"title": MVWord(@"You're up to date"),
                                                          @"text": MVFormat(@"Appdyno %@ is the newest version.", @[have])};
  if (refused) {
    NSUInteger at = [lines indexOfObjectPassingTest:^BOOL(NSString *line, __unused NSUInteger i, __unused BOOL *stop) {
      return [line hasPrefix:@"would refuse: "];
    }];
    NSString *hint = at + 1 < lines.count ? [lines[at + 1] stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceCharacterSet] : @"";
    // a refusal comes only where a newer release is out: it is said once, as an offer is
    return @{@"latest": latest ?: @"", @"title": MVWord(@"Appdyno cannot update itself here"), @"text": [NSString stringWithFormat:@"%@.\n%@.", MVCapitalized(MVSentence(refused)), MVCapitalized(MVSentence(hint))]};
  }
  return @{@"title": MVWord(@"Updates could not be checked"), @"text": failureWords(said), @"details": said};
}

NSDictionary<NSString *, NSString *> *MVUpdateFailed(NSString *said) {
  return @{@"title": MVWord(@"The update did not finish"), @"text": failureWords(said), @"details": said};
}

/// Show Details, and under it once pressed what the command said, selectable: the alert grows to hold it. Plain AppKit,
/// as the app's own process draws it too.
@interface MVAlertDetailsView : NSView
@end

@implementation MVAlertDetailsView {
  __weak NSAlert *_alert;
  NSButton *_button;
  NSScrollView *_said;
}

- (instancetype)initWithAlert:(NSAlert *)alert details:(NSString *)details {
  if ((self = [super initWithFrame:NSZeroRect])) {
    _alert = alert;
    _button = [NSButton buttonWithTitle:MVWord(@"Show Details") target:self action:@selector(toggle:)];
    _button.identifier = @"updateDetails";
    _said = [NSTextView scrollableTextView];
    _said.borderType = NSBezelBorder;
    _said.hidden = YES;
    NSTextView *text = _said.documentView;
    text.editable = NO;
    text.font = [NSFont monospacedSystemFontOfSize:NSFont.smallSystemFontSize weight:NSFontWeightRegular];
    text.string = details;
    text.identifier = @"updateDetailsText";
    text.accessibilityLabel = MVWord(@"What appdyno said");
    [self addSubview:_button];
    [self addSubview:_said];
    [self fit];
  }
  return self;
}

/// Its frame, as an alert lays out its accessory by its frame: the button on top, what was said under it where shown.
- (void)fit {
  [_button sizeToFit];
  double under = _said.hidden ? 0 : kDetailsHigh + kDetailsGap;
  [self setFrameSize:NSMakeSize(kDetailsWide, NSHeight(_button.frame) + under)];
  [_button setFrameOrigin:NSMakePoint(0, under)];
  _said.frame = NSMakeRect(0, 0, kDetailsWide, kDetailsHigh);
}

- (void)toggle:(id)sender {
  _said.hidden = !_said.hidden;
  _button.title = MVWord(_said.hidden ? @"Show Details" : @"Hide Details");
  [self fit];
  [_alert layout];
}

@end

void MVAlertDetails(NSAlert *alert, NSString *details) {
  if (details.length) alert.accessoryView = [[MVAlertDetailsView alloc] initWithAlert:alert details:details];
}

void MVAlertCancel(NSAlert *alert, NSString *name) {
  NSButton *cancel = [alert addButtonWithTitle:MVWord(@"Cancel")];
  cancel.identifier = name;
  cancel.keyEquivalent = @"\e";
}
