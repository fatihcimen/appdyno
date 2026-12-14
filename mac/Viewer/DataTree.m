// The Data pane's rows, as its outline lists them: the app's files as the tree they stand in, each preferences file over
// its keys, each database over its tables; what the parent does not read, and a part with nothing in it, said.
#import "DataPane.h"
#import "Words.h"

NSString *MVDataRowsOf(NSDictionary *table) {
  return MVFormat([table[@"rows"] integerValue] == 1 ? @"%@ row" : @"%@ rows", @[[table[@"rows"] stringValue] ?: @"0"]);
}

/// A folder by what its files come to, a folder of nothing said to be empty: it said 0 B, 0 files.
static NSString *sizeOf(NSDictionary *entry) {
  if (![entry[@"folder"] boolValue]) return [entry[@"size"] description] ?: @"";
  NSInteger files = [entry[@"files"] integerValue];
  return files == 0 ? MVWord(@"Empty") : MVFormat(files == 1 ? @"%@, %@ file" : @"%@, %@ files", @[entry[@"size"] ?: @"", @(files).stringValue]);
}

NSArray<MVOutlineRow *> *MVDataTree(NSArray<NSDictionary *> *entries) {
  NSMutableDictionary<NSString *, MVOutlineRow *> *byPath = [NSMutableDictionary dictionaryWithCapacity:entries.count];
  NSMutableDictionary<NSString *, NSMutableArray<MVOutlineRow *> *> *under = [NSMutableDictionary dictionary];
  for (NSDictionary *e in entries) {
    NSString *path = [e[@"path"] isKindOfClass:NSString.class] ? e[@"path"] : nil;
    if (!path.length) continue;
    BOOL folder = [e[@"folder"] boolValue];
    MVOutlineRow *row = [MVOutlineRow rowKeyed:[@"f:" stringByAppendingString:path] title:path.lastPathComponent detail:sizeOf(e) symbol:folder ? @"folder" : @"doc"];
    row.help = path;
    byPath[path] = row;
    if (folder) under[path] = [NSMutableArray array];
  }
  // each under the folder it stands in, as the parent lists them, wherever that folder came in the list
  NSMutableArray<MVOutlineRow *> *top = [NSMutableArray array];
  for (NSDictionary *e in entries) {
    NSString *path = [e[@"path"] isKindOfClass:NSString.class] ? e[@"path"] : nil;
    MVOutlineRow *row = path ? byPath[path] : nil;
    if (!row) continue;
    NSMutableArray *folder = under[path.stringByDeletingLastPathComponent];
    [folder ?: top addObject:row];
  }
  for (NSString *path in under) byPath[path].children = under[path];
  return top;
}

NSArray<MVOutlineRow *> *MVDataPrefRows(NSDictionary *_Nullable told) {
  NSMutableArray<MVOutlineRow *> *rows = [NSMutableArray array];
  for (NSDictionary *file in told[@"files"] ?: @[]) {
    NSArray *prefs = file[@"prefs"] ?: @[];
    MVOutlineRow *named = [MVOutlineRow rowKeyed:[@"pf:" stringByAppendingString:file[@"name"]] title:file[@"name"] detail:prefs.count ? nil : MVWord(@"Empty") symbol:@"doc.text"];
    NSMutableArray<MVOutlineRow *> *keys = [NSMutableArray arrayWithCapacity:prefs.count];
    for (NSDictionary *p in prefs) [keys addObject:[MVOutlineRow rowKeyed:[NSString stringWithFormat:@"p:%@\n%@", file[@"name"], p[@"key"]] title:p[@"key"] detail:[NSString stringWithFormat:@"%@  ·  %@", p[@"type"], p[@"value"]] symbol:@"key"]];
    named.children = prefs.count ? keys : nil;
    [rows addObject:named];
  }
  if (told && ![told[@"files"] count]) [rows addObject:[MVOutlineRow rowKeyed:@"pn:" title:MVWord(@"No preferences file") detail:nil symbol:@"key"]];
  NSArray<NSString *> *unread = told[@"unread"] ?: @[];
  if (!unread.count) return rows;
  MVOutlineRow *notRead = [MVOutlineRow rowKeyed:@"pu:" title:MVWord(@"Not read") detail:nil symbol:@"lock"];
  NSMutableArray<MVOutlineRow *> *lines = [NSMutableArray array];
  for (NSString *line in unread) [lines addObject:[MVOutlineRow rowKeyed:[@"pu:" stringByAppendingString:line] title:line detail:nil symbol:@"lock"]];
  notRead.children = lines;
  [rows addObject:notRead];
  return rows;
}

NSArray<MVOutlineRow *> *MVDataSqlRows(NSDictionary *_Nullable told) {
  NSMutableArray<MVOutlineRow *> *rows = [NSMutableArray array];
  for (NSDictionary *db in told[@"databases"] ?: @[]) {
    // its file's name: a simulator's path, Library/Caches/<the app's id>/Cache.db, was cut off at the Inspector's width
    NSString *name = [db[@"path"] lastPathComponent];
    MVOutlineRow *named = [MVOutlineRow rowKeyed:[@"d:" stringByAppendingString:db[@"path"]] title:[db[@"system"] boolValue] ? MVFormat(@"%@, kept by the system", @[name]) : name detail:nil symbol:@"cylinder"];
    named.help = db[@"path"];
    NSMutableArray<MVOutlineRow *> *tables = [NSMutableArray array];
    for (NSDictionary *t in db[@"tables"]) [tables addObject:[MVOutlineRow rowKeyed:[NSString stringWithFormat:@"t:%@\n%@", db[@"path"], t[@"name"]] title:t[@"name"] detail:MVDataRowsOf(t) symbol:@"tablecells"]];
    named.children = tables;
    [rows addObject:named];
  }
  if (told && ![told[@"databases"] count]) [rows addObject:[MVOutlineRow rowKeyed:@"dn:" title:MVWord(@"No SQLite database") detail:nil symbol:@"tablecells"]];
  return rows;
}
