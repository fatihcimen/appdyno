// Settings' Figma pane by real clicks, against what its parent would answer: a token typed goes out once, at Save, with
// the scopes ticked, and the field is empty from that click; scopes, Test, Forget and Clear each ask what they name, and
// each answer is said in words with a mark. The token is a stand-in, never printed: no check says what was sent whole.
#import "Figma.h"
#import "Poke.h"
#import "SelfTest.h"
#import "SelfTestSweepRules.h"
#import "SettingsParts.h"
#import "Words.h"

/// A stand-in token, shaped as no real one is.
static NSString *const kStandIn = @"stand-in-token-of-the-self-test-0000";

/// How the parent says Figma stands, with the answer of the ask before where one is given.
static void told(BOOL saved, NSArray *_Nullable scopes, NSUInteger frames, NSDictionary *_Nullable answer) {
  NSMutableDictionary *figma = [@{@"saved": @(saved),
                                  @"cache": @{@"frames": @(frames), @"bytes": @(frames * 290000)}} mutableCopy];
  figma[@"scopes"] = scopes;
  figma[@"answer"] = answer;
  MVSettingsHeard(@{@"op": @"hub", @"figma": figma});
}

static NSString *words(NSString *name) {
  NSTextField *field = (NSTextField *)MVSettingsShown(name);
  return field.isHiddenOrHasHiddenAncestor ? @"" : field.stringValue;
}

/// Out of sight: hidden, or taken out of the row it stood in.
static BOOL gone(NSString *name) {
  NSView *view = MVSettingsShown(name);
  return !view || view.isHiddenOrHasHiddenAncestor;
}

static BOOL ticked(NSString *scope) {
  return ((NSButton *)MVSettingsShown([@"scope:" stringByAppendingString:scope])).state == NSControlStateValueOn;
}

/// Typed into a field as a person types, the field's own delegate told.
static void type(NSString *name, NSString *text) {
  NSTextField *field = (NSTextField *)MVSettingsShown(name);
  [field.window makeFirstResponder:field];
  [field.currentEditor insertText:text];
  MVPump(0.05);
}

/// Each element a screen reader meets from `element` on whose words take in `words`: its role and what it hears, and
/// beside them in `whose` its class.
static void heardOf(id element, NSString *words, NSMutableArray<NSString *> *found, NSMutableArray<NSString *> *whose) {
  NSString *heard = MVAnswer(element, @selector(accessibilityTitle), NSString.class);
  if (!heard.length) heard = MVAnswer(element, @selector(accessibilityValue), NSString.class);
  if (!heard.length) heard = MVAnswer(element, @selector(accessibilityLabel), NSString.class);
  if ([heard containsString:words]) {
    [found addObject:[NSString stringWithFormat:@"%@ “%@”", MVAnswer(element, @selector(accessibilityRole), NSString.class), heard]];
    [whose addObject:[NSString stringWithFormat:@"%@ %@", NSStringFromClass([element class]), found.lastObject]];
  }
  for (id child in MVAnswer(element, @selector(accessibilityChildren), NSArray.class)) heardOf(child, words, found, whose);
}

