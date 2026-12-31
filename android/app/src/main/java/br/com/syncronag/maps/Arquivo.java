package br.com.syncronag.maps;

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** O PDF sai do aplicativo: manda por WhatsApp, e-mail ou outro, ou guarda em Downloads. */
@CapacitorPlugin(name = "Arquivo")
public class Arquivo extends Plugin {

    private static final String PDF = "application/pdf";
    private final ExecutorService fila = Executors.newSingleThreadExecutor();

    /** Só letra, número, ponto, traço: o nome vem da página. */
    static String nome(String pedido) {
        String n = pedido == null ? "" : pedido.replaceAll("[^A-Za-z0-9._-]+", "-").replaceAll("^[.-]+", "");
        if (n.toLowerCase().endsWith(".pdf")) n = n.substring(0, n.length() - 4);
        if (n.isEmpty()) n = "documento";
        return (n.length() > 80 ? n.substring(0, 80) : n) + ".pdf";
    }

    private static byte[] dados(PluginCall call) {
        byte[] b = Base64.decode(call.getString("dados", ""), Base64.DEFAULT);
        if (b.length < 5 || b[0] != '%' || b[1] != 'P' || b[2] != 'D' || b[3] != 'F') throw new IllegalArgumentException("vazio");
        return b;
    }

    @PluginMethod
    public void compartilhar(PluginCall call) {
        fila.execute(() -> {
            try {
                byte[] b = dados(call);
                File pasta = new File(getContext().getCacheDir(), "papeis");
                // os que já foram mandados não ficam ocupando o celular
                File[] velhos = pasta.listFiles();
                if (velhos != null) for (File f : velhos) if (System.currentTimeMillis() - f.lastModified() > 3_600_000) f.delete();
                if (!pasta.isDirectory() && !pasta.mkdirs()) throw new IOException("pasta");
                File arquivo = new File(pasta, nome(call.getString("nome")));
                try (OutputStream s = new FileOutputStream(arquivo)) { s.write(b); }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", arquivo);
                Intent mandar = new Intent(Intent.ACTION_SEND).setType(PDF).putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                mandar.setClipData(ClipData.newRawUri(arquivo.getName(), uri));
                Intent escolher = Intent.createChooser(mandar, "Compartilhar").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().runOnUiThread(() -> {
                    try { getActivity().startActivity(escolher); call.resolve(); } catch (RuntimeException e) { call.reject("compartilhar", e); }
                });
            } catch (Exception e) {
                call.reject("arquivo", e);
            }
        });
    }

    @PluginMethod
    public void salvar(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            // Android antigo: a pessoa escolhe a pasta, sem precisar de permissão
            Intent onde = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(PDF).putExtra(Intent.EXTRA_TITLE, nome(call.getString("nome")));
            try { startActivityForResult(call, onde, "escolheu"); } catch (ActivityNotFoundException e) { call.reject("salvar", e); }
            return;
        }
        fila.execute(() -> {
            ContentResolver r = getContext().getContentResolver();
            Uri uri = null;
            try {
                byte[] b = dados(call);
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, nome(call.getString("nome")));
                v.put(MediaStore.MediaColumns.MIME_TYPE, PDF);
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                escrever(r, uri, b);
                ContentValues pronto = new ContentValues();
                pronto.put(MediaStore.MediaColumns.IS_PENDING, 0);
                r.update(uri, pronto, null, null);
                salvo(call, "Downloads");
            } catch (Exception e) {
                if (uri != null) r.delete(uri, null, null);
                call.reject("salvar", e);
            }
        });
    }

    @ActivityCallback
    private void escolheu(PluginCall call, ActivityResult resultado) {
        if (call == null) return;
        Uri uri = resultado.getData() == null ? null : resultado.getData().getData();
        if (uri == null) { salvo(call, ""); return; }
        fila.execute(() -> {
            try { escrever(getContext().getContentResolver(), uri, dados(call)); salvo(call, "a pasta que você escolheu"); } catch (Exception e) { call.reject("salvar", e); }
        });
    }

    private static void escrever(ContentResolver r, Uri uri, byte[] b) throws IOException {
        if (uri == null) throw new IOException("sem lugar");
        try (OutputStream s = r.openOutputStream(uri)) {
            if (s == null) throw new IOException("sem lugar");
            s.write(b);
        }
    }

    /** Vazio: a pessoa desistiu. */
    private static void salvo(PluginCall call, String onde) {
        JSObject r = new JSObject();
        r.put("onde", onde);
        call.resolve(r);
    }
}
