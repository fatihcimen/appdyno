// The words of the Network window where no list stands: what a capture does before it starts, what its first request is
// waited for by, and why there is none. The same table as `WordsTable.m`, in a file of its own.
#import "Words.h"

const MVWordRow MVWordTableNetworkRoom[] = {
    // in-app capture
    {"See this app's requests", "Bu uygulamanın isteklerini görün"},
    {"Starting restarts the app. No proxy and no certificate are needed.", "Başlattığınızda uygulama yeniden başlar. Proxy ya da sertifika gerekmez."},
    {"Lists each request the app makes through URLSession: method, address, status, time and size. While it is in, the app's own certificate check (pinning) is not asked.", "Uygulamanın URLSession ile yaptığı her isteği listeler: yöntem, adres, durum, süre ve boyut. Yakalama uygulamanın içindeyken uygulamanın kendi sertifika denetimi (pinning) sorulmaz."},
    {"Background sessions and Network.framework are not captured.", "Arka plan oturumları ve Network.framework yakalanmaz."},
    {"Restarts the app, and lists every request", "Uygulamayı yeniden başlatır, her isteği listeler"},
    {"Starting restarts the app's debug build. There is no proxy or certificate to set up.", "Başlattığınızda uygulamanın debug derlemesi yeniden başlar. Proxy ya da sertifika kurmanız gerekmez."},
    {"Lists each request the app makes through the system's proxy, as HttpURLConnection and OkHttp do: method, address, status, time and size. A request to a host the app pins a certificate for fails while it is in.", "Uygulamanın, HttpURLConnection ve OkHttp'nin yaptığı gibi sistemin proxy'si üzerinden yaptığı her isteği listeler: yöntem, adres, durum, süre ve boyut. Yakalama uygulamanın içindeyken, uygulamanın sertifika sabitlediği bir host'a giden istek başarısız olur."},
    {"Requests that go around the system's proxy are not captured.", "Sistemin proxy'sini kullanmayan istekler yakalanmaz."},
    // a proxy: the one the device uses, or appdyno's own
    {"See what goes through the proxy", "Proxy'den geçenleri görün"},
    {"Lists what goes through the proxy this device already uses.", "Bu cihazın zaten kullandığı proxy'den geçenleri listeler."},
    {"The list is read from the proxy, where this tool can. HTTPS shows only its host unless the proxy decrypts it.", "Liste, bu araç okuyabiliyorsa proxy'den okunur. Proxy şifresini çözmedikçe HTTPS yalnızca host'unu gösterir."},
    {"An app that does not use the proxy is not listed.", "Proxy'yi kullanmayan uygulamalar listelenmez."},
    {"What goes through the device's proxy", "Cihazın proxy'sinden geçenler"},
    {"See what goes through appdyno's proxy", "appdyno'nun proxy'sinden geçenleri görün"},
    {"Lists what the apps on this iPhone send through appdyno's proxy on this Mac.", "Bu iPhone'daki uygulamaların bu Mac'teki appdyno proxy'sinden gönderdiklerini listeler."},
    {"Each request has its method, address, status, time and size. HTTPS is read whole once the iPhone trusts the certificate its code brought, else by its host.", "Her isteğin yöntemi, adresi, durumu, süresi ve boyutu görünür. HTTPS, iPhone kodunun getirdiği sertifikaya güvendiğinde bütünüyle okunur, yoksa host'uyla."},
    {"What this iPhone's apps send through this Mac", "Bu iPhone'daki uygulamaların bu Mac üzerinden gönderdikleri"},
    // what counts, a trace, and a Flutter app's own service
    {"Count what this app sends and receives", "Bu uygulamanın gönderip aldığını sayın"},
    {"Counts what the app sends and receives, with no addresses.", "Uygulamanın gönderdiğini ve aldığını adres olmadan sayar."},
    {"Totals alone, with no addresses", "Yalnızca toplamlar, adres olmadan"},
    {"Count this app's packets", "Bu uygulamanın paketlerini sayın"},
    {"Counts the app's packets by port when the capture stops, with no addresses.", "Yakalama durunca uygulamanın paketlerini bağlantı noktasına göre, adres olmadan sayar."},
    {"Counts by port, with no addresses", "Bağlantı noktasına göre sayılar, adres olmadan"},
    {"See this app's requests by a trace", "Bu uygulamanın isteklerini bir izle görün"},
    {"Lists the app's requests when the capture stops. Stopping takes about a minute, and ends the app.", "Uygulamanın isteklerini yakalama durunca listeler. Durdurmak yaklaşık bir dakika sürer ve uygulamayı kapatır."},
    {"Launches the app again under Instruments' HTTP Traffic, for an app signed for development. Each request has its method, address, status, time and size.", "Geliştirme için imzalanmış uygulamayı Instruments'ın HTTP Traffic'i altında yeniden açar. Her isteğin yöntemi, adresi, durumu, süresi ve boyutu görünür."},
    {"Every request, listed once it stops", "Her istek, yakalama durunca listelenir"},
    {"See this Flutter app's requests", "Bu Flutter uygulamasının isteklerini görün"},
    {"Nothing is restarted, and no proxy or certificate is needed.", "Hiçbir şey yeniden başlatılmaz; proxy ya da sertifika gerekmez."},
    {"Lists each request a Flutter debug or profile build makes through dart:io, from its own Dart VM service: method, address, status, time and headers, and bodies where they are kept.", "Bir Flutter debug ya da profile build'inin dart:io ile yaptığı her isteği kendi Dart VM service'inden listeler: yöntem, adres, durum, süre ve başlıklar, gövdeler de tutulduğunda."},
    {"Only requests made through dart:io are captured.", "Yalnızca dart:io ile yapılan istekler yakalanır."},
    {"A Flutter app's requests, with no restart", "Bir Flutter uygulamasının istekleri, yeniden başlatmadan"},
    // what stands under the button
    {"What it captures", "Neleri yakalar"},
    // the first request waited for, and none for a while
    {"Waiting for the first request", "İlk istek bekleniyor"},
    {"Waiting for the next request", "Sonraki istek bekleniyor"},
    {"Use the app on the device.", "Uygulamayı cihazda kullanın."},
    {"Not seeing a request?", "Bir isteği göremiyor musunuz?"},
    {"Stop this capture to choose another way: %@.", "Başka bir yol için yakalamayı durdurun: %@."},
    // no capture to be had, one that did not start, and one that ended
    {"No requests to show on this device", "Bu cihazda gösterilecek istek yok"},
    {"What this device needs", "Bu cihazda gerekenler"},
    {"Checking what this device can capture", "Bu cihazda neyin yakalanabileceğine bakılıyor"},
    {"The capture did not start", "Yakalama başlamadı"},
    {"Start Again", "Yakalamayı Yeniden Başlat"},
    // nothing that a person looks for
    {"No request has “%@”", "“%@” içeren istek yok"},
    {"No matching requests", "Eşleşen istek yok"},
    {"No problems", "Sorun yok"},
    {"Clear Search", "Aramayı Temizle"},
    // the words are in requests the list is not narrowed to
    {"No problem has “%@”", "Sorunlarda “%@” yok"},
    {"No request to %@ has “%@”", "%1$@ isteklerinde “%2$@” yok"},
    {"Nothing listed here has “%@”", "Bu listede “%@” yok"},
    {"It is in %@ other request.", "Başka %@ istekte var."},
    {"It is in %@ other requests.", "Başka %@ istekte var."},
    {"Other requests have it.", "Başka isteklerde var."},
    {"Show %@ Match", "%@ Eşleşmeyi Göster"},
    {"Show %@ Matches", "%@ Eşleşmeyi Göster"},
    {"Show All Matches", "Tüm Eşleşmeleri Göster"},
    // the sidebar
    {"Sidebar", "Kenar Çubuğu"},
    {"Hide Sidebar", "Kenar Çubuğunu Gizle"},
    {"The window is too narrow for the sidebar", "Pencere, kenar çubuğunun sığacağı kadar geniş değil"},
    {"The sidebar shows once a request is listed", "Kenar çubuğu, ilk istek listelenince görünür"},
    {"All Requests", "Tüm İstekler"},
    {"Hosts", "Host'lar"},
    {"iOS Services", "iOS Servisleri"},
    {"Hide iOS Services", "iOS Servislerini Gizle"},
    {"Show iOS Services", "iOS Servislerini Göster"},
    {"Show This Host", "Bu Host'u Göster"},
    {"hidden", "gizli"},
};
const size_t MVWordCountNetworkRoom = sizeof(MVWordTableNetworkRoom) / sizeof(MVWordTableNetworkRoom[0]);
