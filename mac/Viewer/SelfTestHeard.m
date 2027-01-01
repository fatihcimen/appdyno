// A window as VoiceOver reads it, from the accessibility API itself.
#import "SelfTestHeard.h"
#import "SelfTest.h"
#import "Style.h"
#import <ApplicationServices/ApplicationServices.h>

static id _Nullable of(id element, CFStringRef what) {
  CFTypeRef value = NULL;
  return AXUIElementCopyAttributeValue((__bridge AXUIElementRef)element, what, &value) == kAXErrorSuccess ? CFBridgingRelease(value) : nil;
}

static NSString *words(id element, CFStringRef what) {
  id said = of(element, what);
  if ([said isKindOfClass:NSAttributedString.class]) said = [said string];
  return [said isKindOfClass:NSString.class] ? said : @"";
}

/// Where it stands by the API, whose screen begins at its top.
static CGRect placed(id element) {
  CGRect at = CGRectZero;
  id origin = of(element, kAXPositionAttribute), size = of(element, kAXSizeAttribute);
  if (origin) AXValueGetValue((__bridge AXValueRef)origin, kAXValueTypeCGPoint, &at.origin);
  if (size) AXValueGetValue((__bridge AXValueRef)size, kAXValueTypeCGSize, &at.size);
  return at;
}

@implementation MVHeard {
  id _element;
}

/// `foot`: what turns a place of the API's into the window's own on the screen.
- (instancetype)initWith:(id)element around:(nullable MVHeard *)around foot:(double)foot {
  if (!(self = [super init])) return nil;
  _element = element;
  _around = around;
  _role = words(element, kAXRoleAttribute);
  _subrole = words(element, kAXSubroleAttribute);
  _identifier = words(element, kAXIdentifierAttribute);
  _value = of(element, kAXValueAttribute);
  _name = words(element, kAXDescriptionAttribute);
  if (!_name.length) _name = words(element, kAXTitleAttribute);
  id title = _name.length ? nil : of(element, kAXTitleUIElementAttribute);
  if (title) _name = words(title, kAXValueAttribute);
  // a heading has its words as its name, and no value
  if (title && !_name.length) _name = words(title, kAXDescriptionAttribute);
  CGRect at = placed(element);
  _place = NSMakeRect(at.origin.x, foot - CGRectGetMaxY(at), at.size.width, at.size.height);
  NSNumber *on = of(element, kAXEnabledAttribute);
  _enabled = !on || on.boolValue;
  _selected = [of(element, kAXSelectedAttribute) boolValue];
  _expanded = of(element, kAXExpandedAttribute);
  CFArrayRef actions = NULL;
  AXUIElementCopyActionNames((__bridge AXUIElementRef)element, &actions);
  _actions = actions ? CFBridgingRelease(actions) : @[];
  NSMutableArray<MVHeard *> *inside = [NSMutableArray array];
  for (id child in of(element, kAXChildrenAttribute)) [inside addObject:[[MVHeard alloc] initWith:child around:self foot:foot]];
  _inside = inside;
  return self;
}

- (void)press {
  AXUIElementPerformAction((__bridge AXUIElementRef)_element, kAXPressAction);
}

- (nullable MVHeard *)in:(NSString *)role {
  for (MVHeard *at = self; at; at = at.around)
    if ([at.role isEqual:role]) return at;
  return nil;
}

- (NSArray<MVHeard *> *)all {
  NSMutableArray<MVHeard *> *all = [NSMutableArray arrayWithObject:self];
  for (MVHeard *one in _inside) [all addObjectsFromArray:one.all];
  return all;
}

- (NSString *)said {
  NSMutableArray<NSString *> *parts = [NSMutableArray arrayWithObject:_role];
  if (_name.length) [parts addObject:[NSString stringWithFormat:@"“%@”", _name]];
  if (_identifier.length) [parts addObject:_identifier];
  return [parts componentsJoinedByString:@" "];
}
@end

static id _Nullable under(id element, NSString *role) {
  for (id child in of(element, kAXChildrenAttribute)) {
    if ([words(child, kAXRoleAttribute) isEqual:role]) return child;
    id deeper = under(child, role);
    if (deeper) return deeper;
  }
  return nil;
}

MVHeard *_Nullable MVHear(NSWindow *window) {
  // the API answers for an app once it has launched, which a test's never says it has
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    [NSApplication.sharedApplication finishLaunching];
  });
  id app = CFBridgingRelease(AXUIElementCreateApplication(getpid()));
  BOOL popover = [window.className isEqual:@"_NSPopoverWindow"];
  NSWindow *top = window.sheetParent ?: popover ? window.parentWindow
                                                : window;
  id found = nil;
  for (id one in of(app, kAXWindowsAttribute)) {
    // a window is said with what stands under its name, where it has that
    NSString *title = words(one, kAXTitleAttribute);
    BOOL named = [title isEqual:top.title] || [title hasPrefix:[top.title stringByAppendingString:@" – "]];
    CGSize size = placed(one).size;
    if (named && fabs(size.width - NSWidth(top.frame)) < 1 && fabs(size.height - NSHeight(top.frame)) < 1) found = one;
  }
  double foot = found ? NSMinY(top.frame) + CGRectGetMaxY(placed(found)) : 0;
  if (found && top != window) found = under(found, popover ? @"AXPopover" : @"AXSheet");
  return found ? [[MVHeard alloc] initWith:found around:nil foot:foot] : nil;
}

static void spoken(__unused AXObserverRef observer, __unused AXUIElementRef element, __unused CFStringRef what, CFDictionaryRef said, void *all) {
  NSString *words = ((__bridge NSDictionary *)said)[NSAccessibilityAnnouncementKey];
  [(__bridge NSMutableArray *)all addObject:words ?: @""];
}

NSArray<NSString *> *MVSpokenIn(dispatch_block_t act) {
  [NSApplication.sharedApplication finishLaunching];
  NSMutableArray<NSString *> *all = [NSMutableArray array];
  AXObserverRef observer = NULL;
  if (AXObserverCreateWithInfoCallback(getpid(), spoken, &observer) != kAXErrorSuccess) return @[@"nothing could be heard"];
  AXUIElementRef app = AXUIElementCreateApplication(getpid());
  CFRunLoopSourceRef source = AXObserverGetRunLoopSource(observer);
  AXObserverAddNotification(observer, app, kAXAnnouncementRequestedNotification, (__bridge void *)all);
  CFRunLoopAddSource(CFRunLoopGetMain(), source, kCFRunLoopCommonModes);
  act();
  // they come by the run loop, each after the last: a word of the test's own ends them
  NSString *end = @"Nothing more.";
  MVAnnounce(end);
  MVPumpUntil(5, ^BOOL {
    return [all containsObject:end];
  });
  CFRunLoopRemoveSource(CFRunLoopGetMain(), source, kCFRunLoopCommonModes);
  CFRelease(app);
  CFRelease(observer);
  NSUInteger to = [all indexOfObject:end];
  return to == NSNotFound ? @[@"the last word never came"] : [all subarrayWithRange:NSMakeRange(0, to)];
}
