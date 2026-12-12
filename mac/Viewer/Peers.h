// Window › the app's windows in other processes: the hub's, and each device's own, listed as one app's windows are.
#import <AppKit/AppKit.h>

NS_ASSUME_NONNULL_BEGIN

/// Where the hub's devices are numbered in this process: its first eight, as its sidebar lists them.
@protocol MVNumbered <NSObject>
- (NSArray<NSString *> *)numberedNames;
/// ⌘ and its number: that device chosen, the hub's window forward.
- (void)chooseNumbered:(NSInteger)number;
@end

/// What this process's window says of itself to the app's others, and what it hears of theirs, over the login session's
/// notifications: only what a window's title already shows. The Window menu's delegate, which lists them.
@interface MVPeers : NSObject <NSMenuDelegate, NSMenuItemValidation>
/// The app's, in the scope of its defaults: a window kept behind for a test says nothing and hears nothing.
@property(class, nonatomic, readonly) MVPeers *shared;
/// One in a scope of its own, which hears itself as well: a test's.
- (instancetype)initInScope:(NSString *)scope;
/// The hub's own process numbers its devices itself.
@property(nonatomic, weak, nullable) id<MVNumbered> numbered;
/// Asked by another of the app's windows to come forward; with a number from 1 to 8, the hub to choose that device.
@property(nonatomic, copy, nullable) void (^onRaise)(NSInteger device);
/// This window's kind, `hub` or `device`, its title, and the hub's first eight devices' names, said where they changed.
- (void)sayKind:(NSString *)kind title:(NSString *)title devices:(NSArray<NSString *> *)devices;
/// The others heard, each `pid`, `kind`, `title` and `devices`, by when they were first heard.
@property(nonatomic, readonly) NSArray<NSDictionary *> *peers;
/// A note as it would be heard under one of the four names, `said`, `ask`, `gone` and `raise`: what a test feeds it.
- (void)hear:(NSString *)deed info:(nullable NSDictionary *)info;
/// That window brought forward, or the hub's device chosen: the one call another window may make of this one.
- (void)raise:(NSDictionary *)peer device:(NSInteger)device;
/// Says it is gone and hears no more.
- (void)leave;
@end

NS_ASSUME_NONNULL_END
