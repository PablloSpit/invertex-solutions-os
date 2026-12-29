package br.com.invertex.whatsapp;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.Context;
import android.graphics.BitmapFactory;
import android.os.Build;

/**
 * Ícone e grupo da notificação (Pabllo 28/12/2026): só WhatsApp IA
 * leva a logo do WhatsApp e fica no grupo "WhatsApp IA"; todo o
 * resto leva a logo da InVertex (ic_launcher_foreground é a logo
 * oficial do app) no grupo "InVertex Solutions".
 */
final class NotificationIcons {
    private NotificationIcons() {}

    static boolean isWhatsapp(String type) {
        return "whatsapp_ia".equals(type);
    }

    static String groupKey(String type) {
        return isWhatsapp(type) ? "whatsapp_ia" : "invertex";
    }

    static String groupTitle(String type) {
        return isWhatsapp(type) ? "WhatsApp IA" : "InVertex Solutions";
    }

    static Notification.Builder apply(Notification.Builder b, Context ctx, String type) {
        int icon = isWhatsapp(type)
                ? R.drawable.whatsapp
                : R.drawable.ic_launcher_foreground;
        b.setSmallIcon(icon);
        b.setGroup(groupKey(type));
        try {
            b.setLargeIcon(BitmapFactory.decodeResource(ctx.getResources(), icon));
        } catch (Exception ignored) {
            // Ícone grande é enfeite: sem ele o aviso sai do mesmo jeito.
        }
        return b;
    }

    /** Resumo do grupo: é ele que nomeia o agrupamento no Android. */
    static void postSummary(Context ctx, String type) {
        NotificationManager nm =
                (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Notification.Builder b = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(ctx, groupKey(type))
                : new Notification.Builder(ctx);
        // InboxStyle com título grande: é o nome que a bandeja mostra
        // para o grupo ("WhatsApp IA" / "InVertex Solutions"), não o
        // nome do app. Sem isso o resumo saía como linha em branco.
        Notification n = apply(b, ctx, type)
                .setContentTitle(groupTitle(type))
                .setContentText("Novos avisos")
                .setStyle(new Notification.InboxStyle()
                        .setBigContentTitle(groupTitle(type))
                        .setSummaryText(groupTitle(type)))
                .setGroupSummary(true)
                .setGroupAlertBehavior(Notification.GROUP_ALERT_CHILDREN)
                .setAutoCancel(true)
                .build();
        try {
            nm.notify(("grupo:" + groupKey(type)).hashCode(), n);
        } catch (Exception ignored) {
            // Sem permissão: nada a fingir.
        }
    }
}
