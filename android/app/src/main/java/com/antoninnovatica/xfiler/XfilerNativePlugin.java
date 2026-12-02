/*
 * Xfiler native bridge for Android — AntonInnovaticA Labs, Tirunelveli, Tamil Nadu, India
 * All-files access, ranged reads/writes (for streaming encryption), storage stats, open-with.
 */
package com.antoninnovatica.xfiler;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.provider.Settings;
import android.util.Base64;
import android.view.WindowManager;
import android.webkit.MimeTypeMap;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.RandomAccessFile;
import java.security.SecureRandom;

@CapacitorPlugin(name = "XfilerNative")
public class XfilerNativePlugin extends Plugin {

    private boolean granted() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) return Environment.isExternalStorageManager();
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void paths(PluginCall call) {
        JSObject r = new JSObject();
        r.put("files", getContext().getFilesDir().getAbsolutePath());
        r.put("external", Environment.getExternalStorageDirectory().getAbsolutePath());
        call.resolve(r);
    }

    @PluginMethod
    public void hasAllFilesAccess(PluginCall call) {
        JSObject r = new JSObject(); r.put("granted", granted()); call.resolve(r);
    }

    @PluginMethod
    public void requestAllFilesAccess(PluginCall call) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception e) {
                Intent i = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            }
        } else {
            ActivityCompat.requestPermissions(getActivity(), new String[]{Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE}, 4711);
        }
        call.resolve();
    }

    @PluginMethod
    public void readRange(PluginCall call) {
        String path = call.getString("path");
        long offset = call.getLong("offset", 0L);
        int length = call.getInt("length", 65536);
        if (path == null) { call.reject("path required"); return; }
        if (length < 0 || length > 16 * 1024 * 1024) { call.reject("length out of range"); return; }
        try (RandomAccessFile f = new RandomAccessFile(new File(path), "r")) {
            long size = f.length();
            if (offset >= size) { JSObject r = new JSObject(); r.put("data", ""); r.put("size", size); call.resolve(r); return; }
            int n = (int) Math.min(length, size - offset);
            byte[] buf = new byte[n];
            f.seek(offset);
            f.readFully(buf);
            JSObject r = new JSObject();
            r.put("data", Base64.encodeToString(buf, Base64.NO_WRAP));
            r.put("size", size);
            call.resolve(r);
        } catch (Exception e) { call.reject(e.getMessage(), e); }
    }

    @PluginMethod
    public void writeChunk(PluginCall call) {
        String path = call.getString("path");
        String data = call.getString("data", "");
        boolean truncate = Boolean.TRUE.equals(call.getBoolean("truncate", false));
        if (path == null) { call.reject("path required"); return; }
        try {
            File f = new File(path);
            File parent = f.getParentFile();
            if (parent != null && !parent.exists()) parent.mkdirs();
            try (FileOutputStream out = new FileOutputStream(f, !truncate)) {
                if (data != null && !data.isEmpty()) out.write(Base64.decode(data, Base64.NO_WRAP));
                out.getFD().sync();
            }
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage(), e); }
    }

    @PluginMethod
    public void overwrite(PluginCall call) {
        String path = call.getString("path");
        if (path == null) { call.reject("path required"); return; }
        try (RandomAccessFile f = new RandomAccessFile(new File(path), "rw")) {
            long size = f.length();
            byte[] buf = new byte[1 << 20];
            new SecureRandom().nextBytes(buf);
            for (long off = 0; off < size; off += buf.length) {
                f.seek(off);
                f.write(buf, 0, (int) Math.min(buf.length, size - off));
            }
            f.getFD().sync();
            call.resolve();
        } catch (Exception e) { call.reject(e.getMessage(), e); }
    }

    @PluginMethod
    public void statfs(PluginCall call) {
        String path = call.getString("path", Environment.getExternalStorageDirectory().getAbsolutePath());
        StatFs s = new StatFs(path);
        JSObject r = new JSObject();
        r.put("total", s.getTotalBytes());
        r.put("free", s.getAvailableBytes());
        call.resolve(r);
    }

    @PluginMethod
    public void openWith(PluginCall call) {
        String path = call.getString("path");
        if (path == null) { call.reject("path required"); return; }
        try {
            File f = new File(path);
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            String ext = MimeTypeMap.getFileExtensionFromUrl(Uri.fromFile(f).toString()).toLowerCase();
            String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, mime != null ? mime : "*/*");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(Intent.createChooser(i, "Open with").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            call.resolve();
        } catch (ActivityNotFoundException e) { call.reject("No app can open this file");
        } catch (Exception e) { call.reject(e.getMessage(), e); }
    }

    /** Block screenshots / recents thumbnail while sensitive screens (vault) are open. */
    @PluginMethod
    public void setSecure(PluginCall call) {
        final boolean on = Boolean.TRUE.equals(call.getBoolean("on", true));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }
}
