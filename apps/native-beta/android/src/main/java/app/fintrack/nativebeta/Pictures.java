package app.fintrack.nativebeta;

import android.content.ContentResolver;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;

final class Pictures {
    private static final int MAX_IMAGE_BYTES = 256 * 1024;

    static Bitmap avatar(String uri) {
        if (uri == null || uri.length() > 350_000 || !uri.startsWith("data:image/")) return null;
        int separator = uri.indexOf(',');
        if (separator < 0) return null;
        try { return decode(Base64.decode(uri.substring(separator + 1), Base64.DEFAULT), 160, 4096); }
        catch (IllegalArgumentException | IOException invalid) { return null; }
    }

    static String profilePhoto(ContentResolver resolver, Uri uri) throws IOException {
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) throw new IOException("Pilih berkas foto dari perangkat.");
        byte[] bytes;
        try (InputStream input = resolver.openInputStream(uri); ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            if (input == null) throw new IOException("Foto tidak dapat dibaca.");
            byte[] chunk = new byte[8192];
            for (int size; (size = input.read(chunk)) != -1;) {
                if (buffer.size() + size > 10 * 1024 * 1024) throw new IOException("Foto maksimal 10 MB.");
                buffer.write(chunk, 0, size);
            }
            bytes = buffer.toByteArray();
        }
        Bitmap decoded = decode(bytes, 448, 16_384);
        int side = Math.min(decoded.getWidth(), decoded.getHeight());
        Bitmap crop = Bitmap.createBitmap(decoded, (decoded.getWidth() - side) / 2, (decoded.getHeight() - side) / 2, side, side);
        int target = Math.min(side, 224);
        Bitmap square = Bitmap.createScaledBitmap(crop, target, target, true);
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        if (!square.compress(Bitmap.CompressFormat.PNG, 100, output) || output.size() > MAX_IMAGE_BYTES) {
            throw new IOException("Foto belum bisa disimpan.");
        }
        return "data:image/png;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
    }

    private static Bitmap decode(byte[] bytes, int target, int maximum) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        if (options.outWidth <= 0 || options.outHeight <= 0 || Math.max(options.outWidth, options.outHeight) > maximum) {
            throw new IOException("Gunakan foto JPG, PNG, atau WebP dengan dimensi yang valid.");
        }
        options.inSampleSize = 1;
        while (Math.max(options.outWidth, options.outHeight) / options.inSampleSize > target * 2) options.inSampleSize *= 2;
        options.inJustDecodeBounds = false;
        Bitmap image = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        if (image == null) throw new IOException("Foto tidak dapat dibaca.");
        return image;
    }
}
