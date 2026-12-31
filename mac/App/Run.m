#import "Run.h"
#import "../Viewer/Words.h"

static NSString *Command(void) {
  return [NSBundle.mainBundle.resourcePath stringByAppendingPathComponent:@"bin/appdyno"];
}

NSTask *Start(NSArray<NSString *> *words, id output, void (^ended)(NSTask *)) {
  return StartOn(NSFileHandle.fileHandleWithNullDevice, words, output, ended);
}

NSTask *StartOn(id input, NSArray<NSString *> *words, id output, void (^ended)(NSTask *)) {
  NSTask *task = [NSTask new];
  task.terminationHandler = ended;
  task.executableURL = [NSURL fileURLWithPath:Command()];
  task.arguments = words;
  task.standardInput = input;
  task.standardOutput = output;
  task.standardError = output;
  return [task launchAndReturnError:NULL] ? task : nil;
}

void Ask(NSArray<NSString *> *words, void (^done)(int code, NSString *said)) {
  NSPipe *pipe = NSPipe.pipe;
  NSTask *task = Start(words, pipe, nil);
  if (!task) return done(127, MVWord(@"Appdyno could not be started"));
  [pipe.fileHandleForWriting closeFile];
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSData *data = [pipe.fileHandleForReading readDataToEndOfFile];
    [task waitUntilExit];
    NSString *said = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding] ?: @"";
    int code = task.terminationStatus;
    dispatch_async(dispatch_get_main_queue(), ^{
      done(code, [said stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]);
    });
  });
}
