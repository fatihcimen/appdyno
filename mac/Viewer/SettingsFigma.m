// Settings' Figma pane: Figma's token, saved in the login Keychain by the process the window answers to, tried on a file's
// details and forgotten; the scopes a person gave it; and the frames kept on this Mac. What is typed in the field goes out
// at the click on Save, and the field is emptied at that click: nothing here keeps it.
#import "Figma.h"
#import "Label.h"
#import "Network.h"
#import "Place.h"
#import "SettingsParts.h"
#import "Style.h"
#import "Undo.h"
#import "Words.h"

/// The scopes appdyno uses, by Figma's names, each with a person's words: a frame read, its file's version, a comment.
static NSArray<NSArray<NSString *> *> *scopes(void) {
  return @[@[@"file_content:read", @"Read files"], @[@"file_metadata:read", @"Read file details"], @[@"file_comments:write", @"Post comments"]];
}

/// The width of the token's field and the link's.
static const double kField = 260;
/// The parts the pane is made in: its token, each scope, its test and the frames kept.
static NSUInteger parts(void) {
  return scopes().count + 3;
}

/// Its buttons, beside a box for each scope.
static const NSUInteger kButtons = 4;

@interface MVFigmaSettings () <NSTextFieldDelegate>
@end

@implementation MVFigmaSettings {
  NSView *_view;
  NSSecureTextField *_token;
  NSTextField *_link, *_saved, *_last, *_answer, *_kept;
  NSButton *_save, *_forget, *_test, *_clear;
  NSImageView *_mark;
  NSProgressIndicator *_spinner;
  /// The ask whose answer is waited on, and the scopes ticked while no token's are known.
  NSString *_waiting;
  NSMutableSet<NSString *> *_ticked;
  /// How many of its parts are made.
  NSUInteger _made;
  /// Its boxes and buttons, made before the parts they stand in.
  NSMutableArray<NSButton *> *_pressed;
}

- (instancetype)init {
  if ((self = [super init])) {
    _ticked = [NSMutableSet setWithArray:@[scopes()[0][0], scopes()[1][0]]];
    _pressed = [NSMutableArray array];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(heard:) name:MVFigmaChanged object:nil];
  }
  return self;
}

static NSTextField *field(NSTextField *field, NSString *identifier, NSString *placeholder, id delegate) {
  field.identifier = identifier;
  field.placeholderString = MVWord(placeholder);
  field.delegate = delegate;
  return field;
}

/// The field on the app's own plate: the system's edge is 1.1:1 on a white window, and its hint under 4:1.
static NSView *plated(NSTextField *field) {
  NSView *plate = MVFieldPlate(field, nil);
  [plate.widthAnchor constraintEqualToConstant:kField].active = YES;
  return plate;
}

static NSStackView *beside(NSArray<NSView *> *views) {
  NSStackView *row = [NSStackView stackViewWithViews:views];
  row.spacing = 8;
  row.alignment = NSLayoutAttributeCenterY;
  return row;
}

- (NSView *)view {
  while (_made < parts()) [self makePart];
  return _view;
}

- (NSArray<dispatch_block_t> *)partsAhead {
  NSMutableArray<dispatch_block_t> *steps = [NSMutableArray array];
  __weak MVFigmaSettings *weak = self;
  // the system makes what a button draws at its first layout, 2 to 3 ms each, and all seven at once were the most of the
  // first click. Laid out alone: on the page each asked for the whole page's layout
  for (NSUInteger i = _pressed.count; i < scopes().count + kButtons; i++)
    [steps addObject:^{
      MVFigmaSettings *pane = weak;
      NSButton *button = [pane makeButton];
      [button setFrameSize:button.intrinsicContentSize];
      [button layoutSubtreeIfNeeded];
    }];
  for (NSUInteger i = _made; i < parts(); i++)
    [steps addObject:^{
      MVFigmaSettings *pane = weak;
      if (!pane || pane->_made == parts()) return;
      [pane makePart];
      // as it will show, its words as the choices stand; laid out at its first click: ahead, its constraints and its layout
      // each held a pass near 20 ms, and a part at a time the grid redid all its rows at each, to 13 ms
      if (pane->_made == parts()) [pane refresh];
    }];
  return steps;
}

