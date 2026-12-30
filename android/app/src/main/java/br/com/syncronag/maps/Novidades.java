package br.com.syncronag.maps;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import androidx.core.app.NotificationCompat;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Serviço novo com o aplicativo fechado. O celular pergunta ao servidor a cada 15 minutos, ou mais, quando o Android está economizando,
 * e mostra uma notificação comum. Usa a chave do aparelho: não precisa da conta aberta. À noite e no domingo, não avisa.
 */
public class Novidades extends BroadcastReceiver {

    private static final String GUARDA = "novidades", CONFERIR = "br.com.syncronag.maps.CONFERIR";
    private static final long INTERVALO = AlarmManager.INTERVAL_FIFTEEN_MINUTES;
    private static volatile long perguntou;

    private static SharedPreferences guarda(Context c) {
        return c.getSharedPreferences(GUARDA, Context.MODE_PRIVATE);
    }

    private static PendingIntent despertador(Context c) {
        return PendingIntent.getBroadcast(c, 28362, new Intent(c, Novidades.class).setAction(CONFERIR), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Liga para quem está na conta. O que já estava lá antes não vira aviso. */
    static void ligar(Context c, String url, String apikey, String chave) {
        SharedPreferences g = guarda(c);
        SharedPreferences.Editor e = g.edit().putString("url", url).putString("apikey", apikey);
        if (!chave.equals(g.getString("chave", ""))) e.putString("chave", chave).remove("desde");
        e.apply();
        agendar(c);
    }

    static void desligar(Context c) {
        guarda(c).edit().clear().apply();
        ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).cancel(despertador(c));
    }

    /** O aplicativo está na tela: ele mesmo mostra o que chegou, e daqui em diante só vale o que vier depois. */
    static void visto(Context c, String agora) {
        if (guarda(c).contains("chave")) guarda(c).edit().putString("desde", agora).apply();
    }

    private static void agendar(Context c) {
        ((AlarmManager) c.getSystemService(Context.ALARM_SERVICE)).setInexactRepeating(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + INTERVALO, INTERVALO, despertador(c));
    }

    @Override
    public void onReceive(Context c, Intent i) {
        if (!guarda(c).contains("chave")) return;
        String a = i.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
            agendar(c);
            return;
        }
        if (!CONFERIR.equals(a)) return;
        final PendingResult fim = goAsync();
        final Context app = c.getApplicationContext();
        new Thread(() -> {
            try {
                conferir(app);
            } finally {
                fim.finish();
            }
        }).start();
    }

    private static boolean folga() {
        Calendar h = Calendar.getInstance();
        int hora = h.get(Calendar.HOUR_OF_DAY);
        return hora < 5 || hora >= 20 || h.get(Calendar.DAY_OF_WEEK) == Calendar.SUNDAY;
    }

    /** Gravando com a página dormindo, o serviço do Android também pergunta, no máximo uma vez por minuto. */
    static void conferirNoServico(Context c) {
        long agora = SystemClock.elapsedRealtime();
        if (!guarda(c).contains("chave") || agora - perguntou < 60_000) return;
        conferir(c);
    }

    private static synchronized void conferir(Context c) {
        perguntou = SystemClock.elapsedRealtime();
        if (folga()) return; // o que chegar à noite aparece de manhã
        SharedPreferences g = guarda(c);
        String url = g.getString("url", ""), chave = g.getString("chave", ""), desde = g.getString("desde", null);
        if (url.isEmpty() || chave.isEmpty()) return;
        try {
            JSONObject r = pedir(url, g.getString("apikey", ""), new JSONObject().put("p_chave", chave).put("p_desde", desde == null ? JSONObject.NULL : desde).toString());
            if (r == null) return;
            JSONArray l = r.optJSONArray("novos");
            g.edit().putString("desde", r.getString("agora")).apply();
            // na primeira vez só marca a hora
            if (desde == null || l == null || l.length() == 0) return;
            JSONObject x = l.getJSONObject(0);
            boolean urgente = false;
            StringBuilder t = new StringBuilder();
            for (int i = 0; i < l.length(); i++) {
                JSONObject s = l.getJSONObject(i);
                urgente |= s.optBoolean("urgente");
                if (i > 0) t.append('\n');
                t.append(s.optString("nome")).append(", ").append(s.optString("onde"));
                if (s.optBoolean("urgente")) t.append(", urgente");
                if (s.optBoolean("devolvido")) t.append(", devolvido");
            }
            avisar(c, l.length() > 1 ? l.length() + " serviços novos" : (x.optBoolean("devolvido") ? "Serviço devolvido: " : "Serviço novo: ") + x.optString("nome"), l.length() > 1 ? t.toString() : x.optString("onde") + (urgente ? ", urgente" : ""));
        } catch (Exception e) { /* sem sinal: pergunta de novo depois, desde a mesma hora */ }
    }

    static void avisar(Context c, String titulo, String texto) {
        NotificationManager m = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel n = new NotificationChannel("novos", "Serviço novo", NotificationManager.IMPORTANCE_HIGH);
            n.enableVibration(true);
            m.createNotificationChannel(n);
        }
        try {
            m.notify((int) (System.currentTimeMillis() % 100_000) + 30_000, new NotificationCompat.Builder(c, "novos").setSmallIcon(R.drawable.ic_trajeto).setColor(0xFFF08A1A).setContentTitle(titulo).setContentText(texto)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(texto)).setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(Notification.CATEGORY_MESSAGE).setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(PendingIntent.getActivity(c, 1, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT)).setAutoCancel(true).build());
        } catch (RuntimeException e) { /* sem permissão de avisar */ }
    }

    private static JSONObject pedir(String url, String apikey, String corpo) throws IOException, JSONException {
        HttpURLConnection c = (HttpURLConnection) new URL(url + "/rest/v1/rpc/novidades").openConnection();
        try {
            c.setConnectTimeout(8_000);
            c.setReadTimeout(8_000); // o Android dá poucos segundos para quem está fechado
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("apikey", apikey);
            try (OutputStream o = c.getOutputStream()) {
                o.write(corpo.getBytes(StandardCharsets.UTF_8));
            }
            if (c.getResponseCode() != 200) return null;
            try (InputStream e = c.getInputStream(); ByteArrayOutputStream s = new ByteArrayOutputStream()) {
                byte[] b = new byte[4096];
                for (int n; (n = e.read(b)) > 0 && s.size() < 65_536; ) s.write(b, 0, n);
                return new JSONObject(new String(s.toByteArray(), StandardCharsets.UTF_8));
            }
        } finally {
            c.disconnect();
        }
    }
}
