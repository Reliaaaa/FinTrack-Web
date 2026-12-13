package app.fintrack.nativebeta;

final class PaletteColor {
    private PaletteColor() {}

    static int oklch(double lightness, double chroma, double hue) {
        double angle = Math.toRadians(hue);
        double a = chroma * Math.cos(angle);
        double b = chroma * Math.sin(angle);
        double l = cube(lightness + .3963377774 * a + .2158037573 * b);
        double m = cube(lightness - .1055613458 * a - .0638541728 * b);
        double s = cube(lightness - .0894841775 * a - 1.2914855480 * b);
        int red = srgb(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s);
        int green = srgb(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s);
        int blue = srgb(-.0041960863 * l - .7034186147 * m + 1.7076147010 * s);
        return 0xFF000000 | red << 16 | green << 8 | blue;
    }

    private static double cube(double value) { return value * value * value; }

    private static int srgb(double value) {
        double linear = Math.max(0, Math.min(1, value));
        double encoded = linear <= .0031308 ? 12.92 * linear : 1.055 * Math.pow(linear, 1 / 2.4) - .055;
        return (int) Math.round(encoded * 255);
    }
}
