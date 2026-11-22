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
};
const size_t MVWordCountNetwork = sizeof(MVWordTableNetwork) / sizeof(MVWordTableNetwork[0]);
