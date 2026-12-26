import { describe, expect, it } from 'vitest';
import { asObjectiveC, viewerFiles, viewerSource } from '@appdyno/testing/viewer-sources.js';

describe("the window's sources, as tests read them", () => {
  it('are its Objective-C and its Swift, what tests it left out unless asked for', () => {
    const files = viewerFiles();
    expect(files).toContain('main.m');
    expect(files).toContain('DesignPane.swift');
    expect(files.filter((f) => f.startsWith('SelfTest'))).toEqual([]);
    expect(viewerFiles(true)).toContain('SelfTest.m');
  });

  it.each([
    ['a word', 'MVWord("Post")', 'MVWord(@"Post")'],
    ['a key read', 'answer["ok"]', 'answer[@"ok"]'],
    [
      'a message',
      'send(["op": "control", "name": "designAgain"])',
      'send(@{@"op": @"control", @"name": @"designAgain"])',
    ],
    ['a list, which is no dictionary', '["json", "xml"]', '[@"json", @"xml"]'],
    [
      'words between others, taken out of them as those of a format are',
      String.raw`say("\(MVWord("Differs")) · \(count)")`,
      'say(@"%@ · %@"(MVWord(@"Differs"), count))',
    ],
    [
      'a sentence on two lines, which is one',
      String.raw`MVWord("Rules hold "${'\n'}  + "until \(time)")`,
      'MVWord(@"Rules hold until %@"(time))',
    ],
    ['a mark escaped', String.raw`say("a \"b\"")`, String.raw`say(@"a \"b\"")`],
    ['a comment, as it is', '// it says "ok\nlet a = "b"', '// it says "ok\nlet a = @"b"'],
  ])('read Swift by the rules of the rest: %s', (_, swift, read) => {
    expect(asObjectiveC(swift)).toBe(read);
  });

  it('are read whole: the pane in Swift says what it sends and the words it shows', () => {
    const pane = viewerSource('DesignPane.swift');
    expect(pane).toContain('@{@"op": @"control", @"name": @"designCompare"');
    expect(pane).toContain('MVPlaceMain(@"Compare"');
  });
});
