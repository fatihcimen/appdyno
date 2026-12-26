# Break an app's network on purpose: errors, timeouts, no connection

[Türkçe](network-faults.tr.md)

See what your iOS or Android app does when its server fails: one request at a time, a slow connection, or every endpoint in turn.

The rules go into the app by appdyno's network probe: an app on an iOS simulator, or a debuggable build on Android 14 or later. For any other Android app, `capture_network` `start` with `via: proxy` takes the same rules, and for HTTPS the app must trust appdyno's certificate: [Network debugging](network.md) says which way fits yours.

## Break one request

Ask your agent:

> Make POST /v1/pay time out once, press Place order, and tell me what the app shows.

Or write it in a flow, before `launch`, as the first rule restarts the app:

```text
app com.example.app
mock api.example.com/v1/pay method=POST fail=timeout times=1
launch
tap text="Place order"
assert text="Try again" timeoutMs=15000
```

`times=1` lets the second try through, so this flow holds your app's retry. The other ways to fail:

| `fail=`   | what the app sees           |
| --------- | --------------------------- |
| `offline` | no network                  |
| `timeout` | no answer                   |
| `reset`   | the connection is dropped   |
| `dns`     | the host is not found       |
| `tls`     | the secure connection fails |
| `stall`   | headers, then nothing       |
| `cut`     | half of the body            |

For an error from the server, answer with a status: `status=503 body="{}"`.

## Slow everything down

```text
network throttle 3g
launch
```

Other names are `slow`, `edge`, `lte`, `offline`, `lossy` (one request in ten is lost) and `flaky` (one in five). The throttle ends with the flow's file. An agent sets the same with `capture_network` `throttle`.

## Try every endpoint

`--faults` takes a flow that passes, sees which endpoints it calls, and runs it again with each one broken in four ways: a 500, no network, a timeout and a cut JSON body.

```sh
appdyno test flows/list.flow --faults
```

```text
faults: 8 goes on 1 file, 4 broken
  list.flow  GET api.example.com/v1/items  500      handled at step 6: Couldn't load the list. Try again
  list.flow  GET api.example.com/v1/promo  500      CRASH at step 7, emulator-5554/list.flow_500_GET_api.example.com_v1_promo/screen.jpg
```

| the go is      | because                                                  | fails the run |
| -------------- | -------------------------------------------------------- | ------------- |
| handled        | the screen shows an error, an alert or a retry           | no            |
| crash          | the app died                                             | yes           |
| stuck          | the screen never came to rest                            | yes           |
| blank          | the screen lists nothing                                 | yes           |
| unchanged      | nothing on the screen says that anything went wrong      | yes           |
| no error shown | the flow failed, and no known word of an error was there | no, a warning |

It takes the first 3 endpoints of each flow; `--fault-budget 10` takes more. The run says its plan before it begins, and names what it left out. A checkout that is called last may need a larger budget.

## Keep a set of failures

Write rules a team shares in a file, one to a line:

```text
# appdyno-network/offline.rules: the catalog is down, the profile is slow
api.example.com/v1/items* fail=offline
api.example.com/v1/me delayMs=3000
```

```sh
appdyno test flows/ --scenarios offline
```

Each flow runs once in each scenario, as a case of its own: `login.flow@offline`.

## Run with no server at all

Record the server's answers once, then replay them in each job:

```sh
appdyno test flows/ --record-network     # against the server; writes login.har beside login.flow
appdyno test flows/ --replay-network     # with no server
```

A request the recording does not hold fails, so a change to what the app asks shows up. Credentials are hidden in the recording: a login that must return a working token needs a `mock` line of its own. Look over a recording before you commit it.

## Limits

- An iPhone takes no rules by the probe. Its whole network can be slowed: `set_device` `network`.
- On a simulator, only URLSession requests are taken. On Android, those of a client that asks the system's proxy.
- `--faults`, `--scenarios` and `--replay-network` do not go together, nor with `--measure`.

[Flows and the network](../reference/flow-network.md) has every rule, how each fault is judged, and how a replay tells two requests apart.
