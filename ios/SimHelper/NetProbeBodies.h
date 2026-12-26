// What a request's bodies and messages hold and what is kept of them, read into NetProbe.m alone, after NetProbeParts.h,
// whose folder and counts it keeps them by.

/// A gzip or a zlib body opened: the deflate of either, after its head; nil where it is none of them.
static NSData *inflated(NSData *body, NSString *by) {
  const uint8_t *b = body.bytes;
  NSUInteger n = body.length, at = 2;
  if ([by isEqual:@"gzip"]) {
    if (n < 18 || b[0] != 0x1f || b[1] != 0x8b) return nil;
    at = 10;
    if (b[3] & 4) at += 2 + b[at] + b[at + 1] * 256u;
    for (int flag = 8; flag <= 16; flag *= 2)
      if (b[3] & flag) {
        while (at < n && b[at]) at++;
        at++;
      }
    if (b[3] & 2) at += 2;
  } else if (![by isEqual:@"deflate"] || n < 6) return nil;
  return at < n ? [[body subdataWithRange:NSMakeRange(at, n - at)] decompressedDataUsingAlgorithm:NSDataCompressionAlgorithmZlib error:nil] : nil;
}

/// What a body holds as a rule looks in it: opened where it was compressed. Nil where none is sent; and with `unread`
/// where one is that cannot be looked in: longer than is kept, of no stated length, or compressed another way.
static NSData *readable(NSURLRequest *request, NSData *body, BOOL *unread) {
  NSString *by = [request valueForHTTPHeaderField:@"Content-Encoding"].lowercaseString;
  NSData *text = body && by.length && ![by isEqual:@"identity"] ? inflated(body, by) : body;
  *unread = body ? !text || MAX(body.length, text.length) > kLongCap : request.HTTPBodyStream != nil;
  return text;
}

static BOOL isText(NSString *type) {
  return type && [type rangeOfString:@"^text/|json|xml|javascript|x-www-form-urlencoded|graphql" options:NSRegularExpressionSearch | NSCaseInsensitiveSearch].location != NSNotFound;
}

/// A picture, kept whole for a person's window to draw; one written as text is kept as text. A body is kept of either.
static BOOL isImage(NSString *type) {
  return type && [type rangeOfString:@"^image/" options:NSRegularExpressionSearch | NSCaseInsensitiveSearch].location != NSNotFound && !isText(type);
}

static BOOL isKept(NSString *type) {
  return isText(type) || isImage(type);
}

/// Bytes as the UTF-8 they are, nil where they are none: a cut may fall inside a character, and the text then ends at the
/// one before.
static NSString *utf8Of(NSData *body) {
  NSString *text = nil;
  for (NSUInteger cut = 0; !text && cut < 4 && cut < body.length; cut++) text = [[NSString alloc] initWithData:[body subdataWithRange:NSMakeRange(0, body.length - cut)] encoding:NSUTF8StringEncoding];
  return text;
}

/// Bytes as text: no UTF-8, as Latin-1.
static NSString *textOf(NSData *body) {
  return utf8Of(body) ?: [[NSString alloc] initWithData:body encoding:NSISOLatin1StringEncoding];
}

/// An answer's body as the session gave it, which it opens of the encodings it knows: one that says another is kept
/// where it reads as text, as one that says `utf-8` does, and else not at all.
static NSData *openedAnswer(NSData *body, NSHTTPURLResponse *answer) {
  NSString *by = [answer valueForHTTPHeaderField:@"Content-Encoding"].lowercaseString;
  BOOL known = !by.length || [@[@"identity", @"gzip", @"x-gzip", @"deflate", @"br"] containsObject:by];
  return known || utf8Of(body) ? body : nil;
}

