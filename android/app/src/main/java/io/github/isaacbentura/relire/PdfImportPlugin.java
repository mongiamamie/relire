package io.github.isaacbentura.relire;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Build;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning;
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Importe des PDF dans l'espace privé de l'application.
 *
 * Android ne garantit l'accès à un fichier reçu que pendant un temps limité : on en garde donc
 * une copie, nommée d'après l'empreinte de son contenu. Rouvrir le même PDF ne crée pas de doublon.
 * Aucune autorisation de stockage n'est nécessaire.
 */
@CapacitorPlugin(name = "PdfImport")
public class PdfImportPlugin extends Plugin {

    private static final String HANDLED = "relire.handled";
    /** PDF annoté, préparé pour un partage, une impression ou un enregistrement. */
    private static final String OUTGOING = "export";

    private ActivityResultLauncher<IntentSenderRequest> scanner;
    private PluginCall scanCall;

    @Override
    public void load() {
        scanner = getBridge().registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::scanResult);
        Intent intent = getActivity().getIntent();
        boolean fromHistory = intent != null && (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (!fromHistory) receive(intent);
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        receive(intent);
    }

    @PluginMethod
    public void pick(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        if ("image".equals(call.getString("only"))) {
            intent.setType("image/*");
        } else {
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/pdf", "image/*" });
        }
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        startActivityForResult(call, intent, "pickResult");
    }

    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        List<Uri> uris = new ArrayList<>();
        if (result.getResultCode() == Activity.RESULT_OK && data != null) {
            ClipData clip = data.getClipData();
            if (clip != null) {
                for (int i = 0; i < clip.getItemCount(); i++) uris.add(clip.getItemAt(i).getUri());
            } else if (data.getData() != null) {
                uris.add(data.getData());
            }
        }
        if (uris.isEmpty()) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        getBridge().execute(() -> {
            try {
                call.resolve(importAll(uris));
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "COPY_FAILED" : e.getMessage());
            }
        });
    }

    /** Importe chaque fichier. Échoue seulement si aucun n'a pu être lu ; sinon les échecs sont comptés. */
    private JSObject importAll(List<Uri> uris) throws Exception {
        File[] old = images().listFiles();
        if (old != null) for (File file : old) file.delete();
        JSArray items = new JSArray();
        int failed = 0;
        Exception first = null;
        for (Uri uri : uris) {
            try {
                String type = getContext().getContentResolver().getType(uri);
                items.put(type != null && type.startsWith("image/") ? importImage(uri, type) : importPdf(uri));
            } catch (Exception e) {
                failed++;
                if (first == null) first = e;
            }
        }
        if (first != null && failed == uris.size()) throw first;
        JSObject result = new JSObject();
        result.put("items", items);
        result.put("failed", failed);
        return result;
    }

    private File images() {
        return new File(getContext().getCacheDir(), "images");
    }

    /** Copie provisoire d'une image, que l'interface convertit ensuite en page PDF. */
    private JSObject importImage(Uri uri, String type) throws IOException {
        File dir = images();
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("COPY_FAILED");
        File target = File.createTempFile("image", ".img", dir);
        boolean readable = Arrays.asList("image/jpeg", "image/png", "image/webp", "image/gif", "image/bmp").contains(type);
        if (readable) {
            try (
                InputStream in = getContext().getContentResolver().openInputStream(uri);
                OutputStream out = new FileOutputStream(target)
            ) {
                if (in == null) throw new IOException("COPY_FAILED");
                byte[] buffer = new byte[65536];
                int n;
                while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
            }
        } else {
            // HEIC et autres formats que l'interface ne lit pas : Android les décode.
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) throw new IOException("BAD_IMAGE");
            Bitmap bitmap = ImageDecoder.decodeBitmap(
                ImageDecoder.createSource(getContext().getContentResolver(), uri),
                (decoder, info, source) -> {
                    decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                    int side = Math.max(info.getSize().getWidth(), info.getSize().getHeight());
                    if (side > 2200) decoder.setTargetSize(
                        Math.max(1, info.getSize().getWidth() * 2200 / side),
                        Math.max(1, info.getSize().getHeight() * 2200 / side)
                    );
                }
            );
            try (OutputStream out = new FileOutputStream(target)) {
                bitmap.compress(Bitmap.CompressFormat.JPEG, 92, out);
            } finally {
                bitmap.recycle();
            }
        }
        JSObject result = new JSObject();
        result.put("image", target.getAbsolutePath());
        result.put("name", displayName(uri));
        return result;
    }

    @PluginMethod
    public void locate(PluginCall call) {
        File file = fileFor(call.getString("id"));
        if (file == null || !file.isFile()) {
            call.reject("GONE");
            return;
        }
        JSObject result = new JSObject();
        result.put("path", file.getAbsolutePath());
        call.resolve(result);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        File file = fileFor(call.getString("id"));
        if (file != null && file.exists() && !file.delete()) {
            call.reject("DELETE_FAILED");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void share(PluginCall call) {
        File file = existing(call);
        if (file == null) return;
        try {
            Uri uri = FileProvider.getUriForFile(getContext(), authority(), file, nameOf(call));
            Intent intent = new Intent(Intent.ACTION_SEND);
            intent.setType("application/pdf");
            intent.putExtra(Intent.EXTRA_STREAM, uri);
            intent.setClipData(ClipData.newRawUri(nameOf(call), uri));
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(intent, null));
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("SHARE_FAILED");
        }
    }

    @PluginMethod
    public void print(PluginCall call) {
        File file = existing(call);
        if (file == null) return;
        String name = nameOf(call);
        getActivity().runOnUiThread(() -> {
            try {
                PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                if (manager == null) {
                    call.reject("NO_PRINT");
                    return;
                }
                manager.print(name, new PdfPrintAdapter(file, name), new PrintAttributes.Builder().build());
                call.resolve();
            } catch (RuntimeException e) {
                call.reject("NO_PRINT");
            }
        });
    }

    @PluginMethod
    public void save(PluginCall call) {
        if (existing(call) == null) return;
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/pdf");
        intent.putExtra(Intent.EXTRA_TITLE, nameOf(call));
        startActivityForResult(call, intent, "saveResult");
    }

    @ActivityCallback
    private void saveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject answer = new JSObject();
        Intent data = result.getData();
        boolean chosen = result.getResultCode() == Activity.RESULT_OK && data != null && data.getData() != null;
        answer.put("cancelled", !chosen);
        if (!chosen) {
            call.resolve(answer);
            return;
        }
        Uri target = data.getData();
        getBridge().execute(() -> {
            File file = existing(call);
            if (file == null) return;
            try (InputStream in = new FileInputStream(file); OutputStream out = getContext().getContentResolver().openOutputStream(target)) {
                if (out == null) throw new IOException("SAVE_FAILED");
                byte[] buffer = new byte[65536];
                int n;
                while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
            } catch (IOException | RuntimeException e) {
                call.reject("SAVE_FAILED");
                return;
            }
            call.resolve(answer);
        });
    }

    /** Scanner de documents fourni par les services Google Play. */
    @PluginMethod
    public void scan(PluginCall call) {
        GmsDocumentScannerOptions options = new GmsDocumentScannerOptions.Builder()
            .setGalleryImportAllowed(true)
            .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_PDF)
            .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
            .build();
        scanCall = call;
        try {
            GmsDocumentScanning.getClient(options)
                .getStartScanIntent(getActivity())
                .addOnSuccessListener(sender -> scanner.launch(new IntentSenderRequest.Builder(sender).build()))
                .addOnFailureListener(e -> call.reject("NO_SCAN"));
        } catch (RuntimeException e) {
            call.reject("NO_SCAN");
        }
    }

