package br.com.invertex.whatsapp;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;

public class BootReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
            return;
        }
        if (NotificationPollReceiver.isEnabled(context)) {
            NotificationPollReceiver.schedule(context);
            NotificationPollReceiver.pollNow(context);
        }
        boolean enabled = context
                .getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE)
                .getBoolean(MainActivity.KEY_ENABLED, false);
        if (!enabled || !Settings.canDrawOverlays(context)) {
            return;
        }
        Intent service = new Intent(context, BubbleService.class);
        if (Build.VERSION.SDK_INT >= 26) {
            context.startForegroundService(service);
        } else {
            context.startService(service);
        }
    }
}
