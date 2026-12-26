// Figma's token as the process that keeps it says it stands, for every part of the window that needs to know: whether one
// is saved, Figma's last answer and the frames kept. Never the token: what saves it is sent on and held nowhere here.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// Posted on the main thread each time the parent says how the token stands, after any ask of any window's part.
extern NSNotificationName const MVFigmaChanged;

@interface MVFigma : NSObject
@property(class, readonly) MVFigma *shared;
/// The parent has said, at least once: until then nothing here is known, and a part asks with `MVFigmaAsk(@"status")`.
@property(nonatomic, readonly) BOOL known;
@property(nonatomic, readonly) BOOL saved;
/// The scopes a person said the token has as they saved it, Figma's names for them; nil where none were said, as by a
/// token saved in a terminal. Figma tells no one a token's scopes.
@property(nonatomic, readonly, nullable) NSArray<NSString *> *scopes;
/// Figma's last answer: `status`, 0 where Figma was not reached, `said` and `at`, in ms since 1970.
@property(nonatomic, readonly, nullable) NSDictionary *last;
/// The frames read from Figma and kept on this Mac, and their bytes.
@property(nonatomic, readonly) NSUInteger frames, bytes;
/// What the ask before came to: `to`, the ask, `ok`, and `said`, in English, as the parent's other words are.
@property(nonatomic, readonly, nullable) NSDictionary *answer;
/// Whether a person said the token has this scope, by Figma's name for it, such as `file_comments:write`.
- (BOOL)hasScope:(NSString *)scope;
/// How it stands, as the parent tells it.
- (void)heard:(NSDictionary *)figma;
@end

/// An ask of the parent, of `status`, `save`, `scopes`, `forget`, `test` or `clear`, with what it takes: `token` for a
/// save, which goes out at once and is kept nowhere, and `link` for a test. Its answer comes as `MVFigmaChanged`.
void MVFigmaAsk(NSString *what, NSDictionary *_Nullable with);
/// The scopes a person ticked, by Figma's names: with a save, or alone for the token saved.
void MVFigmaAskScopes(NSString *what, NSArray<NSString *> *scopes, NSDictionary *_Nullable with);

NS_ASSUME_NONNULL_END
