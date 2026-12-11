import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';

const require=createRequire(import.meta.url);
const packagePath=require.resolve('expo-audio/package.json');
const pkg=JSON.parse(readFileSync(packagePath,'utf8'));

const path=join(
  dirname(packagePath),'ios','MediaController.swift'
);

let source=readFileSync(path,'utf8');

const marker='XID_PRIVATE_NOW_PLAYING_ARTWORK_V1';

if(source.includes(marker)){
  console.log('Private system artwork support already prepared.');
  process.exit(0);
}

assert.equal(
  pkg.version,'58.0.12',
  'Review the artwork patch for the new Expo Audio version.'
);

const original=`  private func loadArtworkFromURL(url: URL, completion: @escaping (MPMediaItemArtwork?) -> Void) {
    URLSession.shared.dataTask(with: url)`;

const replacement=`  private func loadArtworkFromURL(url: URL, completion: @escaping (MPMediaItemArtwork?) -> Void) {
    // XID_PRIVATE_NOW_PLAYING_ARTWORK_V1
    // URLSession does not load file:// artwork reliably.
    // Read only a bounded local artwork representation.
    if url.isFileURL {
      DispatchQueue.global(qos: .utility).async {
        let values = try? url.resourceValues(forKeys: [
          .fileSizeKey,
          .isRegularFileKey
        ])

        guard let values,
              values.isRegularFile == true,
              let size = values.fileSize,
              size > 0,
              size <= 1024 * 1024,
              let image = UIImage(contentsOfFile: url.path) else {
          self.performOnMain {
            completion(nil)
          }
          return
        }

        let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }

        self.performOnMain {
          completion(artwork)
        }
      }
      return
    }

    URLSession.shared.dataTask(with: url)`;

assert.equal(
  source.split(original).length,2,
  'Expo Audio artwork loader changed; review before patching.'
);

source=source.replace(original,replacement);

writeFileSync(path,source);

console.log('Prepared private local iOS Now Playing artwork.');
