// The welcome's second and third steps, each done where it stands: this Mac's AI clients with an Add on each, and three
// requests to copy.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

@class MVAccentButton, MVFilled;

/// The AI clients found on this Mac, one on a line, while none has Appdyno yet: once one has, the step is done.
NS_SWIFT_UI_ACTOR
@interface MVWelcomeClients : NSObject
/// `rest` opens AI Clients, which has all of them and all that can be done with each.
- (instancetype)initWithRest:(MVAccentButton *)rest;
@property(nonatomic, readonly) NSView *view;
/// The one button that asks to be pressed; nil till the clients are heard of.
@property(nonatomic, readonly, nullable) NSButton *main;
- (void)show:(NSDictionary *)message;
@end

/// The three requests a person begins with, and the sample app to try one on, as AI Clients has them.
NS_SWIFT_UI_ACTOR
@interface MVWelcomeAsks : NSObject
@property(nonatomic, readonly) NSView *view;
@property(nonatomic, readonly, nullable) NSButton *main;
- (void)fill:(MVFilled *)words;
- (void)heardRun:(NSDictionary *)run;
@end

NS_ASSUME_NONNULL_END
