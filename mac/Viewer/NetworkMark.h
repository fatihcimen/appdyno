// What a person marks a request of the Network window with: one of six colours, which its row wears, and a note, which its
// card shows. Both go with the HAR it is saved in.
#import <AppKit/AppKit.h>

@class MVRow;

NS_ASSUME_NONNULL_BEGIN

/// The colour a deed's name puts on a request, empty where it takes it off; nil of any other deed.
NSString *_Nullable MVNetworkMarkChosen(NSString *_Nullable deed);
/// The colours and none, each a deed by its own name; and the one of a request checked as the menu opens.
NSMenu *MVNetworkColorMenu(NSString *title, id _Nullable target, SEL action);
void MVNetworkMarkState(NSMenuItem *item, NSDictionary *_Nullable mark);
NSColor *_Nullable MVNetworkMarkColor(NSDictionary *_Nullable mark);
/// What a screen reader says of a mark; and the same given to a row, which a search finds by its note too.
NSString *_Nullable MVNetworkMarkSays(NSDictionary *_Nullable mark);
void MVNetworkMarkRow(MVRow *row, NSDictionary *_Nullable mark);

/// A note asked for in a popover, the one there is in it: an empty one is taken off.
NS_SWIFT_UI_ACTOR
@interface MVNetworkNote : NSObject
- (void)openOn:(nullable NSString *)note at:(NSView *)view then:(void (^)(NSString *note))done;
@end

NS_ASSUME_NONNULL_END
