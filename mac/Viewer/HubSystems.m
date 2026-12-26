#import "HubParts.h"
#import "Words.h"

/// An Android system image as a person reads it: `system-images;android-36;google_apis_playstore;arm64-v8a` is Android 16
/// (API 36), Google Play. An iOS runtime's name is that already.
NSString *MVSystemName(NSDictionary *row) {
  NSArray<NSString *> *parts = [[row[@"id"] description] componentsSeparatedByString:@";"];
  if (parts.count < 3 || ![parts[1] hasPrefix:@"android-"]) return row[@"name"] ?: @"";
  NSInteger api = [parts[1] substringFromIndex:8].integerValue;
  NSDictionary<NSNumber *, NSString *> *versions = @{@26: @"8.0",
                                                     @27: @"8.1",
                                                     @28: @"9",
                                                     @29: @"10",
                                                     @30: @"11",
                                                     @31: @"12",
                                                     @32: @"12L",
                                                     @33: @"13",
                                                     @34: @"14",
                                                     @35: @"15",
                                                     @36: @"16",
                                                     @37: @"17"};
  NSDictionary<NSString *, NSString *> *tags = @{@"google_apis_playstore": @"Google Play", @"google_apis": @"Google APIs", @"default": @"AOSP", @"google_atd": @"Google ATD", @"aosp_atd": @"AOSP ATD"};
  NSString *tag = tags[parts[2]] ?: parts[2], *version = versions[@(api)];
  return version ? [NSString stringWithFormat:@"Android %@ (API %ld), %@", version, (long)api, tag] : [NSString stringWithFormat:@"API %ld, %@", (long)api, tag];
}

/// A system as its menu names it: one to download says so, with its size.
NSString *MVSystemTitle(NSDictionary *row) {
  NSDictionary *fetch = [row[@"fetch"] isKindOfClass:NSDictionary.class] ? row[@"fetch"] : nil;
  return fetch ? MVFormat(@"%@, %@ GB to download", @[MVSystemName(row), MVDecimal([fetch[@"bytes"] doubleValue] / 1e9)]) : MVSystemName(row);
}

/// What is on this Mac of this kind, each with the disk it takes, under the disk left; nothing where the hub read no disk.
NSString *MVInstalledSystems(NSDictionary *choices, NSArray<NSDictionary *> *systems) {
  NSNumber *free = [choices[@"free"] isKindOfClass:NSNumber.class] ? choices[@"free"] : nil;
  if (!free) return @"";
  NSMutableArray<NSString *> *lines = [NSMutableArray arrayWithObject:MVFormat(@"On this Mac, %@ GB free:", @[MVDecimal(free.doubleValue / 1e9)])];
  for (NSDictionary *row in systems)
    if (!row[@"fetch"] && [row[@"bytes"] isKindOfClass:NSNumber.class]) [lines addObject:[NSString stringWithFormat:@"%@  %@ GB", MVSystemName(row), MVDecimal([row[@"bytes"] doubleValue] / 1e9)]];
  return [lines componentsJoinedByString:@"\n"];
}
