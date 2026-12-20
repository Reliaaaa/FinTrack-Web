package app.fintrack.nativebeta;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

public final class GoldHistoryTest {
    public static void main(String[] args) throws Exception {
        JSONObject old = entry("old", "2026-06-01", "cash", 2).put("amount", 700).put("targetWalletId", "gold");
        JSONObject newDeposit = entry("new", "2026-06-01", "gold", 3)
            .put("goldMovement", "deposit").put("goldSourceWalletId", "bank");
        JSONObject withdrawal = entry("withdraw", "2026-06-02", "gold", 2.5)
            .put("goldMovement", "withdrawal");
        withdrawal.put("note", GoldHistory.noteWithDestination(withdrawal, "bank"));
        List<JSONObject> history = new ArrayList<>(Arrays.asList(old, newDeposit, withdrawal));
        FinanceRecords.newestFirst(history, true);
        check(history.get(0) == withdrawal && history.get(1) == newDeposit, "local append order on the same day");
        List<JSONObject> synced = new ArrayList<>(Arrays.asList(newDeposit, old, withdrawal));
        FinanceRecords.newestFirst(synced, false);
        check(synced.equals(history), "account entries share date order regardless of type");
        Map<String, Double> sources = GoldHistory.remainingSources(history, "gold");
        check(sources.size() == 1 && sources.get("bank") == 2.5, "withdraw oldest contributions first");
        check(GoldHistory.wallet(old, Collections.singleton("gold")).equals("gold"), "legacy deposit recognized");
        check(GoldHistory.destination(withdrawal).equals("bank") && withdrawal.optLong("amount") == 0
            && !withdrawal.has("targetWalletId"), "destination recorded without moving money");
        String note = GoldHistory.noteWithDestination(withdrawal.put("note", withdrawal.getString("note") + "\nCatatan"), null);
        check(note.equals("Catatan"), "destination removal preserves existing note");
        JSONObject snapshot = new JSONObject().put("entries", new JSONArray(history))
            .put("wallets", new JSONArray().put(new JSONObject().put("id", "bank"))).put("recurring", new JSONArray());
        FinanceRecords.changeEntry(snapshot, "old", new JSONObject().put("investmentGrams", 3).put("date", "2026-06-01"));
        sources = GoldHistory.remainingSources(history, "gold");
        check(old.getLong("amount") == 700 && old.getString("targetWalletId").equals("gold")
            && sources.get("cash") == .5, "edit preserves the old rupiah transfer and updates the balance by source");
        try {
            FinanceRecords.change(snapshot, "wallets", "bank", null);
            throw new AssertionError("transfer's referenced wallet may not be deleted");
        } catch (IOException expected) {
            check(snapshot.getJSONArray("wallets").length() == 1, "referenced wallet kept");
        }
        System.out.println("Transaction chronology, gold edits, withdrawal destination and remaining gold sources passed.");
    }

    private static JSONObject entry(String id, String date, String wallet, double grams) throws Exception {
        return new JSONObject().put("id", id).put("date", date).put("walletId", wallet)
            .put("type", "transfer").put("amount", 0).put("investmentGrams", grams);
    }

    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }
}
