// Rows that each run a command of the hub's table, on whichever page they stand: a press asks the parent for the run, or to
// stop the one under way, and what the parent says of it goes to its row.
#import "Place.h"

NS_ASSUME_NONNULL_BEGIN

NS_SWIFT_UI_ACTOR
@interface MVToolRows : NSObject
/// A row: the command's name, its title, what it does, what it cannot run without, and the word on its button. With no
/// title it is the last row of a form: the sentence, the button, and what comes of it under the two.
- (MVToolRow *)add:(NSArray<NSString *> *)about;
- (nullable MVToolRow *)rowNamed:(NSString *)name;
@property(nonatomic, readonly) NSArray<MVToolRow *> *all;
/// A row was pressed with no run of it under way: what its run asks with, or nil where nothing is to be asked now. With no
/// `name` in it the run is the row's own command.
@property(nonatomic, copy, nullable) NSDictionary *_Nullable (^onRun)(MVToolRow *row);
/// A row's details were shown or put away: the rows are as tall as they now say.
@property(nonatomic, copy, nullable) dispatch_block_t onSize;
/// What the parent says of a run, `on` the device it is of. The row as its run ends, and nil till then. A command that
/// does what its preview showed is told by the preview's row.
- (nullable MVToolRow *)heard:(NSDictionary *)run on:(nullable NSString *)device;
@end

NS_ASSUME_NONNULL_END
