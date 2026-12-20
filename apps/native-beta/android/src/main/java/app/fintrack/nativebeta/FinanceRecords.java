package app.fintrack.nativebeta;

import java.io.IOException;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class FinanceRecords {
    private FinanceRecords() {}

    static void newestFirst(List<JSONObject> entries, boolean appendsEntries) {
        if (appendsEntries) Collections.reverse(entries);
        entries.sort((a, b) -> b.optString("date").compareTo(a.optString("date")));
    }

    static void change(JSONObject snapshot, String collection, String id, JSONObject fields) throws IOException, JSONException {
        change(snapshot, collection, id, fields, true);
    }

    static void changeEntry(JSONObject snapshot, String id, JSONObject fields) throws IOException, JSONException {
        change(snapshot, "entries", id, fields, false);
    }

    private static void change(JSONObject snapshot, String collection, String id, JSONObject fields, boolean allowCreate)
            throws IOException, JSONException {
        JSONArray rows = snapshot.getJSONArray(collection);
        for (int index = 0; index < rows.length(); index++) {
            JSONObject row = rows.getJSONObject(index);
            if (!id.equals(row.optString("id"))) continue;
            if (fields == null) {
                if ("wallets".equals(collection) && walletIsUsed(snapshot, id)) {
                    throw new IOException("Dompet masih digunakan. Arsipkan agar riwayat tetap tersimpan.");
                }
                rows.remove(index);
            } else {
                apply(row, fields);
            }
            return;
        }
        if (!allowCreate) throw new IOException("Transaksi sudah tidak tersedia. Muat ulang data akun.");
        if (fields != null) {
            JSONObject row = new JSONObject().put("id", id);
            apply(row, fields);
            rows.put(row);
        }
    }

    static String categoryUse(JSONObject snapshot, String category) throws JSONException {
        for (String collection : new String[]{"entries", "recurring"}) {
            JSONArray rows = snapshot.getJSONArray(collection);
            for (int i = 0; i < rows.length(); i++) {
                if (category.equalsIgnoreCase(rows.getJSONObject(i).optString("category"))) {
                    return "entries".equals(collection) ? "transaksi" : "jadwal berulang";
                }
            }
        }
        return "";
    }

    static void removeCategory(JSONObject snapshot, String category) throws IOException, JSONException {
        String usedBy = categoryUse(snapshot, category);
        if (!usedBy.isEmpty()) throw new IOException("Kategori masih digunakan oleh " + usedBy + ".");
        JSONArray budgets = snapshot.getJSONArray("budgets");
        for (int i = budgets.length() - 1; i >= 0; i--) {
            if (category.equalsIgnoreCase(budgets.getJSONObject(i).optString("category"))) budgets.remove(i);
        }
    }

    private static void apply(JSONObject row, JSONObject fields) throws JSONException {
        Iterator<String> keys = fields.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (fields.isNull(key)) row.remove(key);
            else row.put(key, fields.get(key));
        }
    }

    private static boolean walletIsUsed(JSONObject snapshot, String id) throws JSONException {
        for (String collection : new String[]{"entries", "recurring", "wallets"}) {
            JSONArray rows = snapshot.getJSONArray(collection);
            for (int index = 0; index < rows.length(); index++) {
                JSONObject row = rows.getJSONObject(index);
                if (id.equals(row.optString("walletId")) || id.equals(row.optString("targetWalletId"))
                    || id.equals(row.optString("goldSourceWalletId")) || id.equals(GoldHistory.destination(row))
                    || id.equals(row.optString("preferredWalletId"))) return true;
            }
        }
        return false;
    }
}
