package app.fintrack.nativebeta;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RuntimeShader;
import android.graphics.RenderEffect;
import android.graphics.RenderNode;
import android.graphics.Shader;
import android.widget.LinearLayout;
import android.widget.ScrollView;

/** Fixed full-width app bar. Only the scrolling page behind its controls is blurred. */
final class FloatingHeader extends LinearLayout {
    static final int HEIGHT_DP = 64;
    private final float density;
    private final boolean dark;
    private final Paint glass = new Paint();
    private RuntimeShader optics;
    private final int bleed;
    private ScrollView scroll;
    private RenderNode sample;
    private boolean showTabTitle;

    FloatingHeader(Context context, boolean dark, int surface) {
        super(context);
        this.dark = dark;
        density = getResources().getDisplayMetrics().density;
        bleed = Math.round(12 * density);
        setGravity(android.view.Gravity.CENTER_VERTICAL);
        setBackgroundColor(surface);
        setClickable(true);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    void setBackdropSource(ScrollView source) { scroll = source; }

    boolean onPageScroll(int y) {
        showTabTitle = y >= density * (showTabTitle ? 20 : HEIGHT_DP);
        invalidate();
        return showTabTitle;
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (scroll == null || scroll.getScrollY() <= 0 || scroll.getChildCount() == 0) return;
        float progress = Math.min(1f, scroll.getScrollY() / (32f * density));
        if (canvas.isHardwareAccelerated()) {
            if (sample == null) {
                optics = DockOptics.loadOptics(this, dark);
                if (optics != null) {
                    optics.setFloatUniform("cornerRadiusPx", 0f);
                    optics.setFloatUniform("insetPx", 0f);
                    glass.setShader(optics);
                }
                sample = new RenderNode("FinTrack header background");
                sample.setRenderEffect(RenderEffect.createBlurEffect(4 * density, 4 * density, Shader.TileMode.CLAMP));
            }
            // Record only the strip behind the bar, plus room for the blur kernel.
            sample.setPosition(0, 0, getWidth(), getHeight() + bleed);
            Canvas layer = sample.beginRecording();
            try {
                android.view.View page = scroll.getChildAt(0);
                layer.translate(page.getX(), page.getY() - scroll.getScrollY());
                page.draw(layer);
            } finally {
                sample.endRecording();
            }
            sample.setAlpha((optics == null ? .32f : 1f) * progress);
            canvas.drawRenderNode(sample);
            if (optics != null) {
                optics.setFloatUniform("resolution", getWidth(), getHeight());
                glass.setAlpha(Math.round(255 * progress));
                canvas.drawRect(0, 0, getWidth(), getHeight(), glass);
            }
        }
    }
}
