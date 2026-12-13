package app.fintrack.nativebeta;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class AndroidUpdate {
    private static final String REPO = "https://github.com/Reliaaaa/FinTrack-Web";
    private static final String RELEASES = "https://api.github.com/repos/Reliaaaa/FinTrack-Web/releases?per_page=30";
    private static final String METADATA = "FinTrack-Android-Update.json";
    private static final String CHANNEL = "native-beta";

    final long versionCode;
    final String versionName;
    final URI releasePage;

    private AndroidUpdate(long versionCode, String versionName, String tag) {
        this.versionCode = versionCode;
        this.versionName = versionName;
        this.releasePage = URI.create(REPO + "/releases/tag/" + tag);
    }

    boolean isNewerThan(long installedVersionCode) { return versionCode > installedVersionCode; }

    static AndroidUpdate check(String packageName, String signerSha256) throws IOException, JSONException {
        JSONArray releases = new JSONArray(fetch(URI.create(RELEASES), 1024 * 1024, false));
        AndroidUpdate newest = null;
        for (int index = 0; index < releases.length(); index++) {
            JSONObject release = releases.getJSONObject(index);
            String tag = release.optString("tag_name");
            if (!isNativeRelease(release, tag)) continue;
            String metadataUrl = downloadUrl(tag, METADATA);
            JSONObject metadata = findAsset(release, METADATA, metadataUrl);
            if (metadata == null) continue;
            String content = fetch(URI.create(metadataUrl), 16 * 1024, true);
            if (!("sha256:" + sha256(content)).equalsIgnoreCase(metadata.optString("digest"))) continue;
            JSONObject manifest = new JSONObject(content);
            AndroidUpdate candidate = verify(release, manifest, packageName, signerSha256);
            if (candidate != null && (newest == null || candidate.versionCode > newest.versionCode)) newest = candidate;
        }
        return newest;
    }

    static AndroidUpdate verify(JSONObject release, JSONObject manifest, String packageName, String signerSha256) {
        String tag = release.optString("tag_name");
        if (!isNativeRelease(release, tag)
            || !CHANNEL.equals(manifest.optString("channel"))
            || !manifest.optString("packageName").equals(packageName)
            || !validDigest(signerSha256)
            || !signerSha256.equalsIgnoreCase(manifest.optString("signerSha256"))) return null;
        Object code = manifest.opt("versionCode");
        if (!(code instanceof Integer || code instanceof Long)) return null;
        long versionCode = ((Number) code).longValue();
        String versionName = manifest.optString("versionName");
        String apkName = manifest.optString("apkName");
        String sha = manifest.optString("apkSha256");
        if (versionCode <= 0 || versionCode > 2_100_000_000L
            || !versionName.matches("[A-Za-z0-9][A-Za-z0-9._+-]{0,47}")
            || !apkName.matches("FinTrack-Android-[A-Za-z0-9][A-Za-z0-9._+-]{0,47}\\.apk")
            || !validDigest(sha)) return null;
        JSONObject apk = findAsset(release, apkName, downloadUrl(tag, apkName));
        if (apk == null) return null;
        if (!("sha256:" + sha).equalsIgnoreCase(apk.optString("digest"))) return null;
        return new AndroidUpdate(versionCode, versionName, tag);
    }

    private static String sha256(String content) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(64);
            for (byte value : digest) hex.append(String.format(Locale.ROOT, "%02x", value & 255));
            return hex.toString();
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static boolean validDigest(String digest) { return digest.matches("[a-fA-F0-9]{64}"); }

    private static boolean isNativeRelease(JSONObject release, String tag) {
        return !release.optBoolean("draft", true) && !release.optBoolean("prerelease", true)
            && tag.matches("android-v[0-9]+\\.[0-9]+\\.[0-9]+");
    }

    private static JSONObject findAsset(JSONObject release, String name, String url) {
        JSONArray assets = release.optJSONArray("assets");
        if (assets == null) return null;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.optJSONObject(i);
            if (asset != null && name.equals(asset.optString("name"))
                && url.equals(asset.optString("browser_download_url"))
                && "uploaded".equals(asset.optString("state")) && asset.optLong("size") > 0) return asset;
        }
        return null;
    }

    private static String downloadUrl(String tag, String asset) { return REPO + "/releases/download/" + tag + "/" + asset; }

    private static String fetch(URI uri, int limit, boolean asset) throws IOException {
        for (int redirect = 0; redirect <= 2; redirect++) {
            String host = uri.getHost();
            boolean allowed = asset ? "github.com".equals(host) || "release-assets.githubusercontent.com".equals(host)
                : "api.github.com".equals(host);
            if (!allowed || !"https".equals(uri.getScheme()) || uri.getPort() != -1 || uri.getUserInfo() != null) {
                throw new IOException("Alamat informasi pembaruan tidak valid.");
            }
            HttpsURLConnection connection = (HttpsURLConnection) uri.toURL().openConnection();
            try {
                connection.setConnectTimeout(6000);
                connection.setReadTimeout(6000);
                connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("Accept", "application/json");
                int status = connection.getResponseCode();
                if (asset && (status == 301 || status == 302 || status == 303 || status == 307 || status == 308)) {
                    String location = connection.getHeaderField("Location");
                    if (location == null) throw new IOException("Informasi pembaruan tidak tersedia.");
                    uri = uri.resolve(location);
                    continue;
                }
                if (status != 200) throw new IOException("Informasi pembaruan tidak tersedia.");
                try (InputStream input = connection.getInputStream();
                     ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                    byte[] bytes = new byte[8192];
                    for (int len; (len = input.read(bytes)) != -1;) {
                        if (output.size() + len > limit) throw new IOException("Informasi pembaruan melebihi batas.");
                        output.write(bytes, 0, len);
                    }
                    return new String(output.toByteArray(), StandardCharsets.UTF_8);
                }
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("Terlalu banyak pengalihan saat memeriksa pembaruan.");
    }
}
