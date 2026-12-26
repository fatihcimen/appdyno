package dev.appdyno.netprobe;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.ProxySelector;
import java.net.SocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.Security;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;

/**
 * appdyno's network probe, loaded into a debuggable app as it starts, before its Application is made. While the file
 * it was given is there, the process's default proxy is appdyno's on the Mac, through the device's reverse port, and
 * its default trust takes the capture's CA beside the platform's. The file gone, it does nothing more.
 */
public final class Probe {
    /** The default trust's algorithm from now on: the platform's, and the capture's CA. */
    static final String ALGORITHM = "AppdynoPKIX";

    static volatile File on;
    static volatile X509Certificate ca;

    private Probe() {}

    /** Whether the capture that put the probe in still runs. */
    static boolean active() {
        File f = on;
        return f != null && f.exists();
    }

    /**
     * Called once, on the main thread, as the app starts: `marker` is the file whose presence keeps it on, `port` the
     * proxy's on the device's loopback, `pem` the capture's CA. What it did, as a word: `ready`, or why not, and then
     * it changed nothing of the process.
     */
    public static String init(String marker, String port, String pem) {
        try {
            X509Certificate cert = (X509Certificate) CertificateFactory.getInstance("X.509")
                .generateCertificate(new ByteArrayInputStream(pem.getBytes(StandardCharsets.US_ASCII)));
            Selector selector = new Selector(ProxySelector.getDefault(), Integer.parseInt(port));
            Trust.Spi trust = new Trust.Spi();
            trust.engineInit((KeyStore) null);
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, trust.engineGetTrustManagers(), null);
            on = new File(marker);
            ca = cert;
            // what asks for the default trust from now on gets this one, as OkHttp does once per client
            Security.addProvider(new Trust.Wide());
            Security.setProperty("ssl.TrustManagerFactory.algorithm", ALGORITHM);
            // a default made before now trusts what it did then
            SSLContext.setDefault(ctx);
            HttpsURLConnection.setDefaultSSLSocketFactory(ctx.getSocketFactory());
            ProxySelector.setDefault(selector);
            return "ready";
        } catch (Exception e) {
            return "failed: " + e;
        }
    }

    static boolean loopback(String host) {
        String h = host.startsWith("[") ? host.substring(1, host.length() - 1) : host;
        return h.equalsIgnoreCase("localhost") || h.startsWith("127.") || h.equals("::1");
    }

    /** http, https, ws and wss to the proxy, but to the device's own loopback, which the Mac's proxy is not. */
    static final class Selector extends ProxySelector {
        private final ProxySelector before;
        private final List<Proxy> mac;

        Selector(ProxySelector before, int port) {
            this.before = before;
            this.mac = Collections.singletonList(new Proxy(Proxy.Type.HTTP, new InetSocketAddress("127.0.0.1", port)));
        }

        @Override
        public List<Proxy> select(URI uri) {
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            String host = uri.getHost();
            boolean web = scheme.equals("http") || scheme.equals("https") || scheme.equals("ws") || scheme.equals("wss");
            if (web && host != null && !loopback(host) && active()) return mac;
            return before != null ? before.select(uri) : Collections.singletonList(Proxy.NO_PROXY);
        }

        @Override
        public void connectFailed(URI uri, SocketAddress sa, IOException ioe) {
            if (before != null) before.connectFailed(uri, sa, ioe);
        }
    }
}
