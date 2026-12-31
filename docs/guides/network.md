# Network debugging: find a failed request, compare it, mock its answer

[Türkçe](network.tr.md)

Catch the requests an iOS or Android app makes, find the one that failed, see what differs from one that worked, and answer it yourself.

## Try it now, with no device

This repository holds [a sample capture](../../packages/testing/src/fixtures/shop.har) of a shop whose checkout failed twice and then worked. Download it as `shop.har`, and list its checkouts:

```sh
appdyno capture-network read --har shop.har --contains checkout
```

```text
3 of 3 that match, of 16 from shop.har; last id 9
bodies: 3 of 3 in the file; read with har and id gives one request whole
7 POST https://api.shop.test/v1/checkout 401 96 ms 55 B
8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B
9 POST https://api.shop.test/v1/checkout 201 96 ms 34 B
```

The first number of a line is the request's id. Compare the one that failed with the one that worked:

```sh
appdyno capture-network read --har shop.har --id 8 --diff 9
```

```text
8 POST https://api.shop.test/v1/checkout 500 2367 ms 75 B
9 → 8: 7 differ
status: 201 → 500
request.attempt: 3 → 2
response.orderId: "test-42" → none
response.amount: 380 → none
response.code: none → "CARD_DECLINED_DEMO"
response.message: none → "Ödeme başarısız. Tekrar dene."
request header X-Fixture: fx-10 → fx-09
1 header that always differs: X-Request-Id
```

A HAR file from a browser or a proxy app works the same way.

## Capture your own app

Ask your agent:

> Capture the network of com.example.app with bodies, go through checkout, and show me what failed.

It calls `capture_network`:

```json
{ "action": "start", "app": "com.example.app", "bodies": true }
```

A capture lists only what comes after it starts. It takes the best way for your app, and the answer says which. To take another, give it as `via`:

| your app runs on                         | `via`   | what you get                                                                 |
| ---------------------------------------- | ------- | ---------------------------------------------------------------------------- |
| an iOS simulator                         | `probe` | every URLSession request, whole. The app restarts                            |
| Android 14 or later, a debuggable build  | `probe` | the requests of `HttpURLConnection` and OkHttp, whole. The app restarts      |
| any other Android app                    | `proxy` | HTTP whole, and HTTPS whole only where the app trusts appdyno's certificate  |
| an iPhone, an app signed for development | `trace` | requests, listed when the capture stops. No mocks                            |
| a Flutter debug or profile build         | `dart`  | `dart:io` requests, whole. No mocks. See [Testing a Flutter app](flutter.md) |

`paths` says which of these your device has, the best for your app first, and why another is refused:

```sh
appdyno capture-network paths
```

On Android the probe and the proxy live in the server's process. Start them from your agent, the Mac app or a flow: a terminal command would end them with itself, and is refused.

## Find the request that failed

While the capture runs, each action names the requests it began, and the problems among them:

```text
requests: ids 41–43; 1 problem: POST api.example.com/v1/pay 500 (id 42)
```

Read more with `read`:

| you want                  | give `read`                              |
| ------------------------- | ---------------------------------------- |
| all that went wrong       | `status: "problem"`, or `"4xx"`, `"500"` |
| one endpoint              | `contains: "checkout"`                   |
| what holds a value        | `has: "user.name=Grace"`, or any text    |
| one request whole         | `id: 42`                                 |
| what differs from another | `id: 42, diff: 41`                       |
| what came since           | `after: 43`                              |

Tokens, cookies, card numbers and e-mail addresses are hidden in every answer. [What is hidden](../reference/network.md#what-is-hidden) has the rules, and how to add names of your own.

## Mock the answer

A rule says which request, then what it gets. Ask your agent to answer the checkout with a decline, or call it:

```json
{
  "action": "mock",
  "rules": ["api.example.com/v1/pay method=POST status=402 body={\"code\":\"CARD_DECLINED\"}"]
}
```

Then go through checkout again, and see what the app shows. More rules:

| the rule                                        | what it does                                               |
| ----------------------------------------------- | ---------------------------------------------------------- |
| `api.example.com/v1/me status=500`              | answers with an error                                      |
| `api.example.com/v1/me fail=offline`            | fails as with no network                                   |
| `api.example.com/v1/me delayMs=3000`            | waits 3 s, then goes to the server                         |
| `api.example.com/v1/me set="user.plan=premium"` | sends it, and changes one value of the real answer         |
| `api.example.com/v1/pay hold`                   | holds it until you or your agent lets it go, edited or not |
| `*.example.com to=http://127.0.0.1:8080`        | sends it to a server on your Mac                           |

New rules replace the old list. `add` keeps it, and an empty list clears it. `stop` ends the rules with the capture. [Mock rules](../reference/network.md#mock-rules) has every word of a rule.

To try many failures at once, see [Break an app's network on purpose](network-faults.md).

## Send a request again

`send` with an id repeats a request from your Mac, with its credentials, changed as you say:

```json
{ "action": "send", "id": 42, "edit": ["body={\"amount\":10}"] }
```

It goes at once, also by a method that may change something on the server, as a POST. Start the server with `--ask` to be asked first.

## Keep what you found

Save the capture as a HAR file when you stop. Credentials are hidden in it:

```json
{ "action": "stop", "save": "checkout.har" }
```

To check the same requests on every pull request, put them in a [flow](flows.md):

```text
network strict
launch
tap text="Place order"
request "/v1/checkout" method=POST status=2xx
```

`network strict` fails a step when a request behind it breaks, though the screen looks right.

## In the Mac app

Open the Network pane beside the device and choose Start. It lists requests as they come, compares two you pick, and makes a rule of any of them. ⌘O opens a HAR file, with no device at all. [The Network window](../reference/network-window.md) has the rest.

## What it does not see

- A web view, Network.framework or a background session on a simulator, but a web view's requests where the app or the simulator accepts appdyno's certificate.
- HTTPS of an Android app that pins its certificate, or of a release build that does not trust yours: you see the host, the time and the bytes.
- On a simulator, pinning is not checked while the probe is in, so a server your app would refuse is let through.

[Network on a simulator](../reference/network.md#network-on-a-simulator) and the sections after it have each way's limits.
