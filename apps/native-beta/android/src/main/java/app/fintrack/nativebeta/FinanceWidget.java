package app.fintrack.nativebeta;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.service.notification.StatusBarNotification;
import android.widget.RemoteViews;
import java.io.IOException;
import java.text.NumberFormat;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import org.json.JSONObject;

public final class FinanceWidget extends AppWidgetProvider {
    static final String SHOW_AMOUNTS = "widgetAmounts";
    static final String BILLS = "billReminders";
    static final String BUDGET = "budgetAlerts";
    static final String OPEN_BILLS = "app.fintrack.nativebeta.OPEN_BILLS";
    static final String OPEN_TRANSACTIONS = "app.fintrack.nativebeta.OPEN_TRANSACTIONS";
    static final String OPEN_BUDGET = "app.fintrack.nativebeta.OPEN_BUDGET";
    private static final String TICK = "app.fintrack.nativebeta.FINANCE_TICK";
    private static final String SCOPE = "scope";
    private static final String LOCAL = "local";
    private static final LocalTime REMINDER_HOUR = LocalTime.of(9, 0);
    private static final Locale ID = new Locale("id", "ID");
    private static Ledger accountLedger;

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("fintrack-surfaces", Context.MODE_PRIVATE);
    }

    static void refresh(Context context, Ledger ledger, JSONObject user) {
        SharedPreferences settings = prefs(context);
        String scope = ledger.inAccount() ? "account:" + (user == null ? "" : user.optString("id")) : LOCAL;
        accountLedger = ledger.inAccount() ? ledger : null;
        if (!scope.equals(settings.getString(SCOPE, LOCAL))) {
            cancelAlerts(context, BILLS);
            cancelAlerts(context, BUDGET);
            settings.edit().putString(SCOPE, scope).apply();
        }
        update(context, ledger, scope, ZonedDateTime.now());
    }

    static boolean localMode(Context context) {
        return LOCAL.equals(prefs(context).getString(SCOPE, LOCAL));
    }

    static void clearAccount(Context context, Ledger ledger) {
        if (localMode(context) || (ledger != null && accountLedger != null && accountLedger != ledger)) return;
        accountLedger = null;
        cancelAlerts(context, BILLS);
        cancelAlerts(context, BUDGET);
        updateStored(context);
    }

    @Override public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        updateStored(context);
    }

    @Override public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (TICK.equals(action) || Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            updateStored(context);
        }
    }

    private static void updateStored(Context context) {
        String scope = prefs(context).getString(SCOPE, LOCAL);
        Ledger ledger = accountLedger;
        if (LOCAL.equals(scope)) {
            try { ledger = new Ledger(context); }
            catch (IOException ignored) { ledger = null; }
        }
        update(context, ledger, scope, ZonedDateTime.now());
    }

    private static void update(Context context, Ledger ledger, String scope, ZonedDateTime now) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, FinanceWidget.class));
        SharedPreferences settings = prefs(context);
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        boolean permitted = context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED && notifications.areNotificationsEnabled();
        boolean billsEnabled = permitted && settings.getBoolean(BILLS, false);
        boolean budgetsEnabled = permitted && settings.getBoolean(BUDGET, false);
        schedule(context, now, billsEnabled && ledger != null);
        if (ids.length == 0 && !billsEnabled && !budgetsEnabled) return;

        RemoteViews widget = new RemoteViews(context.getPackageName(), R.layout.finance_widget);
        widget.setOnClickPendingIntent(R.id.widget_flow, open(context, OPEN_TRANSACTIONS, 3));
        widget.setOnClickPendingIntent(R.id.widget_budget, open(context, OPEN_BUDGET, 2));
        widget.setOnClickPendingIntent(R.id.widget_bill, open(context, OPEN_BILLS, 5));
        if (ledger == null) {
            widget.setTextViewText(R.id.widget_flow_value, "Data belum tersedia");
            widget.setTextViewText(R.id.widget_budget_value, "Buka FinTrack");
            widget.setProgressBar(R.id.widget_budget_progress, 100, 0, false);
            widget.setTextViewText(R.id.widget_bill_value, "Data belum tersedia");
        } else {
            LocalDate today = now.toLocalDate();
            YearMonth currentMonth = YearMonth.from(today);
            String month = currentMonth.toString();
            boolean show = settings.getBoolean(SHOW_AMOUNTS, false);
            if (ids.length > 0) {
                long[][] cashFlow = FinanceOverview.widgetCashFlow(ledger.rows("entries"), currentMonth);
                long[] current = cashFlow[cashFlow.length - 1];
                widget.setImageViewBitmap(R.id.widget_flow_chart, WidgetCashChart.draw(cashFlow));
                widget.setTextViewText(R.id.widget_flow_value, show ? rupiah(current[0] - current[1]) : "Nominal tersembunyi");
            }
            if (ids.length > 0 || budgetsEnabled) {
                List<JSONObject> budgets = ledger.budgets(month);
                long remaining = 0, totalLimit = 0;
                for (JSONObject budget : budgets) {
                    long limit = budget.optLong("limit");
                    long spent = ledger.budgetSpent(budget, month);
                    remaining += limit - spent;
                    totalLimit += limit;
                    if (budgetsEnabled) budgetAlert(context, settings, scope, ledger, budget, month, spent, limit);
                }
                widget.setTextViewText(R.id.widget_budget_value, budgets.isEmpty() ? "Belum diatur"
                    : show ? rupiah(remaining) : "Tersembunyi");
                int used = totalLimit > 0 ? (int) Math.round(100 * (1 - remaining / (double) totalLimit)) : 0;
                widget.setProgressBar(R.id.widget_budget_progress, 100, Math.max(0, Math.min(100, used)), false);
            }
            if (ids.length > 0 || billsEnabled) {
                LocalDate next = null;
                long amount = 0;
                for (JSONObject bill : ledger.rows("recurring")) {
                    LocalDate date = FinanceOverview.nextBill(bill, today);
                    if (date == null) continue;
                    if (next == null || date.isBefore(next)) {
                        next = date;
                        amount = bill.optLong("amount");
                    }
                    if (billsEnabled && date.equals(today) && !now.toLocalTime().isBefore(REMINDER_HOUR)) {
                        String id = bill.optString("id");
                        String key = scope + "/bill/" + id;
                        String due = date.toString();
                        if (!id.isEmpty() && due.compareTo(settings.getString(key, "")) > 0
                            && channel(context, BILLS) && settings.edit().putString(key, due).commit()) {
                            notify(context, BILLS, id, "Tagihan jatuh tempo hari ini", OPEN_BILLS, 5);
                        }
                    }
                }
                widget.setTextViewText(R.id.widget_bill_value, next == null ? "Belum ada tagihan"
                    : next.format(DateTimeFormatter.ofPattern("d MMM uuuu", ID)) + (show ? "\n" + rupiah(amount) : ""));
            }
        }
        if (ids.length > 0) manager.updateAppWidget(ids, widget);
    }

    private static void budgetAlert(Context context, SharedPreferences settings, String scope, Ledger ledger,
                                    JSONObject budget, String month, long spent, long limit) {
        int reached = FinanceOverview.reached(spent, limit);
        String id = budget.optString("id");
        if (reached == 0 || id.isEmpty()) return;
        String[] range = ledger.budgetRange(budget, month);
        String key = scope + "/budget/" + id + "/" + range[0] + "/" + range[1];
        if (reached > settings.getInt(key, 0) && channel(context, BUDGET)
            && settings.edit().putInt(key, reached).commit()) {
            notify(context, BUDGET, id, "Penggunaan anggaran mencapai " + reached + "%", OPEN_BUDGET, 2);
        }
    }

    private static boolean channel(Context context, String id) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager.getNotificationChannel(id) == null) {
            String name = BILLS.equals(id) ? "Pengingat tagihan" : "Peringatan anggaran";
            manager.createNotificationChannel(new NotificationChannel(id, name, NotificationManager.IMPORTANCE_DEFAULT));
        }
        return manager.getNotificationChannel(id).getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    private static void notify(Context context, String channel, String id, String title, String action, int request) {
        Notification notification = new Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_finance_notification).setContentTitle(title)
            .setContentText("Buka FinTrack untuk melihat detail.")
            .setContentIntent(open(context, action, request))
            .setVisibility(Notification.VISIBILITY_SECRET).setAutoCancel(true).build();
        try { context.getSystemService(NotificationManager.class).notify(channel + ":" + id, 1, notification); }
        catch (SecurityException revoked) { /* Permission may change while the app is open. */ }
    }

    static void cancelAlerts(Context context, String channel) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        for (StatusBarNotification notification : manager.getActiveNotifications()) {
            String tag = notification.getTag();
            if (tag != null && tag.startsWith(channel + ":")) manager.cancel(tag, notification.getId());
        }
    }

    private static PendingIntent open(Context context, String action, int request) {
        Intent intent = new Intent(context, MainActivity.class).setAction(action)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, request, intent, PendingIntent.FLAG_IMMUTABLE);
    }

    private static void schedule(Context context, ZonedDateTime now, boolean enabled) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        PendingIntent alarm = PendingIntent.getBroadcast(context, 1, new Intent(context, FinanceWidget.class).setAction(TICK),
            PendingIntent.FLAG_IMMUTABLE | (enabled ? 0 : PendingIntent.FLAG_NO_CREATE));
        if (!enabled) {
            if (alarm != null) { alarms.cancel(alarm); alarm.cancel(); }
            return;
        }
        LocalDate date = now.toLocalTime().isBefore(REMINDER_HOUR) ? now.toLocalDate() : now.toLocalDate().plusDays(1);
        long trigger = date.atTime(REMINDER_HOUR).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli();
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, alarm);
    }

    private static String rupiah(long value) {
        return "Rp " + NumberFormat.getIntegerInstance(ID).format(value);
    }
}
