// What SimAX.m reads of another process drawn over the app in front, read into it alone. On a watch the system's alert
// is Carousel's and the keyboard QuickboardViewService's: neither is in the app's own tree, and XCTest's snapshot of
// them is refused (their element's pid reads -1), so their own accessibility is walked from the element at a point.

static const int kOverLevels = 40;

// The element a point shows, in whichever process draws it; nil where nothing does.
static id elementAt(NSDictionary *q) {
  SEL at = NSSelectorFromString(@"elementAtCoordinate:withVisualPadding:");
  if (![(id)gAXElement respondsToSelector:at]) return nil;
  CGPoint p = CGPointMake([q[@"x"] doubleValue], [q[@"y"] doubleValue]);
  return ((id (*)(id, SEL, CGPoint, BOOL))objc_msgSend)(gAXElement, at, p, NO);
}

static id valueOf(id e, NSString *key) {
  return [e respondsToSelector:NSSelectorFromString(key)] ? [e valueForKey:key] : nil;
}

// One element and what it holds, in the shape `build` gives a snapshot's, with no automation type: the host takes one
// from the traits.
static NSDictionary *walked(id e, int left) {
  NSMutableDictionary *node = [NSMutableDictionary dictionaryWithCapacity:6];
  // l and v, as a snapshot's; no identifier: these elements give their window's number, "0", as one
  for (NSString *key in @[@"label", @"value"]) {
    id v = valueOf(e, key);
    if ([v isKindOfClass:NSString.class] && [v length]) node[[key substringToIndex:1]] = v;
  }
  CGRect r = [(id<AX>)e frame];
  if (isfinite(r.origin.x) && isfinite(r.origin.y) && isfinite(r.size.width) && isfinite(r.size.height))
    node[@"f"] = @[@(r.origin.x), @(r.origin.y), @(r.size.width), @(r.size.height)];
  id traits = valueOf(e, @"traits");
  if ([traits isKindOfClass:NSNumber.class]) node[@"t"] = [traits stringValue];
  NSMutableArray *kids = [NSMutableArray array];
  if (left > 0)
    for (id child in valueOf(e, @"children") ?: @[]) [kids addObject:walked(child, left - 1)];
  if (kids.count) node[@"k"] = kids;
  return node;
}

// What draws the point `x`, `y`, walked from the highest element above the one there that still holds it among its
// children: higher, Carousel's own element lists its windows, and the scene an alert is in is none of them.
static NSDictionary *readOver(NSDictionary *q) {
  id e = elementAt(q);
  if (!e) return refuse(@"nothing-there");
  pid_t pid = [(id<AX>)e pid];
  id top = e;
  for (int i = 0; i < kOverLevels; i++) {
    id up = valueOf(top, @"parent");
    if (!up || [(id<AX>)up pid] != pid || ![valueOf(up, @"children") containsObject:top]) break;
    top = up;
  }
  NSString *bundle = valueOf(top, @"bundleId") ?: valueOf(e, @"bundleId");
  return @{@"ok": @YES,
           @"pid": @(pid),
           @"bundle": [bundle isKindOfClass:NSString.class] ? bundle : @"",
           @"tree": walked(top, kOverLevels)};
}
