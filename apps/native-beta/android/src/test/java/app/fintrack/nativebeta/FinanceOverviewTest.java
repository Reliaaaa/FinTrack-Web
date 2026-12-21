package app.fintrack.nativebeta;

import java.time.LocalDate;
import java.time.YearMonth;
import java.util.Arrays;
import java.util.Objects;
import org.json.JSONObject;

public final class FinanceOverviewTest {
    public static void main(String[] args) throws Exception {
        expect(0, FinanceOverview.reached(79, 100));
        expect(80, FinanceOverview.reached(80, 100));
        expect(80, FinanceOverview.reached(99, 100));
        expect(100, FinanceOverview.reached(100, 100));
        expect(100, FinanceOverview.reached(130, 100));
        expect(0, FinanceOverview.reached(120, 0));
        expect(0, FinanceOverview.reached(80, 101));
        expect(80, FinanceOverview.reached(81, 101));

        JSONObject bill = new JSONObject().put("active", true).put("type", "expense")
            .put("nextDate", "2024-01-31").put("frequency", "monthly").put("anchorDay", 31);
        date("2024-02-29", bill, "2024-02-01");
        date("2024-03-31", bill, "2024-03-01");
        date("2024-01-31", bill.put("frequency", "weekly"), "2024-01-31");
        date("2024-02-07", bill, "2024-02-01");
        bill.put("nextDate", "2024-02-29").put("frequency", "yearly").put("anchorDay", 29);
        date("2025-02-28", bill, "2025-02-01");
        date("2026-02-28", bill, "2025-03-01");
        expect(null, FinanceOverview.nextBill(bill.put("active", false), LocalDate.of(2025, 2, 1)));
        bill.put("active", true).put("type", "income");
        expect(null, FinanceOverview.nextBill(bill, LocalDate.of(2025, 2, 1)));
        bill.put("type", "expense").put("nextDate", "invalid");
        expect(null, FinanceOverview.nextBill(bill, LocalDate.of(2025, 2, 1)));
        long[][] chart = FinanceOverview.widgetCashFlow(Arrays.asList(
            entry("2025-08-01", "income", 1000),
            entry("2025-08-03", "income", 250),
            entry("2025-12-31", "expense", 300),
            entry("2026-01-01", "income", 500),
            entry("2026-01-02", "expense", 100),
            entry("2026-01-02", "transfer", 9000),
            entry("2025-07-31", "income", 999),
            entry("2026-02-01", "expense", 999)), YearMonth.of(2026, 1));
        expect(6, chart.length);
        expect(1250L, chart[0][0]);
        expect(0L, chart[1][0]);
        expect(300L, chart[4][1]);
        expect(500L, chart[5][0]);
        expect(100L, chart[5][1]);
        System.out.println("Budget thresholds, recurring due dates and widget cash flow passed.");
    }

    private static JSONObject entry(String day, String type, long amount) throws Exception {
        return new JSONObject().put("date", day).put("type", type).put("amount", amount);
    }

    private static void date(String expected, JSONObject bill, String today) {
        expect(LocalDate.parse(expected), FinanceOverview.nextBill(bill, LocalDate.parse(today)));
    }

    private static void expect(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError("Expected " + expected + ", got " + actual);
    }
}
