package app.fintrack.nativebeta;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.json.JSONObject;

public final class InvestmentHistoryTest {
    public static void main(String[] args) throws Exception {
        JSONObject gold = new JSONObject().put("id", "gold").put("type", "investment").put("investmentAsset", "gold");
        JSONObject savings = new JSONObject().put("id", "savings").put("type", "savings").put("archived", true);
        JSONObject cash = new JSONObject().put("id", "cash").put("type", "cash");
        List<JSONObject> entries = new ArrayList<>();
        for (int index = 0; index < 44; index++) {
            entries.add(new JSONObject().put("type", "transfer").put("amount", 100)
                .put("walletId", "cash").put("targetWalletId", "savings").put("date", "2025-01-01"));
        }
        JSONObject legacy = new JSONObject().put("type", "transfer").put("walletId", "cash").put("targetWalletId", "gold")
            .put("amount", 1500000).put("investmentGrams", .3).put("date", "2025-12-03");
        JSONObject cashWithdrawal = new JSONObject().put("type", "transfer").put("walletId", "savings")
            .put("targetWalletId", "cash").put("amount", 500).put("date", "2026-01-12");
        JSONObject goldDeposit = new JSONObject().put("type", "transfer").put("goldMovement", "deposit")
            .put("walletId", "gold").put("goldSourceWalletId", "cash").put("investmentGrams", .5).put("date", "2026-01-13");
        JSONObject goldWithdrawal = new JSONObject().put("type", "transfer").put("goldMovement", "withdrawal")
            .put("walletId", "gold").put("investmentGrams", .1).put("date", "2026-01-13")
            .put("note", GoldHistory.noteWithDestination(null, "cash"));
        entries.addAll(Arrays.asList(legacy, cashWithdrawal, goldDeposit, goldWithdrawal,
            new JSONObject().put("type", "income").put("walletId", "cash").put("amount", 200).put("date", "2026-02-01")));
        FinanceRecords.newestFirst(entries, true);
        List<InvestmentHistory.Movement> history = InvestmentHistory.collect(Arrays.asList(gold, savings, cash), entries);
        check(history.size() == 48, "all periods, archived savings, and over forty records");
        check(history.get(0).entry == goldWithdrawal && history.get(0).relatedWalletId.equals("cash"), "same-day ordering and gold destination");
        check(history.get(1).entry == goldDeposit && history.get(1).relatedWalletId.equals("cash"), "modern gold source");
        check(history.get(2).entry == cashWithdrawal && !history.get(2).deposit, "rupiah withdrawal");
        check(history.get(3).entry == legacy && history.get(3).deposit, "legacy gold deposit");
        check(history.stream().filter(movement -> movement.matches(InvestmentHistory.Filter.DEPOSIT)).count() == 46, "deposit filter");
        check(history.stream().filter(movement -> movement.matches(InvestmentHistory.Filter.WITHDRAWAL)).count() == 2, "withdrawal filter");
        check(history.stream().allMatch(movement -> movement.matches(InvestmentHistory.Filter.ALL)), "unfiltered history");
        System.out.println("Investment history, ordering, sources and direction filters passed.");
    }

    private static void check(boolean condition, String detail) {
        if (!condition) throw new AssertionError(detail);
    }
}