static void checkSave(NSMutableArray<NSDictionary *> *asked) {
  told(NO, nil, 0, nil);
  BOOL none = [words(@"figmaToken") isEqual:@""] && !((NSButton *)MVSettingsShown(@"figmaSave")).enabled && !((NSButton *)MVSettingsShown(@"figmaForget")).enabled && !((NSButton *)MVSettingsShown(@"figmaTest")).enabled;
  MVCheck(@"figma: with no token saved it says so, Save waits for one, and Forget and Test are off", none && [((NSTextField *)MVViewNamed(MVSettings.shared.window.contentView, @"figmaToken")).placeholderString isEqual:MVWord(@"Paste a personal access token")], nil);
  MVCheck(@"figma: reading and versions are ticked for the next save, commenting is not", ticked(@"file_content:read") && ticked(@"file_metadata:read") && !ticked(@"file_comments:write"), nil);
  type(@"figmaToken", kStandIn);
  BOOL clicked = MVSettingsClick(@"figmaSave");
  NSDictionary *save = asked.lastObject;
  BOOL once = [[asked filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"token != nil"]] count] == 1;
  BOOL sent = [save[@"do"] isEqual:@"save"] && [save[@"token"] isEqual:@YES] && [save[@"scopes"] isEqual:@[@"file_content:read", @"file_metadata:read"]];
  NSSecureTextField *field = (NSSecureTextField *)MVSettingsShown(@"figmaToken");
  BOOL emptied = field.stringValue.length == 0 && !field.currentEditor;
  MVCheck(@"figma: Save, by a real click, sends the token once with the scopes ticked, and the field is empty from that click", clicked && sent && once && emptied, [NSString stringWithFormat:@"clicked %d, sent %d, once %d, emptied %d", clicked, sent, once, emptied]);
  MVCheck(@"figma: it says it saves, by a spinner, until the parent answers", [words(@"figmaAnswer") isEqual:MVWord(@"Saving…")], words(@"figmaAnswer"));
  told(YES, @[@"file_content:read", @"file_metadata:read"], 0, @{@"to": @"save",
                                                                 @"ok": @YES,
                                                                 @"said": @"Saved"});
  MVCheck(@"figma: the answer says it was saved, and Forget is on", [words(@"figmaAnswer") isEqual:MVWord(@"Saved")] && ((NSButton *)MVSettingsShown(@"figmaForget")).enabled, words(@"figmaAnswer"));
}

static void checkScopes(NSMutableArray<NSDictionary *> *asked) {
  BOOL clicked = MVSettingsClick(@"scope:file_comments:write");
  NSDictionary *scopes = asked.lastObject;
  MVCheck(@"figma: a scope ticked by a real click with a token saved sets the scopes beside it alone, no token sent", clicked && [scopes[@"do"] isEqual:@"scopes"] && !scopes[@"token"] && [scopes[@"scopes"] count] == 3 && ticked(@"file_comments:write"), nil);
  told(YES, @[@"file_content:read", @"file_metadata:read", @"file_comments:write"], 0, @{@"to": @"scopes",
                                                                                         @"ok": @YES,
                                                                                         @"said": @"Saved"});
  MVCheck(@"figma: and the ticks stand as the parent says the token's do", ticked(@"file_comments:write") && MVFigma.shared.saved && [MVFigma.shared hasScope:@"file_comments:write"], nil);
  // Figma's own name stands in the box's title, after its words: a screen reader, walking the window as it does, meets
  // both in one checkbox and nowhere else
  NSButton *box = (NSButton *)MVSettingsShown(@"scope:file_comments:write");
  NSMutableArray<NSString *> *met = [NSMutableArray array], *whose = [NSMutableArray array];
  heardOf(box.window, @"file_comments:write", met, whose);
  NSString *one = [NSString stringWithFormat:@"%@ “%@ file_comments:write”", NSAccessibilityCheckBoxRole, MVWord(@"Post comments")];
  MVCheck(@"figma: a screen reader hears a scope's box by its words and Figma's own name, as one checkbox", [met isEqual:@[one]], [NSString stringWithFormat:@"%@; its cell %@ “%@”", [whose componentsJoinedByString:@" | "], [box.cell accessibilityRole], [box.cell accessibilityTitle]]);
  NSString *byName = @"figma: a real click on a scope's own name, in its box's title, ticks the box off";
  if (!MVMayClick()) return MVSkip(byName, MVClicksRefusedWhy);
  // near the name's end, well past the box's words
  NSRect drawn = [box.cell titleRectForBounds:box.bounds];
  MVRealClick(box.window, [box convertPoint:NSMakePoint(NSMinX(drawn) + box.attributedTitle.size.width - 12, NSMidY(drawn)) toView:nil]);
  MVPump(0.05);
  NSDictionary *untick = asked.lastObject;
  MVCheck(byName, !ticked(@"file_comments:write") && [untick[@"do"] isEqual:@"scopes"] && [untick[@"scopes"] count] == 2, untick.description);
  told(YES, @[@"file_content:read", @"file_metadata:read"], 0, @{@"to": @"scopes",
                                                                 @"ok": @YES,
                                                                 @"said": @"Saved"});
}

