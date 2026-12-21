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
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.ThumbnailUtils;
import android.util.Size;
import com.getcapacitor.JSArray;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.FileInputStream;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.PriorityQueue;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;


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
        } catch (Throwable e) { call.reject(errText(e)); }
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
        } catch (Throwable e) { call.reject(errText(e)); }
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
        } catch (Throwable e) { call.reject(errText(e)); }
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
        } catch (Throwable e) { call.reject(errText(e)); }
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

    /* ======================= Native fast paths (scan, list, hash, thumbnails) ======================= */

    private final ExecutorService pool = Executors.newFixedThreadPool(2);
    private final Map<String, Boolean> cancelled = new ConcurrentHashMap<>();

    /** Never let a background failure (incl. OutOfMemoryError) kill the app — report it to JS instead. */
    private static String errText(Throwable e) { String m = e.getMessage(); return e.getClass().getSimpleName() + (m != null ? ": " + m : ""); }

    private static boolean skipDir(File d) {
        String p = d.getAbsolutePath();
        // App sandboxes and OBB blobs: huge, mostly unreadable, never user files
        return p.endsWith("/Android/data") || p.endsWith("/Android/obb") || p.contains("/Android/data/") || p.contains("/Android/obb/");
    }
    private static String extOf(String n) { int i = n.lastIndexOf('.'); return i > 0 ? n.substring(i + 1).toLowerCase() : ""; }

    /** One-shot directory listing (much faster than per-entry bridge stats). */
    @PluginMethod
    public void listDir(PluginCall call) {
        final String path = call.getString("path");
        pool.execute(() -> {
            try {
                File[] kids = new File(path).listFiles();
                if (kids == null) { call.reject("Cannot open folder (permission?)"); return; }
                JSArray arr = new JSArray();
                for (File f : kids) {
                    JSObject o = new JSObject();
                    boolean dir = f.isDirectory();
                    o.put("name", f.getName()); o.put("isDir", dir);
                    o.put("size", dir ? 0 : f.length()); o.put("mtime", f.lastModified());
                    arr.put(o);
                }
                JSObject r = new JSObject(); r.put("items", arr); call.resolve(r);
            } catch (Throwable e) { call.reject(errText(e)); }
        });
    }

    @PluginMethod
    public void cancelScan(PluginCall call) { String id = call.getString("id"); if (id != null) cancelled.put(id, true); call.resolve(); }

    /**
     * Walks a tree natively on a background thread and returns only what the caller needs.
     * mode: counts | analyze | search | category | cleaner | sizes | list
     * extMap: { ext: category } (passed from JS so both platforms share one table)
     */
    @PluginMethod
    public void scan(PluginCall call) {
        final String root = call.getString("root");
        final String mode = call.getString("mode", "counts");
        final String id = call.getString("id", "");
        final String query = call.getString("query", "").toLowerCase();
        final String cat = call.getString("cat", "");
        final boolean hidden = Boolean.TRUE.equals(call.getBoolean("showHidden", false));
        final int limit = call.getInt("limit", 5000);
        final String skipPrefix = call.getString("skipPrefix", "\u0000");
        final String downloadDir = call.getString("downloadDir", "\u0000");
        final JSObject extMapJs = call.getObject("extMap", new JSObject());
        final JSArray rulesJs = call.getArray("rules", new JSArray());
        final int keep = call.getInt("keep", 300);
        pool.execute(() -> {
            try {
                Map<String, String> extMap = new HashMap<>();
                Iterator<String> keys = extMapJs.keys();
                while (keys.hasNext()) { String k = keys.next(); extMap.put(k, extMapJs.getString(k)); }

                Map<String, long[]> byCat = new HashMap<>();           // cat -> {count, bytes}
                Map<String, Long> topFolders = new HashMap<>();
                PriorityQueue<long[]> largestQ = new PriorityQueue<>((a, b) -> Long.compare(a[0], b[0]));
                ArrayList<String> largestPaths = new ArrayList<>();
                JSArray hits = new JSArray();
                Map<Long, ArrayList<String>> bySize = new HashMap<>();
                JSArray cTemp = new JSArray(), cLogs = new JSArray(), cEmpty = new JSArray(), cOld = new JSArray(), cThumbs = new JSArray();
                long files = 0, dirs = 0, bytes = 0; int hitCount = 0;
                // classification rules (same table as src/core/classify.js)
                int nr = rulesJs.length();
                String[] rId = new String[nr]; Pattern[] rRe = new Pattern[nr]; Set<String>[] rExt = new Set[nr]; Set<String>[] rCat = new Set[nr];
                long[] rMin = new long[nr], rOlder = new long[nr], rNewer = new long[nr], rCount = new long[nr], rBytes = new long[nr];
                ArrayList<PriorityQueue<Object[]>> rItems = new ArrayList<>();
                for (int i = 0; i < nr; i++) {
                    JSONObject r = rulesJs.getJSONObject(i);
                    rId[i] = r.getString("id");
                    String pat = r.optString("path", ""); rRe[i] = pat.isEmpty() ? null : Pattern.compile(pat);
                    rExt[i] = new HashSet<>(); JSONArray ea = r.optJSONArray("ext"); if (ea != null) for (int k = 0; k < ea.length(); k++) rExt[i].add(ea.getString(k));
                    rCat[i] = new HashSet<>(); JSONArray ca = r.optJSONArray("cats"); if (ca != null) for (int k = 0; k < ca.length(); k++) rCat[i].add(ca.getString(k));
                    rMin[i] = r.optLong("minSize", 0); rOlder[i] = r.optLong("olderDays", 0) * 86400000L; rNewer[i] = r.optLong("newerDays", 0) * 86400000L;
                    rItems.add(new PriorityQueue<>((a, b) -> Long.compare((Long) a[0], (Long) b[0])));
                }
                long now = System.currentTimeMillis();
                String rootAbs = new File(root).getAbsolutePath();

                ArrayDeque<File> stack = new ArrayDeque<>();
                stack.push(new File(root));
                outer:
                while (!stack.isEmpty()) {
                    if (cancelled.containsKey(id)) break;
                    File d = stack.pop();
                    File[] kids = d.listFiles();
                    if (kids == null) continue;
                    if (mode.equals("cleaner") && kids.length == 0 && !d.getAbsolutePath().equals(rootAbs)) {
                        cEmpty.put(entry(d, 0));
                    }
                    for (File f : kids) {
                        String name = f.getName();
                        String ap = f.getAbsolutePath();
                        if (ap.startsWith(skipPrefix)) continue;
                        boolean isHidden = name.startsWith(".");
                        if (f.isDirectory()) {
                            if (skipDir(f) || name.equals(".xfq")) continue;
                            if (isLink(ap)) continue;
                            dirs++;
                            if (mode.equals("cleaner") && name.equalsIgnoreCase(".thumbnails")) { cThumbs.put(entry(f, dirSize(f))); continue; }
                            if (!hidden && isHidden && !mode.equals("analyze")) continue;
                            if (mode.equals("search") && name.toLowerCase().contains(query)) {
                                hits.put(entry(f, 0, true)); if (++hitCount >= limit) break outer;
                            }
                            stack.push(f);
                            continue;
                        }
                        if (!hidden && isHidden && !mode.equals("analyze")) continue;
                        long sz = f.length(); files++; bytes += sz;
                        String c = extMap.get(extOf(name)); if (c == null) c = "other";
                        switch (mode) {
                            case "counts": { long[] v = byCat.get(c); if (v == null) byCat.put(c, v = new long[2]); v[0]++; v[1] += sz; break; }
                            case "analyze": {
                                long[] v = byCat.get(c); if (v == null) byCat.put(c, v = new long[2]); v[0]++; v[1] += sz;
                                String rel = ap.substring(Math.min(ap.length(), rootAbs.length() + 1));
                                int slash = rel.indexOf('/');
                                if (slash > 0) { String top = rootAbs + "/" + rel.substring(0, slash); Long t = topFolders.get(top); topFolders.put(top, (t == null ? 0 : t) + sz); }
                                largestPaths.add(ap); largestQ.add(new long[]{sz, largestPaths.size() - 1});
                                if (largestQ.size() > 100) largestQ.poll();
                                break;
                            }
                            case "search": if (name.toLowerCase().contains(query)) { hits.put(entry(f, sz)); if (++hitCount >= limit) break outer; } break;
                            case "category": if (c.equals(cat)) { hits.put(entry(f, sz)); if (++hitCount >= limit) break outer; } break;
                            case "sizes": if (sz >= 1024) { ArrayList<String> l = bySize.get(sz); if (l == null) bySize.put(sz, l = new ArrayList<>()); l.add(ap); } break;
                            case "list": hits.put(entry(f, sz)); if (++hitCount >= limit) break outer; break;
                            case "classify": {
                                String lp = ap.toLowerCase(); String ex = extOf(name); long mt = f.lastModified();
                                for (int i = 0; i < nr; i++) {
                                    if (rRe[i] != null && !rRe[i].matcher(lp).find()) continue;
                                    if (!rExt[i].isEmpty() && !rExt[i].contains(ex)) continue;
                                    if (!rCat[i].isEmpty() && !rCat[i].contains(c)) continue;
                                    if (sz < rMin[i]) continue;
                                    if (rOlder[i] > 0 && now - mt < rOlder[i]) continue;
                                    if (rNewer[i] > 0 && now - mt > rNewer[i]) continue;
                                    rCount[i]++; rBytes[i] += sz;
                                    PriorityQueue<Object[]> q = rItems.get(i); q.add(new Object[]{mt, ap, sz});
                                    if (q.size() > keep) q.poll();
                                }
                                break;
                            }
                            case "cleaner": {
                                String ln = name.toLowerCase();
                                if (ln.matches(".*\\.(log|tmp|temp|bak|old|part|crdownload)$")) cLogs.put(entry(f, sz));
                                else if (ap.matches(".*/(cache|\\.cache|temp|tmp)/.*")) cTemp.put(entry(f, sz));
                                else if (ap.startsWith(downloadDir) && now - f.lastModified() > 90L * 86400000L && sz > 5L * 1024 * 1024) cOld.put(entry(f, sz));
                                break;
                            }
                        }
                        if (files % 3000 == 0) { JSObject pr = new JSObject(); pr.put("id", id); pr.put("scanned", files); pr.put("bytes", bytes); notifyListeners("scanProgress", pr); }
                    }
                }
                boolean wasCancelled = cancelled.remove(id) != null;
                JSObject r = new JSObject();
                r.put("files", files); r.put("dirs", dirs); r.put("bytes", bytes); r.put("cancelled", wasCancelled);
                JSObject cats = new JSObject();
                for (Map.Entry<String, long[]> e : byCat.entrySet()) { JSObject v = new JSObject(); v.put("count", e.getValue()[0]); v.put("bytes", e.getValue()[1]); cats.put(e.getKey(), v); }
                r.put("byCat", cats);
                if (mode.equals("analyze")) {
                    ArrayList<long[]> l = new ArrayList<>(largestQ);
                    Collections.sort(l, (a, b) -> Long.compare(b[0], a[0]));
                    JSArray big = new JSArray();
                    for (long[] x : l) big.put(entry(new File(largestPaths.get((int) x[1])), x[0]));
                    r.put("largest", big);
                    ArrayList<Map.Entry<String, Long>> fl = new ArrayList<>(topFolders.entrySet());
                    Collections.sort(fl, (a, b) -> Long.compare(b.getValue(), a.getValue()));
                    JSArray fa = new JSArray();
                    for (int i = 0; i < Math.min(30, fl.size()); i++) { JSObject o = new JSObject(); o.put("path", fl.get(i).getKey()); o.put("name", new File(fl.get(i).getKey()).getName()); o.put("size", fl.get(i).getValue()); fa.put(o); }
                    r.put("folders", fa);
                }
                if (mode.equals("sizes")) {
                    JSArray g = new JSArray();
                    for (Map.Entry<Long, ArrayList<String>> e : bySize.entrySet()) {
                        if (e.getValue().size() < 2) continue;
                        JSObject o = new JSObject(); o.put("size", e.getKey()); o.put("paths", new JSArray(e.getValue())); g.put(o);
                    }
                    r.put("groups", g);
                }
                if (mode.equals("cleaner")) {
                    JSObject cl = new JSObject(); cl.put("temp", cTemp); cl.put("logs", cLogs); cl.put("empty", cEmpty); cl.put("oldDownloads", cOld); cl.put("thumbs", cThumbs);
                    r.put("cleaner", cl);
                }
                if (mode.equals("classify")) {
                    JSObject cols = new JSObject();
                    for (int i = 0; i < nr; i++) {
                        ArrayList<Object[]> l = new ArrayList<>(rItems.get(i));
                        Collections.sort(l, (a, b) -> Long.compare((Long) b[0], (Long) a[0]));
                        JSArray items = new JSArray();
                        for (Object[] x : l) items.put(entry(new File((String) x[1]), (Long) x[2], false));
                        JSObject v = new JSObject(); v.put("count", rCount[i]); v.put("bytes", rBytes[i]); v.put("items", items);
                        cols.put(rId[i], v);
                    }
                    r.put("collections", cols);
                }
                r.put("items", hits);
                call.resolve(r);
            } catch (Throwable e) { cancelled.remove(id); call.reject(errText(e)); }
        });
    }
    private static boolean isLink(String p) {
        try { return android.system.OsConstants.S_ISLNK(android.system.Os.lstat(p).st_mode); } catch (Exception e) { return false; }
    }
    private static JSObject entry(File f, long sz) { return entry(f, sz, f.isDirectory()); }
    private static JSObject entry(File f, long sz, boolean dir) {
        JSObject o = new JSObject();
        o.put("path", f.getAbsolutePath()); o.put("name", f.getName()); o.put("size", sz); o.put("mtime", f.lastModified()); o.put("isDir", dir);
        return o;
    }
    private static long dirSize(File d) {
        long t = 0; ArrayDeque<File> st = new ArrayDeque<>(); st.push(d);
        while (!st.isEmpty()) { File[] k = st.pop().listFiles(); if (k == null) continue; for (File f : k) { if (f.isDirectory()) st.push(f); else t += f.length(); } }
        return t;
    }

    /** Native streaming SHA-256 (no base64 bridge traffic). */
    @PluginMethod
    public void hash(PluginCall call) {
        final String path = call.getString("path");
        pool.execute(() -> {
            try (FileInputStream in = new FileInputStream(path)) {
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                byte[] buf = new byte[1 << 20]; int n;
                while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
                StringBuilder sb = new StringBuilder();
                for (byte b : md.digest()) sb.append(String.format("%02x", b));
                JSObject r = new JSObject(); r.put("hash", sb.toString()); call.resolve(r);
            } catch (Throwable e) { call.reject(errText(e)); }
        });
    }

    /** Small cached JPEG thumbnail for grids (decoding full photos in the WebView is slow). */
    @PluginMethod
    public void thumb(PluginCall call) {
        final String path = call.getString("path");
        final int px = call.getInt("size", 256);
        pool.execute(() -> {
            try {
                File src = new File(path);
                String key = Integer.toHexString((path + ":" + src.lastModified() + ":" + px).hashCode());
                File dir = new File(getContext().getCacheDir(), "thumbs"); dir.mkdirs();
                File out = new File(dir, key + ".jpg");
                if (!out.exists()) {
                    Bitmap bm = null;
                    String ext = extOf(src.getName());
                    boolean video = ext.matches("mp4|mkv|mov|avi|webm|m4v|3gp");
                    if (Build.VERSION.SDK_INT >= 29) {
                        bm = video ? ThumbnailUtils.createVideoThumbnail(src, new Size(px, px), null)
                                   : ThumbnailUtils.createImageThumbnail(src, new Size(px, px), null);
                    } else if (!video) {
                        BitmapFactory.Options o = new BitmapFactory.Options(); o.inJustDecodeBounds = true;
                        BitmapFactory.decodeFile(path, o);
                        int s = 1; while (o.outWidth / (s * 2) >= px && o.outHeight / (s * 2) >= px) s *= 2;
                        BitmapFactory.Options o2 = new BitmapFactory.Options(); o2.inSampleSize = s;
                        bm = BitmapFactory.decodeFile(path, o2);
                    }
                    if (bm == null) { call.reject("No thumbnail"); return; }
                    try (FileOutputStream fo = new FileOutputStream(out)) { bm.compress(Bitmap.CompressFormat.JPEG, 82, fo); }
                    bm.recycle();
                }
                JSObject r = new JSObject(); r.put("path", out.getAbsolutePath()); call.resolve(r);
            } catch (Throwable e) { call.reject(errText(e)); }
        });
    }
}
