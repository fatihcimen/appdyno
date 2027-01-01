// A toolbar's items as they are heard: AppKit reads an item that holds one button as the item itself, by its label and
// not by what the button says, so that Stop was heard as “Capture”, More Controls as “View Controls” and the capsule as
// nothing. Here the label is the button's own words, as they are now.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@interface MVHeardItem : NSToolbarItem
@end

@interface MVHeardGroup : NSToolbarItemGroup
@end

NS_ASSUME_NONNULL_END
