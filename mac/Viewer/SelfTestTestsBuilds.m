// The self test of two builds compared in Tests: what each is called, in the answer and in the newest results.
#import "HubParts.h"
#import "SelfTest.h"
#import "SelfTestTestsPage.h"
#import "Words.h"

/// An answer of these two, as the parent tells it: each its version and when its file was made, with its runs.
static void answered(MVHub *hub, NSDictionary *before, NSDictionary *now) {
  [hub showClients:@{@"results": @{@"rows": @[],
                                   @"compared": @{@"app": @"com.acme.shop",
                                                  @"measure": @"launch",
                                                  @"stands": @"compared",
                                                  @"verdict": @"same",
                                                  @"before": @812,
                                                  @"now": @820,
                                                  @"unit": @"ms",
                                                  @"builds": @{@"before": before, @"now": now},
                                                  @"at": @((NSDate.date.timeIntervalSince1970 - 3700) * 1000)}}}];
  MVPump(0.1);
}

/// When a file was made, this year, in ms.
static NSNumber *made(NSInteger month, NSInteger day, NSInteger hour) {
  NSDateComponents *at = [NSDateComponents new];
  at.year = [NSCalendar.currentCalendar component:NSCalendarUnitYear fromDate:NSDate.date];
  at.month = month;
  at.day = day;
  at.hour = hour;
  at.minute = 5;
  return @([NSCalendar.currentCalendar dateFromComponents:at].timeIntervalSince1970 * 1000);
}

/// Two of one version are told apart by the day of their files, and by the time where that day is one.
static void checkNames(MVHub *hub) {
  NSDictionary *first = @{@"version": @"1.4 (3)",
                          @"made": made(3, 12, 9),
                          @"runs": @3};
  answered(hub, first, @{@"version": @"1.5 (4)",
                         @"made": made(3, 14, 9),
                         @"runs": @3});
  NSString *words = MVTestsWords(hub);
  MVCheck(@"tests: two versions name their builds by themselves", [words containsString:@"Eski derleme 1.4 (3)|"] && [words containsString:@"Yeni derleme 1.5 (4)|"] && [words containsString:@"Her birinde 3 ölçüm. "], words);
  answered(hub, first, @{@"version": @"1.4 (3)",
                         @"made": made(3, 14, 9),
                         @"runs": @1});
  words = MVTestsWords(hub);
  MVCheck(@"tests: two of one version are told apart by their files' days, and uneven runs are said of each", [words containsString:@"Eski derleme 1.4 (3), 12 Mar|"] && [words containsString:@"Yeni derleme 1.4 (3), 14 Mar|"] && [words containsString:@"Eski derlemede 3, yenisinde 1 ölçüm. "], words);
  answered(hub, first, @{@"version": @"1.4 (3)",
                         @"made": made(3, 12, 17),
                         @"runs": @3});
  words = MVTestsWords(hub);
  MVCheck(@"tests: and two of one day by the time", [words containsString:@"12 Mar 09:05"] && [words containsString:@"12 Mar 17:05"], words);
  answered(hub, @{@"runs": @3}, @{@"runs": @3});
  words = MVTestsWords(hub);
  MVCheck(@"tests: a build no one named is the old one or the new one alone", [words containsString:@"Eski derleme|"] && [words containsString:@"Yeni derleme|"], words);
}

/// The old build's step says which run it is at, and that the run waits where this Mac is too busy for it.
static void checkWaits(MVHub *hub) {
  void (^at)(NSDictionary *) = ^(NSDictionary *run) {
    MVTellComparison(hub, @[@"what", @"before"], @{@"doing": @"measure-before", @"run": run});
  };
  at(@{@"at": @2,
       @"of": @3,
       @"waits": @YES});
  BOOL waits = [MVTestsWords(hub) containsString:@"Çalıştırma 2/3, bu Mac'in yükü azalınca"];
  at(@{@"at": @2,
       @"of": @3});
  NSString *words = MVTestsWords(hub);
  MVCheck(@"tests: a run that waits for this Mac's load says so, until it begins", waits && [words containsString:@"Çalıştırma 2/3|"], words);
  MVTellComparison(hub, @[@"what", @"before"], @{});
}

void MVCheckTestsBuilds(void) {
  MVHearTests();
  MVTestTurkish(YES);
  MVHub *hub = MVOpenHub(NO);
  [hub show:@{@"devices": @[MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")]}];
  MVOpenTests(hub);
  [hub placeChose:MVTestsDevice(@"SIM-A", @"iPhone 17", @"running")];
  [hub.testsPane chooseApp:@"com.acme.shop" folder:@""];
  [hub.testsPane openPage:@"slower"];
  MVPumpUntil(5, ^BOOL { return !MVPassesDue(); });
  checkNames(hub);
  checkWaits(hub);
  MVTestTurkish(NO);
  MVTapEmits(nil);
  MVTapAsks(nil);
}
