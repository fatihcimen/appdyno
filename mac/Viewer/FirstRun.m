// The first run as the app's defaults keep it, under `firstRun.`. The welcome of 1.5 and before kept its own key, read
// here as the welcome played: one who saw it then does not get it again by itself.
#import "FirstRun.h"
#import "Defaults.h"

static NSString *const kFamily = @"firstRun.";
static NSString *const kWelcomedBefore = @"welcomed";
static NSDate *gToday;

static NSString *keyOf(NSString *name) {
  return [kFamily stringByAppendingString:name];
}

BOOL MVFirstRunMet(NSString *name) {
  if ([MVDefaults() boolForKey:keyOf(name)]) return YES;
  return [name isEqual:@"welcomed"] && [MVDefaults() boolForKey:kWelcomedBefore];
}

void MVFirstRunMeet(NSString *name) {
  if (![MVDefaults() boolForKey:keyOf(name)]) [MVDefaults() setBool:YES forKey:keyOf(name)];
}

void MVResetFirstRun(void) {
  NSUserDefaults *store = MVDefaults();
  for (NSString *key in store.dictionaryRepresentation.allKeys)
    if ([key hasPrefix:kFamily]) [store removeObjectForKey:key];
  [store removeObjectForKey:kWelcomedBefore];
  gToday = nil;
}

void MVFirstRunToday(NSDate *day) {
  gToday = day;
}

/// The day as the calendar says it, which is what "once a day" counts by.
static NSString *dayOf(NSDate *date) {
  NSDateComponents *parts = [NSCalendar.currentCalendar components:NSCalendarUnitYear | NSCalendarUnitMonth | NSCalendarUnitDay fromDate:date];
  return [NSString stringWithFormat:@"%04ld-%02ld-%02ld", (long)parts.year, (long)parts.month, (long)parts.day];
}

BOOL MVTipMayShow(NSString *tip) {
  if (MVFirstRunMet([@"tip." stringByAppendingString:tip])) return NO;
  return ![[MVDefaults() stringForKey:keyOf(@"tipDay")] isEqual:dayOf(gToday ?: NSDate.date)];
}

void MVTipShownToday(void) {
  [MVDefaults() setObject:dayOf(gToday ?: NSDate.date) forKey:keyOf(@"tipDay")];
}

void MVTipSeen(NSString *tip) {
  MVFirstRunMeet([@"tip." stringByAppendingString:tip]);
}
