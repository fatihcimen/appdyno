// A program run inside one simulator, for what a person who does not see the screen, or sees it poorly, turns on in
// Settings and no simctl command reaches: VoiceOver, which only its own call starts, a colour filter, and Bold Text. It
// prints what each reads after any change. Private API, found at run time: an iOS without it says so. And for what the
// keyboard does to text after it is typed, all of it in one process: by `defaults` each key took two of its own.
// Usage: SimAccess voiceover|color_filter|bold_text [value], or SimAccess keyboard [key=0|1|-]...
#import <Foundation/Foundation.h>
#include <dlfcn.h>
#include <notify.h>

/// The colour filters' category, and each filter's number in it, as Settings' Color Filters list them.
static const int kColorCategory = 1;
static const struct {
  const char *name;
  int type;
} kFilters[] = {{"grayscale", 1}, {"protanopia", 2}, {"deuteranopia", 4}, {"tritanopia", 8}};

static void *found(void *library, const char *name) {
  void *symbol = library ? dlsym(library, name) : NULL;
  if (!symbol) {
    fprintf(stderr, "this iOS has no %s\n", name);
    exit(3);
  }
  return symbol;
}

static int voiceOver(const char *value) {
  void *ax = dlopen("/usr/lib/libAccessibility.dylib", RTLD_NOW);
  Boolean (*enabled)(void) = found(ax, "_AXSVoiceOverTouchEnabled");
  if (value) {
    // the gestures notice VoiceOver shows the first time would cover the app under test: an iOS without the call shows it
    void (*read)(Boolean) = dlsym(ax, "_AXSVoiceOverTouchSetUserHasReadNoHomeButtonGestureDescription");
    void (*set)(Boolean) = found(ax, "_AXSVoiceOverTouchSetEnabled");
    BOOL on = !strcmp(value, "on");
    if (on && read) read(true);
    set(on);
    [NSThread sleepForTimeInterval:0.5];
  }
  printf("%s\n", enabled() ? "on" : "off");
  return 0;
}

/// Bold Text, which libAccessibility names enhanced text legibility: "Enhance", not "Enhanced", in both calls.
static int boldText(const char *value) {
  void *ax = dlopen("/usr/lib/libAccessibility.dylib", RTLD_NOW);
  Boolean (*enabled)(void) = found(ax, "_AXSEnhanceTextLegibilityEnabled");
  if (value) {
    void (*set)(Boolean) = found(ax, "_AXSSetEnhanceTextLegibilityEnabled");
    set(!strcmp(value, "on"));
    [NSThread sleepForTimeInterval:0.3];
  }
  printf("%s\n", enabled() ? "on" : "off");
  return 0;
}

static int colorFilter(const char *value) {
  void *ma = dlopen("/System/Library/Frameworks/MediaAccessibility.framework/MediaAccessibility", RTLD_NOW);
  Boolean (*enabled)(int) = found(ma, "MADisplayFilterPrefGetCategoryEnabled");
  int (*typeOf)(int) = found(ma, "MADisplayFilterPrefGetType");
  if (value) {
    void (*enable)(int, Boolean) = found(ma, "MADisplayFilterPrefSetCategoryEnabled");
    void (*setType)(int, int) = found(ma, "MADisplayFilterPrefSetType");
    int type = 0;
    for (size_t i = 0; i < sizeof kFilters / sizeof kFilters[0]; i++)
      if (!strcmp(value, kFilters[i].name)) type = kFilters[i].type;
    if (!type && strcmp(value, "none")) {
      fprintf(stderr, "color_filter: none, grayscale, protanopia, deuteranopia, tritanopia, not %s\n", value);
      return 2;
    }
    if (type) setType(kColorCategory, type);
    enable(kColorCategory, type != 0);
    [NSThread sleepForTimeInterval:0.3];
  }
  if (!enabled(kColorCategory)) {
    printf("none\n");
    return 0;
  }
  int type = typeOf(kColorCategory);
  for (size_t i = 0; i < sizeof kFilters / sizeof kFilters[0]; i++)
    if (kFilters[i].type == type) {
      printf("%s\n", kFilters[i].name);
      return 0;
    }
  printf("filter %d\n", type);
  return 0;
}

