package dev.appdyno.netprobe;

import android.net.http.X509TrustManagerExtensions;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.net.Socket;
import java.security.InvalidAlgorithmParameterException;
import java.security.KeyStore;
import java.security.KeyStoreException;
import java.security.NoSuchAlgorithmException;
import java.security.Provider;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import javax.net.ssl.ManagerFactoryParameters;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.SSLSocket;
import javax.net.ssl.TrustManager;
import javax.net.ssl.TrustManagerFactory;
import javax.net.ssl.TrustManagerFactorySpi;
import javax.net.ssl.X509ExtendedTrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * The platform's trust, and where it refuses a server, a certificate the capture's CA signed: only while the probe is
 * on, and only for a host the app's network security config gives no trust of its own, which keeps its own and its pins.
 */
public final class Trust extends X509ExtendedTrustManager {
    /** A name no app's config names: a host whose config is this one's is one with no config of its own. */
    private static final String ANY_HOST = "appdyno-probe.invalid";

    private final X509TrustManager base;
    /** The form Android's own trust manager has, by the host: what X509TrustManagerExtensions and OkHttp call. */
    private final Method byHost;

    Trust(X509TrustManager base) {
        this.base = base;
        Method m = null;
        try {
            m = base.getClass().getMethod("checkServerTrusted", X509Certificate[].class, String.class, String.class);
        } catch (NoSuchMethodException ignored) {
            // a trust manager of no host: the capture's CA is taken for any host the platform refused
        }
        byHost = m;
    }

    /** Whether the capture's CA signed the server's certificate, for a host with no config of its own. */
    private boolean ours(X509Certificate[] chain, String host) {
        X509Certificate c = Probe.ca;
        if (c == null || chain == null || chain.length == 0 || !Probe.active()) return false;
        try {
            chain[0].verify(c.getPublicKey());
        } catch (Exception e) {
            return false;
        }
        // the Mac signed it a moment ago, by its own clock, which a phone's may trail: only its end is held to
        if (new Date().after(chain[0].getNotAfter())) return false;
        if (host == null || byHost == null) return true;
        try {
            return new X509TrustManagerExtensions(base).isSameTrustConfiguration(host, ANY_HOST);
        } catch (RuntimeException e) {
            return true;
        }
    }

    private static String hostOf(Socket s) {
        return s instanceof SSLSocket && ((SSLSocket) s).getHandshakeSession() != null
            ? ((SSLSocket) s).getHandshakeSession().getPeerHost() : null;
    }

    @Override
    public void checkClientTrusted(X509Certificate[] chain, String authType) throws CertificateException {
        base.checkClientTrusted(chain, authType);
    }

    @Override
    public void checkClientTrusted(X509Certificate[] chain, String authType, Socket s) throws CertificateException {
        if (base instanceof X509ExtendedTrustManager) ((X509ExtendedTrustManager) base).checkClientTrusted(chain, authType, s);
        else base.checkClientTrusted(chain, authType);
    }

    @Override
    public void checkClientTrusted(X509Certificate[] chain, String authType, SSLEngine e) throws CertificateException {
        if (base instanceof X509ExtendedTrustManager) ((X509ExtendedTrustManager) base).checkClientTrusted(chain, authType, e);
        else base.checkClientTrusted(chain, authType);
    }

    @Override
    public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
        try {
            base.checkServerTrusted(chain, authType);
        } catch (CertificateException e) {
            if (!ours(chain, null)) throw e;
        }
    }

    @Override
    public void checkServerTrusted(X509Certificate[] chain, String authType, Socket s) throws CertificateException {
        try {
            if (base instanceof X509ExtendedTrustManager) ((X509ExtendedTrustManager) base).checkServerTrusted(chain, authType, s);
            else base.checkServerTrusted(chain, authType);
        } catch (CertificateException e) {
            if (!ours(chain, hostOf(s))) throw e;
        }
    }

    @Override
    public void checkServerTrusted(X509Certificate[] chain, String authType, SSLEngine en) throws CertificateException {
        try {
            if (base instanceof X509ExtendedTrustManager) ((X509ExtendedTrustManager) base).checkServerTrusted(chain, authType, en);
            else base.checkServerTrusted(chain, authType);
        } catch (CertificateException e) {
            if (!ours(chain, en == null ? null : en.getPeerHost())) throw e;
        }
    }

    /** By the host, as X509TrustManagerExtensions and OkHttp's chain cleaner ask on Android: the chain it trusted. */
    @SuppressWarnings("unchecked")
    public List<X509Certificate> checkServerTrusted(X509Certificate[] chain, String authType, String host)
            throws CertificateException {
        try {
            if (byHost != null) return (List<X509Certificate>) byHost.invoke(base, chain, authType, host);
            base.checkServerTrusted(chain, authType);
            return Arrays.asList(chain);
        } catch (InvocationTargetException e) {
            Throwable t = e.getCause();
            if (t instanceof CertificateException && ours(chain, host)) return Arrays.asList(chain[0], Probe.ca);
            if (t instanceof CertificateException) throw (CertificateException) t;
            throw new CertificateException(t);
        } catch (CertificateException e) {
            if (ours(chain, host)) return Arrays.asList(chain[0], Probe.ca);
            throw e;
        } catch (IllegalAccessException e) {
            throw new CertificateException(e);
        }
    }

    /** Asked by X509TrustManagerExtensions of the manager it wraps. */
    public boolean isSameTrustConfiguration(String a, String b) {
        return new X509TrustManagerExtensions(base).isSameTrustConfiguration(a, b);
    }

    @Override
    public X509Certificate[] getAcceptedIssuers() {
        List<X509Certificate> all = new ArrayList<>(Arrays.asList(base.getAcceptedIssuers()));
        X509Certificate c = Probe.ca;
        if (c != null && Probe.active()) all.add(c);
        return all.toArray(new X509Certificate[0]);
    }

    /** The provider of the default trust algorithm the probe names. */
    public static final class Wide extends Provider {
        @SuppressWarnings("deprecation")
        public Wide() {
            super("AppdynoProbe", 1.0, "appdyno's network probe");
            put("TrustManagerFactory." + Probe.ALGORITHM, Spi.class.getName());
        }
    }

    /** The platform's PKIX trust; for the default key store, each X509 manager of it made a Trust. */
    public static final class Spi extends TrustManagerFactorySpi {
        private TrustManagerFactory inner;
        private boolean widen;

        public Spi() {}

        @Override
        protected void engineInit(KeyStore ks) throws KeyStoreException {
            try {
                inner = TrustManagerFactory.getInstance("PKIX");
            } catch (NoSuchAlgorithmException e) {
                throw new KeyStoreException(e);
            }
            inner.init(ks);
            // an app's own key store is its own trust: only the default is widened
            widen = ks == null;
        }

        @Override
        protected void engineInit(ManagerFactoryParameters p) throws InvalidAlgorithmParameterException {
            try {
                inner = TrustManagerFactory.getInstance("PKIX");
            } catch (NoSuchAlgorithmException e) {
                throw new InvalidAlgorithmParameterException(e);
            }
            inner.init(p);
            widen = false;
        }

        @Override
        protected TrustManager[] engineGetTrustManagers() {
            TrustManager[] all = inner.getTrustManagers();
            if (!widen) return all;
            TrustManager[] out = all.clone();
            for (int i = 0; i < out.length; i++)
                if (out[i] instanceof X509TrustManager) out[i] = new Trust((X509TrustManager) out[i]);
            return out;
        }
    }
}
