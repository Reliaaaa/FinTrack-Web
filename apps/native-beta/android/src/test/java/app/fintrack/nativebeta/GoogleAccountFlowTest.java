package app.fintrack.nativebeta;

public final class GoogleAccountFlowTest {
    private static void check(boolean valid, String name) {
        if (!valid) throw new AssertionError(name);
    }

    public static void main(String[] args) {
        WebAccount.RequestError wait = new WebAccount.RequestError(429, "125");
        check(wait.retryAfterSeconds == 125, "retry-after seconds retained");
        check(wait.getMessage().contains("3 menit"), "retry-after shown in friendly message");
        check(new WebAccount.RequestError(429).getMessage().toLowerCase(java.util.Locale.ROOT).contains("coba lagi nanti"), "rate limit fallback");
        check(new WebAccount.RequestError(409).status == 409, "account conflict status retained");
        check(new WebAccount.RequestError(403).status == 403, "credential rejection status retained");
    }
}
