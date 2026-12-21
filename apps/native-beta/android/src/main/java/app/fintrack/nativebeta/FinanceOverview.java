package app.fintrack.nativebeta;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONObject;

final class FinanceOverview {
    private FinanceOverview() {}

    static long[][] widgetCashFlow(List<JSONObject> entries, YearMonth current) {
        long[][] months = new long[6][2];
        Map<String, Integer> slots = new HashMap<>();
        for (int i = 0; i < months.length; i++) {
            slots.put(current.minusMonths(months.length - i - 1).toString(), i);
        }
        for (JSONObject entry : entries) {
            String date = entry.optString("date");
            if (date.length() < 7) continue;
            Integer slot = slots.get(date.substring(0, 7));
            if (slot == null) continue;
            String type = entry.optString("type");
            if ("income".equals(type)) months[slot][0] += entry.optLong("amount");
            if ("expense".equals(type)) months[slot][1] += entry.optLong("amount");
        }
        return months;
    }

    static int reached(long spent, long limit) {
        if (limit <= 0) return 0;
        if (spent >= limit) return 100;
        return spent >= limit - limit / 5 ? 80 : 0;
    }

    static LocalDate nextBill(JSONObject row, LocalDate today) {
        if (!row.optBoolean("active") || !"expense".equals(row.optString("type"))) return null;
        LocalDate start;
        try { start = LocalDate.parse(row.optString("nextDate")); }
        catch (DateTimeParseException invalid) { return null; }
        if (!start.isBefore(today)) return start;

        String frequency = row.optString("frequency", "monthly");
        if ("weekly".equals(frequency)) {
            return start.plusWeeks((ChronoUnit.DAYS.between(start, today) + 6) / 7);
        }
        int anchor = Math.max(1, Math.min(31, row.optInt("anchorDay", start.getDayOfMonth())));
        YearMonth month = YearMonth.from(today);
        if ("yearly".equals(frequency)) {
            month = YearMonth.of(today.getYear(), start.getMonth());
            LocalDate date = anchored(month, anchor);
            return date.isBefore(today) ? anchored(month.plusYears(1), anchor) : date;
        }
        if (!"monthly".equals(frequency)) return null;
        LocalDate date = anchored(month, anchor);
        return date.isBefore(today) ? anchored(month.plusMonths(1), anchor) : date;
    }

    private static LocalDate anchored(YearMonth month, int day) {
        return month.atDay(Math.min(day, month.lengthOfMonth()));
    }
}
