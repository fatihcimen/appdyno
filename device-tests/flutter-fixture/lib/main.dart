import 'dart:convert';
import 'dart:io';
import 'dart:isolate';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

/// The host the fixture's requests go to: this Mac, as an emulator and a simulator reach it.
const port = int.fromEnvironment('PORT', defaultValue: 8765);
String get host => Platform.isAndroid ? '10.0.2.2' : '127.0.0.1';

void main() => runApp(const FixtureApp());

class FixtureApp extends StatelessWidget {
  const FixtureApp({super.key});

  @override
  Widget build(BuildContext context) =>
      const MaterialApp(title: 'Flutter fixture', home: HomePage());
}

class HomePage extends StatefulWidget {
  const HomePage({super.key});

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  final _name = TextEditingController();
  String _greeting = 'No greeting yet';
  String _fetched = 'Nothing fetched';
  bool _on = false;

  Future<void> _fetch() async {
    final client = HttpClient();
    try {
      final get = await client.getUrl(Uri.parse('http://$host:$port/hello?n=1'));
      get.headers.set('Authorization', 'Bearer fixture-secret-token');
      final got = await get.close();
      final text = await got.transform(utf8.decoder).join();
      final post = await client.postUrl(Uri.parse('http://$host:$port/echo'));
      post.headers.contentType = ContentType.json;
      post.write(jsonEncode({'name': _name.text, 'password': 'hunter2'}));
      final posted = await post.close();
      await posted.drain<void>();
      setState(() => _fetched = 'Fetched ${got.statusCode} ${posted.statusCode}: ${text.length} bytes');
    } catch (e) {
      setState(() => _fetched = 'Fetch failed: $e');
    } finally {
      client.close();
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Flutter fixture')),
        body: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(8),
              child: TextField(
                controller: _name,
                decoration: const InputDecoration(labelText: 'Name'),
              ),
            ),
            Wrap(
              alignment: WrapAlignment.spaceEvenly,
              children: [
                ElevatedButton(
                  onPressed: () => setState(() => _greeting = 'Hello, ${_name.text}'),
                  child: const Text('Send'),
                ),
                ElevatedButton(onPressed: _fetch, child: const Text('Fetch')),
                Switch(value: _on, onChanged: (v) => setState(() => _on = v)),
                TextButton(
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute<void>(builder: (_) => const SecondPage()),
                  ),
                  child: const Text('Next'),
                ),
                TextButton(
                  onPressed: () async {
                    final n = await Isolate.run(() async {
                      final c = HttpClient();
                      final r = await (await c.getUrl(Uri.parse('http://$host:$port/hello?from=isolate'))).close();
                      await r.drain<void>();
                      c.close();
                      return r.statusCode;
                    });
                    setState(() => _fetched = 'Isolate fetched $n');
                  },
                  child: const Text('Isolate'),
                ),
              ],
            ),
            Text(_greeting),
            Text(_fetched),
            const SizedBox(height: 120, child: NativePanel()),
            Expanded(
              child: ListView.builder(
                itemCount: 30,
                itemBuilder: (context, i) => ListTile(title: Text('Item $i')),
              ),
            ),
          ],
        ),
      );
}

class SecondPage extends StatelessWidget {
  const SecondPage({super.key});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Second page')),
        body: Center(
          child: ElevatedButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Back'),
          ),
        ),
      );
}

/// A native field and button beside the Flutter ones, as a platform view.
class NativePanel extends StatelessWidget {
  const NativePanel({super.key});

  @override
  Widget build(BuildContext context) => switch (defaultTargetPlatform) {
        TargetPlatform.android => const AndroidView(
            viewType: 'native-panel',
            creationParamsCodec: StandardMessageCodec(),
          ),
        TargetPlatform.iOS => const UiKitView(
            viewType: 'native-panel',
            creationParamsCodec: StandardMessageCodec(),
          ),
        _ => const Text('No native panel here'),
      };
}
