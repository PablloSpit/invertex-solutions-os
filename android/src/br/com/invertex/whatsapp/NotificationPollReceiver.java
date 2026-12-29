package br.com.invertex.whatsapp;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.webkit.CookieManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HashSet;
import java.util.Set;

/**
 * Notificações do APK: o WebView não tem Push API, então o app busca os
 * avisos novos da central do sistema a cada ~2 minutos (alarme inexato,
 * sem serviço permanente) com o cookie da sessão do próprio WebView e
 * mostra notificação nativa. Sem Firebase e sem segredo novo. Tocar no
 * aviso abre o sistema direto na tela do aviso.
 */
public class NotificationPollReceiver extends BroadcastReceiver {
    public static final String KEY_NOTIF_ENABLED = "notifications_enabled";
    public static final String KEY_DEVICE_ID = "apk_device_id";
    private static final String KEY_SINCE = "notifications_since";
    private static final String KEY_SEEN = "notifications_seen_ids";
    private static final String BASE = "https://invertex-solutions-os.vercel.app";
    private static final String CHANNEL = "invertex";
    private static final long INTERVAL_MS = 2 * 60 * 1000L;

    public static boolean isEnabled(Context ctx) {
        return ctx.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
                .getBoolean(KEY_NOTIF_ENABLED, false);
    }

    public static void setEnabled(Context ctx, boolean enabled) {
        SharedPreferences prefs =
                ctx.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE);
        prefs.edit().putBoolean(KEY_NOTIF_ENABLED, enabled).apply();
        if (enabled) {
            ensureChannel(ctx);
            // Primeira ativação: cursor em agora, sem despejar avisos antigos.
            if (!prefs.contains(KEY_SINCE)) {
                prefs.edit().putString(KEY_SINCE, Instant.now().toString()).apply();
            }
            schedule(ctx);
            pollNow(ctx);
        } else {
            cancel(ctx);
        }
    }

    public static void schedule(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.setInexactRepeating(
                AlarmManager.ELAPSED_REALTIME_WAKEUP,
                SystemClock.elapsedRealtime() + INTERVAL_MS,
                INTERVAL_MS,
                pendingIntent(ctx));
    }

    private static void cancel(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(pendingIntent(ctx));
    }

    private static PendingIntent pendingIntent(Context ctx) {
        Intent i = new Intent(ctx, NotificationPollReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        return PendingIntent.getBroadcast(ctx, 7001, i, flags);
    }

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm =
                (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel ch = new NotificationChannel(
                CHANNEL, "InVertex Solutions", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("Vendas, contratos, leads, cobrança, tarefas e sistema");
        nm.createNotificationChannel(ch);
        NotificationChannel wa = new NotificationChannel(
                "whatsapp_ia", "WhatsApp IA", NotificationManager.IMPORTANCE_HIGH);
        wa.setDescription("Avisos do WhatsApp IA");
        nm.createNotificationChannel(wa);
    }

    public static void pollNow(Context ctx) {
        if (!isEnabled(ctx)) return;
        final Context app = ctx.getApplicationContext();
        new Thread(() -> poll(app)).start();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!isEnabled(context)) return;
        final PendingResult result = goAsync();
        final Context app = context.getApplicationContext();
        new Thread(() -> {
            try { poll(app); } finally { result.finish(); }
        }).start();
    }

    private static void poll(Context ctx) {
        try {
            SharedPreferences prefs =
                    ctx.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE);
            String deviceId = prefs.getString(KEY_DEVICE_ID, "");
            String since = prefs.getString(KEY_SINCE, Instant.now().toString());
            String cookies = CookieManager.getInstance().getCookie(BASE);
            if (cookies == null || cookies.isEmpty()) return; // sem login, sem aviso

            String url = BASE + "/api/notifications/apk?deviceId="
                    + URLEncoder.encode(deviceId, "UTF-8")
                    + "&since=" + URLEncoder.encode(since, "UTF-8");
            HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(10000);
            c.setReadTimeout(10000);
            c.setUseCaches(false);
            c.setRequestProperty("Cookie", cookies);
            c.setRequestProperty("User-Agent", "InVertexApp/2.10 Android");
            if (c.getResponseCode() != 200) return;

            StringBuilder sb = new StringBuilder();
            try (BufferedReader r = new BufferedReader(
                    new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = r.readLine()) != null) sb.append(line);
            }
            JSONObject data = new JSONObject(sb.toString());
            if (!data.optBoolean("deviceRegistered", false)) return;

            JSONArray items = data.optJSONArray("items");
            Set<String> seen = new HashSet<>(
                    prefs.getStringSet(KEY_SEEN, new HashSet<>()));
            String newest = since;
            if (items != null) {
                for (int i = 0; i < items.length(); i++) {
                    JSONObject item = items.optJSONObject(i);
                    if (item == null) continue;
                    String id = item.optString("id", "");
                    String createdAt = item.optString("createdAt", "");
                    if (createdAt.compareTo(newest) > 0) newest = createdAt;
                    if (id.isEmpty() || seen.contains(id)) continue;
                    seen.add(id);
                    show(ctx, item);
                }
            }
            // Cursor avança para o relógio do servidor (sem perder aviso
            // criado durante a busca: ids vistos evitam repetição).
            String serverTime = data.optString("serverTime", "");
            if (serverTime.compareTo(newest) > 0) newest = serverTime;
            if (seen.size() > 200) seen = new HashSet<>();
            prefs.edit().putString(KEY_SINCE, newest)
                    .putStringSet(KEY_SEEN, seen).apply();
        } catch (Exception ignored) {
            // Rede/sessão indisponível: a próxima busca tenta de novo.
        }
    }

    private static void show(Context ctx, JSONObject item) {
        ensureChannel(ctx);
        NotificationManager nm =
                (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        String link = item.optString("link", "/dashboard");
        if (!link.startsWith("/")) link = "/dashboard";
        Intent open = new Intent(ctx, PanelActivity.class);
        open.putExtra(PanelActivity.EXTRA_MODE, PanelActivity.MODE_SYSTEM);
        open.putExtra(PanelActivity.EXTRA_PATH, link);
        open.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(
                ctx, link.hashCode(), open, flags);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(ctx, NotificationIcons.groupKey(item.optString("kind", "")))
                : new Notification.Builder(ctx);
        Notification n = NotificationIcons.apply(b, ctx, item.optString("kind", ""))
                .setContentTitle(item.optString("title", "InVertex Solutions"))
                .setContentText(item.optString("body", ""))
                .setStyle(new Notification.BigTextStyle()
                        .bigText(item.optString("body", "")))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        try {
            // Id = chave do fato (mesma do FCM): substitui, não duplica.
            String eventKey = item.optString("eventKey", "");
            nm.notify((eventKey.isEmpty()
                    ? item.optString("id", "") : eventKey).hashCode(), n);
            NotificationIcons.postSummary(ctx, item.optString("kind", ""));
        } catch (Exception ignored) {
            // Sem permissão de notificação: nada a fingir.
        }
    }
}
