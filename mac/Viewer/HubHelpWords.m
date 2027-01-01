// What Help says of each word in the hub, of its keys and of what goes wrong: a list to read, kept apart from how it
// is laid out.
#import "HubHelpParts.h"
#import "Words.h"

NSArray<NSArray<NSString *> *> *MVHelpPanels(void) {
  return @[
    @[MVWord(@"Performance"), MVWord(@"How the screen moves, what the app in front uses, and what was measured on this device before.")],
    @[MVWord(@"Network"), MVWord(@"The app's requests as it makes them. Where this device cannot show them, it says what it needs.")],
    @[MVWord(@"Logs"), MVWord(@"The log of the app in front as it comes, and its crash reports. It reads only while it shows.")],
    @[MVWord(@"Accessibility"), MVWord(@"What an audit finds on the screen shown: failures first, then what a person must check, and what was not tested. One chosen is marked on the device's picture.")],
    @[MVWord(@"Views"), MVWord(@"The app's own views in 3D, and what places the one chosen.")],
    @[MVWord(@"Settings"), MVWord(@"Sets the device's conditions, such as dark mode, text size, its network and where it is, and puts them back when the device leaves the window.")],
    @[MVWord(@"Apps"), MVWord(@"Lists, launches, quits and removes the apps on the device.")],
    @[MVWord(@"Flow Recording"), MVWord(@"Records what you do on the device as steps that an AI client or a test can run again.")],
    @[MVWord(@"Events"), MVWord(@"Everything that happened on this device, newest first: an AI client's steps, what you did, requests, and the log's warnings and crashes. One chosen shows the screen as it was then.")],
    @[MVWord(@"Link"), MVWord(@"Opens a link on the device, a web link, a universal link or an app's own scheme, and lists the links an app takes.")],
    @[MVWord(@"Push"), MVWord(@"Sends the app a push of each kind the device takes.")],
    @[MVWord(@"Data"), MVWord(@"The app's own files, preferences and databases. A value that looks secret stays hidden until you ask for real values.")],
    @[MVWord(@"Design"), MVWord(@"The screen beside its frame in Figma, with what differs marked on both.")],
  ];
}

NSArray<NSArray<NSString *> *> *MVHelpNumbers(void) {
  return @[
    @[MVWord(@"Frame rate"), MVWord(@"New pictures the device sends each second. A still screen sends none, and that is no fault.")],
    @[MVWord(@"CPU"), MVWord(@"What the app in front uses of the device's processor, read with a stream running, which costs the device too.")],
    @[MVWord(@"Memory"), MVWord(@"What the app in front holds on the device.")],
    @[MVWord(@"Cold launch"), MVWord(@"The time from a closed app to its first screen: the middle of several runs.")],
    @[MVWord(@"Jank"), MVWord(@"The share of frames that came late while scrolling.")],
    @[MVWord(@"Frozen"), MVWord(@"Frames that held the screen for 700 ms or longer.")],
    @[MVWord(@"Regression"), MVWord(@"A change Appdyno is sure of: enough samples, and more than the runs before it moved.")],
    @[MVWord(@"could not judge"), MVWord(@"There was not enough to call it: too few samples, a measure under load, or two builds of different kinds. It is neither a pass nor a regression, so measure again.")],
    @[MVWord(@"noisy"), MVWord(@"The Mac or the device was too busy or too hot while it measured. The run says nothing of your app, and it does not become a baseline.")],
    @[MVWord(@"mirrored"), MVWord(@"A stream, a recording or a timeline ran during the measure. An encoder at work on the device can move the number, so Appdyno does not judge that run.")],
    @[MVWord(@"modelled"), MVWord(@"An estimate from CPU time and bytes, for a device with no energy reading of its own. It tells runs on one device apart, and is no real figure.")],
  ];
}

NSString *MVHelpReal(void) {
  return MVWord(@"A real device is needed for real measurement. A simulator or an emulator measures this Mac, so its numbers compare only with themselves. Real frame rates, frozen frames, hitches and energy need a phone.");
}

NSString *MVHelpApp(void) {
  return MVWord(@"Appdyno lets an AI client see and drive your iPhones, Android phones, simulators and emulators from this Mac. It taps, types, reads the screen and measures how fast your app really is, and it shows all of that here as it happens. Everything runs on this Mac, with no account and no telemetry.");
}

