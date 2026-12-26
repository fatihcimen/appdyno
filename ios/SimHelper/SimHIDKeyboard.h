// The keyboard a simulator reads a key by, which SimHID.m gives by its language, read into it alone after `sendKeyState`;
// and the one record of the language given last, by simulator, that every input helper of this Mac reads and writes. A
// window's helper and an agent's are two processes: each kept what it gave itself, and after the other's give it skipped
// its own and its keys went by the other's language.
#import <Carbon/Carbon.h>
#import <Foundation/Foundation.h>

// A simulator reads a key by the language its keyboard had as an app last saw it come with a type new to the app: a
// language given with the type before, as Simulator.app gives it each time, is not read, and a simulator switched to
// Turkish and started again reads a US Shift-2 as '. Here the keyboard comes with one type of ours, which the app sees
// by a Shift, then with the other, which it has not: it builds its layout anew, from the language given.
static const unsigned char kOurTypes[2] = {40, 58}; // two the Mac takes for ANSI, as a US keyboard is; neither is Simulator.app's
static unsigned gTurn;

static NSString *giveKeyboard(NSString *language) {
  if (![(NSObject *)gDevice respondsToSelector:@selector(setKeyboardLanguage:error:)] ||
      ![(NSObject *)gDevice respondsToSelector:@selector(setHardwareKeyboardEnabled:keyboardType:error:)])
    return @"this Xcode's CoreSimulator gives a keyboard no language";
  NSError *error = nil;
  if (![gDevice setKeyboardLanguage:language error:&error]) return error.localizedDescription ?: @"the keyboard took no language";
  // it reaches the simulator after the call returns: a layout built at once went by the language before, four of four,
  // and none of twelve built 300 ms or more after
  usleep(600000);
  for (unsigned i = 0; i < 2; i++) {
    unsigned char type = kOurTypes[(gTurn + i) % 2];
    if (![gDevice setHardwareKeyboardEnabled:NO keyboardType:type error:&error] || ![gDevice setHardwareKeyboardEnabled:YES keyboardType:type error:&error])
      return error.localizedDescription ?: @"the keyboard did not connect again";
    sendKeyState(7, 0xe1, 1);
    sendKeyState(7, 0xe1, 2);
    usleep(200000);
  }
  gTurn++;
  return nil;
}

// Simulator.app's own setting, as a device's or the app's: unset is on.
static BOOL simulatorSets(NSString *key, NSString *udid) {
  NSDictionary *devices = CFBridgingRelease(CFPreferencesCopyAppValue(CFSTR("DevicePreferences"), CFSTR("com.apple.iphonesimulator")));
  NSDictionary *own = [devices isKindOfClass:NSDictionary.class] ? devices[udid] : nil;
  id set = ([own isKindOfClass:NSDictionary.class] ? own[key] : nil) ?: CFBridgingRelease(CFPreferencesCopyAppValue((__bridge CFStringRef)key, CFSTR("com.apple.iphonesimulator")));
  return ![set respondsToSelector:@selector(boolValue)] || [set boolValue];
}

// A different language given from another process this soon after the last was lost in 19 of 42 tries, and in none of
// 12 given 4 s or more after it.
static const long long kGiveApartMs = 4000;

static long long nowMs(void) {
  return (long long)(NSDate.date.timeIntervalSince1970 * 1000);
}

// The simulator's last boot, in ms: a record of an earlier one is stale, as a simulator started again comes up with a
// keyboard of its own. 0 where this CoreSimulator does not say.
static long long bootOf(id<Sim> device) {
  NSDate *at = [(NSObject *)device respondsToSelector:@selector(lastBootedAt)] ? [device lastBootedAt] : nil;
  return [at isKindOfClass:NSDate.class] ? (long long)(at.timeIntervalSince1970 * 1000) : 0;
}

// The record in `file`, {language, at, pid, boot}: nil where there is none, it does not read as one, or it is of another
// boot. A hint, not a lock: nil means "give".
static NSDictionary *givenRecord(NSString *file, long long boot) {
  NSData *data = file ? [NSData dataWithContentsOfFile:file] : nil;
  NSDictionary *r = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL] : nil;
  if (![r isKindOfClass:NSDictionary.class] || ![r[@"language"] isKindOfClass:NSString.class]) return nil;
  for (NSString *key in @[@"at", @"pid", @"boot"])
    if (![r[key] isKindOfClass:NSNumber.class]) return nil;
  return [r[@"boot"] longLongValue] == boot ? r : nil;
}

