package app.fintrack.nativebeta;

final class NavigationGesture {
    enum Direction { NONE, LEFT, RIGHT }

    static Direction swipe(float dx, float dy, float density, long duration) {
        float horizontal = Math.abs(dx);
        if (duration > 750 || horizontal < 52 * density || horizontal < 1.75f * Math.abs(dy)) return Direction.NONE;
        return dx < 0 ? Direction.LEFT : Direction.RIGHT;
    }

    static int adjacent(int activeTab, Direction direction) {
        if (direction == Direction.LEFT && activeTab >= 0 && activeTab < 4) return activeTab + 1;
        if (direction == Direction.RIGHT && activeTab > 0) return Math.min(4, activeTab - 1);
        return -1;
    }

    private NavigationGesture() {}
}
