package app.fintrack.nativebeta;

import java.io.IOException;
import java.math.BigDecimal;
import org.json.JSONObject;

final class GoldQuote {
    final double idrPerGram;
    final boolean delayed;

    private GoldQuote(double idrPerGram, boolean delayed) {
        this.idrPerGram = idrPerGram;
        this.delayed = delayed;
    }

    static GoldQuote from(JSONObject result) throws IOException {
        double price = result.optDouble("price");
        double exchangeRate = result.optDouble("usd_idr");
        double rate = price * exchangeRate / 31.1035;
        if (!"XAU".equals(result.optString("symbol")) || !"USD".equals(result.optString("quote_currency"))
            || !"troy_ounce".equals(result.optString("unit")) || !"spot".equals(result.optString("contract_type"))
            || price <= 0 || exchangeRate <= 0 || Double.isNaN(rate) || Double.isInfinite(rate) || rate <= 0) {
            throw new IOException("Harga emas belum tersedia.");
        }
        return new GoldQuote(rate, result.optBoolean("is_stale") || result.optInt("delayed_minutes") > 0);
    }

    static double parseGrams(String raw) {
        String value = raw.trim().replace(',', '.');
        if (!value.matches("[0-9]{1,10}(\\.[0-9]{1,6})?")) return 0;
        BigDecimal grams = new BigDecimal(value);
        return grams.signum() > 0 && grams.compareTo(BigDecimal.valueOf(1_000_000_000L)) <= 0 ? grams.doubleValue() : 0;
    }
}
