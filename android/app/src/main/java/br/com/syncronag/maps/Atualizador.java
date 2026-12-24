package br.com.syncronag.maps;

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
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
                File apk = Instalador.baixar(getContext(), endereco, esperado, (p) -> {
                    JSObject r = new JSObject();
                    r.put("porcento", p);
                    notifyListeners("progresso", r);
                });
                Intent abrir = Instalador.abrir(getContext(), apk);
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
}
