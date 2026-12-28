package app.fintrack.nativebeta;

final class DockMotion {
    static final int DURATION_MS = 260;

    private DockMotion() {}

    static float position(float from, float to, float fraction) {
        float eased = bezier(clamp(fraction), .24f, .72f, .28f, 1f);
        return from + (to - from) * eased;
    }

    static float stretch(float fraction) {
        return (float) Math.sin(clamp(fraction) * Math.PI);
    }

    private static float bezier(float x, float x1, float y1, float x2, float y2) {
        if (x <= 0f) return 0f;
        if (x >= 1f) return 1f;
        float low = 0f, high = 1f, t = x;
        for (int i = 0; i < 14; i++) {
            float bx = curve(t, x1, x2);
            if (bx < x) low = t; else high = t;
            t = (low + high) * .5f;
        }
        return curve(t, y1, y2);
    }

    private static float curve(float t, float p1, float p2) {
        float inverse = 1f - t;
        return 3f * inverse * inverse * t * p1 + 3f * inverse * t * t * p2 + t * t * t;
    }

    private static float clamp(float value) { return Math.max(0f, Math.min(1f, value)); }
}
