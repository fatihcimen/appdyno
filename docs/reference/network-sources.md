# Where a network capture sees requests: probe, proxy and trace

[Türkçe](network-sources.tr.md)

Which way of capturing sees which requests on a simulator, an iPhone and Android, and what each one misses.

## Which way to take

| your app                                 | `via`              | what you get                                                                                     | what changes on the device              |
| ---------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------ | --------------------------------------- |
| on a simulator                           | `probe`            | every URLSession request, whole. Mocks, holds and throttle                                       | the app restarts                        |
| Android 14 and later, a debuggable build | `probe`            | the requests of `HttpURLConnection` and OkHttp, whole. Mocks, holds and throttle                 | the app restarts                        |
| any other Android app                    | `proxy`            | HTTP whole. HTTPS whole only where the app trusts the capture's certificate, else its host alone | the device's proxy, put back at the end |
| on an iPhone, signed for development     | `trace`            | URLSession requests, listed at `stop`. No mocks                                                  | the app restarts, and ends at `stop`    |
| on an iPhone, with a proxy set by hand   | `proxy`            | as on Android                                                                                    | the phone's Wi-Fi settings, by you      |
| a Flutter debug or profile build         | `dart`             | `dart:io` requests, whole. No mocks                                                              | nothing                                 |
| any Android app                          | `bytes`, `packets` | how much it sent and received, with no requests listed                                           | nothing                                 |

