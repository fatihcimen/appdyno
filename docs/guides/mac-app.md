# The Mac app: your devices in a window, your AI clients in a list

[Türkçe](mac-app.tr.md)

Install the app, add it to your AI client with one click, and drive your devices in a window beside your agent. It needs no terminal and no Node.

You need a Mac with Apple silicon and macOS 13.5 or newer. An iOS simulator or an iPhone also needs Xcode. Android needs `adb`, which step 3 fetches.

## Install it

```sh
brew install --cask fatihcimen/appdyno/appdyno
```

With no Homebrew, download `Appdyno-<version>-arm64.dmg` from the [releases](https://github.com/fatihcimen/appdyno/releases), open it, and drag Appdyno to Applications.

1. Open Appdyno. macOS asks once whether to open an app from the internet: click Open. The hub opens, and an icon stays in the menu bar with your devices and whose each one is now.
2. In the sidebar, open AI Clients and choose Add beside the client you use. It is added at once, and Undo takes it back. Restart that client, then ask it for something: the same page has requests to copy.
3. For Android with no Android Studio, open Connect a Phone in the hub and choose Accept and Get adb. It downloads Google's platform-tools, 16 MB, once you accept Google's terms, and checks them against a pinned hash.
4. Pick a device in the sidebar. Its screen opens, and you can click, type and scroll on it.

The app works without an AI client too. The welcome in the hub does the same steps on one page; Help → Welcome shows it again.

<p>
  <img src="../images/window.webp" width="40.8%" alt="An iPhone simulator's own window in its light look, with the push it just sent on the home screen: Order 42 shipped, Arriving today">
  <img src="../images/window-push.webp" width="58.2%" alt="An iPhone simulator's own window in its dark look with a test app open, and its Send panel beside it on Push: the app, the type Alert and what it is, the types a simulator takes only from Apple's servers, and a title, a body and data filled in">
</p>

<p align="center"><sub>A device's own window, light and dark. Its Send panel sends a push by <code>send_push</code>, as an agent does, with the types this device takes.</sub></p>

## Connect a phone

Open the + menu over the sidebar and choose Connect a Phone. It lists every step from the start, for an iPhone or an Android phone, then goes through them one at a time by what the phone itself says, and asks only what this phone needs.

What each phone needs is also on its own page: [an iPhone](iphone.md), [an Android phone](android-phone.md).

## See whether a client is connected

AI Clients lists every client on this Mac:

| it says                                | what it means                                                         |
| -------------------------------------- | --------------------------------------------------------------------- |
| Last call, with when                   | the client has really called a tool. Whether it runs now is not known |
| Added, restart it                      | its entry is there, and no call has come yet                          |
| Not added                              | the client is here, with no entry for appdyno                         |
| Its settings file cannot be edited     | appdyno does not touch a file it cannot read, and says why            |
| Not installed on this Mac              | no file or folder of the client is here: open it once                 |
| Runs in a browser: nothing to add here | see [Clients in a browser](clients.md#clients-in-a-browser)           |

Remove takes the entry out, and Undo puts back the entry you just changed. Only appdyno's own entry is ever changed, and [the setting that has the client run its tools without asking you](clients.md#stop-the-client-asking-before-each-tool), which Add writes with it. A backup stays beside each file.

Test finds where a connection breaks. It checks four things in turn, and says which one fails and what to do next:

1. The client's settings file names Appdyno.
2. What the entry runs starts, and lists its tools.
3. The client has called a tool.
4. A device is free for it to read.

Read Its Screen, beside that device, then has the client's own server read the screen once. It picks the device you last chose, or a running simulator or emulator nobody holds. It never picks a phone you did not choose.

If that screen cannot be read, the test fails and says why. The device may not be connected, another session may be using it, or it may be locked. The server's own step still stands, and the same button tries again.

Test tries a client from the Dock with the short `PATH` the Dock gives it. An entry that would fail there has Update beside it, which writes full paths: see [An app cannot find npx or adb](clients.md#an-app-cannot-find-npx-or-adb).

An AI may touch every app on a device and its home screen. To hold it to the app it opened, turn off **Use other apps** in **Settings › General**. If a client's entry has `--allow-apps`, that list decides and the switch does nothing. The AI can still read every screen, and your own window is not held.

An agent goes ahead with what you asked it for, and says what it did. To be asked before it loses data or runs a build, turn on **Ask me before data is lost or a build runs** there: see [Be asked first](../reference/approvals.md#be-asked-first).

## Use it from the terminal

Add to PATH, in **Settings › This Mac**, makes `appdyno` work in every terminal. It puts a link at `/usr/local/bin/appdyno`, and macOS may ask for your password.

Add to All, where more than one waits to be added, does what `appdyno install` does. Changed Lines, under a client you added, shows what was written and where.

If you move the app, your clients and the link follow it the next time you open it.

## Update it

Choose Check for Updates in the Appdyno menu. The app also looks when it opens and then once a day, and installs nothing until you click Install and Restart. To stop it looking, turn off Check for updates automatically in Settings › General.

[Updating](updating.md) says how each release is checked before it replaces your copy.

## If macOS will not open it

A release opens with a double click. A build that Apple has not notarized, such as one copied from another Mac, does not:

- macOS 15 and later: click Done, then open System Settings, Privacy & Security, scroll down, click Open Anyway and enter your password.
- macOS 13 and 14: Control-click the app, choose Open, and confirm.

macOS asks once.

## Next

- [The window and the hub](../reference/mirror.md) has every shortcut and gesture, and [the Inspector](../reference/inspector.md) every pane.
- [Without a mouse, and with VoiceOver](../reference/mirror-details.md#without-a-mouse-and-with-voiceover): what Tab reaches, and what is said.
- [Record a flow by hand](record-a-flow.md): click through your app and keep it as a test.
- [Catch a failing request](network.md) in the hub's Network pane.
- AI Clients has requests to copy for your agent, filled in with the device and app you last had in front.
