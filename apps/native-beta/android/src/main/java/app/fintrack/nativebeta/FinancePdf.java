package app.fintrack.nativebeta;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.function.LongFunction;

final class FinancePdf {
    private static final int INK = 0xFF123D38;
    private static final int MUTED = 0xFF47635B;
    private static final int TEAL = 0xFF17675A;
    private static final int GREEN = 0xFFA3C762;
    private static final int CARD = 0xFFFFFFFF;
    private static final int MINT = 0xFFE5F3D6;
    private final Canvas canvas;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float width, height;
    private final Typeface heading, body;

    FinancePdf(Canvas canvas, int width, int height, Typeface heading, Typeface body) {
        this.canvas = canvas;
        this.width = width;
        this.height = height;
        this.heading = heading;
        this.body = body;
        paint.setColor(0xFFF2F6F2);
        canvas.drawRect(0, 0, width, height, paint);
    }

    void overview(String period, ReportRange report, Long wealth, LongFunction<String> money) {
        float x = 24, available = width - 48, half = (available - 10) / 2;
        int saved = canvas.save();
        canvas.scale(1f, Math.min(1f, height / 580f));
        label("FinTrack", x, 35, available, 12, TEAL, true);
        label("Ringkasan Keuangan", x, 68, available, 27, INK, true);
        label(period, x, 89, available, 12, MUTED, false);
        rounded(x, 108, available, 90, 14, MINT);
        label(wealth == null ? "Arus kas bersih" : "Kekayaan bersih", x + 14, 132, available - 28, 12, TEAL, true);
        label(money.apply(wealth == null ? report.income - report.expense : wealth),
            x + 14, 175, available - 28, 32, INK, true);
        metric("Pemasukan", money.apply(report.income), x, 208, half);
        metric("Pengeluaran", money.apply(report.expense), x + half + 10, 208, half);

        rounded(x, 290, available, 130, 14, CARD);
        label("Pemasukan dan pengeluaran per periode", x + 14, 313, available - 28, 13, INK, true);
        chart(report, x + 14, 323, available - 28);
        rounded(x + 14, 401, 8, 8, 3, TEAL);
        label("Pemasukan", x + 26, 409, 72, 9, MUTED, false);
        rounded(x + 102, 401, 8, 8, 3, GREEN);
        label("Pengeluaran", x + 114, 409, 74, 9, MUTED, false);

        rounded(x, 430, available, 138, 14, CARD);
        label("Pengeluaran per kategori", x + 14, 452, available - 28, 13, INK, true);
        List<Map.Entry<String, Long>> categories = new ArrayList<>(report.expenses.entrySet());
        categories.sort((a, b) -> Long.compare(b.getValue(), a.getValue()));
        if (categories.isEmpty()) label("Belum ada pengeluaran.", x + 14, 478, available - 28, 11, MUTED, false);
        float nameWidth = available * .26f, amountWidth = available * .25f, track = available - nameWidth - amountWidth - 38;
        for (int i = 0; i < Math.min(5, categories.size()); i++) {
            Map.Entry<String, Long> category = categories.get(i);
            float y = 473 + i * 19;
            label(category.getKey(), x + 14, y, nameWidth, 10, INK, false);
            rounded(x + 18 + nameWidth, y - 7, track, 7, 4, MINT);
            rounded(x + 18 + nameWidth, y - 7, track * category.getValue() / Math.max(1f, categories.get(0).getValue()), 7, 4, GREEN);
            right(money.apply(category.getValue()), x + available - 14, y, amountWidth, 10, TEAL);
        }
        canvas.restoreToCount(saved);
    }

    private void metric(String caption, String amount, float x, float y, float width) {
        rounded(x, y, width, 72, 14, CARD);
        label(caption, x + 14, y + 22, width - 28, 11, MUTED, true);
        label(amount, x + 14, y + 51, width - 28, 20, INK, true);
    }

    private void chart(ReportRange report, float x, float y, float width) {
        List<ReportRange.Bucket> data = report.buckets(report.grain());
        int count = Math.min(10, data.size());
        if (count == 0) return;
        long[] income = new long[count], expense = new long[count];
        for (int i = 0; i < data.size(); i++) {
            int index = i * count / data.size();
            income[index] += data.get(i).income;
            expense[index] += data.get(i).expense;
        }
        long peak = 1;
        for (int i = 0; i < count; i++) peak = Math.max(peak, Math.max(income[i], expense[i]));
        float slot = width / count, bar = Math.min(14, slot * .20f), bottom = y + 55;
        for (int i = 0; i < count; i++) {
            float center = x + slot * (i + .5f), in = 52f * income[i] / peak, out = 52f * expense[i] / peak;
            rounded(center - bar - 2, bottom - in, bar, in, 3, TEAL);
            rounded(center + 2, bottom - out, bar, out, 3, GREEN);
            String date = data.get((i * data.size() + count - 1) / count).start;
            label(date.substring(8) + "/" + date.substring(5, 7), center - slot * .34f, bottom + 12, slot * .72f, 8, MUTED, false);
        }
    }

    void ledgerHeader(String period, int page, int total) {
        label("Riwayat transaksi", 24, 36, width - 48, 23, INK, true);
        label(period + "  •  " + page + "/" + total, 24, 57, width - 48, 11, MUTED, false);
    }

    void transaction(int row, String date, String title, String amount) {
        float y = 70 + row * 20, amountWidth = Math.min(118, width / 4);
        rounded(24, y, width - 48, 18, 5, row % 2 == 0 ? CARD : MINT);
        label(date, 30, y + 13, 68, 10, MUTED, false);
        label(title, 103, y + 13, width - 136 - amountWidth, 10, INK, true);
        right(amount, width - 30, y + 13, amountWidth, 10, TEAL);
    }

    private void rounded(float x, float y, float width, float height, float radius, int color) {
        if (width <= 0 || height <= 0) return;
        paint.setColor(color);
        canvas.drawRoundRect(x, y, x + width, y + height, radius, radius, paint);
    }

    private void right(String text, float right, float y, float max, float size, int color) {
        paint.setTextAlign(Paint.Align.RIGHT);
        label(text, right, y, max, size, color, false);
        paint.setTextAlign(Paint.Align.LEFT);
    }

    private void label(String text, float x, float y, float max, float size, int color, boolean strong) {
        if (max <= 0) return;
        String clean = text.replace('\n', ' ').replace('\r', ' ');
        paint.setTypeface(strong ? heading : body);
        paint.setColor(color);
        paint.setTextSize(size);
        float measured = paint.measureText(clean);
        if (measured > max && clean.startsWith("Rp ")) paint.setTextSize(size * max / measured);
        int end = paint.breakText(clean, true, max, null);
        if (end < clean.length()) {
            end = paint.breakText(clean, true, Math.max(0, max - paint.measureText("…")), null);
            clean = clean.substring(0, end) + "…";
        }
        canvas.drawText(clean, x, y, paint);
    }
}
