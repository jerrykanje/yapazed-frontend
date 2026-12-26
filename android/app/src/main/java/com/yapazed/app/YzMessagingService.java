package com.yapazed.app;
import android.app.*;
import android.content.*;
import android.media.*;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public class YzMessagingService extends MessagingService {
  @Override public void onMessageReceived(RemoteMessage m) {
    Map<String,String> d = m.getData();
    String type = d.get("type"), tag = d.get("tag");
    if (type == null || tag == null) return;
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (type.equals("call_end")) { nm.cancel(tag.hashCode()); return; }
    ActivityManager.RunningAppProcessInfo p = new ActivityManager.RunningAppProcessInfo();
    ActivityManager.getMyMemoryState(p);
    KeyguardManager k = (KeyguardManager) getSystemService(KEYGUARD_SERVICE);
    if (p.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND && !k.isKeyguardLocked()) return; // app is open: it rings itself
    boolean call = type.equals("call");
    String ch = call ? "yz_calls" : "yz_general";
    if (Build.VERSION.SDK_INT >= 26) {
      NotificationChannel c = new NotificationChannel(ch, call ? "Calls" : "Messages and listings", NotificationManager.IMPORTANCE_HIGH);
      if (call) {
        c.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
        c.enableVibration(true); c.setVibrationPattern(new long[]{0,600,400,600});
      }
      nm.createNotificationChannel(c);
    }
    Intent i = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
    PendingIntent open = PendingIntent.getActivity(this, tag.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, ch).setSmallIcon(getApplicationInfo().icon)
      .setContentTitle(d.get("title")).setContentText(d.get("body")).setContentIntent(open).setAutoCancel(true)
      .setPriority(NotificationCompat.PRIORITY_MAX).setVisibility(NotificationCompat.VISIBILITY_PUBLIC);
    if (call) b.setCategory(NotificationCompat.CATEGORY_CALL).setFullScreenIntent(open, true).setTimeoutAfter(45000)
      .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
    Notification n = b.build();
    if (call) n.flags |= Notification.FLAG_INSISTENT;
    nm.notify(tag.hashCode(), n);
    if (call && d.get("ringKey") != null && androidx.core.app.NotificationManagerCompat.from(this).areNotificationsEnabled()) confirmRinging(tag, d.get("ringKey"));
  }

  private void confirmRinging(String id, String key) {
    try {
      java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL("https://aletwend-render-backend.onrender.com/yz/ringing").openConnection();
      c.setRequestMethod("POST");
      c.setRequestProperty("Content-Type", "application/json");
      c.setConnectTimeout(8000);
      c.setReadTimeout(8000);
      c.setDoOutput(true);
      String body = new org.json.JSONObject().put("id", id).put("key", key).toString();
      try (java.io.OutputStream o = c.getOutputStream()) { o.write(body.getBytes("UTF-8")); }
      c.getResponseCode();
      c.disconnect();
    } catch (Exception e) { android.util.Log.w("YapaZed", "ring confirm failed", e); }
  }
}
