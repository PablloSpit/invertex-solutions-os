package br.com.invertex.whatsapp;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.Choreographer;
import android.view.MotionEvent;
import android.view.View;
import android.view.animation.PathInterpolator;

/**
 * Abertura nativa do app, identica a da web (AppOpening.tsx): as
 * pecas da logo oficial montam, o nome monta em seguida e tudo
 * sobe revelando o Dashboard. Comeca direto nas pecas, sem logo
 * estatica antes. Recortes sao os mesmos da web, sobre os PNGs
 * oficiais em alta resolucao.
 *
 * Fluido em celular fraco e bom: bitmaps decodificados uma vez no
 * tamanho de exibicao, Canvas com aceleracao de hardware, nenhuma
 * alocacao por quadro, 16 recortes leves por quadro.
 */
public class OpeningView extends View implements Choreographer.FrameCallback {
    public interface OnDone { void onDone(); }

    private static final long PIECE_MS = 1250;
    private static final long NAME_MS = 650;
    private static final long LEAVE_AT = 2950;
    private static final long LEAVE_MS = 450;
    private static final long MAX_WAIT_MS = 5000;
    private static final float[][] LOGO = {
        {0.2930f,0.2441f,0.3281f,0.2559f,0.4102f,0.2295f,0.4883f,0.2227f,0.5762f,0.2324f,0.6641f,0.2783f,0.7422f,0.3809f,0.7637f,0.4688f,0.7422f,0.5664f,0.6523f,0.6895f,0.6738f,0.6953f,0.7959f,0.5977f,0.8574f,0.4932f,1.0000f,0.3906f,1.0000f,0.0000f,0.2930f,0.0000f},
        {0.0000f,0.0000f,0.2930f,0.0000f,0.2930f,0.2441f,0.3281f,0.2559f,0.4102f,0.2295f,0.4883f,0.2227f,0.5762f,0.2324f,0.5762f,0.2715f,0.4688f,0.2881f,0.3711f,0.3223f,0.2930f,0.3906f,0.2344f,0.4688f,0.2295f,0.5225f,0.2139f,0.6055f,0.2266f,0.6738f,0.2441f,0.7275f,0.0000f,0.7275f},
        {0.2295f,0.5225f,0.2539f,0.5225f,0.2783f,0.5859f,0.3105f,0.6465f,0.3916f,0.6895f,0.4229f,0.6953f,0.5322f,0.7227f,0.6445f,0.6953f,0.6738f,0.6953f,0.7959f,0.5977f,0.8574f,0.4932f,1.0000f,0.4932f,1.0000f,1.0000f,0.0000f,1.0000f,0.0000f,0.7275f,0.2441f,0.7275f,0.2266f,0.6738f,0.2139f,0.6055f},
        {0.3027f,0.4053f,0.4072f,0.3271f,0.4072f,0.6953f,0.3916f,0.6895f,0.3047f,0.6396f},
        {0.4072f,0.3271f,0.6348f,0.3223f,0.7178f,0.3662f,0.7178f,0.5977f,0.5615f,0.5049f,0.5098f,0.4629f,0.4531f,0.5078f,0.5098f,0.5547f,0.5098f,0.5693f,0.5176f,0.6250f,0.4229f,0.6953f,0.4072f,0.6953f},
        {0.5098f,0.4629f,0.5586f,0.5078f,0.5098f,0.5547f,0.4531f,0.5078f},
        {0.5098f,0.5703f,0.5107f,0.5615f,0.5645f,0.5127f,0.7100f,0.5996f,0.7100f,0.6250f,0.6562f,0.6836f}
    };
    private static final float[][] FROM = {
        {22f,-22f,18f},
        {-24f,0f,-18f},
        {0f,24f,0f},
        {0f,14f,0f},
        {0f,14f,0f},
        {0f,0f,0f},
        {0f,14f,0f}
    };
    private static final float[][] NAME = {
        {0.0000f,0.0000f,0.0391f,0.0000f,0.0391f,0.7072f,0.0000f,0.7072f},
        {0.0391f,0.0000f,0.1627f,0.0000f,0.1942f,0.2265f,0.1942f,0.7072f,0.0391f,0.7072f},
        {0.1627f,0.0000f,0.3708f,0.0000f,0.3360f,0.2541f,0.3360f,0.7072f,0.1942f,0.7072f,0.1942f,0.2265f},
        {0.3708f,0.0000f,0.4896f,0.0000f,0.4650f,0.1464f,0.4714f,0.2762f,0.4714f,0.7072f,0.3360f,0.7072f,0.3360f,0.2541f},
        {0.4896f,0.0000f,0.6142f,0.0000f,0.5976f,0.1271f,0.6014f,0.1492f,0.6314f,0.4144f,0.6314f,0.7072f,0.4714f,0.7072f,0.4714f,0.2762f,0.4650f,0.1464f},
        {0.6142f,0.0000f,0.7426f,0.0000f,0.7159f,0.1602f,0.7159f,0.7072f,0.6314f,0.7072f,0.6314f,0.4144f,0.6014f,0.1492f,0.5976f,0.1271f},
        {0.7426f,0.0000f,0.8277f,0.0000f,0.8855f,0.3370f,0.8256f,0.7072f,0.7159f,0.7072f,0.7159f,0.1602f},
        {0.8277f,0.0000f,1.0000f,0.0000f,1.0000f,0.7072f,0.8256f,0.7072f,0.8855f,0.3370f},
        {0.0000f,0.7072f,1.0000f,0.7072f,1.0000f,1.0000f,0.0000f,1.0000f}
    };

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final Path path = new Path();
    private final RectF dst = new RectF();
    private final RectF logoBox = new RectF();
    private final RectF nameBox = new RectF();
    private final PathInterpolator ease = new PathInterpolator(.22f, .9f, .28f, 1f);
    private final float density;
    private Bitmap icon;
    private Bitmap wordmark;
    private long startAt;
    private long leaveAt = -1;
    private boolean pageReady;
    private boolean finished;
    private OnDone onDone;

