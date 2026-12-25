// The Views pane's rows, as its outline lists them: each view drawn under the view it is in, its class short, a symbol of
// its kind, its id, words and frame after it; a Flutter app's own widgets under their heading.
#import "ViewsPane.h"
#import "Words.h"

/// The card of the view chosen: the size of what names a line and of what it says, the room after the names' column, and
/// under a line.
static const CGFloat kNamed = 11, kValue = 12, kAfterNames = 10, kUnderLine = 2;

NSIndexSet *MVViewsShown(NSArray<NSDictionary *> *views) {
  NSMutableIndexSet *shown = [NSMutableIndexSet indexSet];
  [views enumerateObjectsUsingBlock:^(NSDictionary *v, NSUInteger at, __unused BOOL *stop) {
    NSDictionary *r = v[@"rect"];
    BOOL drawn = ![v[@"hidden"] boolValue] && (v[@"alpha"] ? [v[@"alpha"] doubleValue] > 0 : YES) && [r[@"width"] doubleValue] > 0 && [r[@"height"] doubleValue] > 0;
    NSNumber *parent = v[@"parent"];
    if (drawn && (!parent || [shown containsIndex:parent.unsignedIntegerValue])) [shown addIndex:at];
  }];
  return shown;
}

NSUInteger MVViewDepth(NSArray<NSDictionary *> *views, NSUInteger at) {
  NSUInteger depth = 0;
  // a parent comes before its children: one at or after is no parent, and a read that said so ends the count
  for (NSNumber *parent = views[at][@"parent"]; [parent isKindOfClass:NSNumber.class] && parent.unsignedIntegerValue < at; parent = views[at][@"parent"]) {
    at = parent.unsignedIntegerValue;
    depth++;
  }
  return depth;
}

NSString *MVViewsReadAt(NSNumber *read) {
  static NSDateFormatter *clock;
  if (!clock) {
    clock = [NSDateFormatter new];
    clock.timeStyle = NSDateFormatterMediumStyle;
    clock.dateStyle = NSDateFormatterNoStyle;
  }
  return MVFormat(@"Read at %@, and again as the screen changes", @[[clock stringFromDate:[NSDate dateWithTimeIntervalSince1970:read.doubleValue / 1000]]]);
}

/// What kind of view a class is, by its name on either platform, as a symbol before its row: a tree of names alone reads
/// as a wall of words. The first that the name holds.
static NSString *const kKinds[][2] = {
    {@"Window", @"macwindow"},
    {@"TextField", @"character.cursor.ibeam"},
    {@"EditText", @"character.cursor.ibeam"},
    {@"Button", @"capsule"},
    {@"Label", @"textformat"},
    {@"Text", @"textformat"},
    {@"Image", @"photo"},
    {@"Switch", @"switch.2"},
    {@"Scroll", @"scroll"},
    {@"Table", @"list.bullet"},
    {@"Collection", @"square.grid.2x2"},
    {@"Recycler", @"list.bullet"},
    {@"List", @"list.bullet"},
};

static NSString *kindOf(NSString *cls) {
  for (size_t i = 0; i < sizeof kKinds / sizeof kKinds[0]; i++)
    if ([cls containsString:kKinds[i][0]]) return kKinds[i][1];
  return @"rectangle";
}

/// A class as a row says it: a generic's arguments, which run to hundreds of characters in SwiftUI's, left out, and its
/// package or module, as com.android.internal.policy.DecorView cut its own name off at the Inspector's width. The
/// row's help has it whole.
static NSString *shortClass(NSString *cls) {
  NSRange generic = [cls rangeOfString:@"<"];
  NSString *name = generic.location == NSNotFound ? cls : [cls substringToIndex:generic.location];
  // a Swift type private to its file reads as (FloatingBarHostingView in $1c568131c), after its module
  NSRange in = [name rangeOfString:@" in $"];
  if (in.location != NSNotFound) name = [name substringToIndex:in.location];
  name = [name componentsSeparatedByString:@"."].lastObject ?: name;
  name = [name stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"("]];
  return generic.location == NSNotFound ? name : [name stringByAppendingString:@"<…>"];
}

NSString *MVViewsFigure(id value) {
  return MVFigure([value doubleValue], fmod([value doubleValue], 1) == 0 ? 0 : 1);
}

