import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';

const require=createRequire(import.meta.url);

const packagePath=require.resolve(
  'expo-audio/package.json'
);

const config=JSON.parse(
  readFileSync(packagePath,'utf8')
);

assert.equal(
  config.version,
  '58.0.12',
  'Review the audio routing patch for the new Expo Audio version.'
);

const directory=join(dirname(packagePath),'ios');

const playlistPath=join(
  directory,'AudioPlaylist.swift'
);

const controllerPath=join(
  directory,'MediaController.swift'
);

let playlist=readFileSync(
  playlistPath,'utf8'
);

let controller=readFileSync(
  controllerPath,'utf8'
);

const marker='XID_AUDIO_ONLY_AIRPLAY_V1';

const original=`    super.init(ref)

    ref.actionAtItemEnd`;

const replacement=`    super.init(ref)

    // XID_AUDIO_ONLY_AIRPLAY_V1
    // Audio remains decoded by the local player.
    // Disable external video playback, not audio
    // routing through the system AVAudioSession.
    ref.allowsExternalPlayback = false

    ref.actionAtItemEnd`;

if(!playlist.includes(marker)){
  assert.equal(
    playlist.split(original).length,2,
    'Expo Audio playlist initializer changed.'
  );

  playlist=playlist.replace(
    original,replacement
  );
}else{
  assert.ok(
    playlist.includes(
      'ref.allowsExternalPlayback = false'
    )
  );
}

const metadataMarker='XID_AUDIO_MEDIA_TYPE_V1';

const metadataAnchor=
  '  private func applyPlaybackInfo(_ info: inout [String: Any], for playable: any LockScreenPlayable) {';

if(!controller.includes(metadataMarker)){
  assert.equal(
    controller.split(metadataAnchor).length,2,
    'Expo Audio Now Playing implementation changed.'
  );

  controller=controller.replace(
    metadataAnchor,
    metadataAnchor+`

    // XID_AUDIO_MEDIA_TYPE_V1
    info[MPNowPlayingInfoPropertyMediaType] = MPNowPlayingInfoMediaType.audio.rawValue`
  );
}

writeFileSync(playlistPath,playlist);
writeFileSync(controllerPath,controller);

console.log(
  'Prepared iOS audio-only external playback routing.'
);

console.log(
  'System Now Playing media type explicitly set to audio.'
);
