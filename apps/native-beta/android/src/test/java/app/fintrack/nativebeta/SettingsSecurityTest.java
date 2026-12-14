package app.fintrack.nativebeta;

import java.io.IOException;
import org.json.JSONArray;
import org.json.JSONObject;

public final class SettingsSecurityTest {
    private static final String PACKAGE = "app.fintrack.nativebeta";
    private static final String SHA = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    private static final String TAG = "android-v1.1.1";
    private static final String APK = "FinTrack-Android-1.1.1.apk";
    private static final String RELEASES = "https://github.com/Reliaaaa/FinTrack-Web/releases";

    private static void check(boolean valid, String name) {
        if (!valid) throw new AssertionError(name);
    }

    public static void main(String[] args) throws Exception {
        JSONObject asset = new JSONObject().put("name", APK).put("size", 64).put("digest", "sha256:" + SHA)
            .put("browser_download_url", RELEASES + "/download/" + TAG + "/" + APK).put("state", "uploaded");
        JSONObject release = new JSONObject().put("tag_name", TAG).put("draft", false).put("prerelease", false)
            .put("assets", new JSONArray().put(asset));
        JSONObject metadata = new JSONObject().put("channel", "native-beta").put("packageName", PACKAGE).put("signerSha256", SHA)
            .put("apkName", APK).put("apkSha256", SHA).put("versionCode", 13).put("versionName", "0.0.1");
        AndroidUpdate update = AndroidUpdate.verify(release, metadata, PACKAGE, SHA);
        check(update != null && update.releasePage.toString().equals(RELEASES + "/tag/" + TAG), "official APK URL");
        check(update.isNewerThan(12) && !update.isNewerThan(13) && !update.isNewerThan(14), "versionCode only");
        check(AndroidUpdate.verify(release, metadata, "app.fintrack.android", SHA) == null, "other native ID");
        check(AndroidUpdate.verify(release, metadata.put("channel", "regular"), PACKAGE, SHA) == null, "regular channel");
        metadata.put("channel", "native-beta");
        check(AndroidUpdate.verify(release, metadata, PACKAGE, SHA.replace('a', 'b')) == null, "different signer");
        check(AndroidUpdate.verify(release, metadata.put("versionCode", "13"), PACKAGE, SHA) == null, "string version");
        metadata.put("versionCode", 13);
        check(AndroidUpdate.verify(release.put("draft", true), metadata, PACKAGE, SHA) == null, "draft");
        release.put("draft", false);
        check(AndroidUpdate.verify(release.put("tag_name", "windows-v1.1.1"), metadata, PACKAGE, SHA) == null, "other channel");
        release.put("tag_name", TAG);
        asset.put("digest", "sha256:" + SHA.replace('a', 'b'));
        check(AndroidUpdate.verify(release, metadata, PACKAGE, SHA) == null, "wrong asset digest");
        asset.put("digest", "sha256:" + SHA);
        asset.put("browser_download_url", "https://example.org/" + APK);
        check(AndroidUpdate.verify(release, metadata, PACKAGE, SHA) == null, "outside release host");

        JSONObject custom = new JSONObject().put("id", "custom-budget").put("category", "Kopi");
        JSONObject untouched = new JSONObject().put("id", "bill-budget").put("category", "Tagihan");
        JSONArray budgets = new JSONArray().put(custom).put(untouched);
        JSONObject entry = new JSONObject().put("id", "entry").put("category", "KOPI");
        JSONObject schedule = new JSONObject().put("id", "schedule").put("category", "Kopi");
        JSONObject snapshot = new JSONObject().put("budgets", budgets)
            .put("entries", new JSONArray().put(entry)).put("recurring", new JSONArray().put(schedule));
        try {
            FinanceRecords.removeCategory(snapshot, "Kopi");
            throw new AssertionError("used transaction deleted");
        } catch (IOException refused) {
            check(refused.getMessage().contains("transaksi") && budgets.length() == 2
                && snapshot.getJSONArray("entries").getJSONObject(0).equals(entry), "transaction preserved");
        }
        snapshot.put("entries", new JSONArray());
        try {
            FinanceRecords.removeCategory(snapshot, "Kopi");
            throw new AssertionError("used schedule deleted");
        } catch (IOException refused) {
            check(refused.getMessage().contains("jadwal") && budgets.length() == 2, "schedule preserved");
        }
        snapshot.put("recurring", new JSONArray());
        FinanceRecords.removeCategory(snapshot, "kopi");
        check(budgets.length() == 1 && budgets.getJSONObject(0).equals(untouched), "only matching budget removed");
        System.out.println("Settings security checks passed");
    }
}
