// The words of the timeline at a device's foot, and of a past screen over the device. The same table as `WordsTable.m`, in
// a file of its own.
#import "Words.h"

const MVWordRow MVWordTableTimeline[] = {
    {"What happened on this device", "Bu cihazda olanlar"},
    {"Show Timeline", "Zaman Çizgisini Göster"},
    {"Hide Timeline", "Zaman Çizgisini Gizle"},
    {"Previous Problem", "Önceki Sorun"},
    {"Next Problem", "Sonraki Sorun"},
    {"Show More Time", "Daha Uzun Süreyi Göster"},
    {"Show Less Time", "Daha Kısa Süreyi Göster"},
    {"Show All of It", "Tümünü Göster"},
    {"Back to Live", "Canlıya Dön"},
    {"Open Request", "İsteği Aç"},
    {"Past Screen", "Geçmiş Ekran"},
    {"%@ crashed", "%@ çöktü"},
    {"Past screen: %@", "Geçmiş ekran: %@"},
    {"Lists what failed", "Hata verenleri listeler"},
    // the Inspector's Events: the same things in a list
    {"AI Client", "Yapay Zekâ İstemcisi"},
    {"You", "Siz"},
    {"In this window", "Bu pencerede"},
    {"What is listed", "Neyin listelendiği"},
    {"1 event", "1 olay"},
    {"%@ events", "%@ olay"},
    {"Nothing matches “%@”", "“%@” ile eşleşen yok"},
    {"Use this device here, or ask an AI client to. Each thing that happens is listed here, newest first.", "Bu cihazı burada kullanın ya da bir yapay zekâ istemcisinden kullanmasını isteyin. Olan her şey burada, en yenisi üstte listelenir."},
    {"A step that fails, a request that ends in an error and a crash are listed here.", "Başarısız bir adım, hatayla biten bir istek ve bir crash burada listelenir."},
    {"Tap, type or swipe on the device. Each thing you do is listed here, newest first.", "Cihazda dokunun, yazın ya da kaydırın. Yaptığınız her şey burada, en yenisi üstte listelenir."},
    {"No requests", "İstek yok"},
    {"Start a capture in Network. Each request the app makes then is listed here.", "Ağ'da yakalamayı başlatın. Uygulamanın bundan sonra yaptığı her istek burada listelenir."},
    {"No warnings", "Uyarı yok"},
    {"The log's warnings and errors, and each crash, are listed here.", "Logdaki uyarılar ve hatalar ile her crash burada listelenir."},
    {"Waiting for an answer", "Yanıt bekleniyor"},
    {"Warning", "Uyarı"},
    {"Error", "Hata"},
    {"Start a capture to see requests here", "İstekleri burada görmek için yakalama başlatın"},
};
const size_t MVWordCountTimeline = sizeof(MVWordTableTimeline) / sizeof(MVWordTableTimeline[0]);
