# Network capture: read, mock, throttle, hold and replay requests

[Türkçe](network.tr.md)

Every action of `capture_network`: what a list and a single request show, and the rules that answer, fail or delay one.

New to it? The guide [Network debugging](../guides/network.md) shows the usual path in five minutes. This page has every action:

| `action`   | what it does                                                              |
| ---------- | ------------------------------------------------------------------------- |
| `paths`    | says which ways of capturing this device has, the best for your app first |
| `start`    | starts a capture. Only requests made after it are listed                  |
| `read`     | lists the requests, or gives one whole. With `har` it reads a file        |
| `check`    | waits for a request that fits, and fails if none comes                    |
| `mock`     | sets rules that answer, change, fail or delay a request                   |
| `throttle` | slows the app's requests, or loses some                                   |
| `release`  | lets go of a request a rule holds                                         |
| `send`     | sends a request again from this Mac                                       |
| `stop`     | ends the capture, with its rules and its throttle                         |

## Network on a simulator

On a simulator the capture works through a probe inside the app, which `start` restarts. Android and an iPhone have other ways, and each sees something else: [Where a capture sees requests](network-sources.md).

### Starting a capture

With no `via`, `start` takes the best way for the app named, selected or in front. Its answer says which, why, and what it did to the app:

```text
capturing by probe, as com.example.app is a debug build: it was restarted with it
```

1. A Flutter app that runs in a debug or profile build is captured by `dart`. Nothing restarts.
2. Any other debug build on Android 14 or later, and any app on a simulator, by `probe`. The app restarts.
3. An iPhone's app by `trace`. The app restarts.
4. Any other app on an emulator by `proxy`. That changes the emulator's proxy setting, and `stop` puts it back.

On a phone `start` never changes the proxy unless you give `via: proxy`: it is refused, with what to do. The same goes for an emulator that has a proxy of yours.

A capture by `probe` or `dart` keeps headers and text bodies, each to 4 MB; `bodies: false` keeps none. The proxy, which sees every app, and a trace keep them with `bodies: true`; one that runs by `probe` or the proxy takes that too, and keeps them from then on. A capture has 20 MB for long request bodies and 40 MB for long responses; past that, each is kept to 64 kB. They stay in a folder only your user can read, and are deleted at `stop`. Without them you get the address, the status, the time and the size. An agent gets a picture's type and size, never its pixels.

### Reading requests

A `read` with nothing else is a summary: requests with no answer, a 4xx or a 5xx first, then each host with its paths, and repeats in one line with their count and median time. Narrow it to get a line for each request:

| input              | what it keeps                                              |
| ------------------ | ---------------------------------------------------------- |
| `contains`         | addresses with these words                                 |
| `method`, `status` | `POST`; `404`, `4xx`, `problem`, `failed`                  |
| `has`              | a text or a JSON value in the headers, bodies and messages |
| `after`            | what started after this id. Every answer gives the last id |
| `ids`              | only these                                                 |

`problem` is all that went wrong, as the Mac app's **Problems** counts it: a 4xx, a 5xx, no answer, or errors in a GraphQL answer, which only a capture that keeps bodies can tell. What a rule or the throttle did is no problem. `failed` is narrower: no answer came.

A request that has not ended stands after the list, as `in flight`. A GraphQL operation has its own line, by its name: `POST /graphql · GetCart ×3 200 median 84 ms (ids 4 to 19)`.

### Look inside: `has`

| `has`                           | where it looks                                         |
| ------------------------------- | ------------------------------------------------------ |
| `Grace`                         | any text, in headers, bodies and messages, in any case |
| `user.name=Grace`               | a value by its path in a JSON body                     |
| `response: error.code=sold_out` | the answer's body alone. `request:` is the request's   |
| `header: X-Trace-Id=abc`        | the headers alone                                      |

It needs a capture that keeps bodies. Each line says where the words were, as `[in its response headers]`. A header given several values has each of them. A value that answers hide is not found in a header.

### WebSockets and event streams

A WebSocket or a stream of server-sent events has one line, with its messages counted: `GET wss://live.example.com/orders open 720 s, 340 in, 2 out, last message 4 min ago`. `read` with its `id` gives the last 10 messages, `limit` up to 50, and `contains` those with a text.

### Protobuf and gRPC-Web

A protobuf body is shown by field number, as no schema is read: `1:"abc" 2{1:5} 3:<0a1b>`. A simulator's probe gives only its size, and gRPC over HTTP/2 is not read this way.

### One request, one value, two requests

| `read` with   | what it gives                                                               |
| ------------- | --------------------------------------------------------------------------- |
| `id`          | one request whole: its headers, its bodies, and how long each phase took    |
| `id`, `path`  | one value of the answer's body. `request:` before the path is the request's |
| `id`, `shape` | the keys and types of the body, with no values                              |
| `id`, `diff`  | what differs from another request                                           |

