// The words of the pool in Tools and of the sheet a run in lanes starts from: the same table as `WordsTable.m`, in a file
// of its own. A pool, a lane and a shard keep their English names, as the Turkish docs keep them.
#import "Words.h"

const MVWordRow MVWordTablePool[] = {
    {"Pool", "Pool"},
    {"Boot the Pool", "Pool'u Başlat"},
    {"Bring each kind up to its target: the pool's own devices first, then new copies.", "Her türden hedef sayıda cihaz başlatır: önce pool'un kendi cihazlarını, yetmezse yeni kopyaları."},
    {"Reading the pool", "Pool okunuyor"},
    {"Nothing to copy", "Kopyalanacak cihaz yok"},
    {"Set a target", "Hedef sayı gerekli"},
    {"To add one, this Mac needs a simulator or an emulator that is shut down, to copy.", "Eklemek için bu Mac'te kopyalanacak, kapalı bir simulator ya da emulator gerekiyor."},
    {"Boot", "Başlat"},
    {"Boot Anyway", "Yine de Başlat"},
    {"Shut Down the Pool", "Pool'u Kapat"},
    {"Shut down what the pool booted, and keep its copies to boot again.", "Pool'un başlattıklarını kapatın, kopyalarını yeniden başlatmak için saklayın."},
    {"Remove the Pool", "Pool'u Kaldır"},
    {"Delete the pool's devices and what their apps hold, after you say yes.", "Pool'un cihazlarını ve uygulamalarının tuttuklarını, siz evet dedikten sonra silin."},
    {"Remove the Pool?", "Pool kaldırılsın mı?"},
    {"Its %@ devices are shut down and deleted, with what their apps hold. Nothing else is touched.", "%@ cihazı, uygulamalarının tuttuklarıyla birlikte kapatılıp silinir. Başka hiçbir şeye dokunulmaz."},
    {"Its one device is shut down and deleted, with what its apps hold. Nothing else is touched.", "Tek cihazı, uygulamalarının tuttuklarıyla birlikte kapatılıp silinir. Başka hiçbir şeye dokunulmaz."},
    {"Run Flows in Lanes", "Flow'ları Lane'lerde Çalıştır"},
    {"Share a folder's flows among devices, a lane each, and open one page at the end.", "Bir klasörün flow'larını her biri bir lane olan cihazlar arasında paylaştırın ve sonda tek bir sayfa açın."},
    {"Run…", "Çalıştır…"},
    {"Run Anyway", "Yine de Çalıştır"},
    {"Needs a pool", "Pool gerekiyor"},
    {"The pool is up.", "Pool açık."},
    {"The pool is shut down.", "Pool kapatıldı."},
    {"The pool is removed.", "Pool kaldırıldı."},
    // what the pool holds, as `pool status` says it
    {"The pool has no device yet.", "Pool'da henüz cihaz yok."},
    {"Free", "Boşta"},
    {"In use by %@ since %@", "%2$@ saatinden beri %1$@ kullanıyor"},
    {"Waiting for %@: %@, since %@", "%1$@ için sırada: %2$@, %3$@ saatinden beri"},
    {"Process ID %@", "Süreç kimliği %@"},
    {"This Mac: %@ free, load %@, at most %@ devices up for its %@ cores", "Bu Mac: %1$@ boş, yük %2$@, %4$@ çekirdeği için en çok %3$@ cihaz açık"},
    {"Xcode and xcrun simctl list show the pool's simulators, named appdyno-pool-N.", "Xcode ve xcrun simctl list, pool'un simulator'larını appdyno-pool-N adıyla gösterir."},
    {"Target %@ · Running %@", "Hedef %1$@ · Çalışan %2$@"},
    {"Copied from", "Kopyalandığı cihaz"},
    {"Lanes", "Lane'ler"},
    // the sheet a run in lanes starts from
    {"The pool's simulators", "Pool'un simulator'ları"},
    {"The pool's emulators", "Pool'un emulator'ları"},
    {"Devices that run", "Çalışan cihazlar"},
    {"%@ lanes", "%@ lane"},
    {"1 lane", "1 lane"},
    {"Every file on each device", "Her dosya her cihazda"},
    {"Shard", "Shard"},
    {"None, or i/n as 1/4", "Yok, ya da 1/4 gibi i/n"},
    {"Measure the files tagged perf after the lanes", "Lane'lerden sonra perf etiketli dosyaları ölç"},
    // the run page's word for a file its device kept from running
    {"Not run: its device did not open.", "Çalışmadı: cihazı açılmadı."},
};
const size_t MVWordCountPool = sizeof(MVWordTablePool) / sizeof(MVWordTablePool[0]);
