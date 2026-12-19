package app.fintrack.nativebeta;

import java.time.LocalDate;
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
        System.out.println("Budget thresholds and recurring due dates passed.");
    }

    private static void date(String expected, JSONObject bill, String today) {
        expect(LocalDate.parse(expected), FinanceOverview.nextBill(bill, LocalDate.parse(today)));
    }

    private static void expect(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) throw new AssertionError("Expected " + expected + ", got " + actual);
    }
}
