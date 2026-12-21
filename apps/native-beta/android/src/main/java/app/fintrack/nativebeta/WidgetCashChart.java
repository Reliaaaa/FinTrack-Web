package app.fintrack.nativebeta;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;

final class WidgetCashChart {
    private WidgetCashChart() {}

    static Bitmap draw(long[][] cashFlow) {
        int width = 264, height = 100;
        Bitmap image = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(image);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        int[] colors = {0xFF174D38, 0xFF88BE57};
        long maximum = 1;
        for (long[] month : cashFlow) for (long amount : month) maximum = Math.max(maximum, amount);
        float slot = (float) width / cashFlow.length;
        float barWidth = slot * .26f;
        float bottom = height - 4;
        for (int month = 0; month < cashFlow.length; month++) {
            for (int series = 0; series < colors.length; series++) {
                float x = slot * (month + .18f + .34f * series);
                float radius = barWidth / 2;
                paint.setColor(0xFFE0EBE1);
                canvas.drawRoundRect(x, 4, x + barWidth, bottom, radius, radius, paint);
                if (cashFlow[month][series] <= 0) continue;
                float top = bottom - Math.max(4, (float) ((bottom - 4) * (cashFlow[month][series] / (double) maximum)));
                paint.setColor(colors[series]);
                canvas.drawRoundRect(x, top, x + barWidth, bottom, radius, radius, paint);
            }
        }
        return image;
    }
}
