// What Help says of each word in the hub, of its keys and of what goes wrong: a list to read, kept apart from how it
// is laid out.
#import "HubHelpParts.h"
#import "Words.h"

NSArray<NSArray<NSString *> *> *MVHelpMeanings(void) {
  return @[
    @[MVWord(@"Performance"), MVWord(@"How the screen moves, what the app in front uses, and what was measured on this device before.")],
    @[MVWord(@"Network"), MVWord(@"The app's requests, by the way this device has to see them, or what a person needs where it has none.")],
    @[MVWord(@"Logs"), MVWord(@"The log of the app in front as it comes, and its crash reports. It reads only while it shows.")],
    @[MVWord(@"Accessibility"), MVWord(@"What an audit finds on the screen shown: failures first, then what a person must check, and what was not tested. One chosen is marked on the device's picture.")],
    @[MVWord(@"Views"), MVWord(@"The app's own views in 3D, and what places the one chosen.")],
    @[MVWord(@"Settings"), MVWord(@"Sets the device's conditions, such as dark mode, text size, its network and where it is, and puts them back when the device leaves the window.")],
    @[MVWord(@"Apps"), MVWord(@"Lists, launches, quits and removes the apps on the device.")],
    @[MVWord(@"Flow Recording"), MVWord(@"Records what you do on the device as steps that an AI client or a test can run again.")],
    @[MVWord(@"AI Client"), MVWord(@"What an AI client did on this device, as runs of work that open to each step.")],
    @[MVWord(@"Link"), MVWord(@"Opens a link on the device, a web link, a universal link or an app's own scheme, and lists the links an app takes.")],
    @[MVWord(@"Push"), MVWord(@"Sends the app a push of each kind the device takes.")],
    @[MVWord(@"Frame rate"), MVWord(@"New pictures the device sends each second. A still screen sends none, and that is no fault.")],
    @[MVWord(@"CPU"), MVWord(@"What the app in front uses of the device's processor, read with a stream running, which costs the device too.")],
    @[MVWord(@"Memory"), MVWord(@"What the app in front holds on the device.")],
    @[MVWord(@"Cold launch"), MVWord(@"The time from a closed app to its first screen: the middle of several runs.")],
    @[MVWord(@"Jank"), MVWord(@"The share of frames that came late while scrolling.")],
    @[MVWord(@"Frozen"), MVWord(@"Frames that held the screen for 700 ms or longer.")],
    @[MVWord(@"Regression"), MVWord(@"A change appdyno is sure of: enough samples, and more than the runs before it moved.")],
    @[MVWord(@"could not judge"), MVWord(@"There was not enough to call it: too few samples, a measure under load, or two builds of different kinds. It is neither a pass nor a regression, so measure again.")],
    @[MVWord(@"noisy"), MVWord(@"The Mac or the device was too busy or too hot while it measured. The run says nothing of your app, and it does not become a baseline.")],
    @[MVWord(@"mirrored"), MVWord(@"A stream, a recording or a timeline ran during the measure. An encoder at work on the device can move the number, so appdyno does not judge that run.")],
    @[MVWord(@"modelled"), MVWord(@"An estimate from CPU time and bytes, for a device with no energy reading of its own. It tells runs on one device apart, and is no real figure.")],
  ];
}

NSArray<NSArray<NSString *> *> *MVHelpKeys(void) {
  return @[
    @[MVWord(@"⌘1 to ⌘8"), MVWord(@"Chooses one of the first eight devices in the sidebar, from any of the app's windows.")],
    @[@"⌥⌘F", MVWord(@"Edit › Search Devices. Return chooses the first one found.")],
    @[@"⌘O", MVWord(@"File › Open…: a run's report, a HAR file or a flow.")],
    @[@"⌃⇥  ⌃⇧⇥", MVWord(@"Leaves the device's screen for the window's next part, or the one before. ⇥ alone goes to the device while it has the keyboard.")],
  ];
}

NSArray<NSArray<NSString *> *> *MVHelpFailures(void) {
  return @[
    @[MVWord(@"The client lists no tools, and shows no error"), MVWord(@"Restart it: most read their list once. Then look in its log, and run Doctor.")],
    @[MVWord(@"no connected device this server may drive"), MVWord(@"adb or Xcode does not see one, or the server was started with a list of allowed devices that leaves it out.")],
    @[MVWord(@"more than one device"), MVWord(@"Ask your client to use the device you mean.")],
    @[MVWord(@"The client says another program is using the device"), MVWord(@"Another program drives that device. Stop it, then try again.")],
    @[MVWord(@"A first call on iOS fails or times out"), MVWord(@"appdyno's helper app is still being built and the client gave up. Run appdyno ios build in Terminal, then try again.")],
    @[MVWord(@"An app cannot find npx or adb"), MVWord(@"An app opened from the Dock has a short PATH. AI Clients tests this, and says what to change.")],
    @[MVWord(@"401 on the HTTP server"), MVWord(@"No token, or the wrong one.")],
    @[MVWord(@"409 on the HTTP server"), MVWord(@"Another client holds the server. Wait 10 minutes from its last call, or stop the server.")],
  ];
}
