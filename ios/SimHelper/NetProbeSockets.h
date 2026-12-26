// What NetProbe.m reads into itself of a WebSocket task, which no protocol of the URL loading system carries: the
// task as it opens and ends, a request's two lines by a number of the process's own, and each message the app sends
// and receives on it, as appdyno's proxy writes a socket's. Rules and the throttle do not reach it. After
// NetProbeParts.h, whose log and `watch` it writes with.
#import <Foundation/Foundation.h>
#import <objc/runtime.h>

static const void *kSocket = &kSocket;

/// A socket's number, when it began and the bytes it has received, kept on the task itself.
static NSMutableDictionary *socketOf(id task) {
  return objc_getAssociatedObject(task, kSocket);
}

/// Its address as the app gave it: the task asks for it by http or https, as an upgrade is asked for.
static NSString *socketAddress(NSURLSessionTask *task) {
  NSURLComponents *parts = [NSURLComponents componentsWithURL:task.originalRequest.URL resolvingAgainstBaseURL:NO];
  if ([parts.scheme isEqual:@"http"]) parts.scheme = @"ws";
  else if ([parts.scheme isEqual:@"https"]) parts.scheme = @"wss";
  return parts.URL.absoluteString ?: @"";
}

/// Its first line, as the app resumes it the first time: a request of kind `ws`, while the capture runs. Another task of
/// the class the hooks went on, were it one, is left alone.
static void socketOpened(NSURLSessionWebSocketTask *task) {
  if (![task isKindOfClass:NSURLSessionWebSocketTask.class] || socketOf(task) || !controlNow()) return;
  int number;
  @synchronized(lock) {
    number = ++requestCount;
  }
  objc_setAssociatedObject(task, kSocket, [@{@"n": @(number),
                                             @"started": @(CFAbsoluteTimeGetCurrent()),
                                             @"bytes": @0} mutableCopy],
                           OBJC_ASSOCIATION_RETAIN);
  writeEntry(@{@"begin": @(number),
               @"at": @([[NSDate date] timeIntervalSince1970] * 1000),
               @"method": @"GET",
               @"url": socketAddress(task),
               @"kind": @"ws"});
}

/// A message the app sent or received on it, its text kept where the capture keeps bodies.
static void socketSaid(NSURLSessionWebSocketTask *task, NSString *dir, NSURLSessionWebSocketMessage *message) {
  NSMutableDictionary *socket = socketOf(task);
  if (!socket || !message) return;
  BOOL text = message.type == NSURLSessionWebSocketMessageTypeString;
  NSData *data = text ? [message.string dataUsingEncoding:NSUTF8StringEncoding] : message.data;
  @synchronized(socket) {
    if ([dir isEqual:@"in"]) socket[@"bytes"] = @([socket[@"bytes"] longLongValue] + (long long)data.length);
  }
  writeMessage([socket[@"n"] intValue], dir, text ? @"text" : @"binary", data.length, data, nil, [controlNow()[@"bodies"] boolValue]);
}

/// Its last line, once: closed by the app, or ended as a receive failed, with the server's answer to its upgrade.
static void socketEnded(NSURLSessionWebSocketTask *task, NSError *error) {
  NSMutableDictionary *socket = socketOf(task);
  if (!socket) return;
  @synchronized(socket) {
    if (socket[@"ended"]) return;
    socket[@"ended"] = @YES;
  }
  NSHTTPURLResponse *answer = [task.response isKindOfClass:NSHTTPURLResponse.class] ? (NSHTTPURLResponse *)task.response : nil;
  NSMutableDictionary *entry = [@{
    @"at": @([[NSDate date] timeIntervalSince1970] * 1000),
    @"method": @"GET",
    @"url": socketAddress(task),
    @"status": @(answer.statusCode),
    @"ms": @((CFAbsoluteTimeGetCurrent() - [socket[@"started"] doubleValue]) * 1000),
    @"bytes": socket[@"bytes"],
    @"n": socket[@"n"],
  } mutableCopy];
  // a receive that failed as the server closed it as it should, going away or with no code, is no failure
  NSInteger closed = task.closeCode;
  BOOL clean = closed == NSURLSessionWebSocketCloseCodeNormalClosure || closed == NSURLSessionWebSocketCloseCodeGoingAway || closed == NSURLSessionWebSocketCloseCodeNoStatusReceived;
  if (error && !clean) {
    entry[@"error"] = closed == NSURLSessionWebSocketCloseCodeInvalid ? error.localizedDescription : [NSString stringWithFormat:@"closed with %ld", (long)closed];
    entry[@"code"] = @(error.code);
  }
  // its headers each way, where the capture keeps them, as a request's are
  if ([controlNow()[@"bodies"] boolValue] && logFd >= 0)
    entry[@"detail"] = keepDetail(@{
      @"requestHeaders": task.originalRequest.allHTTPHeaderFields ?: @{},
      @"responseHeaders": answer.allHeaderFields ?: @{},
      @"requestBodySize": @0,
      @"responseBodySize": @0,
    });
  writeEntry(entry);
}

