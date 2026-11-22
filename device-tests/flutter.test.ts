import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Adb, androidProvider, simulatorProvider } from './workspace.js';
import { type Answer, opsOn } from './helpers.js';

/**
 * A Flutter debug build's own widgets, its dart:io requests and a platform view beside them, on the emulator
 * APPDYNO_ANDROID_SERIAL names and the simulator APPDYNO_IOS_UDID names, each run only where the fixture is given built:
 * APPDYNO_FLUTTER_APK, APPDYNO_FLUTTER_SIM_APP. The fixture's source is flutter-fixture/, over a project made for it:
 *
 *   flutter create --org dev.appdyno --project-name flutter_fixture --platforms android,ios -a kotlin -i swift --empty app
 *   cp -R device-tests/flutter-fixture/. app/ && cd app
 *   flutter build apk --debug                          # build/app/outputs/flutter-apk/app-debug.apk
 *   flutter build ios --simulator --debug --config-only
 *   # flutter build ios writes TRACK_WIDGET_CREATION=false, and the widgets' places need it true, as flutter run has it
 *   sed -i '' 's/TRACK_WIDGET_CREATION=false/TRACK_WIDGET_CREATION=true/' ios/Flutter/Generated.xcconfig
 *   xcodebuild -workspace ios/Runner.xcworkspace -scheme Runner -sdk iphonesimulator -configuration Debug \
 *     -derivedDataPath build/dd build                  # build/dd/Build/Products/Debug-iphonesimulator/Runner.app
 *
 * Its requests go to this Mac's port 8765, which the suite serves: an emulator reaches it as 10.0.2.2.
 */
const PORT = 8765;
const SUITES = [
  {
    on: 'an emulator',
    device: process.env.APPDYNO_ANDROID_SERIAL ?? '',
    built: process.env.APPDYNO_FLUTTER_APK ?? '',
    app: 'dev.appdyno.flutter_fixture',
    provider: () => androidProvider(new Adb()),
  },
  {
    on: 'a simulator',
    device: process.env.APPDYNO_IOS_UDID ?? '',
    built: process.env.APPDYNO_FLUTTER_SIM_APP ?? '',
    app: 'dev.appdyno.flutterFixture',
    provider: simulatorProvider,
  },
];

const ok = <A extends Answer>(r: A) => {
  expect(r.error ? r.text : '').toBe('');
  return r;
};

/** What the fixture's Fetch asks: GET /hello answers JSON, POST /echo what it was sent. */
const serve = () =>
  new Promise<Server>((done) => {
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (c: Buffer) => (body += c.toString()));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify(req.url?.startsWith('/echo') ? { echo: body } : { hello: 'world' }));
      });
    });
    server.listen(PORT, '127.0.0.1', () => done(server));
  });

for (const s of SUITES)
  describe.skipIf(!(s.device && s.built))(`a Flutter debug build on ${s.on}`, () => {
    const t = opsOn(s.provider(), s.device, s.app);
    let server: Server;
    const start = async () => {
      ok(await t.call('launch_app', { restart: true, read: 'none' }));
      ok(await t.call('check_element', { selector: { text: 'Send' }, timeoutMs: 15_000 }));
    };

    beforeAll(async () => {
      server = await serve();
      ok(await t.call('manage_app', { action: 'install', path: s.built }));
      await start();
    }, 300_000);
    afterAll(async () => {
      await t.call('capture_network', { action: 'stop' });
      t.ctx.close();
      await new Promise((done) => server.close(done));
    });

    it('reads its own widgets after its views, a text widget with the element that shows it', async () => {
      const r = ok(await t.call('read_screen', { views: true, raw: true }));
      console.log(`${String(r.text.length)} characters\n${r.text.slice(-1_500)}`);
      expect(r.text).toContain('Flutter widgets the app made');
      const widgets = (r.data.widgets ?? []) as { type: string; text?: string; ref?: string }[];
      const send = widgets.find((w) => w.text === 'Send');
      expect(send).toMatchObject({ type: 'Text', ref: expect.stringMatching(/^@/) as string });
    });

    it("types into a Flutter field and into the platform view's own", async () => {
      await start();
      ok(await t.call('type_text', { text: 'Ada', selector: { text: 'Name' }, read: 'none' }));
      ok(await t.call('tap_screen', { selector: { text: 'Send' }, read: 'none' }));
      ok(await t.call('check_element', { selector: { text: 'Hello, Ada' }, timeoutMs: 5_000 }));
      ok(
        await t.call('type_text', {
          text: 'Nat',
          selector: { text: 'Native field' },
          read: 'none',
        }),
      );
      ok(
        await t.call('check_element', {
          selector: { text: 'Native field' },
          check: 'text',
          equals: 'Nat',
          timeoutMs: 5_000,
        }),
      );
    });

    it('lists its own requests from its Dart VM service, its credentials hidden', async () => {
      await start();
      ok(await t.call('capture_network', { action: 'start', via: 'dart' }));
      ok(await t.call('tap_screen', { selector: { text: 'Fetch' }, read: 'none' }));
      ok(
        await t.call('check_element', {
          selector: { text: 'Fetched 200 200: 17 bytes' },
          timeoutMs: 10_000,
        }),
      );
      ok(await t.call('capture_network', { action: 'check', contains: 'echo' }));
      const one = ok(await t.call('capture_network', { action: 'read', id: 0 }));
      expect(one.text).toContain('authorization: •••');
      expect(one.text).not.toContain('fixture-secret-token');
      ok(await t.call('capture_network', { action: 'stop' }));
    });
  });