static void checkTest(NSMutableArray<NSDictionary *> *asked) {
  type(@"figmaLink", @"https://www.figma.com/design/AbC123/Shop?node-id=1-2");
  BOOL clicked = MVSettingsClick(@"figmaTest");
  NSDictionary *test = asked.lastObject;
  NSView *spinner = MVSettingsShown(@"figmaSpinner");
  MVCheck(@"figma: Test, by a real click, asks Figma for the link's file details, saying so by a spinner", clicked && [test[@"do"] isEqual:@"test"] && [test[@"link"] hasPrefix:@"https://www.figma.com/design/AbC123"] && !test[@"token"] && [words(@"figmaAnswer") isEqual:MVWord(@"Asking Figma…")] && spinner && !spinner.isHiddenOrHasHiddenAncestor, test.description);
  NSString *refused = @"Figma refused the saved token (403, \"Invalid token\"): it has expired";
  told(YES, @[@"file_content:read"], 0, @{@"to": @"test",
                                          @"ok": @NO,
                                          @"said": refused});
  MVCheck(@"figma: a refusal is said as Figma gave it, with a mark that is not colour alone", [words(@"figmaAnswer") isEqual:MVWord(refused)] && ((NSImageView *)MVSettingsShown(@"figmaMark")).image && gone(@"figmaSpinner"), words(@"figmaAnswer"));
  // the parent keeps it as Figma's last answer too
  MVSettingsHeard(@{@"op": @"hub",
                    @"figma": @{@"saved": @YES, @"scopes": @[@"file_content:read"], @"last": @{@"status": @403, @"said": refused, @"at": @0}, @"answer": @{@"to": @"test", @"ok": @NO, @"said": refused}}});
  BOOL once = gone(@"figmaLast");
  told(YES, @[@"file_content:read"], 0, nil);
  MVSettingsHeard(@{@"op": @"hub",
                    @"figma": @{@"saved": @YES, @"scopes": @[@"file_content:read"], @"last": @{@"status": @403, @"said": refused, @"at": @0}}});
  MVCheck(@"figma: a refusal just heard is not said a second time as Figma's last answer, which is said where nothing was asked", once && [words(@"figmaLast") containsString:@"Invalid token"], [NSString stringWithFormat:@"once %d; “%@”", once, words(@"figmaLast")]);
  MVTestTurkish(YES);
  [MVSettings.shared.window close];
  [MVSettings.shared setValue:nil forKey:@"window"];
  [MVSettings.shared show];
  told(YES, @[@"file_content:read"], 0, @{@"to": @"test",
                                          @"ok": @NO,
                                          @"said": refused});
  NSString *turkish = words(@"figmaAnswer");
  NSTextField *link = (NSTextField *)MVViewNamed(MVSettings.shared.window.contentView, @"figmaLink");
  double hint = [link.placeholderString sizeWithAttributes:@{NSFontAttributeName: link.font}].width;
  MVCheck(@"figma: in Turkish the link's hint fits its field, and its label and its button are one word", hint <= NSWidth(link.frame) - 12 && [MVWord(@"Test:") hasPrefix:@"Test"], [NSString stringWithFormat:@"“%@” %.0f of %.0f; %@ %@", link.placeholderString, hint, NSWidth(link.frame), MVWord(@"Test:"), MVWord(@"Test")]);
  MVTestTurkish(NO);
  [MVSettings.shared.window close];
  [MVSettings.shared setValue:nil forKey:@"window"];
  [MVSettings.shared show];
  MVCheck(@"figma: and in Turkish where the Mac speaks it", [turkish hasPrefix:@"Figma kayıtlı token'ı reddetti"] && [turkish containsString:@"süresi dolmuş"], turkish);
  told(YES, @[@"file_content:read"], 0, @{@"to": @"test",
                                          @"ok": @YES,
                                          @"said": @"Figma read the details of “Shop”"});
  MVCheck(@"figma: one that read the file says so, by its name", [words(@"figmaAnswer") isEqual:@"Figma read the details of “Shop”"], words(@"figmaAnswer"));
}

