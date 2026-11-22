// A JSON body read into a tree of its values, for the card of the Network pane to show: every key in the order it came
// and every value as it was written, so that what a person reads is what was sent. Each value knows the path an agent
// takes to it. What is not one JSON object or list whole, as a body cut at what was kept, gives no tree.
#import "NetworkCard.h"

/// Deeper than this, a body is read as its text: a tree a person opens level by level ends well before.
static const NSUInteger kDeepest = 64;

/// A string's own characters, its escapes read as JSON reads them: nil where they are not JSON's.
static NSString *_Nullable unquoted(NSString *written) {
  if ([written rangeOfString:@"\\"].location == NSNotFound) return [written substringWithRange:NSMakeRange(1, written.length - 2)];
  NSString *read = [NSJSONSerialization JSONObjectWithData:[written dataUsingEncoding:NSUTF8StringEncoding] options:NSJSONReadingFragmentsAllowed error:nil];
  return [read isKindOfClass:NSString.class] ? read : nil;
}

@interface MVJsonNode ()
@property(nonatomic, copy) NSString *text;
@property(nonatomic, copy, nullable) NSArray<MVJsonNode *> *children;
/// Where it stands in the body it is part of.
@property(nonatomic) NSRange range;
@end

@implementation MVJsonNode {
  NSString *_source;
}

- (instancetype)initWithKey:(NSString *)key path:(nullable NSString *)path source:(NSString *)source {
  if ((self = [super init])) {
    _key = [key copy];
    _path = [path copy];
    _source = source;
  }
  return self;
}

- (NSString *)value {
  NSString *written = [_source substringWithRange:_range];
  return _children || ![written hasPrefix:@"\""] ? written : unquoted(written) ?
                                                                               : written;
}

@end

/// One JSON text, read a character at a time.
typedef struct {
  const unichar *at;
  NSUInteger n, i;
  __unsafe_unretained NSString *text;
} MVJsonReader;

static BOOL isSpace(unichar c) {
  return c == ' ' || c == '\n' || c == '\r' || c == '\t';
}

static void skip(MVJsonReader *r) {
  while (r->i < r->n && isSpace(r->at[r->i])) r->i++;
}

/// Where the string that opens here ends, at its closing quote; NSNotFound where it does not, or holds what JSON may not.
static NSUInteger stringEnd(MVJsonReader *r) {
  for (NSUInteger i = r->i + 1; i < r->n; i++) {
    if (r->at[i] == '\\') i++;
    else if (r->at[i] == '"') return i;
    else if (r->at[i] < 0x20) return NSNotFound;
  }
  return NSNotFound;
}

/// A key an agent's path holds as it is: letters and digits of ASCII, `_`, `$` and `-`.
static BOOL pathKey(NSString *key) {
  static NSCharacterSet *other;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    other = [NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_$-"].invertedSet;
  });
  return key.length && [key rangeOfCharacterFromSet:other].location == NSNotFound;
}

/// A number, `true`, `false` or `null`, as JSON writes one.
static BOOL isWord(NSString *word) {
  if ([@[@"true", @"false", @"null"] containsObject:word]) return YES;
  static NSCharacterSet *other;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    other = [NSCharacterSet characterSetWithCharactersInString:@"0123456789+-.eE"].invertedSet;
  });
  unichar first = [word characterAtIndex:0];
  return (first == '-' || (first >= '0' && first <= '9')) && [word rangeOfCharacterFromSet:other].location == NSNotFound;
}

static MVJsonNode *_Nullable readValue(MVJsonReader *r, NSString *key, NSString *_Nullable path, NSUInteger depth);

/// What an object or a list holds, the reader at its opening mark: each value by its key or its place.
static NSArray<MVJsonNode *> *_Nullable readHeld(MVJsonReader *r, NSString *_Nullable path, NSUInteger depth) {
  BOOL object = r->at[r->i] == '{';
  unichar close = object ? '}' : ']';
  NSMutableArray<MVJsonNode *> *held = [NSMutableArray array];
  r->i++;
  skip(r);
  if (r->i < r->n && r->at[r->i] == close) {
    r->i++;
    return held;
  }
  for (;;) {
    NSString *key = [NSString stringWithFormat:@"%lu", (unsigned long)held.count], *at = path ? [NSString stringWithFormat:@"%@[%@]", path, key] : nil;
    if (object) {
      skip(r);
      NSUInteger end = r->i < r->n && r->at[r->i] == '"' ? stringEnd(r) : NSNotFound;
      if (end == NSNotFound) return nil;
      key = unquoted([r->text substringWithRange:NSMakeRange(r->i, end - r->i + 1)]);
      if (!key) return nil;
      r->i = end + 1;
      skip(r);
      if (r->i >= r->n || r->at[r->i] != ':') return nil;
      r->i++;
      at = path && pathKey(key) ? (path.length ? [NSString stringWithFormat:@"%@.%@", path, key] : key) : nil;
    }
    MVJsonNode *one = readValue(r, key, at, depth + 1);
    if (!one) return nil;
    [held addObject:one];
    skip(r);
    if (r->i >= r->n) return nil;
    unichar next = r->at[r->i++];
    if (next == close) return held;
    if (next != ',') return nil;
  }
}

static MVJsonNode *_Nullable readValue(MVJsonReader *r, NSString *key, NSString *_Nullable path, NSUInteger depth) {
  skip(r);
  if (r->i >= r->n || depth > kDeepest) return nil;
  unichar c = r->at[r->i];
  NSUInteger from = r->i;
  MVJsonNode *node = [[MVJsonNode alloc] initWithKey:key path:path source:r->text];
  NSString *text;
  if (c == '{' || c == '[') {
    NSArray<MVJsonNode *> *held = readHeld(r, path, depth);
    if (!held) return nil;
    node.children = held;
    text = [NSString stringWithFormat:c == '{' ? @"{%lu}" : @"[%lu]", (unsigned long)held.count];
  } else if (c == '"') {
    NSUInteger end = stringEnd(r);
    if (end == NSNotFound) return nil;
    r->i = end + 1;
  } else {
    while (r->i < r->n && !isSpace(r->at[r->i]) && r->at[r->i] != ',' && r->at[r->i] != '}' && r->at[r->i] != ']') r->i++;
    if (r->i == from || !isWord([r->text substringWithRange:NSMakeRange(from, r->i - from)])) return nil;
  }
  node.range = NSMakeRange(from, r->i - from);
  node.text = text ?: [r->text substringWithRange:node.range];
  return node;
}

MVJsonNode *_Nullable MVJsonParse(NSString *text) {
  NSUInteger n = text.length;
  unichar *buffer = n ? malloc(n * sizeof(unichar)) : NULL;
  if (!buffer) return nil;
  [text getCharacters:buffer range:NSMakeRange(0, n)];
  MVJsonReader r = {buffer, n, 0, text};
  skip(&r);
  MVJsonNode *root = r.i < n && (buffer[r.i] == '{' || buffer[r.i] == '[') ? readValue(&r, @"", @"", 0) : nil;
  skip(&r);
  free(buffer);
  return r.i == n ? root : nil;
}
