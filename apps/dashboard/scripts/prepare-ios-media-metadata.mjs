import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';

const require=createRequire(import.meta.url);

const audio=join(
  dirname(require.resolve('expo-audio/package.json')),
  'ios','MediaController.swift'
);

const video=join(
  dirname(require.resolve('expo-video/package.json')),
  'ios','NowPlayingManager.swift'
);

function replace(source,old,next){
  assert.equal(source.split(old).length,2,old);
  return source.replace(old,next);
}

let a=readFileSync(audio,'utf8');
let v=readFileSync(video,'utf8');

const localArtwork=`
      if let values = try? url.resourceValues(forKeys: [
        .isRegularFileKey,
        .isSymbolicLinkKey,
        .fileSizeKey
      ]),
      values.isRegularFile == true,
      values.isSymbolicLink != true,
      let size = values.fileSize,
      size > 0,
      size <= 2 * 1024 * 1024,
      let data = try? Data(contentsOf: url),
      data.count == size,
      let image = UIImage(data: data) {
        artwork = MPMediaItemArtwork(
          boundsSize: image.size
        ) { _ in image }
      }
`;

if(!a.includes('XID_LOCAL_AUDIO_ARTWORK_V1')){
  const anchor=
    '  private func loadArtworkFromURL(url: URL, completion: @escaping (MPMediaItemArtwork?) -> Void) {';

  a=replace(a,anchor,anchor+`

    // XID_LOCAL_AUDIO_ARTWORK_V1

    if url.isFileURL {
      DispatchQueue.global(qos: .userInitiated).async {
        var artwork: MPMediaItemArtwork?
${localArtwork}
        self.performOnMain {
          completion(artwork)
        }
      }

      return
    }
`);

  a=replace(
    a,
    '      currentArtworkUrl = artworkUrl\n      cachedArtwork = nil',
    '      currentArtworkUrl = artworkUrl\n      info.removeValue(forKey: MPMediaItemPropertyArtwork)\n      cachedArtwork = nil'
  );
}

if(!v.includes('XID_LOCAL_VIDEO_ARTWORK_V1')){
  v=replace(
    v,
    '  private var artworkDataTask: URLSessionDataTask?',
    `  private var artworkDataTask: URLSessionDataTask?

  // XID_LOCAL_VIDEO_ARTWORK_V1
  private var xidLocalArtworkURL: URL?
  private var xidLocalArtwork: MPMediaItemArtwork?`
  );

  v=replace(
    v,
    '      if let artworkUrl = userMetadata?.artwork, artworkDataTask?.originalRequest?.url != artworkUrl {',
    `      if let artworkUrl = userMetadata?.artwork,
         artworkUrl.isFileURL {

        artworkDataTask?.cancel()
        artworkDataTask = nil

        if xidLocalArtworkURL != artworkUrl {
          xidLocalArtworkURL = artworkUrl

          let url = artworkUrl
          var artwork: MPMediaItemArtwork?
${localArtwork}
          xidLocalArtwork = artwork
        }

        nowPlayingInfo[MPMediaItemPropertyArtwork] =
          xidLocalArtwork

      } else if let artworkUrl = userMetadata?.artwork,
                artworkDataTask?.originalRequest?.url != artworkUrl {`
  );

  v=replace(
    v,
    '    self.mostRecentInteractionPlayer = player',
    `    xidLocalArtworkURL = nil
    xidLocalArtwork = nil

    self.mostRecentInteractionPlayer = player`
  );
}


// Native video artwork fallback.
//
// Server-generated artwork remains preferred.
// If unavailable, generate a bounded image directly
// from the already authorized AVPlayerItem asset.
//
// Never download an entire video into a temporary file.
// Never create an additional receiver capability.