/// An Android view's id without its app's package, as dev.appdyno.fixture:id/fetch cut a row off at the Inspector's
/// width; the system's keep theirs, and the card of the view chosen has it whole.
static NSString *shortId(NSString *viewId) {
  NSRange in = [viewId rangeOfString:@":id/"];
  return in.location == NSNotFound || [viewId hasPrefix:@"android:"] ? viewId : [viewId substringFromIndex:NSMaxRange(in)];
}

/// A view's id, its words and its frame, on one line, as its row has them.
NSString *MVAboutView(NSDictionary *v) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  if ([v[@"id"] length]) [parts addObject:[@"#" stringByAppendingString:shortId(v[@"id"])]];
  NSString *words = [v[@"label"] length] ? v[@"label"] : v[@"text"];
  if (words.length) [parts addObject:[NSString stringWithFormat:@"“%@”", words]];
  NSDictionary *r = v[@"rect"];
  [parts addObject:[NSString stringWithFormat:@"%@,%@ %@×%@", MVViewsFigure(r[@"x"]), MVViewsFigure(r[@"y"]), MVViewsFigure(r[@"width"]), MVViewsFigure(r[@"height"])]];
  return [parts componentsJoinedByString:@"  "];
}

/// What is known of a view, each by its name: how the app names it, its words, where it stands, and what else was read.
static NSArray<NSArray<NSString *> *> *knownOf(NSDictionary *v) {
  NSMutableArray<NSArray<NSString *> *> *known = [NSMutableArray array];
  if ([v[@"id"] length]) [known addObject:@[MVWord(@"Name"), v[@"id"]]];
  NSString *words = [v[@"label"] length] ? v[@"label"] : v[@"text"];
  if (words.length) [known addObject:@[MVWord(@"Text"), words]];
  NSDictionary *r = v[@"rect"];
  [known addObject:@[MVWord(@"Place"), [NSString stringWithFormat:@"%@, %@", MVViewsFigure(r[@"x"]), MVViewsFigure(r[@"y"])]]];
  [known addObject:@[MVWord(@"Size"), [NSString stringWithFormat:@"%@ × %@", MVViewsFigure(r[@"width"]), MVViewsFigure(r[@"height"])]]];
  if (v[@"alpha"]) [known addObject:@[MVWord(@"Alpha"), MVViewsFigure(v[@"alpha"])]];
  if ([v[@"controller"] length]) [known addObject:@[MVWord(@"Controller"), v[@"controller"]]];
  return known;
}

NSAttributedString *MVViewSaid(NSDictionary *v, NSString *heading, NSArray<NSString *> *placed) {
  NSFont *name = [NSFont systemFontOfSize:kNamed], *value = [NSFont systemFontOfSize:kValue], *title = [NSFont systemFontOfSize:kValue weight:NSFontWeightSemibold];
  NSArray<NSArray<NSString *> *> *known = knownOf(v);
  CGFloat names = 0;
  for (NSArray<NSString *> *one in known) names = MAX(names, ceil([one[0] sizeWithAttributes:@{NSFontAttributeName: name}].width));
  // the values stand in one column, a long one's second line under its first
  NSMutableParagraphStyle *column = [NSMutableParagraphStyle new];
  column.tabStops = @[[[NSTextTab alloc] initWithTextAlignment:NSTextAlignmentLeft location:names + kAfterNames options:@{}]];
  column.headIndent = names + kAfterNames;
  column.paragraphSpacing = kUnderLine;
  NSMutableParagraphStyle *head = [NSMutableParagraphStyle new];
  head.paragraphSpacing = 2 * kUnderLine;
  NSMutableParagraphStyle *apart = [head mutableCopy];
  apart.paragraphSpacingBefore = 3 * kUnderLine;
  NSMutableAttributedString *said = [NSMutableAttributedString new];
  void (^add)(NSString *, NSFont *, NSColor *, NSParagraphStyle *) = ^(NSString *words, NSFont *font, NSColor *color, NSParagraphStyle *style) {
    [said appendAttributedString:[[NSAttributedString alloc] initWithString:words attributes:@{NSFontAttributeName: font, NSForegroundColorAttributeName: color, NSParagraphStyleAttributeName: style}]];
  };
  add([[v[@"class"] description] ?: @"" stringByAppendingString:@"\n"], title, MVInkColor(), head);
  for (NSArray<NSString *> *one in known) {
    add([one[0] stringByAppendingString:@"\t"], name, MVQuietColor(), column);
    add([one[1] stringByAppendingString:@"\n"], value, MVInkColor(), column);
  }
  add([heading stringByAppendingString:@"\n"], [NSFont systemFontOfSize:kNamed weight:NSFontWeightSemibold], MVQuietColor(), apart);
  add([placed componentsJoinedByString:@"\n"], [NSFont monospacedSystemFontOfSize:kNamed weight:NSFontWeightRegular], MVInkColor(), NSParagraphStyle.defaultParagraphStyle);
  return said;
}

