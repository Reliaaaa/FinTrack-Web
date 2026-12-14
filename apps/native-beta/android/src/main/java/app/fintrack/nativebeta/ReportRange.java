package app.fintrack.nativebeta;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONObject;

final class ReportRange {
    enum Grain { DAY, WEEK, MONTH }

    static final class Bucket {
        final String start, end;
        long income, expense;

        Bucket(String start, String end) {
            this.start = start;
            this.end = end;
        }
    }

    final String start;
    final String end;
    final List<JSONObject> entries = new ArrayList<>();
    final Map<String, long[]> months = new LinkedHashMap<>();
    final Map<String, Long> expenses = new LinkedHashMap<>();
    long income;
    long expense;

    ReportRange(String start, String end, List<JSONObject> all) {
        this.start = start;
        this.end = end;
        Calendar cursor = calendar(start);
        cursor.set(Calendar.DAY_OF_MONTH, 1);
        String month = date(cursor).substring(0, 7);
        while (month.compareTo(end.substring(0, 7)) <= 0) {
            months.put(month, new long[2]);
            cursor.add(Calendar.MONTH, 1);
            month = date(cursor).substring(0, 7);
        }

        for (JSONObject entry : all) {
            String day = entry.optString("date");
            if (day.length() != 10 || day.compareTo(start) < 0 || day.compareTo(end) > 0) continue;
            entries.add(entry);
            long amount = entry.optLong("amount");
            long[] monthTotals = months.get(day.substring(0, 7));
            if (monthTotals == null) continue;
            switch (entry.optString("type")) {
                case "income":
                    income += amount;
                    monthTotals[0] += amount;
                    break;
                case "expense":
                    expense += amount;
                    monthTotals[1] += amount;
                    String category = entry.optString("category", "Lainnya");
                    Long subtotal = expenses.get(category);
                    expenses.put(category, (subtotal == null ? 0 : subtotal) + amount);
                    break;
                default:
                    break;
            }
        }
        Collections.sort(entries, (first, second) -> second.optString("date").compareTo(first.optString("date")));
    }

    ReportRange preceding(List<JSONObject> all) {
        Calendar cursor = calendar(start);
        cursor.add(Calendar.DAY_OF_MONTH, -1);
        String previousEnd = date(cursor);
        cursor.add(Calendar.DAY_OF_MONTH, 1 - days(start, end));
        return new ReportRange(date(cursor), previousEnd, all);
    }

    Grain grain() {
        int length = days(start, end);
        return length <= 31 ? Grain.DAY : length <= 92 ? Grain.WEEK : Grain.MONTH;
    }

    List<Bucket> buckets(Grain grain) {
        List<Bucket> buckets = new ArrayList<>();
        Calendar cursor = calendar(start);
        Calendar limit = calendar(end);
        while (!cursor.after(limit)) {
            Calendar through = (Calendar) cursor.clone();
            if (grain == Grain.WEEK) through.add(Calendar.DAY_OF_MONTH, 6);
            else if (grain == Grain.MONTH) through.set(Calendar.DAY_OF_MONTH, through.getActualMaximum(Calendar.DAY_OF_MONTH));
            if (through.after(limit)) through = (Calendar) limit.clone();
            buckets.add(new Bucket(date(cursor), date(through)));
            cursor = through;
            cursor.add(Calendar.DAY_OF_MONTH, 1);
        }
        // For descending transaction dates, each transaction examines at most one bucket after advancing.
        int index = buckets.size() - 1;
        for (JSONObject entry : entries) {
            String day = entry.optString("date");
            while (index > 0 && day.compareTo(buckets.get(index).start) < 0) index--;
            Bucket bucket = buckets.get(index);
            if ("income".equals(entry.optString("type"))) bucket.income += entry.optLong("amount");
            else if ("expense".equals(entry.optString("type"))) bucket.expense += entry.optLong("amount");
        }
        return buckets;
    }

    List<JSONObject> largestExpenses(int count) {
        List<JSONObject> largest = new ArrayList<>();
        for (JSONObject entry : entries) {
            if ("expense".equals(entry.optString("type"))) largest.add(entry);
        }
        Collections.sort(largest, (first, second) -> Long.compare(second.optLong("amount"), first.optLong("amount")));
        return largest.subList(0, Math.min(count, largest.size()));
    }

    static String[] quick(String period, int months) {
        Calendar cursor = calendar(period + "-01");
        cursor.add(Calendar.MONTH, 1);
        cursor.add(Calendar.DAY_OF_MONTH, -1);
        String end = date(cursor);
        cursor.set(Calendar.DAY_OF_MONTH, 1);
        cursor.add(Calendar.MONTH, 1 - months);
        return new String[]{date(cursor), end};
    }

    static int days(String start, String end) {
        return (int) ((calendar(end).getTimeInMillis() - calendar(start).getTimeInMillis()) / 86_400_000L + 1);
    }

    private static SimpleDateFormat format() {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        format.setLenient(false);
        return format;
    }

    private static Calendar calendar(String value) {
        Calendar result = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.ROOT);
        try { result.setTime(format().parse(value)); }
        catch (ParseException invalid) { throw new IllegalArgumentException("Tanggal laporan tidak valid", invalid); }
        return result;
    }

    private static String date(Calendar value) { return format().format(value.getTime()); }
}
