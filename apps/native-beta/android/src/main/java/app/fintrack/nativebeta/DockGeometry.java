package app.fintrack.nativebeta;

/** Deterministic sizing rules for the compact and full Android docks. */
final class DockGeometry {
    static final int MIN_TARGET_DP = 48;
    static final int PREFERRED_TARGET_DP = 64;
    static final int HORIZONTAL_INSET_DP = 7;
    static final int OUTER_MARGIN_DP = 7;
    static final int MAX_WIDTH_DP = 600;

    private DockGeometry() {}

    static int widthDp(int screenWidthDp, int itemCount) {
        int preferredSlot = itemCount >= 8 ? 72 : PREFERRED_TARGET_DP;
        int content = itemCount * preferredSlot + HORIZONTAL_INSET_DP * 2;
        return Math.max(0, Math.min(Math.min(MAX_WIDTH_DP, content), screenWidthDp - OUTER_MARGIN_DP * 2));
    }

    static int sideMarginDp(int screenWidthDp, int widthDp) {
        return Math.max(0, (screenWidthDp - widthDp) / 2);
    }

    static int slotWidthDp(int widthDp, int itemCount) {
        return itemCount <= 0 ? 0 : Math.max(0, widthDp - HORIZONTAL_INSET_DP * 2) / itemCount;
    }

    static int selectedIndex(int tab, boolean fullDock) {
        return fullDock ? Math.max(0, Math.min(7, tab)) : Math.max(0, Math.min(5, tab));
    }
}
