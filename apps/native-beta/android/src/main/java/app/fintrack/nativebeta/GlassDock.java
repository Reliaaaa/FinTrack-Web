package app.fintrack.nativebeta;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Outline;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Shader;
import android.os.Build;
import android.view.Gravity;
import android.view.View;
import android.view.ViewOutlineProvider;
import android.widget.LinearLayout;

final class GlassDock extends LinearLayout {
    private final View backdrop;
    private final boolean dark, motion;
    private final int accent;
    private final float density;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF shell = new RectF(), rim = new RectF(), marker = new RectF();
    private final Path clip = new Path();
    private final Frost frost;
    private boolean backdropDirty = true;
    private float position, stretch;
    private ValueAnimator transition;

    GlassDock(Context context, View backdrop, boolean dark, boolean motion, int accent, float initial, float initialStretch) {
        super(context);
        this.backdrop = backdrop;
        this.dark = dark;
        this.motion = motion;
        this.accent = accent;
        this.position = initial;
        this.stretch = initialStretch;
        density = getResources().getDisplayMetrics().density;
        frost = Build.VERSION.SDK_INT >= 31 ? new Frost() : null;
        setOrientation(HORIZONTAL);
        setGravity(Gravity.CENTER_VERTICAL);
        setPadding(Math.round(dp(3)), Math.round(dp(7)), Math.round(dp(3)), Math.round(dp(7)));
        setWillNotDraw(false);
        setElevation(dp(10));
        setOutlineProvider(new ViewOutlineProvider() {
            @Override public void getOutline(View view, Outline outline) {
                if (getWidth() <= 1 || getHeight() <= 1) return;
                outline.setRoundRect(1, 1, getWidth() - 1, getHeight() - 1, shellRadius(getHeight()));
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

    void backdropChanged() {
        backdropDirty = true;
        invalidate();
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

    @Override protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
        super.onLayout(changed, left, top, right, bottom);
        if (changed) backdropChanged();
    }

    @Override protected void onDetachedFromWindow() {
        if (transition != null) transition.cancel();
        if (frost != null) frost.clear();
        super.onDetachedFromWindow();
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (getWidth() < 2 || getHeight() < 2) return;
        shell.set(dp(.7f), dp(.7f), getWidth() - dp(.7f), getHeight() - dp(.7f));
        float curve = shellRadius(shell.height());
        clip.reset();
        clip.addRoundRect(shell, curve, curve, Path.Direction.CW);
        int save = canvas.save();
        canvas.clipPath(clip);
        boolean blurred = frost != null && canvas.isHardwareAccelerated();
        if (blurred) {
            frost.draw(canvas, backdrop, getLeft() + getTranslationX(), getTop() + getTranslationY(),
                getWidth(), getHeight(), dp(13), backdropDirty);
            backdropDirty = false;
        }

        int top = dark ? (blurred ? 0xDE174D38 : 0xF2174D38) : (blurred ? 0xEBFEFFF9 : 0xF4FEFFF9);
        int middle = dark ? (blurred ? 0xD40E3B2E : 0xEE0E3B2E) : (blurred ? 0xD8F4F8ED : 0xEEF4F8ED);
        int bottom = dark ? (blurred ? 0xE2071D16 : 0xF4071D16) : (blurred ? 0xDDE6F1E4 : 0xF1E8F2E5);
        gradient(top, middle, bottom);
        canvas.drawRect(shell, paint);
        paint.setShader(null);

        if (getChildCount() > 0) drawSelection(canvas);
        canvas.restoreToCount(save);

        paint.setColor(dark ? 0x702E7D5B : 0x603D6A53);
        paint.setStrokeWidth(dp(.85f));
        paint.setStyle(Paint.Style.STROKE);
        canvas.drawRoundRect(shell, curve, curve, paint);
        rim.set(shell);
        rim.inset(dp(1.1f), dp(1.1f));
        paint.setStrokeWidth(dp(1.65f));
        gradient(dark ? 0x57D6F7E8 : 0xFFFFFFFF, dark ? 0x15D6F7E8 : 0x5CFFFFFF, dark ? 0x235EBE97 : 0xC5FFFFFF);
        float inner = shellRadius(rim.height());
        canvas.drawRoundRect(rim, inner, inner, paint);
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
    }

    private void drawSelection(Canvas canvas) {
        int leftIndex = Math.max(0, Math.min(getChildCount() - 1, (int) position));
        View from = getChildAt(leftIndex);
        View to = getChildAt(Math.min(getChildCount() - 1, leftIndex + 1));
        if (from.getWidth() <= 0) return;
        float fraction = position - leftIndex;
        float center = mix((from.getLeft() + from.getRight()) / 2f, (to.getLeft() + to.getRight()) / 2f, fraction);
        float inset = dp(.5f);
        float halfWidth = mix(from.getWidth(), to.getWidth(), fraction) / 2f - inset + dp(2.25f) * stretch;
        float squeeze = dp(1.7f) * stretch;
        marker.set(center - halfWidth, getPaddingTop() + squeeze,
            center + halfWidth, getHeight() - getPaddingBottom() - squeeze);
        int hue = accent & 0x00FFFFFF;
        int light = dark ? (0x70000000 | hue) : 0xA5AFC6B7;
        int shade = dark ? (0x33000000 | hue) : 0x8AAFC6B7;
        paint.setShader(new LinearGradient(0, marker.top, 0, marker.bottom, light, shade, Shader.TileMode.CLAMP));
        float radius = Math.min(dp(16), Math.min(marker.width(), marker.height()) * .30f);
        canvas.drawRoundRect(marker, radius, radius, paint);
        paint.setShader(null);
    }

    private void gradient(int top, int middle, int bottom) {
        paint.setColor(Color.WHITE);
        paint.setShader(new LinearGradient(0, shell.top, 0, shell.bottom,
            new int[]{top, middle, bottom}, new float[]{0f, .48f, 1f}, Shader.TileMode.CLAMP));
    }

    private float shellRadius(float height) { return Math.min(dp(24), height / 2f); }

    private float dp(float value) { return value * density; }

    private static float mix(float from, float to, float fraction) { return from + (to - from) * fraction; }

    // Record the content sibling only so the sampled region never includes the dock itself.
    private static final class Frost {
        private final android.graphics.RenderNode sample = new android.graphics.RenderNode("Dock backdrop");
        private int margin;

        void clear() { sample.discardDisplayList(); }

        void draw(Canvas canvas, View source, float x, float y, int width, int height, float blur, boolean dirty) {
            if (dirty || !sample.hasDisplayList()) {
                margin = (int) Math.ceil(blur * 2);
                int sampleWidth = width + margin * 2;
                int sampleHeight = height + margin * 2;
                sample.setPosition(0, 0, sampleWidth, sampleHeight);
                sample.setRenderEffect(android.graphics.RenderEffect.createBlurEffect(blur, blur, Shader.TileMode.CLAMP));
                android.graphics.RecordingCanvas recording = sample.beginRecording();
                try {
                    recording.translate(margin - x, margin - y);
                    source.draw(recording);
                } finally { sample.endRecording(); }
            }
            int save = canvas.save();
            canvas.translate(-margin, -margin);
            canvas.drawRenderNode(sample);
            canvas.restoreToCount(save);
        }
    }
}