if(!v.includes('XID_GENERATED_VIDEO_ARTWORK_V2')){

  if(!v.includes('import AVFoundation\n'))
    v=replace(
      v,
      'import Foundation\n',
      'import Foundation\nimport AVFoundation\n'
    );

  if(!v.includes('import UIKit\n'))
    v=replace(
      v,
      'import Foundation\n',
      'import Foundation\nimport UIKit\n'
    );

  v=replace(
    v,
    '  private var xidLocalArtwork: MPMediaItemArtwork?',
    `  private var xidLocalArtwork: MPMediaItemArtwork?

  // XID_GENERATED_VIDEO_ARTWORK_V2

  private weak var xidGeneratedArtworkItem: AVPlayerItem?
  private var xidGeneratedArtwork: MPMediaItemArtwork?
  private var xidNowPlayingGeneration = UUID()`
  );

  v=replace(
    v,
    `    xidLocalArtworkURL = nil
    xidLocalArtwork = nil

    self.mostRecentInteractionPlayer = player`,
    `    xidLocalArtworkURL = nil
    xidLocalArtwork = nil

    xidGeneratedArtworkItem = nil
    xidGeneratedArtwork = nil
    xidNowPlayingGeneration = UUID()

    self.mostRecentInteractionPlayer = player`
  );

  v=replace(
    v,
    `    let userMetadata = videoPlayerItem?.videoSource.metadata

    updateNowPlayingTask = Task {`,
    `    let userMetadata = videoPlayerItem?.videoSource.metadata

    // Invalidate older asynchronous updates even when
    // the same AVPlayer receives another source.
    updateNowPlayingTask?.cancel()

    let generation = UUID()
    xidNowPlayingGeneration = generation

    if xidGeneratedArtworkItem !== currentItem {
      xidGeneratedArtworkItem = nil
      xidGeneratedArtwork = nil
    }

    updateNowPlayingTask = Task {`
  );

  v=replace(
    v,
    `      var nowPlayingInfo = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]`,
    `      guard !Task.isCancelled,
            xidNowPlayingGeneration == generation,
            mostRecentInteractionPlayer === player,
            player.currentItem === currentItem else {
        return
      }

      var nowPlayingInfo = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]`
  );

  v=replace(
    v,
    `      MPNowPlayingInfoCenter.default().nowPlayingInfo = nowPlayingInfo
    }
  }

  private func loadMetadata`,
    `      guard !Task.isCancelled,
            xidNowPlayingGeneration == generation,
            mostRecentInteractionPlayer === player,
            player.currentItem === currentItem else {
        return
      }

      // Keep the existing asynchronous HTTP artwork
      // loader responsible for explicit remote images.
      let canGenerateArtwork =
        userMetadata?.artwork == nil ||
        userMetadata?.artwork?.isFileURL == true

      let missingArtwork =
        !(nowPlayingInfo[MPMediaItemPropertyArtwork]
          is MPMediaItemArtwork)

      if canGenerateArtwork && missingArtwork,
         xidGeneratedArtworkItem === currentItem,
         let cached = xidGeneratedArtwork {

        nowPlayingInfo[MPMediaItemPropertyArtwork] =
          cached
      }

      // Publish title, duration and playback controls
      // immediately. Artwork extraction must not block
      // the initial Now Playing information.

      MPNowPlayingInfoCenter.default().nowPlayingInfo =
        nowPlayingInfo

      guard canGenerateArtwork,
            !(nowPlayingInfo[MPMediaItemPropertyArtwork]
              is MPMediaItemArtwork) else {
        return
      }

      if #available(iOS 16.0, tvOS 16.0, *) {

        let generator = AVAssetImageGenerator(
          asset: currentItem.asset
        )

        generator.appliesPreferredTrackTransform = true

        generator.maximumSize = CGSize(
          width: 512,
          height: 512
        )

        do {
          let result = try await generator.image(
            at: .zero
          )

          guard !Task.isCancelled,
                xidNowPlayingGeneration == generation,
                mostRecentInteractionPlayer === player,
                player.currentItem === currentItem,
                players.allObjects.contains(
                  where: { $0.ref === player }
                ) else {
            return
          }

          let image = UIImage(cgImage: result.image)

          guard image.size.width > 0,
                image.size.height > 0 else {
            return
          }

          let generated = MPMediaItemArtwork(
            boundsSize: image.size
          ) { _ in image }

          xidGeneratedArtworkItem = currentItem
          xidGeneratedArtwork = generated

          guard var latest =
            MPNowPlayingInfoCenter.default().nowPlayingInfo
          else {
            return
          }

          // Do not replace newer or explicitly supplied
          // artwork. Only fill the missing image.

          if !(latest[MPMediaItemPropertyArtwork]
               is MPMediaItemArtwork) {

            latest[MPMediaItemPropertyArtwork] =
              generated

            MPNowPlayingInfoCenter.default()
              .nowPlayingInfo = latest
          }

        } catch {
          // A video format or remote asset may not
          // support image extraction. Preserve working
          // playback and all existing system controls.
        }
      }
    }
  }

  private func loadMetadata`
  );
}



