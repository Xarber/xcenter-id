import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,join} from 'node:path';

const require=createRequire(import.meta.url);
const packagePath=require.resolve('expo-audio/package.json');
const pkg=JSON.parse(readFileSync(packagePath,'utf8'));

assert.equal(
  pkg.version,'58.0.12',
  'Review the Android feedback patch for the new Expo Audio version.'
);

const directory=join(
  dirname(packagePath),
  'android','src','main','java','expo','modules','audio'
);

const files={
  playlist:join(directory,'AudioPlaylist.kt'),
  module:join(directory,'AudioModule.kt'),
  service:join(directory,'service','AudioControlsService.kt'),
  callback:join(directory,'service','AudioMediaSessionCallback.kt')
};

const sources=Object.fromEntries(
  Object.entries(files).map(
    ([key,path])=>[key,readFileSync(path,'utf8')]
  )
);

const marker='XID_ANDROID_MUSIC_FEEDBACK_V1';

const applied=Object.values(sources).map(
  source=>source.includes(marker)
);

if(applied.every(Boolean)){
  console.log('Android music feedback already prepared.');
  process.exit(0);
}

assert.ok(
  applied.every(value=>!value),
  'Partial Android feedback patch detected.'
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
// Native playlist-owned favorite state.
// ---------------------------------------------------------

replace(
  'playlist',
`  val currentTrackIndex get() = ref.currentMediaItemIndex
  val trackCount get() = ref.mediaItemCount`,
`  val currentTrackIndex get() = ref.currentMediaItemIndex
  val trackCount get() = ref.mediaItemCount

  // XID_ANDROID_MUSIC_FEEDBACK_V1

  private var xidFavoriteIndex: Int? = null
  private var xidFavoriteValue: Boolean = false
  private var xidFavoritePending: Boolean = false
  private var xidFavoriteSequence: Int = 0

  val xidCanRequestFavorite: Boolean
    get() = isActiveForLockScreen &&
      currentTrackIndex in 0..<trackCount &&
      xidFavoriteIndex == currentTrackIndex &&
      !xidFavoritePending

  val xidFavoriteIsActive: Boolean
    get() = xidFavoriteIndex == currentTrackIndex &&
      xidFavoriteValue

  fun xidSetFavoriteState(index: Int, favorite: Boolean) {
    if (
      !isActiveForLockScreen ||
      index !in 0..<trackCount ||
      index != currentTrackIndex
    ) {
      return
    }

    val changed =
      xidFavoriteIndex != index ||
      xidFavoriteValue != favorite ||
      xidFavoritePending

    xidFavoriteIndex = index
    xidFavoriteValue = favorite
    xidFavoritePending = false

    if (changed) {
      serviceConnection.playbackServiceBinder
        ?.service
        ?.refreshXidFavorite(this)
    }
  }

  fun xidRequestFavorite(
    expectedIndex: Int,
    expectedFavorite: Boolean
  ): Boolean {
    if (
      !xidCanRequestFavorite ||
      currentTrackIndex != expectedIndex ||
      xidFavoriteValue != expectedFavorite
    ) {
      return false
    }

    xidFavoritePending = true
    xidFavoriteSequence += 1

    serviceConnection.playbackServiceBinder
      ?.service
      ?.refreshXidFavorite(this)

    sendStatusUpdate(
      mapOf(
        "xidFavoriteRequest" to mapOf(
          "index" to expectedIndex,
          "favorite" to !expectedFavorite,
          "sequence" to xidFavoriteSequence
        )
      )
    )

    return true
  }`,
  'Add Android playlist favorite state'
);

replace(
  'playlist',
`  override fun onMediaItemChanged(mediaItem: MediaItem?, reason: Int) {
    val currentIndex = ref.currentMediaItemIndex`,
`  override fun onMediaItemChanged(mediaItem: MediaItem?, reason: Int) {
    val currentIndex = ref.currentMediaItemIndex

    if (xidFavoriteIndex != currentIndex) {
      xidFavoriteIndex = null
      xidFavoritePending = false

      serviceConnection.playbackServiceBinder
        ?.service
        ?.refreshXidFavorite(this)
    }`,
  'Clear previous track feedback on transition'
);

// ---------------------------------------------------------
// Shared native object interface, matching the existing
// iOS xidSetFavoriteState method.
// ---------------------------------------------------------

replace(
  'module',
`      Function("clearLockScreenControls") { ref: AudioPlaylist ->`,
`      // XID_ANDROID_MUSIC_FEEDBACK_V1
      Function("xidSetFavoriteState") { ref: AudioPlaylist, index: Int, favorite: Boolean ->
        runOnMain {
          ref.xidSetFavoriteState(index, favorite)
        }
      }

      Function("clearLockScreenControls") { ref: AudioPlaylist ->`,
  'Expose Android committed favorite state'
);

// ---------------------------------------------------------
// Existing Android media playback service.
// ---------------------------------------------------------

replace(
  'service',
`import expo.modules.audio.AudioLockScreenOptions`,
`import expo.modules.audio.AudioLockScreenOptions
import expo.modules.audio.AudioPlaylist`,
  'Import playlist feedback implementation'
);

replace(
  'service',
`        ACTION_PREVIOUS_TRACK -> previousTrack()`,
`        ACTION_PREVIOUS_TRACK -> previousTrack()

        ACTION_XID_FAVORITE -> {
          intent?.extras?.let { requestXidFavorite(it) }
        }`,
  'Handle legacy Android notification favorite actions'
);

replace(
  'service',
`  private fun buildNotification(): Notification? {`,
`  // XID_ANDROID_MUSIC_FEEDBACK_V1

  private fun xidFavoriteArguments(
    playlist: AudioPlaylist
  ): Bundle = Bundle().apply {
    putString("playlistId", playlist.id)
    putInt("trackIndex", playlist.currentTrackIndex)
    putBoolean("favorite", playlist.xidFavoriteIsActive)
  }

  private fun buildXidFavoritePendingIntent(
    playlist: AudioPlaylist
  ): PendingIntent {
    val arguments = xidFavoriteArguments(playlist)

    val intent = Intent(
      this,
      AudioControlsService::class.java
    )
      .setAction(ACTION_XID_FAVORITE)
      .putExtras(arguments)

    val requestCode = (
      playlist.id + ":" +
        playlist.currentTrackIndex + ":" +
        playlist.xidFavoriteIsActive
      ).hashCode()

    return PendingIntent.getService(
      this,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or
        PendingIntent.FLAG_IMMUTABLE
    )
  }

  fun requestXidFavorite(arguments: Bundle): Boolean {
    val playlist = currentPlayable as? AudioPlaylist
      ?: return false

    if (
      arguments.getString("playlistId") != playlist.id ||
      !arguments.containsKey("trackIndex") ||
      !arguments.containsKey("favorite")
    ) {
      return false
    }

    return playlist.xidRequestFavorite(
      arguments.getInt("trackIndex"),
      arguments.getBoolean("favorite")
    )
  }

  fun refreshXidFavorite(playlist: AudioPlaylist) {
    if (currentPlayable != playlist) {
      return
    }

    updateSessionCustomLayout(playlist.player.isPlaying)

    postOrStartForegroundNotification(
      startInForeground = false
    )
  }

  private fun buildNotification(): Notification? {`,
  'Add active-session favorite feedback'
);

replace(
  'service',
`      style.setShowActionsInCompactView(*compactViewIndices.toIntArray())`,
`      val favoritePlaylist = currentPlayable as? AudioPlaylist

      if (favoritePlaylist?.xidCanRequestFavorite == true) {
        builder.addAction(
          NotificationCompat.Action(
            if (favoritePlaylist.xidFavoriteIsActive) {
              android.R.drawable.btn_star_big_on
            } else {
              android.R.drawable.btn_star_big_off
            },
            if (favoritePlaylist.xidFavoriteIsActive) {
              "Remove from favorites"
            } else {
              "Add to favorites"
            },
            buildXidFavoritePendingIntent(favoritePlaylist)
          )
        )
      }

      // Preserve the original compact transport controls.
      style.setShowActionsInCompactView(*compactViewIndices.toIntArray())`,
  'Add expanded notification favorite action on older Android'
);

replace(
  'service',
`    session.setCustomLayout(mediaButtons)
    session.setMediaButtonPreferences(mediaButtons)`,
`    val favoritePlaylist = playable as? AudioPlaylist

    if (favoritePlaylist?.xidCanRequestFavorite == true) {
      val favorite = favoritePlaylist.xidFavoriteIsActive

      mediaButtons.add(
        CommandButton.Builder(
          if (favorite) {
            CommandButton.ICON_HEART_FILLED
          } else {
            CommandButton.ICON_HEART_UNFILLED
          }
        )
          .setDisplayName(
            if (favorite) {
              "Remove from favorites"
            } else {
              "Add to favorites"
            }
          )
          .setEnabled(true)
          .setSessionCommand(
            SessionCommand(
              ACTION_XID_FAVORITE,
              xidFavoriteArguments(favoritePlaylist)
            )
          )
          .setSlots(CommandButton.SLOT_OVERFLOW)
          .build()
      )
    }

    session.setCustomLayout(mediaButtons)
    session.setMediaButtonPreferences(mediaButtons)`,
  'Add system media favorite button without replacing transport controls'
);

replace(
  'service',
`    const val ACTION_PREVIOUS_TRACK = "expo.modules.audio.action.PREVIOUS_TRACK"`,
`    const val ACTION_PREVIOUS_TRACK = "expo.modules.audio.action.PREVIOUS_TRACK"
    const val ACTION_XID_FAVORITE = "expo.modules.audio.action.XID_FAVORITE"`,
  'Define favorite session command'
);

// Clear a stale album image before fetching another.

replace(
  'service',
`      currentArtworkUrl = url
      artworkLoadJob?.cancel()`,
`      currentArtworkUrl = url
      currentArtwork = null
      artworkLoadJob?.cancel()`,
  'Clear artwork on URL change'
);

replace(
  'service',
`    loadArtworkFromUrl(artworkUrl) { bitmap ->
      currentArtwork = bitmap
      postOrStartForegroundNotification(startInForeground = false)
    }`,
`    loadArtworkFromUrl(artworkUrl) { bitmap ->
      appContext?.mainQueue?.launch {
        if (currentArtworkUrl == artworkUrl) {
          currentArtwork = bitmap
          postOrStartForegroundNotification(startInForeground = false)
        }
      }
    }

    if (postUpdate) {
      postOrStartForegroundNotification(startInForeground = false)
    }`,
  'Reject stale Android artwork callbacks'
);

// ---------------------------------------------------------
// Existing Media3 session callback.
// ---------------------------------------------------------

replace(
  'callback',
`      val availableSessionCommands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon()`,
`      // XID_ANDROID_MUSIC_FEEDBACK_V1
      val availableSessionCommands = MediaSession.ConnectionResult.DEFAULT_SESSION_COMMANDS.buildUpon()
        .add(SessionCommand(AudioControlsService.ACTION_XID_FAVORITE, Bundle.EMPTY))`,
  'Register favorite as an available session command'
);

replace(
  'callback',
`    return when (command.customAction) {`,
`    return when (command.customAction) {
      AudioControlsService.ACTION_XID_FAVORITE -> {
        // Media3 controllers can deliver the command's
        // arguments separately from its custom extras.
        val supplied = if (
          args.containsKey("playlistId") &&
          args.containsKey("trackIndex") &&
          args.containsKey("favorite")
        ) {
          args
        } else {
          command.customExtras
        }

        val accepted =
          (controller.isTrusted ||
            controller.packageName == service.packageName) &&
          service.requestXidFavorite(supplied)

        Futures.immediateFuture(
          SessionResult(
            if (accepted) {
              SessionResult.RESULT_SUCCESS
            } else {
              SessionResult.RESULT_ERROR_BAD_VALUE
            }
          )
        )
      }`,
  'Accept feedback only for the matching active session and track'
);

// All assertions must succeed before modifying dependencies.

for(const [key,path] of Object.entries(files)){
  writeFileSync(path,sources[key]);
  console.log('Prepared:',path);
}

console.log('Prepared Android system music favorites.');