An id the capture does not have is refused with `NOT_FOUND`.

### A HAR file

`read` and `check` with `har` read a file a browser, a proxy app or appdyno saved, with no device. A request's id is its place in the file, from 0. A file cut short is read as far as it goes, and the answer says so.

`save` with `read` or `stop` writes HAR 1.2, with secrets hidden. A name with no folder goes to `appdyno-network/`. A body that is not text is left out, and counted.

### What is hidden

Every answer, every HAR it saves and the Mac app's Network pane hide:

- by name: `Authorization`, `Cookie` and `Set-Cookie`, and a header or field whose name ends in a word for a credential, as `access_token`, `X-Api-Key` or `client_secret`, or has one in brackets, as `user[password]`, and the text of an element of XML with such a name. In a JSON body all that such a field holds is hidden, an object or a list too, and in JSON that a text of the body holds. In a form sent in parts (`multipart/form-data`) it is the whole value of such a field, and JSON that a query or a form's field holds percent-encoded is read as the server reads it; a value encoded more than four times, or past the first 2 MB of them in one body, is hidden whole
- by value, whatever its name: a `Bearer` token, a JWT, a payment card's number and an e-mail address

An order's number, a timestamp and a phone number stay. The rules by value hold for a network capture alone: `read_logs` and `read_screen` still show an e-mail address.

### Hide more names

List the headers and fields of your own API in `.appdyno/redact` at the top of your project, one name a line:

```
# what the API calls a person by
X-User
device_id   # the phone's
```

A name is matched whole, in any case: `x-user` is not `x-user-agent`. The file is read as the server starts, so restart it after a change.

### See the real values

Only a person can, in the Mac app: Show Real Values, or Copy as cURL, fetch, URLSession, Kotlin or Python with Real Values.

### Mock rules

A rule is one line: which request, then what happens to it.

```text
api.example.com/v1/pay method=POST status=402 body={"code":"CARD_DECLINED"}
```

Which request:

| word                         | what it takes                                                |
| ---------------------------- | ------------------------------------------------------------ |
| `host/path`                  | an address, with `*` for any part. `regex=` matches the path |
| `method=`, `query=`          | a method, a query                                            |
| `has=`, `when="Name: value"` | what its body holds, a header it has                         |
| `op=GetCart`                 | a GraphQL operation, by its name                             |

What happens:

| word                                   | what it does                                                  |
| -------------------------------------- | ------------------------------------------------------------- |
| `status=`, `type=`, `header=`, `body=` | answers with this. `body=@file` reads a file                  |
| `set=`                                 | lets it go, and changes the real answer                       |
| `fail=`                                | `offline`, `timeout`, `reset`, `dns`, `tls`, `stall` or `cut` |
| `to=`                                  | sends it to a host on this Mac or its network                 |
| `hold`, `hold=answer`                  | stops it until you let it go                                  |
| `delayMs=`                             | waits first. It goes with any of these, or alone              |
| `times=`                               | how many requests it takes. After them it is spent            |
| `off`                                  | keeps the rule, switched off                                  |

`rules` replaces the list, `add` adds to it, and `[]` clears it. With neither, `mock` lists the rules, each with its id and what it took: `rule 2fe178: "api.example.com/pay" status=503 (2 taken)`. `unmatched: fail` fails every request no rule takes.

### Change the real answer: `set=`

| `set=`                         | what it changes                                |
| ------------------------------ | ---------------------------------------------- |
| `set="data.user.plan=premium"` | a value of the answer's JSON body, by its path |
| `set="Name: value"`            | a header of the answer                         |
| `set="request Name: value"`    | a header the request is sent with              |

A rule may have several. It takes no `body=`, `type=`, `fail=` or `to=` beside them, while `status=` and `header=` change the real answer's. What cannot be changed goes as it came, and its line says why: `[changed by a rule; not set: its body is not JSON]`. An answer over 4 MB, a WebSocket and a stream are among those.

### Change or switch off one rule

Give `rule` its id, and `rules` one line or several: they take its place. The same line with `off` switches it off, and `rules: []` takes it out.

### Rules from a capture

