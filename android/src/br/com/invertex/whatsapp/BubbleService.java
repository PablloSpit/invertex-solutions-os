package br.com.invertex.whatsapp;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.TextView;

/**
 * Bolinha flutuante sobre outros apps. Arrastar move; arrastar para o
 * X embaixo fecha; tocar abre o painel WhatsApp IA do sistema.
 * Não lê tela, não usa acessibilidade, não coleta dado de outro app.
 */
public class BubbleService extends Service {

    private static final String CHANNEL_ID = "invertex_bubble";
    private static final int NOTIFICATION_ID = 1001;

    private WindowManager windowManager;
    private FrameLayout bubble;
    private TextView closeTarget;
    private WindowManager.LayoutParams bubbleParams;
    private WindowManager.LayoutParams closeParams;
    private static BubbleService instance;

    /** Bolinha some com o painel aberto e volta ao minimizar/fechar. */
    public static void setBubbleVisible(boolean visible) {
        if (instance != null && instance.bubble != null) {
            instance.bubble.setVisibility(visible ? View.VISIBLE : View.GONE);
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        instance = this;
        startForeground(NOTIFICATION_ID, buildNotification());
        if (bubble == null && Settings.canDrawOverlays(this)) {
            showBubble();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        removeView(bubble);
        removeView(closeTarget);
        bubble = null;
        closeTarget = null;
        super.onDestroy();
    }

    private Notification buildNotification() {
        NotificationManager nm =
                (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm != null) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID, "Bolinha InVertex WhatsApp",
                    NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Mantém a bolinha do WhatsApp Auto na tela");
            nm.createNotificationChannel(channel);
        }
        Intent open = new Intent(this, WhatsappPanelActivity.class);
        PendingIntent pending = PendingIntent.getActivity(this, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL_ID)
                : new Notification.Builder(this);
        return builder
                .setContentTitle("InVertex WhatsApp ativo")
                .setContentText("Toque na bolinha para abrir o WhatsApp IA.")
                .setSmallIcon(R.drawable.whatsapp)
                .setContentIntent(pending)
                .setOngoing(true)
                .build();
    }

    private void showBubble() {
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);

        bubble = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.OVAL);
        bg.setColor(0xFF25D366);
        bubble.setBackground(bg);
        bubble.setElevation(dp(6));

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.whatsapp);
        int inset = dp(12);
        FrameLayout.LayoutParams iconLp = new FrameLayout.LayoutParams(
                dp(38), dp(38), Gravity.CENTER);
        bubble.addView(icon, iconLp);
        bubble.setPadding(inset, inset, inset, inset);

        int size = dp(62);
        bubbleParams = overlayParams(size, size);
        bubbleParams.gravity = Gravity.TOP | Gravity.START;
        bubbleParams.x = dp(16);
        bubbleParams.y = dp(220);

        closeTarget = new TextView(this);
        closeTarget.setText("✕");
        closeTarget.setTextSize(26);
        closeTarget.setTextColor(0xFFFFFFFF);
        closeTarget.setGravity(Gravity.CENTER);
        GradientDrawable closeBg = new GradientDrawable();
        closeBg.setShape(GradientDrawable.OVAL);
        closeBg.setColor(0xCC333333);
        closeTarget.setBackground(closeBg);
        closeTarget.setVisibility(View.GONE);

        int closeSize = dp(64);
        closeParams = overlayParams(closeSize, closeSize);
        closeParams.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        closeParams.y = dp(48);

        bubble.setOnTouchListener(new DragListener());
        windowManager.addView(closeTarget, closeParams);
        windowManager.addView(bubble, bubbleParams);
    }

    private WindowManager.LayoutParams overlayParams(int w, int h) {
        int type = Build.VERSION.SDK_INT >= 26
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
                w, h, type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
        return lp;
    }

    private class DragListener implements View.OnTouchListener {
        private int startX;
        private int startY;
        private float touchX;
        private float touchY;
        private long downAt;
        private boolean moved;

        @Override
        public boolean onTouch(View v, MotionEvent event) {
            switch (event.getAction()) {
                case MotionEvent.ACTION_DOWN:
                    startX = bubbleParams.x;
                    startY = bubbleParams.y;
                    touchX = event.getRawX();
                    touchY = event.getRawY();
                    downAt = System.currentTimeMillis();
                    moved = false;
                    return true;
                case MotionEvent.ACTION_MOVE:
                    int dx = (int) (event.getRawX() - touchX);
                    int dy = (int) (event.getRawY() - touchY);
                    if (Math.abs(dx) > dp(8) || Math.abs(dy) > dp(8)) {
                        moved = true;
                        closeTarget.setVisibility(View.VISIBLE);
                    }
                    bubbleParams.x = startX + dx;
                    bubbleParams.y = startY + dy;
                    windowManager.updateViewLayout(bubble, bubbleParams);
                    return true;
                case MotionEvent.ACTION_UP:
                    closeTarget.setVisibility(View.GONE);
                    if (moved && isOverCloseTarget(event)) {
                        getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE)
                                .edit()
                                .putBoolean(MainActivity.KEY_ENABLED, false)
                                .apply();
                        stopSelf();
                        return true;
                    }
                    if (!moved
                            && System.currentTimeMillis() - downAt < 400) {
                        Intent panel = new Intent(
                                BubbleService.this, WhatsappPanelActivity.class);
                        panel.putExtra(PanelActivity.EXTRA_MODE, "panel");
                        panel.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
                        startActivity(panel);
                    }
                    return true;
                default:
                    return false;
            }
        }

        private boolean isOverCloseTarget(MotionEvent event) {
            int[] loc = new int[2];
            closeTarget.getLocationOnScreen(loc);
            float cx = loc[0] + closeTarget.getWidth() / 2f;
            float cy = loc[1] + closeTarget.getHeight() / 2f;
            double dist = Math.hypot(event.getRawX() - cx,
                    event.getRawY() - cy);
            return dist < dp(72);
        }
    }

    private void removeView(View view) {
        if (view != null && windowManager != null) {
            try {
                windowManager.removeView(view);
            } catch (IllegalArgumentException ignored) {
            }
        }
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density);
    }
}