    public OpeningView(Context context) {
        super(context);
        startAt = SystemClock.uptimeMillis();
        density = getResources().getDisplayMetrics().density;
        setLayerType(LAYER_TYPE_HARDWARE, null);
        icon = decode(R.drawable.opening_icon, (int) (288 * density));
        wordmark = decode(R.drawable.opening_wordmark, (int) (440 * density));
    }

    private Bitmap decode(int res, int targetWidth) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeResource(getResources(), res, bounds);
        int sample = 1;
        while (bounds.outWidth / (sample * 2) >= targetWidth) sample *= 2;
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inSampleSize = sample;
        opts.inPreferredConfig = Bitmap.Config.ARGB_8888;
        return BitmapFactory.decodeResource(getResources(), res, opts);
    }

    public void setOnDone(OnDone onDone) { this.onDone = onDone; }
    public void setPageReady() { pageReady = true; }

    public void start() {
        float scale = 1f;
        try {
            scale = Settings.Global.getFloat(getContext().getContentResolver(),
                Settings.Global.ANIMATOR_DURATION_SCALE, 1f);
        } catch (Exception ignored) { }
        if (scale == 0f) { finish(); return; }
        if (startAt == 0) startAt = SystemClock.uptimeMillis();
        invalidate();
        Choreographer.getInstance().postFrameCallback(this);
    }

    @Override public void doFrame(long frameTimeNanos) {
        if (finished) return;
        long now = SystemClock.uptimeMillis();
        long elapsed = now - startAt;
        if (leaveAt < 0 && elapsed >= LEAVE_AT && (pageReady || elapsed >= MAX_WAIT_MS)) {
            leaveAt = now;
        }
        if (leaveAt >= 0 && now - leaveAt >= LEAVE_MS) { finish(); return; }
        invalidate();
        Choreographer.getInstance().postFrameCallback(this);
    }

    private void finish() {
        if (finished) return;
        finished = true;
        Choreographer.getInstance().removeFrameCallback(this);
        if (onDone != null) onDone.onDone();
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        if (event.getAction() == MotionEvent.ACTION_DOWN) finish();
        return true;
    }

    private void drawPiece(Canvas canvas, Bitmap bmp, float[] pts, RectF box,
            float ox, float oy, float rot, float scale, float alpha) {
        if (bmp == null || alpha <= 0f) return;
        float cx = box.centerX() + ox;
        float cy = box.centerY() + oy;
        float w = box.width() * scale;
        float h = box.height() * scale;
        dst.set(cx - w / 2f, cy - h / 2f, cx + w / 2f, cy + h / 2f);
        path.reset();
        path.moveTo(dst.left + pts[0] * dst.width(), dst.top + pts[1] * dst.height());
        for (int p = 2; p < pts.length; p += 2) {
            path.lineTo(dst.left + pts[p] * dst.width(),
                dst.top + pts[p + 1] * dst.height());
        }
        path.close();
        paint.setAlpha((int) (alpha * 255));
        canvas.save();
        if (rot != 0f) canvas.rotate(rot, cx, cy);
        canvas.clipPath(path);
        canvas.drawBitmap(bmp, null, dst, paint);
        canvas.restore();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        long now = SystemClock.uptimeMillis();
        long elapsed = startAt == 0 ? 0 : now - startAt;
        float leave = leaveAt < 0 ? 0f
            : Math.min(1f, (now - leaveAt) / (float) LEAVE_MS);
        float leaveEase = ease.getInterpolation(leave);

        canvas.drawColor((int) ((1f - leaveEase) * 255) << 24 | 0xFFFFFF);

        float logoSize = 144f * density;
        float nameW = 220f * density;
        float nameH = 42.6f * density;
        float gap = 16f * density;
        float totalH = logoSize + gap + nameH;
        float rise = -72f * density * leaveEase;
        float shrink = 1f - .06f * leaveEase;
        float alphaAll = 1f - leaveEase;

        logoBox.set((getWidth() - logoSize) / 2f,
            (getHeight() - totalH) / 2f + rise,
            (getWidth() + logoSize) / 2f,
            (getHeight() - totalH) / 2f + logoSize + rise);
        nameBox.set((getWidth() - nameW) / 2f,
            logoBox.bottom + gap,
            (getWidth() + nameW) / 2f,
            logoBox.bottom + gap + nameH);

        for (int i = 0; i < LOGO.length; i++) {
            float raw = (elapsed - i * 130L) / (float) PIECE_MS;
            if (raw <= 0f) continue;
            float t = ease.getInterpolation(Math.min(1f, raw));
            float[] from = FROM[i];
            float scale = shrink * (i == 5 ? .9f + .1f * t : 1f);
            drawPiece(canvas, icon, LOGO[i], logoBox,
                from[0] * density * (1f - t), from[1] * density * (1f - t),
                from[2] * (1f - t), scale, t * alphaAll);
        }
        for (int i = 0; i < NAME.length; i++) {
            float raw = (elapsed - 1500L - i * 60L) / (float) NAME_MS;
            if (raw <= 0f) continue;
            float t = ease.getInterpolation(Math.min(1f, raw));
            drawPiece(canvas, wordmark, NAME[i], nameBox,
                0f, 8f * density * (1f - t), 0f, shrink, t * alphaAll);
        }
        paint.setAlpha(255);
    }

    @Override protected void onDetachedFromWindow() {
        Choreographer.getInstance().removeFrameCallback(this);
        super.onDetachedFromWindow();
    }
}
