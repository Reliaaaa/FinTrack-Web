package app.fintrack.nativebeta;

import android.animation.ValueAnimator;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.app.DatePickerDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.DashPathEffect;
import android.graphics.RectF;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.content.res.ColorStateList;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.text.TextUtils;
import android.text.method.DigitsKeyListener;
import android.transition.Fade;
import android.transition.TransitionManager;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.accessibility.AccessibilityManager;
import android.view.inputmethod.InputMethodManager;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.PopupWindow;
import android.widget.TextView;
import android.widget.Toast;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.io.IOException;
import java.text.NumberFormat;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final Locale ID = new Locale("id", "ID");
    private static final String[] TABS = {"Dasbor", "Transaksi", "Anggaran", "Investasi", "Dompet",
        "Tagihan Berulang", "Laporan", "Pengaturan"};
    private static final String[] BUILTIN_CATEGORIES = {"Makanan & Minuman", "Transportasi", "Belanja",
        "Tagihan & Utilitas", "Hiburan", "Kesehatan", "Pendidikan", "Gaji", "Bonus", "Usaha", "Investasi", "Lainnya"};
    private static final String[] TYPES = {"income", "expense", "transfer"};
    private static final String[] TYPE_LABELS = {"Pemasukan", "Pengeluaran", "Transfer"};
    private static final String[] WALLET_TYPES = {"bank", "cash", "ewallet"};
    private static final String[] WALLET_LABELS = {"Bank", "Tunai", "Dompet digital"};
    private static final String[] MONTHS = {"Januari", "Februari", "Maret", "April", "Mei", "Juni",
        "Juli", "Agustus", "September", "Oktober", "November", "Desember"};
    private Ledger data;
    private String period, query = "";
    private int tab, filter, scheduleFilter;
    private String reportPeriod, reportStart, reportEnd;
    private final int[] dashboardChartSelection = {-1, -1};
    private static final int SAVE_REPORT = 83, OPEN_BACKUP = 84, SAVE_BACKUP = 85;
    private BackupExport pendingBackup;
    private static final class BackupExport {
        final byte[] payload;
        final FinanceBackup restore;
        final JSONObject account;
        BackupExport(byte[] payload, FinanceBackup restore, JSONObject account) {
            this.payload = payload;
            this.restore = restore;
            this.account = account;
        }
    }
    private boolean exportingExcel;
    private List<Object[]> exportRows;
    private String walletFilter = "", categoryFilter = "", fromDate = "", toDate = "";
    private boolean entered;
    private final java.util.ArrayDeque<Integer> tabHistory = new java.util.ArrayDeque<>();
    private int slideDirection;
    private ScrollView renderedScroll;
    private int renderedTab = -1;
    private boolean investmentHistoryOpen;
    private InvestmentHistory.Filter investmentHistoryFilter = InvestmentHistory.Filter.ALL;
    private static final int INVESTMENT_HISTORY_PAGE = 40;
    private int investmentHistoryLimit = INVESTMENT_HISTORY_PAGE;
    private TextView pageHeadline;
    private FrameLayout navigationScreen, searchOverlay;
    private FrameLayout contentFrame;
    private boolean contentDark;
    private View pageLayer, searchPanel, searchShade, searchOpener;
    private boolean drawerClosing;
    private float touchX, touchY;
    private boolean trackSwipe;
    private static final String KEEP_HORIZONTAL_TOUCH = "fintrack.horizontal-touch";
    private GlassDock glassDock;
    private int previousDock = -1;
    private long touchStartedAt;
    private Bitmap avatarBitmap;
    private Typeface bodyFont, bodyStrong, headingFont;
    private static final int PICK_AVATAR = 82;
    private static final int NOTIFICATION_PERMISSION = 83;
    private String pendingAlert;
    private int financeTarget = -1;
    private boolean enterPage = true, motionEnabled, animatePage, webBusy;
    private final List<View> animatedCards = new ArrayList<>();
    private final ExecutorService webRequests = Executors.newSingleThreadExecutor();
    private final android.os.Handler passwordResetHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    private long passwordResetGeneration;
    private Form passwordResetForm;
    private final ExecutorService marketRequests = Executors.newSingleThreadExecutor();
    private WebAccount web = new WebAccount();
    private CancellationSignal googleCredentialCancellation;
    private JSONObject accountResponse;
    private GoldQuote goldQuote;
    private long goldRequestedAt = -30_000;
    private boolean goldLoading, goldQuoteOutdated;
    private static final class AccountState {
        final WebAccount client;
        final JSONObject response;
        AccountState(WebAccount client, JSONObject response) { this.client = client; this.response = response; }
    }
    private int ink, muted, moss, pageStart, pageEnd, surface, line, pale, negative, onAction;
    private int openFormSheets;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        bodyFont = font("IBMPlexSans-Regular");
        bodyStrong = font("IBMPlexSans-Bold");
        headingFont = font("PlusJakartaSans-ExtraBold");
        try {
            data = new Ledger(this);
        } catch (IOException error) {
            TextView failure = new TextView(this);
            failure.setText("FinTrack belum dapat memuat data contoh.");
            failure.setPadding(dp(24), dp(24), dp(24), dp(24));
            setContentView(failure);
            return;
        }
        Object retained = getLastNonConfigurationInstance();
        if (retained instanceof AccountState) {
            AccountState account = (AccountState) retained;
            try {
                data.showAccount(account.response);
                accountResponse = account.response;
                avatarBitmap = Pictures.avatar(account.response.getJSONObject("user").optString("image"));
                web = account.client;
            } catch (org.json.JSONException invalid) { data.closeAccount(); }
        }
        if (!data.inAccount()) avatarBitmap = Pictures.avatar(data.photo());
        period = state == null ? data.period() : state.getString("period", data.period());
        tab = state == null ? 0 : state.getInt("tab", 0);
        if (state != null && tab == 3) {
            investmentHistoryOpen = state.getBoolean("investmentHistoryOpen");
            investmentHistoryFilter = InvestmentHistory.Filter.values()[state.getInt("investmentHistoryFilter")];
            investmentHistoryLimit = state.getInt("investmentHistoryLimit", INVESTMENT_HISTORY_PAGE);
        }
        query = state == null ? "" : state.getString("query", "");
        filter = state == null ? 0 : state.getInt("filter", 0);
        entered = data.inAccount() || state != null && state.getBoolean("enteredLocal");
        if (state == null) readFinanceTarget(getIntent());
        else {
            financeTarget = state.getInt("financeTarget", -1);
            pendingAlert = state.getString("pendingAlert");
        }
        if (financeTarget >= 0 && FinanceWidget.localMode(this)) entered = true;
        if (entered) {
            applyFinanceTarget();
            render();
        } else {
            FinanceWidget.clearAccount(this, null);
            showWelcome();
        }
        if (data.recovered) notice("Data lokal tidak terbaca. Data contoh dibuka.");
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        readFinanceTarget(intent);
        if (data == null || financeTarget < 0 || (!entered && !FinanceWidget.localMode(this))) return;
        entered = true;
        applyFinanceTarget();
        enterPage = true;
        render();
    }

    private void readFinanceTarget(Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (FinanceWidget.OPEN_BUDGET.equals(action)) financeTarget = 2;
        else if (FinanceWidget.OPEN_BILLS.equals(action)) financeTarget = 5;
        else if (FinanceWidget.OPEN_TRANSACTIONS.equals(action)) financeTarget = 1;
    }

    private void applyFinanceTarget() {
        if (financeTarget < 0) return;
        investmentHistoryOpen = false;
        tab = financeTarget;
        period = java.time.YearMonth.now().toString();
        financeTarget = -1;
        tabHistory.clear();
        renderedScroll = null;
    }

    private void refreshFinanceSurfaces() {
        FinanceWidget.refresh(this, data, accountResponse == null ? null : accountResponse.optJSONObject("user"));
    }

    @Override protected void onResume() {
        super.onResume();
        if (entered && data != null) refreshFinanceSurfaces();
    }

    @Override public Object onRetainNonConfigurationInstance() {
        return !webBusy && accountResponse != null ? new AccountState(web, accountResponse) : null;
    }

    @Override protected void onDestroy() {
        if (googleCredentialCancellation != null) googleCredentialCancellation.cancel();
        webRequests.shutdownNow();
        marketRequests.shutdownNow();
        if (!isChangingConfigurations()) FinanceWidget.clearAccount(this, data);
        super.onDestroy();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putString("period", period);
        state.putInt("tab", tab);
        state.putBoolean("investmentHistoryOpen", investmentHistoryOpen);
        state.putInt("investmentHistoryFilter", investmentHistoryFilter.ordinal());
        state.putInt("investmentHistoryLimit", investmentHistoryLimit);
        if (data != null && !data.inAccount()) state.putString("query", query);
        state.putInt("filter", filter);
        state.putInt("financeTarget", financeTarget);
        state.putString("pendingAlert", pendingAlert);
        state.putBoolean("enteredLocal", entered && data != null && !data.inAccount());
    }

    @Override public void onBackPressed() {
        if (searchOverlay != null) { closeSearch(true); return; }
        if (!goBackTab()) super.onBackPressed();
    }

    private boolean goBackTab() {
        if (!entered) return false;
        if (investmentHistoryOpen) {
            showInvestmentHistory(false);
            return true;
        }
        Integer previous = tabHistory.pollLast();
        if (previous == null && tab == 0) return false;
        navigate(previous == null ? 0 : previous, -1, false);
        return true;
    }

    @Override public boolean dispatchTouchEvent(MotionEvent event) {
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                touchStartedAt = event.getEventTime();
                touchX = event.getRawX();
                touchY = event.getRawY();
                AccessibilityManager accessibility = (AccessibilityManager) getSystemService(ACCESSIBILITY_SERVICE);
                trackSwipe = entered
                    && (accessibility == null || !accessibility.isTouchExplorationEnabled())
                    && !horizontalInputAt(searchOverlay == null ? navigationScreen : searchOverlay, touchX, touchY);
                break;
            case MotionEvent.ACTION_POINTER_DOWN:
            case MotionEvent.ACTION_CANCEL:
                trackSwipe = false;
                break;
            case MotionEvent.ACTION_MOVE:
                float deltaX = Math.abs(event.getRawX() - touchX);
                float deltaY = Math.abs(event.getRawY() - touchY);
                if (deltaY > dp(18) && deltaY > deltaX) trackSwipe = false;
                break;
            case MotionEvent.ACTION_UP:
                if (trackSwipe) {
                    trackSwipe = false;
                    NavigationGesture.Direction direction = NavigationGesture.swipe(event.getRawX() - touchX,
                        event.getRawY() - touchY, getResources().getDisplayMetrics().density, event.getEventTime() - event.getDownTime());
                    int adjacent = searchOverlay == null ? NavigationGesture.adjacent(tab, direction) : -1;
                    boolean closeDrawer = direction == NavigationGesture.Direction.RIGHT && searchOverlay != null;
                    boolean closeHistory = direction == NavigationGesture.Direction.RIGHT
                        && investmentHistoryOpen && searchOverlay == null;
                    if (closeDrawer || closeHistory || adjacent >= 0) {
                        MotionEvent cancel = MotionEvent.obtain(event);
                        cancel.setAction(MotionEvent.ACTION_CANCEL);
                        super.dispatchTouchEvent(cancel);
                        cancel.recycle();
                        if (closeDrawer) closeSearch(true);
                        else if (closeHistory) showInvestmentHistory(false);
                        else navigate(adjacent, direction == NavigationGesture.Direction.LEFT ? 1 : -1, true);
                        return true;
                    }
                }
                break;
            default: break;
        }
        return super.dispatchTouchEvent(event);
    }

    private boolean horizontalInputAt(View view, float x, float y) {
        if (view == null || !view.isShown()) return false;
        int[] position = new int[2];
        view.getLocationOnScreen(position);
        if (x < position[0] || x >= position[0] + view.getWidth()
            || y < position[1] || y >= position[1] + view.getHeight()) return false;
        if (view instanceof EditText || KEEP_HORIZONTAL_TOUCH.equals(view.getTag())) return true;
        if (!(view instanceof ViewGroup)) return false;
        ViewGroup parent = (ViewGroup) view;
        for (int index = parent.getChildCount() - 1; index >= 0; index--) {
            if (horizontalInputAt(parent.getChildAt(index), x, y)) return true;
        }
        return false;
    }

    private Typeface font(String name) {
        return Typeface.createFromAsset(getAssets(), "fonts/" + name + ".ttf");
    }

    private void showWelcome() {
        investmentHistoryOpen = false;
        palette();
        motionEnabled = Motion.enabled(this);
        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{pageStart, pageEnd}));
        LinearLayout content = column();
        int gutter = dp(stackControls() ? 16 : 22);
        content.setPadding(gutter, dp(28), gutter, dp(28));
        content.setGravity(Gravity.CENTER_VERTICAL);
        // Keep the sign-in form readable on tablets and in landscape.
        int formWidth = getResources().getConfiguration().screenWidthDp >= 600 ? dp(520) : -1;
        scroll.addView(content, new FrameLayout.LayoutParams(formWidth, -2, Gravity.CENTER_HORIZONTAL));
        LinearLayout branding = row();
        branding.addView(brandIcon(), new LinearLayout.LayoutParams(dp(39), dp(39)));
        gap(branding, 9);
        TextView brand = text("FinTrack", 25, moss, true);
        brand.setTypeface(headingFont);
        branding.addView(brand);
        content.addView(branding);
        space(content, 24);
        LinearLayout welcome = panel();
        TextView eyebrow = text("KEUANGAN LEBIH JELAS", 12, moss, true);
        eyebrow.setLetterSpacing(.12f);
        welcome.addView(eyebrow);
        space(welcome, 12);
        TextView title = text("Selamat datang kembali", stackControls() ? 26 : 31, ink, true);
        title.setAccessibilityHeading(true);
        title.setTypeface(headingFont);
        welcome.addView(title);
        space(welcome, 10);
        welcome.addView(text("Kelola arus kas, anggaran, dan tabungan Anda dalam satu dasbor.", 15, muted, false));
        space(welcome, 20);
        EditText email = edit("nama@email.com", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        EditText password = edit("Minimal 8 karakter", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        email.setAutofillHints(View.AUTOFILL_HINT_EMAIL_ADDRESS);
        email.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_NEXT);
        password.setAutofillHints(View.AUTOFILL_HINT_PASSWORD);
        password.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_DONE);
        welcome.addView(fieldLabel("Alamat email", email));
        space(welcome, 7);
        welcome.addView(email);
        space(welcome, 15);
        welcome.addView(fieldLabel("Kata sandi", password));
        space(welcome, 7);
        LinearLayout passwordRow = row();
        weighted(passwordRow, password);
        gap(passwordRow, 7);
        boolean[] visible = {false};
        TextView reveal = button("Lihat", false, () -> {});
        reveal.setContentDescription("Lihat kata sandi");
        reveal.setOnClickListener(view -> {
            visible[0] = !visible[0];
            password.setTransformationMethod(visible[0] ? null : android.text.method.PasswordTransformationMethod.getInstance());
            password.setSelection(password.length());
            reveal.setText(visible[0] ? "Tutup" : "Lihat");
            reveal.setContentDescription(visible[0] ? "Sembunyikan kata sandi" : "Lihat kata sandi");
        });
        passwordRow.addView(reveal);
        welcome.addView(passwordRow);
        space(welcome, 6);
        TextView forgotPassword = button("Lupa kata sandi?", false, () -> startPasswordReset(email, null));
        forgotPassword.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        welcome.addView(forgotPassword, new LinearLayout.LayoutParams(-1, -2));
        space(welcome, 18);
        welcome.addView(button("Masuk ke Dasbor   →", true, () -> startLogin(email, password)));
        space(welcome, 8);
        welcome.addView(googleButton("Lanjutkan dengan Google", () -> startGoogle(false, null)));
        space(welcome, 16);
        welcome.addView(button("Belum punya akun?  Daftar gratis", false, () -> openTrustedWeb("/login")));
        divider(welcome);
        welcome.addView(button("Gunakan tanpa akun   →", false, () -> {
            if (webBusy) { notice("Tunggu proses akun selesai."); return; }
            entered = true;
            tab = 0;
            applyFinanceTarget();
            enterPage = true;
            render();
        }));
        content.addView(welcome, new LinearLayout.LayoutParams(-1, -2));
        content.setFocusableInTouchMode(true);
        content.requestFocus();
        setEdgeToEdgeContent(scroll);
        if (motionEnabled) Motion.enter(welcome, dp(8), 0);
    }

    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private int rgb(String hex) { return android.graphics.Color.parseColor(hex); }

    private void palette() {
        boolean dark = data.dark();
        ink = rgb(dark ? "#D6F7E8" : "#0F2A1D");
        muted = rgb(dark ? "#5EBE97" : "#48624B");
        moss = rgb(dark ? "#5EBE97" : "#375534");
        onAction = rgb(dark ? "#071D16" : "#F8FBF2");
        pageStart = rgb(dark ? "#071D16" : "#DBE8D4");
        pageEnd = rgb(dark ? "#0E3B2E" : "#E8F0D8");
        surface = rgb(dark ? "#0E3B2E" : "#F4F8ED");
        line = rgb(dark ? "#2E7D5B" : "#CBD9C3");
        pale = dark ? rgb("#174D38") : PaletteColor.oklch(.92, .041, 140);
        negative = rgb(dark ? "#FFB2C3" : "#A83D58");
        configureSystemBars(dark);
    }

    private void configureSystemBars(boolean dark) {
        int api = android.os.Build.VERSION.SDK_INT;
        android.view.Window window = getWindow();
        window.setStatusBarColor(android.graphics.Color.TRANSPARENT);
        window.setNavigationBarColor(api >= 26 ? android.graphics.Color.TRANSPARENT : rgb(dark ? "#071D16" : "#183629"));
        if (api >= 29) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(true);
        }
        if (api >= 28) {
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attributes);
        }
        if (api >= 30) {
            View decor = window.getDecorView();
            window.setDecorFitsSystemWindows(false);
            int lightBars = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            android.view.WindowInsetsController controller = decor.getWindowInsetsController();
            if (controller != null) {
                controller.setSystemBarsAppearance(dark ? 0 : lightBars, lightBars);
            } else {
                decor.post(() -> {
                    android.view.WindowInsetsController attachedController = decor.getWindowInsetsController();
                    if (attachedController != null) attachedController.setSystemBarsAppearance(data.dark() ? 0 : lightBars, lightBars);
                });
            }
        } else {
            int flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            if (!dark) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (api >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            window.getDecorView().setSystemUiVisibility(flags);
        }
    }

    private void setEdgeToEdgeContent(View content) {
        if (contentFrame == null) {
            contentFrame = new FrameLayout(this);
            contentFrame.setOnApplyWindowInsetsListener((view, insets) -> {
                if (android.os.Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                    view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                } else {
                    view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
                }
                return insets;
            });
            setContentView(contentFrame);
        } else {
            TransitionManager.endTransitions(contentFrame);
            if (contentDark != data.dark() && Motion.enabled(this)) {
                Fade fade = new Fade(Fade.OUT);
                fade.addTarget(contentFrame.getChildAt(0));
                fade.setDuration(220);
                fade.setInterpolator(Motion.ENTER);
                TransitionManager.beginDelayedTransition(contentFrame, fade);
            }
            contentFrame.removeAllViews();
        }
        contentDark = data.dark();
        contentFrame.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{pageStart, pageEnd}));
        contentFrame.addView(content, new FrameLayout.LayoutParams(-1, -1));
        contentFrame.requestApplyInsets();
    }

    private ImageView brandIcon() {
        ImageView brand = new ImageView(this);
        brand.setImageResource(data.dark() ? R.drawable.fintrack_logo_on_dark : R.drawable.fintrack_logo_on_light);
        brand.setScaleType(ImageView.ScaleType.FIT_CENTER);
        brand.setPadding(dp(6), dp(6), dp(6), dp(6));
        brand.setBackground(shape(pale, 10, false));
        brand.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        return brand;
    }

    private GradientDrawable shape(int color, int radius, boolean bordered) {
        GradientDrawable draw = new GradientDrawable();
        draw.setColor(color);
        draw.setCornerRadius(dp(radius));
        if (bordered) draw.setStroke(dp(1), line);
        return draw;
    }

    private void clickable(View view, int color, int radius, boolean bordered, Runnable action) {
        view.setBackground(new RippleDrawable(ColorStateList.valueOf(0x2A6B9071),
            shape(color, radius, bordered), null));
        view.setOnClickListener(v -> action.run());
        view.setFocusable(true);
        if (motionEnabled) Motion.press(view);
    }

    private LinearLayout column() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        return layout;
    }

    private LinearLayout row() {
        LinearLayout layout = new LinearLayout(this);
        layout.setGravity(Gravity.CENTER_VERTICAL);
        return layout;
    }

    private TextView text(String value, int size, int color, boolean bold) {
        TextView label = new TextView(this);
        label.setText(value);
        label.setTextSize(size);
        label.setTextColor(color);
        label.setIncludeFontPadding(false);
        label.setTypeface(bold ? bodyStrong : bodyFont);
        label.setFontFeatureSettings("'kern' 1, 'tnum' 1");
        label.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_BALANCED);
        label.setHyphenationFrequency(android.text.Layout.HYPHENATION_FREQUENCY_NONE);
        return label;
    }

    private boolean stackControls() {
        android.content.res.Configuration config = getResources().getConfiguration();
        return config.screenWidthDp < 360 || config.fontScale > 1.2f;
    }

    private TextView fieldLabel(String title, EditText input) {
        TextView label = text(title, 14, moss, true);
        if (input.getId() == View.NO_ID) input.setId(View.generateViewId());
        label.setLabelFor(input.getId());
        return label;
    }

    private TextView amountLabel(String value, int color) {
        TextView amount = text(value, 20, color, true);
        amount.setTextDirection(View.TEXT_DIRECTION_LTR);
        // Allow wrapping at the smallest size rather than hiding significant digits.
        amount.setAutoSizeTextTypeUniformWithConfiguration(14, 20, 1, TypedValue.COMPLEX_UNIT_SP);
        amount.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_SIMPLE);
        return amount;
    }

    private TextView button(String label, boolean primary, Runnable action) {
        TextView view = text(label, 13, primary ? ink : moss, true);
        view.setGravity(Gravity.CENTER);
        int inset = dp(stackControls() ? 10 : 14);
        view.setPadding(inset, dp(10), inset, dp(10));
        view.setMinWidth(dp(48));
        view.setMinHeight(dp(48));
        liquidButton(view, 12, primary, action);
        return view;
    }

    private void liquidButton(View view, int radius, boolean accent, Runnable action) {
        boolean animate = motionEnabled && data.glassMotion();
        view.setBackground(GlassSurface.button(data.dark(), data.surfaceButtons(), accent, animate, dp(radius), dp(1)));
        view.setOnClickListener(v -> action.run());
        view.setFocusable(true);
        if (animate) Motion.press(view);
        else view.setStateListAnimator(null);
    }

    private void space(LinearLayout view, int size) {
        view.addView(new View(this), new LinearLayout.LayoutParams(1, dp(size)));
    }

    private void weighted(LinearLayout owner, View child) {
        owner.addView(child, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
    }

    private void gap(LinearLayout owner, int size) {
        owner.addView(new View(this), new LinearLayout.LayoutParams(dp(size), 1));
    }

    private LinearLayout panel() {
        LinearLayout card = column();
        int inset = dp(stackControls() ? 12 : 16);
        card.setPadding(inset, inset, inset, inset);
        card.setBackground(shape(surface, 16, true));
        card.setElevation(dp(1));
        return card;
    }

    private void card(LinearLayout page, View panel) {
        if (animatePage) animatedCards.add(panel);
        LinearLayout.LayoutParams position = new LinearLayout.LayoutParams(-1, -2);
        position.bottomMargin = dp(12);
        page.addView(panel, position);
    }

    private FrameLayout.LayoutParams overlay(int width, int height, int gravity, int side, int bottom) {
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(width, height, gravity);
        params.setMargins(dp(side), 0, dp(side), dp(bottom));
        return params;
    }

    private View tabletNavigation() {
        ScrollView navigation = new ScrollView(this);
        navigation.setBackgroundColor(surface);
        navigation.setFillViewport(true);
        LinearLayout tabs = column();
        tabs.setPadding(dp(12), dp(16), dp(12), dp(16));
        TextView title = text("FinTrack", 19, ink, true);
        title.setTypeface(headingFont);
        tabs.addView(title);
        space(tabs, 18);
        for (int index = 0; index < TABS.length; index++) {
            final int destination = index;
            TextView item = button(TABS[index], index == tab, () -> open(destination));
            item.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
            item.setSelected(index == tab);
            if (index == tab) item.setBackground(shape(pale, 12, true));
            tabs.addView(item);
            space(tabs, 5);
        }
        navigation.addView(tabs);
        return navigation;
    }

    private void render() {
        if (tab != 3) investmentHistoryOpen = false;
        refreshFinanceSurfaces();
        closeSearch(false);
        int rememberedScroll = renderedScroll != null && renderedTab == tab ? renderedScroll.getScrollY() : 0;
        int direction = slideDirection;
        slideDirection = 0;
        pageHeadline = null;
        motionEnabled = Motion.enabled(this);
        animatePage = enterPage && motionEnabled;
        enterPage = false;
        animatedCards.clear();
        palette();
        FrameLayout screen = new FrameLayout(this);
        screen.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{pageStart, pageEnd}));
        navigationScreen = screen;
        FrameLayout layer = new FrameLayout(this);
        pageLayer = layer;
        screen.addView(layer, new FrameLayout.LayoutParams(-1, -1));
        int screenWidth = getResources().getConfiguration().screenWidthDp;
        boolean tablet = screenWidth >= 600 && getResources().getConfiguration().smallestScreenWidthDp >= 600;
        int railWidth = tablet ? dp(screenWidth >= 840 ? 188 : 152) : 0;
        LinearLayout chrome = column();
        FrameLayout.LayoutParams chromeParams = new FrameLayout.LayoutParams(-1, -1);
        chromeParams.leftMargin = railWidth;
        layer.addView(chrome, chromeParams);
        if (tablet) layer.addView(tabletNavigation(), new FrameLayout.LayoutParams(railWidth, -1, Gravity.LEFT));

        FloatingHeader bar = new FloatingHeader(this, data.dark(), surface);
        bar.setPadding(dp(16), dp(8), dp(16), dp(8));
        bar.setElevation(dp(3));
        ImageView icon = brandIcon();
        boolean compactHeader = getResources().getConfiguration().screenWidthDp < 360;
        if (!compactHeader) {
            bar.addView(icon, new LinearLayout.LayoutParams(dp(36), dp(36)));
            gap(bar, 9);
        }
        String compactTitle = investmentHistoryOpen ? "Riwayat Investasi" : tab == 0 ? "FinTrack" : TABS[tab];
        String expandedTitle = "FinTrack";
        TextView brand = text(expandedTitle, 17, ink, true);
        brand.setTypeface(headingFont);
        brand.setSingleLine(true);
        brand.setEllipsize(android.text.TextUtils.TruncateAt.END);
        weighted(bar, brand);
        int controls = dp(48);
        boolean roomy = getResources().getConfiguration().screenWidthDp >= 440;
        if (!investmentHistoryOpen) {
            View month = iconButton(R.drawable.lucide_calendar_days, moss, surface, true,
                "Pilih bulan. Periode " + monthLabel(period), this::chooseMonth);
            bar.addView(month, new LinearLayout.LayoutParams(controls, controls));
            gap(bar, 5);
        }
        bar.addView(toolsButton(data.dark() ? "sun" : "moon", "Ganti tema", () -> saved(data.setting("dark", !data.dark()))),
            new LinearLayout.LayoutParams(controls, controls));
        gap(bar, 5);
        bar.addView(avatar(48), new LinearLayout.LayoutParams(controls, controls));
        gap(bar, 5);
        View exit = iconButton(R.drawable.lucide_power, android.graphics.Color.WHITE, rgb("#A82930"), false,
            data.inAccount() ? "Keluar dari akun" : "Keluar dari mode lokal", this::confirmExit);
        bar.addView(exit, new LinearLayout.LayoutParams(controls, controls));
        chrome.addView(bar, new LinearLayout.LayoutParams(-1, -2));

        ScrollView scroll = new ScrollView(this);
        bar.setBackdropSource(scroll);
        renderedScroll = scroll;
        renderedTab = tab;
        scroll.setClipToPadding(false);
        scroll.setFillViewport(true);
        LinearLayout.LayoutParams scrollParams = new LinearLayout.LayoutParams(-1, 0, 1);
        scrollParams.topMargin = -dp(FloatingHeader.HEIGHT_DP);
        chrome.addView(scroll, scrollParams);
        LinearLayout page = column();
        int pageGutter = Math.max(20, Math.min(28, Math.round(screenWidth * .062f)));
        page.setPadding(dp(pageGutter), dp(FloatingHeader.HEIGHT_DP + 20), dp(pageGutter), dp(tablet ? 78 : 142));
        int pageWidth = !tablet && screenWidth >= 760 ? dp(720) : -1;
        scroll.addView(page, new ScrollView.LayoutParams(pageWidth, -2, Gravity.TOP | Gravity.CENTER_HORIZONTAL));

        switch (tab) {
            case 1: transactions(page); break;
            case 2: budgets(page); break;
            case 3:
                if (investmentHistoryOpen) investmentHistory(page);
                else investments(page);
                break;
            case 4: wallets(page); break;
            case 5: recurring(page); break;
            case 6: reports(page); break;
            case 7: settings(page); break;
            default: dashboard(page, tablet && screenWidth >= 840); break;
        }

        boolean fullDock = !tablet && screenWidth > 800;
        int destination = DockGeometry.selectedIndex(tab, fullDock);
        String[] glyphs = fullDock
            ? new String[]{"dashboard", "transactions", "budget", "savings", "wallet", "repeat", "trending-up", "settings"}
            : new String[]{"dashboard", "transactions", "budget", "savings", "wallet", "more"};
        float previousPosition = glassDock == null ? destination : glassDock.position();
        final float initial = Math.max(0f, Math.min(glyphs.length - 1f, previousPosition));
        float initialStretch = glassDock == null ? 0f : glassDock.stretch();
        boolean changedTab = previousDock != destination;
        previousDock = destination;
        boolean animateGlass = motionEnabled && data.glassMotion();
        GlassDock floatingDock = new GlassDock(this, data.dark(), animateGlass, initial, initialStretch, chrome);
        glassDock = floatingDock;
        View[] dockIcons = new View[glyphs.length];
        for (int i = 0; i < glyphs.length; i++) {
            final int index = i;
            String title = fullDock && i == 5 ? "Tagihan" : fullDock || i < 5 ? TABS[i] : "Lainnya";
            LinearLayout item = column();
            item.setGravity(Gravity.CENTER);
            item.setMinimumHeight(dp(52));
            item.setPadding(0, dp(4), 0, dp(4));
            boolean selected = i == destination;
            if (selected) item.setSelected(true);
            int iconColor = item.isSelected() || data.dark() ? ink : moss;
            dockIcons[i] = glyphIcon(glyphs[i], iconColor);
            item.addView(dockIcons[i], new LinearLayout.LayoutParams(dp(22), dp(23)));
            space(item, 2);
            TextView caption = text(title, 10, iconColor, true);
            caption.setGravity(Gravity.CENTER);
            caption.setIncludeFontPadding(true);
            caption.setBreakStrategy(android.text.Layout.BREAK_STRATEGY_SIMPLE);
            caption.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            item.addView(caption, new LinearLayout.LayoutParams(-1, -2));
            item.setContentDescription(title);
            item.setFocusable(true);
            item.setOnClickListener(view -> {
                if (fullDock || index < 5) {
                    if (index != tab || investmentHistoryOpen) open(index);
                    else Motion.dockIcon(dockIcons[index], dp(1), animateGlass);
                } else showMore(item);
            });
            item.setOnLongClickListener(view -> {
                if (index == 5 && !fullDock) showMore(view);
                else showShortcuts(view, index);
                return true;
            });
            floatingDock.addView(item, new LinearLayout.LayoutParams(0, -2, 1));
        }
        int dockWidth = DockGeometry.widthDp(screenWidth, glyphs.length);
        int dockMargin = DockGeometry.sideMarginDp(screenWidth, dockWidth);
        if (!tablet) {
            FrameLayout.LayoutParams dockParams = overlay(dp(dockWidth), -2,
                Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL, dockMargin, 9);
            dockParams.leftMargin = dockParams.rightMargin = dp(dockMargin);
            layer.addView(floatingDock, dockParams);
        }
        if (!tablet && animatePage) floatingDock.postDelayed(floatingDock::refreshGlass, 350);
        if (!tablet && changedTab && animateGlass) floatingDock.post(() -> {
            if (floatingDock != glassDock) return;
            floatingDock.select(destination);
            if (Math.abs(initial - destination) > .001f) Motion.dockIcon(dockIcons[destination], dp(2), true);
        });
        else floatingDock.select(destination);
        TextView heading = pageHeadline;
        scroll.setOnScrollChangeListener((view, x, y, oldX, oldY) -> {
            float folded = Math.min(1f, Math.max(0f, y / (float) dp(92)));
            boolean collapsed = bar.onPageScroll(y);
            if (!tablet) {
                floatingDock.setTranslationY(animateGlass ? dp(2) * folded : 0f);
                floatingDock.refreshGlass();
            }
            if (motionEnabled) {
                if (heading != null) {
                    heading.setAlpha(1f - .65f * folded);
                    heading.setPivotX(0);
                    heading.setScaleX(1f - .11f * folded);
                    heading.setScaleY(1f - .11f * folded);
                }
            }
            String title = collapsed ? compactTitle : expandedTitle;
            if (!title.contentEquals(brand.getText())) {
                brand.animate().cancel();
                brand.setText(title);
                if (animateGlass) {
                    brand.setAlpha(.6f);
                    brand.setTranslationY(dp(3));
                    brand.animate().alpha(1).translationY(0).setDuration(200).setInterpolator(Motion.ENTER).start();
                }
            }
        });

        TextView add = button("+", true, () -> editEntry(null));
        add.setTextSize(27);
        add.setPadding(0, 0, 0, dp(2));
        liquidButton(add, 25, true, () -> editEntry(null));
        add.setContentDescription("Tambah transaksi");
        add.setElevation(dp(9));
        add.setOnLongClickListener(view -> { showShortcuts(view, 1); return true; });
        int floatingActionMargin = tablet ? pageGutter : dockMargin;
        layer.addView(add, overlay(dp(50), dp(50), Gravity.BOTTOM | Gravity.RIGHT, floatingActionMargin, tablet ? 12 : 80));
        View search = toolsButton("search", "Cari transaksi", () -> {});
        liquidButton(search, 24, false, () -> showSearch(search));
        search.setElevation(dp(9));
        FrameLayout.LayoutParams searchPosition = overlay(dp(48), dp(48), Gravity.BOTTOM | Gravity.LEFT, floatingActionMargin, tablet ? 12 : 80);
        searchPosition.leftMargin += railWidth;
        layer.addView(search, searchPosition);
        if (!tablet) floatingDock.addOnLayoutChangeListener((view, l, t, r, b, oldL, oldT, oldR, oldB) -> {
            int height = b - t;
            if (height == oldB - oldT) return;
            int aboveDock = height + dp(16);
            add.setTranslationY(dp(80) - aboveDock);
            search.setTranslationY(dp(80) - aboveDock);
            page.setPadding(page.getPaddingLeft(), page.getPaddingTop(), page.getPaddingRight(), aboveDock + dp(62));
        });
        setEdgeToEdgeContent(screen);
        if (rememberedScroll > 0) scroll.post(() -> scroll.scrollTo(0, rememberedScroll));
        if (motionEnabled && direction != 0) {
            scroll.setTranslationX(direction * dp(34));
            scroll.setAlpha(.78f);
            scroll.animate().translationX(0).alpha(1f).setDuration(230).setInterpolator(Motion.ENTER).start();
        }
        if (animatePage) {
            int step = Math.min(18, 81 / Math.max(1, animatedCards.size() - 1));
            for (int index = 0; index < animatedCards.size(); index++) {
                Motion.enter(animatedCards.get(index), dp(8), index * step);
            }
        }
    }

    private void openTrustedWeb(String path) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(WebAccount.ORIGIN + path))); }
        catch (android.content.ActivityNotFoundException unavailable) { notice("Browser belum tersedia."); }
    }

    private void showMore(View anchor) {
        anchoredMenu(anchor, new String[]{"Tagihan Berulang", "Laporan & Analitik", "Pengaturan", "Lihat panduan"},
            new Runnable[]{() -> open(5), () -> open(6), () -> open(7), () -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://github.com/Reliaaaa/FinTrack-Web#cara-pakai"))); }
                catch (android.content.ActivityNotFoundException unavailable) { notice("Browser belum tersedia."); }
            }});
    }

    private void showShortcuts(View anchor, int index) {
        String primary = index == 2 ? "Atur anggaran" : index == 3 ? "Buat tabungan emas"
            : index == 4 ? "Tambah dompet" : index == 5 ? "Tambah tagihan" : "Catat transaksi";
        Runnable action = index == 2 ? () -> editBudget(null) : index == 3 ? this::createGoldWallet
            : index == 4 ? () -> editWallet(null) : index == 5 ? () -> editRecurring(null) : () -> editEntry(null);
        anchoredMenu(anchor, new String[]{primary, "Cari transaksi", "Pilih bulan", "Lihat panduan"},
            new Runnable[]{action, () -> showSearch(anchor), this::chooseMonth, this::openGuide});
    }

    private void openGuide() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("https://github.com/Reliaaaa/FinTrack-Web#cara-pakai"))); }
        catch (android.content.ActivityNotFoundException unavailable) { notice("Browser belum tersedia."); }
    }

    private void anchoredMenu(View anchor, String[] labels, Runnable[] actions) {
        LinearLayout menu = panel();
        menu.setBackground(shape(data.dark() ? 0xF20E3B2E : 0xF2F4F8ED, 22, true));
        int width = dp(222);
        PopupWindow popup = new PopupWindow(menu, width, -2, true);
        popup.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(android.graphics.Color.TRANSPARENT));
        popup.setAnimationStyle(0);
        popup.setElevation(dp(12));
        popup.setOutsideTouchable(true);
        for (int index = 0; index < labels.length; index++) {
            Runnable select = actions[index];
            menu.addView(button(labels[index], false, () -> { popup.dismiss(); select.run(); }));
            if (index + 1 < labels.length) space(menu, 4);
        }
        menu.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
        int[] origin = new int[2];
        int[] boundary = new int[2];
        anchor.getLocationInWindow(origin);
        navigationScreen.getLocationInWindow(boundary);
        int center = origin[0] + anchor.getWidth() / 2;
        int left = Math.max(boundary[0] + dp(8), Math.min(center - width / 2,
            boundary[0] + navigationScreen.getWidth() - dp(8) - width));
        popup.showAsDropDown(anchor, left - origin[0], -anchor.getHeight() - menu.getMeasuredHeight() - dp(7));
        if (motionEnabled) {
            int[] screen = new int[2];
            anchor.getLocationOnScreen(screen);
            float pivot = center - left;
            if (android.os.SystemClock.uptimeMillis() - touchStartedAt < 950
                && touchX >= screen[0] && touchX <= screen[0] + anchor.getWidth()
                && touchY >= screen[1] && touchY <= screen[1] + anchor.getHeight()) {
                pivot += touchX - (screen[0] + anchor.getWidth() / 2f);
            }
            Motion.reveal(menu, pivot, menu.getMeasuredHeight());
            for (int i = 0; i < labels.length; i++) Motion.menuItem(menu.getChildAt(i * 2), dp(4), i * 30);
        }
    }

    private void showSearch(View anchor) {
        if (navigationScreen == null || searchOverlay != null) return;
        FrameLayout host = navigationScreen;
        FrameLayout overlay = new FrameLayout(this);
        searchOverlay = overlay;
        searchOpener = anchor;
        drawerClosing = false;
        View shade = new View(this);
        shade.setBackgroundColor(0x580F2A1D);
        shade.setContentDescription("Tutup pencarian");
        shade.setOnClickListener(view -> closeSearch(true));
        overlay.addView(shade, new FrameLayout.LayoutParams(-1, -1));
        searchShade = shade;
        LinearLayout panel = column();
        panel.setBackground(GlassSurface.create(data.dark(), dp(24), dp(1)));
        panel.setPadding(dp(14), dp(14), dp(14), dp(14));
        panel.setElevation(dp(14));
        searchPanel = panel;
        LinearLayout title = row();
        View lens = new Glyph("search");
        title.addView(lens, new LinearLayout.LayoutParams(dp(24), dp(24)));
        gap(title, 10);
        TextView heading = text("Cari transaksi", 20, ink, true);
        heading.setTypeface(headingFont);
        heading.setAccessibilityHeading(true);
        weighted(title, heading);
        TextView close = button("×", false, () -> closeSearch(true));
        close.setContentDescription("Tutup pencarian");
        title.addView(close, new LinearLayout.LayoutParams(dp(48), dp(48)));
        panel.addView(title);
        space(panel, 8);
        String[] enteredQuery = {query};
        EditText input = edit("Judul, kategori, dompet, atau nominal", query, InputType.TYPE_CLASS_TEXT);
        input.setContentDescription("Cari transaksi");
        input.setSingleLine(true);
        input.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
        panel.addView(input);
        space(panel, 7);
        ScrollView scroll = new ScrollView(this);
        LinearLayout results = column();
        scroll.addView(results);
        panel.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        Runnable submit = () -> openSearchResults(enteredQuery[0]);
        TextView showResults = button("Buka hasil di Transaksi", true, submit);
        panel.addView(showResults);
        input.setOnEditorActionListener((view, action, event) -> {
            if (action != android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH) return false;
            submit.run();
            return true;
        });
        updateSearchResults(results, query);
        input.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence value, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence value, int start, int before, int count) {
                enteredQuery[0] = value.toString();
                updateSearchResults(results, enteredQuery[0]);
            }
            @Override public void afterTextChanged(Editable value) {}
        });
        int initialHeight = Math.min(dp(395), Math.max(dp(240), host.getHeight() - dp(16)));
        int panelWidth = host.getWidth() >= dp(600) ? dp(520) : -1;
        overlay.addView(panel, overlay(panelWidth, initialHeight, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL, 10, 8));
        // Keep the drawer and its scrolling results inside the available window, including when the IME resizes it.
        overlay.addOnLayoutChangeListener((view, l, t, r, b, oldL, oldT, oldR, oldB) -> {
            int height = Math.min(dp(395), Math.max(0, b - t - dp(16)));
            // With a landscape keyboard, keep the field and IME search action reachable.
            title.setVisibility(height < dp(212) ? View.GONE : View.VISIBLE);
            showResults.setVisibility(height < dp(156) ? View.GONE : View.VISIBLE);
            if (height > 0 && panel.getLayoutParams().height != height) {
                ViewGroup.LayoutParams size = panel.getLayoutParams();
                size.height = height;
                panel.setLayoutParams(size);
            }
        });
        host.addView(overlay, new FrameLayout.LayoutParams(-1, -1));
        pageLayer.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        panel.setAccessibilityPaneTitle("Pencarian transaksi");
        input.requestFocus();
        input.setSelection(input.length());
        input.post(() -> {
            if (searchOverlay == overlay && !drawerClosing && input.hasFocus()) {
                android.view.WindowInsetsController controller = input.getWindowInsetsController();
                if (controller != null) controller.show(WindowInsets.Type.ime());
            }
        });
        float push = Math.min(dp(125), host.getHeight() * .24f);
        if (motionEnabled) {
            int[] source = new int[2];
            anchor.getLocationOnScreen(source);
            pageLayer.animate().cancel();
            pageLayer.animate().translationY(-push).setDuration(240).setInterpolator(Motion.ENTER).start();
            panel.setPivotX(anchor.getX() + anchor.getWidth() / 2f - (host.getWidth() - (panelWidth > 0 ? panelWidth : host.getWidth())) / 2f);
            panel.setPivotY(initialHeight);
            panel.setTranslationY(dp(48));
            panel.setAlpha(0f);
            panel.setScaleX(.97f);
            panel.setScaleY(.97f);
            panel.animate().translationY(0).alpha(1f).scaleX(1f).scaleY(1f).setDuration(240).setInterpolator(Motion.ENTER).start();
            shade.setAlpha(0f);
            shade.animate().alpha(1f).setDuration(220).setInterpolator(Motion.ENTER).start();
            lens.post(() -> {
                if (overlay == searchOverlay && !drawerClosing) Motion.handoff(lens,
                    source[0] + anchor.getWidth() / 2f, source[1] + anchor.getHeight() / 2f);
            });
        } else pageLayer.setTranslationY(-push);
    }

    private void updateSearchResults(LinearLayout target, String keyword) {
        target.removeAllViews();
        List<JSONObject> matches = matchingTransactions(keyword, false);
        if (matches.isEmpty()) { empty(target, "Tidak ada transaksi yang cocok."); return; }
        target.addView(text(keyword.trim().isEmpty() ? "Transaksi terbaru" : matches.size() + " transaksi ditemukan", 12, muted, true));
        for (int index = 0; index < Math.min(matches.size(), 6); index++) {
            JSONObject result = matches.get(index);
            TextView option = secondaryAction(result.optString("title") + " · " + entryAmount(result), false,
                () -> openSearchResults(result.optString("title")));
            option.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
            target.addView(option);
        }
    }

    private void openSearchResults(String text) {
        query = text;
        categoryFilter = walletFilter = fromDate = toDate = "";
        filter = 0;
        if (tab == 1) renderedScroll = null;
        open(1);
    }

    private void closeSearch(boolean animate) {
        if (searchOverlay == null) return;
        FrameLayout overlay = searchOverlay;
        View underlying = pageLayer;
        View panel = searchPanel;
        View shade = searchShade;
        View opener = searchOpener;
        InputMethodManager keyboard = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        View focused = overlay.findFocus();
        if (!drawerClosing && keyboard != null && focused instanceof EditText) keyboard.hideSoftInputFromWindow(focused.getWindowToken(), 0);

        Runnable complete = () -> {
            if (overlay != searchOverlay) return;
            ViewGroup parent = (ViewGroup) overlay.getParent();
            if (parent != null) parent.removeView(overlay);
            underlying.setTranslationY(0);
            underlying.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            searchOverlay = null;
            searchPanel = searchShade = searchOpener = null;
            drawerClosing = false;
            if (animate && opener != null) opener.requestFocus();
        };

        if (animate && drawerClosing) return;
        underlying.animate().cancel();
        panel.animate().cancel();
        shade.animate().cancel();
        if (!animate || !motionEnabled) { complete.run(); return; }
        drawerClosing = true;
        underlying.animate().translationY(0).setDuration(160).setInterpolator(Motion.ENTER).start();
        shade.animate().alpha(0).setDuration(150).setInterpolator(Motion.ENTER).start();
        panel.animate().translationY(dp(42)).alpha(0).setDuration(160).setInterpolator(Motion.ENTER).withEndAction(complete).start();
    }

    private ImageView imageIcon(int resource, int color) {
        ImageView icon = new ImageView(this);
        icon.setImageResource(resource);
        icon.setColorFilter(color);
        return icon;
    }

    private View iconButton(int resource, int tint, int background, boolean bordered, String label, Runnable action) {
        FrameLayout target = new FrameLayout(this);
        target.addView(imageIcon(resource, tint), new FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER));
        target.setContentDescription(label);
        clickable(target, background, 13, bordered, action);
        return target;
    }

    private View colorBadge(int resource, int tint) {
        FrameLayout badge = new FrameLayout(this);
        int wash = (tint & 0xFFFFFF) | (data.dark() ? 0x44000000 : 0x18000000);
        badge.setBackground(shape(wash, 11, false));
        badge.addView(imageIcon(resource, tint), new FrameLayout.LayoutParams(dp(21), dp(21), Gravity.CENTER));
        return badge;
    }

    private int categoryColor(String name) {
        switch (name) {
            case "Makanan & Minuman": return rgb("#10b981");
            case "Transportasi": return rgb("#3b82f6");
            case "Tagihan & Utilitas": return rgb("#f59e0b");
            case "Belanja": return rgb("#f43f5e");
            case "Hiburan": case "Investasi": return rgb("#8b5cf6");
            case "Kesehatan": return rgb("#14b8a6");
            case "Pendidikan": return rgb("#6366f1");
            case "Gaji": return rgb("#22c55e");
            case "Bonus": return rgb("#eab308");
            case "Usaha": return rgb("#0ea5e9");
            default: return rgb("#64748b");
        }
    }

    private static final String[] WALLET_COLORS = {"#10b981", "#3b82f6", "#f59e0b", "#8b5cf6", "#f43f5e", "#14b8a6", "#0f172a"};
    private static final String[] COLOR_LABELS = {"Hijau", "Biru", "Jingga", "Ungu", "Merah", "Toska", "Biru tua"};

    private int walletColor(JSONObject wallet) {
        String stored = wallet.optString("color");
        if (stored.matches("#[0-9a-fA-F]{6}")) return rgb(stored);
        return rgb(walletDefaultColor(wallet.optString("type"), wallet.optString("id")));
    }

    private String walletDefaultColor(String kind, String id) {
        if ("cash".equals(kind)) return WALLET_COLORS[0];
        if ("credit".equals(kind)) return WALLET_COLORS[3];
        if ("ewallet".equals(kind)) return WALLET_COLORS[2];
        return WALLET_COLORS[1 + (id.hashCode() & 0x7fffffff) % (WALLET_COLORS.length - 1)];
    }

    private TextView toolsButton(String name, String description, Runnable action) {
        TextView view = new TextView(this) {
            final Glyph glyph = new Glyph(name);
            @Override protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                float side = dp(23);
                canvas.save();
                canvas.translate((getWidth() - side) / 2, (getHeight() - side) / 2);
                glyph.paintIcon(canvas, side, side);
                canvas.restore();
            }
        };
        view.setContentDescription(description);
        liquidButton(view, 13, false, action);
        return view;
    }

    private void open(int target) {
        if (target == 3 && investmentHistoryOpen) {
            showInvestmentHistory(false);
            return;
        }
        navigate(target, target == tab ? 0 : Integer.signum(target - tab), true);
    }

    private void navigate(int target, int direction, boolean remember) {
        if (remember && target != tab) {
            if (tabHistory.size() >= 24) tabHistory.removeFirst();
            tabHistory.addLast(tab);
        }
        enterPage = target != tab;
        slideDirection = enterPage ? direction : 0;
        tab = target;
        render();
    }

    private void notice(String message) { Toast.makeText(this, message, Toast.LENGTH_SHORT).show(); }

    private boolean saved(boolean success) {
        if (success) render();
        else notice("Perubahan tidak dapat disimpan.");
        return success;
    }

    private void heading(LinearLayout page, String label, String title, String subtitle) {
        TextView eyebrow = text(label, 12, moss, true);
        eyebrow.setLetterSpacing(.10f);
        page.addView(eyebrow);
        space(page, 7);
        TextView headline = text(title, stackControls() ? 24 : 27, ink, true);
        headline.setAccessibilityHeading(true);
        headline.setTypeface(headingFont);
        headline.setLetterSpacing(-.025f);
        pageHeadline = headline;
        page.addView(headline);
        if (subtitle != null) {
            space(page, 6);
            TextView detail = text(subtitle, 14, muted, false);
            detail.setLineSpacing(dp(3), 1f);
            LinearLayout.LayoutParams readable = new LinearLayout.LayoutParams(-1, -2);
            detail.setMaxWidth(dp(560));
            page.addView(detail, readable);
        }
        space(page, 16);
    }

    private void action(LinearLayout page, String label, Runnable action) {
        page.addView(button(label, true, action), new LinearLayout.LayoutParams(-2, -2));
        space(page, 16);
    }

    private String rupiah(long value) {
        return (value < 0 ? "−" : "") + "Rp " + NumberFormat.getIntegerInstance(ID).format(Math.abs(value));
    }

    private String monthLabel(String key) {
        try { return MONTHS[Integer.parseInt(key.substring(5, 7)) - 1] + " " + key.substring(0, 4); }
        catch (IndexOutOfBoundsException | NumberFormatException error) { return key; }
    }

    private void chooseMonth() {
        int[] year = {Integer.parseInt(period.substring(0, 4))};
        LinearLayout picker = column();
        picker.setPadding(dp(18), dp(8), dp(18), dp(12));
        LinearLayout navigation = row();
        TextView previous = button("‹", false, () -> {});
        previous.setContentDescription("Tahun sebelumnya");
        TextView next = button("›", false, () -> {});
        next.setContentDescription("Tahun berikutnya");
        TextView yearLabel = text("", 18, ink, true);
        yearLabel.setGravity(Gravity.CENTER);
        navigation.addView(previous);
        weighted(navigation, yearLabel);
        navigation.addView(next);
        picker.addView(navigation);
        LinearLayout grid = column();
        picker.addView(grid);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("Pilih bulan").setView(picker)
            .setNegativeButton("Batal", null).create();
        Runnable update = () -> {
            yearLabel.setText(Integer.toString(year[0]));
            previous.setEnabled(year[0] > 1900);
            next.setEnabled(year[0] < 2199);
            grid.removeAllViews();
            for (int week = 0; week < 4; week++) {
                LinearLayout months = row();
                for (int column = 0; column < 3; column++) {
                    int month = week * 3 + column;
                    String value = String.format(Locale.ROOT, "%04d-%02d", year[0], month + 1);
                    TextView option = button(MONTHS[month].substring(0, 3), value.equals(period), () -> {
                        period = value;
                        dialog.dismiss();
                        render();
                    });
                    option.setContentDescription(MONTHS[month] + " " + year[0]);
                    option.setSelected(value.equals(period));
                    if (column > 0) gap(months, 5);
                    weighted(months, option);
                }
                space(grid, 5);
                grid.addView(months);
            }
        };
        previous.setOnClickListener(view -> { year[0]--; update.run(); });
        next.setOnClickListener(view -> { year[0]++; update.run(); });
        update.run();
        dialog.show();
    }

    private View glyphIcon(String glyph, int color) {
        if ("savings".equals(glyph)) return imageIcon(R.drawable.lucide_piggy_bank, color);
        if ("budget".equals(glyph) || "chart".equals(glyph)) return imageIcon(R.drawable.lucide_chart_column, color);
        if ("repeat".equals(glyph)) return imageIcon(R.drawable.lucide_repeat_2, color);
        if ("trending-up".equals(glyph)) return imageIcon(R.drawable.lucide_trending_up, color);
        if ("settings".equals(glyph)) return imageIcon(R.drawable.lucide_settings, color);
        return new Glyph(glyph, color);
    }

    private TextView summaryCaption(String value, int color, boolean bold, boolean compact) {
        TextView caption = text(value, 12, color, bold);
        if (compact && !stackControls()) {
            caption.setAutoSizeTextTypeUniformWithConfiguration(11, 12, 1, TypedValue.COMPLEX_UNIT_SP);
        }
        return caption;
    }

    private LinearLayout summary(String title, long amount, String detail, String glyph) {
        return summary(title, amount, detail, glyph, false);
    }

    private LinearLayout summary(String title, long amount, String detail, String glyph, boolean compact) {
        LinearLayout box = panel();
        box.setMinimumHeight(dp(112));
        LinearLayout top = row();
        weighted(top, summaryCaption(title, moss, true, compact));
        if (glyph != null) {
            FrameLayout icon = new FrameLayout(this);
            boolean expense = "up".equals(glyph);
            int accent = expense ? negative : moss;
            icon.setBackground(shape(expense ? (accent & 0xFFFFFF) | 0x24000000 : pale, 9, false));
            int iconSize = compact ? 24 : 28;
            icon.addView(glyphIcon(glyph, accent), new FrameLayout.LayoutParams(dp(17), dp(17), Gravity.CENTER));
            top.addView(icon, new LinearLayout.LayoutParams(dp(iconSize), dp(iconSize)));
        }
        box.addView(top);
        space(box, 8);
        TextView metric = amountLabel(rupiah(amount), ink);
        box.addView(metric);
        if (animatePage && !data.minimalMotion()) Motion.number(metric, rupiah(amount));
        if (detail != null) {
            space(box, 7);
            box.addView(summaryCaption(detail, muted, false, compact));
        }
        return box;
    }

    private void pair(LinearLayout page, View left, View right) {
        if (stackControls()) {
            card(page, left);
            card(page, right);
            return;
        }
        LinearLayout boxes = row();
        boxes.setGravity(Gravity.TOP);
        boxes.addView(left, new LinearLayout.LayoutParams(0, -2, 1));
        gap(boxes, 12);
        boxes.addView(right, new LinearLayout.LayoutParams(0, -2, 1));
        card(page, boxes);
    }

    private void dashboard(LinearLayout page, boolean wide) {
        TextView banner = text(data.inAccount() ? "Akun web · Transaksi tersinkron ke FinTrack." : "Mode lokal · Data contoh tersimpan di perangkat.", 12, data.dark() ? ink : moss, true);
        clickable(banner, pale, 11, true, () -> open(7));
        banner.setPadding(dp(14), dp(12), dp(14), dp(12));
        page.addView(banner);
        space(page, 24);

        heading(page, "Ringkasan · " + monthLabel(period), "Selamat datang, " + data.name() + "!",
            "Pantau saldo, pengeluaran, dan tagihan dalam satu tempat.");
        LinearLayout commands = row();
        weighted(commands, button("Simpan PDF", false, this::printDashboard));
        gap(commands, 8);
        weighted(commands, button("Catat transaksi", true, () -> editEntry(null)));
        page.addView(commands);
        space(page, 16);
        long wealth = 0, cash = 0, digital = 0;
        List<JSONObject> wallets = data.rows("wallets");
        for (JSONObject wallet : wallets) {
            long balance = data.balance(wallet);
            wealth += walletMarketValue(wallet);
            if (goldQuote == null && "gold".equals(wallet.optString("investmentAsset"))) requestGoldQuote(false);
            if ("cash".equals(wallet.optString("type"))) cash += balance;
            else if ("bank".equals(wallet.optString("type")) || "ewallet".equals(wallet.optString("type"))) digital += balance;
        }
        long income = data.total(period, "income", null);
        long expense = data.total(period, "expense", null);
        long limits = 0, spent = 0;
        List<JSONObject> budgets = data.budgets(period);
        for (JSONObject budget : budgets) {
            limits += budget.optLong("limit");
            spent += data.budgetSpent(budget, period);
        }

        pair(page, summary("Kekayaan bersih", wealth, goldQuote == null && hasGoldWallet()
            ? "Harga emas belum tersedia" : wallets.size() + " dompet", "wallet", true),
            summary("Pemasukan", income, "Bulan terpilih", "down", true));
        pair(page, summary("Pengeluaran", expense, "Bulan terpilih", "up", true),
            summary("Sisa anggaran", limits - spent, "Bulan terpilih", "budget", true));
        LinearLayout left = wide ? column() : page;
        LinearLayout right = wide ? column() : page;
        card(left, summary("Uang tunai", cash, "Total saldo kas", "banknote"));
        LinearLayout digitalCard = summary("Uang Digital", digital, "Total saldo rekening bank dan e-wallet", "phone");
        divider(digitalCard);
        digitalCard.addView(text("Rincian saldo", 14, ink, true));
        boolean digitalWalletFound = false;
        for (JSONObject wallet : wallets) {
            String type = wallet.optString("type");
            if (!("bank".equals(type) || "ewallet".equals(type))) continue;
            digitalWalletFound = true;
            long balance = data.balance(wallet);
            long percent = digital > 0 ? Math.max(0, Math.round(100.0 * balance / digital)) : 0;
            space(digitalCard, 8);
            labelPair(digitalCard, wallet.optString("name"), percent + "%");
            progress(digitalCard, balance, digital, walletColor(wallet));
            space(digitalCard, 4);
            digitalCard.addView(text(rupiah(balance), 12, muted, false));
        }
        if (!digitalWalletFound) empty(digitalCard, "Belum ada rekening bank atau e-wallet.");
        space(digitalCard, 8);
        digitalCard.addView(button("Lihat semua dompet", false, () -> open(4)));
        card(right, digitalCard);
        card(left, dashboardBudgets(budgets));

        LinearLayout recent = panel();
        recent.addView(text("Transaksi terbaru", 16, ink, true));
        List<JSONObject> entries = data.entries(period);
        if (entries.isEmpty()) empty(recent, "Belum ada transaksi pada bulan ini.");
        for (JSONObject entry : entries.subList(0, Math.min(4, entries.size()))) {
            divider(recent);
            entryRow(recent, entry);
        }
        card(right, recent);
        if (wide) pair(page, spendingDonut(entries, expense), dashboardCashflow());
        else {
            card(page, spendingDonut(entries, expense));
            card(page, dashboardCashflow());
        }

        LinearLayout goals = panel();
        goals.addView(text("Simpanan & Goals", 16, ink, true));
        int goalCount = 0;
        for (JSONObject wallet : wallets) {
            if (!"savings".equals(wallet.optString("type"))) continue;
            if (++goalCount > 3) break;
            divider(goals);
            boolean gold = "gold".equals(wallet.optString("investmentAsset"));
            lineItem(goals, wallet.optString("name"), gold ? "Emas" : "Simpanan rupiah",
                gold ? grams(data.goldGrams(wallet)) : rupiah(data.balance(wallet)), moss);
        }
        if (goalCount == 0) empty(goals, "Belum ada simpanan.");
        space(goals, 8);
        goals.addView(button("Lihat simpanan", false, () -> open(3)));

        LinearLayout bills = panel();
        bills.addView(text("Tagihan Berikutnya", 16, ink, true));
        List<JSONObject> upcoming = new ArrayList<>(data.rows("recurring"));
        Collections.sort(upcoming, (first, second) -> first.optString("nextDate").compareTo(second.optString("nextDate")));
        int billCount = 0;
        for (JSONObject bill : upcoming) {
            if (!bill.optBoolean("active") || !"expense".equals(bill.optString("type"))) continue;
            if (++billCount > 3) break;
            divider(bills);
            lineItem(bills, bill.optString("title"), bill.optString("nextDate"), rupiah(bill.optLong("amount")), negative);
        }
        if (billCount == 0) empty(bills, "Belum ada tagihan aktif.");
        space(bills, 8);
        bills.addView(button("Lihat jadwal", false, () -> open(5)));
        card(right, bills);
        card(left, goals);
        if (wide) pair(page, left, right);
    }

    private LinearLayout dashboardBudgets(List<JSONObject> budgets) {
        LinearLayout box = panel();
        box.addView(text("Status Anggaran", 17, ink, true));
        if (budgets.isEmpty()) empty(box, "Belum ada anggaran pada bulan ini.");
        List<JSONObject> ranked = new ArrayList<>(budgets);
        Map<JSONObject, Long> spending = new LinkedHashMap<>();
        for (JSONObject budget : ranked) spending.put(budget, data.budgetSpent(budget, period));
        ranked.sort((first, second) -> Double.compare(
            spending.get(second) / (double) Math.max(1, second.optLong("limit")),
            spending.get(first) / (double) Math.max(1, first.optLong("limit"))));
        for (JSONObject budget : ranked.subList(0, Math.min(3, ranked.size()))) {
            divider(box);
            String category = budget.optString("category");
            long used = spending.get(budget), maximum = budget.optLong("limit");
            LinearLayout header = row();
            weighted(header, text(budget.optString("title", category), 13, ink, true));
            gap(header, 6);
            header.addView(budgetChip(used, maximum));
            box.addView(header);
            budgetProgress(box, used, maximum);
        }
        space(box, 8);
        box.addView(button("Kelola anggaran", false, () -> open(2)));
        return box;
    }

    private LinearLayout spendingDonut(List<JSONObject> entries, long expense) {
        LinearLayout card = panel();
        card.addView(text("Pengeluaran per Kategori", 17, ink, true));
        space(card, 12);
        if (expense <= 0) { empty(card, "Belum ada pengeluaran pada bulan ini."); return card; }
        Map<String, Long> totals = new LinkedHashMap<>();
        for (JSONObject entry : entries) {
            if (!"expense".equals(entry.optString("type"))) continue;
            String category = entry.optString("category", "Lainnya");
            Long previous = totals.get(category);
            totals.put(category, (previous == null ? 0L : previous) + entry.optLong("amount"));
        }
        List<Map.Entry<String, Long>> categories = new ArrayList<>(totals.entrySet());
        Collections.sort(categories, (first, second) -> Long.compare(second.getValue(), first.getValue()));
        final int[] colors = data.dark()
            ? new int[]{rgb("#AEC3B0"), rgb("#A4C89A"), rgb("#E6B47E"), rgb("#FFB2C3"),
                rgb("#9CCBD7"), rgb("#CEB9EC"), rgb("#BCD17C")}
            : new int[]{rgb("#375534"), rgb("#4B6E51"), rgb("#8D5623"), rgb("#A83D58"),
                rgb("#42656F"), rgb("#685188"), rgb("#596D32")};
        float[] progress = {animatePage ? 0f : 1f};
        FrameLayout chart = new FrameLayout(this);
        View circle = new View(this) {
            final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            final RectF bounds = new RectF();
            @Override protected void onDraw(Canvas canvas) {
                float stroke = dp(17);
                float inset = stroke / 2 + dp(2);
                bounds.set(inset, inset, getWidth() - inset, getHeight() - inset);
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(stroke);
                paint.setColor(line);
                canvas.drawOval(bounds, paint);
                float angle = -90;
                float remaining = 360f * progress[0];
                for (int index = 0; index < categories.size() && remaining > 0; index++) {
                    float sweep = (float) categories.get(index).getValue() / expense * 360;
                    paint.setColor(colors[index % colors.length]);
                    canvas.drawArc(bounds, angle, Math.min(sweep, remaining), false, paint);
                    remaining -= sweep;
                    angle += sweep;
                }
            }
        };
        chart.addView(circle, new FrameLayout.LayoutParams(-1, -1));
        TextView total = text(rupiah(expense), 14, ink, true);
        total.setGravity(Gravity.CENTER);
        chart.addView(total, new FrameLayout.LayoutParams(-1, -1));
        LinearLayout.LayoutParams position = new LinearLayout.LayoutParams(dp(164), dp(164));
        position.gravity = Gravity.CENTER_HORIZONTAL;
        card.addView(chart, position);
        if (animatePage) circle.post(() -> {
            ValueAnimator motion = ValueAnimator.ofFloat(0f, 1f);
            motion.setDuration(240);
            motion.setInterpolator(Motion.ENTER);
            motion.addUpdateListener(frame -> { progress[0] = (float) frame.getAnimatedValue(); circle.invalidate(); });
            motion.start();
        });
        for (int index = 0; index < categories.size(); index++) {
            Map.Entry<String, Long> item = categories.get(index);
            space(card, 8);
            categoryRow(card, item.getKey(), String.format(ID, "%.0f%%", 100.0 * item.getValue() / expense),
                item.getValue(), colors[index % colors.length]);
        }
        return card;
    }

    private void categoryRow(LinearLayout page, String title, String detail, long amount, int color) {
        View dot = new View(this);
        dot.setBackground(shape(color, 4, false));
        dot.setLayoutParams(new LinearLayout.LayoutParams(dp(8), dp(8)));
        lineItem(page, dot, title, detail, rupiah(amount), muted, color);
    }

    private void divider(LinearLayout page) {
        space(page, 10);
        View separator = new View(this);
        separator.setBackgroundColor(line);
        page.addView(separator, new LinearLayout.LayoutParams(-1, dp(1)));
        space(page, 10);
    }

    private void empty(LinearLayout owner, String detail) {
        space(owner, 10);
        owner.addView(text(detail, 13, muted, false));
    }

    private void entryRow(LinearLayout list, JSONObject entry) {
        String type = entry.optString("type");
        String subtitle = entry.optString("category") + " · " + entry.optString("date") + " · " + data.walletName(entry.optString("walletId"));
        if (entry.has("goldMovement")) subtitle += " · Emas"
            + (entry.has("goldSourceWalletId") ? " · " + data.walletName(entry.optString("goldSourceWalletId")) : "");
        String goldDestination = GoldHistory.destination(entry);
        if (!goldDestination.isEmpty()) subtitle += " → " + data.walletName(goldDestination);
        else if (type.equals("transfer")) subtitle += " → " + data.walletName(entry.optString("targetWalletId"));
        boolean expense = "expense".equals(type), income = "income".equals(type);
        int accent = expense ? negative : income ? moss : rgb(data.dark() ? "#B5D1E9" : "#406784");
        FrameLayout icon = new FrameLayout(this);
        icon.setBackground(shape(expense ? rgb(data.dark() ? "#52333D" : "#F8E8EE")
            : income ? pale : rgb(data.dark() ? "#30475A" : "#E4EDF4"), 10, false));
        icon.setLayoutParams(new LinearLayout.LayoutParams(dp(36), dp(36)));
        icon.addView(glyphIcon(expense ? "up" : income ? "down" : "transactions", accent),
            new FrameLayout.LayoutParams(dp(21), dp(21), Gravity.CENTER));
        lineItem(list, icon, entry.optString("title"), subtitle, entryAmount(entry), accent, ink);
    }

    private String entryAmount(JSONObject entry) {
        if (entry.has("goldMovement")) {
            String marker = "deposit".equals(entry.optString("goldMovement")) ? "+" : "−";
            return marker + grams(entry.optDouble("investmentGrams", 0));
        }
        String type = entry.optString("type");
        String marker = type.equals("income") ? "+" : type.equals("expense") ? "−" : "";
        return marker + rupiah(entry.optLong("amount"));
    }

    private boolean ordinaryTransaction(JSONObject entry) {
        if (entry.has("goldMovement") || entry.has("investmentGrams")) return false;
        String source = entry.optString("walletId");
        String target = entry.optString("targetWalletId");
        for (JSONObject wallet : data.rows("wallets")) {
            String id = wallet.optString("id");
            if ("savings".equals(wallet.optString("type")) && (id.equals(source) || id.equals(target))) return false;
        }
        return true;
    }

    private void transactionActions(LinearLayout list, JSONObject entry) {
        String title = entry.optString("title");
        String id = entry.optString("id");
        LinearLayout actions = row();
        actions.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        TextView edit = secondaryAction("Ubah", false, () -> editEntry(null, entry));
        edit.setContentDescription("Ubah transaksi " + title);
        actions.addView(edit);
        gap(actions, 8);
        TextView delete = secondaryAction("Hapus", true, () -> {
            Form form = new Form();
            form.fields.addView(text("Hapus transaksi “" + title + "”?", 14, ink, false));
            form.showSheet("Hapus transaksi", "Hapus", true, () -> {
                if (data.inAccount()) {
                    saveWebEntryChange(id, null, form);
                    return false;
                }
                return saved(data.changeEntry(id, true));
            });
        });
        delete.setContentDescription("Hapus transaksi " + title);
        actions.addView(delete);
        list.addView(actions);
    }

    private void lineItem(LinearLayout page, String title, String detail, String value, int amountColor) {
        lineItem(page, null, title, detail, value, amountColor, ink);
    }

    private void lineItem(LinearLayout page, View leading, String title, String detail, String value, int amountColor, int titleColor) {
        LinearLayout item = row();
        if (leading != null) {
            leading.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            item.addView(leading);
            gap(item, 9);
        }
        LinearLayout info = column();
        info.addView(text(title, 14, titleColor, true));
        if (detail != null) {
            space(info, 4);
            info.addView(text(detail, 11, muted, false));
        }
        weighted(item, info);
        if (value != null) {
            TextView amount = text(value, 13, amountColor, true);
            if (stackControls() || amount.getPaint().measureText(value) > dp(132)) {
                space(info, 5);
                info.addView(amount);
            } else {
                gap(item, 8);
                item.addView(amount);
            }
        }
        page.addView(item, new LinearLayout.LayoutParams(-1, -2));
    }

    private LinearLayout actionRow(int gapDp, View... items) {
        LinearLayout controls = row();
        boolean stacked = stackControls();
        if (stacked) controls.setOrientation(LinearLayout.VERTICAL);
        for (int index = 0; index < items.length; index++) {
            if (index > 0) {
                if (stacked) space(controls, gapDp);
                else gap(controls, gapDp);
            }
            if (stacked) controls.addView(items[index]);
            else weighted(controls, items[index]);
        }
        return controls;
    }

    private void transactions(LinearLayout page) {
        heading(page, "Riwayat · " + monthLabel(period), "Semua Transaksi",
            "Cari dan catat pemasukan, pengeluaran, atau transfer.");
        action(page, "Catat transaksi", () -> editEntry(null));
        LinearLayout filters = panel();
        EditText search = edit("Cari judul, kategori, atau dompet", query, InputType.TYPE_CLASS_TEXT);
        search.setTextColor(ink);
        search.setHintTextColor(muted);
        LinearLayout searchRow = row();
        weighted(searchRow, search);
        gap(searchRow, 7);
        searchRow.addView(transactionFilter("download", "CSV", "Unduh CSV", () -> shareEntries(filteredTransactions(), "Transaksi FinTrack")));
        filters.addView(searchRow);
        space(filters, 8);
        String walletLabel = walletFilter.isEmpty() ? "Semua dompet" : data.walletName(walletFilter);
        View walletChoice = transactionFilter("wallet", walletLabel, "Dompet: " + walletLabel, this::chooseWalletFilter);
        String typeLabel = filter == 0 ? "Semua tipe" : TYPE_LABELS[filter - 1];
        filters.addView(actionRow(7, walletChoice, transactionFilter("filter", typeLabel, "Jenis transaksi: " + typeLabel, () ->
            new AlertDialog.Builder(this).setTitle("Jenis transaksi")
                .setSingleChoiceItems(new String[]{"Semua tipe", "Pemasukan", "Pengeluaran", "Transfer"}, filter,
                    (dialog, selected) -> { filter = selected; dialog.dismiss(); render(); }).show())));
        space(filters, 7);
        String categoryLabel = categoryFilter.isEmpty() ? "Semua kategori" : categoryFilter;
        filters.addView(transactionFilter("tag", categoryLabel, "Kategori: " + categoryLabel, () -> {
            List<String> options = categories();
            options.add(0, "Semua kategori");
            chooseOption("Kategori", options, index -> {
                categoryFilter = index == 0 ? "" : options.get(index);
                render();
            });
        }));
        space(filters, 7);
        filters.addView(actionRow(7, transactionDateFilter(true), transactionDateFilter(false)));
        card(page, filters);

        LinearLayout list = panel();
        card(page, list);
        showEntries(list);
        search.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                query = s.toString();
                showEntries(list);
            }
            public void afterTextChanged(Editable value) {}
        });
        page.setFocusableInTouchMode(true);
        page.requestFocus();
    }

    private void chooseWalletFilter() {
        List<JSONObject> wallets = data.rows("wallets");
        List<String> options = new ArrayList<>();
        options.add("Semua dompet");
        for (JSONObject wallet : wallets) options.add(wallet.optString("name"));
        chooseOption("Dompet", options, index -> {
            walletFilter = index == 0 ? "" : wallets.get(index - 1).optString("id");
            render();
        });
    }

    private interface OptionSelected { void accept(int index); }

    private void chooseOption(String title, List<String> labels, OptionSelected selection) {
        LinearLayout panel = column();
        panel.setPadding(dp(18), dp(8), dp(18), dp(8));
        panel.setFocusableInTouchMode(true);
        EditText filter = edit("Cari " + title.toLowerCase(ID), "", InputType.TYPE_CLASS_TEXT);
        filter.setContentDescription("Cari " + title.toLowerCase(ID));
        panel.addView(filter);
        space(panel, 8);

        android.widget.ListView choices = new android.widget.ListView(this);
        TextView empty = text("Tidak ada pilihan yang cocok.", 14, muted, false);
        empty.setGravity(Gravity.CENTER);
        FrameLayout choiceArea = new FrameLayout(this);
        choiceArea.addView(choices, new FrameLayout.LayoutParams(-1, -1));
        choiceArea.addView(empty, new FrameLayout.LayoutParams(-1, -1));
        panel.addView(choiceArea, new LinearLayout.LayoutParams(-1, dp(226)));
        ArrayAdapter<String> adapter = new ArrayAdapter<String>(this, android.R.layout.simple_list_item_1) {
            @Override public View getView(int index, View convertView, ViewGroup parent) {
                TextView option = (TextView) super.getView(index, convertView, parent);
                option.setTypeface(bodyFont);
                option.setMinimumHeight(dp(48));
                return option;
            }
        };
        choices.setAdapter(adapter);
        choices.setEmptyView(empty);
        List<Integer> visible = new ArrayList<>();
        Runnable update = () -> {
            String term = value(filter).toLowerCase(ID);
            visible.clear();
            adapter.setNotifyOnChange(false);
            adapter.clear();
            for (int index = 0; index < labels.size(); index++) {
                String label = labels.get(index);
                if (label.toLowerCase(ID).contains(term)) {
                    visible.add(index);
                    adapter.add(label);
                }
            }
            adapter.notifyDataSetChanged();
        };
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle(title).setView(panel).setNegativeButton("Batal", null).create();
        choices.setOnItemClickListener((parent, view, position, id) -> {
            int exactIndex = visible.get(position);
            dialog.dismiss();
            selection.accept(exactIndex);
        });
        filter.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence value, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence value, int start, int before, int count) { update.run(); }
            @Override public void afterTextChanged(Editable value) {}
        });
        update.run();
        dialog.show();
        panel.requestFocus();
        if (dialog.getWindow() != null) dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN
            | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }

    private View transactionFilter(String icon, String label, String description, Runnable action) {
        LinearLayout control = row();
        control.setPadding(dp(10), dp(6), dp(10), dp(6));
        control.setMinimumHeight(dp(48));
        control.addView(new Glyph(icon), new LinearLayout.LayoutParams(dp(18), dp(18)));
        gap(control, 6);
        TextView value = text(label, 13, ink, true);
        value.setSingleLine(true);
        value.setEllipsize(android.text.TextUtils.TruncateAt.END);
        value.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        control.addView(value);
        control.setContentDescription(description);
        clickable(control, surface, 12, true, action);
        return control;
    }

    private View transactionDateFilter(boolean start) {
        String date = start ? fromDate : toDate;
        String label = start ? "Dari tanggal" : "Sampai tanggal";
        return transactionFilter(start ? "calendar" : "calendar-end", date.isEmpty() ? (start ? "Dari" : "Sampai") : displayDate(date),
            date.isEmpty() ? label : label + ": " + displayDate(date), () -> {
            DateSelected update = chosen -> {
                if (start) fromDate = chosen; else toDate = chosen;
                if (!fromDate.isEmpty() && !toDate.isEmpty() && fromDate.compareTo(toDate) > 0) {
                    if (start) toDate = ""; else fromDate = "";
                }
                render();
            };
            if (date.isEmpty()) pickDate(defaultDate(), update);
            else new AlertDialog.Builder(this).setTitle(label).setItems(new String[]{"Ubah tanggal", "Hapus filter"},
                (dialog, index) -> { if (index == 0) pickDate(date, update); else update.accept(""); }).show();
        });
    }

    private List<JSONObject> filteredTransactions() { return matchingTransactions(query, true); }

    private List<JSONObject> matchingTransactions(String search, boolean applyFilters) {
        List<JSONObject> entries = new ArrayList<>();
        String keyword = search.trim().toLowerCase(ID);
        Map<String, String> names = new LinkedHashMap<>();
        if (!keyword.isEmpty()) {
            for (JSONObject wallet : data.rows("wallets")) names.put(wallet.optString("id"), wallet.optString("name"));
        }
        boolean amountSearch = keyword.startsWith("rp") || keyword.matches(".*[0-9].*");
        for (JSONObject entry : data.transactionHistory()) {
            if (applyFilters && !visibleTransaction(entry)) continue;
            if (!keyword.isEmpty()) {
                String words = entry.optString("title") + " " + entry.optString("category") + " " + entry.optString("note") + " "
                    + entry.optString("amount") + " " + matchingWalletName(names, entry, "walletId")
                    + " " + matchingWalletName(names, entry, "targetWalletId") + " " + matchingWalletName(names, entry, "goldSourceWalletId")
                    + " " + names.getOrDefault(GoldHistory.destination(entry), "");
                if (!words.toLowerCase(ID).contains(keyword)
                    && (!amountSearch || !entryAmount(entry).toLowerCase(ID).contains(keyword))) continue;
            }
            entries.add(entry);
        }
        return entries;
    }

    private String matchingWalletName(Map<String, String> names, JSONObject entry, String field) {
        String name = names.get(entry.optString(field));
        return name == null ? "" : name;
    }

    private boolean visibleTransaction(JSONObject entry) {
        String date = entry.optString("date");
        if (filter != 0 && !TYPES[filter - 1].equals(entry.optString("type"))) return false;
        if (!categoryFilter.isEmpty() && !categoryFilter.equals(entry.optString("category"))) return false;
        if (!walletFilter.isEmpty() && !walletFilter.equals(entry.optString("walletId"))
            && !walletFilter.equals(entry.optString("targetWalletId")) && !walletFilter.equals(entry.optString("goldSourceWalletId"))
            && !walletFilter.equals(GoldHistory.destination(entry))) return false;
        return (fromDate.isEmpty() || date.compareTo(fromDate) >= 0) && (toDate.isEmpty() || date.compareTo(toDate) <= 0);
    }

    private void transactionTableRow(LinearLayout list, JSONObject entry) {
        boolean compact = stackControls();
        if (entry == null && compact) return;
        LinearLayout line = row();
        line.setPadding(dp(8), dp(9), dp(8), dp(9));
        if (entry == null) line.setBackground(shape(pale, 8, false));
        int labelColor = entry == null && data.dark() ? ink : muted;
        TextView date = text(entry == null ? "TANGGAL" : displayDate(entry.optString("date")), 11, labelColor, entry == null);
        if (!compact) {
            line.addView(date, new LinearLayout.LayoutParams(dp(70), -2));
            gap(line, 5);
        }
        LinearLayout details = column();
        if (entry == null) details.addView(text("TRANSAKSI", 11, labelColor, true));
        else {
            details.addView(text(entry.optString("title"), 13, ink, true));
            String note = entry.optString("note");
            String detail = entry.optString("category") + " · " + data.walletName(entry.optString("walletId"));
            if (entry.has("goldSourceWalletId")) detail += " · " + data.walletName(entry.optString("goldSourceWalletId"));
            if (entry.has("targetWalletId")) detail += " → " + data.walletName(entry.optString("targetWalletId"));
            String goldDestination = GoldHistory.destination(entry);
            if (!goldDestination.isEmpty()) {
                detail += " → " + data.walletName(goldDestination);
                note = GoldHistory.noteWithDestination(entry, null);
            }
            if (!note.isEmpty()) detail += " · " + note;
            space(details, 4);
            details.addView(text(detail, 11, muted, false));
        }
        if (!compact) {
            weighted(line, details);
            gap(line, 6);
        }
        int color = entry != null && "expense".equals(entry.optString("type")) ? negative : moss;
        TextView amount = text(entry == null ? "NOMINAL" : entryAmount(entry), entry == null ? 11 : 13,
            entry == null ? labelColor : color, true);
        amount.setGravity(Gravity.END);
        if (compact) {
            LinearLayout top = row();
            top.addView(date);
            gap(top, 6);
            weighted(top, amount);
            line.setOrientation(LinearLayout.VERTICAL);
            line.addView(top);
            space(line, 5);
            line.addView(details);
        } else {
            amount.setMaxWidth(dp(105));
            line.addView(amount, new LinearLayout.LayoutParams(-2, -2));
        }
        list.addView(line);
        if (entry != null) {
            if (ordinaryTransaction(entry)) transactionActions(list, entry);
            else goldEditAction(list, entry);
        }
    }

    private void showEntries(LinearLayout list) {
        list.removeAllViews();
        List<JSONObject> entries = filteredTransactions();
        list.addView(text("Riwayat Transaksi", 16, ink, true));
        space(list, 5);
        list.addView(text(entries.size() + " transaksi ditemukan · Terbaru dulu", 12, muted, false));
        if (entries.isEmpty()) empty(list, "Tidak ada transaksi yang cocok.");
        int count = Math.min(entries.size(), 40);
        if (count > 0) {
            space(list, 10);
            transactionTableRow(list, null);
        }
        for (int index = 0; index < count; index++) {
            divider(list);
            transactionTableRow(list, entries.get(index));
        }
        if (count < entries.size()) {
            final int[] loaded = {count};
            TextView next = button("Tampilkan lebih banyak", false, () -> {});
            next.setOnClickListener(view -> {
                list.removeView(next);
                int stop = Math.min(entries.size(), loaded[0] + 40);
                while (loaded[0] < stop) { divider(list); transactionTableRow(list, entries.get(loaded[0]++)); }
                if (stop < entries.size()) list.addView(next);
            });
            list.addView(next);
        }
    }

    private JSONObject record(Object... pairs) {
        JSONObject fields = new JSONObject();
        try {
            for (int index = 0; index < pairs.length; index += 2) {
                fields.put((String) pairs[index], pairs[index + 1] == null ? JSONObject.NULL : pairs[index + 1]);
            }
        } catch (org.json.JSONException invalid) {
            throw new IllegalArgumentException("Data tidak valid", invalid);
        }
        return fields;
    }

    private boolean changeRecord(String collection, String id, JSONObject fields) {
        return changeRecord(collection, id, fields, null);
    }

    private boolean changeRecord(String collection, String id, JSONObject fields, Form form) {
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return false; }
        if (!data.inAccount()) {
            if (!data.changeRecord(collection, id, fields)) {
                notice(fields == null && "wallets".equals(collection)
                    ? "Dompet masih digunakan atau gagal dihapus. Coba arsipkan." : "Perubahan belum tersimpan.");
                return false;
            }
            render();
            return true;
        }
        JSONObject snapshot = accountResponse;
        if (form != null) form.enableSubmit(false);
        requestAccount(() -> web.changeRecord(snapshot, collection, id, fields), false, form);
        return false;
    }

    private String recordId(JSONObject current) {
        return current == null ? UUID.randomUUID().toString() : current.optString("id");
    }

    private void confirmDelete(String collection, JSONObject item, String label) {
        String name = item.optString("title", item.optString("name", item.optString("category")));
        confirmSheet("Hapus " + label + "?", name, "Hapus", true, () -> {
            changeRecord(collection, item.optString("id"), null);
            return true;
        });
    }

    private TextView secondaryAction(String label, boolean destructive, Runnable handler) {
        TextView action = text(label, 13, destructive ? negative : moss, true);
        action.setGravity(Gravity.CENTER);
        action.setMinHeight(dp(48));
        action.setPadding(dp(9), 0, dp(9), 0);
        clickable(action, surface, 8, false, handler);
        return action;
    }

    private void labelPair(LinearLayout parent, String left, String right) {
        LinearLayout captions = row();
        weighted(captions, text(left, 12, muted, false));
        TextView end = text(right, 12, muted, false);
        end.setGravity(Gravity.END);
        weighted(captions, end);
        parent.addView(captions);
    }

    private LinearLayout metric(String label, String value, String detail) {
        LinearLayout metric = column();
        metric.addView(text(label, 13, muted, false));
        space(metric, 7);
        TextView amount = amountLabel(value, ink);
        metric.addView(amount);
        if (animatePage && !data.minimalMotion() && value.contains("Rp ")) Motion.number(amount, value);
        if (detail != null) {
            space(metric, 6);
            metric.addView(text(detail, 12, muted, false));
        }
        return metric;
    }

    private String longDate(String date) {
        try {
            SimpleDateFormat input = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
            Date parsed = input.parse(date);
            return new SimpleDateFormat("d MMM yyyy", ID).format(parsed);
        } catch (java.text.ParseException | IllegalArgumentException invalid) { return date; }
    }

    private void budgets(LinearLayout page) {
        heading(page, "Rencana keuangan", "Anggaran", "Tampilan " + monthLabel(period)
            + ". Anggaran bulanan dihitung dari tanggal 1 hingga akhir bulan.");
        action(page, "+ Atur Anggaran", () -> editBudget(null));
        List<JSONObject> budgets = data.budgets(period);
        long limit = 0, spent = 0;
        for (JSONObject budget : budgets) {
            limit += budget.optLong("limit");
            spent += data.budgetSpent(budget, period);
        }
        LinearLayout totals = panel();
        totals.addView(actionRow(10, metric("Total dianggarkan", rupiah(limit), null),
            metric("Total terpakai", rupiah(spent), null)));
        space(totals, 15);
        totals.addView(metric("Sisa tersedia", rupiah(limit - spent), null));
        budgetProgress(totals, spent, limit);
        card(page, totals);

        if (budgets.isEmpty()) empty(page, "Belum ada anggaran pada bulan ini.");
        for (JSONObject budget : budgets) {
            String category = budget.optString("category");
            long maximum = budget.optLong("limit");
            long used = data.budgetSpent(budget, period);
            long percent = maximum > 0 ? Math.round(100.0 * used / maximum) : 0;
            LinearLayout box = panel();
            LinearLayout header = row();
            header.addView(colorBadge(R.drawable.lucide_chart_column, categoryColor(category)),
                new LinearLayout.LayoutParams(dp(42), dp(42)));
            weighted(header, new View(this));
            header.addView(budgetChip(used, maximum));
            box.addView(header);
            space(box, 10);
            box.addView(text(budget.optString("title", category), 17, ink, true));
            space(box, 6);
            box.addView(text(category, 13, muted, false));
            String[] range = data.budgetRange(budget, period);
            if (range == null) range = data.monthRange(period);
            space(box, 5);
            box.addView(text(longDate(range[0]) + " sampai " + longDate(range[1])
                + (budget.optInt("repeatEveryDays") > 0 ? " · Berulang setiap bulan" : ""), 12, muted, false));
            space(box, 12);
            box.addView(text(rupiah(used) + " / " + rupiah(maximum), 15, ink, true));
            budgetProgress(box, used, maximum);
            divider(box);
            LinearLayout actions = row();
            weighted(actions, text(percent + "% digunakan", 12, muted, false));
            actions.addView(secondaryAction("Ubah", false, () -> editBudget(budget)));
            actions.addView(secondaryAction("Hapus", true, () -> confirmDelete("budgets", budget, "anggaran")));
            box.addView(actions);
            card(page, box);
        }
    }

    private boolean budgetWarning(long used, long maximum) {
        return maximum > 0 && (double) used / maximum >= .8;
    }

    private int budgetColor(long used, long maximum) {
        if (maximum > 0 && used > maximum) return negative;
        return budgetWarning(used, maximum) ? rgb(data.dark() ? "#F7C681" : "#8C5117") : moss;
    }

    private TextView budgetChip(long used, long maximum) {
        String status = maximum > 0 && used > maximum ? "Melebihi limit" :
            maximum > 0 && used == maximum ? "Limit tercapai" :
            budgetWarning(used, maximum) ? "Mendekati limit" : "Terkendali";
        int color = budgetColor(used, maximum);
        TextView chip = text(status, 12, color, true);
        chip.setPadding(dp(10), dp(7), dp(10), dp(7));
        chip.setBackground(shape((color & 0xFFFFFF) | 0x24000000, 13, false));
        return chip;
    }

    private void budgetProgress(LinearLayout box, long used, long maximum) {
        progress(box, used, maximum, budgetColor(used, maximum));
        space(box, 7);
        labelPair(box, "Terpakai " + rupiah(used), "dari " + rupiah(maximum));
    }

    private void progress(LinearLayout owner, long amount, long limit, int color) {
        space(owner, 11);
        float[] fraction = {animatePage && amount > 0 && limit > 0 ? 0f : 1f};
        View bar = new View(this) {
            final Paint brush = new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas canvas) {
                super.onDraw(canvas);
                float radius = getHeight() / 2f;
                brush.setColor(line);
                canvas.drawRoundRect(0, 0, getWidth(), getHeight(), radius, radius, brush);
                if (limit <= 0 || amount <= 0) return;
                brush.setColor(color);
                canvas.drawRoundRect(0, 0, getWidth() * Math.min(1f, (float) amount / limit) * fraction[0],
                    getHeight(), radius, radius, brush);
            }
        };
        owner.addView(bar, new LinearLayout.LayoutParams(-1, dp(7)));
        bar.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        bar.setContentDescription(limit <= 0 ? "Belum ada nilai pembanding"
            : rupiah(amount) + " dari " + rupiah(limit));
        if (fraction[0] == 0f) bar.post(() -> {
            ValueAnimator animator = ValueAnimator.ofFloat(0f, 1f);
            animator.setDuration(240);
            animator.setInterpolator(Motion.ENTER);
            animator.addUpdateListener(value -> {
                fraction[0] = (float) value.getAnimatedValue();
                bar.invalidate();
            });
            animator.start();
        });
    }

    private String grams(double value) {
        NumberFormat format = NumberFormat.getNumberInstance(ID);
        format.setMaximumFractionDigits(6);
        return format.format(value) + " gram";
    }

    private boolean hasGoldWallet() {
        for (JSONObject wallet : data.rows("wallets")) if ("gold".equals(wallet.optString("investmentAsset"))) return true;
        return false;
    }

    private void requestGoldQuote(boolean manually) {
        long now = android.os.SystemClock.elapsedRealtime();
        if (goldLoading || now - goldRequestedAt < 30_000) {
            if (manually) notice(goldLoading ? "Harga emas sedang dimuat." : "Coba muat ulang setelah 30 detik.");
            return;
        }
        goldRequestedAt = now;
        goldLoading = true;
        marketRequests.execute(() -> {
            GoldQuote quote;
            try { quote = new WebAccount().goldSpot(); }
            catch (Exception unavailable) { quote = null; }
            GoldQuote received = quote;
            runOnUiThread(() -> {
                if (isDestroyed() || isFinishing()) return;
                goldLoading = false;
                goldQuoteOutdated = received == null;
                if (received != null) goldQuote = received;
                if (received == null && manually) notice("Harga emas belum tersedia. Catatan gram tetap bisa digunakan.");
                if (entered && (tab == 0 || tab == 3) && !webBusy && searchOverlay == null) render();
            });
        });
    }

    private void createGoldWallet() { editSavings(null, true); }

    private void editSavings(JSONObject current, boolean gold) {
        Form form = new Form();
        EditText name = form.field("Nama simpanan", current == null ? "" : current.optString("name"),
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        EditText goal = form.rupiahField("Target rupiah (opsional)",
            current == null || current.optLong("goal") <= 0 ? "" : current.optString("goal"));
        String id = recordId(current);
        form.show(current != null ? "Ubah Simpanan" : gold ? "Buat Tabungan Emas" : "Tambah Simpanan", () -> {
            if (!required(name)) return false;
            long target = value(goal).isEmpty() ? 0 : amount(goal, false);
            if (target < 0) return false;
            JSONObject fields = current != null
                ? record("name", value(name), "goal", target == 0 ? null : target)
                : record("name", value(name), "goal", target == 0 ? null : target,
                    "type", data.inAccount() ? "investment" : "savings", "openingBalance", 0,
                    "investmentAsset", gold ? "gold" : "money", "color", gold ? "#A87839" : "#6B9071");
            return changeRecord("wallets", id, fields, form);
        });
    }

    private java.util.Set<String> goldWalletIds() {
        java.util.Set<String> ids = new LinkedHashSet<>();
        for (JSONObject wallet : data.rows("wallets")) {
            if ("gold".equals(wallet.optString("investmentAsset"))) ids.add(wallet.optString("id"));
        }
        return ids;
    }

    private void goldEditAction(LinearLayout list, JSONObject entry) {
        String id = GoldHistory.wallet(entry, goldWalletIds());
        if (id.isEmpty()) return;
        boolean deposit = GoldHistory.deposit(entry, id);
        if (!deposit && !entry.has("goldMovement")) return;
        for (JSONObject wallet : data.rows("wallets")) {
            if (!id.equals(wallet.optString("id"))) continue;
            TextView edit = secondaryAction("Ubah emas", false, () -> goldMovement(wallet, deposit, entry));
            edit.setContentDescription("Ubah emas " + entry.optString("title"));
            list.addView(edit);
            break;
        }
    }

    private void goldMovement(JSONObject wallet, boolean deposit) {
        goldMovement(wallet, deposit, null);
    }

    private void goldMovement(JSONObject wallet, boolean deposit, JSONObject current) {
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return; }
        Form form = new Form();
        double holding = data.goldGrams(wallet);
        form.fields.addView(text("Tersimpan: " + grams(holding), 14, moss, true));
        java.text.DecimalFormat decimal = new java.text.DecimalFormat("0.######",
            java.text.DecimalFormatSymbols.getInstance(ID));
        double oldWeight = current == null ? 0 : current.optDouble("investmentGrams", 0);
        EditText weight = form.field("Jumlah gram", current == null ? "" : decimal.format(oldWeight),
            InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        weight.setKeyListener(DigitsKeyListener.getInstance("0123456789,."));
        weight.setRawInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL);
        weight.setText(current == null ? "" : decimal.format(oldWeight));
        weight.setHint("0,000000");
        boolean legacy = current != null && !current.has("goldMovement");
        String oldWallet = current == null ? "" : deposit
            ? current.optString(legacy ? "walletId" : "goldSourceWalletId") : GoldHistory.destination(current);
        List<String> sourceIds = new ArrayList<>();
        List<String> sourceLabels = new ArrayList<>();
        if (!legacy) {
            sourceIds.add("");
            sourceLabels.add(deposit ? "Tanpa dompet sumber" : "Tanpa dompet tujuan");
        }
        for (JSONObject source : data.rows("wallets")) {
            String type = source.optString("type");
            String sourceId = source.optString("id");
            if (legacy && !sourceId.equals(oldWallet)) continue;
            if (!sourceId.equals(oldWallet) && (source.optBoolean("archived")
                || !("bank".equals(type) || "cash".equals(type) || "ewallet".equals(type)))) continue;
            sourceIds.add(sourceId);
            sourceLabels.add(source.optString("name"));
        }
        if (!oldWallet.isEmpty() && !sourceIds.contains(oldWallet)) {
            sourceIds.add(oldWallet);
            sourceLabels.add(data.walletName(oldWallet));
        }
        Spinner source = form.choices(deposit ? "Dompet sumber" : "Dompet tujuan", sourceLabels.toArray(new String[0]));
        source.setSelection(Math.max(0, sourceIds.indexOf(oldWallet)));
        if (legacy) source.setEnabled(false);
        form.fields.addView(text(legacy ? "Perubahan gram atau tanggal mempertahankan transfer rupiah lama."
            : "Dompet hanya dicatat. Saldo rupiah tidak berubah.", 12, muted, false));
        String[] date = dateField(form, "Tanggal", current == null ? defaultDate() : current.optString("date"));
        String title = (deposit ? "Setoran " : "Penarikan ") + wallet.optString("name");
        String movementTitle = title.substring(0, Math.min(100, title.length()));
        String id = current == null ? UUID.randomUUID().toString() : current.optString("id");
        form.show(current != null ? "Ubah catatan emas" : deposit ? "Setor emas" : "Tarik emas", () -> {
            double grams = GoldQuote.parseGrams(value(weight));
            double next = data.goldBalance(wallet) + (deposit ? grams - oldWeight : oldWeight - grams);
            if (grams <= 0 || Math.round(next * 1_000_000) < 0) {
                weight.setError(grams <= 0 ? "Isi berat positif hingga enam desimal." : "Berat tercatat akan kurang dari nol.");
                return false;
            }
            String picked = sourceIds.get(source.getSelectedItemPosition());
            String walletId = picked.isEmpty() ? null : picked;
            Object[] fields = legacy ? new Object[]{"date", date[0], "investmentGrams", grams}
                : new Object[]{"title", movementTitle, "category", "Investasi", "walletId", wallet.optString("id"),
                    "type", "transfer", "amount", 0, "date", date[0], "investmentGrams", grams,
                    "goldMovement", deposit ? "deposit" : "withdrawal",
                    "goldSourceWalletId", deposit ? walletId : null,
                    "note", deposit ? (current == null ? null : current.optString("note")) : GoldHistory.noteWithDestination(current, walletId)};
            if (data.inAccount()) {
                JSONObject update = record(fields);
                if (current == null) {
                    update.remove("goldSourceWalletId");
                    if (deposit && walletId != null) {
                        try { update.put("goldSourceWalletId", walletId); }
                        catch (org.json.JSONException bad) { notice("Catatan emas belum bisa disimpan."); return false; }
                    }
                    if (update.isNull("note")) update.remove("note");
                    try { update.put("id", id); }
                    catch (org.json.JSONException bad) { notice("Catatan emas belum bisa disimpan."); return false; }
                    saveWebTransaction(update, form);
                } else saveWebEntryChange(id, update, form);
                return false;
            }
            return saved(current == null ? data.add("entries", fields) : data.changeEntry(id, false, fields));
        });
    }

    private long walletMarketValue(JSONObject wallet) {
        if (!"gold".equals(wallet.optString("investmentAsset"))) return data.balance(wallet);
        return goldQuote == null ? 0 : Math.round(data.goldGrams(wallet) * goldQuote.idrPerGram);
    }

    private void investments(LinearLayout page) {
        heading(page, "Target keuangan", "Investasi",
            "Pantau tabungan rupiah dan emas.");
        action(page, "Riwayat Investasi", () -> showInvestmentHistory(true));
        LinearLayout create = actionRow(8,
            button("Buat tabungan emas", true, this::createGoldWallet),
            button("Tambah simpanan", false, () -> editSavings(null, false)));
        page.addView(create);
        space(page, 16);
        if (hasGoldWallet()) requestGoldQuote(false);
        long savedTotal = 0, netWorth = 0;
        int savingsCount = 0;
        boolean missingGoldValuation = false;
        for (JSONObject wallet : data.rows("wallets")) {
            long value = walletMarketValue(wallet);
            netWorth += value;
            if (!"savings".equals(wallet.optString("type"))) continue;
            savingsCount++;
            savedTotal += value;
            if (goldQuote == null && "gold".equals(wallet.optString("investmentAsset")) && data.goldGrams(wallet) > 0) {
                missingGoldValuation = true;
            }
        }
        NumberFormat wealthShare = NumberFormat.getPercentInstance(ID);
        wealthShare.setMaximumFractionDigits(1);
        String share = netWorth <= 0 || missingGoldValuation ? "Tidak dapat dihitung"
            : wealthShare.format((double) savedTotal / netWorth) + " dari total kekayaan bersih";
        LinearLayout totals = summary("Total dana tersimpan", savedTotal,
            savingsCount + " simpanan" + (missingGoldValuation ? " · Harga emas belum tersedia" : ""), "savings");
        space(totals, 6);
        totals.addView(text(share, 12, muted, false));
        card(page, totals);
        boolean empty = true;
        for (JSONObject wallet : data.rows("wallets")) {
            if (!"savings".equals(wallet.optString("type"))) continue;
            empty = false;
            long balance = data.balance(wallet), goal = wallet.optLong("goal");
            if ("gold".equals(wallet.optString("investmentAsset"))) {
                LinearLayout gold = panel();
                double holding = data.goldGrams(wallet);
                LinearLayout cardHeader = row();
                FrameLayout goldIcon = new FrameLayout(this);
                goldIcon.setBackground(shape(pale, 10, false));
                goldIcon.addView(imageIcon(R.drawable.lucide_piggy_bank, moss),
                    new FrameLayout.LayoutParams(dp(22), dp(22), Gravity.CENTER));
                cardHeader.addView(goldIcon, new LinearLayout.LayoutParams(dp(36), dp(36)));
                gap(cardHeader, 9);
                weighted(cardHeader, text("Tabungan Emas", 13, moss, true));
                cardHeader.addView(secondaryAction("Ubah", false, () -> editSavings(wallet, true)));
                gold.addView(cardHeader);
                gold.addView(metric(wallet.optString("name"), grams(holding), null));
                space(gold, 8);
                if (goldQuote == null) {
                    gold.addView(text(goldLoading ? "Memuat harga emas…" : "Harga emas belum tersedia.", 12, muted, false));
                } else {
                    String status = goldQuoteOutdated || goldQuote.delayed ? " · Harga tertunda" : "";
                    lineItem(gold, "Estimasi harga pasar", rupiah(Math.round(goldQuote.idrPerGram)) + "/gram" + status,
                        rupiah(Math.round(holding * goldQuote.idrPerGram)), moss);
                    gold.addView(text("Sumber harga goldprice.dev", 12, muted, false));
                }
                Map<String, Double> contributions = GoldHistory.remainingSources(data.transactionHistory(), wallet.optString("id"));
                double deposited = 0;
                for (double source : contributions.values()) deposited += source;
                if (deposited > 0) {
                    divider(gold);
                    gold.addView(text("Sumber emas tersisa", 14, ink, true));
                    NumberFormat percent = NumberFormat.getPercentInstance(ID);
                    percent.setMaximumFractionDigits(1);
                    for (Map.Entry<String, Double> contribution : contributions.entrySet()) {
                        String source = contribution.getKey();
                        lineItem(gold, source.isEmpty() ? "Tanpa dompet sumber" : data.walletName(source),
                            grams(contribution.getValue()), percent.format(contribution.getValue() / deposited), moss);
                    }
                }
                if (goal > 0) {
                    if (goldQuote == null) {
                        space(gold, 9);
                        gold.addView(text("Target " + rupiah(goal) + " · Menunggu harga emas", 12, muted, false));
                    } else {
                        long estimated = Math.round(holding * goldQuote.idrPerGram);
                        progress(gold, estimated, goal, moss);
                        space(gold, 8);
                        labelPair(gold, Math.round(100.0 * estimated / goal) + "% dari target", rupiah(estimated) + " / " + rupiah(goal));
                    }
                }
                divider(gold);
                LinearLayout actions = actionRow(7,
                    button("Setor emas", true, () -> goldMovement(wallet, true)),
                    button("Tarik emas", false, () -> goldMovement(wallet, false)));
                gold.addView(actions);
                if (goldQuote == null || goldQuoteOutdated) gold.addView(secondaryAction("Muat ulang harga", false, () -> requestGoldQuote(true)));
                card(page, gold);
                continue;
            }
            LinearLayout card = panel();
            lineItem(card, wallet.optString("name"), "Target " + rupiah(goal), rupiah(balance), moss);
            progress(card, balance, goal, moss);
            space(card, 12);
            LinearLayout actions = actionRow(7,
                button("Setor dana", true, () -> editEntry(wallet)),
                secondaryAction("Ubah", false, () -> editSavings(wallet, false)));
            card.addView(actions);
            card(page, card);
        }
        if (empty) empty(page, "Belum ada simpanan.");
    }

    private void showInvestmentHistory(boolean open) {
        investmentHistoryOpen = open;
        if (open) {
            investmentHistoryFilter = InvestmentHistory.Filter.ALL;
            investmentHistoryLimit = INVESTMENT_HISTORY_PAGE;
        }
        renderedScroll = null;
        enterPage = true;
        render();
    }

    private void investmentHistory(LinearLayout page) {
        page.addView(secondaryAction("Kembali ke Investasi", false, () -> showInvestmentHistory(false)));
        space(page, 8);
        heading(page, "Simpanan rupiah dan emas", "Riwayat Investasi",
            "Setoran dan penarikan dari seluruh periode.");
        LinearLayout filters = row();
        String[] labels = {"Semua", "Setoran", "Penarikan"};
        for (InvestmentHistory.Filter option : InvestmentHistory.Filter.values()) {
            if (option != InvestmentHistory.Filter.ALL) gap(filters, 6);
            boolean selected = option == investmentHistoryFilter;
            TextView control = button(labels[option.ordinal()], selected, () -> {
                if (investmentHistoryFilter == option) return;
                investmentHistoryFilter = option;
                investmentHistoryLimit = INVESTMENT_HISTORY_PAGE;
                render();
            });
            control.setSelected(selected);
            control.setTextSize(12);
            control.setPadding(dp(4), dp(8), dp(4), dp(8));
            weighted(filters, control);
        }
        page.addView(filters);
        space(page, 12);

        List<InvestmentHistory.Movement> visible = new ArrayList<>();
        for (InvestmentHistory.Movement movement : InvestmentHistory.collect(data.rows("wallets"), data.transactionHistory())) {
            if (movement.matches(investmentHistoryFilter)) visible.add(movement);
        }
        LinearLayout history = panel();
        history.addView(text(visible.size() + " catatan · Terbaru dulu", 12, muted, false));
        if (visible.isEmpty()) empty(history, "Belum ada catatan untuk filter ini.");
        appendInvestmentHistory(history, visible, 0, Math.min(visible.size(), investmentHistoryLimit));
        card(page, history);
    }

    private void appendInvestmentHistory(LinearLayout history, List<InvestmentHistory.Movement> movements, int start, int end) {
        for (int index = start; index < end; index++) {
            InvestmentHistory.Movement movement = movements.get(index);
            JSONObject entry = movement.entry;
            boolean deposit = movement.deposit;
            String name = movement.wallet.optString("name");
            if (!movement.relatedWalletId.isEmpty()) {
                String other = data.walletName(movement.relatedWalletId);
                name = deposit ? other + " → " + name : name + " → " + other;
            }
            double weight = entry.optDouble("investmentGrams", 0);
            String amount = weight > 0 ? grams(weight) : rupiah(entry.optLong("amount"));
            String detail = (deposit ? "Setoran" : "Penarikan") + " · " + longDate(entry.optString("date")) + "\n" + name;
            divider(history);
            FrameLayout icon = new FrameLayout(this);
            int accent = deposit ? moss : negative;
            icon.setLayoutParams(new LinearLayout.LayoutParams(dp(30), dp(30)));
            icon.setBackground(shape(pale, 8, false));
            icon.addView(glyphIcon(deposit ? "down" : "up", accent),
                new FrameLayout.LayoutParams(dp(17), dp(17), Gravity.CENTER));
            lineItem(history, icon,
                entry.optString("title"), detail, (deposit ? "+" : "−") + amount, deposit ? moss : negative, ink);
            if (weight > 0) goldEditAction(history, entry);
        }
        if (end < movements.size()) {
            TextView next = button("Tampilkan lebih banyak", false, () -> {});
            next.setOnClickListener(view -> {
                history.removeView(next);
                investmentHistoryLimit = end + INVESTMENT_HISTORY_PAGE;
                appendInvestmentHistory(history, movements, end, Math.min(movements.size(), investmentHistoryLimit));
            });
            history.addView(next);
        }
    }

    private void wallets(LinearLayout page) {
        heading(page, "Sumber dana", "Dompet & Akun", "Semua saldo Anda, tersusun dalam satu tempat.");
        action(page, "+ Tambah Dompet", () -> editWallet(null));
        List<JSONObject> wallets = data.rows("wallets");
        long total = 0;
        int active = 0;
        for (JSONObject wallet : wallets) {
            if ("savings".equals(wallet.optString("type")) || wallet.optBoolean("archived")) continue;
            total += data.balance(wallet);
            active++;
        }
        card(page, summary("Total saldo gabungan", total, "Dari " + active + " dompet aktif", "wallet"));
        if (active == 0) empty(page, "Belum ada dompet aktif.");
        Collections.sort(wallets, (first, second) -> Boolean.compare(first.optBoolean("archived"), second.optBoolean("archived")));
        for (JSONObject wallet : wallets) {
            String type = wallet.optString("type");
            if ("savings".equals(type)) continue;
            boolean archived = wallet.optBoolean("archived");
            LinearLayout box = panel();
            int color = walletColor(wallet);
            LinearLayout header = row();
            header.addView(colorBadge(R.drawable.lucide_credit_card, color), new LinearLayout.LayoutParams(dp(42), dp(42)));
            weighted(header, new View(this));
            header.addView(text(walletType(type).toUpperCase(ID) + (archived ? " · ARSIP" : ""), 12, muted, true));
            box.addView(header);
            space(box, 8);
            box.addView(text(wallet.optString("name"), 17, ink, true));
            space(box, 12);
            box.addView(metric("Saldo saat ini", rupiah(data.balance(wallet)), null));
            divider(box);
            LinearLayout actions = actionRow(2,
                secondaryAction("Ubah", false, () -> editWallet(wallet)),
                secondaryAction(archived ? "Aktifkan" : "Arsipkan", false,
                    () -> changeRecord("wallets", wallet.optString("id"), record("archived", !archived))),
                secondaryAction("Hapus", true, () -> confirmDelete("wallets", wallet, "dompet")));
            box.addView(actions);
            card(page, box);
        }
    }

    private String walletType(String type) {
        for (int i = 0; i < WALLET_TYPES.length; i++) if (type.equals(WALLET_TYPES[i])) return WALLET_LABELS[i];
        return "credit".equals(type) ? "Kartu kredit" : "Simpanan";
    }

    private void recurring(LinearLayout page) {
        heading(page, "Otomatisasi", "Tagihan Berulang", "Pantau pemasukan dan tagihan yang datang secara rutin.");
        action(page, "+ Buat Jadwal", () -> editRecurring(null));
        List<JSONObject> rows = data.rows("recurring");
        Collections.sort(rows, (first, second) -> first.optString("nextDate").compareTo(second.optString("nextDate")));
        long income = 0, expense = 0;
        JSONObject upcoming = null;
        List<JSONObject> visible = new ArrayList<>();
        for (JSONObject item : rows) {
            String type = item.optString("type");
            if (scheduleFilter == 0 || (scheduleFilter == 1 ? "expense" : "income").equals(type)) visible.add(item);
            if (!item.optBoolean("active")) continue;
            if (upcoming == null) upcoming = item;
            if ("income".equals(type)) income += item.optLong("amount");
            else expense += item.optLong("amount");
        }
        pair(page, summary("Tagihan rutin", expense, "Per siklus jadwal aktif", null),
            summary("Pemasukan terjadwal", income, "Per siklus jadwal aktif", null));
        LinearLayout next = panel();
        next.addView(metric("Jadwal berikutnya", upcoming == null ? "—" : longDate(upcoming.optString("nextDate")),
            upcoming == null ? "Belum ada jadwal aktif" : upcoming.optString("title")));
        card(page, next);

        LinearLayout list = panel();
        list.addView(text("Daftar Jadwal", 19, ink, true));
        space(list, 5);
        list.addView(text(visible.size() + " jadwal tersimpan", 13, muted, false));
        space(list, 10);
        String[] labels = {"Semua", "Pengeluaran", "Pemasukan"};
        View[] choices = new View[labels.length];
        for (int index = 0; index < labels.length; index++) {
            int filter = index;
            choices[index] = button(labels[index], index == scheduleFilter, () -> { scheduleFilter = filter; render(); });
            choices[index].setSelected(index == scheduleFilter);
        }
        list.addView(actionRow(4, choices));
        for (JSONObject item : visible) {
            divider(list);
            boolean active = item.optBoolean("active");
            boolean inflow = "income".equals(item.optString("type"));
            lineItem(list, item.optString("title"), frequencyLabel(item.optString("frequency")) + " · "
                + data.walletName(item.optString("walletId")) + " · Berikutnya " + longDate(item.optString("nextDate")),
                (inflow ? "+" : "−") + rupiah(item.optLong("amount")), inflow ? moss : negative);
            android.widget.Switch enabled = new android.widget.Switch(this);
            enabled.setText(active ? "Aktif" : "Dijeda");
            enabled.setMinHeight(dp(48));
            enabled.setChecked(active);
            enabled.setContentDescription("Jadwal " + item.optString("title"));
            enabled.setOnClickListener(view -> toggleSchedule(item, enabled));
            list.addView(enabled);
            LinearLayout actions = row();
            weighted(actions, secondaryAction("Kalender", false, () -> addToCalendar(item)));
            weighted(actions, secondaryAction("Ubah", false, () -> editRecurring(item)));
            weighted(actions, secondaryAction("Hapus", true, () -> confirmDelete("recurring", item, "jadwal")));
            list.addView(actions);
        }
        if (visible.isEmpty()) empty(list, "Belum ada jadwal untuk filter ini.");
        card(page, list);
    }

    private void toggleSchedule(JSONObject item, android.widget.Switch control) {
        boolean original = item.optBoolean("active");
        if (webBusy) {
            control.setChecked(original);
            notice("Permintaan akun sedang berjalan.");
            return;
        }
        boolean active = control.isChecked();
        control.setText(active ? "Aktif" : "Dijeda");
        JSONObject fields = record("active", active);
        String id = item.optString("id");
        Runnable rollback = () -> {
            control.setEnabled(true);
            control.setChecked(original);
            control.setText(original ? "Aktif" : "Dijeda");
        };
        if (!data.inAccount()) {
            if (!changeRecord("recurring", id, fields)) rollback.run();
            return;
        }
        control.setEnabled(false);
        JSONObject snapshot = accountResponse;
        requestAccount(() -> web.changeRecord(snapshot, "recurring", id, fields), false, null, null, rollback);
    }

    private static final String[] FREQUENCIES = {"weekly", "monthly", "yearly"};
    private static final String[] FREQUENCY_LABELS = {"Mingguan", "Bulanan", "Tahunan"};

    private String frequencyLabel(String key) {
        for (int index = 0; index < FREQUENCIES.length; index++) if (FREQUENCIES[index].equals(key)) return FREQUENCY_LABELS[index];
        return FREQUENCY_LABELS[1];
    }

    private void addToCalendar(JSONObject item) {
        try {
            SimpleDateFormat formatter = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
            formatter.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
            long start = formatter.parse(item.optString("nextDate")).getTime();
            String frequency = item.optString("frequency", "monthly").toUpperCase(Locale.ROOT);
            Intent event = new Intent(Intent.ACTION_INSERT, android.provider.CalendarContract.Events.CONTENT_URI)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, start + 86_400_000L)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_ALL_DAY, true)
                .putExtra(android.provider.CalendarContract.Events.TITLE, item.optString("title"))
                .putExtra(android.provider.CalendarContract.Events.DESCRIPTION, rupiah(item.optLong("amount")))
                .putExtra(android.provider.CalendarContract.Events.RRULE, "FREQ=" + frequency);
            startActivity(event);
        } catch (android.content.ActivityNotFoundException | java.text.ParseException unavailable) {
            notice("Kalender belum bisa dibuka.");
        }
    }

    private void reports(LinearLayout page) {
        if (!period.equals(reportPeriod)) {
            reportPeriod = period;
            String[] initial = ReportRange.quick(period, 1);
            reportStart = initial[0];
            reportEnd = initial[1];
        }
        List<JSONObject> all = data.transactionHistory();
        ReportRange report = new ReportRange(reportStart, reportEnd, all);
        ReportRange previous = report.preceding(all);
        String range = longDate(report.start) + " – " + longDate(report.end);
        heading(page, "Analitik", "Laporan Keuangan", "Atur periode laporan, lalu ekspor data transaksi ke PDF, Excel, atau CSV.");
        page.addView(actionRow(6,
            button("Unduh CSV", false, () -> saveReportFile(report, false)),
            button("Unduh Excel", false, () -> saveReportFile(report, true)),
            button("Simpan PDF", true, () -> printSummary(range, report, null))));
        space(page, 12);
        page.addView(text("Tanggal mulai", 12, moss, true));
        page.addView(button(displayDate(report.start), false, () -> setReportDate(true)));
        space(page, 8);
        page.addView(text("Tanggal akhir", 12, moss, true));
        page.addView(button(displayDate(report.end), false, () -> setReportDate(false)));
        space(page, 10);
        LinearLayout quick = row();
        for (int count : new int[]{1, 3, 6, 12}) {
            if (count == 6 && stackControls()) {
                page.addView(quick);
                space(page, 6);
                quick = row();
            }
            if (quick.getChildCount() > 0) gap(quick, 6);
            String[] dates = ReportRange.quick(period, count);
            weighted(quick, button(count + " bln", dates[0].equals(reportStart) && dates[1].equals(reportEnd), () -> {
                reportStart = dates[0];
                reportEnd = dates[1];
                render();
            }));
        }
        page.addView(quick);
        space(page, 8);
        page.addView(text("Periode laporan: " + range + " · " + ReportRange.days(report.start, report.end)
            + " hari · " + report.entries.size() + " transaksi", 12, muted, false));
        space(page, 14);
        pair(page, summary("Rata-rata pemasukan", Math.round((double) report.income / report.months.size()), "Per bulan", null),
            summary("Total pengeluaran", report.expense, "Untuk periode terpilih", null));
        LinearLayout ratio = panel();
        ratio.addView(metric("Rasio tabungan periode ini",
            (report.income > 0 ? Math.round(100.0 * (report.income - report.expense) / report.income) + "%" : "—"), null));
        card(page, ratio);
        reportChart(page, report, range);
        LinearLayout categories = panel();
        categories.addView(text("Pengeluaran per Kategori", 18, ink, true));
        space(categories, 6);
        categories.addView(text(range + " dibanding " + longDate(previous.start) + " – " + longDate(previous.end), 12, muted, false));
        List<Map.Entry<String, Long>> items = new ArrayList<>(report.expenses.entrySet());
        Collections.sort(items, (first, second) -> Long.compare(second.getValue(), first.getValue()));
        long max = 1;
        for (long total : report.expenses.values()) max = Math.max(max, total);
        for (long total : previous.expenses.values()) max = Math.max(max, total);
        int[] colors = data.dark() ? new int[]{moss, rgb("#CEB9EC"), rgb("#B5D1E9"), rgb("#E6B47E")}
            : new int[]{moss, rgb("#685188"), rgb("#4968AF"), rgb("#8D5623")};
        int index = 0;
        for (Map.Entry<String, Long> item : items) {
            space(categories, 12);
            int color = colors[index++ % colors.length];
            categoryRow(categories, item.getKey(), null, item.getValue(), color);
            progress(categories, item.getValue(), max, color);
            Long before = previous.expenses.get(item.getKey());
            if (before != null) progress(categories, before, max, muted);
        }
        if (items.isEmpty()) empty(categories, "Belum ada pengeluaran pada periode ini.");
        space(categories, 12);
        categories.addView(text("Total periode sebelumnya: " + rupiah(previous.expense), 12, muted, false));
        card(page, categories);
        LinearLayout largest = panel();
        largest.addView(text("Pengeluaran Terbesar", 18, ink, true));
        space(largest, 6);
        largest.addView(text(range, 12, muted, false));
        List<JSONObject> top = report.largestExpenses(5);
        if (top.isEmpty()) empty(largest, "Belum ada pengeluaran pada periode ini.");
        for (JSONObject entry : top) {
            divider(largest);
            entryRow(largest, entry);
        }
        card(page, largest);
    }

    private void setReportDate(boolean start) {
        pickDate(start ? reportStart : reportEnd, date -> {
            String from = start ? date : reportStart;
            String to = start ? reportEnd : date;
            int days = ReportRange.days(from, to);
            if (days < 1 || days > 3660) { notice("Pilih rentang laporan antara 1 hari dan 10 tahun."); return; }
            reportStart = from;
            reportEnd = to;
            render();
        });
    }

    private void reportChart(LinearLayout page, ReportRange report, String range) {
        LinearLayout chart = panel();
        chart.addView(text("Pergerakan Arus Kas", 18, ink, true));
        space(chart, 6);
        ReportRange.Grain grain = report.grain();
        String granularity = grain == ReportRange.Grain.DAY ? "Rincian harian" :
            grain == ReportRange.Grain.WEEK ? "Ringkasan mingguan" : "Ringkasan bulanan";
        chart.addView(text(granularity + " · " + range, 12, muted, false));
        List<ReportRange.Bucket> points = report.buckets(grain);
        TextView detail = text("", 12, muted, false);
        detail.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        View plot = new View(this) {
            final Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG);
            int selected = points.size() - 1;
            final int startX = dp(42), endPadding = dp(9);
            @Override protected void onDraw(Canvas canvas) {
                float top = dp(12), bottom = getHeight() - dp(26), width = getWidth() - startX - endPadding;
                if (width <= 0) return;
                long ceiling = 1;
                for (ReportRange.Bucket point : points) ceiling = Math.max(ceiling, Math.max(point.income, point.expense));
                pen.setTypeface(bodyFont);
                pen.setTextSize(chartAxisFontSize());
                for (int level = 0; level <= 4; level++) {
                    float y = bottom - (bottom - top) * level / 4;
                    pen.setColor(line);
                    pen.setStrokeWidth(dp(1));
                    canvas.drawLine(startX, y, getWidth() - endPadding, y, pen);
                    pen.setColor(muted);
                    long value = Math.round(ceiling * level / 4.0);
                    canvas.drawText(value < 1000 ? Long.toString(value)
                        : value >= 1_000_000 ? Math.round(value / 1_000_000.0) + " jt" : Math.round(value / 1000.0) + " rb", 0, y + dp(4), pen);
                }
                float step = points.size() > 1 ? width / (points.size() - 1) : 0;
                float origin = points.size() > 1 ? startX : startX + width / 2;
                pen.setColor(line);
                canvas.drawLine(origin + step * selected, top, origin + step * selected, bottom, pen);
                for (int series = 0; series < 2; series++) {
                    pen.setColor(series == 0 ? moss : negative);
                    pen.setStrokeWidth(dp(2));
                    float previousX = 0, previousY = 0;
                    for (int point = 0; point < points.size(); point++) {
                        float x = origin + step * point;
                        ReportRange.Bucket bucket = points.get(point);
                        long total = series == 0 ? bucket.income : bucket.expense;
                        float y = bottom - (bottom - top) * total / ceiling;
                        if (point > 0) canvas.drawLine(previousX, previousY, x, y, pen);
                        if (point == selected) canvas.drawCircle(x, y, dp(4), pen);
                        previousX = x;
                        previousY = y;
                    }
                }
                pen.setColor(muted);
                float labelWidth = pen.measureText(grain == ReportRange.Grain.WEEK ? "30 Nov–30 Des" : "30 Nov") + dp(8);
                int availableLabels = Math.max(1, (int) (width / labelWidth));
                int labelCount = Math.min(points.size(), Math.min(availableLabels, grain == ReportRange.Grain.WEEK ? 3 : 4));
                for (int slot = 0; slot < labelCount; slot++) {
                    int point = labelCount == 1 ? 0 : Math.round((float) slot * (points.size() - 1) / (labelCount - 1));
                    ReportRange.Bucket bucket = points.get(point);
                    String key = bucket.start;
                    String label = grain == ReportRange.Grain.DAY ? shortDay(key) :
                        grain == ReportRange.Grain.WEEK ? shortDay(key) + "–" + shortDay(bucket.end) :
                        monthAbbreviation(key) + " " + key.substring(2, 4);
                    float widest = pen.measureText(label);
                    float x = Math.max(startX, Math.min(getWidth() - widest, origin + step * point - widest / 2f));
                    canvas.drawText(label, x, getHeight() - dp(7), pen);
                }
            }
            @Override public boolean onTouchEvent(android.view.MotionEvent event) {
                if (event.getActionMasked() == android.view.MotionEvent.ACTION_UP) {
                    float usable = Math.max(1, getWidth() - startX - endPadding);
                    selected = Math.max(0, Math.min(points.size() - 1,
                        Math.round((event.getX() - startX) / usable * (points.size() - 1))));
                    chartDetail(detail, points.get(selected), grain);
                    invalidate();
                    performClick();
                }
                return true;
            }
            @Override public boolean performClick() { super.performClick(); return true; }
        };
        plot.setTag(KEEP_HORIZONTAL_TOUCH);
        plot.setContentDescription("Grafik pemasukan dan pengeluaran · " + granularity);
        plot.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        chart.addView(plot, new LinearLayout.LayoutParams(-1, dp(190)));
        chartDetail(detail, points.get(points.size() - 1), grain);
        chart.addView(detail);
        card(page, chart);
    }

    private String monthAbbreviation(String date) {
        String month = MONTHS[Integer.parseInt(date.substring(5, 7)) - 1];
        return month.substring(0, 3);
    }

    private String shortDay(String date) {
        return Integer.parseInt(date.substring(8, 10)) + " " + monthAbbreviation(date);
    }

    private float chartAxisFontSize() {
        return Math.min(dp(13), android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP,
            10, getResources().getDisplayMetrics()));
    }

    private String chartPeriod(ReportRange.Bucket bucket, ReportRange.Grain grain) {
        if (grain == ReportRange.Grain.MONTH) return monthLabel(bucket.start.substring(0, 7));
        if (bucket.start.equals(bucket.end)) return longDate(bucket.start);
        return shortDay(bucket.start) + " – " + longDate(bucket.end);
    }

    private void chartDetail(TextView detail, ReportRange.Bucket point, ReportRange.Grain grain) {
        detail.setText(chartPeriod(point, grain) + " · Masuk " + rupiah(point.income)
            + " · Keluar " + rupiah(point.expense));
    }

    private void saveReportFile(ReportRange report, boolean excel) {
        saveReportFile(report.entries, "FinTrack-" + report.start + "_" + report.end, excel);
    }

    private void saveReportFile(List<JSONObject> entries, String filename, boolean excel) {
        List<Object[]> rows = new ArrayList<>();
        rows.add(new Object[]{"Tanggal", "Judul", "Jenis", "Kategori", "Dompet", "Tujuan", "Jumlah", "Gram", "Catatan"});
        for (JSONObject entry : entries) {
            rows.add(new Object[]{entry.optString("date"), entry.optString("title"), entry.optString("type"),
                entry.optString("category"), data.walletName(entry.optString("walletId")),
                entry.has("targetWalletId") ? data.walletName(entry.optString("targetWalletId")) : "",
                entry.optLong("amount"), entry.has("investmentGrams") ? entry.optDouble("investmentGrams") : "", entry.optString("note")});
        }
        exportRows = rows;
        exportingExcel = excel;
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType(excel ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "text/csv")
            .putExtra(Intent.EXTRA_TITLE, filename + (excel ? ".xlsx" : ".csv"));
        try { startActivityForResult(create, SAVE_REPORT); }
        catch (android.content.ActivityNotFoundException unavailable) {
            exportRows = null;
            notice("Pemilih lokasi file belum tersedia.");
        }
    }

    private void writeReportFile(android.net.Uri destination, List<Object[]> rows, boolean excel) {
        try (java.io.OutputStream output = getContentResolver().openOutputStream(destination)) {
            if (output == null) throw new IOException("Lokasi belum tersedia");
            if (excel) ReportWorkbook.write(output, rows);
            else {
                java.io.Writer writer = new java.io.OutputStreamWriter(output, java.nio.charset.StandardCharsets.UTF_8);
                writer.write(0xFEFF);
                for (Object[] row : rows) {
                    for (int index = 0; index < row.length; index++) {
                        if (index > 0) writer.write(',');
                        Object value = row[index];
                        writer.write(value instanceof Number ? value.toString() : csv(value.toString()));
                    }
                    writer.write("\r\n");
                }
                writer.flush();
            }
            notice("Laporan tersimpan.");
        } catch (IOException | SecurityException failure) {
            notice("Laporan belum bisa disimpan.");
        }
    }

    private LinearLayout dashboardCashflow() {
        LinearLayout box = panel();
        box.addView(text("Arus Kas", 17, ink, true));
        space(box, 6);
        dashboardChart(box, false);
        divider(box);
        dashboardChart(box, true);
        return box;
    }

    private void dashboardChart(LinearLayout content, boolean daily) {
        int selectionIndex = daily ? 1 : 0;
        String[] range = ReportRange.quick(period, daily ? 1 : 6);
        ReportRange report = new ReportRange(range[0], range[1], data.rows("entries"));
        ReportRange.Grain grain = daily ? ReportRange.Grain.DAY : ReportRange.Grain.MONTH;
        List<ReportRange.Bucket> buckets = report.buckets(grain);
        int initial = dashboardChartSelection[selectionIndex];
        if (initial < 0 || initial >= buckets.size()) initial = daily ? 0 : buckets.size() - 1;
        int[] selected = {initial};
        int incomeColor = data.dark() ? ink : moss;
        int expenseColor = data.dark() ? moss : rgb("#6B9071");
        if (daily) {
            content.addView(text("Pengeluaran harian · " + monthLabel(period), 13, ink, true));
            space(content, 6);
            content.addView(text("Total bulan terpilih: " + rupiah(report.expense), 12, muted, false));
        } else {
            content.addView(text("Pemasukan dan pengeluaran enam bulan terakhir", 12, muted, false));
            space(content, 6);
            LinearLayout legend = row();
            weighted(legend, text("● Pemasukan", 12, incomeColor, true));
            gap(legend, 12);
            weighted(legend, text("● Pengeluaran", 12, expenseColor, true));
            content.addView(legend);
        }
        space(content, 8);

        long maximum = 1;
        for (ReportRange.Bucket bucket : buckets) {
            maximum = Math.max(maximum, bucket.expense);
            if (!daily) maximum = Math.max(maximum, bucket.income);
        }
        final long scale = daily ? maximum : cashflowAxisStep(maximum) * 4;
        float[] growth = {animatePage ? 0f : 1f};
        LinearLayout bars = row();
        bars.setGravity(Gravity.TOP);
        int chartHeight = dp(daily ? 84 : 172);
        if (!daily) {
            String[] ticks = new String[5];
            for (int i = 0; i < ticks.length; i++) ticks[i] = cashflowAxisLabel(scale / 4 * i);
            View grid = new View(this) {
                final Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG);
                final DashPathEffect dash = new DashPathEffect(new float[]{dp(3), dp(4)}, 0);

                @Override protected void onDraw(Canvas canvas) {
                    float plotEnd = getHeight() - dp(25);
                    pen.setTypeface(bodyFont);
                    pen.setTextSize(chartAxisFontSize());
                    for (int level = 0; level < ticks.length; level++) {
                        float y = plotEnd - (plotEnd - dp(12)) * level / 4;
                        pen.setColor(line);
                        pen.setStrokeWidth(dp(1));
                        pen.setPathEffect(dash);
                        canvas.drawLine(dp(42), y, getWidth(), y, pen);
                        pen.setPathEffect(null);
                        pen.setColor(muted);
                        canvas.drawText(ticks[level], 0, y + dp(3), pen);
                    }
                }
            };
            FrameLayout plot = new FrameLayout(this);
            plot.addView(grid, new FrameLayout.LayoutParams(-1, -1));
            bars.setPadding(dp(42), 0, 0, 0);
            plot.addView(bars, new FrameLayout.LayoutParams(-1, -1));
            content.addView(plot, new LinearLayout.LayoutParams(-1, chartHeight));
        }
        TextView detail = text("", 12, muted, true);
        detail.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        List<View> updates = new ArrayList<>();
        Runnable update = () -> {
            ReportRange.Bucket bucket = buckets.get(selected[0]);
            detail.setText(chartPeriod(bucket, grain)
                + (daily ? "\nPengeluaran hari terpilih: " + rupiah(bucket.expense)
                    : "\nMasuk " + rupiah(bucket.income) + " · Keluar " + rupiah(bucket.expense)));
            for (int i = 0; i < updates.size(); i++) {
                updates.get(i).setSelected(i == selected[0]);
                updates.get(i).invalidate();
            }
        };
        for (int i = 0; i < buckets.size(); i++) {
            int index = i;
            ReportRange.Bucket bucket = buckets.get(i);
            View bar = new View(this) {
                final Paint brush = new Paint(Paint.ANTI_ALIAS_FLAG);

                @Override protected void onDraw(Canvas canvas) {
                    float baseline = getHeight() - dp(25);
                    float middle = getWidth() / 2f;
                    if (isSelected()) {
                        brush.setColor((pale & 0xFFFFFF) | 0x50000000);
                        canvas.drawRoundRect(dp(1), dp(2), getWidth() - dp(1), getHeight() - dp(2), dp(8), dp(8), brush);
                    }
                    if (daily) {
                        brush.setColor(line);
                        brush.setStrokeWidth(dp(1));
                        canvas.drawLine(0, baseline, getWidth(), baseline, brush);
                    }
                    float width = daily ? dp(12) : Math.min((getWidth() * .72f - dp(4)) / 2f, dp(24));
                    if (!daily) drawBar(canvas, middle - width - dp(2), baseline, width, bucket.income, incomeColor);
                    drawBar(canvas, daily ? middle - width / 2 : middle + dp(2), baseline, width, bucket.expense, expenseColor);
                    brush.setColor(muted);
                    brush.setTextAlign(Paint.Align.CENTER);
                    brush.setTypeface(bodyFont);
                    brush.setTextSize(chartAxisFontSize());
                    String label = daily ? bucket.start.substring(8) : monthAbbreviation(bucket.start);
                    if (brush.measureText(label) > getWidth() - dp(4)) brush.setTextSize(dp(10));
                    canvas.drawText(label, middle, getHeight() - dp(8), brush);
                }

                private void drawBar(Canvas canvas, float x, float baseline, float width, long value, int color) {
                    if (value <= 0) return;
                    float height = (baseline - dp(12)) * (float) ((double) value / scale) * growth[0];
                    if (height <= 0) return;
                    brush.setColor(color);
                    float cap = Math.min(dp(5), height);
                    canvas.drawRoundRect(x, baseline - height, x + width, baseline, cap, cap, brush);
                    canvas.drawRect(x, baseline - cap / 2, x + width, baseline, brush);
                }
            };
            bar.setContentDescription(chartPeriod(bucket, grain)
                + (daily ? "" : ", pemasukan " + rupiah(bucket.income))
                + ", pengeluaran " + rupiah(bucket.expense));
            bar.setFocusable(true);
            bar.setOnClickListener(view -> {
                selected[0] = index;
                dashboardChartSelection[selectionIndex] = index;
                update.run();
            });
            updates.add(bar);
            bars.addView(bar, daily ? new LinearLayout.LayoutParams(dp(48), chartHeight) :
                new LinearLayout.LayoutParams(0, chartHeight, 1));
        }
        if (daily) {
            HorizontalScrollView strip = new HorizontalScrollView(this);
            strip.setTag(KEEP_HORIZONTAL_TOUCH);
            strip.setHorizontalScrollBarEnabled(true);
            strip.addView(bars, new HorizontalScrollView.LayoutParams(-2, -2));
            content.addView(strip);
            strip.post(() -> strip.scrollTo(dp(48) * selected[0], 0));
        }
        space(content, 8);
        content.addView(detail);
        update.run();
        if (animatePage) bars.post(() -> {
            if (!bars.isAttachedToWindow()) return;
            ValueAnimator animation = ValueAnimator.ofFloat(0f, 1f);
            animation.setDuration(240);
            animation.setInterpolator(Motion.ENTER);
            animation.addUpdateListener(frame -> {
                growth[0] = (float) frame.getAnimatedValue();
                for (View bar : updates) bar.invalidate();
            });
            animation.start();
        });
    }

    private long cashflowAxisStep(long maximum) {
        double raw = maximum / 4.0;
        double magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
        for (double step : new double[]{1, 2, 2.5, 5, 10}) {
            if (step * magnitude >= raw) return (long) Math.ceil(step * magnitude);
        }
        return Math.max(1, (long) Math.ceil(raw));
    }

    private String cashflowAxisLabel(long value) {
        NumberFormat number = NumberFormat.getNumberInstance(ID);
        number.setMaximumFractionDigits(1);
        if (value >= 1_000_000_000) return number.format(value / 1_000_000_000.0) + " M";
        if (value >= 1_000_000) return number.format(value / 1_000_000.0) + " jt";
        if (value >= 1_000) return number.format(value / 1_000.0) + " rb";
        return Long.toString(value);
    }

    private String csv(String value) {
        // Protect spreadsheet users when descriptions start with a formula marker.
        if (value.trim().matches("(?s)^[=+@-].*")) value = "'" + value;
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }

    private void shareEntries(List<JSONObject> entries, String subject) {
        StringBuilder output = new StringBuilder("Tanggal,Judul,Jenis,Kategori,Dompet,Tujuan,Jumlah,Gram,Catatan\n");
        for (JSONObject entry : entries) {
            output.append(csv(entry.optString("date"))).append(',').append(csv(entry.optString("title")))
                .append(',').append(csv(entry.optString("type"))).append(',').append(csv(entry.optString("category")))
                .append(',').append(csv(data.walletName(entry.optString("walletId"))))
                .append(',').append(csv("transfer".equals(entry.optString("type"))
                    ? data.walletName(entry.optString("targetWalletId")) : ""))
                .append(',').append(entry.optLong("amount")).append(',')
                .append(entry.optString("investmentGrams")).append(',').append(csv(entry.optString("note"))).append('\n');
        }
        Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_SUBJECT, subject)
            .putExtra(Intent.EXTRA_TEXT, output.toString());
        startActivity(Intent.createChooser(share, "Bagikan laporan"));
    }

    private void printDashboard() {
        String[] dates = data.monthRange(period);
        ReportRange report = new ReportRange(dates[0], dates[1], data.transactionHistory());
        long wealth = 0;
        for (JSONObject wallet : data.rows("wallets")) wealth += walletMarketValue(wallet);
        printSummary(monthLabel(period), report, goldQuote == null && hasGoldWallet() ? null : wealth);
    }

    private void printSummary(String title, ReportRange report, Long wealth) {
        android.print.PrintManager printer = (android.print.PrintManager) getSystemService(PRINT_SERVICE);
        if (printer == null) { notice("Layanan cetak Android belum tersedia."); return; }
        printer.print("FinTrack · " + title, new android.print.PrintDocumentAdapter() {
            android.print.PrintAttributes settings;
            int rowsPerPage, pageCount;
            @Override public void onLayout(android.print.PrintAttributes old, android.print.PrintAttributes next,
                android.os.CancellationSignal cancel, LayoutResultCallback callback, Bundle extras) {
                settings = next;
                android.print.pdf.PrintedPdfDocument layout = new android.print.pdf.PrintedPdfDocument(MainActivity.this, next);
                try {
                    rowsPerPage = Math.max(1, (layout.getPageContentRect().height() - 100) / 20);
                    pageCount = 1 + (report.entries.size() + rowsPerPage - 1) / rowsPerPage;
                } finally { layout.close(); }
                if (cancel.isCanceled()) callback.onLayoutCancelled();
                else callback.onLayoutFinished(new android.print.PrintDocumentInfo.Builder("FinTrack.pdf").setPageCount(pageCount)
                    .setContentType(android.print.PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), !next.equals(old));
            }

            @Override public void onWrite(android.print.PageRange[] pages, android.os.ParcelFileDescriptor target,
                android.os.CancellationSignal cancel, WriteResultCallback callback) {
                if (cancel.isCanceled()) { callback.onWriteCancelled(); return; }
                android.print.pdf.PrintedPdfDocument pdf = new android.print.pdf.PrintedPdfDocument(MainActivity.this, settings);
                try (java.io.FileOutputStream out = new java.io.FileOutputStream(target.getFileDescriptor())) {
                    List<android.print.PageRange> printed = new ArrayList<>();
                    for (int index = 0; index < pageCount; index++) {
                        if (cancel.isCanceled()) { callback.onWriteCancelled(); return; }
                        boolean requested = false;
                        for (android.print.PageRange range : pages) {
                            if (index >= range.getStart() && index <= range.getEnd()) requested = true;
                        }
                        if (!requested) continue;
                        android.graphics.pdf.PdfDocument.Page page = pdf.startPage(index);
                        Canvas canvas = page.getCanvas();
                        android.graphics.Rect bounds = page.getInfo().getContentRect();
                        FinancePdf document = new FinancePdf(canvas, bounds.width(), bounds.height(), headingFont, bodyFont);
                        if (index == 0) document.overview(title, report, wealth, MainActivity.this::rupiah);
                        else {
                            document.ledgerHeader(title, index + 1, pageCount);
                            int start = (index - 1) * rowsPerPage;
                            int limit = Math.min(report.entries.size(), start + rowsPerPage);
                            for (int row = start; row < limit; row++) {
                                JSONObject entry = report.entries.get(row);
                                document.transaction(row - start, displayDate(entry.optString("date")),
                                    entry.optString("title"), entryAmount(entry));
                            }
                        }
                        pdf.finishPage(page);
                        printed.add(new android.print.PageRange(index, index));
                    }
                    if (cancel.isCanceled()) { callback.onWriteCancelled(); return; }
                    pdf.writeTo(out);
                    callback.onWriteFinished(printed.toArray(new android.print.PageRange[0]));
                } catch (IOException failure) { callback.onWriteFailed("PDF belum bisa disimpan."); }
                finally { pdf.close(); }
            }
        }, new android.print.PrintAttributes.Builder().setMediaSize(android.print.PrintAttributes.MediaSize.ISO_A4).build());
    }

    private void settings(LinearLayout page) {
        heading(page, "Preferensi", "Pengaturan", "Sesuaikan pengalaman FinTrack untuk kebutuhan Anda.");
        LinearLayout account = panel();
        lineItem(account, "Akun FinTrack Web", data.inAccount()
            ? accountResponse.optJSONObject("user").optString("email")
            : "Masuk dengan email dan kata sandi yang sama dengan web.", null, moss);
        space(account, 10);
        if (data.inAccount()) {
            account.addView(button("Muat ulang data akun", false, this::refreshWeb));
            space(account, 8);
            account.addView(button("Keluar dari akun", false, this::confirmExit));
        } else {
            account.addView(button("Masuk dengan akun web", true, this::loginDialog));
            space(account, 8);
            account.addView(googleButton("Lanjutkan dengan Google", () -> startGoogle(false, null)));
        }
        if (data.inAccount()) {
            space(account, 12);
            account.addView(text("Akun Terhubung", 15, ink, true));
            TextView linkedStatus = text("Memeriksa koneksi Google…", 13, muted, false);
            space(account, 5);
            account.addView(linkedStatus);
            webRequests.execute(() -> {
                try {
                    JSONObject methods = web.linkedAccounts();
                    runOnUiThread(() -> {
                        if (isFinishing() || isDestroyed() || linkedStatus.getParent() == null) return;
                        boolean connected = methods.optBoolean("googleLinked");
                        linkedStatus.setText(connected ? "Google terhubung" : "Google belum terhubung");
                        if (connected) {
                            if (methods.optBoolean("passwordEnabled")) {
                                space(account, 8);
                                account.addView(button("Lepaskan Akun Google", false, () -> unlinkGoogleDialog()));
                            }
                            else account.addView(text("Google adalah satu-satunya metode masuk, jadi hubungan tidak dapat dilepaskan.", 13, muted, false));
                        } else if (methods.optBoolean("passwordEnabled")) {
                            space(account, 8);
                            account.addView(button("Hubungkan Akun Google", false, () -> googlePasswordDialog()));
                        }
                        else account.addView(text("Tambahkan kata sandi FinTrack sebelum menghubungkan Google.", 13, muted, false));
                    });
                } catch (Exception failure) {
                    runOnUiThread(() -> { if (linkedStatus.getParent() != null) linkedStatus.setText("Status akun tidak dapat dimuat."); });
                }
            });
        }
        card(page, account);
        LinearLayout profile = panel();
        lineItem(profile, "Profil", "Nama yang ditampilkan pada dasbor", null, moss);
        space(profile, 12);
        profile.addView(text("Nama tampilan", 14, moss, true));
        EditText name = edit("Nama tampilan", data.name(), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        name.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(60)});
        profile.addView(name);
        space(profile, 9);
        profile.addView(button("Simpan perubahan", true, () -> {
            if (!required(name)) return;
            if (data.inAccount()) {
                JSONObject snapshot = accountResponse;
                String next = value(name);
                requestAccount(() -> web.rename(snapshot, next), false);
            } else saved(data.setting("name", value(name)));
        }));
        card(page, profile);

        LinearLayout photo = panel();
        LinearLayout photoRow = row();
        photoRow.setGravity(Gravity.TOP);
        LinearLayout info = column();
        info.addView(avatar(50), new LinearLayout.LayoutParams(dp(50), dp(50)));
        space(info, 8);
        info.addView(text("Foto profil", 18, ink, true));
        space(info, 4);
        info.addView(text("JPG, PNG, WebP hingga 10 MB. Foto dipotong persegi.", 12, muted, false));
        if (stackControls()) {
            photoRow.setOrientation(LinearLayout.VERTICAL);
            photoRow.addView(info);
            space(photoRow, 12);
        } else {
            weighted(photoRow, info);
            gap(photoRow, 10);
        }
        LinearLayout photoActions = column();
        TextView choose = button(avatarBitmap == null ? "Tambah foto" : "Ganti foto", false, this::choosePhoto);
        choose.setMinHeight(dp(52));
        photoActions.addView(choose);
        if (avatarBitmap != null) {
            space(photoActions, 6);
            TextView remove = button("Hapus foto", false, this::confirmRemovePhoto);
            remove.setTextColor(negative);
            photoActions.addView(remove);
            remove.setMinHeight(dp(52));
        }
        if (stackControls()) photoRow.addView(photoActions);
        else weighted(photoRow, photoActions);
        photo.addView(photoRow);
        card(page, photo);

        if (data.inAccount()) {
            LinearLayout security = panel();
            lineItem(security, "Keamanan akun", "Kelola kata sandi dan akses FinTrack Web.", null, moss);
            space(security, 8);
            security.addView(button("Ubah kata sandi", false, () -> manageAccount(false)));
            security.addView(secondaryAction("Hapus akun", true, () -> manageAccount(true)));
            card(page, security);
        }

        LinearLayout display = panel();
        lineItem(display, "Tampilan", "Pilih tema, animasi, dan gaya tombol.", null, moss);
        space(display, 8);
        settingSwitch(display, "Mode gelap", "Warna lebih redup untuk malam hari", "dark", data.dark());
        settingSwitch(display, "Animasi angka minimal", "Tampilkan angka langsung tanpa efek acak",
            "minimalMotion", data.minimalMotion());
        settingSwitch(display, "Animasi glass", "Gerakkan sorotan dock dan efek tekan tombol.",
            "glassMotion", data.glassMotion());
        display.addView(text("Gaya Liquid Button", 14, ink, true));
        android.widget.RadioGroup styles = new android.widget.RadioGroup(this);
        styles.setOrientation(LinearLayout.VERTICAL);
        String[] labels = {"Transparent Liquid Button", "Surface Liquid Button"};
        for (String label : labels) {
            android.widget.RadioButton option = new android.widget.RadioButton(this);
            option.setId(View.generateViewId());
            option.setText(label);
            option.setTextColor(ink);
            option.setTypeface(bodyFont);
            option.setMinHeight(dp(48));
            option.setContentDescription(label);
            option.setButtonTintList(new android.content.res.ColorStateList(
                new int[][] {new int[] {android.R.attr.state_checked}, new int[] {}},
                new int[] {moss, muted}));
            styles.addView(option);
        }
        int selectedStyle = styles.getChildAt(data.surfaceButtons() ? 1 : 0).getId();
        styles.check(selectedStyle);
        styles.setOnCheckedChangeListener((group, checked) -> {
            if (checked == selectedStyle) return;
            if (!data.setting("surfaceButtons", checked == styles.getChildAt(1).getId())) {
                styles.check(selectedStyle);
                notice("Gaya tombol belum tersimpan. Coba lagi.");
                return;
            }
            render();
        });
        display.addView(styles);
        card(page, display);

        LinearLayout surfaces = panel();
        lineItem(surfaces, "Widget & notifikasi", "Nominal notifikasi disembunyikan di layar terkunci.", null, moss);
        space(surfaces, 8);
        surfaceSwitch(surfaces, "Tampilkan nominal widget", "Tampilkan rupiah di layar utama.",
            FinanceWidget.SHOW_AMOUNTS);
        surfaceSwitch(surfaces, "Pengingat tagihan", "Ingatkan pada hari jatuh tempo mulai pukul 09.00.",
            FinanceWidget.BILLS);
        surfaceSwitch(surfaces, "Peringatan anggaran", "Beri tahu saat penggunaan pertama kali mencapai 80% atau 100%.",
            FinanceWidget.BUDGET);
        card(page, surfaces);

        LinearLayout privacy = panel();
        lineItem(privacy, "Data & Privasi", data.inAccount() ? "Data tersimpan di akun FinTrack Web."
            : "Data lokal tersimpan di perangkat ini.", null, moss);
        space(privacy, 8);
        privacy.addView(button("Ekspor semua transaksi", false, () -> saveReportFile(data.rows("entries"), "FinTrack-semua-transaksi", false)));
        privacy.addView(secondaryAction("Keluar", false, this::confirmExit));
        card(page, privacy);

        LinearLayout backup = panel();
        lineItem(backup, "Backup & Pemulihan", "Cadangkan atau pulihkan data keuangan.", null, moss);
        space(backup, 8);
        backup.addView(button("Unduh cadangan", false, () -> saveBackup(null)));
        space(backup, 6);
        backup.addView(button("Pilih file cadangan", false, this::chooseBackup));
        card(page, backup);
        settingsCategories(page);
        settingsVersion(page);

        if (data.inAccount()) return;
        LinearLayout local = panel();
        lineItem(local, "Data contoh", "Simpan perubahan di Android ini. Gunakan data contoh selama beta.", null, moss);
        space(local, 10);
        local.addView(button("Pulihkan data contoh", false, () -> confirmSheet("Pulihkan data contoh?",
            "Perubahan dalam beta di perangkat ini akan dihapus.", "Pulihkan", true, () -> {
                if (!data.reset()) { notice("Data tidak dapat dipulihkan."); return false; }
                period = data.period();
                avatarBitmap = Pictures.avatar(data.photo());
                query = "";
                filter = 0;
                render();
                return true;
            })));
        card(page, local);
    }

    private android.widget.Switch preferenceSwitch(LinearLayout box, String title, String detail, boolean checked) {
        LinearLayout controls = row();
        LinearLayout copy = column();
        copy.addView(text(title, 14, ink, true));
        space(copy, 4);
        copy.addView(text(detail, 12, muted, false));
        weighted(controls, copy);
        android.widget.Switch toggle = new android.widget.Switch(this);
        toggle.setChecked(checked);
        toggle.setMinimumHeight(dp(48));
        toggle.setContentDescription(title);
        android.content.res.ColorStateList switchColors = new android.content.res.ColorStateList(
            new int[][] {new int[] {android.R.attr.state_checked}, new int[] {}},
            new int[] {moss, muted});
        toggle.setThumbTintList(switchColors);
        toggle.setTrackTintList(new ColorStateList(
            new int[][] {{android.R.attr.state_checked}, {}},
            new int[] {(moss & 0xFFFFFF) | 0x55000000, line}));
        toggle.setMinWidth(dp(48));
        controls.addView(toggle);
        box.addView(controls);
        return toggle;
    }

    private void settingSwitch(LinearLayout box, String title, String detail, String key, boolean checked) {
        android.widget.Switch toggle = preferenceSwitch(box, title, detail, checked);
        toggle.setOnClickListener(view -> {
            boolean animate = Motion.enabled(this);
            if (!data.setting(key, toggle.isChecked())) {
                toggle.setChecked(checked);
                if (!animate) toggle.jumpDrawablesToCurrentState();
                notice("Preferensi belum tersimpan. Coba lagi.");
                return;
            }
            if (!animate) {
                toggle.jumpDrawablesToCurrentState();
                render();
                return;
            }
            toggle.setClickable(false);
            toggle.postDelayed(() -> {
                if (!isFinishing() && !isDestroyed() && toggle.isAttachedToWindow()) render();
            }, 220);
        });
    }

    private void surfaceSwitch(LinearLayout box, String title, String detail, String key) {
        boolean isAlert = !FinanceWidget.SHOW_AMOUNTS.equals(key);
        android.widget.Switch toggle = preferenceSwitch(box, title, detail, FinanceWidget.prefs(this).getBoolean(key, false));
        toggle.setOnClickListener(view -> {
            boolean enabled = toggle.isChecked();
            if (enabled && isAlert && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                toggle.setChecked(false);
                pendingAlert = key;
                requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION);
                return;
            }
            if (enabled && isAlert && !getSystemService(android.app.NotificationManager.class).areNotificationsEnabled()) {
                toggle.setChecked(false);
                notice("Izinkan notifikasi FinTrack di pengaturan Android.");
                return;
            }
            if (!saveSurfacePreference(key, enabled)) toggle.setChecked(!enabled);
            if (!Motion.enabled(this)) toggle.jumpDrawablesToCurrentState();
        });
    }

    private boolean saveSurfacePreference(String key, boolean enabled) {
        if (!FinanceWidget.prefs(this).edit().putBoolean(key, enabled).commit()) {
            notice("Preferensi belum tersimpan. Coba lagi.");
            return false;
        }
        if (!enabled && !FinanceWidget.SHOW_AMOUNTS.equals(key)) FinanceWidget.cancelAlerts(this, key);
        refreshFinanceSurfaces();
        return true;
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request != NOTIFICATION_PERMISSION || pendingAlert == null) return;
        String key = pendingAlert;
        pendingAlert = null;
        if (results.length > 0 && results[0] == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            if (saveSurfacePreference(key, true) && entered) render();
        } else notice("Notifikasi belum diizinkan. Fitur lain tetap tersedia.");
    }

    private void manageAccount(boolean delete) {
        if (!data.inAccount() || webBusy) { notice("Tunggu proses akun selesai."); return; }
        JSONObject snapshot = accountResponse;
        webBusy = true;
        webRequests.execute(() -> {
            try {
                boolean hasPassword = web.security(snapshot).getBoolean("hasPassword");
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    if (accountResponse != snapshot) return;
                    if (delete) deleteAccountForm(snapshot, hasPassword);
                    else if (hasPassword) passwordForm(snapshot);
                    else notice("Akun ini menggunakan Google untuk masuk.");
                });
            } catch (Exception failure) {
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    notice("Pengaturan keamanan belum dapat dimuat. Coba lagi.");
                });
            }
        });
    }

    private void passwordForm(JSONObject snapshot) {
        Form form = new Form();
        int passwordInput = InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD;
        EditText current = form.field("Kata sandi saat ini", "", passwordInput);
        EditText next = form.field("Kata sandi baru", "", passwordInput);
        EditText confirmation = form.field("Ulangi kata sandi baru", "", passwordInput);
        form.show("Ubah kata sandi", "Simpan kata sandi", () -> {
            if (webBusy || accountResponse != snapshot) return false;
            String currentValue = current.getText().toString();
            String nextValue = next.getText().toString();
            if (!validPassword(currentValue, 1)) { current.setError("Isi kata sandi akun saat ini."); return false; }
            if (!validPassword(nextValue, 8)) { next.setError("Gunakan minimal 8 karakter dan maksimal 72 byte."); return false; }
            if (!nextValue.equals(confirmation.getText().toString())) { confirmation.setError("Kata sandi baru belum sama."); return false; }
            form.enableSubmit(false);
            requestAccount(() -> web.changePassword(snapshot, currentValue, nextValue), false, form,
                () -> notice("Kata sandi diperbarui."));
            return false;
        });
    }

    private boolean validPassword(String value, int minimum) {
        return value.length() >= minimum && value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= 72;
    }

    private void deleteAccountForm(JSONObject snapshot, boolean hasPassword) {
        Form form = new Form();
        form.fields.addView(text("Data keuangan dan akun FinTrack Web akan dihapus permanen. Unduh backup jika perlu.", 14, negative, true));
        EditText password = hasPassword ? form.field("Kata sandi saat ini", "",
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD) : null;
        EditText confirmation = form.field("Ketik HAPUS untuk mengonfirmasi", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
        form.showSheet("Hapus akun permanen?", "Hapus akun", true, () -> {
            if (webBusy || accountResponse != snapshot) return false;
            if (!"HAPUS".equals(value(confirmation))) { confirmation.setError("Ketik HAPUS."); return false; }
            String secret = password == null ? null : password.getText().toString();
            if (secret != null && !validPassword(secret, 1)) { password.setError("Isi kata sandi akun saat ini."); return false; }
            webBusy = true;
            form.enableSubmit(false);
            webRequests.execute(() -> {
                try {
                    web.deleteAccount(snapshot, secret);
                    runOnUiThread(() -> {
                        if (isDestroyed() || isFinishing()) return;
                        webBusy = false;
                        form.dialog.dismiss();
                        closeAccountView();
                        notice("Akun FinTrack Web telah dihapus.");
                    });
                } catch (Exception error) {
                    runOnUiThread(() -> {
                        if (isDestroyed() || isFinishing()) return;
                        webBusy = false;
                        form.enableSubmit(true);
                        notice(error instanceof WebAccount.RequestError ? error.getMessage() : "Akun belum bisa dihapus. Coba lagi.");
                    });
                }
            });
            return false;
        });
    }

    private void settingsCategories(LinearLayout page) {
        LinearLayout panel = panel();
        lineItem(panel, "Kategori", "Kategori khusus untuk pencatatan Anda", null, moss);
        List<String> values = categories();
        for (int i = 0; i < values.size(); i += 2) {
            LinearLayout pair = row();
            for (int j = i; j < Math.min(i + 2, values.size()); j++) {
                String category = values.get(j);
                TextView tag = text("●  " + category, 12, categoryColor(category), true);
                tag.setPadding(dp(4), dp(6), dp(5), dp(6));
                if (isBuiltinCategory(category)) weighted(pair, tag);
                else {
                    LinearLayout customCategory = column();
                    customCategory.addView(tag);
                    TextView delete = secondaryAction("Hapus", true, () -> confirmRemoveCategory(category));
                    delete.setContentDescription("Hapus kategori " + category);
                    customCategory.addView(delete);
                    weighted(pair, customCategory);
                }
            }
            panel.addView(pair);
        }
        EditText custom = edit("Nama kategori", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        custom.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(40)});
        panel.addView(custom);
        space(panel, 7);
        panel.addView(button("Tambah kategori", false, () -> {
            if (!required(custom)) return;
            String name = value(custom);
            for (String category : categories()) {
                if (category.equalsIgnoreCase(name)) { custom.setError("Kategori sudah ada."); return; }
            }
            String month = new SimpleDateFormat("yyyy-MM", Locale.ROOT).format(new Date());
            confirmSheet("Tambah kategori?",
                "Kategori baru dibuat bersama anggaran Rp 1.000.000 untuk bulan ini. Batasnya bisa diubah di tab Anggaran.",
                "Tambah", false, () -> {
                    changeRecord("budgets", UUID.randomUUID().toString(),
                        record("category", name, "limit", 1_000_000, "period", month));
                    return true;
                });
        }));
        card(page, panel);
    }

    private void settingsVersion(LinearLayout page) {
        LinearLayout version = panel();
        lineItem(version, "Versi aplikasi", "FinTrack Android Native", null, moss);
        try {
            android.content.pm.PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            long code = android.os.Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
            version.addView(text(info.versionName, 16, ink, true));
            space(version, 8);
            TextView status = text("", 13, muted, false);
            status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            status.setVisibility(View.GONE);
            TextView check = button("Cek pembaruan", false, () -> { });
            TextView release = button("Update APK", true, () -> { });
            release.setVisibility(View.GONE);
            check.setOnClickListener(view -> {
                check.setEnabled(false);
                release.setVisibility(View.GONE);
                status.setVisibility(View.VISIBLE);
                status.setText("Memeriksa pembaruan…");
                marketRequests.execute(() -> {
                    AndroidUpdate available = null;
                    String message;
                    try {
                        AndroidUpdate channel = AndroidUpdate.check(getPackageName(), installedSigner());
                        if (channel == null) message = "Metadata pembaruan resmi belum tersedia.";
                        else if (!channel.isNewerThan(code)) message = channel.versionCode == code
                            ? "Versi ini sudah terbaru." : "Versi terpasang lebih baru dari rilis resmi yang terdeteksi.";
                        else {
                            available = channel;
                            message = "Terpasang " + info.versionName + " · Tersedia " + channel.versionName;
                        }
                    } catch (Exception failed) {
                        message = "Pembaruan belum bisa diperiksa. Periksa koneksi lalu coba lagi.";
                    }
                    AndroidUpdate result = available;
                    String detail = message;
                    runOnUiThread(() -> {
                        if (isFinishing() || isDestroyed() || !version.isAttachedToWindow()) return;
                        status.setText(detail);
                        check.setEnabled(true);
                        if (result == null) return;
                        release.setOnClickListener(tap -> {
                            try {
                                startActivity(new Intent(Intent.ACTION_VIEW, android.net.Uri.parse(result.releasePage.toString())));
                            } catch (android.content.ActivityNotFoundException missing) {
                                notice("Browser belum tersedia.");
                            }
                        });
                        release.setVisibility(View.VISIBLE);
                    });
                });
            });
            version.addView(check);
            space(version, 8);
            version.addView(status);
            version.addView(release);
        } catch (android.content.pm.PackageManager.NameNotFoundException missing) {
            version.addView(text("Informasi versi belum tersedia.", 13, muted, false));
        }
        card(page, version);
    }

    @SuppressWarnings("deprecation")
    private String installedSigner() throws Exception {
        android.content.pm.PackageManager manager = getPackageManager();
        android.content.pm.Signature[] signers;
        if (android.os.Build.VERSION.SDK_INT >= 28) {
            android.content.pm.SigningInfo info = manager.getPackageInfo(getPackageName(),
                android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES).signingInfo;
            signers = info == null ? null : info.getApkContentsSigners();
        } else {
            signers = manager.getPackageInfo(getPackageName(), android.content.pm.PackageManager.GET_SIGNATURES).signatures;
        }
        if (signers == null || signers.length != 1) throw new IOException("Tanda tangan APK belum didukung.");
        byte[] digest = java.security.MessageDigest.getInstance("SHA-256").digest(signers[0].toByteArray());
        StringBuilder result = new StringBuilder(64);
        for (byte value : digest) result.append(String.format(Locale.ROOT, "%02x", value & 255));
        return result.toString();
    }

    private boolean isBuiltinCategory(String category) {
        for (String builtin : BUILTIN_CATEGORIES) if (builtin.equalsIgnoreCase(category)) return true;
        return false;
    }

    private String categoryUse(String category) {
        try { return data.categoryUse(category); }
        catch (org.json.JSONException invalid) { return "data yang belum dapat diperiksa"; }
    }

    private void confirmRemoveCategory(String category) {
        String use = categoryUse(category);
        if (!use.isEmpty()) {
            notice("Kategori “" + category + "” masih digunakan oleh " + use + ".");
            return;
        }
        int budgets = 0;
        for (JSONObject budget : data.rows("budgets")) if (category.equalsIgnoreCase(budget.optString("category"))) budgets++;
        confirmSheet("Hapus kategori “" + category + "”?",
            budgets == 0 ? "Kategori ini akan dihapus." : "Kategori dan " + budgets + " anggaran terkait akan dihapus.",
            "Hapus kategori", true, () -> {
                if (webBusy) {
                    notice("Tunggu proses akun selesai.");
                    return false;
                }
                Runnable removed = () -> {
                    if (category.equalsIgnoreCase(categoryFilter)) categoryFilter = "";
                    notice("Kategori dihapus.");
                };
                if (data.inAccount()) {
                    JSONObject snapshot = accountResponse;
                    requestAccount(() -> web.removeCategory(snapshot, category), false, null, removed);
                    return true;
                }
                if (!data.removeCategory(category)) {
                    notice("Kategori belum dapat dihapus.");
                    return false;
                }
                removed.run();
                render();
                return true;
            });
    }

    private void chooseBackup() {
        if (webBusy) { notice("Tunggu proses yang sedang berjalan."); return; }
        Intent choose = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
        try { startActivityForResult(choose, OPEN_BACKUP); }
        catch (android.content.ActivityNotFoundException missing) { notice("Pemilih file belum tersedia."); }
    }

    private void saveBackup(FinanceBackup restore) {
        if (webBusy) { notice("Tunggu proses yang sedang berjalan."); return; }
        try {
            JSONObject context = accountResponse;
            JSONObject snapshot = context == null ? data.localSnapshot() : context.getJSONObject("data");
            byte[] payload = FinanceBackup.create(snapshot, data.dark());
            pendingBackup = new BackupExport(payload, restore, context);
            String date = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());
            String prefix = restore == null ? "fintrack-backup-" : "fintrack-backup-sebelum-restore-";
            Intent target = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json").putExtra(Intent.EXTRA_TITLE, prefix + date + ".json");
            startActivityForResult(target, SAVE_BACKUP);
        } catch (IOException | org.json.JSONException | android.content.ActivityNotFoundException failure) {
            pendingBackup = null;
            notice("Cadangan tidak bisa dibuat.");
        }
    }

    private void inspectBackup(android.net.Uri uri) {
        if (webBusy) return;
        JSONObject context = accountResponse;
        webBusy = true;
        webRequests.execute(() -> {
            try (java.io.InputStream input = getContentResolver().openInputStream(uri)) {
                FinanceBackup backup = FinanceBackup.read(input);
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    if (context != accountResponse) return;
                    if (backup.localOnly && context != null) {
                        notice("Cadangan ini hanya dapat dipulihkan dalam mode lokal Android.");
                        return;
                    }
                    String counts = backup.data.optJSONArray("wallets").length() + " dompet · "
                        + backup.data.optJSONArray("entries").length() + " transaksi · "
                        + backup.data.optJSONArray("budgets").length() + " anggaran · "
                        + backup.data.optJSONArray("recurring").length() + " jadwal";
                    confirmSheet("Pulihkan cadangan?", counts + "\nData keuangan "
                        + (data.inAccount() ? "akun web" : "lokal")
                        + " akan diganti. Simpan salinan data saat ini sebelum melanjutkan.",
                        "Simpan cadangan & pulihkan", true, () -> {
                            saveBackup(backup);
                            return true;
                        });
                });
            } catch (IOException | org.json.JSONException | SecurityException failure) {
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    notice("File backup tidak valid atau melebihi 10 MB.");
                });
            }
        });
    }

    private void writeBackup(android.net.Uri uri, BackupExport pending) {
        if (webBusy || pending.account != accountResponse) return;
        webBusy = true;
        webRequests.execute(() -> {
            try (java.io.OutputStream output = getContentResolver().openOutputStream(uri)) {
                if (output == null) throw new IOException("Lokasi tidak tersedia");
                output.write(pending.payload);
            } catch (IOException | SecurityException failure) {
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    notice("Cadangan tidak bisa disimpan. Data belum dipulihkan.");
                });
                return;
            }
            runOnUiThread(() -> {
                if (isDestroyed() || isFinishing()) return;
                webBusy = false;
                if (pending.restore == null) { notice("Cadangan tersimpan."); return; }
                if (pending.account != accountResponse) { notice("Akun berubah. Pilih ulang file backup."); return; }
                if (pending.account != null) {
                    requestAccount(() -> web.restore(pending.account, pending.restore.data), false, null,
                        () -> { data.setting("dark", pending.restore.dark); notice("Cadangan dipulihkan."); });
                    return;
                }
                try {
                    if (saved(data.restore(pending.restore))) notice("Cadangan dipulihkan.");
                } catch (org.json.JSONException failure) { notice("Data tidak dapat dipulihkan."); }
            });
        });
    }

    private void loginDialog() {
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return; }
        Form form = new Form();
        EditText email = form.field("Email", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        EditText password = form.field("Kata sandi", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        TextView forgot = button("Lupa kata sandi?", false, () -> startPasswordReset(email, form));
        forgot.setGravity(Gravity.CENTER_HORIZONTAL);
        LinearLayout.LayoutParams forgotParams = new LinearLayout.LayoutParams(-1, -2);
        forgotParams.topMargin = dp(8);
        form.fields.addView(forgot, forgotParams);
        form.showDialog("Masuk ke FinTrack Web", "Masuk", () -> startLogin(email, password));
    }

    private void startPasswordReset(EditText sourceEmail, Form loginForm) {
        String address = value(sourceEmail);
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return; }
        if (loginForm != null && loginForm.dialog != null && loginForm.dialog.isShowing()) loginForm.dialog.dismiss();
        long generation = ++passwordResetGeneration;
        WebAccount resetAccount = new WebAccount();
        Form form = new Form();
        passwordResetForm = form;
        EditText resetEmail = form.field("Email", address, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
        form.fields.addView(text("Kami akan mengirim kode verifikasi 6 digit ke email ini. Kode berlaku 4 menit.", 14, muted, false));
        form.showSheet("Atur ulang kata sandi", "Kirim kode", () -> {
            String submittedAddress = value(resetEmail);
            if (!PasswordResetPolicy.validEmail(submittedAddress)) {
                resetEmail.setError("Masukkan email yang valid.");
                return false;
            }
            if (webBusy) { notice("Permintaan akun sedang berjalan."); return false; }
            webBusy = true;
            form.enableSubmit(false);
            resetEmail.setEnabled(false);
            webRequests.execute(() -> {
                Exception failure = null;
                try { resetAccount.requestPasswordReset(submittedAddress); } catch (Exception error) { failure = error; }
                Exception result = failure;
                runOnUiThread(() -> {
                    webBusy = false;
                    if (!passwordResetCurrent(form, generation)) return;
                    if (result != null) {
                        form.enableSubmit(true);
                        resetEmail.setEnabled(true);
                        notice(accountFailure(result));
                        return;
                    }
                    form.preserveResetFlow = true;
                    form.dialog.dismiss();
                    showPasswordResetOtp(resetAccount, submittedAddress, generation);
                });
            });
            return false;
        });
        observePasswordReset(form, generation);
    }

    private void showPasswordResetOtp(WebAccount resetAccount, String address, long generation) {
        Form form = new Form();
        passwordResetForm = form;
        EditText otp = form.field("Kode OTP", "", InputType.TYPE_CLASS_NUMBER);
        otp.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(6)});
        otp.setKeyListener(android.text.method.DigitsKeyListener.getInstance("0123456789"));
        TextView countdown = text("Kode berlaku 04:00", 13, muted, false);
        LinearLayout.LayoutParams timerParams = new LinearLayout.LayoutParams(-1, -2);
        timerParams.topMargin = dp(8);
        form.fields.addView(countdown, timerParams);
        TextView resend = button("Kirim ulang kode (60 dtk)", false, () -> {});
        resend.setEnabled(false);
        form.fields.addView(resend);
        final long[] validUntil = {android.os.SystemClock.elapsedRealtime() + 240_000L};
        final long[] resendAt = {android.os.SystemClock.elapsedRealtime() + 60_000L};
        final Runnable[] ticker = new Runnable[1];
        ticker[0] = () -> {
            if (!passwordResetCurrent(form, generation) || !form.dialog.isShowing()) return;
            long now = android.os.SystemClock.elapsedRealtime();
            long left = Math.max(0, validUntil[0] - now);
            countdown.setText("Kode berlaku " + String.format(Locale.ROOT, "%02d:%02d", left / 60_000, (left % 60_000) / 1000));
            long wait = Math.max(0, resendAt[0] - now);
            resend.setEnabled(wait == 0 && !webBusy);
            resend.setText(wait == 0 ? "Kirim ulang kode" : "Kirim ulang kode (" + ((wait + 999) / 1000) + " dtk)");
            passwordResetHandler.postDelayed(ticker[0], 1000);
        };
        passwordResetHandler.post(ticker[0]);
        resend.setOnClickListener(view -> {
            if (android.os.SystemClock.elapsedRealtime() < resendAt[0] || webBusy) return;
            webBusy = true;
            resend.setEnabled(false);
            webRequests.execute(() -> {
                Exception failure = null;
                try { resetAccount.requestPasswordReset(address); } catch (Exception error) { failure = error; }
                Exception result = failure;
                runOnUiThread(() -> {
                    webBusy = false;
                    if (!passwordResetCurrent(form, generation) || !form.dialog.isShowing()) return;
                    if (result != null) { notice(accountFailure(result)); return; }
                    long now = android.os.SystemClock.elapsedRealtime();
                    validUntil[0] = now + 240_000L;
                    resendAt[0] = now + 60_000L;
                    otp.setText("");
                    notice("Jika email terdaftar, kode baru telah dikirim.");
                });
            });
        });
        form.showSheet("Verifikasi email", "Verifikasi", () -> {
            String code = value(otp);
            if (!PasswordResetPolicy.validOtp(code)) { otp.setError("Masukkan kode 6 digit."); return false; }
            if (android.os.SystemClock.elapsedRealtime() >= validUntil[0]) { otp.setError("Kode kedaluwarsa. Kirim ulang kode."); return false; }
            if (webBusy) return false;
            webBusy = true;
            form.enableSubmit(false);
            webRequests.execute(() -> {
                String token = null;
                Exception failure = null;
                try { token = resetAccount.verifyPasswordReset(address, code).getString("token"); }
                catch (Exception error) { failure = error; }
                String resultToken = token;
                Exception result = failure;
                runOnUiThread(() -> {
                    webBusy = false;
                    if (!passwordResetCurrent(form, generation) || !form.dialog.isShowing()) return;
                    if (result != null || resultToken == null || resultToken.isEmpty()) {
                        form.enableSubmit(true);
                        otp.setError("Kode salah atau kedaluwarsa. Periksa kode dan coba lagi.");
                        if (result instanceof WebAccount.RequestError && ((WebAccount.RequestError) result).status == 429) notice(accountFailure(result));
                        return;
                    }
                    passwordResetHandler.removeCallbacks(ticker[0]);
                    form.preserveResetFlow = true;
                    form.dialog.dismiss();
                    showPasswordResetNewPassword(resetAccount, address, resultToken, generation);
                });
            });
            return false;
        });
        observePasswordReset(form, generation);
    }

    private void showPasswordResetNewPassword(WebAccount resetAccount, String address, String token, long generation) {
        Form form = new Form();
        passwordResetForm = form;
        EditText password = form.field("Kata sandi baru", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        EditText confirmation = form.field("Konfirmasi kata sandi", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        form.showSheet("Buat kata sandi baru", "Simpan kata sandi", () -> {
            String next = password.getText().toString();
            if (!PasswordResetPolicy.validPassword(next)) { password.setError("Gunakan minimal 8 karakter dan maksimal 72 byte."); return false; }
            if (!PasswordResetPolicy.passwordsMatch(next, confirmation.getText().toString())) { confirmation.setError("Konfirmasi kata sandi belum cocok."); return false; }
            if (webBusy) return false;
            webBusy = true;
            form.enableSubmit(false);
            webRequests.execute(() -> {
                Exception failure = null;
                try { resetAccount.resetPassword(address, token, next); } catch (Exception error) { failure = error; }
                Exception result = failure;
                runOnUiThread(() -> {
                    webBusy = false;
                    if (!passwordResetCurrent(form, generation) || !form.dialog.isShowing()) return;
                    if (result != null) {
                        form.enableSubmit(true);
                        notice(accountFailure(result));
                        return;
                    }
                    password.getText().clear();
                    confirmation.getText().clear();
                    passwordResetGeneration++;
                    passwordResetForm = null;
                    form.dialog.dismiss();
                    notice("Kata sandi berhasil diperbarui. Silakan masuk kembali.");
                });
            });
            return false;
        });
        observePasswordReset(form, generation);
        Runnable invalidate = form.onDismiss;
        form.onDismiss = () -> {
            password.getText().clear();
            confirmation.getText().clear();
            invalidate.run();
        };
    }

    private void observePasswordReset(Form form, long generation) {
        form.onDismiss = () -> {
            if (!form.preserveResetFlow && passwordResetForm == form && passwordResetGeneration == generation) {
                passwordResetGeneration++;
                passwordResetForm = null;
            }
        };
    }

    private boolean passwordResetCurrent(Form form, long generation) {
        return !isFinishing() && !isDestroyed() && passwordResetGeneration == generation && passwordResetForm == form;
    }

    private String accountFailure(Exception error) {
        return error instanceof WebAccount.RequestError ? error.getMessage()
            : "Tidak dapat menghubungi layanan akun. Periksa koneksi lalu coba lagi.";
    }

    private boolean startLogin(EditText email, EditText password) {
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return false; }
        String address = value(email);
        String secret = password.getText().toString();
        if (!android.util.Patterns.EMAIL_ADDRESS.matcher(address).matches() || address.length() > 255) {
            email.setError("Masukkan email yang valid.");
            return false;
        }
        if (secret.isEmpty() || secret.length() > 128) {
            password.setError("Masukkan kata sandi akun web.");
            return false;
        }
        password.getText().clear();
        android.view.inputmethod.InputMethodManager keyboard =
            (android.view.inputmethod.InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
        if (keyboard != null) keyboard.hideSoftInputFromWindow(password.getWindowToken(), 0);
        requestAccount(() -> {
            try { return web.login(address, secret); }
            catch (WebAccount.RequestError error) {
                if (error.status == 401) runOnUiThread(() -> {
                    if (password.isAttachedToWindow()) {
                        password.setError("Email atau kata sandi salah.");
                        if (motionEnabled) Motion.shake(password, dp(1));
                    }
                });
                throw error;
            }
        }, true);
        return true;
    }

    private TextView googleButton(String label, Runnable action) {
        TextView button = button(label, false, action);
        button.setCompoundDrawablePadding(dp(10));
        button.setCompoundDrawablesWithIntrinsicBounds(getDrawable(R.drawable.google_mark), null, null, null);
        return button;
    }

    private void googlePasswordDialog() {
        Form form = new Form();
        EditText password = form.field("Kata sandi FinTrack", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        form.showDialog("Hubungkan Akun Google", "Lanjutkan", () -> {
            String secret = password.getText().toString();
            if (secret.isEmpty() || secret.length() > 128) { password.setError("Masukkan kata sandi akun FinTrack."); return false; }
            password.getText().clear();
            startGoogle(true, secret);
            return true;
        });
    }

    private void unlinkGoogleDialog() {
        Form form = new Form();
        EditText password = form.field("Kata sandi FinTrack", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        form.showDialog("Lepaskan Akun Google", "Lepaskan", () -> {
            String secret = password.getText().toString();
            if (secret.isEmpty() || secret.length() > 128) { password.setError("Konfirmasi dengan kata sandi Anda."); return false; }
            password.getText().clear();
            form.enableSubmit(false);
            webRequests.execute(() -> {
                try {
                    web.unlinkGoogle(secret);
                    runOnUiThread(() -> { form.dialog.dismiss(); notice("Akun Google dilepaskan."); render(); });
                } catch (Exception failure) {
                    runOnUiThread(() -> { form.enableSubmit(true); notice(failure instanceof WebAccount.RequestError
                        ? ((WebAccount.RequestError) failure).status == 403 ? "Kata sandi akun FinTrack tidak cocok."
                            : failure.getMessage()
                        : "Akun Google belum dapat dilepaskan. Periksa koneksi lalu coba lagi."); });
                }
            });
            return true;
        });
    }

    private void startGoogle(boolean link, String password) {
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return; }
        webBusy = true;
        notice(link ? "Menyiapkan penautan Google…" : "Menyiapkan masuk dengan Google…");
        webRequests.execute(() -> {
            try {
                JSONObject challenge = web.googleNonce(link ? "link" : "sign-in");
                String nonce = challenge.getString("nonce");
                String clientId = challenge.getString("serverClientId");
                runOnUiThread(() -> {
                    if (isFinishing() || isDestroyed()) { webBusy = false; return; }
                    launchGoogleCredential(link, password, nonce, clientId);
                });
            } catch (Exception failure) {
                runOnUiThread(() -> { webBusy = false; notice(failure instanceof WebAccount.RequestError
                    ? failure.getMessage() : "Google belum dapat disiapkan. Periksa koneksi lalu coba lagi."); });
            }
        });
    }

    private void launchGoogleCredential(boolean link, String password, String nonce, String clientId) {
        GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(clientId).setNonce(nonce).build();
        GetCredentialRequest request = new GetCredentialRequest.Builder().addCredentialOption(option).build();
        CancellationSignal cancellation = new CancellationSignal();
        googleCredentialCancellation = cancellation;
        CredentialManager.create(this).getCredentialAsync(this, request, cancellation, getMainExecutor(),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override public void onResult(GetCredentialResponse result) {
                    googleCredentialCancellation = null;
                    if (isFinishing() || isDestroyed() || cancellation.isCanceled()) { webBusy = false; return; }
                    try {
                        if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(result.getCredential().getType()))
                            throw new IllegalArgumentException("Unsupported credential");
                        String token = GoogleIdTokenCredential.createFrom(result.getCredential().getData()).getIdToken();
                        webRequests.execute(() -> {
                            try {
                                if (link) {
                                    web.googleLink(token, nonce, password);
                                    runOnUiThread(() -> { webBusy = false; notice("Akun Google berhasil dihubungkan."); render(); });
                                } else {
                                    JSONObject account = web.googleSignIn(token, nonce);
                                    runOnUiThread(() -> {
                                        webBusy = false;
                                        try {
                                            data.showAccount(account); accountResponse = account;
                                            avatarBitmap = Pictures.avatar(account.getJSONObject("user").optString("image"));
                                            entered = true; tab = 0; applyFinanceTarget(); render();
                                        } catch (org.json.JSONException invalid) { notice("Data akun belum dapat dimuat."); }
                                    });
                                }
                            } catch (Exception failure) {
                                runOnUiThread(() -> {
                                    webBusy = false;
                                    String message = link && failure instanceof WebAccount.RequestError
                                        ? ((WebAccount.RequestError) failure).status == 403
                                            ? "Kata sandi tidak cocok atau email Google belum terverifikasi dan sama dengan akun FinTrack."
                                            : ((WebAccount.RequestError) failure).status == 409
                                                ? "Akun Google sudah terhubung ke akun FinTrack lain." : failure.getMessage()
                                        : failure instanceof WebAccount.RequestError ? failure.getMessage()
                                            : link ? "Akun Google belum dapat dihubungkan. Coba lagi." : "Google belum dapat masuk ke FinTrack. Coba lagi.";
                                    notice(message);
                                });
                            }
                        });
                    } catch (Exception invalid) { webBusy = false; notice("Google tidak mengembalikan kredensial yang valid."); }
                }
                @Override public void onError(GetCredentialException error) {
                    googleCredentialCancellation = null;
                    webBusy = false;
                    String message = error instanceof GetCredentialCancellationException
                        ? "Masuk Google dibatalkan." : "Pemilihan akun Google gagal. Coba lagi.";
                    notice(message);
                }
            });
    }

    private interface AccountRequest { JSONObject run() throws Exception; }

    private void requestAccount(AccountRequest request, boolean login) {
        requestAccount(request, login, null);
    }

    private void requestAccount(AccountRequest request, boolean login, Form form) {
        requestAccount(request, login, form, null);
    }

    private void requestAccount(AccountRequest request, boolean login, Form form, Runnable onSuccess) {
        requestAccount(request, login, form, onSuccess, null);
    }

    private void requestAccount(AccountRequest request, boolean login, Form form, Runnable onSuccess, Runnable onFailure) {
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return; }
        webBusy = true;
        notice(login ? "Sedang masuk…" : "Memuat data akun…");
        webRequests.execute(() -> {
            try {
                JSONObject response = request.run();
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    try {
                        data.showAccount(response);
                        accountResponse = response;
                        avatarBitmap = Pictures.avatar(response.getJSONObject("user").optString("image"));
                        entered = true;
                        if (login) {
                            period = new SimpleDateFormat("yyyy-MM", Locale.ROOT).format(new Date());
                            query = walletFilter = categoryFilter = fromDate = toDate = "";
                            filter = 0;
                        }
                        enterPage = true;
                        if (login) {
                            tabHistory.clear();
                            renderedScroll = null;
                            tab = 0;
                            applyFinanceTarget();
                        }
                        if (form != null) form.dialog.dismiss();
                        if (onSuccess != null) onSuccess.run();
                        render();
                    } catch (org.json.JSONException invalid) {
                        if (onFailure != null) onFailure.run();
                        if (form != null) form.enableSubmit(true);
                        notice("Format data akun belum didukung.");
                    }
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    if (onFailure != null) onFailure.run();
                    if (form != null) form.enableSubmit(true);
                    if (!login && error instanceof WebAccount.RequestError && ((WebAccount.RequestError) error).status == 401) {
                        if (form != null) form.dialog.dismiss();
                        closeAccountView();
                        notice("Sesi berakhir. Masuk kembali untuk melihat data akun.");
                    } else if (!login && error instanceof WebAccount.RequestError && ((WebAccount.RequestError) error).status == 409) {
                        notice("Data akun berubah. Muat ulang lewat Pengaturan, lalu coba lagi.");
                        render();
                    } else notice(error instanceof IOException && error.getMessage() != null && (error.getMessage().startsWith("Dompet masih") || error.getMessage().startsWith("Kategori masih"))
                        ? error.getMessage() : error instanceof WebAccount.RequestError ? error.getMessage()
                        : "Tidak dapat memuat akun. Periksa koneksi lalu coba lagi.");
                });
            }
        });
    }

    private void refreshWeb() { requestAccount(web::refresh, false); }

    private void closeAccountView() {
        closeSearch(false);
        tabHistory.clear();
        glassDock = null;
        previousDock = -1;
        accountResponse = null;
        entered = false;
        renderedScroll = null;
        renderedTab = -1;
        data.closeAccount();
        refreshFinanceSurfaces();
        avatarBitmap = Pictures.avatar(data.photo());
        period = data.period();
        query = walletFilter = categoryFilter = fromDate = toDate = "";
        filter = 0;
        scheduleFilter = 0;
        reportPeriod = null;
        showWelcome();
    }

    private void confirmExit() {
        boolean account = data.inAccount();
        confirmSheet(account ? "Keluar dari akun?" : "Keluar dari mode lokal?",
            account ? "Sesi akun di aplikasi ini akan ditutup. Data akun tetap tersimpan."
                : "Anda akan kembali ke layar awal. Catatan lokal tetap tersimpan di perangkat ini.",
            "Keluar", false, () -> {
                if (webBusy) {
                    notice("Tunggu proses akun selesai.");
                    return false;
                }
                if (account) logoutWeb(); else closeAccountView();
                return true;
            });
    }

    private void logoutWeb() {
        if (webBusy) { notice("Tunggu proses akun selesai."); return; }
        webBusy = true;
        closeAccountView();
        webRequests.execute(() -> {
            boolean complete;
            try { web.logout(); complete = true; }
            catch (Exception error) { complete = false; }
            final boolean serverClosed = complete;
            runOnUiThread(() -> {
                if (isDestroyed() || isFinishing()) return;
                webBusy = false;
                notice(serverClosed ? "Sudah keluar dari akun." : "Sesi APK ditutup. Server belum merespons.");
            });
        });
    }

    private View avatar(int size) {
        FrameLayout frame = new FrameLayout(this);
        clickable(frame, pale, size / 2, false, () -> open(7));
        frame.setClipToOutline(true);
        frame.setContentDescription("Foto profil dan pengaturan");
        if (avatarBitmap != null) {
            ImageView image = new ImageView(this);
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
            image.setImageBitmap(avatarBitmap);
            frame.addView(image, new FrameLayout.LayoutParams(-1, -1));
        } else {
            String name = data.name().trim();
            TextView initials = text(name.isEmpty() ? "F" : name.substring(0, name.offsetByCodePoints(0, 1)).toUpperCase(ID),
                size > 42 ? 22 : 15, moss, true);
            initials.setGravity(Gravity.CENTER);
            frame.addView(initials, new FrameLayout.LayoutParams(-1, -1));
        }
        return frame;
    }

    private void choosePhoto() {
        if (webBusy) return;
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        picker.addCategory(Intent.CATEGORY_OPENABLE);
        picker.setType("image/*");
        try { startActivityForResult(picker, PICK_AVATAR); }
        catch (android.content.ActivityNotFoundException missing) { notice("Pemilih foto tidak tersedia."); }
    }

    @Override protected void onActivityResult(int request, int result, Intent picked) {
        super.onActivityResult(request, result, picked);
        if (request == SAVE_BACKUP) {
            BackupExport pending = pendingBackup;
            pendingBackup = null;
            if (result == RESULT_OK && picked != null && picked.getData() != null && pending != null) writeBackup(picked.getData(), pending);
            return;
        }
        if (request == OPEN_BACKUP) {
            if (result == RESULT_OK && picked != null && picked.getData() != null) inspectBackup(picked.getData());
            return;
        }
        if (request == SAVE_REPORT) {
            List<Object[]> rows = exportRows;
            exportRows = null;
            if (result == RESULT_OK && picked != null && picked.getData() != null && rows != null) {
                writeReportFile(picked.getData(), rows, exportingExcel);
            }
            return;
        }
        if (request != PICK_AVATAR || result != RESULT_OK || picked == null || picked.getData() == null || webBusy) return;
        JSONObject snapshot = accountResponse;
        android.net.Uri uri = picked.getData();
        if (data.inAccount()) requestAccount(() -> web.changePhoto(snapshot, Pictures.profilePhoto(getContentResolver(), uri)), false);
        else {
            webBusy = true;
            webRequests.execute(() -> {
                String photo;
                try { photo = Pictures.profilePhoto(getContentResolver(), uri); }
                catch (IOException | SecurityException invalid) { photo = null; }
                String resultPhoto = photo;
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    if (resultPhoto == null) { notice("Foto belum bisa dibaca."); return; }
                    if (data.setting("photo", resultPhoto)) {
                        avatarBitmap = Pictures.avatar(resultPhoto);
                        render();
                    } else notice("Foto belum bisa disimpan.");
                });
            });
        }
    }

    private void confirmRemovePhoto() {
        confirmSheet("Hapus foto profil?", "Foto profil akan dihapus dan diganti dengan inisial nama.",
            "Hapus foto", true, () -> {
                if (webBusy) {
                    notice("Tunggu proses akun selesai.");
                    return false;
                }
                removePhoto();
                return true;
            });
    }

    private void removePhoto() {
        if (webBusy) return;
        if (data.inAccount()) {
            JSONObject snapshot = accountResponse;
            requestAccount(() -> web.changePhoto(snapshot, null), false);
        } else if (data.setting("photo", "")) {
            avatarBitmap = null;
            render();
        } else notice("Foto belum bisa dihapus.");
    }

    private void saveWebTransaction(JSONObject entry, Form form) {
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return; }
        JSONObject snapshot = accountResponse;
        if (!data.inAccount() || snapshot == null) { notice("Masuk kembali untuk menyimpan transaksi."); return; }
        webBusy = true;
        form.enableSubmit(false);
        notice("Menyimpan transaksi…");
        webRequests.execute(() -> {
            try {
                JSONObject result;
                boolean saved = true;
                try { result = web.addTransaction(snapshot, entry); }
                catch (WebAccount.RequestError conflict) {
                    if (conflict.status != 409) throw conflict;
                    result = web.refresh();
                    if (!snapshot.getJSONObject("user").getString("id").equals(result.getJSONObject("user").getString("id"))) {
                        throw new WebAccount.RequestError(412);
                    }
                    saved = false;
                    org.json.JSONArray entries = result.getJSONObject("data").getJSONArray("entries");
                    for (int index = 0; index < entries.length(); index++) {
                        if (entry.getString("id").equals(entries.getJSONObject(index).optString("id"))) { saved = true; break; }
                    }
                }
                JSONObject latest = result;
                boolean accepted = saved;
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    try {
                        data.showAccount(latest);
                        accountResponse = latest;
                        if (accepted) {
                            period = entry.optString("date").substring(0, 7);
                            form.dialog.dismiss();
                            notice("Transaksi tersimpan ke akun web.");
                        } else {
                            form.enableSubmit(true);
                            notice("Data terbaru dimuat. Periksa isian lalu tekan Simpan lagi.");
                        }
                        render();
                    } catch (org.json.JSONException invalid) { notice("Format data akun belum didukung."); }
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    webBusy = false;
                    form.enableSubmit(true);
                    if (error instanceof WebAccount.RequestError) {
                        int status = ((WebAccount.RequestError) error).status;
                        if (status == 401 || status == 412) { form.dialog.dismiss(); closeAccountView(); }
                        notice(status == 400 ? "Periksa nominal dan pilihan dompet sebelum menyimpan." : error.getMessage());
                    } else notice("Status belum pasti. Coba Simpan lagi untuk memeriksa transaksi ini.");
                });
            }
        });
    }

    private EditText edit(String hint, String initial, int inputType) {
        EditText field = new EditText(this);
        field.setHint(hint);
        field.setText(initial);
        field.setSingleLine(true);
        field.setInputType(inputType);
        field.setTypeface(bodyFont);
        field.setFontFeatureSettings("'kern' 1, 'tnum' 1");
        field.setTextColor(ink);
        field.setHintTextColor(muted);
        field.setTextSize(16);
        field.setMinHeight(dp(48));
        field.setPadding(dp(12), dp(10), dp(12), dp(10));
        android.graphics.drawable.StateListDrawable outline = new android.graphics.drawable.StateListDrawable();
        GradientDrawable focused = shape(surface, 10, false);
        focused.setStroke(dp(2), moss);
        outline.addState(new int[]{android.R.attr.state_focused}, focused);
        outline.addState(new int[0], shape(surface, 10, true));
        field.setBackground(outline);
        return field;
    }

    private interface DateSelected { void accept(String date); }

    private void pickDate(String initial, DateSelected selected) {
        Calendar value = Calendar.getInstance();
        if (validDate(initial)) value.set(Integer.parseInt(initial.substring(0, 4)),
            Integer.parseInt(initial.substring(5, 7)) - 1, Integer.parseInt(initial.substring(8)));
        new DatePickerDialog(this, (picker, year, month, day) -> selected.accept(
            String.format(Locale.ROOT, "%04d-%02d-%02d", year, month + 1, day)),
            value.get(Calendar.YEAR), value.get(Calendar.MONTH), value.get(Calendar.DAY_OF_MONTH)).show();
    }

    private String displayDate(String date) {
        return date.length() == 10 ? date.substring(8) + "/" + date.substring(5, 7) + "/" + date.substring(0, 4) : date;
    }

    private List<String> categories() {
        Set<String> values = new LinkedHashSet<>(java.util.Arrays.asList(BUILTIN_CATEGORIES));
        for (String collection : new String[]{"entries", "budgets", "recurring"}) {
            for (JSONObject item : data.rows(collection)) if (!item.optString("category").isEmpty()) values.add(item.optString("category"));
        }
        return new ArrayList<>(values);
    }

    private boolean validDate(String value) {
        if (!value.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) return false;
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        format.setLenient(false);
        ParsePosition index = new ParsePosition(0);
        return format.parse(value, index) != null && index.getIndex() == value.length();
    }

    private String defaultDate() {
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());
        return today.startsWith(period + "-") ? today : period + "-01";
    }

    private int maxSheetHeight(int available) {
        if (available <= dp(24)) return Math.max(0, available);
        return Math.min(dp(680), available - dp(16) - Math.min(dp(32), (int) (available * .08f)));
    }

    private final class SheetChoice {
        final LinearLayout control = row();
        final TextView value;
        String caption;
        final List<String> options;
        int index;

        SheetChoice(String caption, List<String> options, int selected, int icon) {
            this.caption = caption;
            this.options = options;
            control.setPadding(dp(12), dp(8), dp(12), dp(8));
            control.setMinimumHeight(dp(52));
            ImageView symbol = imageIcon(icon, moss);
            symbol.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            control.addView(symbol, new LinearLayout.LayoutParams(dp(18), dp(18)));
            gap(control, 10);
            value = text("", 14, ink, true);
            value.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            weighted(control, value);
            gap(control, 6);
            TextView arrow = text("⌄", 19, moss, true);
            arrow.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            control.addView(arrow);
            clickable(control, surface, 13, true, () -> chooseOption(this.caption, options, item -> {
                select(item);
                if (motionEnabled) Motion.enter(value, dp(3), 0);
            }));
            select(selected);
        }

        void select(int item) {
            index = item;
            value.setText(options.get(index));
            control.setContentDescription(caption + ", " + options.get(index));
        }

        String selected() { return options.get(index); }
    }

    private final class Form {
        private Dialog dialog;
        private TextView sheetSubmit;
        private Runnable onDismiss;
        private boolean preserveResetFlow;
        final LinearLayout fields = column();
        final boolean transaction;

        Form() { this(false); }

        Form(boolean transaction) {
            this.transaction = transaction;
        }

        TextView label(String caption) {
            TextView label = text(caption, 13, transaction ? moss : rgb("#375534"), true);
            fields.addView(label);
            if (transaction) space(fields, 4);
            return label;
        }

        EditText field(String caption, String initial, int type) {
            space(fields, 8);
            label(caption);
            EditText input = edit("", initial, type);
            input.setContentDescription(caption);
            fields.addView(input, new LinearLayout.LayoutParams(-1, -2));
            return input;
        }

        EditText rupiahField(String caption, String initial) {
            space(fields, 8);
            TextView label = label(caption);
            LinearLayout control = row();
            control.setBackground(shape(surface, 10, true));
            control.setPadding(dp(12), 0, dp(10), 0);
            TextView prefix = text("Rp", 16, moss, true);
            prefix.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            control.addView(prefix);
            gap(control, 8);
            EditText input = edit("0", "", InputType.TYPE_CLASS_NUMBER);
            input.setId(View.generateViewId());
            label.setLabelFor(input.getId());
            input.setContentDescription(caption + ", rupiah");
            input.setKeyListener(DigitsKeyListener.getInstance("0123456789."));
            input.setRawInputType(InputType.TYPE_CLASS_NUMBER);
            input.setBackground(null);
            input.setPadding(0, dp(10), 0, dp(10));
            input.setText(RupiahInput.format(initial));
            input.addTextChangedListener(new TextWatcher() {
                private boolean formatting;

                @Override public void beforeTextChanged(CharSequence text, int start, int count, int after) {}
                @Override public void onTextChanged(CharSequence text, int start, int before, int count) {}

                @Override public void afterTextChanged(Editable text) {
                    if (formatting) return;
                    String grouped = RupiahInput.format(text);
                    if (grouped.contentEquals(text)) return;
                    int start = RupiahInput.mapCaret(text, input.getSelectionStart(), grouped);
                    int end = RupiahInput.mapCaret(text, input.getSelectionEnd(), grouped);
                    formatting = true;
                    try {
                        text.replace(0, text.length(), grouped);
                        input.setSelection(start, end);
                    } finally {
                        formatting = false;
                    }
                }
            });
            weighted(control, input);
            fields.addView(control, new LinearLayout.LayoutParams(-1, -2));
            return input;
        }

        Spinner choices(String caption, String[] values) {
            space(fields, 8);
            label(caption);
            Spinner spinner = new Spinner(MainActivity.this);
            spinner.setContentDescription(caption);
            spinner.setMinimumHeight(dp(48));
            ArrayAdapter<String> adapter = new ArrayAdapter<>(MainActivity.this,
                android.R.layout.simple_spinner_item, values);
            adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
            spinner.setAdapter(adapter);
            fields.addView(spinner, new LinearLayout.LayoutParams(-1, -2));
            return spinner;
        }

        void enableSubmit(boolean enabled) {
            View control = sheetSubmit;
            if (control == null && dialog instanceof AlertDialog) {
                control = ((AlertDialog) dialog).getButton(AlertDialog.BUTTON_POSITIVE);
            }
            if (control != null) control.setEnabled(enabled);
        }

        void showSheet(String title, String submit, Save save) {
            showSheet(title, submit, false, save);
        }

        void showSheet(String title, String submit, boolean destructive, Save save) {
            LinearLayout sheet = column();
            sheet.setBackground(transaction ? GlassSurface.create(data.dark(), dp(24), dp(1))
                : shape(data.dark() ? surface : rgb("#F6FAF0"), 24, true));
            sheet.setElevation(dp(12));
            FrameLayout scene = new FrameLayout(MainActivity.this);
            View shade = new View(MainActivity.this);
            shade.setBackgroundColor(0x580F2A1D);
            shade.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            scene.addView(shade, new FrameLayout.LayoutParams(-1, -1));

            LinearLayout header = row();
            header.setPadding(dp(16), dp(14), dp(12), dp(8));
            LinearLayout copy = column();
            copy.addView(text(transaction ? "TRANSAKSI" : "FINTRACK", 10, moss, true));
            space(copy, 4);
            TextView headline = text(title, 22, ink, true);
            headline.setTypeface(headingFont);
            if (android.os.Build.VERSION.SDK_INT >= 28) headline.setAccessibilityHeading(true);
            copy.addView(headline);
            weighted(header, copy);
            gap(header, 6);
            TextView close = button("×", false, () -> {});
            close.setTextSize(22);
            close.setPadding(0, 0, 0, 0);
            close.setContentDescription("Tutup " + title);
            header.addView(close, new LinearLayout.LayoutParams(dp(48), dp(48)));
            sheet.addView(header);
            View divider = new View(MainActivity.this);
            divider.setBackgroundColor(line);
            sheet.addView(divider, new LinearLayout.LayoutParams(-1, dp(1)));

            fields.setPadding(dp(16), dp(12), dp(16), dp(12));
            ScrollView scroll = new ScrollView(MainActivity.this);
            scroll.setClipToPadding(false);
            scroll.addView(fields, new ScrollView.LayoutParams(-1, -2));
            sheet.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));

            LinearLayout footer = row();
            footer.setPadding(dp(16), dp(6), dp(16), dp(12));
            TextView cancel = button("Batal", false, () -> {});
            if (!transaction) {
                footer.addView(cancel);
                gap(footer, 8);
            }
            sheetSubmit = button(submit, true, () -> {});
            if (destructive) {
                sheetSubmit.setTextColor(onAction);
                clickable(sheetSubmit, negative, 11, false, () -> {});
            }
            weighted(footer, sheetSubmit);
            sheet.addView(footer);

            int width = getResources().getConfiguration().screenWidthDp >= 600 ? dp(520) : -1;
            int viewport = navigationScreen == null ? getResources().getDisplayMetrics().heightPixels : navigationScreen.getHeight();
            scene.addView(sheet, overlay(width, maxSheetHeight(viewport), Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL, 10, 8));
            Runnable resize = () -> {
                int height = maxSheetHeight(scene.getHeight());
                if (!transaction && fields.getMeasuredHeight() > 0) {
                    height = Math.min(height, header.getMeasuredHeight() + divider.getMeasuredHeight()
                        + fields.getMeasuredHeight() + footer.getMeasuredHeight());
                }
                ViewGroup.LayoutParams size = sheet.getLayoutParams();
                if (height > 0 && size.height != height) {
                    size.height = height;
                    sheet.setLayoutParams(size);
                }
            };
            View.OnLayoutChangeListener updateSize = (view, l, t, r, b, oldL, oldT, oldR, oldB) -> view.post(resize);
            scene.addOnLayoutChangeListener(updateSize);
            fields.addOnLayoutChangeListener(updateSize);

            dialog = new Dialog(MainActivity.this);
            dialog.requestWindowFeature(android.view.Window.FEATURE_NO_TITLE);
            dialog.setContentView(scene);
            dialog.setCanceledOnTouchOutside(false);
            android.view.Window window = dialog.getWindow();
            if (window != null) {
                window.setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(android.graphics.Color.TRANSPARENT));
                window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
                window.setWindowAnimations(0);
                window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN
                    | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
            }

            View underlying = openFormSheets == 0 ? pageLayer : null;
            boolean animate = motionEnabled;
            boolean[] closing = {false};
            Runnable dismiss = () -> {
                if (closing[0] || !dialog.isShowing()) return;
                closing[0] = true;
                View focus = dialog.getCurrentFocus();
                InputMethodManager keyboard = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
                if (focus != null && keyboard != null) keyboard.hideSoftInputFromWindow(focus.getWindowToken(), 0);
                if (!animate) { dialog.dismiss(); return; }
                sheet.animate().cancel();
                shade.animate().cancel();
                if (underlying != null) {
                    underlying.animate().cancel();
                    underlying.animate().translationY(0).setDuration(160).setInterpolator(Motion.ENTER).start();
                }
                shade.animate().alpha(0).setDuration(150).setInterpolator(Motion.ENTER).start();
                sheet.animate().translationY(dp(38)).alpha(0).setDuration(160).setInterpolator(Motion.ENTER)
                    .withEndAction(() -> dialog.dismiss()).start();
            };
            close.setOnClickListener(view -> dismiss.run());
            cancel.setOnClickListener(view -> dismiss.run());
            shade.setOnClickListener(view -> dismiss.run());
            sheetSubmit.setOnClickListener(view -> {
                if (!closing[0] && save.run()) {
                    sheetSubmit.setEnabled(false);
                    dismiss.run();
                }
            });
            dialog.setOnDismissListener(ignored -> {
                openFormSheets--;
                if (onDismiss != null) onDismiss.run();
                if (underlying != null && underlying == pageLayer) {
                    underlying.animate().cancel();
                    underlying.setTranslationY(0);
                }
            });
            dialog.show();
            openFormSheets++;
            if (window != null) window.setLayout(-1, -1);
            sheet.setFocusableInTouchMode(true);
            sheet.requestFocus();
            if (animate) {
                Motion.enter(sheet, dp(58), 0);
                shade.setAlpha(0);
                shade.animate().alpha(1).setDuration(200).setInterpolator(Motion.ENTER).start();
                if (underlying != null) {
                    underlying.animate().cancel();
                    underlying.animate().translationY(-Math.min(dp(72), viewport * .16f))
                        .setDuration(220).setInterpolator(Motion.ENTER).start();
                }
            }
        }

        void show(String title, Save action) { show(title, "Simpan", action); }

        void show(String title, String submit, Save action) { showSheet(title, submit, action); }

        void showDialog(String title, String submit, Save action) {
            showSheet(title, submit, action);
        }
    }

    private interface Save { boolean run(); }

    private void confirmSheet(String title, String message, String submit, boolean destructive, Save action) {
        Form form = new Form();
        form.fields.addView(text(message, 14, ink, false));
        form.showSheet(title, submit, destructive, action);
    }

    private String value(EditText field) { return field.getText().toString().trim(); }

    private boolean required(EditText field) {
        if (!value(field).isEmpty() && value(field).length() <= 80) return true;
        field.setError("Isi dengan 1–80 karakter.");
        return false;
    }

    private long amount(EditText field, boolean zeroAllowed) {
        try {
            long number = Long.parseLong(RupiahInput.digits(value(field)));
            if (number >= (zeroAllowed ? 0 : 1) && number <= 1_000_000_000_000L) return number;
        } catch (NumberFormatException error) {
            // A missing or out-of-range number is handled by the field error below.
        }
        field.setError(zeroAllowed ? "Isi saldo 0–1 triliun." : "Isi nominal 1–1 triliun.");
        return -1;
    }

    private String[] names(List<JSONObject> wallets) {
        String[] names = new String[wallets.size()];
        for (int i = 0; i < names.length; i++) names[i] = wallets.get(i).optString("name");
        return names;
    }

    private void editEntry(JSONObject savingsWallet) { editEntry(savingsWallet, null); }

    private int walletIndex(List<JSONObject> wallets, String id) {
        for (int i = 0; i < wallets.size(); i++) if (id.equals(wallets.get(i).optString("id"))) return i;
        return 0;
    }

    private void editEntry(JSONObject savingsWallet, JSONObject current) {
        boolean account = data.inAccount();
        if (webBusy && account) { notice("Permintaan akun sedang berjalan."); return; }
        List<JSONObject> wallets = data.rows("wallets");
        for (int i = wallets.size() - 1; i >= 0; i--) {
            JSONObject candidate = wallets.get(i);
            boolean original = current != null && (candidate.optString("id").equals(current.optString("walletId"))
                || candidate.optString("id").equals(current.optString("targetWalletId")));
            if ("savings".equals(candidate.optString("type")) || (candidate.optBoolean("archived") && !original)
                || (savingsWallet != null && "credit".equals(candidate.optString("type")))) wallets.remove(i);
        }
        if (wallets.isEmpty()) {
            notice("Tambahkan dompet sumber terlebih dahulu.");
            return;
        }
        Form form = new Form(true);
        final int[] kind = {current == null ? 1 : Math.max(0, java.util.Arrays.asList(TYPES).indexOf(current.optString("type")))};
        LinearLayout selector = row();
        int[] order = {1, 0, 2};
        if (savingsWallet == null) {
            selector.setPadding(dp(3), dp(3), dp(3), dp(3));
            selector.setBackground(shape(pale, 15, false));
            form.fields.addView(selector);
        }
        EditText title = form.field("Judul transaksi", current != null ? current.optString("title") : savingsWallet == null ? "" : "Setoran " + savingsWallet.optString("name"),
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        title.setHint("Contoh: Belanja makan siang");
        EditText amount = form.rupiahField("Nominal", current == null ? "" : current.optString("amount"));
        amount.setTextSize(19);
        List<String> names = java.util.Arrays.asList(names(wallets));
        space(form.fields, 10);
        TextView walletLabel = form.label(kind[0] == 0 ? "Dompet penerima" : "Dompet asal");
        SheetChoice from = new SheetChoice(walletLabel.getText().toString(), names,
            current == null ? 0 : walletIndex(wallets, current.optString("walletId")), R.drawable.lucide_credit_card);
        form.fields.addView(from.control);
        LinearLayout destination = column();
        space(destination, 10);
        destination.addView(text("Dompet tujuan", 13, moss, true));
        space(destination, 4);
        SheetChoice to = new SheetChoice("Dompet tujuan", names,
            current == null ? Math.min(1, wallets.size() - 1) : walletIndex(wallets, current.optString("targetWalletId")),
            R.drawable.lucide_credit_card);
        destination.addView(to.control);
        destination.setVisibility(savingsWallet == null && kind[0] == 2 ? View.VISIBLE : View.GONE);
        form.fields.addView(destination);
        List<String> categories = categories();
        String categoryName = current != null ? current.optString("category")
            : savingsWallet != null || kind[0] == 2 ? "Investasi" : kind[0] == 0 ? "Gaji" : "Makanan & Minuman";
        space(form.fields, 10);
        form.label("Kategori");
        SheetChoice category = new SheetChoice("Kategori", categories, Math.max(0, categories.indexOf(categoryName)),
            R.drawable.lucide_chart_column);
        form.fields.addView(category.control);
        if (savingsWallet == null) {
            TextView[] segments = new TextView[order.length];
            Runnable highlight = () -> {
                for (int i = 0; i < order.length; i++) {
                    boolean selected = order[i] == kind[0];
                    segments[i].setSelected(selected);
                    segments[i].setTextColor(selected && kind[0] == 1 ? negative : selected || data.dark() ? ink : moss);
                    segments[i].setBackground(shape(selected ? surface : pale, 11, false));
                }
            };
            for (int i = 0; i < order.length; i++) {
                int type = order[i];
                TextView segment = button(TYPE_LABELS[type], false, () -> {
                    if (kind[0] == type) return;
                    String previousDefault = kind[0] == 0 ? "Gaji" : kind[0] == 1 ? "Makanan & Minuman" : "Investasi";
                    kind[0] = type;
                    String label = type == 0 ? "Dompet penerima" : "Dompet asal";
                    walletLabel.setText(label);
                    from.caption = label;
                    from.select(from.index);
                    destination.setVisibility(type == 2 ? View.VISIBLE : View.GONE);
                    if (motionEnabled && type == 2) Motion.enter(destination, dp(4), 0);
                    if (category.selected().equals(previousDefault)) {
                        category.select(categories.indexOf(type == 0 ? "Gaji" : type == 1 ? "Makanan & Minuman" : "Investasi"));
                    }
                    highlight.run();
                    if (motionEnabled) Motion.enter(segments[type == 0 ? 1 : type == 1 ? 0 : 2], 0, 0);
                });
                segment.setTextSize(12);
                segment.setPadding(dp(3), dp(8), dp(3), dp(8));
                segments[i] = segment;
                weighted(selector, segment);
            }
            highlight.run();
        }
        String[] dayChoice = {current == null ? defaultDate() : current.optString("date")};
        space(form.fields, 10);
        form.label("Tanggal");
        TextView date = button(displayDate(dayChoice[0]), false, () -> {});
        date.setGravity(Gravity.CENTER_VERTICAL);
        date.setOnClickListener(view -> pickDate(dayChoice[0], chosen -> {
            dayChoice[0] = chosen;
            date.setText(displayDate(chosen));
        }));
        form.fields.addView(date);
        EditText note = form.field("Catatan (opsional)", current == null ? "" : current.optString("note"), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        note.setSingleLine(false);
        note.setMinLines(2);
        note.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(500)});
        note.setHint("Tambahkan detail transaksi…");
        String transactionId = UUID.randomUUID().toString();
        form.showSheet(current != null ? "Ubah transaksi" : savingsWallet == null ? "Tambah transaksi" : "Setor dana",
            savingsWallet == null ? "Simpan transaksi" : "Simpan setoran", () -> {
            if (!required(title)) return false;
            long value = amount(amount, false);
            if (value < 0) return false;
            String day = dayChoice[0];
            String selectedCategory = category.selected();
            String type = savingsWallet != null ? "transfer" : TYPES[kind[0]];
            JSONObject source = wallets.get(from.index);
            String sourceId = source.optString("id");
            String destinationId = "";
            if (type.equals("transfer")) {
                JSONObject targetWallet = savingsWallet == null ? wallets.get(to.index) : savingsWallet;
                destinationId = targetWallet.optString("id");
                if (destinationId.equals(sourceId)) {
                    notice("Pilih dompet tujuan yang berbeda.");
                    return false;
                }
                if (value > data.balance(source, current == null ? "" : current.optString("id"))) {
                    amount.setError("Saldo dompet sumber tidak cukup.");
                    return false;
                }
            }
            if (account) {
                if (current != null) {
                    JSONObject fields = record("title", value(title), "type", type, "amount", value, "walletId", sourceId,
                        "category", selectedCategory, "date", day, "note", value(note),
                        "targetWalletId", type.equals("transfer") ? destinationId : null);
                    saveWebEntryChange(current.optString("id"), fields, form);
                    return false;
                }
                try {
                    JSONObject entry = new JSONObject().put("id", transactionId).put("title", value(title))
                        .put("type", type).put("amount", value).put("walletId", sourceId)
                        .put("category", selectedCategory).put("date", day).put("note", value(note));
                    if (type.equals("transfer")) entry.put("targetWalletId", destinationId);
                    saveWebTransaction(entry, form);
                } catch (org.json.JSONException invalid) { notice("Transaksi belum bisa disiapkan."); }
                return false;
            }
            Object[] fields = {"title", value(title), "type", type, "amount", value,
                "walletId", sourceId, "targetWalletId", destinationId, "category", selectedCategory, "date", day, "note", value(note)};
            boolean added = current == null ? data.add("entries", fields)
                : data.changeEntry(current.optString("id"), false, fields);
            if (added) period = day.substring(0, 7);
            return saved(added);
        });
    }

    private void saveWebEntryChange(String id, JSONObject fields, Form form) {
        if (webBusy) { notice("Permintaan akun sedang berjalan."); return; }
        JSONObject snapshot = accountResponse;
        if (snapshot == null) { notice("Masuk kembali untuk menyimpan transaksi."); return; }
        form.enableSubmit(false);
        requestAccount(() -> web.changeEntry(snapshot, id, fields), false, form,
            () -> notice(fields == null ? "Transaksi dihapus." : "Transaksi diperbarui."));
    }

    private String[] dateField(Form form, String label, String initial) {
        String[] selected = {initial};
        form.label(label);
        TextView control = button(longDate(initial), false, () -> {});
        control.setOnClickListener(view -> pickDate(selected[0], date -> { selected[0] = date; control.setText(longDate(date)); }));
        form.fields.addView(control);
        return selected;
    }

    private void editBudget(JSONObject current) {
        Form form = new Form();
        EditText name = form.field("Nama anggaran (opsional)", current == null ? "" : current.optString("title"),
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        List<String> categories = categories();
        if (current != null && !categories.contains(current.optString("category"))) categories.add(current.optString("category"));
        Spinner category = form.choices("Kategori", categories.toArray(new String[0]));
        if (current != null) category.setSelection(categories.indexOf(current.optString("category")));
        EditText limit = form.rupiahField("Batas rupiah", current == null ? "" : current.optString("limit"));
        Spinner mode = form.choices("Periode", new String[]{"Berulang setiap bulan", "Satu bulan kalender", "Rentang tanggal"});
        String[] range = data.monthRange(current == null ? period : current.optString("period", period));
        if (current != null) mode.setSelection(current.optInt("repeatEveryDays") > 0 ? 0 : current.has("startDate") ? 2 : 1);
        String[] start = dateField(form, "Tanggal mulai", current == null ? range[0] : current.optString("startDate", range[0]));
        int endStart = form.fields.getChildCount();
        String[] end = dateField(form, "Tanggal akhir", current == null ? range[1] : current.optString("endDate", range[1]));
        mode.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            @Override public void onNothingSelected(android.widget.AdapterView<?> parent) {}
            @Override public void onItemSelected(android.widget.AdapterView<?> parent, View view, int index, long id) {
                for (int child = endStart; child < form.fields.getChildCount(); child++) {
                    form.fields.getChildAt(child).setVisibility(index == 2 ? View.VISIBLE : View.GONE);
                }
            }
        });
        String id = recordId(current);
        form.show(current == null ? "Tambah Anggaran" : "Ubah Anggaran", () -> {
            long budget = amount(limit, false);
            if (budget < 0 || (!value(name).isEmpty() && !required(name))) return false;
            int selectedMode = mode.getSelectedItemPosition();
            boolean repeating = selectedMode == 0;
            if (selectedMode == 2 && (start[0].compareTo(end[0]) > 0 || ReportRange.days(start[0], end[0]) > 366)) {
                notice("Rentang anggaran harus 1 hingga 366 hari.");
                return false;
            }
            String month = start[0].substring(0, 7);
            String[] dates = selectedMode == 2 ? new String[]{start[0], end[0]} : data.monthRange(month);
            String selectedCategory = category.getSelectedItem().toString();
            if (data.conflictingBudget(id, selectedCategory, dates, repeating, period)) {
                notice("Kategori ini sudah punya anggaran pada periode yang bertumpuk.");
                return false;
            }
            return changeRecord("budgets", id, record("title", value(name).isEmpty() ? null : value(name),
                "category", selectedCategory, "limit", budget, "period", selectedMode == 1 ? month : null,
                "startDate", selectedMode == 1 ? null : dates[0], "endDate", selectedMode == 2 ? dates[1] : null,
                "repeatEveryDays", repeating ? 30 : null), form);
        });
    }

    private String colorHex(int color) {
        return String.format(Locale.ROOT, "#%06X", color & 0xFFFFFF);
    }

    private String normalizeWalletColor(String input) {
        return input.matches("#?[0-9a-fA-F]{6}") ? "#" + input.replace("#", "").toUpperCase(Locale.ROOT) : null;
    }

    private double channelLuminance(int value) {
        double channel = value / 255.0;
        return channel <= .04045 ? channel / 12.92 : Math.pow((channel + .055) / 1.055, 2.4);
    }

    private interface WalletColorSelected { void accept(String color); }

    private void pickWalletColor(String name, String fallback, String initial, WalletColorSelected selected) {
        Form picker = new Form();
        String[] draft = {initial};
        int fallbackColor = rgb(fallback);
        int initialColor = initial == null ? fallbackColor : rgb(initial);
        LinearLayout preview = row();
        preview.setPadding(dp(12), dp(10), dp(12), dp(10));
        preview.setBackground(shape(surface, 12, true));
        View swatch = new View(this);
        preview.addView(swatch, new LinearLayout.LayoutParams(dp(40), dp(40)));
        gap(preview, 10);
        LinearLayout copy = column();
        copy.addView(text(name.isEmpty() ? "Dompet Anda" : name, 14, ink, true));
        TextView description = text("", 12, muted, false);
        copy.addView(description);
        weighted(preview, copy);
        picker.fields.addView(preview);
        space(picker.fields, 12);
        picker.label("Palet cepat");
        android.widget.SeekBar brightness = new android.widget.SeekBar(this);
        brightness.setMax(100);
        brightness.setContentDescription("Kecerahan warna");
        brightness.setMinimumHeight(dp(48));
        brightness.setThumbTintList(ColorStateList.valueOf(moss));
        brightness.setProgressTintList(ColorStateList.valueOf(moss));
        EditText hex = edit("#AABBCC", colorHex(initialColor), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
        hex.setContentDescription("Kode warna HEX");
        hex.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(7)});
        boolean[] refreshing = {false};
        Runnable refreshPreview = () -> {
            String color = draft[0] == null ? colorHex(fallbackColor) : draft[0];
            swatch.setBackground(shape(rgb(color), 9, true));
            description.setText(draft[0] == null ? "Otomatis · " + color : "Pratinjau · " + color);
        };
        WalletColorWheel wheel = new WalletColorWheel(this, initialColor, color -> {
            if (refreshing[0]) return;
            draft[0] = colorHex(color);
            float[] hsv = new float[3];
            android.graphics.Color.colorToHSV(color, hsv);
            refreshing[0] = true;
            brightness.setProgress(Math.round(hsv[2] * 100));
            hex.setText(draft[0]);
            refreshing[0] = false;
            refreshPreview.run();
        });
        Runnable refreshControls = () -> {
            int color = draft[0] == null ? fallbackColor : rgb(draft[0]);
            float[] hsv = new float[3];
            android.graphics.Color.colorToHSV(color, hsv);
            refreshing[0] = true;
            wheel.setColor(color);
            brightness.setProgress(Math.round(hsv[2] * 100));
            hex.setText(colorHex(color));
            refreshing[0] = false;
            refreshPreview.run();
        };
        for (int offset = 0; offset < WALLET_COLORS.length; offset += 4) {
            LinearLayout palette = row();
            for (int i = offset; i < Math.min(offset + 4, WALLET_COLORS.length); i++) {
                String color = colorHex(rgb(WALLET_COLORS[i]));
                FrameLayout choice = new FrameLayout(this);
                View sample = new View(this);
                sample.setBackground(shape(rgb(color), 9, false));
                choice.addView(sample, new FrameLayout.LayoutParams(dp(32), dp(32), Gravity.CENTER));
                choice.setMinimumHeight(dp(48));
                choice.setContentDescription(COLOR_LABELS[i] + ", " + color);
                clickable(choice, surface, 10, false, () -> {
                    draft[0] = color;
                    refreshControls.run();
                });
                weighted(palette, choice);
            }
            if (offset > 0) {
                TextView automatic = button("Otomatis", false, () -> {
                    draft[0] = null;
                    refreshControls.run();
                });
                automatic.setPadding(dp(2), dp(6), dp(2), dp(6));
                weighted(palette, automatic);
            }
            picker.fields.addView(palette);
        }
        space(picker.fields, 10);
        picker.label("Roda warna");
        picker.fields.addView(wheel, new LinearLayout.LayoutParams(-1, dp(180)));
        picker.fields.addView(brightness);
        picker.label("Kode warna HEX");
        picker.fields.addView(hex, new LinearLayout.LayoutParams(-1, -2));
        brightness.setOnSeekBarChangeListener(new android.widget.SeekBar.OnSeekBarChangeListener() {
            @Override public void onStartTrackingTouch(android.widget.SeekBar bar) {}
            @Override public void onStopTrackingTouch(android.widget.SeekBar bar) {}
            @Override public void onProgressChanged(android.widget.SeekBar bar, int progress, boolean user) {
                if (user) wheel.setBrightness(progress / 100f);
            }
        });
        hex.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence value, int start, int count, int after) {}
            @Override public void afterTextChanged(Editable value) {}
            @Override public void onTextChanged(CharSequence value, int start, int before, int count) {
                if (refreshing[0]) return;
                String color = normalizeWalletColor(value.toString().trim());
                if (color == null) return;
                draft[0] = color;
                int selectedColor = rgb(color);
                wheel.setColor(selectedColor);
                float[] hsv = new float[3];
                android.graphics.Color.colorToHSV(selectedColor, hsv);
                brightness.setProgress(Math.round(hsv[2] * 100));
                refreshPreview.run();
            }
        });
        refreshControls.run();
        picker.show("Warna dompet", "Pilih warna", () -> {
            if (normalizeWalletColor(value(hex)) == null) {
                hex.setError("Masukkan enam digit HEX, misalnya #3B82F6.");
                return false;
            }
            selected.accept(draft[0]);
            return true;
        });
    }

    private void editWallet(JSONObject current) {
        Form form = new Form();
        EditText name = form.field("Nama dompet", current == null ? "" : current.optString("name"),
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        Spinner kind = current == null ? form.choices("Jenis dompet", new String[]{"Bank", "Tunai", "Dompet digital", "Kartu kredit"}) : null;
        EditText opening = form.rupiahField("Saldo awal", current == null ? "0" : current.optString("openingBalance", "0"));
        String id = recordId(current);
        String[] types = {"bank", "cash", "ewallet", "credit"};
        String[] selectedColor = {current == null ? null : normalizeWalletColor(current.optString("color"))};
        space(form.fields, 8);
        form.label("Warna dompet");
        FrameLayout tile = new FrameLayout(this);
        TextView swatch = text("", 14, ink, true);
        swatch.setGravity(Gravity.CENTER);
        swatch.setPadding(dp(8), 0, dp(8), 0);
        tile.addView(swatch, new FrameLayout.LayoutParams(-1, -1));
        Runnable refresh = () -> {
            String type = current == null ? types[kind.getSelectedItemPosition()] : current.optString("type");
            int color = rgb(selectedColor[0] == null ? walletDefaultColor(type, id) : selectedColor[0]);
            swatch.setText(selectedColor[0] == null ? "Otomatis" : selectedColor[0]);
            double luminance = .2126 * channelLuminance(android.graphics.Color.red(color))
                + .7152 * channelLuminance(android.graphics.Color.green(color))
                + .0722 * channelLuminance(android.graphics.Color.blue(color));
            swatch.setTextColor(luminance > .18 ? 0xFF000000 : 0xFFFFFFFF);
            swatch.setBackground(shape(color, 12, false));
            tile.setContentDescription("Pilih warna dompet, " + swatch.getText());
        };
        // The chooser only changes this form's draft until the wallet itself is saved.
        clickable(tile, surface, 12, true, () -> {
            String type = current == null ? types[kind.getSelectedItemPosition()] : current.optString("type");
            pickWalletColor(value(name), walletDefaultColor(type, id), selectedColor[0], color -> {
                selectedColor[0] = color;
                refresh.run();
            });
        });
        form.fields.addView(tile, new LinearLayout.LayoutParams(-1, dp(48)));
        if (kind != null) kind.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener() {
            @Override public void onNothingSelected(android.widget.AdapterView<?> parent) {}
            @Override public void onItemSelected(android.widget.AdapterView<?> parent, View view, int index, long id) {
                refresh.run();
            }
        });
        refresh.run();
        form.show(current == null ? "Tambah Dompet" : "Ubah Dompet", () -> {
            if (!required(name)) return false;
            long balance = amount(opening, true);
            if (balance < 0) return false;
            String type = current == null ? types[kind.getSelectedItemPosition()] : current.optString("type");
            String color = selectedColor[0] == null ? walletDefaultColor(type, id) : selectedColor[0];
            JSONObject fields = current == null ? record("name", value(name), "openingBalance", balance, "type", type, "color", color)
                : record("name", value(name), "openingBalance", balance, "color", color);
            return changeRecord("wallets", id, fields, form);
        });
    }

    private void editRecurring(JSONObject current) {
        List<JSONObject> wallets = new ArrayList<>();
        String original = current == null ? "" : current.optString("walletId");
        for (JSONObject wallet : data.rows("wallets")) {
            if (!"savings".equals(wallet.optString("type")) && (!wallet.optBoolean("archived") || original.equals(wallet.optString("id")))) wallets.add(wallet);
        }
        if (wallets.isEmpty()) { notice("Tambahkan dompet aktif terlebih dahulu."); return; }
        Form form = new Form();
        EditText title = form.field("Nama jadwal", current == null ? "" : current.optString("title"),
            InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        Spinner kind = form.choices("Jenis transaksi", new String[]{TYPE_LABELS[0], TYPE_LABELS[1]});
        kind.setSelection(current != null && "income".equals(current.optString("type")) ? 0 : 1);
        Spinner from = form.choices("Dompet", names(wallets));
        from.setSelection(walletIndex(wallets, original));
        List<String> categories = categories();
        if (current != null && !categories.contains(current.optString("category"))) categories.add(current.optString("category"));
        Spinner category = form.choices("Kategori", categories.toArray(new String[0]));
        category.setSelection(Math.max(0, categories.indexOf(current == null ? "Tagihan & Utilitas" : current.optString("category"))));
        EditText nominal = form.rupiahField("Jumlah rupiah", current == null ? "" : current.optString("amount"));
        Spinner frequency = form.choices("Frekuensi", FREQUENCY_LABELS);
        frequency.setSelection(java.util.Arrays.asList(FREQUENCY_LABELS).indexOf(frequencyLabel(current == null ? "monthly" : current.optString("frequency"))));
        String[] date = dateField(form, "Tanggal berikutnya", current == null ? defaultDate() : current.optString("nextDate"));
        String id = recordId(current);
        form.show(current == null ? "Buat Jadwal Anggaran" : "Ubah Jadwal", () -> {
            if (!required(title)) return false;
            long value = amount(nominal, false);
            if (value < 0) return false;
            int anchor = current != null && date[0].equals(current.optString("nextDate")) ? current.optInt("anchorDay") : 0;
            return changeRecord("recurring", id, record("title", value(title), "type", TYPES[kind.getSelectedItemPosition()],
                "amount", value, "walletId", wallets.get(from.getSelectedItemPosition()).optString("id"),
                "category", category.getSelectedItem().toString(), "frequency", FREQUENCIES[frequency.getSelectedItemPosition()],
                "nextDate", date[0], "anchorDay", anchor > 0 ? anchor : Integer.parseInt(date[0].substring(8)),
                "active", current == null || current.optBoolean("active")), form);
        });
    }
    private final class Glyph extends View {
        final String name;
        final int color;
        final Paint brush = new Paint(Paint.ANTI_ALIAS_FLAG);

        Glyph(String name) { this(name, moss); }

        Glyph(String name, int color) {
            super(MainActivity.this);
            this.name = name;
            this.color = color;
            setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            paintIcon(canvas, getWidth(), getHeight());
        }

        private void lines(Canvas canvas, float... coordinates) {
            for (int i = 0; i < coordinates.length - 2; i += 2) {
                canvas.drawLine(coordinates[i], coordinates[i + 1], coordinates[i + 2], coordinates[i + 3], brush);
            }
        }

        private void rounded(Canvas canvas, int left, int top, int right, int bottom, int radius) {
            canvas.drawRoundRect(left, top, right, bottom, radius, radius, brush);
        }

        void paintIcon(Canvas canvas, float width, float height) {
            canvas.save();
            canvas.scale(width / 24f, height / 24f);
            brush.setColor(color);
            brush.setStyle(Paint.Style.STROKE);
            brush.setStrokeCap(Paint.Cap.ROUND);
            brush.setStrokeJoin(Paint.Join.ROUND);
            brush.setStrokeWidth(1.65f);
            switch (name) {
                case "dashboard":
                    rounded(canvas, 4, 4, 10, 10, 1);
                    rounded(canvas, 14, 4, 20, 10, 1);
                    rounded(canvas, 4, 14, 10, 20, 1);
                    rounded(canvas, 14, 14, 20, 20, 1);
                    break;
                case "transactions":
                    lines(canvas, 4, 8, 20, 8, 16, 4);
                    lines(canvas, 20, 8, 16, 12);
                    lines(canvas, 20, 16, 4, 16, 8, 12);
                    lines(canvas, 4, 16, 8, 20);
                    break;
                case "budget":
                    lines(canvas, 4, 3, 4, 20, 21, 20);
                    lines(canvas, 8, 16, 8, 11);
                    lines(canvas, 13, 16, 13, 6);
                    lines(canvas, 18, 16, 18, 9);
                    break;
                case "wallet":
                    rounded(canvas, 3, 6, 20, 19, 3);
                    rounded(canvas, 13, 11, 21, 16, 2);
                    canvas.drawPoint(16, 13.5f, brush);
                    break;
                case "banknote":
                    rounded(canvas, 3, 6, 21, 18, 2);
                    canvas.drawCircle(12, 12, 2.2f, brush);
                    canvas.drawPoint(6.5f, 12, brush);
                    canvas.drawPoint(17.5f, 12, brush);
                    break;
                case "phone":
                    rounded(canvas, 7, 3, 17, 21, 2);
                    canvas.drawPoint(12, 18, brush);
                    break;
                case "search":
                    canvas.drawCircle(10.5f, 10.5f, 6, brush);
                    lines(canvas, 15, 15, 21, 21);
                    break;
                case "calendar":
                case "calendar-end":
                    rounded(canvas, 4, 6, 20, 20, 3);
                    lines(canvas, 4, 10, 20, 10);
                    lines(canvas, 8, 4, 8, 8);
                    lines(canvas, 16, 4, 16, 8);
                    if ("calendar-end".equals(name)) lines(canvas, 9, 15, 15, 15, 13, 13);
                    else {
                        canvas.drawPoint(9, 14, brush);
                        canvas.drawPoint(13, 14, brush);
                    }
                    break;
                case "download":
                    lines(canvas, 12, 3, 12, 15, 8, 11);
                    lines(canvas, 12, 15, 16, 11);
                    lines(canvas, 4, 15, 4, 20, 20, 20, 20, 15);
                    break;
                case "filter":
                    lines(canvas, 4, 6, 20, 6);
                    lines(canvas, 7, 12, 17, 12);
                    lines(canvas, 10, 18, 14, 18);
                    break;
                case "tag":
                    lines(canvas, 4, 4, 12, 4, 21, 13, 13, 21, 4, 12, 4, 4);
                    canvas.drawPoint(8, 8, brush);
                    break;
                case "moon":
                    canvas.drawArc(4, 4, 20, 20, 20, 259, false, brush);
                    canvas.drawArc(10, 1, 24, 15, 104, 145, false, brush);
                    break;
                case "sun":
                    canvas.drawCircle(12, 12, 4, brush);
                    for (int i = 0; i < 8; i++) {
                        canvas.drawLine(12, 3, 12, 5, brush);
                        canvas.rotate(45, 12, 12);
                    }
                    break;
                case "down":
                    lines(canvas, 17, 7, 7, 17, 7, 9);
                    lines(canvas, 7, 17, 15, 17);
                    break;
                case "up":
                    lines(canvas, 7, 17, 17, 7, 17, 15);
                    lines(canvas, 17, 7, 9, 7);
                    break;
                default:
                    canvas.drawPoint(5, 12, brush);
                    canvas.drawPoint(12, 12, brush);
                    canvas.drawPoint(19, 12, brush);
            }
            canvas.restore();
        }
    }
}
