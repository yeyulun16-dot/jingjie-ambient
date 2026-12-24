package app.jingjie.ambient;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.graphics.BitmapFactory;
import android.media.*;
import android.media.session.*;
import android.os.*;
import android.widget.Toast;

public final class PlaybackService extends Service {
    private static final String CHANNEL = "ambient";
    private static final int NOW_PLAYING = 11;
    private static PlaybackService current;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Runnable retire = () -> stopSelf();
    private MediaSession session;
    private PendingIntent open;
    private PowerManager.WakeLock lock;
    private AudioFocusRequest request;
    private AudioManager audio;
    private boolean playing;
    private String title;

    private final BroadcastReceiver unplugged = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) pause();
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        current = this;
        getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(CHANNEL, "声景播放", NotificationManager.IMPORTANCE_LOW));
        open = PendingIntent.getActivity(this, 1, new Intent(this, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        lock = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jingjie:playback");
        lock.setReferenceCounted(false);
        audio = getSystemService(AudioManager.class);
        request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                .setOnAudioFocusChangeListener(change -> {
                    if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) pause();
                }, main).build();
        session = new MediaSession(this, "静界");
        session.setSessionActivity(open);
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { if (!playing && startPlayback()) MainActivity.sendPlayback(true); }
            @Override public void onPause() { pause(); }
            @Override public void onStop() { stopPlayback(); }
        }, main);
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(unplugged, filter, RECEIVER_NOT_EXPORTED);
        else registerReceiver(unplugged, filter);
    }

    @Override public int onStartCommand(Intent intent, int flags, int id) {
        String command = intent == null ? "stop" : intent.getAction();
        if (command != null && title == null) { stopSelf(); return START_NOT_STICKY; }
        if ("stop".equals(command)) stopPlayback();
        else if ("pause".equals(command)) pause();
        else if ("play".equals(command)) {
            if (!playing && startPlayback()) MainActivity.sendPlayback(true);
        } else {
            title = intent.getStringExtra("title");
            session.setMetadata(new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, "静界")
                    .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, BitmapFactory.decodeResource(getResources(), R.drawable.launcher))
                    .build());
            startPlayback();
        }
        return START_NOT_STICKY;
    }

    private boolean startPlayback() {
        main.removeCallbacks(retire);
        boolean resume = !playing;
        playing = true;
        session.setActive(true);
        Notification notification = render();
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOW_PLAYING, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(NOW_PLAYING, notification);
        if (resume && audio.requestAudioFocus(request) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
            Toast.makeText(this, "当前无法取得音频焦点", Toast.LENGTH_SHORT).show();
            stopPlayback();
            return false;
        }
        if (!lock.isHeld()) lock.acquire();
        return true;
    }

    private PendingIntent action(String command) {
        return PendingIntent.getService(this, 0, new Intent(this, PlaybackService.class).setAction(command),
                PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification render() {
        session.setPlaybackState(new PlaybackState.Builder()
                .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                        PlaybackState.PLAYBACK_POSITION_UNKNOWN, playing ? 1f : 0f)
                .setActions(PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_PAUSE
                        | PlaybackState.ACTION_PLAY | PlaybackState.ACTION_STOP).build());
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.now_playing).setContentTitle(title)
                .setContentText(playing ? "静界 · 正在播放" : "静界 · 已暂停")
                .setContentIntent(open).setVisibility(Notification.VISIBILITY_PUBLIC)
                .setOngoing(playing).setOnlyAlertOnce(true).setShowWhen(false)
                .addAction(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                        playing ? "暂停" : "播放", action(playing ? "pause" : "play"))
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "停止", action("stop"))
                .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken())
                        .setShowActionsInCompactView(0, 1)).build();
    }

    static void pauseFromPage() {
        if (current != null && current.playing) current.pause();
    }

    private void pause() {
        if (!playing) return;
        playing = false;
        MainActivity.sendPlayback(false);
        releaseAudio();
        stopForeground(STOP_FOREGROUND_DETACH);
        getSystemService(NotificationManager.class).notify(NOW_PLAYING, render());
        main.postDelayed(retire, 300000);
    }

    private void stopPlayback() {
        if (playing) MainActivity.sendPlayback(false);
        playing = false;
        releaseAudio();
        stopSelf();
    }

    private void releaseAudio() {
        if (lock.isHeld()) lock.release();
        audio.abandonAudioFocusRequest(request);
    }

    @Override public void onDestroy() {
        current = null;
        main.removeCallbacksAndMessages(null);
        unregisterReceiver(unplugged);
        releaseAudio();
        session.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        getSystemService(NotificationManager.class).cancel(NOW_PLAYING);
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent intent) { return null; }
}
