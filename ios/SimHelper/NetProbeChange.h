// What NetProbe.m makes of a rule's `set`, read into it alone: the real answer's status and headers, and values put at
// paths of its JSON body, as appdyno's proxy makes them (packages/ops/src/proxy/change.ts), in the same words.
#import <Foundation/Foundation.h>

/// The longest real answer whose body a rule changes: a longer one goes as it came.
static const NSUInteger kChangeCap = 4 * 1024 * 1024;

/// A path as a rule writes it: `data.items[0].name`.
static NSString *writtenPath(NSArray *path) {
  NSMutableString *out = [NSMutableString string];
  for (id key in path) {
    if ([key isKindOfClass:NSNumber.class]) [out appendFormat:@"[%@]", key];
    else [out appendFormat:out.length ? @".%@" : @"%@", key];
  }
  return out;
}

/// What is at `key` of a JSON container: an object's own value, an array's element; nil where there is none.
static id childOf(id at, id key) {
  if ([at isKindOfClass:NSArray.class] && [key isKindOfClass:NSNumber.class]) return [key unsignedIntegerValue] < [at count] ? at[[key unsignedIntegerValue]] : nil;
  if ([at isKindOfClass:NSDictionary.class] && [key isKindOfClass:NSString.class]) return at[key];
  return nil;
}

/// A JSON body with each value of `fields` at its path: the last key may be new to its object, the keys before it and an
/// index of an array are there already. Nil where it cannot be, with `why` said.
static NSData *bodySet(NSData *body, NSArray<NSDictionary *> *fields, NSString **why) {
  id root = [NSJSONSerialization JSONObjectWithData:body options:NSJSONReadingMutableContainers | NSJSONReadingFragmentsAllowed error:nil];
  if (!root) {
    *why = @"its body is not JSON";
    return nil;
  }
  for (NSDictionary *field in fields) {
    NSArray *path = [field[@"path"] isKindOfClass:NSArray.class] ? field[@"path"] : @[];
    id at = root;
    for (NSUInteger i = 0; at && i + 1 < path.count; i++) at = childOf(at, path[i]);
    id last = path.lastObject;
    id value = field[@"value"] ?: NSNull.null;
    if ([at isKindOfClass:NSMutableArray.class] && [last isKindOfClass:NSNumber.class] && [last unsignedIntegerValue] < [at count]) ((NSMutableArray *)at)[[last unsignedIntegerValue]] = value;
    else if ([at isKindOfClass:NSMutableDictionary.class] && [last isKindOfClass:NSString.class]) ((NSMutableDictionary *)at)[last] = value;
    else {
      *why = [@"its body has no " stringByAppendingString:writtenPath(path)];
      return nil;
    }
  }
  return [NSJSONSerialization dataWithJSONObject:root options:NSJSONWritingFragmentsAllowed error:nil];
}

/// `headers` with each of `set` in place of those of its name, in any case.
static void setHeaders(NSMutableDictionary *headers, NSDictionary *set) {
  for (NSString *name in set) {
    for (NSString *had in headers.allKeys)
      if ([had caseInsensitiveCompare:name] == NSOrderedSame) [headers removeObjectForKey:had];
    headers[name] = set[name];
  }
}

/// The real answer with the status and headers a rule's change sets; with `body`, that body's length and no encoding,
/// as the body the app is given is the one the session already decoded.
static NSHTTPURLResponse *changedResponse(NSHTTPURLResponse *answer, NSDictionary *change, NSData *body) {
  NSMutableDictionary *headers = [answer.allHeaderFields mutableCopy] ?: [NSMutableDictionary dictionary];
  setHeaders(headers, [change[@"headers"] isKindOfClass:NSDictionary.class] ? change[@"headers"] : @{});
  if (body) {
    setHeaders(headers, @{@"Content-Length": @(body.length).stringValue});
    for (NSString *had in headers.allKeys)
      if ([had caseInsensitiveCompare:@"Content-Encoding"] == NSOrderedSame) [headers removeObjectForKey:had];
  }
  NSInteger status = change[@"status"] ? [change[@"status"] integerValue] : answer.statusCode;
  return [[NSHTTPURLResponse alloc] initWithURL:answer.URL statusCode:status HTTPVersion:@"HTTP/1.1" headerFields:headers];
}
