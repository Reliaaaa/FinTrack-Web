package app.fintrack.nativebeta;

import android.animation.AnimatorSet;
import android.animation.ObjectAnimator;
import android.animation.StateListAnimator;
import android.animation.ValueAnimator;
import android.content.Context;
import android.os.Build;
import android.provider.Settings;
import android.view.View;
import android.view.animation.PathInterpolator;
import android.widget.TextView;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ReplacementSpan;

final class Motion {
    static final PathInterpolator ENTER = new PathInterpolator(.22f, 1f, .36f, 1f);
    private static final PathInterpolator RELEASE = new PathInterpolator(.2f, 1.35f, .4f, 1f);

    static boolean enabled(Context context) {
        return Build.VERSION.SDK_INT >= 26 ? ValueAnimator.areAnimatorsEnabled()
            : Settings.Global.getFloat(context.getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) != 0f;
    }

    static void enter(View view, float distance, int delay) {
        view.animate().cancel();
        view.setAlpha(0);
        view.setTranslationY(distance);
        view.setScaleX(.97f);
        view.setScaleY(.97f);
        view.animate().alpha(1f).translationY(0).scaleX(1f).scaleY(1f)
            .setStartDelay(delay).setInterpolator(ENTER).setDuration(200).start();
    }

    static void reveal(View view, float x, float y) {
        view.animate().cancel();
        view.setPivotX(x);
        view.setPivotY(y);
        view.setScaleX(.97f);
        view.setScaleY(.97f);
        view.setAlpha(0f);
        view.animate().scaleX(1).scaleY(1).alpha(1).setDuration(230).setInterpolator(ENTER).start();
    }

    static void menuItem(View view, float distance, int delay) {
        view.setAlpha(0);
        view.setTranslationY(distance);
        view.animate().alpha(1f).translationY(0f).setStartDelay(delay).setDuration(185).setInterpolator(ENTER).start();
    }

    static void dockIcon(View view, float distance, boolean animated) {
        if (!animated) return;
        view.animate().cancel();
        view.setScaleX(1.07f);
        view.setScaleY(.91f);
        view.setTranslationY(distance);
        view.animate().scaleX(1f).scaleY(1f).translationY(0).setDuration(240).setInterpolator(RELEASE).start();
    }

    static void handoff(View view, float fromX, float fromY) {
        if (!view.isLaidOut()) return;
        int[] destination = new int[2];
        view.getLocationOnScreen(destination);
        view.animate().cancel();
        view.setTranslationX(fromX - destination[0] - view.getWidth() / 2f);
        view.setTranslationY(fromY - destination[1] - view.getHeight() / 2f);
        view.setAlpha(.5f);
        view.animate().translationX(0).translationY(0).alpha(1f).setDuration(240).setInterpolator(ENTER).start();
    }

    static void press(View view) {
        StateListAnimator states = new StateListAnimator();
        states.addState(new int[]{android.R.attr.state_pressed}, scale(view, .97f, 150, ENTER));
        states.addState(new int[0], scale(view, 1f, 150, ENTER));
        view.setStateListAnimator(states);
    }

    private static AnimatorSet scale(View view, float scale, int duration, PathInterpolator easing) {
        AnimatorSet change = new AnimatorSet();
        change.playTogether(ObjectAnimator.ofFloat(view, View.SCALE_X, scale), ObjectAnimator.ofFloat(view, View.SCALE_Y, scale));
        change.setInterpolator(easing);
        change.setDuration(duration);
        return change;
    }

    static void shake(View view, float density) {
        view.animate().cancel();
        ObjectAnimator shake = ObjectAnimator.ofFloat(view, View.TRANSLATION_X,
            0f, -10 * density, 10 * density, -6 * density, 6 * density, -3 * density, 0f);
        shake.setDuration(360);
        shake.start();
    }

    static void number(TextView view, String value) {
        if (!value.matches(".*[1-9].*")) return;
        view.setFontFeatureSettings("'kern' 1, 'tnum' 1");
        view.setContentDescription(value);
        float[] progress = {0f};
        SpannableString digits = new SpannableString(value);
        for (int index = 0; index < value.length(); index++) {
            char digit = value.charAt(index);
            if (digit >= '1' && digit <= '9') digits.setSpan(new RollingDigit(digit, progress), index, index + 1,
                Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        view.setText(digits);
        ValueAnimator roll = ValueAnimator.ofFloat(0f, 1f);
        roll.setInterpolator(ENTER);
        roll.setDuration(230);
        roll.addUpdateListener(frame -> {
            if (!view.isAttachedToWindow()) { roll.cancel(); return; }
            progress[0] = (float) frame.getAnimatedValue();
            if (progress[0] >= 1f) view.setText(value);
            else view.invalidate();
        });
        view.post(() -> { if (view.isAttachedToWindow()) roll.start(); });
    }

    private static final class RollingDigit extends ReplacementSpan {
        private final String target;
        private final float[] progress;

        RollingDigit(char digit, float[] progress) {
            target = String.valueOf(digit);
            this.progress = progress;
        }

        @Override public int getSize(Paint paint, CharSequence text, int start, int end, Paint.FontMetricsInt metrics) {
            return Math.round(paint.measureText(target));
        }

        @Override public void draw(Canvas canvas, CharSequence text, int start, int end, float x,
            int top, int baseline, int bottom, Paint paint) {
            float height = bottom - top;
            float offset = height * progress[0];
            int saved = canvas.save();
            canvas.clipRect(x, top, x + paint.measureText(target), bottom);
            canvas.drawText("0", x, baseline - offset, paint);
            canvas.drawText(target, x, baseline + height - offset, paint);
            canvas.restoreToCount(saved);
        }
    }
}
