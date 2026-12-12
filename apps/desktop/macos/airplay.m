// SPDX-License-Identifier: AGPL-3.0-only

#import <AppKit/AppKit.h>
#import <AVKit/AVKit.h>
#import <AVFoundation/AVFoundation.h>
#import <CoreMedia/CoreMedia.h>
#import <CoreFoundation/CoreFoundation.h>
#import <math.h>
#import <stdio.h>
#import <string.h>

static BOOL isBoolean(id value) {
    return value &&
        CFGetTypeID((__bridge CFTypeRef)value)
            == CFBooleanGetTypeID();
}

static BOOL isNumber(id value) {
    return [value isKindOfClass:NSNumber.class]
        && !isBoolean(value);
}

static NSDictionary *readRequest(void) {
    // The parent sends exactly one bounded request.
    // No receiver capability appears in process arguments.

    char buffer[4096];

    if (!fgets(buffer, sizeof(buffer), stdin))
        return nil;

    size_t length = strlen(buffer);

    if (length == 0 || buffer[length - 1] != '\n')
        return nil;

    NSData *data = [
        NSData dataWithBytes:buffer length:length
    ];

    id decoded = [
        NSJSONSerialization JSONObjectWithData:data
        options:0 error:NULL
    ];

    if (![decoded isKindOfClass:NSDictionary.class])
        return nil;

    NSDictionary *request = decoded;

    if (request.count != 5)
        return nil;

    NSString *grant = request[@"grant"];

    if (![grant isKindOfClass:NSString.class] ||
        grant.length != 43)
        return nil;

    NSCharacterSet *allowed = [
        NSCharacterSet characterSetWithCharactersInString:
            @"ABCDEFGHIJKLMNOPQRSTUVWXYZ"
             "abcdefghijklmnopqrstuvwxyz"
             "0123456789_-"
    ];

    if ([grant rangeOfCharacterFromSet:
        allowed.invertedSet].location != NSNotFound)
        return nil;

    if (!isNumber(request[@"position"]) ||
        !isNumber(request[@"expires"]) ||
        !isBoolean(request[@"playing"]) ||
        !isBoolean(request[@"muted"]))
        return nil;

    double position = [
        request[@"position"] doubleValue
    ];

    double expires = [
        request[@"expires"] doubleValue
    ];

    double now = [
        NSDate date
    ].timeIntervalSince1970 * 1000.0;

    if (!isfinite(position) ||
        position < 0 ||
        position > 10000000 ||
        !isfinite(expires) ||
        expires <= now ||
        expires > now + 7210000)
        return nil;

    return request;
}

@interface XIDAirPlayDelegate :
    NSObject <NSApplicationDelegate, NSWindowDelegate>

@property(nonatomic, strong) NSDictionary *request;
@property(nonatomic, strong) NSWindow *window;
@property(nonatomic, strong) AVPlayer *player;
@property(nonatomic, strong) NSTimer *expirationTimer;

@end

@implementation XIDAirPlayDelegate

