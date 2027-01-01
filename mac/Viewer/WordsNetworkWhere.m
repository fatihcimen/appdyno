// The words of the conditions of the Network window's list. Their sentences are filled by name alone and are no shapes
// another sentence is read by: `%@ is %@` would take half of what the app says.
#import "Words.h"

const MVWordRow MVWordTableNetworkWhere[] = {
    // where one is asked from, and the row they stand in
    {"Add Condition…", "Koşul Ekle…"},
    {"Add as Condition", "Koşul Olarak Ekle"},
    {"Show as Column", "Sütun Olarak Göster"},
    {"Add Column…", "Sütun Ekle…"},
    {"Add Column", "Sütun Ekle"},
    {"Remove Column", "Sütunu Kaldır"},
    {"A list takes 12 columns of your own. Remove one first", "Listeye en çok 12 sütun ekleyebilirsiniz. Önce birini kaldırın"},
    {"Copy as Kotlin", "Kotlin Olarak Kopyala"},
    {"Copy as Python", "Python Olarak Kopyala"},
    {"Copy as Kotlin with Real Values", "Gerçek Değerlerle Kotlin Olarak Kopyala"},
    {"Copy as Python with Real Values", "Gerçek Değerlerle Python Olarak Kopyala"},
    // a cURL command pasted in a new request
    {"You can paste a cURL command here", "Buraya bir cURL komutu yapıştırabilirsiniz"},
    {"Filled in from the cURL command", "cURL komutundan dolduruldu"},
    {"Filled in from the cURL command, without %@, which cannot be sent from here", "cURL komutundan dolduruldu; buradan gönderilemeyen şunlar dışarıda kaldı: %@"},
    // the line of when the requests came
    {"Requests over time", "Zaman içinde istekler"},
    {"Draw a stretch of time to list only its requests", "Yalnızca o andaki istekleri listelemek için bir zaman aralığı çizin"},
    {"Show Request Density", "İstek Yoğunluğunu Göster"},
    {"Hide Request Density", "İstek Yoğunluğunu Gizle"},
    {"It stands over a list of 20 requests or more", "20 ya da daha çok istekten oluşan bir listenin üstünde durur"},
    {"Conditions", "Koşullar"},
    {"Condition", "Koşul"},
    {"Condition %@", "%@. koşul"},
    {"Conditions narrow a list, and no request is listed yet", "Koşullar listeyi daraltır; henüz listelenen istek yok"},
    {"The capture ended, and nothing of it was kept to look in", "Yakalama bitti ve aranacak bir şey saklanmadı"},
    {"Whether a request fits all of the conditions or any one", "İsteğin koşulların hepsine mi, yoksa birine mi uyacağı"},
    {"All Conditions", "Koşulların Hepsi"},
    {"Any Condition", "Koşullardan Biri"},
    {"All of", "Hepsi"},
    {"Any of", "Biri"},
    {"Removes all of the conditions", "Koşulların hepsini kaldırır"},
    // what one is of, beside the list's own columns
    {"Header name", "Başlık adı"},
    {"JSON Value", "JSON Değeri"},
    // how it compares, as its form offers it
    {"Comparison", "Karşılaştırma"},
    {"is", "eşittir"},
    {"is not", "eşit değildir"},
    {"contains", "içerir"},
    {"does not contain", "içermez"},
    {"starts with", "ile başlar"},
    {"ends with", "ile biter"},
    {"is over", "üzerindedir"},
    {"is under", "altındadır"},
    {"is there", "vardır"},
    {"is not there", "yoktur"},
    // and as its chip says it
    {"%@ is %@", "%1$@: %2$@"},
    {"%@ is not %@", "%1$@ %2$@ değil"},
    {"%@ contains “%@”", "%1$@ “%2$@” içeriyor"},
    {"%@ does not contain “%@”", "%1$@ “%2$@” içermiyor"},
    {"%@ starts with “%@”", "%1$@ “%2$@” ile başlıyor"},
    {"%@ ends with “%@”", "%1$@ “%2$@” ile bitiyor"},
    {"%@ is over %@", "%1$@ %2$@ üzerinde"},
    {"%@ is under %@", "%1$@ %2$@ altında"},
    {"%@ is there", "%@ var"},
    {"%@ is not there", "%@ yok"},
    // what cannot be asked as it is written
    {"Write a path, such as $.items[0].id", "Bir yol yazın; örneğin $.items[0].id"},
    {"Write a time, such as 500 ms or 2 s", "Bir süre yazın; örneğin 500 ms ya da 2 sn"},
    {"Write a size, such as 20 KB", "Bir boyut yazın; örneğin 20 KB"},
    {"Write a status, such as 404", "Bir durum yazın; örneğin 404"},
    {"Write a status, such as 404 or 5xx", "Bir durum yazın; örneğin 404 ya da 5xx"},
    {"Write a number", "Bir sayı yazın"},
    // those kept under a name
    {"Saved Filters", "Kayıtlı Filtreler"},
    {"Save Filter", "Filtreyi Kaydet"},
    {"Keeps these conditions under a name, for other captures too", "Bu koşulları başka yakalamalarda da kullanmanız için bir adla saklar"},
    {"Rename…", "Yeniden Adlandır…"},
    {"“%@” is deleted", "“%@” silindi"},
};
const size_t MVWordCountNetworkWhere = sizeof(MVWordTableNetworkWhere) / sizeof(MVWordTableNetworkWhere[0]);
