// A device's window as it stands still in the hub's room, chosen again: its last picture, before a stream comes.
#import "HubParts.h"
#import "WindowParts.h"

@implementation MVWindow (Still)

- (void)standStill:(NSDictionary *)attach {
  _name = attach[@"title"] ?: @"appdyno";
  _root.stage = attach[@"stage"];
  _look = [attach[@"look"] isKindOfClass:NSDictionary.class] ? attach[@"look"] : @{};
  _kind = attach[@"source"][@"kind"];
}

@end