`from` makes rules out of what was captured: a request by its id, every answer of a `.har`, or a `.rules` file. Credentials in them stay hidden. A request that got different answers in turn gives them in that order. [A run's network, recorded and replayed](flow-network.md#a-runs-network-recorded-and-replayed) has the whole path.

### Throttle

| `throttle`                                                  | what it does                                                 |
| ----------------------------------------------------------- | ------------------------------------------------------------ |
| `slow`, `gsm`, `gprs`, `edge`, `umts`, `3g`, `hsdpa`, `lte` | that network's speed and delay                               |
| a number                                                    | that many bytes a second down                                |
| `delayMs= down= up= loss=`                                  | your own mix                                                 |
| `lossy`                                                     | waits 50 to 500 ms before each request, and loses one in ten |
| `flaky`                                                     | full speed, and loses one in five                            |
| `offline`                                                   | no network                                                   |
| `full`                                                      | ends it                                                      |

A lost request is reset, as a dropped connection is. Which ones are lost is drawn anew each time, so two runs differ. For the whole device, use `set_device` `network`: [A slow network](device-settings.md#a-slow-network).

### What mock and throttle reach

Both start a probe capture if none runs, which restarts the app, and both end with `stop`. They reach the app's own requests, and not background sessions or Network.framework. While the probe is in, the app's own check of a server's certificate (pinning) is not asked.

### The requests an action began

While a probe's capture runs, every action's answer names the requests it began, and the problems among them:

```text
requests: ids 41–43; 1 problem: POST api.example.com/v1/pay 500 (id 42)
requests: ids 41–44; GET /v1/cart ×3
network: POST api.example.com/v1/pay 500 (id 44, before this action)
```

The second line shows an action that made the same request three times. The third is a failure of an earlier action that came late. A request the app repeats at regular intervals is no action's, nor is one begun more than ten seconds after an action ended.

`strict: true`, with `start`, `mock` or `throttle`, makes the action itself fail, `CHECK_FAILED`, when one of its requests got a 5xx or no answer, unless a rule made it so.

A capture through appdyno's proxy names no requests on an action, as it carries every app's. If the capture cannot be read, the answer says so: it is never taken for no requests.

### An action waits for the app's requests

While a capture by the probe or the proxy runs, an action also waits for the requests it began, up to 5 s, so that its answer shows what came back:

```text
network: waited 1.4 s for the app's requests: GET api.example.com/v1/items
network: still in flight past 5 s, not waited for: …
```

A WebSocket, an event stream and a request a rule holds are not waited for. `read: none` skips the wait.

### Waiting for a request

`check` waits up to `timeoutMs`, 5 s unless given, for a finished request that fits `contains`, `method`, `status` and `has`.

| you want to know that     | give `check`                          |
| ------------------------- | ------------------------------------- |
| a request came            | `contains`, `method`, `status`, `has` |
| it came after your action | `after` with the last id you saw      |
| none came                 | `absent: true`                        |
| exactly two came          | `count: 2`                            |

A miss is `CHECK_FAILED`, with the nearest request and what differed. `absent` and `count` watch for the whole wait, so give them a short one.

`absent` and `count` also fail where the capture may have missed one: the app was started again without the probe, or a host was read by its name only and the address asked for may be one of its. The whole address, `https://api.example.com/v1/pay`, leaves every other host out. `packets` and `bytes` list no requests, so a check of them is refused.

### Holding a request

A rule with `hold` stops a request before it goes, and `hold=answer` stops its answer before the app has it. It holds for 30 s, or `holdMs=` up to 600,000, and then lets it go as it was. `read` lists what is held, with the seconds left.

`release` with the request's `id` lets it go. `edit` changes it first:

| `edit`                                            | what it changes                           |
| ------------------------------------------------- | ----------------------------------------- |
| `method=PUT`, `path=/v2/pay?try=2`, `query=try=2` | the request, on its own host              |
| `status=503`                                      | an answer                                 |
| `body=text`, `body=@file`                         | the whole body                            |
| `data.amount=7`                                   | one value of a JSON body                  |
| `"Name: value"`, `"Name:"`                        | sets a header, takes one out              |
| `fail=timeout`                                    | fails it, with a word of a rule's `fail=` |

Credentials go as the app sent them, without the agent seeing them. A WebSocket, an event stream and an answer over 4 MB cannot be held.

### Sending a request again

`send` with a request's `id` sends it again from this Mac, not from the device, with the headers, body and credentials the capture kept. `edit` changes it as it does a held one. It needs a capture that keeps bodies. The new request has its own row: `sent again from this Mac, not the device: 12 POST https://api.example.com/v1/cart 201 140 ms 52 B [sent again from this Mac, of request 4]`. The rules and the throttle do not touch it.

With no `id`, `send` makes a new one from `edit` alone: `["url=https://api.example.com/v2/cart", "X-Debug: 1"]`. Its host has to be one the app has called in this capture, or one `--allow-urls` names. Any other is refused with `POLICY_DENIED`.

It goes at once, and anything but GET, HEAD and OPTIONS may place an order twice. With `--ask` such a request asks the person first, but to an address `--allow-urls` names, and `--locked` refuses it.

### Rules by body and header, and from a capture

`op=GetCart` in a rule takes one GraphQL operation, `has=` a value in the request's body, and `when="Name: value"` a header, with `*` in the value. So one address can answer each operation in its own way.

### One value, a shape, a diff

`diff` names a header that always differs, as `Date`, without counting it. Two values that read alike but differ in type say so: `response.n: "2" → 2 (string → number)`.
