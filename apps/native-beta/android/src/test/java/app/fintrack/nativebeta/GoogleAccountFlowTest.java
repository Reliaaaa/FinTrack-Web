package app.fintrack.nativebeta;

public final class GoogleAccountFlowTest {
    private static void check(boolean valid, String name) {
        if (!valid) throw new AssertionError(name);
    }

    public static void main(String[] args) {
        DockRefinementTest.main(args);
        WebAccount.RequestError wait = new WebAccount.RequestError(429, "125");
        check(wait.retryAfterSeconds == 125, "retry-after seconds retained");
        check(wait.getMessage().contains("3 menit"), "retry-after shown in friendly message");
        check(new WebAccount.RequestError(429).getMessage().toLowerCase(java.util.Locale.ROOT).contains("coba lagi nanti"), "rate limit fallback");
        check(new WebAccount.RequestError(409).status == 409, "account conflict status retained");
        check(new WebAccount.RequestError(403).status == 403, "credential rejection status retained");
        check(PasswordResetPolicy.validEmail("person@example.com"), "password reset accepts valid email");
        check(!PasswordResetPolicy.validEmail("not-an-email"), "password reset rejects invalid email");
        check(PasswordResetPolicy.validOtp("042781"), "password reset accepts six digit OTP including leading zero");
        check(!PasswordResetPolicy.validOtp("42781"), "password reset rejects short OTP");
        check(PasswordResetPolicy.validPassword("password123"), "password reset accepts valid password");
        check(!PasswordResetPolicy.validPassword("short"), "password reset rejects short password");
        check(!PasswordResetPolicy.validPassword("😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀"), "password reset enforces 72 UTF-8 byte limit");
        check(PasswordResetPolicy.passwordsMatch("password123", "password123"), "password confirmation matches");
        check(!PasswordResetPolicy.passwordsMatch("password123", "password124"), "password confirmation mismatch rejected");
    }
}