NSString *_Nullable MVHelpAsked(NSInteger pane, MVFilled *f) {
  switch (pane) {
    case MVPanePerf:
      return MVFormat(@"%@, scroll the list %@ and tell me how much of it was jank.", @[f.device, f.within]);
    case MVPaneFlow:
      return MVFormat(@"%@, sign in %@ and record it as a flow I can run again.", @[f.device, f.within]);
    case MVPaneApps:
      return MVFormat(@"%@, tell me which version %@ is installed.", @[f.device, f.ofApp]);
    case MVPaneActivity:
      return MVFormat(@"%@, tell me what you changed and whether it is back as it was.", @[f.device]);
    case MVPaneLogs:
      return MVFormat(@"%@, show the last errors in the log %@.", @[f.device, f.ofApp]);
    case MVPaneNetwork:
      return MVFormat(@"%@, list the requests that failed %@ and what each was answered.", @[f.device, f.within]);
    case MVPaneAccessibility:
      return MVFormat(@"%@, what is on the screen? Check it for accessibility problems and list the three worst.", @[f.device]);
    case MVPaneDevice:
      return MVFormat(@"%@, turn on dark mode and the largest text, then tell me what is cut off %@.", @[f.device, f.within]);
    case MVPaneLinks:
      return MVFormat(@"%@, list the links %@ and open the first one.", @[f.device, f.ofApp]);
    case MVPanePush:
      return MVFormat(@"%@, send a test push %@ and show me what it opens.", @[f.device, f.within]);
    case MVPaneViews:
      return MVFormat(@"%@, tell me which views make up this screen %@ and what places each.", @[f.device, f.within]);
    case MVPaneData:
      return MVFormat(@"%@, list the preferences %@. Keep secret values hidden.", @[f.device, f.ofApp]);
    default:
      return nil;
  }
}

NSArray<NSArray<NSString *> *> *MVHelpKeys(void) {
  return @[
    @[MVWord(@"⌘1 to ⌘8"), MVWord(@"Chooses one of the first eight devices in the sidebar, from any of the app's windows.")],
    @[MVWord(@"⌃⌘1 to ⌃⌘4"), MVWord(@"Goes to Network, Tests, AI Clients or Help.")],
    @[@"⌥⌘F", MVWord(@"Edit › Search Devices. Return chooses the first one found.")],
    @[@"⌘O", MVWord(@"File › Open…: a run's report or a HAR file, and with a device open a flow too.")],
    @[@"⇧⌘N", MVWord(@"Opens the device in a window of its own.")],
    @[@"⌃⌘T", MVWord(@"Takes the device over from an agent, and hands it back.")],
    @[@"⌃⇥  ⌃⇧⇥", MVWord(@"Leaves the device's screen for the window's next part, or the one before. ⇥ alone goes to the device while it has the keyboard.")],
  ];
}

NSArray<NSArray<NSString *> *> *MVHelpFailures(void) {
  return @[
    @[MVWord(@"The client lists no tools, and shows no error"), MVWord(@"Restart it: most read their list once. Then test it in AI Clients.")],
    @[MVWord(@"no connected device this server may drive"), MVWord(@"adb or Xcode does not see one, or the server was started with a list of allowed devices that leaves it out.")],
    @[MVWord(@"more than one device"), MVWord(@"Ask your client to use the device you mean.")],
    @[MVWord(@"The client says another program is using the device"), MVWord(@"Another program drives that device. Stop it, then try again.")],
    @[MVWord(@"A first call on iOS fails or times out"), MVWord(@"Appdyno's helper app is still being built, and the client did not wait. The build goes on: try again in a few minutes.")],
    @[MVWord(@"An app cannot find npx or adb"), MVWord(@"An app opened from the Dock has a short PATH. AI Clients tests this, and says what to change.")],
    @[MVWord(@"401 on the HTTP server"), MVWord(@"No token, or the wrong one.")],
    @[MVWord(@"409 on the HTTP server"), MVWord(@"Another client holds the server. Wait 10 minutes from its last call, or stop the server.")],
  ];
}

NSArray<NSArray<NSString *> *> *MVHelpUnseen(void) {
  return @[
    @[MVWord(@"Nothing is listed"), MVWord(@"Start a capture in Network, then use the app. Where the app has to be opened again, Network says so.")],
    @[MVWord(@"Only the host is shown"), MVWord(@"The app does not trust the capture's certificate, so HTTPS stays unread. On Android 14 and later a debug build needs none.")],
    @[MVWord(@"Some requests are missing"), MVWord(@"A capture does not see what iOS sends for the app, such as background downloads and video.")],
  ];
}
