// The words of the Network pane's held requests and of a request sent again from this Mac: the same table as
// `WordsTable.m`, in a file of its own.
#import "Words.h"

const MVWordRow MVWordTableNetwork[] = {
    // a request a rule holds, in its row, its card and the menu of a row
    {"Held by a rule", "Bir kural tuttu"},
    {"Held before it goes", "Gitmeden önce tutuluyor"},
    {"Its answer is held", "Yanıtı tutuluyor"},
    {"Hold Requests Like This", "Bunun Gibi İstekleri Tut"},
    {"Hold Answers Like This", "Bunun Gibi Yanıtları Tut"},
    {"Its request is held. It goes on as it was in %@ s.", "İsteği tutuluyor. %@ sn içinde olduğu gibi devam eder."},
    {"Its answer is held. It goes on as it was in %@ s.", "Yanıtı tutuluyor. %@ sn içinde olduğu gibi devam eder."},
    {"Reading what it holds", "Tuttukları okunuyor"},
    {"Address", "Adres"},
    {"Headers, one a line", "Başlıklar, satır başına bir tane"},
    {"%@, not text: it goes as it came", "%@, metin değil: geldiği gibi gider"},
    {"Let Go", "Bırak"},
    {"Fail", "Başarısız Kıl"},
    {"Fail it as a rule would, before the app has it", "Uygulama almadan önce, bir kuralın yapacağı gibi başarısız kılın"},
    {"No Such Host", "Böyle Bir Host Yok"},
    {"TLS Failure", "TLS Hatası"},
    {"Stall After Headers", "Başlıklardan Sonra Beklet"},
    {"Cut Off Half Way", "Yarıda Kes"},
    // what the pane is told as it lets one go
    {"Let go", "Bırakıldı"},
    {"Let go, edited", "Düzenlenip bırakıldı"},
    {"Failed it", "Başarısız kılındı"},
    {"Holding requests like this", "Bunun gibi istekler tutuluyor"},
    {"Holding answers like this", "Bunun gibi yanıtlar tutuluyor"},
    {"That request is no longer held", "O istek artık tutulmuyor"},
    {"A held request goes only to its own host. A rule with to= sends requests elsewhere.", "Tutulan bir istek yalnızca kendi host'una gider. to= içeren bir kural istekleri başka bir yere gönderir."},
    {"Hidden values cannot be sent. Turn on Show Real Values in the More menu to edit them.", "Gizli değerler gönderilemez. Düzenlemek için Diğer menüsünde Gerçek Değerleri Göster'i açın."},
    {"That address is not a URL", "Bu adres bir URL değil"},
    // a request sent again from this Mac, from its card, and the question a method that may change things asks
    {"Repeat", "Yinele"},
    {"Edit and Repeat", "Düzenle ve Yinele"},
    {"Repeat: send it again from this Mac", "Yinele: bu Mac'ten yeniden gönder"},
    {"Send Again", "Yeniden Gönder"},
    {"Edit it, then send it again from this Mac.", "Düzenleyin, sonra bu Mac'ten yeniden gönderin."},
    {"Sent again from this Mac", "Bu Mac'ten yeniden gönderildi"},
    {"Sending it again from this Mac", "Bu Mac'ten yeniden gönderiliyor"},
    {"Send %@ %@ again from this Mac?", "%1$@ %2$@ bu Mac'ten yeniden gönderilsin mi?"},
    {"Its server acts on it again as it did the first time: an order, a payment or a message may go twice.", "Sunucusu onu ilk seferki gibi yeniden işler: bir sipariş, bir ödeme ya da bir mesaj iki kez gidebilir."},
    // a JSON body as a tree
    {"Show as Tree", "Ağaç Olarak Göster"},
    {"Show as Text", "Metin Olarak Göster"},
    {"Search JSON", "JSON'da Ara"},
    {"%@ match", "%@ eşleşme"},
    {"The body as a tree", "Ağaç olarak gövde"},
    {"Copy Value", "Değeri Kopyala"},
    {"Copy Path", "Yolu Kopyala"},
    // a picture in a body
    {"The picture it holds", "İçerdiği resim"},
    {"A picture of %@, not kept whole: one of 64 kB or less is kept to be shown here", "%@ boyutunda bir resim, bütün olarak tutulmadı: burada gösterilmek üzere yalnızca 64 kB ya da daha küçük olanı tutulur"},
    // a HAR file read in the list
    {"Open HAR…", "HAR Aç…"},
    {"Choose a HAR file to read", "Okunacak bir HAR dosyası seçin"},
    {"Reading the HAR file", "HAR dosyası okunuyor"},
    {"The HAR file is open", "HAR dosyası açık"},
    {"That HAR file holds no request", "O HAR dosyasında hiç istek yok"},
    {"That file could not be read as a HAR", "O dosya bir HAR olarak okunamadı"},
    {"The HAR file changed since it was opened. Open it again", "HAR dosyası açıldığından beri değişti. Yeniden açın"},
    {"A HAR file opened here is read only: nothing is copied, mocked or sent again from it.", "Burada açılan bir HAR dosyası salt okunurdur: ondan hiçbir şey kopyalanmaz, sahtelenmez ya da yeniden gönderilmez."},
    {"As the HAR file has them", "HAR dosyasında yazdığı gibi"},
};
const size_t MVWordCountNetwork = sizeof(MVWordTableNetwork) / sizeof(MVWordTableNetwork[0]);
