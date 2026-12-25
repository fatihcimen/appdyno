// What stands in the middle of the Network window where no list does.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// One state of a window with nothing to list, in the middle of the room it has: its mark, a title, a sentence of what to
/// do, and under them the one button a person came for with what is chosen beside it. No wider than a person reads.
@interface MVNetworkRoomView : NSStackView
/// Found by `name`, and its title, its words and its sign of a wait by that with Title, Words and Waits after it. `acts`
/// stand under the words, in their order.
- (instancetype)initWithName:(NSString *)name symbol:(NSString *)symbol acts:(NSArray<NSView *> *)acts;
@property(nonatomic, readonly) NSTextField *title, *words;
/// Its mark: quiet ink, but for one a person has to see to.
- (void)mark:(NSString *)symbol color:(NSColor *)color;
/// Something is waited for: a small wheel turns in the mark's place while a person sees it.
@property(nonatomic) BOOL waits;
/// What there is to know past the sentence, folded under `name`More until a person opens it; none, and no fold.
@property(nonatomic, copy, nullable) NSString *detail;
- (void)say:(NSString *)title words:(NSString *)words;
/// The room it stands in the middle of, a little over the half, which takes the height left to it.
- (NSView *)room;
@end

NS_ASSUME_NONNULL_END
