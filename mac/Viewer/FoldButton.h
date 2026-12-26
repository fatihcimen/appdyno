// The chevron a fold opens and closes by, as the app's lists draw theirs: on is open.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// A fold's button: a click, Space or VoiceOver's press turns it at once and then sends its action, drawn as a chevron
/// right while closed and down while open, and heard as a disclosure triangle, expanded or not. AppKit's own disclosure
/// triangle held the main thread 145 ms as it turned, with nothing behind it, and a toggle's own press 105 ms. The caller
/// gives its words.
@interface MVFoldButton : NSButton
/// One found by `name`, at least 20×20 points, sending `action` to `target` each time it turns.
+ (instancetype)foldNamed:(NSString *)name target:(id)target action:(SEL)action;
@end

NS_ASSUME_NONNULL_END
