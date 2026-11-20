import { beforeEach, describe, expect, it } from 'vitest';
import { keptTeam } from '@appdyno/driver-apple';
import { iosTeamCommand } from '../src/ios-command.js';

// made-up ids
const A = 'AAAAA11111';
const B = 'BBBBB22222';

describe('appdyno ios team', () => {
  beforeEach(() => keptTeam.forget());

  const run = async (args: string[], env: NodeJS.ProcessEnv = {}) => {
    const lines: string[] = [];
    const teams = () =>
      Promise.resolve([
        { id: A, free: true },
        { id: B, free: false },
      ]);
    const code = await iosTeamCommand(args, (l) => lines.push(l), env, teams);
    return { code, lines };
  };

  it("lists Xcode's teams by id, keeps one named, and forgets it", async () => {
    expect((await run([])).lines).toEqual([
      'kept: none',
      `Xcode's teams: Personal Team ${A} (free), team ${B}`,
    ]);
    expect((await run([B.toLowerCase()])).lines).toEqual([
      `the iPhone runner is signed with team ${B} from now on`,
    ]);
    expect(keptTeam.read()?.team).toBe(B);
    const listed = await run([], { APPDYNO_IOS_TEAM: A });
    expect(listed.lines[0]).toMatch(new RegExp(`^kept: ${B}, chosen \\d{4}-`));
    expect(listed.lines[1]).toBe(`APPDYNO_IOS_TEAM: ${A}, which comes before the kept one`);
    expect((await run(['--forget'])).lines).toEqual([`forgot team ${B}`]);
    expect(keptTeam.read()).toBeUndefined();
  });

  it('says when Xcode does not hold the team named, and refuses what is no id', async () => {
    expect((await run(['CCCCC33333'])).lines[1]).toContain("Xcode's accounts do not hold it");
    await expect(run(['nope'])).rejects.toThrow(/not a team id/);
  });
});
