package app.fintrack.nativebeta;

import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.RippleDrawable;
import android.graphics.drawable.StateListDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.LayerDrawable;

final class GlassSurface {
    private GlassSurface() {}

    static Drawable create(boolean dark, float radius, int rim) {
        int[] tint = dark ? new int[]{0xF20E3B2E, 0xEE0E3B2E, 0xF2071D16}
            : new int[]{0xF5FEFFF9, 0xEAF4F8ED, 0xF1E8F2E5};
        return material(tint, dark, radius, rim);
    }

    static Drawable button(boolean dark, boolean filled, boolean accent, boolean motion, float radius, int rim) {
        int[] tint;
        if (dark) {
            tint = filled ? (accent ? new int[]{0xF0377355, 0xF024553D} : new int[]{0xEE225841, 0xF00E3B2E})
                : accent ? new int[]{0x88327558, 0x64174D38} : new int[]{0x64174D38, 0x33071D16};
        } else {
            tint = filled ? (accent ? new int[]{0xF4D6EEDD, 0xF4BBDAC0} : new int[]{0xF8FFFFFF, 0xF4E3EEE1})
                : accent ? new int[]{0x89DAF3DE, 0x60B9D7BB} : new int[]{0x70FFFFFF, 0x36E4EFE4};
        }
        Drawable normal = material(tint, dark, radius, rim);
        int feedback = dark ? 0x435EBE97 : 0x3446664C;
        if (motion) return new RippleDrawable(ColorStateList.valueOf(feedback), normal, null);
        StateListDrawable states = new StateListDrawable();
        states.addState(new int[]{android.R.attr.state_pressed}, material(new int[]{feedback, tint[1]}, dark, radius, rim));
        states.addState(new int[0], normal);
        return states;
    }

    private static Drawable material(int[] tint, boolean dark, float radius, int rim) {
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
