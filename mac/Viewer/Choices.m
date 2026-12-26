// What a person chose in Settings: kept in the app's own domain, where the app's process reads what is its to read, and
// said to the app's other processes as it changes, each a window or the hub, so that what is open follows at once. A
// window kept behind for a test keeps its choices to itself, and hears none of a person's.
#import "Choices.h"
#import "Defaults.h"
#import "Place.h"
#import "Updates.h"

NSNotificationName const MVChoicesChanged = @"MVChoicesChanged";
NSNotificationName const MVPaneFontsChanged = @"MVPaneFontsChanged";
NSString *const MVPaneTextKey = @"paneTextSize";
NSString *const MVFrameShownKey = @"showsDeviceFrame";
NSString *const MVScreenshotFolderKey = @"screenshotFolder", *const MVScreenshotCopiesKey = @"screenshotCopies";

/// What this process was told or set before the domain may show it, and all a window kept behind keeps.
static NSMutableDictionary *gHere;

/// Each change said where the panes or a part listen for it.
static void said(NSString *key) {
  [NSNotificationCenter.defaultCenter postNotificationName:MVChoicesChanged object:key];
  if ([key isEqual:MVPaneTextKey]) [NSNotificationCenter.defaultCenter postNotificationName:MVPaneFontsChanged object:nil];
}

static void hearOthers(void);

void MVChoiceHeard(NSDictionary *info) {
  hearOthers();
  // any process of this Mac may post it: what is not a key and a process's number is no choice
  NSString *key = info[@"key"];
  id pid = info[@"pid"];
  if (![key isKindOfClass:NSString.class] || ![pid isKindOfClass:NSNumber.class] || [pid intValue] == getpid()) return;
  gHere[key] = info[@"value"] ?: NSNull.null;
  said(key);
}

/// Another process's change, with its value: the domain may not show it yet, so it is kept here until this one sets its own.
static void hearOthers(void) {
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    gHere = [NSMutableDictionary dictionary];
    if (MVPlaceIsBehind()) return;
    [NSDistributedNotificationCenter.defaultCenter addObserverForName:MVChoiceChanged
                                                               object:MVDefaultsDomain()
                                                                queue:NSOperationQueue.mainQueue
                                                           usingBlock:^(NSNotification *note) {
                                                             MVChoiceHeard(note.userInfo ?: @{});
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
    [NSDistributedNotificationCenter.defaultCenter postNotificationName:MVChoiceChanged object:MVDefaultsDomain() userInfo:info deliverImmediately:YES];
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
  // AppKit makes a font of digits of one width anew each time it is asked, some 4 us, and a list asks a cell at a time;
  // kept by the size read at each call, a text size chosen takes the next fill with nothing to forget
  static NSCache<NSArray<NSNumber *> *, NSFont *> *made;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    made = [NSCache new];
  });
  NSArray<NSNumber *> *key = @[@(size * MVPaneTextScale()), @(weight)];
  NSFont *font = [made objectForKey:key];
  if (!font) [made setObject:(font = [NSFont monospacedDigitSystemFontOfSize:key[0].doubleValue weight:weight]) forKey:key];
  return font;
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

BOOL MVFrameShown(void) {
  // where a window kept it before Settings, in its own process's domain
  id chosen = MVChoice(MVFrameShownKey) ?: [MVDefaults() objectForKey:MVFrameShownKey];
  return [chosen isKindOfClass:NSNumber.class] ? [chosen boolValue] : YES;
}

NSString *_Nullable MVScreenshotFolder(void) {
  id folder = MVChoice(MVScreenshotFolderKey);
  return [folder isKindOfClass:NSString.class] && [folder isAbsolutePath] ? folder : nil;
}

BOOL MVScreenshotCopies(void) {
  id copies = MVChoice(MVScreenshotCopiesKey);
  return [copies isKindOfClass:NSNumber.class] && [copies boolValue];
}
