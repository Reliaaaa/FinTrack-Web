package app.fintrack.nativebeta;

final class DockMotion {
    static final int DURATION_MS = 248;

    private DockMotion() {}

    static float position(float from, float to, float fraction) {
        float travel = clamp(fraction);
        float smooth = travel * travel * (3f - 2f * travel);
        return from + (to - from) * smooth;
    }

    static float stretch(float fraction) {
        return (float) Math.sin(clamp(fraction) * Math.PI);
    }

    private static float clamp(float value) { return Math.max(0f, Math.min(1f, value)); }
}
