// What a person has met once in the app: the welcome, its steps done, and each tip. Kept in the app's defaults under one
// family of keys, `firstRun.`, which a test empties and sets as its picture needs.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Whether `name` is met: `welcomed` once the welcome has played, `ran`, `client` and `tried` once a step was done.
BOOL MVFirstRunMet(NSString *name);
/// `name` met, from now on.
void MVFirstRunMeet(NSString *name);
/// All of it forgotten, as on a first run: for a test, which sets what its picture needs after.
void MVResetFirstRun(void);
/// Whether the tip `tip` may show now: never seen, and no other shown today.
BOOL MVTipMayShow(NSString *tip);
/// A tip shown today: no other comes before tomorrow.
void MVTipShownToday(void);
/// The tip closed, by its button or Esc: it never comes again.
void MVTipSeen(NSString *tip);
/// The day tips are held to: a test's own, or nil for today.
void MVFirstRunToday(NSDate *_Nullable day);

NS_ASSUME_NONNULL_END
