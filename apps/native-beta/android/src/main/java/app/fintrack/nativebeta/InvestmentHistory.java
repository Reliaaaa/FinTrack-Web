package app.fintrack.nativebeta;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

final class InvestmentHistory {
    enum Filter { ALL, DEPOSIT, WITHDRAWAL }

    static final class Movement {
        final JSONObject entry, wallet;
        final boolean deposit;
        final String relatedWalletId;

        Movement(JSONObject entry, JSONObject wallet, boolean deposit, String relatedWalletId) {
            this.entry = entry;
            this.wallet = wallet;
            this.deposit = deposit;
            this.relatedWalletId = relatedWalletId;
        }

        boolean matches(Filter filter) {
            return filter == Filter.ALL || deposit == (filter == Filter.DEPOSIT);
        }
    }

    private InvestmentHistory() {}

    static List<Movement> collect(List<JSONObject> wallets, List<JSONObject> newestFirst) {
        Map<String, JSONObject> savings = new HashMap<>();
        for (JSONObject wallet : wallets) {
            String type = wallet.optString("type");
            if ("savings".equals(type) || "investment".equals(type)) savings.put(wallet.optString("id"), wallet);
        }
        List<Movement> history = new ArrayList<>();
        for (JSONObject entry : newestFirst) {
            String sourceId = entry.optString("walletId");
            String targetId = entry.optString("targetWalletId");
            JSONObject source = savings.get(sourceId), target = savings.get(targetId);
            String type = entry.optString("type");
            if ("transfer".equals(type)) {
                String gold = entry.optString("goldMovement");
                if ("deposit".equals(gold) || "withdrawal".equals(gold)) {
                    if (source == null) continue;
                    boolean deposit = "deposit".equals(gold);
                    String related = deposit ? entry.optString("goldSourceWalletId") : GoldHistory.destination(entry);
                    history.add(new Movement(entry, source, deposit, related));
                    continue;
                }
                if (source != null) history.add(new Movement(entry, source, false, targetId));
                if (target != null) history.add(new Movement(entry, target, true, sourceId));
            } else if (source != null && ("income".equals(type) || "expense".equals(type))) {
                history.add(new Movement(entry, source, "income".equals(type), ""));
            }
        }
        return history;
    }
}
