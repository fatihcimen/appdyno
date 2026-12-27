// Which tab a request's card opens on: the one a person chose last, and where that has nothing of this request to read
// one that has. It is told from the list as the request is chosen, and again as its parts come.
#import "NetworkDetail.h"

static BOOL hasWords(id _Nullable text) {
  return [text isKindOfClass:NSString.class] && ((NSString *)text).length;
}

static BOOL hasAny(id _Nullable fields) {
  return [fields isKindOfClass:NSArray.class] && ((NSArray *)fields).count;
}

/// Whether a body came back, or was sent: as its parts have it, and before they are here as the list lets one expect.
static BOOL hasBody(NSDictionary *entry, NSDictionary *_Nullable parts, BOOL answer) {
  if (parts) return hasWords(parts[answer ? @"responseBody" : @"requestBody"]) || hasWords(parts[answer ? @"responseImage" : @"requestImage"]) || [parts[answer ? @"responseBodySize" : @"requestBodySize"] doubleValue] > 0;
  NSString *method = [entry[@"method"] description].uppercaseString ?: @"";
  if (!answer) return [@[@"POST", @"PUT", @"PATCH"] containsObject:method];
  // some answers have none by what they are
  NSInteger status = [entry[@"status"] integerValue];
  BOOL never = status < 200 || status == 204 || status == 304 || [method isEqual:@"HEAD"];
  return !never && (!entry[@"bytes"] || [entry[@"bytes"] doubleValue] > 0);
}

@implementation MVNetworkDetailView (Opens)

/// Whether a tab has anything of the request to read.
- (BOOL)has:(NSString *)tab {
  if ([tab isEqual:@"networkResponse"]) return hasBody(_entry, _parts, YES);
  if ([tab isEqual:@"networkRequest"]) return hasBody(_entry, _parts, NO) || [NSURLComponents componentsWithString:MVNetworkPlain(_entry[@"url"])].percentEncodedQuery.length;
  if ([tab isEqual:@"networkHeaders"]) return !_parts || hasAny(_parts[@"requestHeaders"]) || hasAny(_parts[@"responseHeaders"]);
  if ([tab isEqual:@"networkChanges"]) return self.changes.against && ![_entry[@"inFlight"] boolValue];
  return YES;
}

- (void)openTab {
  BOOL flies = [_entry[@"inFlight"] boolValue], socket = [_entry[@"kind"] isKindOfClass:NSString.class];
  // the parts of one that has ended since, read as it waited for its answer, say nothing of that
  if (!_opens || (!flies && [_parts[@"request"][@"inFlight"] boolValue])) return;
  NSString *last = socket ? _socketTab : _tab, *to = nil;
  // where nothing of it is read each tab says why, and the one a person was at will do
  BOOL reads = ![_entry[@"how"] isEqual:@"passed"] && (_parts ? !MVNetworkNotKept(_parts) : _reading);
  NSArray<NSString *> *first = @[last, @"networkResponse", @"networkRequest"];
  // while one waits for its answer that is what a person waits for, too
  if (!flies) first = [first arrayByAddingObjectsFromArray:@[@"networkHeaders", @"networkTiming"]];
  for (NSString *tab in socket ? @[last, @"networkMessages"] : reads ? first
                                                                     : @[])
    if (!to && [self has:tab]) to = tab;
  _tabs.chosen = to ?: last;
  // till its parts are here, and of one that waits for its answer till that comes
  _opens = !_parts || flies;
}

@end