/// The next of its boxes and buttons; nil once all are made, as its first show made those left.
- (nullable NSButton *)makeButton {
  NSUInteger at = _pressed.count;
  if (at >= scopes().count + kButtons) return nil;
  NSButton *button;
  if (at < scopes().count) {
    NSArray<NSString *> *scope = scopes()[at];
    button = MVSettingsBox(scope[1], [@"scope:" stringByAppendingString:scope[0]], self, @selector(ticked:));
    // Figma's own name, as its token's page lists it and the same in every language, in the box's title after its words:
    // a click on it ticks the box, and the row is one control to lay out, where a stack of two was the pane's dearest
    NSMutableAttributedString *title = [[NSMutableAttributedString alloc] initWithString:[button.title stringByAppendingString:@" "] attributes:@{NSFontAttributeName: button.font}];
    [title addAttribute:NSKernAttributeName value:@6 range:NSMakeRange(title.length - 1, 1)];
    [title appendAttributedString:[[NSAttributedString alloc] initWithString:scope[0] attributes:@{NSFontAttributeName: [NSFont monospacedSystemFontOfSize:NSFont.smallSystemFontSize weight:NSFontWeightRegular], NSForegroundColorAttributeName: MVQuietColor()}]];
    button.attributedTitle = title;
  } else {
    switch (at - scopes().count) {
      case 0: button = _save = MVSettingsButton(@"Save", @"figmaSave", self, @selector(save:)); break;
      case 1: button = _forget = MVSettingsButton(@"Forget", @"figmaForget", self, @selector(forget:)); break;
      case 2: button = _test = MVSettingsButton(@"Test", @"figmaTest", self, @selector(test:)); break;
      default: button = _clear = MVSettingsButton(@"Clear", @"figmaClear", self, @selector(clear:)); break;
    }
    // till there is something to do, which `refresh` says
    button.enabled = NO;
  }
  [_pressed addObject:button];
  return button;
}

/// The next of the pane's parts, a few controls each: made all at once at its first show, it held that pass 42 to 44 ms.
- (void)makePart {
  while ([self makeButton]) continue;
  NSUInteger part = _made++;
  if (part == 0) {
    _token = (NSSecureTextField *)field([NSSecureTextField new], @"figmaToken", @"Paste a personal access token", self);
    _token.accessibilityLabel = MVWord(@"Figma token");
    _saved = MVSettingsNote(@"");
    NSTextField *make = MVSettingsNote(@"Make one in Figma, in Settings › Security. Figma tokens last at most 90 days.");
    _view = MVSettingsPage(@[@[MVSettingsName(@"Token:"), plated(_token)], @[NSNull.null, beside(@[_save, _forget])], @[NSNull.null, _saved], @[NSNull.null, make]]);
  } else if (part <= scopes().count) {
    MVSettingsAddRows(_view, @[@[part == 1 ? MVSettingsName(@"Scopes:") : NSNull.null, _pressed[part - 1]]]);
  } else if (part == scopes().count + 1) {
    _link = field([NSTextField new], @"figmaLink", @"Paste a link to a Figma file", self);
    _link.accessibilityLabel = MVWord(@"Figma file link");
    _spinner = [NSProgressIndicator new];
    _spinner.style = NSProgressIndicatorStyleSpinning;
    _spinner.controlSize = NSControlSizeSmall;
    _spinner.displayedWhenStopped = NO;
    _spinner.identifier = @"figmaSpinner";
    _spinner.accessibilityLabel = MVWord(@"Asking Figma…");
    _mark = [NSImageView new];
    _mark.identifier = @"figmaMark";
    MVUnheard(_mark);
    _answer = MVSettingsNote(@"");
    _answer.identifier = @"figmaAnswer";
    _answer.textColor = NSColor.labelColor;
    _last = MVSettingsNote(@"");
    _last.identifier = @"figmaLast";
    MVSettingsAddRows(_view, @[@[NSNull.null, MVSettingsNote(@"Tick those you gave the token, as Figma tells no one. Post comments is needed only to comment on a frame from Appdyno.")], @[MVSettingsName(@"Test:"), plated(_link)], @[NSNull.null, beside(@[_test, _spinner, _mark])], @[NSNull.null, _answer], @[NSNull.null, _last]]);
  } else {
    _kept = [NSTextField labelWithString:@""];
    _kept.identifier = @"figmaKept";
    MVSettingsAddRows(_view, @[@[MVSettingsName(@"Kept frames:"), beside(@[_kept, _clear])], @[NSNull.null, MVSettingsNote(@"Frames read from Figma are kept on this Mac, so that each is read from Figma once.")]]);
  }
}

/// The ticks as the saved token's scopes stand where they are known, else as ticked here for the next save.
- (NSArray<NSString *> *)tickedScopes {
  NSMutableArray<NSString *> *on = [NSMutableArray array];
  for (NSUInteger i = 0; i < scopes().count; i++)
    if (_pressed[i].state == NSControlStateValueOn) [on addObject:scopes()[i][0]];
  return on;
}

