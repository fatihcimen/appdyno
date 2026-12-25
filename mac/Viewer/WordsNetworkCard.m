// The words of a request's card in the Network window: the same table as `WordsTable.m`, in a file of its own.
#import "Words.h"

const MVWordRow MVWordTableNetworkCard[] = {
    // a body, and how it is shown
    {"Tree", "Ağaç"},
    {"Shape", "Yapı"},
    {"Each value on a row of its own, opened and closed", "Her değer kendi satırında, açılıp kapanır"},
    {"As it was sent, a value to a line", "Gönderildiği gibi, her satırda bir değer"},
    {"Its keys and the type of each, without the values", "Anahtarları ve türleri, değerleri olmadan"},
    {"The body as a tree", "Ağaç olarak gövde"},
    {"The body as text", "Metin olarak gövde"},
    {"Copies the body as it was sent", "Gövdeyi gönderildiği gibi kopyalar"},
    {"%@ key", "%@ anahtar"},
    {"%@ keys", "%@ anahtar"},
    {"%@ item", "%@ öğe"},
    {"%@ items", "%@ öğe"},
    // its head
    {"Mock", "Sahtele"},
    {"No answer", "Yanıt yok"},
    // its tabs, and how its time was spent
    {"The parts of the request", "İsteğin bölümleri"},
    {"More Tabs", "Diğer Sekmeler"},
    {"Show Next Tab", "Sonraki Sekmeyi Göster"},
    {"Show Previous Tab", "Önceki Sekmeyi Göster"},
    {"Timing", "Zamanlama"},
    {"When it was made and how it was connected", "Ne zaman yapıldığı ve nasıl bağlandığı"},
    {"Phases", "Aşamalar"},
    {"This way of capturing measures none", "Bu yakalama yolu aşama ölçmez"},
    {"Connection", "Bağlantı"},
    {"Protocol", "Protokol"},
    {"On the wire", "Hattan geçen"},
    // what was sent
    {"What the request asks", "İsteğin istedikleri"},
    {"Operation", "İşlem"},
    // names and what each holds
    {"The headers", "Başlıklar"},
    {"Hidden", "Gizli"},
    {"Hidden as it was read. Show Real Values in More shows it.", "Okunurken gizlendi. Diğer menüsündeki Gerçek Değerleri Göster onu gösterir."},
    {"Copy Name and Value", "Adı ve Değeri Kopyala"},
    {"Find in Headers", "Başlıklarda Bul"},
    // what is looked for in it
    {"%@ of %@", "%1$@ / %2$@"},
    {"Not found", "Bulunamadı"},
    // one value of it
    {"The path of the value chosen. Click to copy it.", "Seçilen değerin yolu. Kopyalamak için tıklayın."},
    {"Path copied", "Yol kopyalandı"},
    {"Copy Value", "Değeri Kopyala"},
    {"Copy Path", "Yolu Kopyala"},
    {"Copy Key and Value", "Anahtarı ve Değeri Kopyala"},
    {"Show Only Requests With This Value", "Yalnızca Bu Değeri İçeren İstekleri Göster"},
    {"Answer With Another Value…", "Başka Bir Değerle Yanıtla…"},
    {"Choose a value first", "Önce bir değer seçin"},
    {"This is the whole body", "Bu, gövdenin tamamı"},
    {"A key on its way cannot stand in a path", "Yolundaki bir anahtar yolda yazılamıyor"},
    {"Its value is hidden", "Değeri gizli"},
    {"It holds other values", "İçinde başka değerler var"},
    {"A rule changes an answer, not what was sent", "Kural yanıtı değiştirir, gönderileni değil"},
};
const size_t MVWordCountNetworkCard = sizeof(MVWordTableNetworkCard) / sizeof(MVWordTableNetworkCard[0]);
