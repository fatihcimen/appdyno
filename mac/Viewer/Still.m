// A phone's stream keeps sending its screen when nothing on it moves, sixty pictures a second on a 120 Hz iPhone, each of
// them coded to the same few bytes as the one before it or a cycle of the encoder's before that: the window decodes each,
// as the next one is coded from it, and shows four a second of them. A picture that codes more shows at once.
#import "Viewer.h"

/// A still picture's coded size is within this of the one a cycle or one picture before; a change on the screen codes more.
static const long kStillBytes = 32;
/// Half a second of such pictures at sixty a second, before any is left unshown.
enum { kStillPictures = 30 };
/// While still, one is shown this often: a change too small to tell by its size shows within it.
static const double kStillShowMs = 250;

BOOL MVStillPicture(MVStill *still, uint32_t bytes, double nowMs) {
  NSUInteger n = still->count;
  long cycle = still->sizes[n % MVStillCycle], last = still->sizes[(n + MVStillCycle - 1) % MVStillCycle];
  BOOL same = n >= MVStillCycle && (labs((long)bytes - cycle) <= kStillBytes || labs((long)bytes - last) <= kStillBytes);
  still->sizes[n % MVStillCycle] = bytes;
  still->count = n + 1;
  still->calm = same ? still->calm + 1 : 0;
  if (still->calm < kStillPictures || nowMs - still->shownAt >= kStillShowMs) {
    still->shownAt = nowMs;
    return NO;
  }
  return YES;
}
