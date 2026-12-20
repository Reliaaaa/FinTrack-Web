package app.fintrack.nativebeta;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

final class GoldHistory {
    private static final String DESTINATION = "Dompet tujuan emas: ";

    private GoldHistory() {}

    static String wallet(JSONObject entry, java.util.Set<String> goldWallets) {
        if (entry.optDouble("investmentGrams", 0) <= 0 || !"transfer".equals(entry.optString("type"))) return "";
        String source = entry.optString("walletId");
        String target = entry.optString("targetWalletId");
        if (goldWallets.contains(source)) return source;
        return goldWallets.contains(target) ? target : "";
    }

    static boolean deposit(JSONObject entry, String wallet) {
        return entry.has("goldMovement") ? "deposit".equals(entry.optString("goldMovement"))
            : wallet.equals(entry.optString("targetWalletId"));
    }

    static String destination(JSONObject entry) {
        String note = entry.optString("note");
        if (!"withdrawal".equals(entry.optString("goldMovement")) || !note.startsWith(DESTINATION)) return "";
        return note.substring(DESTINATION.length()).split("\n", 2)[0].trim();
    }

    // Zero-rupiah withdrawals use the sync API's existing note field for destination metadata.
    static String noteWithDestination(JSONObject previous, String id) {
        String note = previous == null ? "" : previous.optString("note");
        if (note.startsWith(DESTINATION)) {
            int nextLine = note.indexOf('\n');
            note = nextLine < 0 ? "" : note.substring(nextLine + 1);
        }
        if (id == null) return note;
        return DESTINATION + id + (note.isEmpty() ? "" : "\n" + note);
    }

    static Map<String, Double> remainingSources(List<JSONObject> newestFirst, String wallet) {
        List<JSONObject> entries = new ArrayList<>();
        java.util.Set<String> gold = java.util.Collections.singleton(wallet);
        for (JSONObject entry : newestFirst) if (wallet.equals(wallet(entry, gold))) entries.add(entry);
        java.util.Collections.reverse(entries);
        entries.sort(Comparator.comparing((JSONObject entry) -> entry.optString("date"))
            .thenComparing(entry -> !deposit(entry, wallet)));
        ArrayDeque<Lot> lots = new ArrayDeque<>();
        long outstanding = 0;
        for (JSONObject entry : entries) {
            long weight = Math.round(entry.optDouble("investmentGrams", 0) * 1_000_000);
            if (deposit(entry, wallet)) {
                long repaid = Math.min(weight, outstanding);
                outstanding -= repaid;
                if (weight > repaid) {
                    String source = entry.has("goldMovement") ? entry.optString("goldSourceWalletId") : entry.optString("walletId");
                    lots.add(new Lot(source, weight - repaid));
                }
            } else {
                while (weight > 0 && !lots.isEmpty()) {
                    Lot lot = lots.peek();
                    long removed = Math.min(weight, lot.weight);
                    weight -= removed;
                    lot.weight -= removed;
                    if (lot.weight == 0) lots.remove();
                }
                outstanding += weight;
            }
        }
        Map<String, Double> totals = new LinkedHashMap<>();
        for (Lot lot : lots) totals.merge(lot.wallet, lot.weight / 1_000_000.0, Double::sum);
        return totals;
    }

    private static final class Lot {
        final String wallet;
        long weight;

        Lot(String wallet, long weight) {
            this.wallet = wallet;
            this.weight = weight;
        }
    }
}
