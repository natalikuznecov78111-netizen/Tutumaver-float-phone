package app.ii.phone;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.URL;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

@CapacitorPlugin(name = "CloudReminder")
public class CloudReminderPlugin extends Plugin {
    private static final int JOB = 41870;
    private static final String CHANNEL = "cloud-inbox";
    private static final Object LOCK = new Object();
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private static volatile boolean visible;
    private static long lastCheck;
    private final Handler main = new Handler(Looper.getMainLooper());

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("cloud-reminder", Context.MODE_PRIVATE);
    }
    private static JobScheduler scheduler(Context c) {
        return (JobScheduler)c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
    }
    private static boolean allowed(Context c) {
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = c.getSystemService(NotificationManager.class);
            NotificationChannel channel = manager.getNotificationChannel(CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    @PluginMethod public void status(PluginCall call) {
        Context c = getContext();
        JSObject result = new JSObject();
        result.put("enabled", prefs(c).contains("token") && prefs(c).getString("url","").equals(call.getString("url")));
        result.put("allowed", allowed(c));
        call.resolve(result);
    }

    @PluginMethod public void configure(PluginCall call) {
        Context c = getContext();
        synchronized (LOCK) {
            scheduler(c).cancel(JOB);
            prefs(c).edit().clear().apply();
            NotificationManagerCompat.from(c).cancel(JOB);
            if (!Boolean.TRUE.equals(call.getBoolean("enabled"))) {
                call.resolve();
                return;
            }
            String url = call.getString("url","");
            String token = call.getString("token","");
            if (!url.matches("https://[a-z0-9]{15,40}\\.supabase\\.co") || !token.matches("[A-Za-z0-9_-]{43}")) {
                call.reject("请检查个人 Supabase 地址并重新部署离线服务");
                return;
            }
            if (Build.VERSION.SDK_INT >= 26) {
                c.getSystemService(NotificationManager.class).createNotificationChannel(
                    new NotificationChannel(CHANNEL, "离线消息", NotificationManager.IMPORTANCE_DEFAULT));
            }
            if (!allowed(c)) {
                call.reject("请在系统设置中允许离线消息通知");
                return;
            }
            JobInfo info = new JobInfo.Builder(JOB, new ComponentName(c, InboxJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(15 * 60_000L).setPersisted(true).build();
            try {
                if (scheduler(c).schedule(info) != JobScheduler.RESULT_SUCCESS) {
                    call.reject("系统未允许后台检查");
                    return;
                }
            } catch (RuntimeException error) {
                call.reject("系统未允许后台检查");
                return;
            }
            prefs(c).edit().putString("url",url).putString("token",token).apply();
            lastCheck = 0;
        }
        call.resolve();
    }

    // While the UI process survives, check a little sooner. No wake lock or foreground service.
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            Context c = getContext().getApplicationContext();
            if (visible || !prefs(c).contains("token")) return;
            IO.execute(() -> check(c));
            main.postDelayed(this, 120_000L);
        }
    };
    @Override protected void handleOnResume() {
        visible = true;
        main.removeCallbacks(tick);
        NotificationManagerCompat.from(getContext()).cancel(JOB);
    }
    @Override protected void handleOnStop() {
        visible = false;
        main.removeCallbacks(tick);
        if (prefs(getContext()).contains("token")) main.postDelayed(tick, 60_000L);
    }
    @Override protected void handleOnDestroy() { main.removeCallbacks(tick); }

    public static class InboxJob extends JobService {
        private Future<?> task;
        @Override public boolean onStartJob(JobParameters params) {
            task = IO.submit(() -> {
                check(getApplicationContext());
                if (!Thread.currentThread().isInterrupted()) jobFinished(params, false);
            });
            return true;
        }
        @Override public boolean onStopJob(JobParameters params) {
            if (task != null) task.cancel(true);
            return false;
        }
    }

    @android.annotation.SuppressLint("MissingPermission")
    private static void check(Context c) {
        SharedPreferences p = prefs(c);
        final String token, url;
        synchronized (LOCK) {
            token = p.getString("token", "");
            url = p.getString("url", "");
            long now = android.os.SystemClock.elapsedRealtime();
            if (visible || token.isEmpty() || !allowed(c) || (lastCheck != 0 && now-lastCheck < 55_000)) return;
            lastCheck = now;
        }
        HttpsURLConnection conn = null;
        try {
            conn = (HttpsURLConnection)new URL(url + "/functions/v1/ai-phone-push?action=android-inbox").openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setUseCaches(false);
            conn.setRequestProperty("X-Inbox-Token", token);
            if (conn.getResponseCode() != 200) return;
            String id;
            try (BufferedReader in = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"))) {
                id = new JSONObject(in.readLine()).optString("latest", "");
            }
            synchronized (LOCK) {
                if (visible || Thread.currentThread().isInterrupted() || !token.equals(p.getString("token",""))
                    || !url.equals(p.getString("url","")) || !allowed(c) || id.isEmpty() || id.equals(p.getString("last",""))) return;
                Intent open = new Intent(c, MainActivity.class).setAction("app.ii.phone.OPEN_INBOX")
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                PendingIntent tap = PendingIntent.getActivity(c, JOB, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                Notification notification = new NotificationCompat.Builder(c,CHANNEL)
                    .setSmallIcon(android.R.drawable.stat_notify_chat)
                    .setContentTitle(c.getString(R.string.app_name)).setContentText("有新的离线消息，点击查看")
                    .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setAutoCancel(true)
                    .setContentIntent(tap).build();
                NotificationManagerCompat.from(c).notify(JOB,notification);
                p.edit().putString("last",id).apply();
            }
        } catch (Exception ignored) {
            // Transient network failure. Do not mark the message read or log credentials.
        } finally {
            if (conn != null) conn.disconnect();
        }
    }
}
