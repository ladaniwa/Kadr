package app.ladaniwa.kadr

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.RemoteAction
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.media.session.MediaController
import android.media.session.MediaSession.Token
import android.net.Uri
import android.os.Build
import android.os.Process
import androidx.media3.common.ForwardingPlayer
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.session.MediaSession
import androidx.media3.session.SessionCommands
import java.util.UUID

private const val PLAY = "app.ladaniwa.kadr.action.PLAY"
private const val PAUSE = "app.ladaniwa.kadr.action.PAUSE"
private const val TOKEN = "session"
private const val CHANNEL = "kadr_video_controls"
private const val NOTICE = 304

/** Non-exported. The immutable action carries a live Binder, not a URI to media.
 * A stale token cannot control a replacement player, resolve a file or start a service. */
class PlayerNotificationAction : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action
        if (action != PLAY && action != PAUSE) return
        try {
            @Suppress("DEPRECATION")
            val token = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(TOKEN, Token::class.java)
                else intent.getParcelableExtra<Token>(TOKEN)
            val controls = token?.let { MediaController(context, it).transportControls } ?: return
            if (action == PLAY) controls.play() else controls.pause()
        } catch (_: RuntimeException) {
            // Canceled old session, broken OEM media service, or an invalid parcel.
        }
    }
}

@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
internal class PlayerSystemSession(
    private val activity: Activity,
    private val engine: Player,
    onExternalTransport: () -> Unit,
    ownsControl: () -> Boolean
) {
    private var live = true
    // The notification and PiP use the same underlying player. Even a delayed media-key callback
    // must not start a stale, stopped or merely transitioning Activity.
    private val guarded = object : ForwardingPlayer(engine) {
        private fun allowed(): Boolean {
            if (!live || !ownsControl()) return false
            // Includes a redundant external Pause: it must still revoke any panel auto-resume.
            onExternalTransport()
            return true
        }
        override fun play() { if (allowed()) super.play() }
        override fun pause() { if (allowed()) super.pause() }
        override fun setPlayWhenReady(playWhenReady: Boolean) {
            if (allowed()) super.setPlayWhenReady(playWhenReady)
        }
        override fun seekTo(positionMs: Long) { if (allowed()) super.seekTo(positionMs) }
        override fun seekTo(mediaItemIndex: Int, positionMs: Long) {
            if (mediaItemIndex == engine.currentMediaItemIndex && allowed())
                super.seekTo(mediaItemIndex, positionMs)
        }
        // Also restrict the underlying platform session's published playback capabilities.
        override fun getAvailableCommands(): Player.Commands = commands(engine)
        override fun isCommandAvailable(command: Int) = getAvailableCommands().contains(command)
    }
    private val requestId = UUID.randomUUID().toString()
    private val open = PendingIntent.getActivity(activity, 0,
        Intent(activity, activity.javaClass).setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
    private val manager = activity.getSystemService(NotificationManager::class.java)
    private val session = MediaSession.Builder(activity, guarded)
        .setId(requestId)
        .setSessionActivity(open)
        .setCallback(object : MediaSession.Callback {
            override fun onConnect(session: MediaSession, controller: MediaSession.ControllerInfo): MediaSession.ConnectionResult {
                // Some older platform controllers identify their package but not their UID.
                if (!live || !ownsControl() || !(controller.isTrusted || controller.uid == Process.myUid() ||
                        controller.packageName == activity.packageName)) return MediaSession.ConnectionResult.reject()
                return MediaSession.ConnectionResult.accept(SessionCommands.EMPTY, allowedCommands)
            }
        }).build()
    private fun action(name: String) = PendingIntent.getBroadcast(activity, 0,
        Intent(activity, PlayerNotificationAction::class.java).setAction(name)
            .setData(Uri.fromParts("kadr-control", requestId, null)).putExtra(TOKEN, session.platformToken),
        PendingIntent.FLAG_IMMUTABLE)
    private val play: PendingIntent
    private val pause: PendingIntent
    init {
        var partial: PendingIntent? = null
        try {
            play = action(PLAY)
            partial = play
            pause = action(PAUSE)
        } catch (error: RuntimeException) {
            live = false
            partial?.cancel()
            session.release()
            throw error
        }
    }
    private var shown: Pair<Boolean, Boolean>? = null

    private fun label(pausing: Boolean, ru: Boolean) = when {
        pausing && ru -> "Пауза"
        pausing -> "Pause"
        ru -> "Воспроизвести"
        else -> "Play"
    }
    fun pipAction(ru: Boolean): RemoteAction {
        val pausing = engine.playWhenReady
        val title = label(pausing, ru)
        return RemoteAction(icon(pausing), title, title, if (pausing) pause else play)
    }
    private fun icon(pausing: Boolean) = Icon.createWithResource(activity,
        if (pausing) android.R.drawable.ic_media_pause else android.R.drawable.ic_media_play)

    // Media-session notifications are exempt on 33+; there is no reason to request permission to
    // post arbitrary notifications. A disabled channel/OEM skin is not a playback error.
    // https://developer.android.com/develop/ui/compose/notifications/notification-permission#exemptions
    fun show(ru: Boolean) {
        val pausing = engine.playWhenReady
        val key = pausing to ru
        if (!live || key == shown || manager == null) return
        try {
            manager.createNotificationChannel(NotificationChannel(CHANNEL,
                if (ru) "Управление плеером" else "Playback controls", NotificationManager.IMPORTANCE_LOW))
            val notice = Notification.Builder(activity, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_media_play).setContentTitle("Kadr")
                .setContentText(if (pausing) { if (ru) "Воспроизведение" else "Playing" }
                    else { if (ru) "На паузе" else "Paused" })
                .setCategory(Notification.CATEGORY_TRANSPORT).setVisibility(Notification.VISIBILITY_PRIVATE)
                .setShowWhen(false).setOnlyAlertOnce(true).setOngoing(pausing).setContentIntent(open)
                .addAction(Notification.Action.Builder(icon(pausing), label(pausing, ru),
                    if (pausing) pause else play).build())
                .setStyle(Notification.MediaStyle().setMediaSession(session.platformToken).setShowActionsInCompactView(0))
                .build()
            postMediaNotice(notice)
            shown = key
        } catch (_: RuntimeException) {
            // A notification is optional; the native session and its PiP action still work.
            shown = key
        }
    }
    // This sole notification always carries the live MediaSession token (Android 13 exemption).
    @android.annotation.SuppressLint("NotificationPermission")
    private fun postMediaNotice(notice: Notification) {
        manager?.notify(requestId, NOTICE, notice)
    }

    fun close() {
        if (!live) return
        live = false
        try { manager?.cancel(requestId, NOTICE) } catch (_: RuntimeException) {}
        play.cancel()
        pause.cancel()
        session.release()
    }

    companion object {
        // A right granted here is still intersected with current engine capabilities. In particular,
        // a seekable local item may learn its duration after the system controller connects.
        private val allowedCommands = Player.Commands.Builder()
            .add(Player.COMMAND_PLAY_PAUSE).add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM).build()
        private fun commands(p: Player): Player.Commands {
            val b = Player.Commands.Builder()
            // No playlist selection, library/media identifiers, URI, change-source or custom commands.
            if (p.isCommandAvailable(Player.COMMAND_PLAY_PAUSE)) b.add(Player.COMMAND_PLAY_PAUSE)
            if (p.isCommandAvailable(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM))
                b.add(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)
            return b.build()
        }
    }
}
