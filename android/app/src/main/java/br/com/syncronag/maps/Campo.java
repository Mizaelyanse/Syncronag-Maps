package br.com.syncronag.maps;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import org.json.JSONArray;

/** O que o serviço no campo precisa do Android para continuar ao vivo com a tela apagada. */
@CapacitorPlugin(
    name = "Campo",
    permissions = {
        @Permission(alias = "local", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "avisos", strings = { "android.permission.POST_NOTIFICATIONS" })
    }
)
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

    /** O que pode atrapalhar a gravação, conferido a cada início. */
    @PluginMethod
    public void pronto(PluginCall call) {
        Context c = getContext();
        LocationManager l = (LocationManager) c.getSystemService(Context.LOCATION_SERVICE);
        JSObject r = new JSObject();
        r.put("exata", getPermissionState("local") == PermissionState.GRANTED);
        r.put("gps", l.isProviderEnabled(LocationManager.GPS_PROVIDER));
        r.put("avisos", NotificationManagerCompat.from(c).areNotificationsEnabled());
        r.put("bateria", energia().isIgnoringBatteryOptimizations(c.getPackageName()));
        r.put("economia", energia().isPowerSaveMode());
        r.put("ligado", Gravador.ligado);
        call.resolve(r);
    }

    /** Abre o pedido ou a tela do Android que resolve cada item. */
    @PluginMethod
    public void resolver(PluginCall call) {
        String o = call.getString("item", "");
        if ("exata".equals(o) && getPermissionState("local") != PermissionState.DENIED) {
            requestPermissionForAlias("local", call, "respondeu");
            return;
        }
        if ("avisos".equals(o) && Build.VERSION.SDK_INT >= 33 && getPermissionState("avisos") != PermissionState.DENIED) {
            requestPermissionForAlias("avisos", call, "respondeu");
            return;
        }
        if ("bateria".equals(o)) {
            liberarBateria(call);
            return;
        }
        Intent i = "gps".equals(o) ? new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)
            : "economia".equals(o) ? new Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS)
            : "avisos".equals(o) && Build.VERSION.SDK_INT >= 26 ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName())
            : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
        try {
            getActivity().startActivity(i);
        } catch (RuntimeException e) {
            getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS));
        }
        call.resolve();
    }

    @PermissionCallback
    private void respondeu(PluginCall call) {
        call.resolve();
    }

    /** Liga o serviço do Android. Daqui em diante ele grava e envia mesmo com a página dormindo. */
    @PluginMethod
    public void gravar(PluginCall call) {
        if (getPermissionState("local") != PermissionState.GRANTED) {
            requestPermissionForAlias("local", call, "permitiu");
            return;
        }
        ligar(call);
    }

    @PermissionCallback
    private void permitiu(PluginCall call) {
        if (getPermissionState("local") == PermissionState.GRANTED) ligar(call);
        else call.reject("sem permissão", "NEGADO");
    }

    private void ligar(PluginCall call) {
        try {
            Gravador.ouvinte = (hora, lng, lat, precisao) -> {
                JSObject p = new JSObject();
                p.put("time", hora);
                p.put("longitude", lng);
                p.put("latitude", lat);
                p.put("accuracy", precisao);
                notifyListeners("ponto", p);
            };
            Gravador.ultimoPonto = 0;
            // com o aplicativo aberto pode ser o início simples, que não derruba o aplicativo se o Android recusar
            getContext().startService(new Intent(getContext(), Gravador.class).setAction(Gravador.INICIAR).putExtra(Gravador.PEDIDO, call.getData().toString()));
            call.resolve();
        } catch (RuntimeException e) {
            call.reject("gravador", e);
        }
    }

    @PluginMethod
    public void pararGravacao(PluginCall call) {
        try {
            Gravador.ouvinte = null;
            if (Gravador.ligado) getContext().startService(new Intent(getContext(), Gravador.class).setAction(Gravador.PARAR));
        } catch (RuntimeException e) { /* já tinha parado */ }
        call.resolve();
    }

    /** A página entregou a pintura até esta hora: o Android não precisa mandar o mesmo. */
    @PluginMethod
    public void pintou(PluginCall call) {
        Double ate = call.getDouble("ate", 0.0), metros = call.getDouble("metros", 0.0), ms = call.getDouble("ms", 0.0);
        Gravador.ritmo(metros == null ? 0 : metros, ms == null ? 0 : ms.longValue());
        Gravador.pintou(ate == null ? 0 : ate.longValue());
        call.resolve();
    }

    /** As posições gravadas depois desta hora, para a página pintar o que perdeu dormindo. */
    @PluginMethod
    public void pontos(PluginCall call) {
        Double d = call.getDouble("desde", 0.0);
        long desde = d == null ? 0 : d.longValue();
        JSONArray l = new JSONArray();
        try (BufferedReader r = new BufferedReader(new FileReader(new File(getContext().getFilesDir(), Gravador.PONTOS)))) {
            for (String t; (t = r.readLine()) != null; ) {
                String[] p = t.split(",");
                // a última linha pode ter ficado pela metade
                if (p.length != 4) continue;
                try {
                    if (Long.parseLong(p[0]) > desde) l.put(new JSONArray().put(Long.parseLong(p[0])).put(Double.parseDouble(p[1])).put(Double.parseDouble(p[2])).put(Double.parseDouble(p[3])));
                } catch (NumberFormatException | org.json.JSONException e) { /* linha estragada */ }
            }
        } catch (java.io.IOException e) { /* ainda não gravou nada */ }
        JSObject r = new JSObject();
        r.put("pontos", l);
        call.resolve(r);
    }

    private File guarda(PluginCall call) {
        return new File(getContext().getFilesDir(), "guarda-" + call.getString("nome", "").replaceAll("[^A-Za-z0-9-]", "") + ".json");
    }

    /** O armazenamento da página só vai para o disco de tempos em tempos. Este vai na hora. */
    @PluginMethod
    public void guardar(PluginCall call) {
        String t = call.getString("texto");
        try {
            if (t == null) guarda(call).delete();
            else Gravador.gravar(guarda(call), t);
            call.resolve();
        } catch (java.io.IOException e) {
            call.reject("guardar", e);
        }
    }

    @PluginMethod
    public void guardado(PluginCall call) {
        JSObject r = new JSObject();
        try {
            r.put("texto", new String(Files.readAllBytes(guarda(call).toPath()), StandardCharsets.UTF_8));
        } catch (java.io.IOException e) { /* nada guardado */ }
        call.resolve(r);
    }

    /** Serviço novo com o aplicativo fechado: liga para quem está na conta, e desliga ao sair. */
    @PluginMethod
    public void vigiar(PluginCall call) {
        String url = call.getString("url"), apikey = call.getString("apikey"), chave = call.getString("chave");
        if (url == null || apikey == null || chave == null) Novidades.desligar(getContext());
        else Novidades.ligar(getContext(), url, apikey, chave);
        call.resolve();
    }

    /** A página já mostrou o que chegou até agora. */
    @PluginMethod
    public void visto(PluginCall call) {
        String agora = call.getString("agora");
        if (agora != null) Novidades.visto(getContext(), agora);
        call.resolve();
    }

    /** Aviso na hora, quando o aplicativo está aberto por baixo ou gravando. */
    @PluginMethod
    public void avisar(PluginCall call) {
        Novidades.avisar(getContext(), call.getString("titulo", "Syncronag Maps"), call.getString("texto", ""));
        call.resolve();
    }

    /** Os próximos lembretes de horário. Troca os que estavam. */
    @PluginMethod
    public void lembretes(PluginCall call) {
        Lembretes.programar(getContext(), call.getArray("itens", new com.getcapacitor.JSArray()).toString());
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        Gravador.ouvinte = null;
        soltar();
        super.handleOnDestroy();
    }
}
