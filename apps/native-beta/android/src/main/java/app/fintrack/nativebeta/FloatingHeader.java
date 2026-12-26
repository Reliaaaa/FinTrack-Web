package app.fintrack.nativebeta;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Outline;
import android.graphics.Paint;
import android.graphics.RectF;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.widget.LinearLayout;

/** The material folds around the existing controls, keeping their 48 dp hit areas intact. */
final class FloatingHeader extends LinearLayout {
    static final int HEIGHT_DP = 64;
    private final float density;
    private final boolean dark;
    private final int surface;
    private final Paint rim = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF bounds = new RectF();
    private View backdrop;
    private DockOptics optics;
    private ValueAnimator transition;
    private float fold;
    private boolean compact;

    FloatingHeader(Context context, boolean dark, int surface) {
        super(context);
        this.dark = dark;
        this.surface = surface;
        density = getResources().getDisplayMetrics().density;
        setGravity(android.view.Gravity.CENTER_VERTICAL);
        setWillNotDraw(false);
        setClickable(true);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        rim.setStyle(Paint.Style.STROKE);
        rim.setStrokeWidth(density);
        rim.setColor(dark ? 0xFF5EBE97 : 0xFFFFFFFF);
        setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View v, Outline outline) {
                int x = Math.round(8 * density * fold), y = Math.round(4 * density * fold);
                outline.setRoundRect(x, y, getWidth() - x, getHeight() - y, radius());
                outline.setAlpha(.72f);
            }
        });
        setClipToOutline(true);
    }

    private float radius() { return 22 * density * fold; }
    void setBackdropSource(View source) { backdrop = source; }

    boolean onPageScroll(int y, boolean animate) {
        // Separate thresholds avoid rapid reversals around the folding point.
        boolean target = y >= density * (compact ? 20 : HEIGHT_DP);
        if (target != compact) {
            compact = target;
            if (transition != null) transition.cancel();
            float end = compact ? 1f : 0f;
            if (!animate) applyFold(end);
            else {
                transition = ValueAnimator.ofFloat(fold, end);
                transition.setDuration(250);
                // Normalized critically damped response, with no overshoot past the rim.
                transition.setInterpolator(t -> (float) ((1 - (1 + 8*t) * Math.exp(-8*t)) / (1 - 9*Math.exp(-8))));
                transition.addUpdateListener(frame -> applyFold((float) frame.getAnimatedValue()));
                transition.start();
            }
        }
        if (fold > 0 && optics != null) {
            optics.invalidateBackdrop();
            invalidate();
        }
        return compact;
    }

    private void applyFold(float value) {
        fold = value;
        setElevation(density * (3 + 6 * fold));
        invalidateOutline();
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        canvas.drawColor(surface);
        if (fold <= 0) return;
        if (canvas.isHardwareAccelerated() && backdrop != null) {
            if (optics == null) optics = new DockOptics(this, dark, density);
            optics.draw(canvas, this, backdrop, radius());
        }
        // The opaque surface is also the fallback when the shader is unavailable.
        int alpha = Math.round(255 * (1 - .24f * fold));
        canvas.drawColor((surface & 0xFFFFFF) | (alpha << 24));
        float x = density * (8 * fold + .5f), y = density * (4 * fold + .5f);
        bounds.set(x, y, getWidth() - x, getHeight() - y);
        rim.setAlpha(Math.round((dark ? 94 : 206) * fold));
        canvas.drawRoundRect(bounds, radius(), radius(), rim);
    }

    @Override protected void onDetachedFromWindow() {
        if (transition != null) transition.cancel();
        super.onDetachedFromWindow();
    }
}