/// The methods of the class WebSocket tasks are made of that open, send, receive and close one: once, on that class.
static void watchSocketClass(Class tasks) {
  static BOOL watched;
  @synchronized(lock) {
    if (watched) return;
    watched = YES;
  }
  SEL resume = @selector(resume);
  watch(tasks, resume, NO, ^id(IMP original) {
    return ^void(void *self) {
      socketOpened((__bridge NSURLSessionWebSocketTask *)self);
      ((void (*)(void *, SEL))original)(self, resume);
    };
  });
  SEL send = @selector(sendMessage:completionHandler:);
  watch(tasks, send, NO, ^id(IMP original) {
    return ^void(void *self, void *message, void *done) {
      socketSaid((__bridge NSURLSessionWebSocketTask *)self, @"out", (__bridge NSURLSessionWebSocketMessage *)message);
      ((void (*)(void *, SEL, void *, void *))original)(self, send, message, done);
    };
  });
  SEL receive = @selector(receiveMessageWithCompletionHandler:);
  watch(tasks, receive, NO, ^id(IMP original) {
    return ^void(void *self, void *done) {
      NSURLSessionWebSocketTask *task = (__bridge NSURLSessionWebSocketTask *)self;
      void (^app)(NSURLSessionWebSocketMessage *, NSError *) = (__bridge id)done;
      void (^told)(NSURLSessionWebSocketMessage *, NSError *) = ^(NSURLSessionWebSocketMessage *message, NSError *error) {
        if (message) socketSaid(task, @"in", message);
        else socketEnded(task, error);
        if (app) app(message, error);
      };
      ((void (*)(void *, SEL, void *))original)(self, receive, (__bridge void *)told);
    };
  });
  SEL close = @selector(cancelWithCloseCode:reason:);
  watch(tasks, close, NO, ^id(IMP original) {
    return ^void(void *self, NSInteger code, void *reason) {
      socketEnded((__bridge NSURLSessionWebSocketTask *)self, nil);
      ((void (*)(void *, SEL, NSInteger, void *))original)(self, close, code, reason);
    };
  });
  SEL cancel = @selector(cancel);
  watch(tasks, cancel, NO, ^id(IMP original) {
    return ^void(void *self) {
      socketEnded((__bridge NSURLSessionWebSocketTask *)self, nil);
      ((void (*)(void *, SEL))original)(self, cancel);
    };
  });
}

/// A WebSocket task made: its class watched, from the first one made. Made through another of these, the outermost watches.
static void *socketMade(void * (^make)(void)) {
  BOOL outer = unseenDepth++ == 0;
  void *made = make();
  unseenDepth--;
  if (outer && made) watchSocketClass(object_getClass((__bridge id)made));
  return made;
}

/// A session's ways to make a WebSocket task, as an app's own session is of `session`'s class.
static void watchSockets(NSURLSession *session) {
  for (NSString *name in @[@"webSocketTaskWithURL:", @"webSocketTaskWithRequest:"]) {
    SEL made = NSSelectorFromString(name);
    watch(session.class, made, NO, ^id(IMP original) {
      return ^void *(void *self, void *one) {
        return socketMade(^{
          return ((void *(*)(void *, SEL, void *))original)(self, made, one);
        });
      };
    });
  }
  SEL spoken = @selector(webSocketTaskWithURL:protocols:);
  watch(session.class, spoken, NO, ^id(IMP original) {
    return ^void *(void *self, void *url, void *protocols) {
      return socketMade(^{
        return ((void *(*)(void *, SEL, void *, void *))original)(self, spoken, url, protocols);
      });
    };
  });
}
