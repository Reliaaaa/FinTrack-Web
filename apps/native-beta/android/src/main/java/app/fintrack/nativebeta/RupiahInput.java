package app.fintrack.nativebeta;

final class RupiahInput {
    private RupiahInput() {}

    static String digits(CharSequence text) {
        return text.toString().replace(".", "");
    }

    static String format(CharSequence text) {
        String digits = digits(text);
        StringBuilder grouped = new StringBuilder();
        for (int index = 0; index < digits.length(); index++) {
            if (index > 0 && (digits.length() - index) % 3 == 0) grouped.append('.');
            grouped.append(digits.charAt(index));
        }
        return grouped.toString();
    }

    static int mapCaret(CharSequence before, int caret, String after) {
        if (caret < 0) return after.length();
        int precedingDigits = digits(before.subSequence(0, caret)).length();
        int position = 0;
        while (position < after.length() && precedingDigits > 0) {
            if (after.charAt(position++) != '.') precedingDigits--;
        }
        return position;
    }
}
