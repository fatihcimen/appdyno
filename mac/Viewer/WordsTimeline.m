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
    {"Past screen: %@", "Geçmiş ekran: %@"},
    {"Start a capture to see requests here", "İstekleri burada görmek için yakalama başlatın"},
};
const size_t MVWordCountTimeline = sizeof(MVWordTableTimeline) / sizeof(MVWordTableTimeline[0]);
