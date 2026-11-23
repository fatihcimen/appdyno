import SwiftUI
import UIKit
import WebKit

/// A web view on the page the Android fixture shows, open to the Safari inspector.
struct WebScreen: UIViewRepresentable {
    func makeUIView(context _: Context) -> WKWebView {
        let web = WKWebView()
        web.isInspectable = true
        web.loadHTMLString("<html><head><title>Fixture web</title></head><body><h1>Web content</h1><p>Payment page</p><button id='pay' onclick=\"document.getElementById('paid').textContent='Paid'\">Pay</button><input id='card' placeholder='Card'><p id='paid'></p><canvas id='drawn' width='10' height='10'></canvas><script>console.log('fixture web page loaded')</script></body></html>", baseURL: nil) // swiftlint:disable:this line_length - one page, one literal kept whole
        return web
    }
    func updateUIView(_: WKWebView, context _: Context) {}
}

/// A web view whose article comes `APPDYNO_FIXTURE_WEB_PAGE_MS` after it shows, 4000 unless set, as a page from the
/// network joins the tree seconds after its view: its "Next article" link empties it as long again before the next.
/// `web_slow` opens it by a button, from a screen with no web view; `web_slow_open` shows it at once.
struct SlowWebScreen: View {
    let open: Bool
    @State private var opened = false

    var body: some View {
        if open || opened {
            SlowPage()
        } else {
            Button("Open article") { opened = true }.accessibilityIdentifier("open_article")
        }
    }
}

private struct SlowPage: UIViewRepresentable {
    func makeUIView(context _: Context) -> WKWebView {
        let ms = Int(fixtureCost("web_page") ?? 4000)
        let web = WKWebView()
        web.loadHTMLString("""
            <html><body><script>
            function article(title, more) {
              var link = '<a href="#" onclick="next(); return false">Next article</a>';
              document.body.innerHTML = '<h1>' + title + '</h1><p>The first paragraph of ' + title + '.</p>' +
                '<p>Its second paragraph.</p>' + (more ? link : '');
            }
            function next() {
              document.body.innerHTML = '';
              setTimeout(function () { article('Second article', false); }, \(ms));
            }
            setTimeout(function () { article('First article', true); }, \(ms));
            </script></body></html>
            """, baseURL: nil)
        return web
    }
    func updateUIView(_: WKWebView, context _: Context) {}
}
