import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';

const require=createRequire(import.meta.url);
const packagePath=require.resolve('expo-audio/package.json');
const pkg=JSON.parse(readFileSync(packagePath,'utf8'));

assert.equal(
  pkg.version,'58.0.12',
  'Review the native feedback patch for the new Expo Audio version.'
);

const directory=join(dirname(packagePath),'ios');

const files={
  controller:join(directory,'MediaController.swift'),
  playlist:join(directory,'AudioPlaylist.swift'),
  module:join(directory,'AudioModule.swift')
};

const sources=Object.fromEntries(
  Object.entries(files).map(
    ([key,path])=>[key,readFileSync(path,'utf8')]
  )
);

const marker='XID_MUSIC_FEEDBACK_V1';

const applied=Object.values(sources).map(
  source=>source.includes(marker)
);

if(applied.every(Boolean)){
  console.log('iOS music feedback support already prepared.');
  process.exit(0);
}

assert.ok(
  applied.every(value=>!value),
  'Partial native feedback patch detected.'
);

assert.ok(
  sources.controller.includes(
    'XID_PRIVATE_NOW_PLAYING_ARTWORK_V1'
  ),
  'Run prepare:ios-audio before the feedback patch.'
);

function replace(key,oldValue,newValue,label){
  assert.equal(
    sources[key].split(oldValue).length,
    2,
    label
  );

  sources[key]=sources[key].replace(
    oldValue,newValue
  );
}

// ---------------------------------------------------------
// Native playlist-owned feedback state.
//
// The index must match the currently playing track.
// Never optimistically change the committed favorite.
// ---------------------------------------------------------

replace(
  'playlist',
`  var lockScreenOptions: LockScreenOptions?`,
`  var lockScreenOptions: LockScreenOptions?

  // XID_MUSIC_FEEDBACK_V1
  private var xidFavoriteIndex: Int?
  private var xidFavoriteValue: Bool = false
  private var xidFavoritePending: Bool = false
  private var xidFavoriteSequence: Int = 0

  var xidCanRequestFavorite: Bool {
    isActiveForLockScreen &&
      ref.currentItem != nil &&
      xidFavoriteIndex == currentTrackIndex &&
      !xidFavoritePending
  }

  var xidFavoriteIsActive: Bool {
    xidFavoriteIndex == currentTrackIndex &&
      xidFavoriteValue
  }

  func xidSetFavoriteState(index: Int, favorite: Bool) {
    guard isActiveForLockScreen,
          index == currentTrackIndex,
          index >= 0,
          index < trackCount else {
      return
    }

    xidFavoriteIndex = index
    xidFavoriteValue = favorite
    xidFavoritePending = false

    MediaController.shared.updateNowPlayingInfo(for: self)
  }

  func xidRequestFavorite() -> Bool {
    guard xidCanRequestFavorite else {
      return false
    }

    let index = currentTrackIndex
    let requested = !xidFavoriteValue

    xidFavoritePending = true
    xidFavoriteSequence += 1

    updateStatus(with: [
      "xidFavoriteRequest": [
        "index": index,
        "favorite": requested,
        "sequence": xidFavoriteSequence
      ]
    ])

    return true
  }`,
  'Add playlist-owned favorite state'
);

// ---------------------------------------------------------
// Expose the committed state to the existing native
// shared object. No separate media session is created.
// ---------------------------------------------------------

replace(
  'module',
`      Function("clearLockScreenControls") { (playlist: AudioPlaylist) in`,
`      // XID_MUSIC_FEEDBACK_V1
      Function("xidSetFavoriteState") { (playlist: AudioPlaylist, index: Int, favorite: Bool) in
        if Thread.isMainThread {
          playlist.xidSetFavoriteState(index: index, favorite: favorite)
        } else {
          DispatchQueue.main.async {
            playlist.xidSetFavoriteState(index: index, favorite: favorite)
          }
        }
      }

      Function("clearLockScreenControls") { (playlist: AudioPlaylist) in`,
  'Expose playlist feedback state'
);

// ---------------------------------------------------------
// Connect favorite feedback to the same remote command
// center used by the existing playback controls.
// ---------------------------------------------------------

replace(
  'controller',
`  private func enableRemoteCommands(options: LockScreenOptions?) {
    removeRemoteCommandTargets()`,
`  // XID_MUSIC_FEEDBACK_V1
  private func updateXidFavoriteCommand() {
    let playlist = activePlayable as? AudioPlaylist
    remoteCommandCenter.likeCommand.isEnabled =
      playlist?.xidCanRequestFavorite ?? false

    remoteCommandCenter.likeCommand.isActive =
      playlist?.xidFavoriteIsActive ?? false
  }

  private func enableRemoteCommands(options: LockScreenOptions?) {
    removeRemoteCommandTargets()

    if activePlayable is AudioPlaylist {
      let favoriteTarget = remoteCommandCenter.likeCommand.addTarget { [weak self] _ in
        guard let self,
              let playlist = self.activePlayable as? AudioPlaylist else {
          return .commandFailed
        }

        // All playlist state transitions are dispatched
        // on the main queue.
        if Thread.isMainThread {
          return playlist.xidRequestFavorite()
            ? .success : .commandFailed
        }

        let expectedId = playlist.id

        DispatchQueue.main.async { [weak self] in
          guard let active = self?.activePlayable as? AudioPlaylist,
                active.id == expectedId else {
            return
          }

          _ = active.xidRequestFavorite()
        }

        return .success
      }

      remoteCommandTargets.append(
        (remoteCommandCenter.likeCommand, favoriteTarget)
      )
    }

    updateXidFavoriteCommand()`,
  'Register system favorite feedback'
);

replace(
  'controller',
`    nowPlayingInfoCenter.nowPlayingInfo = nowPlayingInfo`,
`    nowPlayingInfoCenter.nowPlayingInfo = nowPlayingInfo
    updateXidFavoriteCommand()`,
  'Synchronize favorite command presentation'
);

replace(
  'controller',
`  private func disableRemoteCommands() {
    remoteCommandCenter.playCommand.isEnabled = false`,
`  private func disableRemoteCommands() {
    remoteCommandCenter.likeCommand.isEnabled = false
    remoteCommandCenter.likeCommand.isActive = false
    remoteCommandCenter.playCommand.isEnabled = false`,
  'Disable favorite feedback when a session closes'
);

// ---------------------------------------------------------
// Original Batch 50 artwork loader is present, but its
// stale-artwork cleanup correction was not applied.
// ---------------------------------------------------------

replace(
  'controller',
`    guard artworkLoadToken == nil else {
      return
    }`,
`    // Never display the previous song's cover while
    // retrieving the current artwork.
    info.removeValue(forKey: MPMediaItemPropertyArtwork)

    guard artworkLoadToken == nil else {
      return
    }`,
  'Clear stale system artwork'
);

// Write only after all patch assertions succeed.

for(const [key,path] of Object.entries(files)){
  writeFileSync(path,sources[key]);
  console.log('Prepared:',path);
}

console.log('Prepared iOS playlist favorite feedback.');
