// The words of the Performance pane's live readings: what each means, how its minute went, whose they are, and why one is
// not read. The same table as `WordsTable.m`, in a file of its own.
#import "Words.h"

const MVWordRow MVWordTablePerf[] = {
    // what each reading means, on its card
    {"Frames drawn each second. On a 60 Hz screen 60 is smooth, and fewer while something moves is a stutter a person sees. Still is a screen with nothing moving.", "Her saniye çizilen kare sayısı. 60 Hz bir ekranda 60 akıcıdır; bir şey hareket ederken daha azı, bir kişinin gördüğü bir takılmadır. Durgun, hiçbir şeyin hareket etmediği bir ekrandır."},
    {"How much of one core the app used in the last second. Under 60% is good; held over 90% it slows the app and drains the battery.", "Uygulamanın son saniyede bir çekirdeğin ne kadarını kullandığı. %60'ın altı iyidir; uzun süre %90'ın üstünde kalırsa uygulamayı yavaşlatır ve pili tüketir."},
    {"Memory the app holds now. A line that only climbs while the same steps are repeated is a leak.", "Uygulamanın şu an tuttuğu bellek. Aynı adımlar yinelenirken yalnızca yükselen bir çizgi bir sızıntıdır."},
    {"Last minute: %@–%@, average %@", "Son dakika: %1$@–%2$@, ortalama %3$@"},
    {"Last minute: %@–%@, average %@ while something moved", "Son dakika: %1$@–%2$@, bir şey hareket ederken ortalama %3$@"},
    {"Last minute: still", "Son dakika: hareketsiz"},
    // whose readings they are
    {"No app of yours is in front", "Önde sizin bir uygulamanız yok"},
    {"Open one of your apps on the device: its frame rate, CPU and memory show here.", "Cihazda uygulamalarınızdan birini açın: kare hızı, işlemci ve belleği burada görünür."},
    // why a reading is not read, in a person's words
    {"Its frame rate shows after Measure Scroll, which restarts the app to count its frames.", "Kare hızı, uygulamayı karelerini saymak için yeniden başlatan Kaydırmayı Ölç'ten sonra görünür."},
    {"Counting starts with the next second.", "Sayım bir sonraki saniyeyle başlar."},
    {"Another measure started counting its frames again.", "Başka bir ölçüm karelerini yeniden saymaya başladı."},
    {"This device is too slow to read it each second.", "Bu cihaz onu her saniye okuyamayacak kadar yavaş."},
    // what to keep in mind of a number, on a result's help
    {"virtual device: compare only with its kind", "sanal cihaz: yalnızca kendi türüyle karşılaştırın"},
};
const size_t MVWordCountPerf = sizeof(MVWordTablePerf) / sizeof(MVWordTablePerf[0]);
