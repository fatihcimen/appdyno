#import "SelfTestParts.h"
#import "SelfTest.h"

static NSInteger gNow = 1, gRan, gGroups;

static NSInteger partAsked(void) {
  const char *part = getenv("APPDYNO_SELFTEST_PART");
  return part ? atoi(part) : 0;
}

void MVPartBegins(NSInteger part) {
  gNow = part;
}

BOOL MVPartTakes(void) {
  gGroups++;
  BOOL takes = !partAsked() || partAsked() == gNow;
  if (takes) gRan++;
  return takes;
}

void MVPartDone(int failed) {
  MVEmit(@{@"selftest": @"done",
           @"ok": @(failed == 0),
           @"failed": @(failed),
           @"ran": @(gRan),
           @"groups": @(gGroups)});
}