// Artwork must have an independent lifetime.
// Repeated Now Playing metadata refreshes may cancel
// updateNowPlayingTask, but must not cancel artwork
// generation for an unchanged AVPlayerItem.

if(!v.includes('XID_STABLE_VIDEO_ARTWORK_V3')){

  v=replace(
    v,
    '  private var xidNowPlayingGeneration = UUID()',
    `  private var xidNowPlayingGeneration = UUID()

  // XID_STABLE_VIDEO_ARTWORK_V3

  private weak var xidArtworkOwnerItem: AVPlayerItem?
  private var xidArtworkTask: Task<Void, Never>?`
  );

  v=replace(
    v,
    `    xidGeneratedArtworkItem = nil
    xidGeneratedArtwork = nil
    xidNowPlayingGeneration = UUID()`,
    `    xidArtworkTask?.cancel()
    xidArtworkTask = nil
    xidArtworkOwnerItem = nil

    xidGeneratedArtworkItem = nil
    xidGeneratedArtwork = nil
    xidNowPlayingGeneration = UUID()`
  );

  v=replace(
    v,
    `    if xidGeneratedArtworkItem !== currentItem {
      xidGeneratedArtworkItem = nil
      xidGeneratedArtwork = nil
    }`,
    `    if xidArtworkOwnerItem !== currentItem {
      xidArtworkTask?.cancel()
      xidArtworkTask = nil
      xidArtworkOwnerItem = currentItem

      xidGeneratedArtworkItem = nil
      xidGeneratedArtwork = nil

      xidLocalArtworkURL = nil
      xidLocalArtwork = nil
    }`
  );

  v=replace(
    v,
    '      var nowPlayingInfo = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]',
    `      var nowPlayingInfo = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]

      // Do not mistake artwork from the previous item
      // for successfully loaded artwork of this item.
      // Preserve the explicit remote-image loader.
      if userMetadata?.artwork == nil ||
         userMetadata?.artwork?.isFileURL == true {
        nowPlayingInfo.removeValue(
          forKey: MPMediaItemPropertyArtwork
        )
      }`
  );

  const start=v.indexOf(
    '      if #available(iOS 16.0, tvOS 16.0, *) {\n\n        let generator = AVAssetImageGenerator('
  );

  const end=v.indexOf(
    '\n    }\n  }\n\n  private func loadMetadata',
    start
  );

  assert.ok(start>=0&&end>start);

  assert.ok(
    v.slice(start,end).includes(
      'xidNowPlayingGeneration == generation'
    )
  );

  v=v.slice(0,start)+String.raw`
      if #available(iOS 16.0, tvOS 16.0, *) {

        guard xidArtworkTask == nil else { return }

        NSLog("[XIDVideoArtwork] generation-started")

        xidArtworkTask = Task {
          [weak self, weak player, weak currentItem] in

          guard let self,
                let player,
                let currentItem else { return }

          // Use at most two attempts for this item.
          // An asset may not be ready during its first
          // metadata update.
          for attempt in 0..<2 {

            guard !Task.isCancelled,
                  self.xidArtworkOwnerItem === currentItem,
                  self.mostRecentInteractionPlayer === player,
                  player.currentItem === currentItem,
                  self.players.allObjects.contains(
                    where: { $0.ref === player }
                  ) else {
              return
            }

            let generator = AVAssetImageGenerator(
              asset: currentItem.asset
            )

            generator.appliesPreferredTrackTransform = true

            generator.maximumSize = CGSize(
              width: 512,
              height: 512
            )

            do {
              let result = try await generator.image(
                at: .zero
              )

              guard !Task.isCancelled,
                    self.xidArtworkOwnerItem === currentItem,
                    self.mostRecentInteractionPlayer === player,
                    player.currentItem === currentItem,
                    self.players.allObjects.contains(
                      where: { $0.ref === player }
                    ) else {
                return
              }

              let image = UIImage(cgImage: result.image)

              guard image.size.width > 0,
                    image.size.height > 0 else {
                return
              }

              let generated = MPMediaItemArtwork(
                boundsSize: image.size
              ) { _ in image }

              self.xidGeneratedArtworkItem = currentItem
              self.xidGeneratedArtwork = generated

              guard var latest =
                MPNowPlayingInfoCenter.default().nowPlayingInfo
              else {
                return
              }

              if !(latest[MPMediaItemPropertyArtwork]
                   is MPMediaItemArtwork) {

                latest[MPMediaItemPropertyArtwork] =
                  generated

                MPNowPlayingInfoCenter.default()
                  .nowPlayingInfo = latest
              }

              NSLog("[XIDVideoArtwork] generation-succeeded")

              return

            } catch {

              if Task.isCancelled { return }

              if attempt == 0 {

                try? await Task.sleep(
                  nanoseconds: 500_000_000
                )
              }
            }
          }

          if !Task.isCancelled {
            NSLog("[XIDVideoArtwork] generation-unavailable")
          }
        }
      }`+v.slice(end);
}


