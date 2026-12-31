// The words the Inspector's Logs, Data, Views and Apps panes say of a wait, a search and what they show, in English and in
// Turkish. A part of the table of words, as `WordsTable.m` says.
#import "Words.h"

const MVWordRow MVWordTableInspector[] = {
    // the name of the tab shown, which opens a menu of them all
    {"Shows another part of the Inspector", "Denetçinin başka bir bölümünü gösterir"},
    // Logs: the app's first line awaited, and how many times the search's words stand in the lines kept
    {"Waiting for the app's first line", "Uygulamanın ilk satırı bekleniyor"},
    {"Lines show here as the app writes them.", "Satırlar, uygulama yazdıkça burada görünür."},
    {"No matches", "Eşleşme yok"},
    {"1 match", "1 eşleşme"},
    {"%@ matches", "%@ eşleşme"},
    {"Searching the log", "Logda aranıyor"},
    // Data: a search of the part shown that keeps no row, a write that quits the app, and a table's rows in a grid
    {"No match for “%@”", "“%@” için eşleşme yok"},
    {"Writing quits %@", "Yazmak için %@ kapatılır"},
    {"The rows of the table", "Tablonun satırları"},
    {"Copy as CSV", "CSV Olarak Kopyala"},
    // Views: what a drag and a click do on the picture, and the views turned back to face a person
    {"Drag to turn · Click again for the view behind", "Döndürmek için sürükleyin · Arkadaki görünüm için yeniden tıklayın"},
    {"Face Front", "Önden Göster"},
    {"Turns the views to face you, as the screen shows them", "Görünümleri ekranın gösterdiği gibi size çevirir"},
    // Apps: the list awaited, a filter that finds none, and none of a person's own, with what to do about it
    {"Reading the apps", "Uygulamalar okunuyor"},
    {"No apps of your own yet", "Henüz size ait uygulama yok"},
    {"Drop a build here, or choose Install…", "Bir derlemeyi buraya bırakın ya da Kur… düğmesini kullanın."},
    {"No app matches “%@”", "“%@” ile eşleşen uygulama yok"},
    // Accessibility: ⋯, a baseline's write taken back, and a check stopped
    {"Check With Settings", "Ayarlarla Denetle"},
    {"Check With One Setting", "Tek Ayarla Denetle"},
    {"Update Baseline", "Baseline'ı Güncelle"},
    {"A check with one setting, and the baseline file", "Tek ayarla denetim ve baseline dosyası"},
    {"Nothing was checked with settings", "Ayarlarla hiçbir şey denetlenmedi"},
    {"The baseline file is as it was", "Baseline dosyası eski haline döndü"},
    {"The baseline file was changed since, and stays as it is", "Baseline dosyası o zamandan beri değişti, olduğu gibi kaldı"},
    {"The rest were not tried", "Gerisi denenmedi"},
    {"Not tried: stopped", "Denenmedi: durduruldu"},
    {"and %@ more", "ve %@ tane daha"},
    // the line of state, how many first
    {"1 app", "1 uygulama"},
    {"%@ apps", "%@ uygulama"},
    {", %@ of them yours", ", %@ tanesi sizin"},
};
const size_t MVWordCountInspector = sizeof(MVWordTableInspector) / sizeof(MVWordTableInspector[0]);
