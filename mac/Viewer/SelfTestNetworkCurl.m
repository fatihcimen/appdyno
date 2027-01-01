// A cURL command pasted in the address of a new request: what the form is filled with of it, as a shell and curl would
// read it, and what is named as left out.
#import "NetworkEditor.h"
#import "SelfTest.h"
#import "SelfTestNetworkCompare.h"
#import "Words.h"

static NSTextField *field(NSView *view, NSString *name) {
  return (NSTextField *)MVFindNamed(view, name);
}

static MVRequestEditor *gEditor;

static NSTextField *address(void) {
  return field(gEditor, @"networkHeldUrl");
}

/// Pasted as ⌘V does, from a pasteboard of the test's own: a person's is never touched.
static void paste(NSString *text) {
  NSPasteboard *board = [NSPasteboard pasteboardWithUniqueName];
  [board clearContents];
  [board setString:text forType:NSPasteboardTypeString];
  [(NSTextView *)address().currentEditor readSelectionFromPasteboard:board type:NSPasteboardTypeString];
  [board releaseGlobally];
}

/// A new form with that pasted after the address it begins with, and what its Send would tell the parent.
static NSDictionary *filled(NSString *text) {
  __block NSDictionary *sent = nil;
  NSWindow *window = gEditor.window;
  gEditor.onSend = ^(NSDictionary *control) {
    if (control.count) sent = control;
  };
  [gEditor cancelOperation:nil];
  [gEditor showNew:@"https://api.test/"];
  paste(text);
  [window makeFirstResponder:nil];
  NSButton *send = MVFindControl(gEditor, @"networkNewSend");
  [send sendAction:send.action to:send.target];
  [gEditor answered:@{@"ok": @NO,
                      @"new": @YES,
                      @"text": @"no"}];
  return sent ?: @{};
}

static BOOL is(NSDictionary *sent, NSString *method, NSString *url, NSString *headers, NSString *body) {
  return [sent[@"method"] isEqual:method] && [sent[@"url"] isEqual:url] && [sent[@"headers"] isEqual:headers] && [sent[@"body"] isEqual:body];
}

/// The first words that stand in a view.
static NSString *_Nullable wordsIn(NSView *_Nullable view) {
  if (!view || view.isHiddenOrHasHiddenAncestor) return nil;
  if ([view isKindOfClass:NSTextField.class]) return ((NSTextField *)view).stringValue;
  for (NSView *part in view.subviews) {
    NSString *words = wordsIn(part);
    if (words) return words;
  }
  return nil;
}

/// What stands under the address.
static NSString *noted(void) {
  return wordsIn(MVFindNamed(gEditor, @"networkFormNote")) ?: @"";
}

static void checkForms(void) {
  NSDictionary *sent = filled(@"curl 'https://api.test/v1/orders?a=1' \\\n  -H 'Accept: application/json' \\\n  -H 'X-Trace: it'\\''s' \\\n  --compressed\nls -la");
  MVCheck(@"curl: a command on lines of its own fills the address and the headers, and the next command is none of it", is(sent, @"GET", @"https://api.test/v1/orders?a=1", @"Accept: application/json\nX-Trace: it's", @""), sent.description);
  sent = filled(@"curl -sSL -XPUT \"https://api.test/v1/a\" -H \"Content-Type: application/json\" -H 'Content-Length: 4' --data-raw $'{\\'n\\':\"k\\u0131\\n\"}'");
  MVCheck(@"curl: letters in one word, and a body with codes in it", is(sent, @"PUT", @"https://api.test/v1/a", @"Content-Type: application/json", @"{'n':\"kı\n\"}"), sent.description);
  sent = filled(@"curl api.test/v1/b -d a=1 -d 'b=2' --data-urlencode 'c=x y&z' -u ada:secret -b 'sid=1' -A probe");
  MVCheck(@"curl: what curl sends by itself stands in the form too: POST, the kind of body, the user and the cookie", is(sent, @"POST", @"http://api.test/v1/b", @"Authorization: Basic YWRhOnNlY3JldA==\nCookie: sid=1\nUser-Agent: probe\nContent-Type: application/x-www-form-urlencoded", @"a=1&b=2&c=x%20y%26z"), sent.description);
  sent = filled(@"$ curl -G https://api.test/v1/c?x=1#top -d q=2");
  NSDictionary *json = filled(@"curl --json '{\"a\":1}' https://api.test/v1/d");
  MVCheck(@"curl: -G puts the data in the query, and --json says what it is", is(sent, @"GET", @"https://api.test/v1/c?x=1&q=2#top", @"", @"") && is(json, @"POST", @"https://api.test/v1/d", @"Content-Type: application/json\nAccept: application/json", @"{\"a\":1}"), [NSString stringWithFormat:@"%@ %@", sent, json]);
}

static void checkNote(void) {
  [gEditor cancelOperation:nil];
  [gEditor showNew:@"https://api.test/"];
  NSString *before = noted();
  paste(@"curl https://api.test/v1/up -x http://other.test:1 -F 'a=@b.png' -d @big.json --some-day");
  NSString *after = noted();
  MVCheck(@"curl: the form says that one may be pasted, and then what of it was left out, by its name", [before isEqual:MVWord(@"You can paste a cURL command here")] && [after isEqual:@"Filled in from the cURL command, without -x, -F, -d @big.json, --some-day, which cannot be sent from here"] && [address().stringValue isEqual:@"https://api.test/v1/up"], [NSString stringWithFormat:@"%@ | %@ | %@", before, after, address().stringValue]);
  paste(@"curl https://api.test/v1/up -d '{}'");
  NSView *body = MVFindNamed(gEditor, @"networkHeldBody");
  MVCheck(@"curl: the body that came with it stands in sight", body && !body.isHiddenOrHasHiddenAncestor, [body description]);
  MVTypeIn(address(), @"https://api.test/v1/up2");
  MVCheck(@"curl: that goes as a person writes on", !noted().length, noted());
  // typed, or with no address in it, it is an address like any other
  [gEditor cancelOperation:nil];
  [gEditor showNew:@""];
  paste(@"curling.test");
  NSString *word = address().stringValue;
  [gEditor cancelOperation:nil];
  [gEditor showNew:@""];
  paste(@"curl --help");
  MVCheck(@"curl: what is no command with an address is left as it was pasted", [word isEqual:@"curling.test"] && [address().stringValue isEqual:@"curl --help"], [NSString stringWithFormat:@"%@ %@", word, address().stringValue]);
}

void MVCheckNetworkCurl(void) {
  NSWindow *window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 560, 500) styleMask:NSWindowStyleMaskBorderless backing:NSBackingStoreBuffered defer:YES];
  window.releasedWhenClosed = NO;
  gEditor = [[MVRequestEditor alloc] initWithFrame:NSMakeRect(0, 0, 560, 500)];
  [window.contentView addSubview:gEditor];
  [gEditor showNew:@""];
  checkForms();
  checkNote();
  gEditor = nil;
  [window close];
}
