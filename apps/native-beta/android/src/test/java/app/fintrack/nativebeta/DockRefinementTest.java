package app.fintrack.nativebeta;

public final class DockRefinementTest {
    public static void main(String[] args) {
        expect(306, DockGeometry.widthDp(320, 6));
        expect(48, DockGeometry.slotWidthDp(DockGeometry.widthDp(320, 6), 6));
        expect(386, DockGeometry.widthDp(400, 6));
        expect(590, DockGeometry.widthDp(900, 8));
        expect(7, DockGeometry.sideMarginDp(320, DockGeometry.widthDp(320, 6)));
        expect(7, DockGeometry.sideMarginDp(400, DockGeometry.widthDp(400, 6)));
        for (int tab = 0; tab < 8; tab++) expect(tab, DockGeometry.selectedIndex(tab, true));
        for (int tab = 0; tab < 5; tab++) expect(tab, DockGeometry.selectedIndex(tab, false));
        for (int tab = 5; tab < 8; tab++) expect(5, DockGeometry.selectedIndex(tab, false));

        float[] endpoints = {DockMotion.position(0, 5, 0), DockMotion.position(0, 5, 1),
            DockMotion.position(7, 2, 0), DockMotion.position(7, 2, 1)};
        near(0, endpoints[0]); near(5, endpoints[1]); near(7, endpoints[2]); near(2, endpoints[3]);
        float middle = DockMotion.position(0, 5, .5f);
        if (!(middle > 0 && middle < 5)) throw new AssertionError("Transition must advance between endpoints");
        near(0, DockMotion.stretch(0)); near(0, DockMotion.stretch(1));
        if (DockMotion.DURATION_MS != 260) throw new AssertionError("Unexpected dock duration");
        System.out.println("Dock geometry and transition checks passed.");
    }

    private static void expect(int expected, int actual) {
        if (expected != actual) throw new AssertionError("Expected " + expected + ", got " + actual);
    }

    private static void near(float expected, float actual) {
        if (Math.abs(expected - actual) > .0001f) throw new AssertionError("Expected " + expected + ", got " + actual);
    }
}
