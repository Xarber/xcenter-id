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

writeFileSync(audio,a);
writeFileSync(video,v);

console.log('Local Now Playing artwork supported.');
