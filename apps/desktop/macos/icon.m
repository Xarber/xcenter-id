// SPDX-License-Identifier: AGPL-3.0-only
#import <AppKit/AppKit.h>
#import <copyfile.h>

static NSImage *protectedFolderIcon(NSString *symbol, NSString *destination) {
    NSImage *folder = [NSWorkspace.sharedWorkspace iconForFile:destination];
    NSImage *glyph = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:nil];
    if (!folder || !glyph) return nil;
    NSImage *result = [[NSImage alloc] initWithSize:NSMakeSize(512, 512)];
    [result lockFocus];
    [folder drawInRect:NSMakeRect(0, 0, 512, 512)];
    NSRect badgeBounds = NSMakeRect(164, 113, 184, 184);
    [[NSColor colorWithSRGBRed:0.08 green:0.24 blue:0.43 alpha:0.94] setFill];
    [[NSBezierPath bezierPathWithRoundedRect:badgeBounds xRadius:42 yRadius:42] fill];
    NSImage *whiteGlyph = [glyph imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPaletteColors:@[NSColor.whiteColor]]];
    [whiteGlyph drawInRect:NSMakeRect(204, 153, 104, 104)];
    [result unlockFocus];
    return result;
}

int main(void) {
    @autoreleasepool {
        NSData *input = [[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile];
        if (input.length > 3*1024*1024) return 2;
        NSDictionary *request = [NSJSONSerialization JSONObjectWithData:input options:0 error:nil];
        NSString *destination = request[@"destination"], *kind = request[@"kind"];
        if (![destination isKindOfClass:NSString.class] || ![destination isAbsolutePath] ||
            [[destination pathComponents] containsObject:@".."]) return 2;
        if ([kind isEqualToString:@"alias"]) {
            NSString *target = request[@"target"];
            if (![target isKindOfClass:NSString.class] || ![target hasPrefix:@"/Volumes/"] ||
                [[target pathComponents] containsObject:@".."]) return 2;
            NSURL *url = [NSURL fileURLWithPath:target isDirectory:YES];
            NSData *bookmark = [url bookmarkDataWithOptions:NSURLBookmarkCreationSuitableForBookmarkFile includingResourceValuesForKeys:nil relativeToURL:nil error:nil];
            if (!bookmark || ![NSURL writeBookmarkData:bookmark toURL:[NSURL fileURLWithPath:destination] options:0 error:nil]) return 1;
        } else if (![kind isEqualToString:@"folder"]) return 2;
        if ([request[@"clear"] boolValue] && [kind isEqualToString:@"folder"]) return [NSWorkspace.sharedWorkspace setIcon:nil forFile:destination options:0] ? 0 : 1;
        NSImage *image = nil;
        if ([request[@"icon"] isKindOfClass:NSString.class]) {
            NSData *data = [[NSData alloc] initWithBase64EncodedString:request[@"icon"] options:0];
            if (data.length <= 2*1024*1024) image = [[NSImage alloc] initWithData:data];
            if (image.size.width > 4096 || image.size.height > 4096) image = nil;
        }
        if (!image) {
            NSDictionary *symbols = @{@"person":@"person.crop.circle.fill",@"app":@"app.fill",@"secure":@"lock.fill",@"hidden":@"eye.slash.fill"};
            NSString *symbol = symbols[request[@"fallback"] ?: @""];
            if ([request[@"fallback"] isEqual:@"secure"] || [request[@"fallback"] isEqual:@"hidden"]) image = protectedFolderIcon(symbol, destination);
            else if (symbol) image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:@"Folder"];
        }
        if (image && ![NSWorkspace.sharedWorkspace setIcon:image forFile:destination options:0]) return 1;
        if ([request[@"metadata"] boolValue]) {
            NSString *sidecar = [destination stringByAppendingString:@".metadata"];
            NSString *icon = [destination stringByAppendingPathComponent:@"Icon\r"];
            NSString *resource = [destination stringByAppendingString:@".resource"];
            if (!image || copyfile(destination.fileSystemRepresentation, sidecar.fileSystemRepresentation, NULL, COPYFILE_PACK|COPYFILE_METADATA) ||
                copyfile(icon.fileSystemRepresentation, resource.fileSystemRepresentation, NULL, COPYFILE_PACK|COPYFILE_METADATA)) return 1;
        }
        return 0;
    }
}
