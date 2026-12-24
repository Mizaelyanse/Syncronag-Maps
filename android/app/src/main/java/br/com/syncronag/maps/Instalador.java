package br.com.syncronag.maps;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.function.IntConsumer;

/** Baixa o APK, confere a soma SHA-256 e prepara a abertura do instalador do Android. */
final class Instalador {

    private Instalador() {}

    /** Bloqueia até terminar: chamar fora da tela. SecurityException quando o arquivo não confere. */
    static File baixar(Context ctx, String endereco, String esperado, IntConsumer progresso) throws Exception {
        File pasta = new File(ctx.getCacheDir(), "atualizacao");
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
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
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
                        progresso.accept(p);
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

    static Intent abrir(Context ctx, File apk) {
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", apk);
        return new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }
}
