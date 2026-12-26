// See the header; and that it judges as it says: a slow go among quick ones passes, and three slow ones do not.
#import "SelfTestTime.h"
#import "SelfTest.h"

static const int kGoes = 3;

double MVLeastMs(double budget, double (^measure)(void)) {
  double least = INFINITY;
  for (int go = 0; go < kGoes && least >= budget; go++) least = MIN(least, measure());
  return least;
}

void MVCheckLeastMs(void) {
  __block int goes = 0;
  double (^of)(NSArray<NSNumber *> *) = ^(NSArray<NSNumber *> *took) {
    goes = 0;
    return MVLeastMs(100, ^{
      return took[(NSUInteger)goes++].doubleValue;
    });
  };
  double quick = of(@[@20, @999, @999]);
  int once = goes;
  double noisy = of(@[@111, @20, @999]);
  int twice = goes;
  double slow = of(@[@130, @111, @120, @20]);
  MVCheck(@"time: a budget is judged by the least of three goes, no more of them than it takes, and one three goes are over is over", quick == 20 && once == 1 && noisy == 20 && twice == 2 && slow == 111 && goes == 3, [NSString stringWithFormat:@"%.0f in %d, %.0f in %d, %.0f in %d", quick, once, noisy, twice, slow, goes]);
}
