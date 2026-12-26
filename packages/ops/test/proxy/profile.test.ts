import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onMac } from '@appdyno/core';
import { describe, expect, it } from 'vitest';
import { caProfile, profileName } from '../../src/proxy/profile.js';
import { sessionCa } from '../../src/proxy/tls.js';

describe('the profile an iPhone installs the CA by', () => {
  it("holds the CA's certificate alone, named for this Mac, the same ids for the same CA", async () => {
    const dir = mkdtempSync(join(tmpdir(), 'appdyno-profile-'));
    try {
      const ca = await sessionCa(dir);
      const pem = readFileSync(ca.certFile, 'utf8');
      // a name a person may give a Mac, with what XML would read as markup
      const mac = `Örnek's <Mac> & "Co"`;
      const text = caProfile(pem, mac);
      expect(text).toContain(`<string>appdyno – Örnek's &lt;Mac&gt; &amp; &quot;Co&quot;</string>`);
      expect(profileName('Example Mac')).toBe('appdyno – Example Mac');
      // DER, as Apple's example of the payload has it, and no key
      const der = new X509Certificate(pem).raw.toString('base64');
      expect(text).toContain(`<data>${der}</data>`);
      expect(text).not.toMatch(/PRIVATE KEY|BEGIN/);
      expect(text).toContain('<string>com.apple.security.root</string>');
      expect(text).toContain('<key>TargetDeviceType</key><integer>1</integer>');
      // scanned again, it replaces the one installed: its ids go by the CA alone
      expect(caProfile(pem, 'Another Mac').match(/<string>[0-9a-f-]{36}<\/string>/g)).toEqual(
        text.match(/<string>[0-9a-f-]{36}<\/string>/g),
      );
      if (onMac()) {
        const file = join(dir, 'appdyno.mobileconfig');
        writeFileSync(file, text);
        execFileSync('plutil', ['-lint', file]);
        const read = (path: string) =>
          execFileSync('plutil', ['-extract', path, 'raw', '-o', '-', file], {
            encoding: 'utf8',
          }).trim();
        expect(read('PayloadDisplayName')).toBe(`appdyno – ${mac}`);
        expect(read('PayloadType')).toBe('Configuration');
        expect(read('PayloadVersion')).toBe('1');
        expect(read('PayloadContent.0.PayloadDisplayName')).toBe(ca.name);
        expect(read('PayloadContent.0.PayloadContent')).toBe(der);
        expect(read('PayloadIdentifier')).toMatch(/^dev\.appdyno\.ca\.[0-9a-f]{16}$/);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
