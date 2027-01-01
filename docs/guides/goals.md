# Goals: let appdyno plan the calls

[Türkçe](goals.tr.md)

A goal gives your agent the calls a whole task needs, in order and filled in for your device and app. There are three:

| goal                   | what you end with                                                      |
| ---------------------- | ---------------------------------------------------------------------- |
| `reproduce_bug`        | a flow that reproduces the bug, and a page with the evidence to share  |
| `check_slowdown`       | a verdict on whether a change made launch, scrolling or a flow slower  |
| `make_regression_test` | a flow that passed twice since it last changed, and the command for CI |

## Ask for one

In a client that shows MCP prompts, pick the goal under appdyno. In any other, print the same text and paste it to your agent:

```sh
appdyno goal reproduce_bug --device emulator-5554
appdyno goal check_slowdown --measure launch --app com.example.shop
appdyno goal make_regression_test --flow flows/checkout.flow
```

`check_slowdown` needs `measure`: `launch`, `scroll`, or a `.flow` file. `make_regression_test` needs `flow`. Without `device`, the goal uses the device in use.

In the Mac app, open Tests: [Tests in the hub](../reference/mirror.md#tests). There `check_slowdown` installs both builds by itself, when you give it their files.

## Go on, or start again

Ask for the same goal again to go on with it: its done steps are marked. A device has one goal open at a time, and asking for another says which is open. To close it and begin the new one, set `new` to `yes`, or `--new` on the command line. In the Mac app, a goal whose steps are all done begins again when you open it once more.

A step is done when what it leaves is really there: a flight recorder running, a `repro.flow` that reads as a flow, two passes since the flow last changed. Only a step that is a person's own, such as taking the command for CI, is done by their word.

## Where the results are

In your project, under the time the goal began: `appdyno-repro`, `appdyno-perf` or `appdyno-test`. Where the server may not write in the project, they go to its state directory.

`reproduce_bug` ends on a report page and its `run.json`: see [Evidence](evidence.md). `check_slowdown` compares with the baselines in the project's `.appdyno/perf`, or where `APPDYNO_PERF_DIR` says.

## On a server with fewer tools

A server started with `--toolsets` offers a goal only if it has the goal's tools:

- `reproduce_bug`: `core`, `device`, `evidence`, `network`
- `check_slowdown`: `device`, `evidence`, `perf`
- `make_regression_test`: `core`, `device`, `evidence`

A step says so where no run of it is recorded on your kind of device: "supported, not yet run on an iPhone". [How the tools were tested](../reference/tools-tested.md) has the runs.
