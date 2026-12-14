// Figma's token as the parent says it stands, one for the whole process: Settings' Figma pane and whatever compares a
// screen with a design read it here, and hear each change. The token itself is never told, and one given to save is
// written to the parent at once and kept by nothing of this file.
#import "Figma.h"
#import "Viewer.h"

NSNotificationName const MVFigmaChanged = @"MVFigmaChanged";

@implementation MVFigma

+ (instancetype)shared {
  static MVFigma *one;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    one = [MVFigma new];
  });
  return one;
}

- (BOOL)hasScope:(NSString *)scope {
  return [_scopes containsObject:scope];
}

- (void)heard:(NSDictionary *)figma {
  NSDictionary *cache = [figma[@"cache"] isKindOfClass:NSDictionary.class] ? figma[@"cache"] : @{};
  NSArray *scopes = [figma[@"scopes"] isKindOfClass:NSArray.class] ? figma[@"scopes"] : nil;
  _known = YES;
  _saved = [figma[@"saved"] boolValue];
  _scopes = [scopes filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"self isKindOfClass: %@", NSString.class]];
  _last = [figma[@"last"] isKindOfClass:NSDictionary.class] ? figma[@"last"] : nil;
  _frames = [cache[@"frames"] unsignedIntegerValue];
  _bytes = [cache[@"bytes"] unsignedIntegerValue];
  _answer = [figma[@"answer"] isKindOfClass:NSDictionary.class] ? figma[@"answer"] : nil;
  [NSNotificationCenter.defaultCenter postNotificationName:MVFigmaChanged object:self];
}

@end

void MVFigmaAsk(NSString *what, NSDictionary *_Nullable with) {
  NSMutableDictionary *ask = [@{@"op": @"hub", @"action": @"figma", @"do": what} mutableCopy];
  [ask addEntriesFromDictionary:with ?: @{}];
  MVEmit(ask);
}

void MVFigmaAskScopes(NSString *what, NSArray<NSString *> *scopes, NSDictionary *_Nullable with) {
  NSMutableDictionary *ask = [@{@"scopes": scopes} mutableCopy];
  [ask addEntriesFromDictionary:with ?: @{}];
  MVFigmaAsk(what, ask);
}