/// What the keyboard does to text after it is typed, each by its key and its domain, as iOS 26.5 and 27.2 name them, and
/// each seen doing it: capitals make a field's first letter one, a hardware keyboard's key too; autocorrection replaces a phrase as its field loses the focus, from what prediction offers; two
/// spaces make a period; smart punctuation curls quotes and makes two hyphens a dash. Autocorrection and the period come
/// twice, the second for a hardware keyboard, which Simulator connects as a person chooses.
static NSString *const kKeyboard = @"com.apple.keyboard.preferences";
static NSString *const kPredictive = @"com.apple.keyboard.predictive";

static NSArray<NSArray<NSString *> *> *corrections(void) {
  return @[
    @[@"KeyboardAutocapitalization", kKeyboard],
    @[@"KeyboardAutocorrection", kKeyboard],
    @[@"HWKeyboardAutocorrection", kKeyboard],
    @[@"KeyboardPrediction", kPredictive],
    @[@"KeyboardPeriodShortcut", kKeyboard],
    @[@"HWKeyboardPeriodShortcut", kKeyboard],
    @[@"SmartTyping", kKeyboard],
  ];
}

/// The domains as they are on disk now, and what was set in them there: one that cannot be is no answer.
static void synced(void) {
  for (NSString *domain in @[kKeyboard, kPredictive])
    if (!CFPreferencesSynchronize((__bridge CFStringRef)domain, kCFPreferencesCurrentUser, kCFPreferencesAnyHost)) {
      fprintf(stderr, "the keyboard's settings in %s could not be read\n", domain.UTF8String);
      exit(4);
    }
}

/// The corrections after any change, a word each: `key=0`, `key=1`, or `key=-` for one not set, which is the system's.
static int keyboard(int count, char **changes) {
  NSMutableDictionary<NSString *, NSString *> *asked = [NSMutableDictionary dictionary];
  for (int i = 0; i < count; i++) {
    NSArray<NSString *> *parts = [@(changes[i]) componentsSeparatedByString:@"="];
    if (parts.count != 2 || ![@[@"0", @"1", @"-"] containsObject:parts[1]]) return 2;
    asked[parts[0]] = parts[1];
  }
  for (NSArray<NSString *> *c in corrections()) {
    NSString *value = asked[c[0]];
    if (!value) continue;
    CFPropertyListRef set = [value isEqual:@"-"] ? NULL : [value isEqual:@"1"] ? kCFBooleanTrue
                                                                               : kCFBooleanFalse;
    CFPreferencesSetValue((__bridge CFStringRef)c[0], set, (__bridge CFStringRef)c[1], kCFPreferencesCurrentUser, kCFPreferencesAnyHost);
  }
  synced();
  if (count > 0) {
    // a change holds for the text the keyboard is typing once it is told: smart punctuation waits for its next field
    notify_post("AppleKeyboardsPreferencesChangedNotification");
    notify_post("AppleKeyboardsPredictiveChangedNotification");
  }
  NSMutableArray<NSString *> *said = [NSMutableArray array];
  for (NSArray<NSString *> *c in corrections()) {
    id value = CFBridgingRelease(CFPreferencesCopyValue((__bridge CFStringRef)c[0], (__bridge CFStringRef)c[1], kCFPreferencesCurrentUser, kCFPreferencesAnyHost));
    // set by hand it may be a text, as `defaults write` without a type leaves it: both read as a switch
    NSString *read = !value ? @"-" : [value respondsToSelector:@selector(boolValue)] ? ([value boolValue] ? @"1" : @"0")
                                                                                     : @"?";
    [said addObject:[NSString stringWithFormat:@"%@=%@", c[0], read]];
  }
  printf("%s\n", [said componentsJoinedByString:@" "].UTF8String);
  return 0;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    if (argc > 1 && !strcmp(argv[1], "keyboard")) return keyboard(argc - 2, argv + 2);
    if (argc < 2 || argc > 3) return 2;
    const char *value = argc == 3 ? argv[2] : NULL;
    if (!strcmp(argv[1], "voiceover")) return voiceOver(value);
    if (!strcmp(argv[1], "color_filter")) return colorFilter(value);
    if (!strcmp(argv[1], "bold_text")) return boldText(value);
    return 2;
  }
}
