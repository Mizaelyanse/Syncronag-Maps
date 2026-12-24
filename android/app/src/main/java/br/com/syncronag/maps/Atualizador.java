package br.com.syncronag.maps;

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Atualiza o aplicativo por dentro dele: baixa o APK do site, confere e abre o instalador do Android.
 * Tirar, junto com REQUEST_INSTALL_PACKAGES, ao publicar na Play Store.
 */
@CapacitorPlugin(name = "Atualizador")
public class Atualizador extends Plugin {

    private final ExecutorService fila = Executors.newSingleThreadExecutor();

    /** O Android exige liberar "instalar apps desta fonte" uma vez. */
    @PluginMethod
    public void podeInstalar(PluginCall call) {
        JSObject r = new JSObject();
        r.put("pode", getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(r);
    }

    @PluginMethod
    public void pedirPermissao(PluginCall call) {
        getActivity().startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())));
        call.resolve();
    }

    @PluginMethod
    public void atualizar(PluginCall call) {
        String endereco = call.getString("url", "");
        String esperado = call.getString("sha256", "");
        if (!endereco.startsWith("https://") || esperado.length() != 64) {
            call.reject("Atualização inválida.");
            return;
        }
        fila.execute(() -> {
            try {
                File apk = baixar(endereco, esperado);
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent abrir = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().runOnUiThread(() -> {
                    try {
                        getActivity().startActivity(abrir);
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("instalador", e);
                    }
                });
            } catch (Exception e) {
                call.reject(e instanceof SecurityException ? "arquivo" : "download", e);
            }
        });
    }

    private File baixar(String endereco, String esperado) throws Exception {
        File pasta = new File(getContext().getCacheDir(), "atualizacao");
        pasta.mkdirs();
        File[] velhos = pasta.listFiles();
        if (velhos != null) for (File f : velhos) f.delete();
        File destino = new File(pasta, "syncronag-maps.apk");

        HttpURLConnection c = (HttpURLConnection) new URL(endereco).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(60000);
        c.setUseCaches(false);
        MessageDigest soma = MessageDigest.getInstance("SHA-256");
        try {
            if (c.getResponseCode() != 200) throw new java.io.IOException("HTTP " + c.getResponseCode());
            long total = c.getContentLengthLong();
            long lido = 0;
            int ultimo = -1;
            byte[] parte = new byte[64 * 1024];
            try (InputStream de = c.getInputStream(); FileOutputStream para = new FileOutputStream(destino)) {
                int n;
                while ((n = de.read(parte)) >= 0) {
                    para.write(parte, 0, n);
                    soma.update(parte, 0, n);
                    lido += n;
                    int p = total > 0 ? (int) (lido * 100 / total) : 0;
                    if (p != ultimo) {
                        ultimo = p;
                        JSObject r = new JSObject();
                        r.put("porcento", p);
                        notifyListeners("progresso", r);
                    }
                }
            }
        } finally {
            c.disconnect();
        }
        StringBuilder obtido = new StringBuilder();
        for (byte b : soma.digest()) obtido.append(String.format("%02x", b));
        if (!obtido.toString().equalsIgnoreCase(esperado)) {
            destino.delete();
            throw new SecurityException("O arquivo baixado não confere.");
        }
        return destino;
    }
}