// `language`, given now by this process, written whole by a rename: another helper may read the file at any moment.
static void recordGiven(NSString *file, NSString *language, long long boot) {
  if (!file) return;
  NSDictionary *r = @{@"language": language,
                      @"at": @(nowMs()),
                      @"pid": @(getpid()),
                      @"boot": @(boot)};
  [NSFileManager.defaultManager createDirectoryAtPath:file.stringByDeletingLastPathComponent withIntermediateDirectories:YES attributes:@{NSFilePosixPermissions: @0700} error:NULL];
  [[NSJSONSerialization dataWithJSONObject:r options:0 error:NULL] writeToFile:file atomically:YES];
}

// What a give of `language` waits first, by the record in `file`: -1 for no give, where it holds that language, whoever
// gave it; else what is left of kGiveApartMs after another process's give. This process's own gives come in order.
static long long giveWait(NSString *file, NSString *language, long long boot) {
  NSDictionary *r = givenRecord(file, boot);
  if ([r[@"language"] isEqual:language]) return -1;
  if (!r || [r[@"pid"] intValue] == getpid()) return 0;
  return MIN(MAX(kGiveApartMs - (nowMs() - [r[@"at"] longLongValue]), 0), kGiveApartMs);
}

// The record of this simulator, where the host named one: with none, every give goes ahead.
static NSString *gRecord;
// A language whose give failed here, not asked again: one that cannot be would hold each run of keys a second.
static NSString *gFailed;

// `language` given after the wait, and recorded where it took.
static NSString *giveAfter(NSString *language, long long waitMs) {
  [NSThread sleepForTimeInterval:waitMs / 1000.0];
  NSString *error = giveKeyboard(language);
  gFailed = error ? language : nil;
  if (!error) recordGiven(gRecord, language, bootOf(gDevice));
  return error;
}

// The window sends where a Mac's key is, which the simulator reads by its keyboard's language: given the Mac's, as
// Simulator.app's "Use the Same Keyboard Language as macOS" means to, unless a person turned that or the hardware
// keyboard off there. Every English source names "en", which a simulator reads as US: a text typed as keys is given it,
// and so is an agent's key that types a character.
static NSString *keyboardFor(NSString *udid, BOOL text) {
  if (!simulatorSets(@"EnableKeyboardSync", udid) || !simulatorSets(@"ConnectHardwareKeyboard", udid)) return nil;
  NSString *language = @"en";
  if (!text) {
    TISInputSourceRef source = TISCopyCurrentKeyboardInputSource();
    if (!source) return nil;
    NSArray *languages = (__bridge NSArray *)TISGetInputSourceProperty(source, kTISPropertyInputSourceLanguages);
    language = [languages.firstObject copy];
    CFRelease(source);
  }
  if (![language isKindOfClass:NSString.class] || [language isEqual:gFailed]) return nil;
  long long wait = giveWait(gRecord, language, bootOf(gDevice));
  return wait < 0 ? nil : giveAfter(language, wait);
}

// A language given whatever the record holds, as Simulator.app gives one, for a test of keys against it; recorded as any
// give of a helper's is.
static NSString *keyboardLanguage(NSString *language) {
  if (![language isKindOfClass:NSString.class]) return @"no language";
  return giveAfter(language, MAX(giveWait(gRecord, language, bootOf(gDevice)), 0));
}

// What a helper would do by the record in `file`, of a simulator booted at `boot`, for each language in turn: a line
// each, of the wait before its give or -1 for none, each give recorded as one that took. No simulator is needed: for the
// tests of the record.
static int recordCheck(int argc, char **argv) {
  NSString *file = @(argv[2]);
  long long boot = atoll(argv[3]);
  for (int i = 4; i < argc; i++) {
    NSString *language = @(argv[i]);
    long long wait = giveWait(file, language, boot);
    if (wait >= 0) recordGiven(file, language, boot);
    say(@{@"language": language,
          @"wait": @(wait)});
  }
  return 0;
}