writeFileSync(audio,a);
if(!v.includes('XID_SQUARE_VIDEO_ARTWORK')){
  v=replace(v,'      nowPlayingInfo[MPMediaItemPropertyTitle] =',
    '      nowPlayingInfo[MPNowPlayingInfoPropertyMediaType] = MPNowPlayingInfoMediaType.video.rawValue\n      nowPlayingInfo[MPMediaItemPropertyTitle] =');
  v=replace(v,'              let image = UIImage(cgImage: result.image)',
    '              let image = xidSquareArtwork(UIImage(cgImage: result.image))');
  v=replace(v,'        artwork = MPMediaItemArtwork(\n          boundsSize: image.size\n        ) { _ in image }',
    '        let square = xidSquareArtwork(image)\n        artwork = MPMediaItemArtwork(boundsSize: square.size) { _ in square }');
  v+=String.raw`

// XID_SQUARE_VIDEO_ARTWORK
private func xidSquareArtwork(_ source: UIImage) -> UIImage {
  guard source.size.width > 0, source.size.height > 0 else { return source }
  let side: CGFloat = 512
  let scale = min(side / source.size.width, side / source.size.height)
  let width = source.size.width * scale
  let height = source.size.height * scale
  let format = UIGraphicsImageRendererFormat()
  format.scale = 1
  format.opaque = true
  return UIGraphicsImageRenderer(size: CGSize(width: side,height: side),format: format).image { context in
    context.cgContext.setFillColor(UIColor.black.cgColor)
    context.cgContext.fill(CGRect(x: 0,y: 0,width: side,height: side))
    source.draw(in: CGRect(x: (side-width)/2,y: (side-height)/2,width: width,height: height))
  }
}
`;
}

if(!v.includes('XID_VIDEO_ARTWORK_REFRESH_V4')){
  // A remote asset may take seconds to answer an iTunes metadata request.
  // A supplied local poster and title are already enough to publish controls.
  v=replace(v,'      let assetMetadata = try? await loadMetadata(for: currentItem)',
    `      // XID_VIDEO_ARTWORK_REFRESH_V4
      let assetMetadata: [AVMetadataItem]?
      if userMetadata?.artwork?.isFileURL == true && userMetadata?.title != nil {
        assetMetadata = nil
      } else {
        assetMetadata = try? await loadMetadata(for: currentItem)
      }`);
  v=replace(v,'    nowPlayingInfo[MPNowPlayingInfoPropertyElapsedPlaybackTime] = currentItem.currentTime().seconds.rounded()',
    `    // A timing update can race the initial metadata publish. Only reuse
    // a poster belonging to the currently attached item.
    if xidArtworkOwnerItem === currentItem,
       !(nowPlayingInfo[MPMediaItemPropertyArtwork] is MPMediaItemArtwork) {
      let url = (currentItem as? VideoPlayerItem)?.videoSource.metadata?.artwork
      if let url, url.isFileURL, xidLocalArtworkURL == url, let image = xidLocalArtwork {
        nowPlayingInfo[MPMediaItemPropertyArtwork] = image
      } else if xidGeneratedArtworkItem === currentItem, let image = xidGeneratedArtwork {
        nowPlayingInfo[MPMediaItemPropertyArtwork] = image
      }
    }
    nowPlayingInfo[MPNowPlayingInfoPropertyElapsedPlaybackTime] = currentItem.currentTime().seconds.rounded()`);
}

writeFileSync(video,v);

console.log('Local Now Playing artwork supported.');
