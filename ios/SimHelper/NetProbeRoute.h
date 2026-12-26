// What NetProbe.m does for a web view, whose requests WebKit makes in a process of its own, where no protocol of the
// app's reaches, when the server runs appdyno's proxy beside it (APPDYNO_NET_PROXY: its port on this Mac's loopback,
// which a simulator shares; APPDYNO_NET_CA: the capture's CA as DER): each web view's data store sends through that
// proxy, by iOS 17's proxy settings, set as the web view is made, and a server-trust challenge whose chain ends at the
// capture's CA is answered yes, through the app's navigation delegate or one given a web view that has none. That
// answer is enough where the app turns App Transport Security off for web content; where it does not, WebKit's own
// check wants the CA trusted by the simulator, as set_device certificate appdyno does, and a connection it refuses
// goes straight. Nothing else of the process changes: Network.framework and its trust stay as they were. Should the
// proxy be gone, as after a stop, a store goes straight. Read into NetProbe.m alone, after NetProbeParts.h, whose
// `watch` it hooks with.
#import <Foundation/Foundation.h>
#import <Network/Network.h>
#import <Security/Security.h>
#import <objc/runtime.h>

/// The capture's CA, where a proxy is beside the probe; and that proxy as WebKit takes one.
static NSData *routeCa;
static nw_proxy_config_t routeProxy;

/// Whether a chain ends at the capture's CA: what only appdyno's proxy signs.
static BOOL byRouteCa(SecTrustRef trust) {
  CFArrayRef chain = trust ? SecTrustCopyCertificateChain(trust) : NULL;
  if (!chain) return NO;
  CFIndex n = CFArrayGetCount(chain);
  SecCertificateRef root = n ? (SecCertificateRef)CFArrayGetValueAtIndex(chain, n - 1) : NULL;
  NSData *der = root ? CFBridgingRelease(SecCertificateCopyData(root)) : nil;
  CFRelease(chain);
  return [der isEqualToData:routeCa];
}

/// The capture's CA among a trust's anchors, beside those it had and the system's: for a challenge appdyno's proxy made.
static void anchored(SecTrustRef trust) {
  if (!routeCa || !trust) return;
  SecCertificateRef ca = SecCertificateCreateWithData(NULL, (__bridge CFDataRef)routeCa);
  if (!ca) return;
  CFArrayRef had = NULL;
  SecTrustCopyCustomAnchorCertificates(trust, &had);
  NSMutableArray *anchors = had ? [(__bridge_transfer NSArray *)had mutableCopy] : [NSMutableArray array];
  [anchors addObject:(__bridge_transfer id)ca];
  SecTrustSetAnchorCertificates(trust, (__bridge CFArrayRef)anchors);
  SecTrustSetAnchorCertificatesOnly(trust, false);
}

typedef void (^Answered)(NSURLSessionAuthChallengeDisposition, NSURLCredential *);
/// What WebKit asks a navigation delegate of a server's trust.
#define kChallenged NSSelectorFromString(@"webView:didReceiveAuthenticationChallenge:completionHandler:")

/// A web view's server trust, answered yes where its chain ends at the capture's CA, `otherwise` as it would be: weighed
/// off the main queue, as Security asks, and answered on it, as WebKit asks.
static void routeAnswer(NSURLAuthenticationChallenge *challenge, Answered done, dispatch_block_t otherwise) {
  SecTrustRef trust = challenge.protectionSpace.serverTrust;
  if (!routeCa || !trust || ![challenge.protectionSpace.authenticationMethod isEqual:NSURLAuthenticationMethodServerTrust]) return otherwise();
  CFRetain(trust);
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    BOOL ours = byRouteCa(trust);
    if (ours) {
      anchored(trust);
      ours = SecTrustEvaluateWithError(trust, NULL);
    }
    dispatch_async(dispatch_get_main_queue(), ^{
      if (ours) done(NSURLSessionAuthChallengeUseCredential, [NSURLCredential credentialForTrust:trust]);
      else otherwise();
      CFRelease(trust);
    });
  });
}