`start` with no `via` takes [the best of these for the app](network.md#starting-a-capture). `capture_network` with `action` `paths` says which of these the device in use has, marks that one `best here`, and says why another is refused.

On Android the probe and the proxy run in the server's process. Start them from an agent, the Mac app or a flow: a terminal command would end them with itself, and is refused.

## Web views on a simulator

A web view's requests are made outside the app, so the probe alone cannot see them. When a server starts the capture, appdyno runs its proxy beside the probe and sends the app's web views through it.

HTTP is read whole. HTTPS is read whole in two cases:

- the app turns App Transport Security off for web content, with `NSAllowsArbitraryLoads` or `NSAllowsArbitraryLoadsInWebContent`
- the simulator trusts the capture's certificate: `set_device certificate appdyno` puts it there. Do it before the web view reaches the host

Otherwise only the host is listed.

## What a capture does not see

| not seen                                                 | where                                    |
| -------------------------------------------------------- | ---------------------------------------- |
| background sessions, Network.framework, AVPlayer's media | simulator, iPhone                        |
| gRPC over HTTP/2                                         | simulator                                |
| a client that names its own proxy, or none               | Android                                  |
| Flutter's `dart:io`                                      | the probe and the proxy. Use `via: dart` |
| a body past 4 MB                                         | everywhere. The size is still given      |

`read` ends with what the app made that the probe could not see: `not seen here: 1 web view, 1 background session`. The probe sends an app's requests through a session of its own, so HTTP/3 and the cache may behave otherwise than without it. Rules and the throttle do not reach a simulator's WebSocket.

## appdyno's network proxy

`start` with `via: proxy` runs an HTTP proxy on this Mac and points the Android device at it. The device's own setting goes back at `stop` and at the session's end. To use a proxy app of your own, give `proxy: host:port`: then `read` takes the HAR file that app exports.

It sees every app on the device that keeps the system's proxy, not only yours.

| a line says                                                             | what it means                                                                                          |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| a whole request                                                         | HTTP, or HTTPS from an app that trusts the capture's certificate                                       |
| `[host only: the app takes no certificate of the capture]`              | the app refused the certificate. Its first connection failed, and later ones pass unread               |
| "the app ended the connection after its TLS handshake, with no request" | most often a certificate pinned in the app's code. Its HTTPS to that host fails while the capture runs |

To read an app's HTTPS, let its debug build trust user certificates in its network security config, and call `set_device certificate appdyno`. A debuggable build needs neither with `via: probe`.

If the app was running already, start it again with `launch_app` `restart: true`, as the connections it had open stay outside the proxy. A rule for a host that is read by its host alone can only fail it, delay it or send it elsewhere.

### How a request fails: `fail=`

| word      | the app gets                                          |
| --------- | ----------------------------------------------------- |
| `offline` | the connection closed, with no answer                 |
| `timeout` | no answer, until it gives up                          |
| `reset`   | the connection reset                                  |
| `dns`     | a host that cannot be found. Through the proxy, a 502 |
| `tls`     | a certificate for another host                        |
| `stall`   | the status and the headers, then nothing              |
| `cut`     | half the body, then the connection closed             |

A phone's request for its own `localhost` is answered 502 while the proxy runs, so a server it reaches through `adb reverse` cannot be reached. An emulator's goes to this Mac.

If the server dies, the device keeps a proxy that is gone, and loses its network. The next session on it puts the setting back; `set_device restore` does so at once.

### An iPhone over Wi-Fi

The same proxy takes an iPhone's requests, with rules and all. Ask your agent to connect the phone, or do it yourself with the Mac app.

#### Your agent does it

The phone is one appdyno drives, on the same Wi-Fi as this Mac.

1. `capture_network` `start` `via: proxy` sets the Wi-Fi proxy in the phone's Settings.
2. `set_device` `certificate` `appdyno` installs the certificate there and trusts it.

From then until the capture stops, all of the phone's traffic goes through this Mac, HTTPS too. With `--ask` the first step asks you once, for both.

The two take about a minute. `stop`, `set_device` `restore` and the session's end put the proxy back as it was and take the certificate off. If the server died, the next session on the phone does that.

The phone's passcode, if it asks for one, is yours to type on the phone. So is the answer to any alert that comes up meanwhile. The agent stops there, and goes on when you have answered.

Where the phone's Settings is not as appdyno knows it, the answer has the server, the port, an address for the certificate and the steps. Your agent goes on with its ordinary tools, or you do. A proxy set that way is not put back by `stop`: set it back in the same place first, or the phone has no network.

#### You do it

1. In the Mac app, open the phone's Network window and choose Connect iPhone.
2. On the phone: Wi-Fi, ⓘ, Configure Proxy, Manual. Type the Server and Port the window shows, and tap Save.
3. Scan the QR beside them with the camera, and allow the download in Safari. The capture begins.
4. Settings, General, VPN & Device Management, the profile, Install.
5. Settings, General, About, Certificate Trust Settings, and turn on full trust for it.

The QR works once, for 10 minutes. The Mac takes only the paired phone's connections, and stops listening when you choose Turn Off. To undo it on the phone, set Configure Proxy to Off, tap Save, and remove the profile.

An iPhone 13 Pro Max with iOS 27.2.1 went through both ways whole, on 27 and 28 December 2026.

## The probe in an Android app

`start` with `via: probe` works on Android 14 and later, in a build that sets `android:debuggable`. It restarts the app with a probe inside, which sends that app's requests through appdyno's proxy. The device's settings and certificates and the other apps are not touched, and `stop` takes the probe out.

Start the app with `launch_app` while the capture runs. If anything else starts it, the probe is not in it, and `read` says so.

It adds 0.1 to 0.3 s to the app's start, so do not measure a launch with it.

`HttpURLConnection` and OkHttp were tried, with their WebSockets and event streams. HTTPS is read whole, but for a host the app pins or configures itself: a certificate pinned in the app's code makes that request fail, and the list says so.

## An iPhone app's requests

`start` with `via: trace` records one app with Instruments. The app has to be signed for development, as one you run from Xcode is, and is launched again. An app from the App Store is refused.

- The requests are listed at `stop`, which ends the app and takes about a minute. If the call ends with `TIMEOUT`, call `stop` again: nothing is lost.
- `read`, `check`, `mock` and `throttle` are refused while it records.
- A failed request says `failed: failure` and not why.
- With `bodies`, give `save` at `stop` to keep the headers and bodies in a HAR file.
- A recording ends by itself after 10 minutes.

## A Flutter app's requests

`start` with `via: dart` asks a Flutter debug or profile build for its own requests, on Android and on a simulator. Nothing restarts, and no certificate is needed. `read` with `id` gives a request whole, with its bodies where the capture was started with `bodies`.

- It sees `dart:io`'s `HttpClient`, and what is built on it, as `package:http` and Dio.
- It does not see a request made before the start, or in another isolate.
- It takes no `mock` and no `throttle`. On Android use the probe or the proxy for an app that goes through them.
- A release build is refused, as it has no Dart VM to ask.
