package app.fintrack.nativebeta;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.RenderEffect;
import android.graphics.RenderNode;
import android.graphics.RuntimeShader;
import android.graphics.Shader;
import android.view.View;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

final class DockOptics {
    private static final float INSET_PX = 1f;
    private static String shaderSource;
    private final RenderNode backdrop = new RenderNode("FinTrack dock backdrop");
    private final Path clip = new Path();
    private final RectF bounds = new RectF();
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RuntimeShader optics;
    private final int margin;
    private boolean dirty = true;
    private float oldX = Float.NaN, oldY = Float.NaN;
    private int oldWidth, oldHeight;

    DockOptics(View dock, boolean dark, float density) {
        margin = (int) Math.ceil(18 * density);
        backdrop.setRenderEffect(RenderEffect.createBlurEffect(8 * density, 8 * density, Shader.TileMode.CLAMP));
        optics = loadOptics(dock, dark);
    }

    private static RuntimeShader loadOptics(View dock, boolean dark) {
        try {
            if (shaderSource == null) {
                try (InputStream in = dock.getContext().getAssets().open("liquid-glass/local-glass.agsl");
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    byte[] buffer = new byte[4096];
                    for (int count; (count = in.read(buffer)) != -1;) out.write(buffer, 0, count);
                    shaderSource = new String(out.toByteArray(), StandardCharsets.UTF_8);
                }
            }
            RuntimeShader shader = new RuntimeShader(shaderSource);
            shader.setFloatUniform("baseTint", dark ? .045f : .95f, dark ? .20f : .98f, dark ? .15f : .94f, .66f);
            shader.setFloatUniform("accentTint", dark ? .10f : .81f, dark ? .33f : .93f, dark ? .25f : .86f, .12f);
            shader.setFloatUniform("highlightTint", 1f, 1f, 1f, 1f);
            shader.setFloatUniform("innerShade", .16f, .25f, .18f, 1f);
            shader.setFloatUniform("surfaceWarp", 3f);
            shader.setFloatUniform("chromatic", .25f);
            shader.setFloatUniform("highlightStrength", 1.55f);
            shader.setFloatUniform("noiseStrength", .005f);
            shader.setFloatUniform("materialOpacity", 1f);
            shader.setFloatUniform("insetPx", INSET_PX);
            return shader;
        } catch (IOException | RuntimeException unavailable) {
            android.util.Log.w("FinTrackGlass", "Using static dock material", unavailable);
            return null;
        }
    }

    void invalidateBackdrop() { dirty = true; }

    void draw(Canvas canvas, View dock, View source, float radius) {
        int width = dock.getWidth(), height = dock.getHeight();
        if (!canvas.isHardwareAccelerated() || width < 3 || height < 3) return;
        if (source != null && source.isLaidOut() && optics != null) {
            float x = dock.getX() - source.getX(), y = dock.getY() - source.getY();
            if (dirty || !backdrop.hasDisplayList() || x != oldX || y != oldY
                || width != oldWidth || height != oldHeight) {
                int w = width + margin * 2, h = height + margin * 2;
                backdrop.setPosition(0, 0, w, h);
                Canvas sample = backdrop.beginRecording(w, h);
                try {
                    sample.translate(margin - x, margin - y);
                    source.draw(sample);
                } finally {
                    backdrop.endRecording();
                }
                oldX = x;
                oldY = y;
                oldWidth = width;
                oldHeight = height;
                dirty = false;
            }
            bounds.set(INSET_PX, INSET_PX, width - INSET_PX, height - INSET_PX);
            clip.reset();
            clip.addRoundRect(bounds, radius, radius, Path.Direction.CW);
            int save = canvas.save();
            canvas.clipPath(clip);
            canvas.translate(-margin, -margin);
            canvas.drawRenderNode(backdrop);
            canvas.restoreToCount(save);
            optics.setFloatUniform("resolution", width, height);
            optics.setFloatUniform("cornerRadiusPx", radius);
            paint.setShader(optics);
            canvas.drawRoundRect(bounds, radius, radius, paint);
        }
    }
}
