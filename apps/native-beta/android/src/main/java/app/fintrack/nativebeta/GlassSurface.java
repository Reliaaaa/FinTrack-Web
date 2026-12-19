package app.fintrack.nativebeta;

import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;

final class GlassSurface {
    private GlassSurface() {}

    static Drawable create(boolean dark, float radius, int rim) {
        int[] tint = dark ? new int[]{0xF20E3B2E, 0xEE0E3B2E, 0xF2071D16}
            : new int[]{0xF5FEFFF9, 0xEAF4F8ED, 0xF1E8F2E5};
        GradientDrawable shell = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, tint);
        shell.setCornerRadius(radius);
        shell.setStroke(rim, dark ? 0x802E7D5B : 0x703D6A53);

        GradientDrawable highlight = new GradientDrawable();
        highlight.setColor(Color.TRANSPARENT);
        highlight.setCornerRadius(radius - rim);
        highlight.setStroke(rim, dark ? 0x40D6F7E8 : 0xCFFFFFFF);
        LayerDrawable glass = new LayerDrawable(new Drawable[]{shell, highlight});
        glass.setLayerInset(1, rim, rim, rim, rim);
        glass.setPadding(0, 0, 0, 0);
        return glass;
    }
}
