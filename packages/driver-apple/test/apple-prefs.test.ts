import { describe, expect, it } from 'vitest';
import { prefsOfPlist } from '../src/apple-prefs.js';

/** What `defaults export` wrote of the fixture's preferences on an iOS 27.2 simulator, a dotted key added. */
const EXPORTED = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>auth_token</key>
	<string>fixture-not-a-secret</string>
	<key>greeting</key>
	<string>a &amp; b</string>
	<key>installed_at</key>
	<date>2023-11-14T22:13:20Z</date>
	<key>launches</key>
	<integer>1</integer>
	<key>odd.key</key>
	<true/>
	<key>ratio</key>
	<real>0.5</real>
	<key>blob</key>
	<data>
	AAEC
	</data>
	<key>tags</key>
	<array>
		<string>a</string>
		<dict>
			<key>n</key>
			<integer>2</integer>
		</dict>
		<array/>
	</array>
	<key>empty</key>
	<string></string>
</dict>
</plist>
`;

describe('an iOS preferences plist', () => {
  it('reads each key by the element it is kept as', () => {
    expect(prefsOfPlist(EXPORTED)).toEqual([
      { key: 'auth_token', type: 'string', value: 'fixture-not-a-secret' },
      { key: 'greeting', type: 'string', value: 'a & b' },
      { key: 'installed_at', type: 'date', value: '2023-11-14T22:13:20Z' },
      { key: 'launches', type: 'int', value: '1' },
      { key: 'odd.key', type: 'bool', value: 'true' },
      { key: 'ratio', type: 'float', value: '0.5' },
      { key: 'blob', type: 'data', value: 'AAEC' },
      { key: 'tags', type: 'array', value: '["a",{"n":2},[]]' },
      { key: 'empty', type: 'string', value: '' },
    ]);
    expect(prefsOfPlist('<plist version="1.0"><dict/></plist>')).toEqual([]);
  });
});