- (void)applicationDidFinishLaunching:
    (NSNotification *)notification {

    NSDictionary *request = self.request;
    self.request = nil;

    NSString *grant = request[@"grant"];

    // The only permitted destination is the existing
    // X-Center ID receiver capability endpoint.

    NSURL *url = [
        NSURL URLWithString:[
            @"https://id.xcenter.it/airplay-media/"
            stringByAppendingString:grant
        ]
    ];

    if (!url) {
        [NSApp terminate:nil];
        return;
    }

    self.player = [
        AVPlayer playerWithURL:url
    ];

    self.player.allowsExternalPlayback = YES;

    self.player.muted = [
        request[@"muted"] boolValue
    ];

    AVPlayerView *video = [
        [AVPlayerView alloc] initWithFrame:NSZeroRect
    ];

    video.player = self.player;
    video.controlsStyle = AVPlayerViewControlsStyleInline;
    video.showsSharingServiceButton = NO;

    video.translatesAutoresizingMaskIntoConstraints = NO;

    AVRoutePickerView *picker = [
        [AVRoutePickerView alloc]
        initWithFrame:NSMakeRect(0, 0, 40, 36)
    ];

    picker.player = self.player;
    // macOS does not expose prioritizesVideoDevices.
    // AVPlayer remains connected to the native picker.

    picker.translatesAutoresizingMaskIntoConstraints = NO;

    NSTextField *label = [
        NSTextField labelWithString:
            @"Choose an AirPlay destination"
    ];

    label.font = [
        NSFont systemFontOfSize:13
        weight:NSFontWeightMedium
    ];

    label.translatesAutoresizingMaskIntoConstraints = NO;

    NSView *root = [
        [NSView alloc] initWithFrame:NSZeroRect
    ];

    [root addSubview:label];
    [root addSubview:picker];
    [root addSubview:video];

    [NSLayoutConstraint activateConstraints:@[
        [label.leadingAnchor
            constraintEqualToAnchor:root.leadingAnchor
            constant:16],

        [label.centerYAnchor
            constraintEqualToAnchor:picker.centerYAnchor],

        [picker.topAnchor
            constraintEqualToAnchor:root.topAnchor
            constant:8],

        [picker.trailingAnchor
            constraintEqualToAnchor:root.trailingAnchor
            constant:-12],

        [picker.widthAnchor
            constraintEqualToConstant:40],

        [picker.heightAnchor
            constraintEqualToConstant:36],

        [label.trailingAnchor
            constraintLessThanOrEqualToAnchor:
                picker.leadingAnchor
            constant:-12],

        [video.topAnchor
            constraintEqualToAnchor:picker.bottomAnchor
            constant:8],

        [video.leadingAnchor
            constraintEqualToAnchor:root.leadingAnchor],

        [video.trailingAnchor
            constraintEqualToAnchor:root.trailingAnchor],

        [video.bottomAnchor
            constraintEqualToAnchor:root.bottomAnchor]
    ]];

    self.window = [
        [NSWindow alloc]
        initWithContentRect:NSMakeRect(0, 0, 820, 500)
        styleMask:
            NSWindowStyleMaskTitled |
            NSWindowStyleMaskClosable |
            NSWindowStyleMaskResizable |
            NSWindowStyleMaskMiniaturizable
        backing:NSBackingStoreBuffered
        defer:NO
    ];

    self.window.title = @"X-Center ID — AirPlay";
    self.window.minSize = NSMakeSize(460, 300);
    self.window.releasedWhenClosed = NO;
    self.window.delegate = self;
    self.window.contentView = root;

    [self.window center];
    [self.window makeKeyAndOrderFront:nil];

    [NSApp activateIgnoringOtherApps:YES];

    double position = [
        request[@"position"] doubleValue
    ];

    BOOL playing = [
        request[@"playing"] boolValue
    ];

    if (position > 0) {

        [self.player
            seekToTime:CMTimeMakeWithSeconds(position, 600)
            completionHandler:^(BOOL finished) {

                if (finished && playing) {
                    dispatch_async(
                        dispatch_get_main_queue(), ^{
                            [self.player play];
                        }
                    );
                }
            }
        ];

    } else if (playing) {
        [self.player play];
    }

    double remaining =
        (
            [request[@"expires"] doubleValue] -
            NSDate.date.timeIntervalSince1970 * 1000.0
        ) / 1000.0;

    if (remaining <= 0) {
        [NSApp terminate:nil];
        return;
    }

    self.expirationTimer = [
        NSTimer scheduledTimerWithTimeInterval:remaining
        repeats:NO
        block:^(NSTimer *timer) {
            [NSApp terminate:nil];
        }
    ];

    // Keep the native process tied to Electron.
    // If the parent exits, its stdin pipe closes.

    dispatch_async(
        dispatch_get_global_queue(
            QOS_CLASS_UTILITY, 0
        ),
        ^{
            (void)fgetc(stdin);

            dispatch_async(
                dispatch_get_main_queue(), ^{
                    [NSApp terminate:nil];
                }
            );
        }
    );

    // Acknowledge the native window, not merely spawn.

    fputs("READY\n", stdout);
    fflush(stdout);
}

- (BOOL)applicationShouldTerminateAfterLastWindowClosed:
    (NSApplication *)sender {
    return YES;
}

- (void)applicationWillTerminate:
    (NSNotification *)notification {

    [self.expirationTimer invalidate];

    [self.player pause];

    [self.player replaceCurrentItemWithPlayerItem:nil];

    self.player = nil;
}

@end

static XIDAirPlayDelegate *activeDelegate;

int main(int argc, const char *argv[]) {

    @autoreleasepool {

        if (argc != 1)
            return 64;

        NSDictionary *request = readRequest();

        if (!request)
            return 64;

        NSApplication *application =
            NSApplication.sharedApplication;

        [application setActivationPolicy:
            NSApplicationActivationPolicyAccessory];

        activeDelegate = [
            [XIDAirPlayDelegate alloc] init
        ];

        activeDelegate.request = request;

        application.delegate = activeDelegate;

        [application run];

        return 0;
    }
}
