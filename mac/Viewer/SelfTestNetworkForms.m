// The ways a body that is no JSON is shown on a request's card: XML and HTML laid out and as they were sent, a text and a
// picture as their bytes, and what is no text by those alone.
#import "Choices.h"
#import "NetworkCard.h"
#import "NetworkPane.h"
#import "Place.h"
#import "SelfTest.h"
#import "SelfTestNetworkCard.h"
#import "Words.h"

static MVBodyView *bodyOf(MVNetworkPane *pane) {
  return (MVBodyView *)MVNetworkPageOf([pane valueForKey:@"_detailView"], @"networkResponse");
}

/// The card told these parts of what came back, and no others.
static void tell(MVNetworkPane *pane, NSDictionary *parts, NSString *type, NSDictionary *more) {
  NSMutableDictionary *told = [parts mutableCopy];
  for (NSString *key in parts)
    if ([key hasPrefix:@"responseB"] || [key hasPrefix:@"responseI"] || [key hasPrefix:@"responseS"]) told[key] = nil;
  told[@"responseHeaders"] = @[@{@"name": @"Content-Type", @"value": type}];
  [told addEntriesFromDictionary:more];
  [pane show:@{@"op": @"network", @"detail": told}];
  MVNetworkChooseTab([pane valueForKey:@"_detailView"], @"networkResponse");
  [pane.home layoutIfNeeded];
}

static NSString *lines(NSArray<NSString *> *all) {
  return [all componentsJoinedByString:@"\n"];
}

/// The names of the ways it is offered in, those that stand.
static NSString *offered(MVBodyView *body) {
  NSMutableArray<NSString *> *names = [NSMutableArray array];
  for (NSString *name in @[@"networkTree", @"networkText", @"networkShape", @"networkLaid", @"networkAsSent", @"networkDrawn", @"networkBytes"])
    if (MVStands(MVFindControl(body, name), body)) [names addObject:[name substringFromIndex:7]];
  return [names componentsJoinedByString:@" "];
}

static void choose(MVBodyView *body, NSString *name) {
  [MVFindControl(body, name) performClick:nil];
  [body.window layoutIfNeeded];
}

static void checkMarkup(MVNetworkPane *pane, NSDictionary *parts) {
  MVBodyView *body = bodyOf(pane);
  NSString *xml = @"<?xml version=\"1.0\"?><order id=\"3\"><item><name>Tea &amp; milk</name><price>3.5</price></item><token>•••</token><empty/><note><![CDATA[a <b>]]></note></order>";
  tell(pane, parts, @"application/xml", @{@"responseBody": xml,
                                          @"responseBodySize": @(xml.length)});
  NSString *want = lines(@[@"<?xml version=\"1.0\"?>", @"<order id=\"3\">", @"  <item>", @"    <name>Tea &amp; milk</name>", @"    <price>3.5</price>", @"  </item>", @"  <token>•••</token>", @"  <empty/>", @"  <note><![CDATA[a <b>]]></note>", @"</order>"]);
  MVCheck(@"forms: XML is laid out an element to a line, one of words alone on its own, and is offered as it was sent", [body.shown isEqual:want] && [offered(body) isEqual:@"Laid AsSent Bytes"] && [body.kind hasPrefix:@"XML"], [NSString stringWithFormat:@"%@ %@\n%@", offered(body), body.kind, body.shown]);
  MVCheck(@"forms: a tag's name has an ink, the words in it the main one", ![[body inkOf:@"<name"] isEqual:[body inkOf:@"Tea"]], nil);
  body.words = @"price";
  MVCheck(@"forms: what is looked for is found in it as it is laid out", [body.count isEqual:MVFormat(@"%@ of %@", @[@"1", @"2"])], body.count);
  body.words = @"";
  [MVFindControl(body, @"networkCopyBody") performClick:nil];
  MVCheck(@"forms: Copy Body copies it as it was sent", [[MVPlaceBoard() stringForType:NSPasteboardTypeString] isEqual:xml], nil);
  choose(body, @"networkAsSent");
  MVCheck(@"forms: as sent its lines stand as they came", [body.shown isEqual:xml], body.shown);
  choose(body, @"networkLaid");
  NSString *html = @"<!DOCTYPE html><html><head><meta charset=utf-8><title>Shop</title><script>if (a<b) { x(\"</p>\") }</script></head><body><ul><li>One<li>Two <b>bold</b></ul><p class='a>b'>Hi<br>there</p></body></html>";
  tell(pane, parts, @"text/html", @{@"responseBody": html,
                                    @"responseBodySize": @(html.length)});
  want = lines(@[@"<!DOCTYPE html>", @"<html>", @"  <head>", @"    <meta charset=utf-8>", @"    <title>Shop</title>", @"    <script>if (a<b) { x(\"</p>\") }</script>", @"  </head>", @"  <body>", @"    <ul>", @"      <li>One", @"      <li>Two <b>bold</b>", @"    </ul>", @"    <p class='a>b'>Hi<br>there</p>", @"  </body>", @"</html>"]);
  MVCheck(@"forms: HTML is laid out with what has no end of its own, and a script as it came", [body.shown isEqual:want] && [body.kind hasPrefix:@"HTML"], body.shown);
  for (NSString *odd in @[@"<", @"<a", @"<a><b></a></b></c>", @"<!-->", @"<a b='>", @"<a>&</a><", @"</>", @"<![CDATA[>", @"<!DOCTYPE a [<!ENTITY b \"c\">]><a>&b;</a>", @"<a\u00a0>"]) tell(pane, parts, @"text/xml", @{@"responseBody": odd,
                                                                                                                                                                                                                        @"responseBodySize": @(odd.length)});
  MVCheck(@"forms: what is broken is shown, and breaks nothing", body.shown.length > 0, body.shown);
}

