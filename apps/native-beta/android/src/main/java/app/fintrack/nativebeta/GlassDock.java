package app.fintrack.nativebeta;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Outline;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.view.Gravity;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.widget.LinearLayout;

final class GlassDock extends LinearLayout {
    private final boolean dark, motion;
    private final float density;
    private final View source;
    private DockOptics optics;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private static final int CORNER_DP = 24;
    private static final int SELECTION_INSET_DP = 7;
    private final RectF marker = new RectF();
    private float position, stretch;
    private ValueAnimator transition;

    GlassDock(Context context, boolean dark, boolean motion, float initial, float initialStretch, View source) {
        super(context);
        this.dark = dark;
        this.motion = motion;
        this.source = source;
        this.position = initial;
        this.stretch = initialStretch;
        density = getResources().getDisplayMetrics().density;
        setOrientation(HORIZONTAL);
        setGravity(Gravity.CENTER_VERTICAL);
        setBackground(GlassSurface.create(dark, dp(CORNER_DP), Math.round(dp(1))));
        int sidePadding = Math.round(dp(3));
        int inset = Math.round(dp(SELECTION_INSET_DP));
        setPadding(sidePadding, inset, sidePadding, inset);
        setWillNotDraw(false);
        setElevation(dp(10));
        setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) {
                if (getWidth() <= 1 || getHeight() <= 1) return;
                outline.setRoundRect(0, 0, getWidth(), getHeight(), dp(CORNER_DP));
                outline.setAlpha(.74f);
            }
        });
    }

    float position() { return position; }
    float stretch() { return stretch; }

    void select(int target) {
        if (transition != null) transition.cancel();
        if (!motion || Math.abs(position - target) < .001f) {
            position = target;
            stretch = 0f;
            invalidate();
            return;
        }
        float from = position;
        float previousStretch = stretch;
        transition = ValueAnimator.ofFloat(0f, 1f);
        transition.setInterpolator(new android.view.animation.LinearInterpolator());
        transition.setDuration(DockMotion.DURATION_MS);
        transition.addUpdateListener(frame -> {
            float fraction = (float) frame.getAnimatedValue();
            position = DockMotion.position(from, target, fraction);
            stretch = previousStretch * (1f - fraction) + DockMotion.stretch(fraction);
            invalidate();
        });
        transition.start();
    }

    @Override protected void onMeasure(int widthSpec, int heightSpec) {
        super.onMeasure(widthSpec, heightSpec);
        int slotHeight = Math.max(0, getMeasuredHeight() - getPaddingTop() - getPaddingBottom());
        for (int i = 0; i < getChildCount(); i++) {
            View slot = getChildAt(i);
            slot.measure(MeasureSpec.makeMeasureSpec(slot.getMeasuredWidth(), MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(slotHeight, MeasureSpec.EXACTLY));
        }
    }

    @Override protected void onDetachedFromWindow() {
        if (transition != null) transition.cancel();
        super.onDetachedFromWindow();
    }

    void refreshGlass() {
        if (optics != null) optics.invalidateBackdrop();
        invalidate();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (canvas.isHardwareAccelerated()) {
            if (optics == null) optics = new DockOptics(this, dark, density);
            optics.draw(canvas, this, source, dp(CORNER_DP));
        }
        if (getChildCount() > 0) drawSelection(canvas);
    }

    private void drawSelection(Canvas canvas) {
        int leftIndex = Math.max(0, Math.min(getChildCount() - 1, (int) position));
        View from = getChildAt(leftIndex);
        View to = getChildAt(Math.min(getChildCount() - 1, leftIndex + 1));
        if (from.getWidth() <= 0) return;
        float fraction = position - leftIndex;
        float center = mix((from.getLeft() + from.getRight()) / 2f, (to.getLeft() + to.getRight()) / 2f, fraction);
        float inset = getPaddingTop();
        float slotWidth = mix(from.getWidth(), to.getWidth(), fraction);
        float halfWidth = slotWidth / 2f - (inset - getPaddingLeft()) + dp(2.25f) * stretch;
        halfWidth = Math.min(halfWidth, Math.min(center, getWidth() - center) - inset);
        float squeeze = dp(1.7f) * stretch;
        if (halfWidth <= 0f || getHeight() <= 2f * (inset + squeeze)) return;
        marker.set(center - halfWidth, inset + squeeze,
            center + halfWidth, getHeight() - inset - squeeze);
        int light = dark ? 0xC02E7D5B : 0xC5AFC6B7;
        int shade = dark ? 0x88174D38 : 0x8AAFC6B7;
        paint.setShader(new LinearGradient(0, marker.top, 0, marker.bottom, light, shade, Shader.TileMode.CLAMP));
        float radius = Math.min(dp(CORNER_DP) - inset, Math.min(marker.width(), marker.height()) / 2f);
        canvas.drawRoundRect(marker, radius, radius, paint);
        paint.setShader(null);
    }

    private float dp(float value) { return value * density; }

    private static float mix(float from, float to, float fraction) { return from + (to - from) * fraction; }
}