    private void scanResult(ActivityResult result) {
        PluginCall call = scanCall;
        scanCall = null;
        GmsDocumentScanningResult scan = result.getResultCode() == Activity.RESULT_OK
            ? GmsDocumentScanningResult.fromActivityResultIntent(result.getData())
            : null;
        if (call == null) return;
        if (scan == null || scan.getPdf() == null) {
            JSObject cancelled = new JSObject();
            cancelled.put("cancelled", true);
            call.resolve(cancelled);
            return;
        }
        Uri uri = scan.getPdf().getUri();
        getBridge().execute(() -> {
            try {
                call.resolve(importPdf(uri));
            } catch (Exception e) {
                call.reject("COPY_FAILED");
            }
        });
    }

    private File draft() {
        return new File(getContext().getCacheDir(), "ecriture.tmp");
    }

    /** L'interface envoie les PDF qu'elle fabrique par morceaux : writeStart, writeChunk…, writeEnd. */
    @PluginMethod
    public void writeStart(PluginCall call) {
        try (OutputStream out = new FileOutputStream(draft())) {
            out.flush();
            call.resolve();
        } catch (IOException e) {
            call.reject("COPY_FAILED");
        }
    }

    @PluginMethod
    public void writeChunk(PluginCall call) {
        try (OutputStream out = new FileOutputStream(draft(), true)) {
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("COPY_FAILED");
        }
    }