/// A request's detail, its headers and what is kept of its bodies, in a file beside the log by a name of the process's
/// own: that name, or nil where none was written.
static NSString *keepDetail(NSDictionary *detail) {
  NSString *name;
  @synchronized(lock) {
    name = [NSString stringWithFormat:@"%d-%d", getpid(), ++detailCount];
  }
  NSData *json = [NSJSONSerialization dataWithJSONObject:detail options:0 error:nil];
  NSString *file = [NSString stringWithFormat:@"%@/bodies/%@.json", folder, name];
  int fd = json ? open(file.fileSystemRepresentation, O_WRONLY | O_CREAT | O_EXCL, 0600) : -1;
  if (fd < 0) return nil;
  write(fd, json.bytes, json.length);
  close(fd);
  return name;
}

/// The most of a body that is kept: all of a long one while those of its `kind` have room, else as much as of a short one.
static NSUInteger roomFor(int kind, NSUInteger length) {
  int64_t most = MIN(length, kLongCap);
  @synchronized(lock) {
    if (most <= (int64_t)kBodyCap || longKept[kind] + most > kLongRoom[kind]) return kBodyCap;
    longKept[kind] += most;
  }
  return kLongCap;
}

/// A body as the detail keeps it: its text to the cap where its type is one, a picture's bytes where they came whole
/// within it, and its size always. Pictures have room of their own, so that an app's many leave the text bodies an agent
/// reads as they were; one past it is left with no note, which an agent would read. YES where all of a text is kept.
static BOOL keepBody(NSMutableDictionary *detail, NSString *key, NSData *body, int64_t size, NSString *type) {
  detail[[key stringByAppendingString:@"BodySize"]] = @(size);
  BOOL image = isImage(type);
  if (!body.length || !(image ? (int64_t)body.length == size : isText(type))) return NO;
  NSUInteger cap = roomFor(image ? kLongPicture : [key isEqual:@"request"] ? kLongSent
                                                                           : kLongGot,
                           body.length);
  if (image && body.length > cap) return NO;
  NSData *part = body.length > cap ? [body subdataWithRange:NSMakeRange(0, cap)] : body;
  int64_t *kept = image ? &picturesKept : &bodiesKept, counted = cap == kLongCap ? 0 : (int64_t)part.length;
  @synchronized(lock) {
    if (*kept + counted > kCaptureCap) {
      if (!image) detail[@"note"] = @"over the capture's 20 MB of bodies: not kept";
      return NO;
    }
    *kept += counted;
  }
  detail[[key stringByAppendingString:image ? @"Image" : @"Body"]] = image ? [part base64EncodedStringWithOptions:0] : textOf(part);
  return !image && part == body;
}

/**
 * A message of the socket or stream of `number`: a line of the log that counts it, and with `keeps` its text in a file
 * of that connection's beside the bodies, to 64 kB, within the capture's 20 MB, which the line names. A binary one, or
 * one past the cap, by its size alone.
 */
static void writeMessage(int number, NSString *dir, NSString *type, NSUInteger bytes, NSData *text, NSString *event, BOOL keeps) {
  NSNumber *at = @([[NSDate date] timeIntervalSince1970] * 1000);
  NSMutableDictionary *line = [@{@"msg": @(number),
                                 @"at": at,
                                 @"dir": dir,
                                 @"type": type} mutableCopy];
  NSData *cut = [type isEqual:@"binary"] ? nil : [text subdataWithRange:NSMakeRange(0, MIN(text.length, kBodyCap))];
  @synchronized(lock) {
    if (keeps && logFd >= 0 && bodiesKept + (int64_t)cut.length <= kCaptureCap) {
      bodiesKept += cut.length;
      NSString *name = [NSString stringWithFormat:@"%d-%d", getpid(), number];
      NSMutableDictionary *record = [@{@"at": at,
                                       @"dir": dir,
                                       @"type": type,
                                       @"bytes": @(bytes)} mutableCopy];
      if (cut) record[@"text"] = textOf(cut);
      if (event) record[@"event"] = event;
      NSMutableData *json = [[NSJSONSerialization dataWithJSONObject:record options:0 error:nil] mutableCopy];
      [json appendBytes:"\n" length:1];
      int fd = open([NSString stringWithFormat:@"%@/bodies/%@.messages.jsonl", folder, name].fileSystemRepresentation, O_WRONLY | O_CREAT | O_APPEND, 0600);
      if (fd >= 0 && write(fd, json.bytes, json.length) == (ssize_t)json.length) line[@"said"] = name;
      if (fd >= 0) close(fd);
    }
  }
  writeEntry(line);
}

