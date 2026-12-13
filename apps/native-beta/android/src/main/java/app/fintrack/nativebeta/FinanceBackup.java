package app.fintrack.nativebeta;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class FinanceBackup {
    private static final String WEB_FORMAT = "fintrack-web-backup";
    private static final String LOCAL_FORMAT = "fintrack-android-backup";
    static final int MAX_BYTES = 10 * 1024 * 1024;
    static final String[] COLLECTIONS = {"wallets", "entries", "budgets", "recurring"};
    private static final int[] LIMITS = {100, 10000, 200, 500};

    final JSONObject data;
    final boolean dark;
    final boolean localOnly;

    private FinanceBackup(JSONObject data, boolean dark, boolean localOnly) {
        this.data = data;
        this.dark = dark;
        this.localOnly = localOnly;
    }

    static byte[] create(JSONObject snapshot, boolean dark) throws JSONException, IOException {
        SimpleDateFormat date = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT);
        date.setTimeZone(TimeZone.getTimeZone("UTC"));
        JSONObject normalized = normalize(snapshot);
        String format = hasLegacySavingsBalance(normalized) ? LOCAL_FORMAT : WEB_FORMAT;
        JSONObject backup = new JSONObject().put("format", format).put("version", 1)
            .put("exportedAt", date.format(new Date())).put("theme", dark ? "dark" : "light")
            .put("data", normalized);
        byte[] bytes = backup.toString().getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BYTES) throw new IOException("Backup melebihi 10 MB.");
        return bytes;
    }

    static FinanceBackup read(InputStream input) throws IOException, JSONException {
        if (input == null) throw new IOException("File belum bisa dibuka.");
        ByteArrayOutputStream content = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        for (int size; (size = input.read(buffer)) != -1;) {
            if (content.size() + size > MAX_BYTES) throw new IOException("Ukuran backup maksimal 10 MB.");
            content.write(buffer, 0, size);
        }
        String json = content.toString(StandardCharsets.UTF_8.name());
        JSONObject backup = new JSONObject(json.startsWith("\uFEFF") ? json.substring(1) : json);
        String theme = backup.getString("theme");
        String format = backup.getString("format");
        if ((!WEB_FORMAT.equals(format) && !LOCAL_FORMAT.equals(format)) || backup.getInt("version") != 1
            || !Arrays.asList("light", "dark").contains(theme)) throw new IOException("Format backup belum didukung.");
        JSONObject data = normalize(backup.getJSONObject("data"));
        return new FinanceBackup(data, "dark".equals(theme), LOCAL_FORMAT.equals(format) || hasLegacySavingsBalance(data));
    }

    private static boolean hasLegacySavingsBalance(JSONObject data) throws JSONException {
        JSONArray wallets = data.getJSONArray("wallets");
        for (int i = 0; i < wallets.length(); i++) {
            JSONObject wallet = wallets.getJSONObject(i);
            if ("investment".equals(wallet.optString("type")) && wallet.optDouble("openingBalance", 0) != 0) return true;
        }
        return false;
    }

    private static JSONObject normalize(JSONObject snapshot) throws JSONException, IOException {
        JSONObject result = new JSONObject().put("name", required(snapshot, "name", 60));
        Set<String> walletIds = new HashSet<>();
        for (int i = 0; i < COLLECTIONS.length; i++) {
            String collection = COLLECTIONS[i];
            JSONArray rows = new JSONArray(snapshot.getJSONArray(collection).toString());
            if (rows.length() > LIMITS[i]) throw new IOException("Jumlah data melebihi batas FinTrack.");
            Set<String> ids = i == 0 ? walletIds : new HashSet<>();
            for (int index = 0; index < rows.length(); index++) {
                JSONObject row = rows.getJSONObject(index);
                String id = required(row, "id", 100);
                if (!ids.add(id)) throw new IOException("Backup berisi ID ganda.");
                if (i == 0) {
                    required(row, "name", 100);
                    String type = row.optString("type");
                    if ("savings".equals(type)) row.put("type", "investment");
                    if (!Arrays.asList("bank", "cash", "ewallet", "credit", "investment").contains(row.optString("type"))) {
                        throw new IOException("Jenis dompet tidak valid.");
                    }
                    validateAmount(row, "openingBalance", 0);
                    if (!row.optString("color").matches("#[0-9a-fA-F]{6}")) row.put("color", "#6B9071");
                    if (row.optLong("goal") <= 0) row.remove("goal");
                } else {
                    if (i != 3 || row.has("category")) required(row, "category", 100);
                    if (i == 2) {
                        validateAmount(row, "limit", 1);
                        if (row.has("period")) validateDate(row.getString("period") + "-01");
                        if (row.has("startDate")) validateDate(row.getString("startDate"));
                        if (row.has("endDate")) validateDate(row.getString("endDate"));
                        continue;
                    }
                    required(row, "title", 100);
                    boolean transfer = "transfer".equals(row.optString("type"));
                    if (!transfer && !Arrays.asList("income", "expense").contains(row.optString("type")) || i == 3 && transfer) {
                        throw new IOException("Jenis transaksi tidak valid.");
                    }
                    if (!walletIds.contains(row.optString("walletId"))) throw new IOException("Dompet sumber tidak ditemukan.");
                    validateAmount(row, "amount", i == 1 && row.has("goldMovement") ? 0 : 1);
                    if (i == 1) {
                        validateDate(row.getString("date"));
                        if (row.optString("targetWalletId").isEmpty()) row.remove("targetWalletId");
                        if (transfer && !row.has("goldMovement") && (!walletIds.contains(row.optString("targetWalletId"))
                            || row.optString("walletId").equals(row.optString("targetWalletId")))) throw new IOException("Dompet tujuan tidak valid.");
                        if (row.has("goldSourceWalletId") && !walletIds.contains(row.optString("goldSourceWalletId"))) {
                            throw new IOException("Dompet asal emas tidak ditemukan.");
                        }
                        if (row.has("investmentGrams")) {
                            Object weight = row.get("investmentGrams");
                            double grams = weight instanceof Number ? ((Number) weight).doubleValue() : 0;
                            if (!(grams >= 0.000001 && grams <= 1_000_000_000L)) throw new IOException("Berat emas tidak valid.");
                        }
                        if (row.has("goldMovement") && (!transfer || row.optLong("amount") != 0 || !row.has("investmentGrams")
                            || !Arrays.asList("deposit", "withdrawal").contains(row.optString("goldMovement")))) {
                            throw new IOException("Catatan emas tidak valid.");
                        }
                    } else {
                        validateDate(row.getString("nextDate"));
                        if (!row.has("category")) row.put("category", "Lainnya");
                        if (!row.has("frequency")) row.put("frequency", "monthly");
                        if (!Arrays.asList("weekly", "monthly", "yearly").contains(row.getString("frequency"))) {
                            throw new IOException("Frekuensi jadwal tidak valid.");
                        }
                    }
                }
            }
            result.put(collection, rows);
        }
        return result;
    }

    private static String required(JSONObject row, String key, int limit) throws JSONException, IOException {
        Object value = row.get(key);
        if (!(value instanceof String)) throw new IOException("Isi backup tidak valid.");
        String text = (String) value;
        if (text.trim().isEmpty() || text.length() > limit) throw new IOException("Isi backup tidak valid.");
        return text;
    }

    private static void validateAmount(JSONObject row, String key, long minimum) throws JSONException, IOException {
        Object value = row.get(key);
        if (!(value instanceof Number)) throw new IOException("Nominal backup tidak valid.");
        double amount = ((Number) value).doubleValue();
        if (Double.isNaN(amount) || amount < minimum || amount > 1_000_000_000_000L) {
            throw new IOException("Nominal backup tidak valid.");
        }
    }

    private static void validateDate(String value) throws IOException {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        format.setLenient(false);
        ParsePosition position = new ParsePosition(0);
        if (!value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") || format.parse(value, position) == null
            || position.getIndex() != value.length()) throw new IOException("Tanggal backup tidak valid.");
    }
}
