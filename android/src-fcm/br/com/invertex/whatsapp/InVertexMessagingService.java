package br.com.invertex.whatsapp;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

/**
 * Firebase Cloud Messaging: aviso nativo mesmo com o app fechado.
 * Só entra no APK quando as bibliotecas do Firebase e a configuração
 * do projeto (google-services) estiverem presentes no build — ver
 * android/README.md. Sem isso, vale a busca periódica
 * (NotificationPollReceiver), que já entrega os mesmos avisos.
 */
public class InVertexMessagingService extends FirebaseMessagingService {
    public static final String KEY_FCM_TOKEN = "fcm_token";

    @Override
    public void onNewToken(String token) {
        SharedPreferences prefs =
                getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE);
        prefs.edit().putString(KEY_FCM_TOKEN, token).apply();
        // A tela registra o token no servidor ao abrir/ativar avisos.
    }

    @Override
    public void onMessageReceived(RemoteMessage message) {
        NotificationPollReceiver.ensureChannel(this);
        String title = "InVertex Solutions";
        String body = "";
        if (message.getNotification() != null) {
            if (message.getNotification().getTitle() != null) {
                title = message.getNotification().getTitle();
            }
            if (message.getNotification().getBody() != null) {
                body = message.getNotification().getBody();
            }
        }
        if (message.getData().get("title") != null) title = message.getData().get("title");
        if (message.getData().get("body") != null) body = message.getData().get("body");
        String type = message.getData().get("type");
        String link = message.getData().get("link");
        if (link == null || !link.startsWith("/")) link = "/dashboard";

        Intent open = new Intent(this, PanelActivity.class);
        open.putExtra(PanelActivity.EXTRA_MODE, PanelActivity.MODE_SYSTEM);
        open.putExtra(PanelActivity.EXTRA_PATH, link);
        open.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(this, link.hashCode(), open, flags);

        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, NotificationIcons.groupKey(type))
                : new Notification.Builder(this);
        Notification n = NotificationIcons.apply(b, this, type)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build();
        NotificationManager nm =
                (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            try {
                // Id = chave do fato (mesma da busca periódica): o
                // mesmo aviso pelos dois caminhos substitui, não duplica.
                String id = message.getData().get("id");
                nm.notify((id != null && !id.isEmpty() ? id : title + body).hashCode(), n);
            NotificationIcons.postSummary(this, type);
            } catch (Exception ignored) {
                // Sem permissão: nada a fingir.
            }
        }
    }
}
