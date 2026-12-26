package app.fintrack.nativebeta;

import java.nio.charset.StandardCharsets;

final class PasswordResetPolicy {
    private PasswordResetPolicy() {}

    static boolean validEmail(String email) {
        return email != null && email.length() <= 255 && email.matches("(?i)^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$");
    }

    static boolean validOtp(String otp) {
        return otp != null && otp.matches("\\d{6}");
    }

    static boolean validPassword(String password) {
        return password != null && password.length() >= 8 && password.getBytes(StandardCharsets.UTF_8).length <= 72;
    }

    static boolean passwordsMatch(String password, String confirmation) {
        return password != null && password.equals(confirmation);
    }
}
