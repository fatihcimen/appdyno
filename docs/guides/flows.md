# Flows: replay what an agent did as a test

[Türkçe](flows.tr.md)

Record what your agent does in the app, and run it again as a test: with no model, on this device or another, and in CI.

## Record one

Ask your agent, in your own words:

> Record a flow: open com.example.app, sign in as ada, and check that the basket is empty. Save it as `flows/login.flow`.

The agent calls `run_flow` with `record`, does the work, checks what you asked for, and calls `stop` with the file's name. On the command line the same is:

```sh
appdyno run-flow record
appdyno tap-screen --selector '{"text":"Form"}'
appdyno run-flow stop flows/login.flow
```

`stop` prints the flow and names each step you should look at.

You can also [record by hand](record-a-flow.md), by clicking through the app in its window. Tests you have in Maestro YAML can be [imported](move-from-maestro.md).

Two habits make a recording last:

- Begin on the app's first screen.
- Ask for a check at the end. A flow with no `assert` passes when nothing crashed.

## Read what it wrote

A flow is a text file, one step per line:

```text
app dev.appdyno.fixture
param NAME
secret PASSWORD_INPUT

stop
launch
tap role=button text="Form"
type "${NAME}" id=name_input replace
type "${PASSWORD_INPUT}" id=password_input
tap id=submit
assert id=result check=text equals="Sent: ${NAME}"
```

It names elements by their id, or by role and text. A password never reaches the file: the recording writes a name in its place, and the run gives the value.

A step that ends in `!ambiguous`, `!coordinates`, `!running` or `!review` needs a look. The usual cure is an id in the app: `accessibilityIdentifier`, a resource id, or a `testID`. [Flow files](../reference/flow-files.md) has every step and mark.

## Run it again

```sh
appdyno test flows/login.flow --device emulator-5554 --param NAME=Ada --env-file .env.test
```

`.env.test` holds a line `PASSWORD_INPUT=…`, and stays out of your repository. A folder runs every flow in it, and `--tag smoke` those with that tag.

A step waits for its element and for the screen to stand still, so a flow needs no sleeps. When a step fails, the run stops there and says which line, what was on the screen, and what came nearest.

To run one from the middle while you work on it:

```sh
appdyno run-flow run flows/login.flow --param NAME=Ada --env-file .env.test --from 3
```

## Make it repeatable

| you want                                | write                                                                             |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| the same start every time               | `fresh stop` among the first lines, or `fresh clear` to delete the app's data too |
| to sign in before each flow of a folder | `_setup.flow` in that folder                                                      |
| to clean up, also after a failure       | `_teardown.flow`                                                                  |
| a user made on your server              | `prepare seed-user gives=USER_EMAIL`                                              |
| one flow for iOS and Android            | `only ios` or `only android` before a step that differs                           |
| an answer that never changes            | `mock api.example.com/v1/items* body=@items.json` before `launch`                 |

[Flow files](../reference/flow-files.md#setup-and-teardown) and [A flow's network](../reference/flow-network.md) have the details.

## Check more than the screen

| line                                       | fails when                                        |
| ------------------------------------------ | ------------------------------------------------- |
| `visual home`                              | the screen looks different from its saved picture |
| `audit`                                    | the screen has accessibility findings             |
| `network strict`                           | a request behind the screen broke                 |
| `request "/v1/orders" method=POST count=1` | the app sent that request never, or twice         |

To fail when a step gets slower, run the flow with `--measure`: [Measuring performance](performance.md).

## A run's report

`appdyno test` leaves a folder, `appdyno-artifacts` unless `--artifacts` names another. Open its `index.html`: it has the verdict, each failed step with its picture, and the command that runs that file alone. The first line of `verdict.txt` is the same in a sentence:

```text
FAIL: 38 passed, 1 flaky, 1 failed on 2 devices in 6m12s
```

`junit.xml` and `pr.md` are for your CI. [What a run leaves](../reference/flow-runs.md#what-a-run-leaves) lists every file.

Before you send the folder to anyone, see what is in it. Passwords are painted over in its pictures and not in its videos:

```sh
appdyno test share appdyno-artifacts
appdyno test share appdyno-artifacts --zip run.zip --without video
```

## Next

- [Mobile regression tests in GitHub Actions](flows-ci.md)
- [The appdyno test command](../reference/flow-runs.md): retries, shards, lanes and the pool of devices
- [Breaking an app's network on purpose](network-faults.md)