static void checkForgetAndClear(NSMutableArray<NSDictionary *> *asked) {
  NSWindow *window = MVSettings.shared.window;
  NSUInteger before = asked.count;
  BOOL clicked = MVSettingsClick(@"figmaForget");
  double slid = 0;
  NSWindow *sheet = MVSheetIn(window, &slid);
  BOOL waits = sheet && asked.count == before;
  __block NSDictionary *sure = nil;
  if (sheet.contentView) MVSheetPoseKey(sheet, ^{
    sure = MVClickControl(sheet, MVFindControl(sheet.contentView, @"figmaForgetSure"), @"figmaForgetSure");
  });
  // and slides out over passes of its own
  for (int tries = 0; tries < 100 && window.attachedSheet; tries++) MVPump(0.05);
  BOOL forgot = [asked.lastObject[@"do"] isEqual:@"forget"], gone = !window.attachedSheet;
  MVCheck(@"figma: Forget asks first, and forgets only on the person's word, both by real clicks", clicked && waits && [sure[@"isIt"] boolValue] && forgot && gone, [NSString stringWithFormat:@"clicked %d, sheet %d in place after %.0f ms, waits %d, sure %@, forgot %d, sheet gone %d", clicked, sheet != nil, slid, waits, sure, forgot, gone]);
  // a sheet left standing holds every click after it
  if (window.attachedSheet) [window endSheet:window.attachedSheet];
  told(NO, nil, 12, @{@"to": @"forget",
                      @"ok": @YES,
                      @"said": @"Forgotten"});
  MVCheck(@"figma: the frames kept are said with their size, and Clear is on while there are some", [words(@"figmaKept") isEqual:MVFormat(@"%@ frames, %@", @[MVCount(12), MVNetworkSize(12 * 290000)])] && ((NSButton *)MVSettingsShown(@"figmaClear")).enabled, words(@"figmaKept"));
  clicked = MVSettingsClick(@"figmaClear");
  MVCheck(@"figma: Clear, by a real click, asks the frames kept to go", clicked && [asked.lastObject[@"do"] isEqual:@"clear"], [NSString stringWithFormat:@"clicked %d, last asked %@", clicked, asked.lastObject[@"do"]]);
  told(NO, nil, 0, @{@"to": @"clear",
                     @"ok": @YES,
                     @"said": @"Cleared"});
  MVCheck(@"figma: and with none kept Clear is off", !((NSButton *)MVSettingsShown(@"figmaClear")).enabled && [words(@"figmaAnswer") isEqual:MVWord(@"Cleared")], nil);
}

void MVCheckSettingsFigma(void) {
  NSMutableArray<NSDictionary *> *asked = [NSMutableArray array];
  MVTapEmits(^(NSDictionary *message) {
    if (![message[@"action"] isEqual:@"figma"]) return;
    // kept as whether it was the stand-in, so that no check's detail can say a token
    NSMutableDictionary *kept = [message mutableCopy];
    if (kept[@"token"]) kept[@"token"] = @([kept[@"token"] isEqual:kStandIn]);
    [asked addObject:kept];
  });
  // Settings asks how Figma stands each time it shows: a terminal may have saved or forgotten a token meanwhile
  [MVSettings.shared showPane:MVSettingsFigma];
  [MVSettings.shared show];
  MVCheck(@"figma: shown, Settings asks the parent how Figma stands", [asked.lastObject[@"do"] isEqual:@"status"], [asked.lastObject description]);
  checkSave(asked);
  checkScopes(asked);
  checkTest(asked);
  checkForgetAndClear(asked);
  MVTapEmits(nil);
  told(NO, nil, 0, nil);
}