static void checkBytes(MVNetworkPane *pane, NSDictionary *parts) {
  MVBodyView *body = bodyOf(pane);
  tell(pane, parts, @"text/plain", @{@"responseBody": @"Ab\tç •••",
                                     @"responseBodySize": @9});
  NSString *first = offered(body);
  choose(body, @"networkBytes");
  NSArray<NSString *> *rows = [body.shown componentsSeparatedByString:@"\n"];
  MVCheck(@"forms: a text is offered as its bytes, each as two digits with its letter after them, a hidden value hidden there too", [first isEqual:@"Text Bytes"] && [rows[0] hasPrefix:@"41 62 09 c3 a7 20 e2 80 "] && [body.shown containsString:@"Ab... "], body.shown);
  NSString *png = @"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  tell(pane, parts, @"image/png", @{@"responseImage": png,
                                    @"responseBodySize": @70});
  MVCheck(@"forms: a picture is offered as its bytes", [offered(body) isEqual:@"Drawn Bytes"] && [body.shown hasPrefix:@"89 50 4e 47 0d 0a 1a 0a "], [NSString stringWithFormat:@"%@ %@", offered(body), body.shown]);
  choose(body, @"networkDrawn");
  MVCheck(@"forms: and drawn again", [body.shown isEqual:@""] && MVStands(MVViewNamed(body, @"networkPicture"), body), body.shown);
  tell(pane, parts, @"application/x-protobuf", @{@"responseBodySize": @10,
                                                 @"responseCoded": @YES});
  MVCheck(@"forms: what is no text says that real values show its bytes", [body.shown containsString:MVWord(@"Show Real Values")] && !offered(body).length, body.shown);
  tell(pane, parts, @"application/x-protobuf", @{@"responseBodySize": @3,
                                                 @"responseBytes": @"CgYQ"});
  MVCheck(@"forms: where they show its bytes stand, and no other way is offered", [body.shown hasPrefix:@"0a 06 10 "] && !offered(body).length && [body.kind hasPrefix:MVWord(@"Bytes")], [NSString stringWithFormat:@"%@ %@ %@", body.shown, offered(body), body.kind]);
  NSMutableString *tall = [NSMutableString string];
  while (tall.length < 70000) [tall appendString:@"0123456789"];
  tell(pane, parts, @"text/plain", @{@"responseBody": tall,
                                     @"responseBodySize": @(tall.length)});
  choose(body, @"networkBytes");
  MVCheck(@"forms: of a long one the first 64 KB stand as bytes, and it says so", [body.kind containsString:MVFormat(@"first %@ shown", @[MVNetworkSize(65536)])], body.kind);
  choose(body, @"networkText");
}

/// A path leads where a condition and a column of it lead, and the one a person copies leads back to its value.
void MVCheckNetworkPaths(void) {
  MVBodyView *body = [MVBodyView new];
  NSString *json = @"{\"say \\\"hi\\\"\":1,\"back\\\\slash\":2,\"\u015fehir\":3,\"$ref\":4,\"ref\":5,\"a b\":{\"d.e\":[6,7]}}";
  [body showParts:@{@"kept": @YES,
                    @"responseBody": json,
                    @"responseBodySize": @(json.length)}
      of:@{@"id": @1}];
  NSMutableArray<NSString *> *went = [NSMutableArray array];
  for (NSString *path in @[@"$[\"say \\\"hi\\\"\"]", @"$[\"back\\\\slash\"]", @"$[\"\\u015fehir\"]", @"$.\u015fehir", @"$.$ref", @"$['$ref']", @"$.ref", @"$['a b'][\"d.e\"][1]", @"$[\"no \\x escape\"]"]) {
    body.words = path;
    [went addObject:[NSString stringWithFormat:@"%@ %@", body.count, [body.count isEqual:MVWord(@"Not found")] ? @"" : body.path]];
  }
  NSString *one = [MVFormat(@"%@ of %@", @[@"1", @"1"]) stringByAppendingString:@" "];
  NSArray<NSString *> *led = @[@"$[\"say \\\"hi\\\"\"]", @"$[\"back\\\\slash\"]", @"$[\"\u015fehir\"]", @"$[\"\u015fehir\"]", @"$.$ref", @"$.$ref", @"$.ref", @"$[\"a b\"][\"d.e\"][1]"];
  NSMutableArray<NSString *> *want = [NSMutableArray array];
  for (NSString *path in led) [want addObject:[one stringByAppendingString:path]];
  [want addObject:[MVWord(@"Not found") stringByAppendingString:@" "]];
  MVCheck(@"paths: a key is taken with its escapes, a $ of its own and the letters of any language, and one with no such escape leads nowhere", [went isEqual:want], [went componentsJoinedByString:@" | "]);
  NSMutableArray<NSString *> *lost = [NSMutableArray array];
  for (NSString *path in led) {
    body.words = path;
    if (![body.path isEqual:path]) [lost addObject:[NSString stringWithFormat:@"%@ went to %@", path, body.path]];
  }
  MVCheck(@"paths: the path of a value, as its row copies it, leads back to it", !lost.count, [lost componentsJoinedByString:@" | "]);
}

void MVCheckNetworkForms(MVNetworkPane *pane, NSDictionary *parts) {
  MVCheckNetworkPaths();
  checkMarkup(pane, parts);
  checkBytes(pane, parts);
}
