package br.com.syncronag.maps;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** O que o serviço no campo precisa do Android para continuar ao vivo com a tela apagada. */
@CapacitorPlugin(name = "Campo")
public class Campo extends Plugin {

    /** Ninguém trabalha mais que isto sem parar: se algo falhar, solta sozinho. */
    private static final long LIMITE = 14 * 60 * 60 * 1000L;
    private PowerManager.WakeLock trava;

    private PowerManager energia() {
        return (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
    }

    private void soltar() {
        if (trava != null && trava.isHeld()) trava.release();
    }

    /** Durante o serviço, o processador fica acordado para enviar a posição. */
    @PluginMethod
    public void acordado(PluginCall call) {
        try {
            if (Boolean.TRUE.equals(call.getBoolean("ligar", false))) {
                if (trava == null) {
                    trava = energia().newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "syncronag:servico");
                    trava.setReferenceCounted(false);
                }
                trava.acquire(LIMITE);
            } else {
                soltar();
            }
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("acordado", e);
        }
    }

    /** A economia de bateria não vai fechar o aplicativo? */
    @PluginMethod
    public void bateria(PluginCall call) {
        JSObject r = new JSObject();
        r.put("livre", energia().isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(r);
    }

    @PluginMethod
    @SuppressLint("BatteryLife")
    public void liberarBateria(PluginCall call) {
        Uri app = Uri.parse("package:" + getContext().getPackageName());
        try {
            getActivity().startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, app));
        } catch (RuntimeException e) {
            // há celular sem essa tela: abre a do aplicativo, que tem o item Bateria
            getActivity().startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, app));
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        soltar();
        super.handleOnDestroy();
    }
}
