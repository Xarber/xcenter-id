// SPDX-License-Identifier: AGPL-3.0-only
#import <Foundation/Foundation.h>
#import <NetFS/NetFS.h>
#import <sys/mount.h>

int main(void) {
    @autoreleasepool {
        NSData *input = [[NSFileHandle fileHandleWithStandardInput] readDataToEndOfFile];
        NSDictionary *request = [NSJSONSerialization JSONObjectWithData:input options:0 error:nil];
        NSURL *url = [NSURL URLWithString:request[@"url"]];
        NSString *password = request[@"password"];
        if (![url.scheme isEqualToString:@"http"] || ![url.host isEqualToString:@"127.0.0.1"] ||
            !url.port || ![password isKindOfClass:[NSString class]]) return 2;
        NSMutableDictionary *openOptions = [@{
            (__bridge NSString *)kNAUIOptionKey: (__bridge NSString *)kNAUIOptionNoUI,
            (__bridge NSString *)kNetFSAllowLoopbackKey: @YES,
            (__bridge NSString *)kNetFSNoUserPreferencesKey: @YES
        } mutableCopy];
        NSMutableDictionary *mountOptions = [@{
            (__bridge NSString *)kNetFSSoftMountKey: @YES,
            (__bridge NSString *)kNetFSMountFlagsKey: @(MNT_NOSUID | MNT_NODEV | MNT_NOEXEC)
        } mutableCopy];
        CFArrayRef paths = NULL;
        int status = NetFSMountURLSync((__bridge CFURLRef)url, NULL, CFSTR("xcenter"),
            (__bridge CFStringRef)password, (__bridge CFMutableDictionaryRef)openOptions,
            (__bridge CFMutableDictionaryRef)mountOptions, &paths);
        if (status || !paths || CFArrayGetCount(paths) != 1) {
            fprintf(stderr, "Mount failed (%d)\n", status);
            if (paths) CFRelease(paths);
            return 1;
        }
        NSString *path = [(__bridge NSArray *)paths firstObject];
        puts(path.UTF8String);
        CFRelease(paths);
        return 0;
    }
}
