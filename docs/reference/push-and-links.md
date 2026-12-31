# Push notifications, deep links and system alerts

[Türkçe](push-and-links.tr.md)

Which kinds of push each device takes, how a link is opened and checked, and how a system alert is answered.

## Push notifications

![A real run: an MCP client lists the links a test app opens on an iPhone simulator in the hub, opens its deep link, sends it a push its own code shows, then another one onto the home screen, with each call's real time and first line of answer below](../images/push-and-link.webp)

<p align="center"><sub>A real run on a simulator, through MCP, with the times it took on a busy Mac.</sub></p>

Send one with a title and a body:

```sh
appdyno send-push --type alert --title "Order 42 shipped" --body "Arriving today"
```

`send_push` sends it to the selected app and answers with the screen after it. The words come from fields (`title`, `body`, `image`, `data`), or from `payload`, the platform's own JSON: APNs' on iOS, an FCM message on Android. Both together are refused.

Not sure what a device takes? Call it with no type and nothing else. The answer lists each type, the route it goes by, its fields and a template, or why it cannot go.

### Which device takes which push

| type            | Android                                | simulator                     | iPhone                        |
| --------------- | -------------------------------------- | ----------------------------- | ----------------------------- |
| `alert`         | yes, with Firebase Messaging           | yes                           | with APNs set up              |
| `rich`          | yes, its image by a link               | with APNs set up              | with APNs set up              |
| `background`    | yes, as data alone                     | with APNs set up              | with APNs set up              |
| `live_activity` | as data, for the app's own Live Update | with APNs set up              | with APNs set up              |
| `voip`          | no, an iOS push                        | with APNs set up              | with APNs set up              |
| `widgets`       | no, an iOS push                        | with APNs set up, from iOS 26 | with APNs set up, from iOS 26 |
| `tapped`        | yes, on any build                      | no                            | no, only by a person's tap    |

A type that cannot go is refused with why, and the hint names those that can.

`tapped` shows nothing. It opens the app the way a tapped notification does, with the data as extras of the intent, as [Firebase documents](https://firebase.google.com/docs/cloud-messaging/android/receive).

### What reaches the app's code on a simulator

The answer says what reached the app's code. In front, the code gets the push. In the background or not running, the push is shown, and the code gets it when the banner is tapped. If the app was never allowed notifications, none is shown, and the refusal says how to allow them.

### FCM's own message on Android, with no project or key

An Android app with Firebase Messaging takes these pushes with no Firebase project and no key. `send_push` hands the app the message Google Play services would hand it, and the Firebase SDK does the rest: a data message goes to `onMessageReceived`, and a notification is drawn under the app's own name while the app is not in front.

This needs a debuggable build, or a device whose adb runs as root, as most emulators' does. A release build on a phone needs FCM set up. An app with no Firebase Messaging takes `tapped` alone.

Google's servers carry nothing here, so their delays, a TTL and a token's validity are not tested. `from` reads `appdyno`, so an app that checks it for its sender ID turns the message down.

An inbox, messaging or media style is drawn by the app from its data: send it a `background` push.

### Push to a phone and a simulator, by Apple and Google

A person sets the credentials up once, at a terminal of this Mac:

```sh
appdyno push setup apns   # the .p8 key, its key ID, the team ID
appdyno push setup fcm    # a Firebase service account's JSON file
```

They stay on this Mac, readable by your user alone. `--forget` deletes them. An agent is told only whether one is set.

Then your app has to print its token to its log, so that appdyno can read it there. Print it with `os_log` marked public on iOS, and from `getToken` or `onNewToken` on Android. A line that names an activity, VoIP or a widget gives that kind of token. A person can also type a token in the window's Push pane.

| what        | limit                                                                                                             |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| size        | 4 KB, and 5 KB for VoIP                                                                                           |
| rate        | 10 pushes a minute to a device                                                                                    |
| environment | the sandbox. Production only for a distribution build that appdyno installed, and only if you allowed it at setup |
| iPhone      | on its cable. If the token is not in the log yet, the app is relaunched once, and the answer says so              |

A refusal has Apple's or Google's reason in words, as `BadDeviceToken`. No answer or log holds a key or a token.

No push has gone through Apple's or Google's servers in testing yet. The requests are tested against recorded ones, and the sending to Apple against a local server: [How the tools were tested](tools-tested.md#push-notifications).

## Links

```sh
appdyno open-link --url "shop://orders/42"
appdyno open-link --links dev.example.shop
```

`open_link` opens a deep link, a universal link or an App Link in the selected app, and answers with the screen it led to. `links` lists what an installed app opens: its URL schemes and domains on a simulator, and each filter and App Link domain on Android, with how Android verified it. An iPhone's installed app cannot be read for them.

| input           | what it does                                                                                |
| --------------- | ------------------------------------------------------------------------------------------- |
| `restart: true` | ends the app first, so that the link starts it cold, as a notification would                |
| `verify: true`  | on Android, has the device check the app's App Links again, for up to 20 s, then lists them |

### Which app gets the link

| device    | the selected app | a web link the app does not open  |
| --------- | ---------------- | --------------------------------- |
| simulator | gets the link    | Safari                            |
| iPhone    | gets the link    | Safari, only with no app selected |
| Android   | gets the link    | a browser, and the answer says so |

Under `--allow-apps`, a link goes only to an app on the list. On an iPhone with no app selected, a link that is no web link is refused.

On Android, a link equal to the one that started the app only brings the app to the front. The answer says so, and `restart: true` sends it to a fresh start.

### When a link has opened

| the answer says | what it means                                                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------- |
| `opened`        | the app shows the screen the link led to                                                                |
| `sent`          | the link went out, and no change was seen, or an alert is still open. It may never have reached the app |

A simulator asks "Open in …?" the first time an app's scheme is opened. `open_link` answers that by itself for the selected app, or for the app that holds the link's scheme where another is selected or none, and says so. Any other prompt is left for `answer_alert`. With `read: none` nothing is read after the link, and the answer says `opened`.

## System alerts

Every answer that reads the screen names a system alert over it, such as a permission prompt or an app's crash dialog, with its words and buttons. Answer it with:

```sh
appdyno answer-alert --answer allow
```

`answer` is `allow` or `deny`, in any language, or a button's own label. `allow` takes the least that grants: once, else while using the app, else allow. A button that only opens a picker is passed over; name it by its label to press it.

With no alert open it is refused `NOT_FOUND`. A label that several buttons match is `AMBIGUOUS`.

While an alert stands over the app, a touch under it, typing and keys are refused with `NOT_FOUND`, naming the alert. Nothing answers an alert by itself.

## Settings pages

`open_link` `settings` opens the Settings app, at a page or at an app's own page. A page this device does not have is refused, with those it has.

Under `--allow-apps` this needs Settings' own id on the list, `com.apple.Preferences` on iOS and `com.android.settings` on Android, as a person can go anywhere from there. Otherwise it is refused with `POLICY_DENIED`. A link that opens Settings, such as `App-prefs:`, is held to the same.
