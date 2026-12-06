// SPDX-License-Identifier: AGPL-3.0-only
#import <AppKit/AppKit.h>

int main(void) {
    @autoreleasepool {
        NSData *input = [[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile];
        if (input.length > 3*1024*1024) return 2;
        NSDictionary *request = [NSJSONSerialization JSONObjectWithData:input options:0 error:nil];
        NSString *target = request[@"target"], *destination = request[@"destination"];
        if (![target isKindOfClass:NSString.class] || ![destination isKindOfClass:NSString.class] ||
            ![target hasPrefix:@"/Volumes/X-Center-ID"] || [target.lastPathComponent isEqualToString:@".."]) return 2;
        NSURL *url = [NSURL fileURLWithPath:target isDirectory:YES];
        NSData *bookmark = [url bookmarkDataWithOptions:NSURLBookmarkCreationSuitableForBookmarkFile includingResourceValuesForKeys:nil relativeToURL:nil error:nil];
        if (!bookmark || ![NSURL writeBookmarkData:bookmark toURL:[NSURL fileURLWithPath:destination] options:0 error:nil]) return 1;
        NSImage *image = nil;
        if ([request[@"icon"] isKindOfClass:NSString.class]) {
            NSData *png = [[NSData alloc] initWithBase64EncodedString:request[@"icon"] options:0];
            if (png.length <= 2*1024*1024) image = [[NSImage alloc] initWithData:png];
            if (image.size.width > 4096 || image.size.height > 4096) image = nil;
        }
        if (image && ![NSWorkspace.sharedWorkspace setIcon:image forFile:destination options:0]) return 1;
        return 0;
    }
}
