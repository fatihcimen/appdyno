// What the app runs: the command line's `appdyno` that it carries, in a process of its own.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// The process, or nil where it could not be started. `ended` is set before it runs, so that one that ends at once is
/// heard too.
NSTask *_Nullable Start(NSArray<NSString *> *words, id output, void (^_Nullable ended)(NSTask *));

/// The same with a stdin of its own: a pipe stays open for as long as the process's task is held.
NSTask *_Nullable StartOn(id input, NSArray<NSString *> *words, id output, void (^_Nullable ended)(NSTask *));

/// What a command says, whole, on the main queue, once it has ended.
void Ask(NSArray<NSString *> *words, void (^done)(int code, NSString *said));

NS_ASSUME_NONNULL_END
