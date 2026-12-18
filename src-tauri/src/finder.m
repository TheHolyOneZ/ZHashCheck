// SPDX-License-Identifier: GPL-3.0-or-later
#import <AppKit/AppKit.h>

typedef void (*SelectionHandler)(const char *first, const char *second);

@interface ZHashCompareService : NSObject
@property(nonatomic) SelectionHandler handler;
@end

@implementation ZHashCompareService
- (void)compareSelection:(NSPasteboard *)pasteboard
                userData:(NSString *)userData
                   error:(NSString **)error {
    NSArray<NSURL *> *urls = [pasteboard readObjectsForClasses:@[NSURL.class]
        options:@{NSPasteboardURLReadingFileURLsOnlyKey: @YES}];
    NSMutableArray<NSString *> *paths = [NSMutableArray array];
    for (NSURL *url in urls) {
        if (url.isFileURL && url.path) [paths addObject:url.path];
    }
    if (!paths.count) {
        id names = [pasteboard propertyListForType:@"NSFilenamesPboardType"];
        if ([names isKindOfClass:NSArray.class]) {
            for (id path in names) {
                if ([path isKindOfClass:NSString.class] && [path isAbsolutePath]) {
                    [paths addObject:path];
                }
            }
        }
    }
    if (paths.count < 1 || paths.count > 2) {
        if (error) *error = @"Select one or two files or folders to compare.";
        return;
    }
    self.handler(paths[0].UTF8String, paths.count == 2 ? paths[1].UTF8String : NULL);
    [NSApp activateIgnoringOtherApps:YES];
}
@end

void install_compare_service(SelectionHandler handler) {
    NSApplication *application = [NSApplication sharedApplication];
    ZHashCompareService *provider = [ZHashCompareService new];
    provider.handler = handler;
    application.servicesProvider = provider;
}
