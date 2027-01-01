// The label every word on a pane passes through, as Style.m's functions make it.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVLabel : NSTextField
/// What it shows is an app's or a device's, or words a caller already put in the Mac's language: it stands as given.
@property(nonatomic) BOOL content;
/// Where above 0, the most its lines are measured at: less, as the layout gives it less.
@property(nonatomic) CGFloat widest;
@end

NS_ASSUME_NONNULL_END