    @PluginMethod
    public void writeEnd(PluginCall call) {
        File draft = draft();
        try {
            if (Boolean.TRUE.equals(call.getBoolean("outgoing", false))) {
                File target = fileFor(OUTGOING);
                if (!folder().isDirectory() && !folder().mkdirs()) throw new IOException("COPY_FAILED");
                if (target.exists() && !target.delete()) throw new IOException("COPY_FAILED");
                if (!draft.renameTo(target)) throw new IOException("COPY_FAILED");
                JSObject result = new JSObject();
                result.put("id", OUTGOING);
                call.resolve(result);
            } else {
                call.resolve(importPdf(Uri.fromFile(draft)));
            }
        } catch (Exception e) {
            call.reject("COPY_FAILED");
        } finally {
            draft.delete();
        }
    }

    private String authority() {
        return getContext().getPackageName() + ".fileprovider";
    }

    /** PDF d'exemple servant uniquement à faire apparaître le choix d'application d'Android. */
    private Intent viewSample() throws IOException {
        File dir = new File(getContext().getFilesDir(), "exemple");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("COPY_FAILED");
        File sample = new File(dir, "exemple.pdf");
        if (!sample.isFile()) {
            try (
                InputStream in = getContext().getResources().openRawResource(R.raw.exemple);
                OutputStream out = new FileOutputStream(sample)
            ) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
            }
        }
        Intent intent = new Intent(Intent.ACTION_VIEW);
        intent.setDataAndType(FileProvider.getUriForFile(getContext(), authority(), sample), "application/pdf");
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return intent;
    }

    @PluginMethod
    public void defaultStatus(PluginCall call) {
        try {
            PackageManager manager = getContext().getPackageManager();
            ResolveInfo info = manager.resolveActivity(viewSample(), PackageManager.MATCH_DEFAULT_ONLY);
            String pkg = info == null || info.activityInfo == null ? "" : info.activityInfo.packageName;
            // Sans choix enregistré, Android répond par sa propre fenêtre de sélection.
            boolean isChooser = pkg.isEmpty() || pkg.equals("android") || pkg.endsWith("resolver") || pkg.equals("com.miui.securitycore");
            JSObject result = new JSObject();
            if (pkg.equals(getContext().getPackageName())) {
                result.put("state", "self");
            } else if (isChooser) {
                result.put("state", "none");
            } else {
                result.put("state", "other");
                result.put("pkg", pkg);
                result.put("name", info.loadLabel(manager).toString());
            }
            call.resolve(result);
        } catch (IOException | RuntimeException e) {
            call.reject("STATUS_FAILED");
        }
    }

    @PluginMethod
    public void chooseDefault(PluginCall call) {
        try {
            String pkg = call.getString("pkg");
            Intent intent = pkg == null
                ? viewSample()
                : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", pkg, null));
            getActivity().startActivity(intent);
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject("CHOOSE_FAILED");
        }
    }

    /** Le fichier demandé, ou null après avoir signalé qu'il est introuvable. */
    private File existing(PluginCall call) {
        File file = fileFor(call.getString("id"));
        if (file != null && file.isFile()) return file;
        call.reject("GONE");
        return null;
    }

    private String nameOf(PluginCall call) {
        String name = call.getString("name");
        return name == null ? "document.pdf" : name;
    }

    /** « Ouvrir avec » et « Partager » depuis une autre application. */
    private void receive(Intent intent) {
        if (intent == null || intent.getBooleanExtra(HANDLED, false)) return;
        List<Uri> uris = new ArrayList<>();
        if (Intent.ACTION_VIEW.equals(intent.getAction())) uris.add(intent.getData());
        if (Intent.ACTION_SEND.equals(intent.getAction())) uris.add(intent.getParcelableExtra(Intent.EXTRA_STREAM));
        if (Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())) {
            ArrayList<Uri> shared = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if (shared != null) uris.addAll(shared);
        }
        uris.removeIf(uri -> uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()));
        if (uris.isEmpty()) return;
        intent.putExtra(HANDLED, true);
        if (authority().equals(uris.get(0).getAuthority())) {
            JSObject sample = new JSObject();
            sample.put("sample", true);
            notifyListeners("pdfReceived", sample, true);
            return;
        }
        getBridge().execute(() -> {
            JSObject event;
            try {
                event = importAll(uris);
            } catch (Exception e) {
                event = new JSObject();
                event.put("error", e.getMessage() == null ? "COPY_FAILED" : e.getMessage());
            }
            // true : l'événement attend que l'interface soit prête.
            notifyListeners("pdfReceived", event, true);
        });
    }

    private File folder() {
        return new File(getContext().getFilesDir(), "pdf");
    }

    private File fileFor(String id) {
        return id != null && (id.equals(OUTGOING) || id.matches("[0-9a-f]{64}")) ? new File(folder(), id + ".pdf") : null;
    }

    private JSObject importPdf(Uri uri) throws Exception {
        File dir = folder();
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("COPY_FAILED");
        File temp = File.createTempFile("import", ".tmp", getContext().getCacheDir());
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] head = new byte[1024];
            int headLength = 0;
            try (
                InputStream in = getContext().getContentResolver().openInputStream(uri);
                OutputStream out = new FileOutputStream(temp)
            ) {
                if (in == null) throw new IOException("COPY_FAILED");
                byte[] buffer = new byte[65536];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    int keep = Math.min(n, head.length - headLength);
                    System.arraycopy(buffer, 0, head, headLength, keep);
                    headLength += keep;
                    digest.update(buffer, 0, n);
                    out.write(buffer, 0, n);
                }
            }
            if (!new String(head, 0, headLength, StandardCharsets.ISO_8859_1).contains("%PDF")) throw new IOException("NOT_PDF");
            StringBuilder id = new StringBuilder();
            for (byte b : digest.digest()) id.append(String.format("%02x", b & 0xff));
            File target = fileFor(id.toString());
            if (!target.exists() && !temp.renameTo(target)) throw new IOException("COPY_FAILED");
            JSObject result = new JSObject();
            result.put("id", id.toString());
            result.put("name", displayName(uri));
            return result;
        } finally {
            temp.delete();
        }
    }

    private String displayName(Uri uri) {
        String[] columns = { OpenableColumns.DISPLAY_NAME };
        try (Cursor cursor = getContext().getContentResolver().query(uri, columns, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && cursor.getString(0) != null) return cursor.getString(0);
        } catch (RuntimeException e) {
            // Certaines applications ne donnent pas le nom du fichier.
        }
        String last = uri.getLastPathSegment();
        return last == null ? "PDF" : last;
    }
}
