// A picture a request sent or got, on its card in the Network pane, in place of a text it has none of. A capture keeps
// a picture's bytes whole where they are 4 MB at most, for a person to see here; an agent is told its type and size.
#import "Network.h"
#import "NetworkCard.h"
#import "Place.h"
#import "Window.h"
#import "Words.h"

/// What a picture is by how its bytes begin, not by what its headers call it; nil where none of these.
static NSString *_Nullable kindOf(NSData *bytes) {
  const uint8_t *b = bytes.bytes;
  NSUInteger n = bytes.length;
  if (n >= 4 && !memcmp(b, "\x89PNG", 4)) return @"PNG";
  if (n >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) return @"JPEG";
  if (n >= 4 && !memcmp(b, "GIF8", 4)) return @"GIF";
  if (n >= 12 && !memcmp(b, "RIFF", 4) && !memcmp(b + 8, "WEBP", 4)) return @"WebP";
  if (n >= 12 && !memcmp(b + 4, "ftypavif", 8)) return @"AVIF";
  if (n >= 12 && !memcmp(b + 4, "ftyp", 4)) return @"HEIF";
  if (n >= 4 && (!memcmp(b, "II*\0", 4) || !memcmp(b, "MM\0*", 4))) return @"TIFF";
  if (n >= 2 && !memcmp(b, "BM", 2)) return @"BMP";
  if (n >= 4 && !memcmp(b, "\0\0\1\0", 4)) return @"ICO";
  return nil;
}

/// A picture past this many bytes is decoded off the main thread: a photo takes a tenth of a second and more.
static const NSUInteger kDecodedHere = 32 * 1024;

@implementation MVBodyPicture {
  NSString *_shown;
  NSString *_said;
  NSUInteger _asked;
  BOOL _draws;
}

/// Read once for each picture: the list is read again every few seconds, and the same bytes are drawn already.
- (BOOL)showBase64:(NSString *)base64 {
  if ([base64 isEqual:_shown]) return _draws;
  _shown = [base64 copy];
  NSData *bytes = [[NSData alloc] initWithBase64EncodedString:base64 options:0];
  CGSize pixels = bytes ? MVPictureSize(bytes) : CGSizeZero, screen = NSScreen.mainScreen.frame.size;
  // few bytes may hold many megabytes of pixels: it is decoded as large as the well can draw it, which in a
  // request's own window is as large as the screen
  NSSize fits = screen.width > 0 ? screen : NSMakeSize(1600, 1200);
  self.accessibilityLabel = MVWord(@"The picture it holds");
  NSUInteger asked = ++_asked;
  self.image = nil;
  _draws = pixels.width > 0 && pixels.height > 0;
  if (_draws && bytes.length <= kDecodedHere) {
    self.image = MVPictureFitting(bytes, fits, NULL);
    _draws = self.image != nil;
  } else if (_draws) {
    __weak MVBodyPicture *weak = self;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      NSImage *image = MVPictureFitting(bytes, fits, NULL);
      dispatch_async(dispatch_get_main_queue(), ^{
        MVBodyPicture *picture = weak;
        if (picture && picture->_asked == asked) picture.image = image;
      });
    });
  }
  _said = _draws ? [NSString stringWithFormat:@"%@ · %.0f × %.0f", kindOf(bytes) ?: MVWord(@"Picture"), pixels.width, pixels.height] : @"";
  return _draws;
}

- (NSString *)said {
  return _said ?: @"";
}

@end

NSString *_Nullable MVNetworkPictureNotKept(id headers, double size) {
  for (NSDictionary *header in [headers isKindOfClass:NSArray.class] ? headers : @[])
    if ([header isKindOfClass:NSDictionary.class] && [[header[@"name"] description] caseInsensitiveCompare:@"Content-Type"] == NSOrderedSame && [[header[@"value"] description].lowercaseString hasPrefix:@"image/"]) return MVFormat(@"A picture of %@, not kept whole: one of 4 MB or less is kept to be shown here", @[MVNetworkSize(size)]);
  return nil;
}