/// A navigation delegate's class answering the capture's CA first, then as it did, or as WebKit does with no answer.
static void answersRoute(Class owner) {
  if (!owner || objc_getAssociatedObject(owner, kChallenged)) return;
  objc_setAssociatedObject(owner, kChallenged, @YES, OBJC_ASSOCIATION_RETAIN);
  watch(owner, kChallenged, NO, ^id(IMP original) {
    return ^(id self, id web, NSURLAuthenticationChallenge *challenge, Answered done) {
      routeAnswer(challenge, done, ^{
        if (original) ((void (*)(id, SEL, id, NSURLAuthenticationChallenge *, Answered))original)(self, kChallenged, web, challenge, done);
        else done(NSURLSessionAuthChallengePerformDefaultHandling, nil);
      });
    };
  });
  // a class with no answer of its own, nor of its parent's: `watch` puts in none, so it is added
  if (![owner instancesRespondToSelector:kChallenged])
    class_addMethod(owner, kChallenged, imp_implementationWithBlock(^(__unused id self, __unused id web, NSURLAuthenticationChallenge *challenge, Answered done) {
                      routeAnswer(challenge, done, ^{ done(NSURLSessionAuthChallengePerformDefaultHandling, nil); });
                    }),
                    "v@:@@@?");
}

/// What answers a web view's server trust where its app set no navigation delegate.
@interface AppdynoRouteTrust : NSObject
@end
@implementation AppdynoRouteTrust
@end
static AppdynoRouteTrust *routeTrust;

/// A web view just made: its store's requests through the proxy, before any load, and its delegate answering the CA.
static void routeWebView(id web) {
  // one made once the capture stopped goes as it would
  if (!controlNow()) return;
  id store = [[web valueForKey:@"configuration"] valueForKey:@"websiteDataStore"];
  if (![[store valueForKey:@"proxyConfigurations"] count]) [store setValue:@[routeProxy] forKey:@"proxyConfigurations"];
  if ([web valueForKey:@"navigationDelegate"]) return;
  routeTrust = routeTrust ?: [AppdynoRouteTrust new];
  [web setValue:routeTrust forKey:@"navigationDelegate"];
}

/// A web view's init, its result routed: as `watch` puts one in, its receiver and result passed as they are.
static void routeInit(Class web, SEL selector, BOOL framed) {
  watch(web, selector, NO, ^id(IMP original) {
    if (framed)
      return ^void *(void *self, CGRect frame, void *configuration) {
        void *made = ((void *(*)(void *, SEL, CGRect, void *))original)(self, selector, frame, configuration);
        if (made) routeWebView((__bridge id)made);
        return made;
      };
    return ^void *(void *self, void *coder) {
      void *made = ((void *(*)(void *, SEL, void *))original)(self, selector, coder);
      if (made) routeWebView((__bridge id)made);
      return made;
    };
  });
}

/// The web views an app makes through the proxy, once WebKit is in the process, in place of counting them unseen.
static void seeWebViews(void) {
  if (!routeProxy) return watchWebViews();
  Class web = objc_getClass("WKWebView");
  if (webViewsWatched || !web) return;
  webViewsWatched = YES;
  routeInit(web, NSSelectorFromString(@"initWithFrame:configuration:"), YES);
  routeInit(web, NSSelectorFromString(@"initWithCoder:"), NO);
  SEL set = NSSelectorFromString(@"setNavigationDelegate:");
  watch(web, set, NO, ^id(IMP original) {
    return ^(void *self, void *delegate) {
      if (delegate) answersRoute(object_getClass((__bridge id)delegate));
      ((void (*)(void *, SEL, void *))original)(self, set, delegate);
    };
  });
}

/// The web views through the proxy beside the probe, where the server runs one; nothing where it runs none.
static void routeStart(void) {
  const char *port = getenv("APPDYNO_NET_PROXY");
  NSString *ca = NSProcessInfo.processInfo.environment[@"APPDYNO_NET_CA"];
  if (!port || !ca) return;
  routeCa = [NSData dataWithContentsOfFile:ca];
  if (!routeCa) return;
  routeProxy = nw_proxy_config_create_http_connect(nw_endpoint_create_host("127.0.0.1", port), NULL);
  // a proxy gone, as after a stop, is gone round: the store goes straight
  nw_proxy_config_set_failover_allowed(routeProxy, true);
  // this Mac's own services by name go straight, as an address of its loopback does
  nw_proxy_config_add_excluded_domain(routeProxy, "localhost");
  answersRoute(AppdynoRouteTrust.class);
  seeWebViews();
}
