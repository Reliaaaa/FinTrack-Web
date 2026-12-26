package app.fintrack.nativebeta;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.HttpCookie;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Holds a separate web session for this process. No credentials or account data are written to disk. */
final class WebAccount {
    static final String ORIGIN = "https://fintrack-web671.vercel.app";
    private final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER);

    JSONObject login(String email, String password) throws IOException, JSONException {
        cookies.getCookieStore().removeAll();
        try {
            request("/api/v1/auth/login", new JSONObject().put("email", email).put("password", password));
            return refresh();
        } catch (IOException | JSONException error) {
            cookies.getCookieStore().removeAll();
            throw error;
        }
    }

    JSONObject refresh() throws IOException, JSONException {
        JSONObject result = request("/api/v1/bootstrap", null);
        if (!result.has("user") || !result.has("data")) throw new IOException("Data akun belum tersedia.");
        return result;
    }

    JSONObject googleNonce(String intent) throws IOException, JSONException {
        return request("/api/v1/auth/native/google/nonce", new JSONObject().put("intent", intent));
    }

    JSONObject requestPasswordReset(String email) throws IOException, JSONException {
        return request("/api/v1/auth/password-reset/request", new JSONObject().put("email", email));
    }

    JSONObject verifyPasswordReset(String email, String otp) throws IOException, JSONException {
        return request("/api/v1/auth/password-reset/verify", new JSONObject().put("email", email).put("otp", otp));
    }

    JSONObject resetPassword(String email, String token, String password) throws IOException, JSONException {
        return request("/api/v1/auth/password-reset/reset", new JSONObject().put("email", email)
            .put("token", token).put("password", password));
    }

    JSONObject googleSignIn(String idToken, String nonce) throws IOException, JSONException {
        cookies.getCookieStore().removeAll();
        try {
            request("/api/v1/auth/native/google/sign-in", new JSONObject().put("idToken", idToken).put("nonce", nonce));
            return refresh();
        } catch (IOException | JSONException error) {
            cookies.getCookieStore().removeAll();
            throw error;
        }
    }

    void googleLink(String idToken, String nonce, String password) throws IOException, JSONException {
        request("/api/v1/auth/native/google/link", new JSONObject().put("idToken", idToken)
            .put("nonce", nonce).put("password", password));
    }

    JSONObject linkedAccounts() throws IOException, JSONException {
        return request("/api/v1/auth/accounts", null);
    }

    void unlinkGoogle(String password) throws IOException, JSONException {
        request("/api/v1/auth/accounts/google", "DELETE", new JSONObject().put("password", password));
    }

    void logout() throws IOException, JSONException {
        try { request("/api/v1/auth/logout", new JSONObject()); }
        finally { cookies.getCookieStore().removeAll(); }
    }

    JSONObject addTransaction(JSONObject account, JSONObject entry) throws IOException, JSONException {
        return append(account, "entries", entry);
    }

    JSONObject changeEntry(JSONObject account, String id, JSONObject fields) throws IOException, JSONException {
        JSONObject updated = new JSONObject(account.toString());
        FinanceRecords.changeEntry(updated.getJSONObject("data"), id, fields);
        return saveSnapshot(updated);
    }

    JSONObject addWallet(JSONObject account, JSONObject wallet) throws IOException, JSONException {
        return append(account, "wallets", wallet);
    }

    JSONObject changeRecord(JSONObject account, String collection, String id, JSONObject fields) throws IOException, JSONException {
        JSONObject updated = new JSONObject(account.toString());
        FinanceRecords.change(updated.getJSONObject("data"), collection, id, fields);
        return saveSnapshot(updated);
    }

    JSONObject removeCategory(JSONObject account, String category) throws IOException, JSONException {
        JSONObject updated = new JSONObject(account.toString());
        FinanceRecords.removeCategory(updated.getJSONObject("data"), category);
        return saveSnapshot(updated);
    }

    JSONObject restore(JSONObject account, JSONObject snapshot) throws IOException, JSONException {
        JSONObject updated = new JSONObject(account.toString());
        updated.put("data", snapshot);
        updated.getJSONObject("user").put("name", snapshot.getString("name"));
        return saveSnapshot(updated);
    }

    JSONObject security(JSONObject account) throws IOException, JSONException {
        JSONObject result = request("/api/v1/auth/account", null);
        if (!account.getJSONObject("user").getString("id").equals(result.getString("accountId"))) throw new RequestError(401);
        return result;
    }

    JSONObject changePassword(JSONObject account, String currentPassword, String newPassword) throws IOException, JSONException {
        request("/api/v1/auth/account", accountAction(account, "password").put("currentPassword", currentPassword)
            .put("newPassword", newPassword));
        return account;
    }

    void deleteAccount(JSONObject account, String password) throws IOException, JSONException {
        JSONObject payload = accountAction(account, "delete").put("confirmation", "HAPUS");
        if (password != null) payload.put("password", password);
        request("/api/v1/auth/account", payload);
        cookies.getCookieStore().removeAll();
    }

    private JSONObject accountAction(JSONObject account, String action) throws JSONException {
        return new JSONObject().put("action", action).put("accountId", account.getJSONObject("user").getString("id"));
    }

    JSONObject rename(JSONObject account, String name) throws IOException, JSONException {
        JSONObject updated = new JSONObject(account.toString());
        updated.getJSONObject("data").put("name", name);
        updated.getJSONObject("user").put("name", name);
        return saveSnapshot(updated);
    }

    private JSONObject append(JSONObject account, String collection, JSONObject entry) throws IOException, JSONException {
        JSONObject updated = new JSONObject(account.toString());
        JSONArray entries = updated.getJSONObject("data").getJSONArray(collection);
        for (int index = 0; index < entries.length(); index++) {
            if (entry.getString("id").equals(entries.getJSONObject(index).optString("id"))) return updated;
        }
        if ("entries".equals(collection)) {
            JSONArray reordered = new JSONArray().put(entry);
            for (int index = 0; index < entries.length(); index++) reordered.put(entries.get(index));
            updated.getJSONObject("data").put(collection, reordered);
        } else entries.put(entry);
        return saveSnapshot(updated);
    }

    private JSONObject saveSnapshot(JSONObject updated) throws IOException, JSONException {
        JSONObject saved = request("/api/v1/data", "PUT", new JSONObject()
            .put("accountId", updated.getJSONObject("user").getString("id"))
            .put("version", updated.getString("version"))
            .put("data", updated.getJSONObject("data")));
        updated.put("version", saved.getString("version"));
        return updated;
    }

    JSONObject changePhoto(JSONObject account, String photo) throws IOException, JSONException {
        JSONObject updated = new JSONObject(account.toString());
        JSONObject user = updated.getJSONObject("user");
        JSONObject saved = request("/api/v1/auth/account", new JSONObject().put("action", "photo")
            .put("accountId", user.getString("id")).put("image", photo == null ? JSONObject.NULL : photo));
        user.put("image", saved.get("image"));
        return updated;
    }

    GoldQuote goldSpot() throws IOException, JSONException {
        return GoldQuote.from(request("/api/v1/gold/spot", null));
    }

    private JSONObject request(String path, JSONObject payload) throws IOException, JSONException {
        return request(path, payload == null ? "GET" : "POST", payload);
    }

    private JSONObject request(String path, String method, JSONObject payload) throws IOException, JSONException {
        URI uri = URI.create(ORIGIN + path);
        HttpsURLConnection connection = (HttpsURLConnection) new URL(uri.toString()).openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setConnectTimeout(12_000);
            connection.setReadTimeout(20_000);
            connection.setRequestProperty("Accept", "application/json");
            for (Map.Entry<String, List<String>> header : cookies.get(uri, Collections.emptyMap()).entrySet()) {
                for (String value : header.getValue()) connection.addRequestProperty(header.getKey(), value);
            }
            if (payload != null) {
                byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);
                connection.setRequestMethod(method);
                connection.setRequestProperty("Origin", ORIGIN);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setFixedLengthStreamingMode(body.length);
                connection.setDoOutput(true);
                try (OutputStream output = connection.getOutputStream()) { output.write(body); }
            }
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) throw new RequestError(status, connection.getHeaderField("Retry-After"), errorCode(connection));
            cookies.put(uri, connection.getHeaderFields());
            for (HttpCookie cookie : cookies.getCookieStore().getCookies()) cookie.setVersion(0);
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                for (int bytes; (bytes = input.read(buffer)) != -1;) {
                    if (output.size() + bytes > 12_000_000) throw new IOException("Data akun terlalu besar untuk beta ini.");
                    output.write(buffer, 0, bytes);
                }
                return new JSONObject(output.toString(StandardCharsets.UTF_8.name()));
            }
        } finally {
            connection.disconnect();
        }
    }

    private String errorCode(HttpsURLConnection connection) {
        InputStream input = connection.getErrorStream();
        if (input == null) return null;
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[1024];
            for (int count; (count = stream.read(buffer)) != -1;) {
                if (output.size() + count > 8192) return null;
                output.write(buffer, 0, count);
            }
            return new JSONObject(output.toString(StandardCharsets.UTF_8.name())).optString("error", null);
        } catch (Exception ignored) { return null; }
    }

    static final class RequestError extends IOException {
        final int status;
        final int retryAfterSeconds;
        final String code;
        RequestError(int status) { this(status, null, null); }
        RequestError(int status, String retryAfter) { this(status, retryAfter, null); }
        RequestError(int status, String retryAfter, String code) {
            super("account_requires_password_login".equals(code) ? "Masuk dengan email dan kata sandi, lalu hubungkan Google melalui Pengaturan."
                : "account_conflict".equals(code) ? "Akun Google sudah terhubung ke akun FinTrack lain."
                : status == 401 ? "Email atau kata sandi salah, atau sesi sudah berakhir."
                : status == 400 ? "Periksa kembali isian atau kata sandi saat ini."
                : status == 403 ? "Akses ditolak. Periksa verifikasi email di FinTrack Web."
                : status == 409 || status == 412 ? "Data akun berubah. Muat ulang data sebelum menyimpan."
                : status == 413 ? "Data akun terlalu besar untuk disimpan dari APK."
                : status == 429 ? "Terlalu banyak percobaan. Coba lagi nanti."
                : "Layanan akun belum bisa diakses. Coba lagi nanti.");
            this.status = status;
            this.code = code;
            int seconds;
            try { seconds = Integer.parseInt(retryAfter); } catch (NumberFormatException | NullPointerException ignored) { seconds = 0; }
            retryAfterSeconds = seconds > 0 ? seconds : 0;
        }
        @Override public String getMessage() {
            if (status != 429 || retryAfterSeconds == 0) return super.getMessage();
            int minutes = (retryAfterSeconds + 59) / 60;
            return "Terlalu banyak percobaan. Coba lagi dalam " + (retryAfterSeconds < 60 ? retryAfterSeconds + " detik." : minutes + " menit.");
        }
    }
}
