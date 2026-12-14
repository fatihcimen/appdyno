// What a person chose in Settings: kept in the app's own domain, where the app's process reads what is its to read, and
// said to the app's other processes as it changes, each a window or the hub, so that what is open follows at once. A
// window kept behind for a test keeps its choices to itself, and hears none of a person's.
#import "Choices.h"
#import "Defaults.h"
#import "Place.h"

NSNotificationName const MVChoicesChanged = @"MVChoicesChanged";
NSNotificationName const MVPaneFontsChanged = @"MVPaneFontsChanged";
NSString *const MVPaneTextKey = @"paneTextSize";
/// Between the app's processes, as a choice changes in one: its key and its value, none where it went back to its default.
static NSString *const kChanged = @"dev.appdyno.app.choiceChanged";

/// What this process was told or set before the domain may show it, and all a window kept behind keeps.
static NSMutableDictionary *gHere;

/// Each change said where the panes or a part listen for it.
static void said(NSString *key) {
  [NSNotificationCenter.defaultCenter postNotificationName:MVChoicesChanged object:key];
  if ([key isEqual:MVPaneTextKey]) [NSNotificationCenter.defaultCenter postNotificationName:MVPaneFontsChanged object:nil];
}

/// Another process's change, with its value: the domain may not show it yet, so it is kept here until this one sets its own.
static void hearOthers(void) {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    gHere = [NSMutableDictionary dictionary];
    if (MVPlaceIsBehind()) return;
    [NSDistributedNotificationCenter.defaultCenter addObserverForName:kChanged
                                                               object:MVDefaultsDomain()
                                                                queue:NSOperationQueue.mainQueue
                                                           usingBlock:^(NSNotification *note) {
                                                             NSString *key = note.userInfo[@"key"];
                                                             if (![key isKindOfClass:NSString.class] || [note.userInfo[@"pid"] intValue] == getpid()) return;
                                                             gHere[key] = note.userInfo[@"value"] ?: NSNull.null;
                                                             said(key);
                                                           }];
  });
}

id _Nullable MVChoice(NSString *key) {
  hearOthers();
  id here = gHere[key];
  if (here) return here == NSNull.null ? nil : here;
  return MVPlaceIsBehind() ? nil : [MVAppDefaults() objectForKey:key];
}

void MVSetChoice(NSString *key, id _Nullable value) {
  hearOthers();
  if ([MVChoice(key) isEqual:value] || (!value && !MVChoice(key))) return;
  gHere[key] = value ?: NSNull.null;
  if (!MVPlaceIsBehind()) {
    if (value) [MVAppDefaults() setObject:value forKey:key];
    else [MVAppDefaults() removeObjectForKey:key];
    NSMutableDictionary *info = [@{@"key": key,
                                   @"pid": @(getpid())} mutableCopy];
    info[@"value"] = value;
    [NSDistributedNotificationCenter.defaultCenter postNotificationName:kChanged object:MVDefaultsDomain() userInfo:info deliverImmediately:YES];
  }
  said(key);
}

MVPaneText MVPaneTextChosen(void) {
  id chosen = MVChoice(MVPaneTextKey);
  NSInteger size = [chosen isKindOfClass:NSNumber.class] ? [chosen integerValue] : MVPaneTextSmall;
  return size >= MVPaneTextSmall && size <= MVPaneTextLarge ? (MVPaneText)size : MVPaneTextSmall;
}

void MVSetPaneText(MVPaneText size) {
  // the default is no choice at all, so that a later default is taken by one who never chose
  MVSetChoice(MVPaneTextKey, size == MVPaneTextSmall ? nil : @(size));
}

CGFloat MVPaneTextScale(void) {
  static const CGFloat scales[] = {1, 1.5, 2};
  return scales[MVPaneTextChosen()];
}

NSFont *MVPaneFont(CGFloat size, NSFontWeight weight) {
  return [NSFont systemFontOfSize:size * MVPaneTextScale() weight:weight];
}

NSFont *MVPaneMono(CGFloat size, NSFontWeight weight) {
  return [NSFont monospacedSystemFontOfSize:size * MVPaneTextScale() weight:weight];
}

NSFont *MVPaneDigits(CGFloat size, NSFontWeight weight) {
  return [NSFont monospacedDigitSystemFontOfSize:size * MVPaneTextScale() weight:weight];
}

CGFloat MVLineHeight(NSFont *font) {
  // the text system's own measure of a line, which a field and a text view lay out by
  static NSLayoutManager *measure;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    measure = [NSLayoutManager new];
  });
  return ceil([measure defaultLineHeightForFont:font]);
}
