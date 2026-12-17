package by.finance.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.util.Base64;
import org.json.JSONArray;
import java.io.*;
import java.util.HashSet;
import java.util.UUID;

/** Photos of receipts: private files, scaled down so they do not fill the phone. */
final class Photos {
    private static final int SIDE = 1600;

    static File dir(Context c) {
        File d = new File(c.getFilesDir(), "photos");
        d.mkdirs();
        return d;
    }

    /** Where the camera app writes before the picture is processed. */
    static File capture(Context c) {
        return new File(c.getCacheDir(), "capture.jpg");
    }

    /** Stores an upright, smaller copy of an image file and returns its name, or "" on failure. */
    static String add(Context c, File source) {
        try {
            BitmapFactory.Options o = new BitmapFactory.Options();
            o.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(source.getPath(), o);
            int big = Math.max(o.outWidth, o.outHeight);
            if (big <= 0) return "";
            o.inJustDecodeBounds = false;
            o.inSampleSize = 1;
            while (big / (o.inSampleSize * 2) >= SIDE) o.inSampleSize *= 2;
            Bitmap b = BitmapFactory.decodeFile(source.getPath(), o);
            Matrix m = new Matrix();
            float k = Math.min(1f, (float) SIDE / Math.max(b.getWidth(), b.getHeight()));
            m.postScale(k, k);
            int turn = new ExifInterface(source.getPath()).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1);
            if (turn == ExifInterface.ORIENTATION_ROTATE_90) m.postRotate(90);
            else if (turn == ExifInterface.ORIENTATION_ROTATE_180) m.postRotate(180);
            else if (turn == ExifInterface.ORIENTATION_ROTATE_270) m.postRotate(270);
            b = Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
            String name = UUID.randomUUID() + ".jpg";
            File file = new File(dir(c), name);
            FileOutputStream out = new FileOutputStream(file);
            boolean ok;
            try {
                ok = b.compress(Bitmap.CompressFormat.JPEG, 82, out);
            } finally {
                out.close();
            }
            if (!ok) file.delete();
            return ok ? name : "";
        } catch (Exception | OutOfMemoryError e) {
            return "";
        }
    }

    static String dataUrl(Context c, String name) {
        if (!name.matches("[A-Za-z0-9-]+\\.jpg")) return "";
        try {
            return "data:image/jpeg;base64," + Base64.encodeToString(
                    Io.readAll(new FileInputStream(new File(dir(c), name))), Base64.NO_WRAP);
        } catch (IOException e) {
            return "";
        }
    }

    /** Deletes every photo whose name is not in the list. */
    static void keepOnly(Context c, JSONArray names) {
        HashSet<String> keep = new HashSet<>();
        for (int i = 0; i < names.length(); i++) keep.add(names.optString(i));
        File[] files = dir(c).listFiles();
        if (files != null) for (File f : files) if (!keep.contains(f.getName())) f.delete();
    }
}
