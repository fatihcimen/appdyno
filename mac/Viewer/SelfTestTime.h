// A time held to a budget wherever the self test runs, on a Mac of one's own or on one GitHub shares out.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// The least of up to three goes of a measure, in ms, ended by the first within its budget. What else runs on a Mac only
/// adds to a time: one go over the budget may be the Mac's doing, and three in a row are the window's.
double MVLeastMs(double budget, double (^measure)(void));
void MVCheckLeastMs(void);

NS_ASSUME_NONNULL_END
