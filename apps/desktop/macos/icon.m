// SPDX-License-Identifier: AGPL-3.0-only
#import <AppKit/AppKit.h>
#import <ImageIO/ImageIO.h>
#import <copyfile.h>

static CGImageRef renderedBitmapCGImage(NSImage *image, NSInteger size) {
    NSBitmapImageRep *rep = [[NSBitmapImageRep alloc] initWithBitmapDataPlanes:NULL
        pixelsWide:size pixelsHigh:size bitsPerSample:8 samplesPerPixel:4
        hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    if (!rep) return NULL;
    [NSGraphicsContext saveGraphicsState];
    NSGraphicsContext *ctx = [NSGraphicsContext graphicsContextWithBitmapImageRep:rep];
    if (ctx) {
        [NSGraphicsContext setCurrentContext:ctx];
        [image drawInRect:NSMakeRect(0, 0, size, size) fromRect:NSZeroRect operation:NSCompositingOperationCopy fraction:1.0];
    }
    [NSGraphicsContext restoreGraphicsState];
    return rep.CGImage;
}

static BOOL writeVolumeIcns(NSImage *image, NSString *outputPath) {
    NSURL *url = [NSURL fileURLWithPath:outputPath];
    CGImageDestinationRef dest = CGImageDestinationCreateWithURL((__bridge CFURLRef)url, CFSTR("com.apple.icns"), 1, NULL);
    if (!dest) return NO;
    NSRect rect = NSMakeRect(0, 0, 512, 512);
    CGImageRef cg = [image CGImageForProposedRect:&rect context:nil hints:nil];
    if (!cg || CGImageGetWidth(cg) > 512 || CGImageGetHeight(cg) > 512) cg = renderedBitmapCGImage(image, 512);
    BOOL ok = NO;
    if (cg) {
        CGImageDestinationAddImage(dest, cg, NULL);
        ok = CGImageDestinationFinalize(dest);
    }
    CFRelease(dest);
    return ok;
}

static NSImage *protectedFolderIcon(NSString *symbol, NSString *destination) {
    NSImage *folder = [NSWorkspace.sharedWorkspace iconForFile:destination];
    NSImage *glyph = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:nil];
    if (!folder || !glyph) return nil;
    NSImage *result = [[NSImage alloc] initWithSize:NSMakeSize(512, 512)];
    [result lockFocus];
    [folder drawInRect:NSMakeRect(0, 0, 512, 512)];
    NSRect badgeBounds = NSMakeRect(128, 83, 256, 256);
    [[NSColor colorWithSRGBRed:0.08 green:0.24 blue:0.43 alpha:0.94] setFill];
    [[NSBezierPath bezierPathWithRoundedRect:badgeBounds xRadius:42 yRadius:42] fill];
    NSImage *whiteGlyph = [glyph imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPaletteColors:@[NSColor.whiteColor]]];
    [whiteGlyph drawInRect:NSMakeRect(158, 113, 196, 196)];
    [result unlockFocus];
    return result;
}

static NSImage *libraryFolderIcon(NSString *symbol, NSString *destination) {
    NSImage *folder = [NSWorkspace.sharedWorkspace iconForFile:destination];
    NSImage *glyph = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:nil];
    if (!folder || !glyph) return nil;
    NSImage *result = [[NSImage alloc] initWithSize:NSMakeSize(512, 512)];
    [result lockFocus];
    [folder drawInRect:NSMakeRect(0, 0, 512, 512)];
    NSRect badgeBounds = NSMakeRect(128, 83, 256, 256);
    [[NSColor colorWithSRGBRed:0.20 green:0.19 blue:0.52 alpha:0.94] setFill];
    [[NSBezierPath bezierPathWithRoundedRect:badgeBounds xRadius:42 yRadius:42] fill];
    NSImage *whiteGlyph = [glyph imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPaletteColors:@[NSColor.whiteColor]]];
    [whiteGlyph drawInRect:NSMakeRect(158, 113, 196, 196)];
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
        } else if (![kind isEqualToString:@"folder"] && ![kind isEqualToString:@"volume"]) return 2;
        if ([request[@"clear"] boolValue] && [kind isEqualToString:@"folder"]) return [NSWorkspace.sharedWorkspace setIcon:nil forFile:destination options:0] ? 0 : 1;
        NSImage *image = nil;
        NSString *bundlePath = request[@"bundlePath"];
        if ([kind isEqualToString:@"volume"] && [bundlePath isKindOfClass:NSString.class] && [bundlePath isAbsolutePath] &&
            ![[bundlePath pathComponents] containsObject:@".."] && [bundlePath hasSuffix:@".app"] &&
            [NSFileManager.defaultManager fileExistsAtPath:bundlePath]) {
            image = [NSWorkspace.sharedWorkspace iconForFile:bundlePath];
            if (image) [image setSize:NSMakeSize(1024, 1024)];
        }
        if (!image && [request[@"icon"] isKindOfClass:NSString.class]) {
            NSData *data = [[NSData alloc] initWithBase64EncodedString:request[@"icon"] options:0];
            if (data.length <= 2*1024*1024) image = [[NSImage alloc] initWithData:data];
            if (image.size.width > 4096 || image.size.height > 4096) image = nil;
        }
        if (!image) {
            NSDictionary *symbols = @{@"person":@"person.crop.circle.fill",@"app":@"app.fill",@"secure":@"lock.fill",@"hidden":@"eye.slash.fill"};
            NSDictionary *libraries = @{@"library":@"square.stack.3d.up.fill",@"library-photos":@"photo.fill",
                @"library-music":@"music.note",@"library-recordings":@"waveform",@"library-notes":@"note.text",
                @"library-pdfs":@"doc.text.fill",@"library-code":@"chevron.left.forwardslash.chevron.right",
                @"library-zip":@"archivebox.fill",@"library-apps":@"app.fill",@"library-vector":@"scribble",
                @"library-spreadsheets":@"tablecells.fill",@"library-presentations":@"rectangle.on.rectangle.fill",
                @"library-models":@"cube.fill"};
            NSString *fallback = request[@"fallback"] ?: @"";
            NSString *symbol = symbols[fallback];
            if ([fallback hasPrefix:@"library"]) {
                image = libraryFolderIcon(libraries[fallback] ?: libraries[@"library"], destination);
                if (!image) image = libraryFolderIcon(libraries[@"library"], destination);
            }
            else if ([fallback isEqual:@"secure"] || [fallback isEqual:@"hidden"]) image = protectedFolderIcon(symbol, destination);
            else if (symbol) image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:@"Folder"];
        }
        if (image && ![NSWorkspace.sharedWorkspace setIcon:image forFile:destination options:0]) return 1;
        if ([request[@"metadata"] boolValue]) {
            NSString *sidecar = [destination stringByAppendingString:@".metadata"];
            if (!image || copyfile(destination.fileSystemRepresentation, sidecar.fileSystemRepresentation, NULL, COPYFILE_PACK|COPYFILE_METADATA)) return 1;
            if ([kind isEqualToString:@"volume"]) {
                NSString *icns = [destination stringByAppendingString:@".icns"];
                if (!writeVolumeIcns(image, icns)) return 1;
            } else {
                NSString *icon = [destination stringByAppendingPathComponent:@"Icon\r"];
                NSString *resource = [destination stringByAppendingString:@".resource"];
                if (copyfile(icon.fileSystemRepresentation, resource.fileSystemRepresentation, NULL, COPYFILE_PACK|COPYFILE_METADATA)) return 1;
            }
        }
        return 0;
    }
}
