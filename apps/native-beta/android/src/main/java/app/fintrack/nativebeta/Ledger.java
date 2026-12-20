package app.fintrack.nativebeta;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.Locale;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class Ledger {
    private final SharedPreferences storage;
    private final String demo;
    private JSONObject snapshot;
    private JSONObject account;
    boolean recovered;

    Ledger(Context context) throws IOException {
        storage = context.getSharedPreferences("fintrack-beta", Context.MODE_PRIVATE);
        try (InputStream stream = context.getAssets().open("demo.json");
             ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            byte[] chunk = new byte[4096];
            for (int length; (length = stream.read(chunk)) != -1;) buffer.write(chunk, 0, length);
            demo = buffer.toString(StandardCharsets.UTF_8.name());
        }
        String stored = storage.getString("snapshot", demo);
        try {
            snapshot = decode(stored);
        } catch (JSONException invalidSnapshot) {
            recovered = true;
            try { snapshot = decode(demo); }
            catch (JSONException invalidDemo) { throw new IOException("Data contoh tidak valid", invalidDemo); }
        }
    }

    private JSONObject decode(String input) throws JSONException {
        JSONObject value = new JSONObject(input);
        for (String list : new String[]{"wallets", "entries", "budgets", "recurring"}) value.getJSONArray(list);
        return value;
    }

    boolean reset() {
        if (account != null) return false;
        try {
            JSONObject initial = decode(demo);
            if (!storage.edit().remove("snapshot").commit()) return false;
            snapshot = initial;
            recovered = false;
            return true;
        } catch (JSONException error) {
            return false;
        }
    }

    private boolean commit(JSONObject candidate) {
        String previous = storage.getString("snapshot", null);
        if (!storage.edit().putString("snapshot", candidate.toString()).commit()) {
            // SharedPreferences can update its in-process state before the disk write fails.
            SharedPreferences.Editor rollback = storage.edit();
            if (previous == null) rollback.remove("snapshot"); else rollback.putString("snapshot", previous);
            rollback.commit();
            return false;
        }
        snapshot = candidate;
        return true;
    }

    JSONObject localSnapshot() throws JSONException { return new JSONObject(snapshot.toString()); }

    boolean restore(FinanceBackup backup) throws JSONException {
        if (inAccount()) return false;
        JSONObject candidate = localSnapshot();
        for (String key : FinanceBackup.COLLECTIONS) candidate.put(key, backup.data.getJSONArray(key));
        candidate.put("name", backup.data.getString("name")).put("dark", backup.dark);
        JSONArray wallets = candidate.getJSONArray("wallets");
        for (int i = 0; i < wallets.length(); i++) {
            JSONObject wallet = wallets.getJSONObject(i);
            if ("investment".equals(wallet.optString("type"))) wallet.put("type", "savings");
        }
        return commit(candidate);
    }

    boolean add(String key, Object... fields) {
        if (account != null) return false;
        try {
            JSONObject candidate = decode(snapshot.toString());
            JSONObject row = new JSONObject().put("id", UUID.randomUUID().toString());
            for (int i = 0; i < fields.length; i += 2) row.put((String) fields[i], fields[i + 1]);
            candidate.getJSONArray(key).put(row);
            return commit(candidate);
        } catch (JSONException error) {
            return false;
        }
    }

    boolean changeRecord(String collection, String id, JSONObject fields) {
        if (account != null) return false;
        try {
            JSONObject candidate = decode(snapshot.toString());
            FinanceRecords.change(candidate, collection, id, fields);
            return commit(candidate);
        } catch (JSONException | IOException invalid) {
            return false;
        }
    }

    String categoryUse(String category) throws JSONException {
        return FinanceRecords.categoryUse(account == null ? snapshot : account, category);
    }

    boolean removeCategory(String category) {
        if (account != null) return false;
        try {
            JSONObject candidate = localSnapshot();
            FinanceRecords.removeCategory(candidate, category);
            return commit(candidate);
        } catch (JSONException | IOException invalid) {
            return false;
        }
    }

    boolean setting(String key, Object value) {
        if (account != null && !key.equals("dark") && !key.equals("minimalMotion")
            && !key.equals("glassMotion") && !key.equals("surfaceButtons")) return false;
        try {
            JSONObject candidate = decode(snapshot.toString()).put(key, value);
            return commit(candidate);
        } catch (JSONException error) {
            return false;
        }
    }

    boolean toggle(String id) {
        if (account != null) return false;
        try {
            JSONObject candidate = decode(snapshot.toString());
            JSONArray rows = candidate.getJSONArray("recurring");
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.getJSONObject(i);
                if (row.optString("id").equals(id)) {
                    row.put("active", !row.optBoolean("active"));
                    return commit(candidate);
                }
            }
        } catch (JSONException error) {
            return false;
        }
        return false;
    }

    boolean changeEntry(String id, boolean remove, Object... fields) {
        if (account != null) return false;
        try {
            JSONObject candidate = decode(snapshot.toString());
            JSONArray entries = candidate.getJSONArray("entries");
            for (int i = 0; i < entries.length(); i++) {
                JSONObject entry = entries.getJSONObject(i);
                if (!id.equals(entry.optString("id"))) continue;
                if (remove) entries.remove(i);
                else for (int field = 0; field < fields.length; field += 2) {
                    entry.put((String) fields[field], fields[field + 1]);
                }
                return commit(candidate);
            }
        } catch (JSONException invalid) { return false; }
        return false;
    }

    void showAccount(JSONObject response) throws JSONException {
        response.getJSONObject("user");
        JSONObject source = decode(response.getJSONObject("data").toString());
        for (int i = 0; i < source.getJSONArray("wallets").length(); i++) {
            JSONObject wallet = source.getJSONArray("wallets").getJSONObject(i);
            if ("investment".equals(wallet.optString("type"))) wallet.put("type", "savings");
        }
        account = source;
    }
    void closeAccount() { account = null; }
    boolean inAccount() { return account != null; }
    boolean glassMotion() { return snapshot.optBoolean("glassMotion", true); }
    boolean surfaceButtons() { return snapshot.optBoolean("surfaceButtons"); }
    boolean minimalMotion() { return snapshot.optBoolean("minimalMotion"); }
    String photo() { return snapshot.optString("photo", ""); }
    String name() { return (account == null ? snapshot : account).optString("name", "Budi"); }
    String period() { return snapshot.optString("period", "2026-12"); }
    boolean dark() { return snapshot.optBoolean("dark"); }

    List<JSONObject> rows(String key) {
        JSONArray array = (account == null ? snapshot : account).optJSONArray(key);
        if (array == null) return Collections.emptyList();
        List<JSONObject> list = new ArrayList<>(array.length());
        for (int i = 0; i < array.length(); i++) {
            JSONObject row = array.optJSONObject(i);
            if (row != null) list.add(row);
        }
        return list;
    }

    List<JSONObject> transactionHistory() {
        List<JSONObject> entries = rows("entries");
        // Local snapshots append transactions. Web snapshots keep newest entries first.
        FinanceRecords.newestFirst(entries, !inAccount());
        return entries;
    }

    List<JSONObject> entries(String period) {
        List<JSONObject> list = new ArrayList<>();
        for (JSONObject row : transactionHistory()) {
            if (row.optString("date").startsWith(period + "-")) list.add(row);
        }
        return list;
    }

    long total(String period, String type, String category) {
        long amount = 0;
        for (JSONObject row : entries(period)) {
            if (type.equals(row.optString("type")) && (category == null || category.equalsIgnoreCase(row.optString("category")))) {
                amount += row.optLong("amount");
            }
        }
        return amount;
    }

    List<JSONObject> budgets(String period) {
        List<JSONObject> result = new ArrayList<>();
        for (JSONObject budget : rows("budgets")) if (budgetRange(budget, period) != null) result.add(budget);
        return result;
    }

    boolean conflictingBudget(String id, String category, String[] candidate, boolean repeats, String selectedMonth) {
        for (JSONObject budget : rows("budgets")) {
            if (id.equals(budget.optString("id")) || !category.equalsIgnoreCase(budget.optString("category"))) continue;
            String start = budget.optString("startDate");
            String end = budget.optString("endDate");
            boolean recurring = budget.optInt("repeatEveryDays") > 0;
            String[] existing = start.length() == 10 && end.length() == 10 ? new String[]{start, end}
                : monthRange(start.length() == 10 ? start.substring(0, 7) : budget.optString("period", selectedMonth));
            if ((repeats || candidate[1].compareTo(existing[0]) >= 0)
                && (recurring || existing[1].compareTo(candidate[0]) >= 0)) return true;
        }
        return false;
    }

    String[] budgetRange(JSONObject budget, String period) {
        String start = budget.optString("startDate");
        String end = budget.optString("endDate");
        String[] month = monthRange(period);
        if (budget.optInt("repeatEveryDays") > 0) {
            return start.length() < 7 || start.substring(0, 7).compareTo(period) <= 0 ? month : null;
        }
        if (start.length() != 10 || end.length() != 10) {
            return budget.optString("period", period).equals(period) ? month : null;
        }
        return start.compareTo(month[1]) <= 0 && end.compareTo(month[0]) >= 0 ? new String[]{start, end} : null;
    }

    String[] monthRange(String period) {
        Calendar calendar = Calendar.getInstance();
        calendar.set(Integer.parseInt(period.substring(0, 4)), Integer.parseInt(period.substring(5)) - 1, 1);
        return new String[]{period + "-01", String.format(Locale.ROOT, "%s-%02d", period, calendar.getActualMaximum(Calendar.DAY_OF_MONTH))};
    }

    long budgetSpent(JSONObject budget, String period) {
        String[] range = budgetRange(budget, period);
        if (range == null) return 0;
        long total = 0;
        for (JSONObject entry : rows("entries")) {
            String date = entry.optString("date");
            if ("expense".equals(entry.optString("type")) && budget.optString("category").equalsIgnoreCase(entry.optString("category"))
                && date.compareTo(range[0]) >= 0 && date.compareTo(range[1]) <= 0) total += entry.optLong("amount");
        }
        return total;
    }

    double goldGrams(JSONObject wallet) { return Math.max(0, goldBalance(wallet)); }

    double goldBalance(JSONObject wallet) {
        double total = 0;
        for (JSONObject entry : rows("entries")) {
            double grams = entry.optDouble("investmentGrams", 0);
            boolean source = wallet.optString("id").equals(entry.optString("walletId"));
            if (source && entry.has("goldMovement")) total += "deposit".equals(entry.optString("goldMovement")) ? grams : -grams;
            else if ("transfer".equals(entry.optString("type"))) {
                if (source) total -= grams;
                if (wallet.optString("id").equals(entry.optString("targetWalletId"))) total += grams;
            }
        }
        return total;
    }

    long balance(JSONObject wallet) { return balance(wallet, ""); }

    long balance(JSONObject wallet, String excludedEntry) {
        long result = wallet.optLong("openingBalance");
        String id = wallet.optString("id");
        for (JSONObject entry : rows("entries")) {
            if (excludedEntry.equals(entry.optString("id"))) continue;
            long amount = entry.optLong("amount");
            String type = entry.optString("type");
            if (id.equals(entry.optString("walletId"))) {
                long outgoing = "transfer".equals(type) && "gold".equals(wallet.optString("investmentAsset"))
                    ? entry.optLong("investmentCostBasis", amount) : amount;
                result += type.equals("income") ? amount : -outgoing;
            }
            if (type.equals("transfer") && id.equals(entry.optString("targetWalletId"))) result += amount;
        }
        return result;
    }

    String walletName(String id) {
        for (JSONObject wallet : rows("wallets")) {
            if (wallet.optString("id").equals(id)) return wallet.optString("name");
        }
        return "Dompet";
    }
}
