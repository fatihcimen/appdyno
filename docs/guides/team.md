# Use appdyno in a team: one version, one set of tests, the same rules

[Türkçe](team.tr.md)

Put appdyno into your app's repository once. Everyone who opens it then gets the same version in their own client, and the same tests and limits.

## Add it to the repository

In the repository, run:

```sh
npx -y appdyno@latest install --project --dry-run  # shows what it would write
npx -y appdyno@latest install --project            # asks first; --yes takes all of them
```

It ends with the `git add` line for the files it wrote: run that line, and commit. They are the files your team's clients read, at the root of the repository, each with the version you ran:

| file                    | who reads it                                        | when it is offered |
| ----------------------- | --------------------------------------------------- | ------------------ |
| `.mcp.json`             | Claude Code, VS Code, GitHub Copilot's command line | always             |
| `.cursor/mcp.json`      | Cursor                                              | \*                 |
| `.codex/config.toml`    | Codex, in a folder you trusted                      | \*                 |
| `.gemini/settings.json` | Gemini CLI, in a folder you trusted                 | \*                 |
| `opencode.json`         | opencode                                            | \*                 |

\* Where the repository already has that file or its folder, or the client is on your Mac.

Claude Desktop, Zed, Antigravity, Devin Desktop and Cline are left to each person: [`npx -y appdyno install`](clients.md#add-appdyno-to-your-client).

- **To move everyone to a newer version,** run the same command with it, and commit. Flags and variables your team set in the entry stay. An entry that runs another copy or a server elsewhere is left as it is, and the command says what to change.
- **To take it out,** add `--remove`.
- **Someone who has appdyno for themselves too** keeps both. Claude Code uses the project's entry. VS Code starts both servers and lists each tool once.

## What each teammate does once

1. Have Node 22 or newer, and Xcode or Android's platform tools. `npx -y appdyno doctor` says what is missing, and how to get it.
2. Open the repository in the client. It asks whether to trust the project and its server: say yes.
3. Ask: "list the devices".

The shared file does not turn off the client's own question before each tool, as that is each person's to decide. `npx -y appdyno install` turns it off for the one who runs it. For everyone in Claude Code, commit this as `.claude/settings.json`; it counts once a person has trusted the folder:

```json
{ "permissions": { "allow": ["mcp__appdyno"] } }
```

## Keep the tests and their limits beside the code

| commit                           | what it holds                                                      | how to make it                                           |
| -------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------- |
| `flows/`                         | what an agent or a person did, as tests                            | [Flows](flows.md), [Recording by hand](record-a-flow.md) |
| `appdyno-baselines/`             | pictures a screen is compared with                                 | [Comparing a screen](compare-a-screen.md)                |
| `.appdyno/perf/`                 | how fast the app was, and your budgets                             | [Measuring performance](performance.md)                  |
| `.appdyno/a11y-baseline.json`    | the accessibility findings you accepted                            | [Accessibility baseline](accessibility-baseline.md)      |
| `.appdyno/network-baseline.json` | the shape of your server's answers                                 | [A flow's network](../reference/flow-network.md)         |
| `.appdyno/redact`                | your API's own secret fields, hidden in every answer               | [Network capture](../reference/network.md)               |
| `.appdyno/test.json`             | the commands that prepare a flow's data, and how it starts the app | [Flow files](../reference/flow-files.md)                 |

Do not commit a report, a video or a saved capture: they show what was on a screen and what a server said.

## Set the same limits for everyone

Flags at the end of `args` in the shared entry hold for everyone who uses it. This one keeps an agent in your app and on your test server's links:

```json
{
  "mcpServers": {
    "appdyno": {
      "type": "stdio",
      "command": "npx",
      "args": [
        "-y",
        "appdyno@1.8.0",
        "mcp",
        "--allow-apps",
        "com.example.app",
        "--allow-urls",
        "^https://staging\\.example\\.com/"
      ],
      "tools": ["*"]
    }
  }
}
```

- `--ask` has a person asked before what cannot be undone. [What goes ahead](../reference/approvals.md) lists what that is.
- `--allow-devices` takes names too, as `'^Test '`: an agent then uses only the devices you named so.
- Each person can still add an entry of their own. A limit nobody can lift belongs on [a server started with `--locked`](clients.md#on-ci-or-a-shared-mac).

[Server options](../reference/cli.md#server-options) has the rest.

## Run the same tests on every pull request

- [Tests in GitHub Actions](flows-ci.md) runs `flows/` and leaves one report.
- [A performance gate in CI](performance-ci.md) fails a pull request that makes the app slower.
- [Phones in the cloud](cloud-phones.md) gives a teammate with no phone at hand a real one.
