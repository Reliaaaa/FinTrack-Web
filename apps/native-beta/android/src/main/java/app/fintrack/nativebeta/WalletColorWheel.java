package app.fintrack.nativebeta;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Shader;
import android.graphics.SweepGradient;
import android.view.MotionEvent;
import android.view.View;

final class WalletColorWheel extends View {
    interface ColorChanged { void accept(int color); }

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float[] hsv = new float[3];
    private final ColorChanged onColor;
    private final float markerRadius;
    private Shader hue, saturation;
    private float centerX, centerY, radius;

    WalletColorWheel(Context context, int color, ColorChanged onColor) {
        super(context);
        this.onColor = onColor;
        markerRadius = 7f * getResources().getDisplayMetrics().density;
        setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        setClickable(true);
        setColor(color);
    }

    void setColor(int color) {
        Color.colorToHSV(color, hsv);
        invalidate();
    }

    void setBrightness(float brightness) {
        hsv[2] = brightness;
        publish();
    }

    private void publish() {
        invalidate();
        onColor.accept(Color.HSVToColor(hsv));
    }

    @Override protected void onSizeChanged(int width, int height, int oldWidth, int oldHeight) {
        centerX = width / 2f;
        centerY = height / 2f;
        radius = Math.min(centerX, centerY) - markerRadius - 1;
        if (radius <= 0) return;
        hue = new SweepGradient(centerX, centerY, new int[]{Color.RED, Color.YELLOW, Color.GREEN,
            Color.CYAN, Color.BLUE, Color.MAGENTA, Color.RED}, null);
        saturation = new RadialGradient(centerX, centerY, radius, Color.WHITE, 0x00FFFFFF, Shader.TileMode.CLAMP);
    }

    @Override protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        if (radius <= 0) return;
        paint.setShader(hue);
        paint.setColor(Color.WHITE);
        canvas.drawCircle(centerX, centerY, radius, paint);
        paint.setShader(saturation);
        canvas.drawCircle(centerX, centerY, radius, paint);
        paint.setShader(null);
        paint.setColor(Color.argb(Math.round(255 * (1 - hsv[2])), 0, 0, 0));
        canvas.drawCircle(centerX, centerY, radius, paint);
        double angle = Math.toRadians(hsv[0]);
        float x = centerX + (float) Math.cos(angle) * hsv[1] * radius;
        float y = centerY + (float) Math.sin(angle) * hsv[1] * radius;
        paint.setColor(Color.BLACK);
        canvas.drawCircle(x, y, markerRadius, paint);
        paint.setColor(Color.WHITE);
        canvas.drawCircle(x, y, markerRadius * .78f, paint);
        paint.setColor(Color.HSVToColor(hsv));
        canvas.drawCircle(x, y, markerRadius * .55f, paint);
    }

    @Override public boolean onTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_CANCEL) {
            getParent().requestDisallowInterceptTouchEvent(false);
            return true;
        }
        if (radius <= 0 || (action != MotionEvent.ACTION_DOWN && action != MotionEvent.ACTION_MOVE
            && action != MotionEvent.ACTION_UP)) return false;
        float x = event.getX() - centerX;
        float y = event.getY() - centerY;
        double distance = Math.hypot(x, y);
        if (action == MotionEvent.ACTION_DOWN) {
            if (distance > radius + markerRadius) return false;
            getParent().requestDisallowInterceptTouchEvent(true);
        }
        if (distance > 0) hsv[0] = (float) ((Math.toDegrees(Math.atan2(y, x)) + 360) % 360);
        hsv[1] = Math.min(1f, (float) distance / radius);
        if (hsv[2] == 0f) hsv[2] = 1f;
        publish();
        if (action == MotionEvent.ACTION_UP) {
            getParent().requestDisallowInterceptTouchEvent(false);
            performClick();
        }
        return true;
    }

    @Override public boolean performClick() {
        return super.performClick();
    }
}