/// A Flutter widget's file and line, its words and the element that shows them, on one line.
NSString *MVAboutWidget(NSDictionary *w) {
  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  if ([w[@"source"] length]) [parts addObject:w[@"source"]];
  if ([w[@"text"] length]) [parts addObject:[NSString stringWithFormat:@"“%@”", w[@"text"]]];
  if ([w[@"ref"] length]) [parts addObject:w[@"ref"]];
  return [parts componentsJoinedByString:@"  "];
}

/// A view's key: its place among the views of its class in the view it is in, under that view's key, so that a read again
/// of the same screen gives it the same, and what a person opened stays open.
static NSString *keyOf(NSString *over, NSDictionary *v, NSMutableDictionary<NSString *, NSNumber *> *counted) {
  NSString *kind = [NSString stringWithFormat:@"%@/%@", over, [v[@"class"] description] ?: @""];
  NSUInteger nth = counted[kind].unsignedIntegerValue;
  counted[kind] = @(nth + 1);
  return [NSString stringWithFormat:@"%@#%lu", kind, (unsigned long)nth];
}

NSArray<MVOutlineRow *> *MVViewsRows(NSArray<NSDictionary *> *views, NSArray<NSDictionary *> *widgets, NSMutableArray *keys) {
  NSMutableArray<MVOutlineRow *> *top = [NSMutableArray array];
  NSMutableDictionary<NSNumber *, NSMutableArray<MVOutlineRow *> *> *under = [NSMutableDictionary dictionary];
  NSMutableDictionary<NSString *, NSNumber *> *counted = [NSMutableDictionary dictionary];
  NSMutableArray *byIndex = [NSMutableArray arrayWithCapacity:views.count];
  [keys removeAllObjects];
  NSIndexSet *shown = MVViewsShown(views);
  for (NSUInteger at = 0; at < views.count; at++) {
    [keys addObject:NSNull.null];
    [byIndex addObject:NSNull.null];
    if (![shown containsIndex:at]) continue;
    NSDictionary *v = views[at];
    // a parent comes before its children, and a drawn view's parent is drawn
    NSNumber *parent = [v[@"parent"] isKindOfClass:NSNumber.class] && [v[@"parent"] unsignedIntegerValue] < at ? v[@"parent"] : nil;
    NSString *over = parent && keys[parent.unsignedIntegerValue] != NSNull.null ? keys[parent.unsignedIntegerValue] : nil;
    NSString *title = shortClass([v[@"class"] description] ?: @"");
    MVOutlineRow *row = [MVOutlineRow rowKeyed:keyOf(over ?: @"", v, counted) title:title detail:MVAboutView(v) symbol:kindOf(title)];
    row.help = [v[@"class"] description];
    row.content = YES;
    keys[at] = row.key;
    byIndex[at] = row;
    NSMutableArray<MVOutlineRow *> *siblings = top;
    if (over) {
      siblings = under[parent] ?: [NSMutableArray array];
      under[parent] = siblings;
    }
    [siblings addObject:row];
  }
  for (NSNumber *at in under) ((MVOutlineRow *)byIndex[at.unsignedIntegerValue]).children = under[at];
  if (!widgets.count) return top;
  MVOutlineRow *heading = [MVOutlineRow rowKeyed:@"widgets" title:MVWord(@"Flutter widgets") detail:nil symbol:@"square.stack.3d.up"];
  NSMutableArray<MVOutlineRow *> *each = [NSMutableArray arrayWithCapacity:widgets.count];
  [widgets enumerateObjectsUsingBlock:^(NSDictionary *w, NSUInteger at, __unused BOOL *stop) {
    MVOutlineRow *widget = [MVOutlineRow rowKeyed:[NSString stringWithFormat:@"w:%lu", (unsigned long)at] title:[w[@"type"] description] ?: @"" detail:MVAboutWidget(w) symbol:nil];
    widget.content = YES;
    [each addObject:widget];
  }];
  heading.children = each;
  [top addObject:heading];
  return top;
}