- (void)refresh {
  [self view];
  MVFigma *figma = MVFigma.shared;
  BOOL known = figma.known, saved = known && figma.saved;
  // the saved token's, where they are known and no change of them is on its way
  if (saved && figma.scopes && !_waiting) _ticked = [NSMutableSet setWithArray:figma.scopes];
  for (NSUInteger i = 0; i < scopes().count; i++) MVSettingsTick(_pressed[i], [_ticked containsObject:scopes()[i][0]]);
  _saved.stringValue = !known ? @"" : MVWord(saved ? @"A token is saved in the login Keychain." : @"No token is saved.");
  _save.enabled = _token.stringValue.length > 0 && !_waiting;
  _forget.enabled = saved && !_waiting;
  _test.enabled = saved && _link.stringValue.length > 0 && !_waiting;
  _clear.enabled = figma.frames > 0 && !_waiting;
  _kept.stringValue = MVFormat(@"%@ frames, %@", @[MVCount(figma.frames), MVNetworkSize(figma.bytes)]);
  NSString *last = [figma.last[@"said"] isKindOfClass:NSString.class] && [figma.last[@"status"] integerValue] != 200 ? figma.last[@"said"] : nil;
  // the ask just refused says the same words above, with its mark
  if ([last isEqual:figma.answer[@"said"]] && !_waiting) last = nil;
  _last.stringValue = last ? MVFormat(@"Figma's last answer: %@", @[MVWord(last)]) : @"";
  _last.hidden = !last;
  [self showAnswer];
}

/// What the ask before came to, with a mark that says it in more than colour; or that it is waited on.
- (void)showAnswer {
  NSDictionary *answer = _waiting ? nil : MVFigma.shared.answer;
  if (_waiting) [_spinner startAnimation:nil];
  else [_spinner stopAnimation:nil];
  _spinner.hidden = !_waiting;
  BOOL ok = [answer[@"ok"] boolValue];
  NSString *said = [answer[@"said"] isKindOfClass:NSString.class] ? answer[@"said"] : nil;
  _mark.image = said ? MVSymbol(ok ? @"checkmark.circle.fill" : @"xmark.octagon.fill", ok ? MVGreen() : MVRed(), 13, NSFontWeightRegular) : nil;
  _mark.hidden = !said;
  NSDictionary<NSString *, NSString *> *waits = @{@"save": @"Saving…", @"scopes": @"Saving…", @"forget": @"Forgetting…", @"undo": @"Saving…", @"test": @"Asking Figma…", @"clear": @"Clearing…"};
  _answer.stringValue = _waiting ? MVWord(waits[_waiting] ?: @"") : said ? MVCapitalized(MVWord(said))
                                                                         : @"";
  _answer.hidden = !_answer.stringValue.length;
}

- (void)heard:(NSNotification *)note {
  NSString *to = MVFigma.shared.answer[@"to"];
  // a status asked as another window showed answers no ask of this pane's
  if (_waiting && [to isEqual:_waiting]) {
    _waiting = nil;
    if ([MVFigma.shared.answer[@"undo"] isKindOfClass:NSNumber.class]) [self offerBack:MVFigma.shared.answer[@"undo"]];
  }
  if (_made == parts()) [self refresh];
}

- (void)controlTextDidChange:(NSNotification *)note {
  [self refresh];
}

/// The token goes out at once, with the scopes ticked, and the field is emptied at the click: nothing here keeps it.
- (void)save:(id)sender {
  NSString *token = _token.stringValue;
  _token.stringValue = @"";
  [_token.window makeFirstResponder:nil];
  if (!token.length) return [self refresh];
  [self ask:@"save" with:@{@"token": token} scopes:YES];
}

/// Forgotten at once; for a minute after it can be put back, by the window's own Undo.
- (void)forget:(NSButton *)sender {
  [self ask:@"forget" with:nil scopes:NO];
}

- (void)offerBack:(NSNumber *)undo {
  __weak MVFigmaSettings *weak = self;
  MVToastUndo(_view.window, MVWord(@"Token forgotten. It still works until you revoke it in Figma."), @"Undo", @"Forget Token", ^{
    [weak ask:@"undo" with:@{@"id": undo} scopes:NO];
  });
}

- (void)ticked:(NSButton *)sender {
  NSString *scope = [sender.identifier substringFromIndex:@"scope:".length];
  if (sender.state == NSControlStateValueOn) [_ticked addObject:scope];
  else [_ticked removeObject:scope];
  // a saved token's are set beside it at once; with none saved they go with the next save
  if (MVFigma.shared.saved) [self ask:@"scopes" with:nil scopes:YES];
}

- (void)test:(id)sender {
  [self ask:@"test" with:@{@"link": _link.stringValue} scopes:NO];
}

- (void)clear:(id)sender {
  [self ask:@"clear" with:nil scopes:NO];
}

- (void)ask:(NSString *)what with:(nullable NSDictionary *)with scopes:(BOOL)scoped {
  _waiting = what;
  if (scoped) MVFigmaAskScopes(what, [self tickedScopes], with);
  else MVFigmaAsk(what, with);
  [self refresh];
}

@end