/** Where the first blank line of `data` starts, and how long it is, whichever line end a server writes; none: NSNotFound. */
static NSRange blankLine(NSData *data) {
  NSRange first = NSMakeRange(NSNotFound, 0);
  for (NSString *end in @[@"\r\n\r\n", @"\n\n", @"\r\r"]) {
    NSRange at = [data rangeOfData:[end dataUsingEncoding:NSUTF8StringEncoding] options:0 range:NSMakeRange(0, data.length)];
    if (at.location < first.location) first = at;
  }
  return first;
}

/// One event of a stream: its name where it has one, its data's lines joined, and its size as it came. A comment, or an
/// event with no `data:`, is none.
static void eventIn(NSData *lines, void (^each)(NSString *event, NSData *data, NSUInteger bytes)) {
  NSString *name = nil;
  NSMutableArray<NSString *> *data = [NSMutableArray array];
  // these alone end a line of it: a text may hold others, as U+2028
  NSString *block = [[textOf(lines) ?: @"" stringByReplacingOccurrencesOfString:@"\r\n" withString:@"\n"] stringByReplacingOccurrencesOfString:@"\r" withString:@"\n"];
  for (NSString *line in [block componentsSeparatedByString:@"\n"]) {
    NSRange colon = [line rangeOfString:@":"];
    NSString *field = colon.location == NSNotFound ? line : [line substringToIndex:colon.location];
    NSString *value = colon.location == NSNotFound ? @"" : [line substringFromIndex:NSMaxRange(colon)];
    if ([value hasPrefix:@" "]) value = [value substringFromIndex:1];
    if ([field isEqual:@"event"]) name = value;
    else if ([field isEqual:@"data"]) [data addObject:value];
  }
  if (data.count) each(name, [[data componentsJoinedByString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding], lines.length);
}

/// Each whole event of a stream of server-sent events that `rest` holds, taken out of it. One past 1 MB with no end yet
/// is said by its start, and the rest of it let go.
static void eventsIn(NSMutableData *rest, void (^each)(NSString *event, NSData *data, NSUInteger bytes)) {
  for (NSRange end = blankLine(rest); end.location != NSNotFound; end = blankLine(rest)) {
    NSData *event = [rest subdataWithRange:NSMakeRange(0, end.location)];
    [rest replaceBytesInRange:NSMakeRange(0, NSMaxRange(end)) withBytes:NULL length:0];
    eventIn(event, each);
  }
  if (rest.length <= 1024 * 1024) return;
  eventIn(rest, each);
  rest.length = 0;
}

/// What the app sent as the detail keeps it: a long text whole while those have room, one sent compressed as its text.
static void keepSent(NSMutableDictionary *detail, NSData *sent, int64_t size, NSURLRequest *request) {
  BOOL unread = NO;
  NSString *type = [request valueForHTTPHeaderField:@"Content-Type"];
  NSData *text = readable(request, sent, &unread);
  if (keepBody(detail, @"request", text, size, type) && text != sent) detail[@"requestOpened"] = @YES;
  // one that came by a stream of no stated length went on unread: its size is not known either
  if (!sent && !size && request.HTTPBodyStream) detail[@"unsaid"] = @[@"request"];
}

/// All an upload's stream holds.
static NSData *drained(NSInputStream *stream) {
  NSMutableData *all = [NSMutableData data];
  uint8_t part[16384];
  [stream open];
  for (NSInteger n; (n = [stream read:part maxLength:sizeof part]) > 0;) [all appendBytes:part length:(NSUInteger)n];
  [stream close];
  return all;
}
