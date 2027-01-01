# Measuring performance: find out whether your app got slower

[Türkçe](performance.tr.md)

Read launch time, frames, memory and CPU from the device, keep them, and see whether a change made the app slower.

A simulator's and an emulator's numbers are relative to your Mac. They are good for comparing two builds on one machine. Real frame rates, frozen frames, hitches and energy need a phone.

## A first number

Ask your agent: "How long does com.example.app take to launch? Measure it 6 times." On the command line, with your app's id for `A`:

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6
```

One more command runs every measure this device has, and writes a page of the results:

```sh
appdyno perf survey --app A
appdyno perf dashboard --open
```

Nothing leaves your Mac. [What works where](../reference/perf.md#what-works-where) lists the measures for each kind of device.

## Did my change make it slower?

Keep a baseline first. It takes three runs, as the gate has to know how far your app moves by itself:

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6   # three times
appdyno perf baseline --app A --scenario launch-cold --last 3
```

Then make your change, install the new build, measure once and compare:

```sh
appdyno measure-performance launch --app A --mode cold --repeats 6
appdyno perf compare --app A --scenario launch-cold
```

The first line of the answer is the verdict:

| verdict        | exit | what to do                                                                            |
| -------------- | ---- | ------------------------------------------------------------------------------------- |
| `PASS`         | 0    | nothing                                                                               |
| `REGRESSION`   | 1    | ask why: `appdyno perf why --app A`                                                   |
| `INCONCLUSIVE` | 3    | do what the line says, most often measure again on a quieter Mac or with more repeats |

An agent does it in two calls: `measure_performance launch` with `baseline: true` measures the three runs and keeps them, and `compare_performance` compares. Or ask for the goal `check_slowdown`: see [Goals](goals.md).

The baseline is in `.appdyno/perf/baselines/`. Commit it, so that your team compares with the same one.

In the Mac app, **Did the App Get Slower?** in Tests does all of it from the files of two builds: see [Tests in the hub](../reference/mirror.md#tests).

## How the gate decides

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/perf-gate.dark.svg">
  <img src="../images/perf-gate.svg" alt="How the gate decides: seven questions in order, each ending in a verdict: new, refused, ok, few-samples, improvement, noisy or regression">
</picture>

A gate that could not decide is not a pass, and not a regression either. [The gate](../reference/perf.md#the-gate) has the rules and every reason.

## Find the cause

`appdyno perf why --app A` judges as `compare` does. On a regression it measures again on the device, and names the launch phase, the step or the function that grew.

It can say more if it can see the old build: with that build installed, run `appdyno perf reference --app A` before your change. See [Why it got worse](../reference/perf.md#why-it-got-worse).

## Measure a path through the app

Record a [flow](flows.md), and measure each of its steps:

```sh
appdyno test flows/login.flow --measure --device <id>   # three times, each exits 3: no baseline yet
appdyno perf baseline --app A --scenario journey-flows-login --last 3
appdyno test flows/login.flow --measure --device <id>   # exits 1 for a slower one, naming the step
```

The scenario is `journey-` and the flow's path, with `-` for each `/`. [A journey, measured and gated](../reference/flow-runs.md#a-journey-measured-and-gated) has the details.

## Set a limit of your own

A budget needs no baseline. In `.appdyno/perf/budgets.json`:

```json
[{ "kind": "launch.ttid_ms", "max": 2000 }]
```

Or tell your agent "keep the cold launch under 200 ms". The name is `launch.ttid_ms` on Android, and `launch.until_ms` on an iPhone or a simulator.

## One measure at a time

Two measures on one Mac would load each other, so a second waits for the first: two minutes for an agent, and 5 minutes on the command line, or what `--wait` gives. Then it is refused, `inconclusive: host busy`, rather than read under load.

For numbers you can trust, close what is busy on the Mac, let the phone cool, and use the same device each time.

## Next

- [Fail a pull request that makes the app slower](performance-ci.md)
- [Measure the UI tests you already have](measure-your-tests.md)
- [Performance reference](../reference/perf.md): every measure, on every device
