// The words the Inspector's Logs, Data, Views and Apps panes say of a wait, a search and what they show, in English and in
// Turkish. A part of the table of words, as `WordsTable.m` says.
#import "Words.h"

const MVWordRow MVWordTableInspector[] = {
    // Logs: the app's first line awaited, and how many times the search's words stand in the lines kept
    {"Waiting for the app's first line…", "Uygulamanın ilk satırı bekleniyor…"},
    {"No matches", "Eşleşme yok"},
    {"1 match", "1 eşleşme"},
    {"%@ matches", "%@ eşleşme"},
    // Data: a search of the part shown that keeps no row, a write that quits the app, and a table's rows in a grid
    {"No match for “%@”", "“%@” için eşleşme yok"},
    {"Writing quits %@", "Yazmak için %@ kapatılır"},
    {"The rows of the table", "Tablonun satırları"},
    {"Copy as CSV", "CSV Olarak Kopyala"},
    // Views: what a drag and a click do on the picture, and the views turned back to face a person
    {"Drag to turn · Click again for the view behind", "Döndürmek için sürükleyin · Arkadaki görünüm için yeniden tıklayın"},
    {"Face Front", "Önden Göster"},
    {"Turns the views to face you, as the screen shows them", "Görünümleri ekranın gösterdiği gibi size çevirir"},
    // Apps: the list awaited, and a filter that finds none
    {"Reading apps…", "Uygulamalar okunuyor…"},
    {"No app matches “%@”", "“%@” ile eşleşen uygulama yok"},
};
const size_t MVWordCountInspector = sizeof(MVWordTableInspector) / sizeof(MVWordTableInspector[0]);
