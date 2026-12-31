package br.com.syncronag.maps;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Lembretes de horário do Cronograma. Quem programa é a página, com os próximos dias; quem toca é o próprio celular, até sem internet e com o aplicativo fechado.
 * O Android pode atrasar alguns minutos para poupar bateria. Nada toca à noite nem na folga: a página só manda dias de trabalho.
 */
public class Lembretes extends BroadcastReceiver {

    private static final String GUARDA = "lembretes", TOCAR = "br.com.syncronag.maps.TOCAR";
    private static final int QUANTOS = 8;

    private static PendingIntent toque(Context c, int n) {
        return PendingIntent.getBroadcast(c, 41_000 + n, new Intent(c, Lembretes.class).setAction(TOCAR).putExtra("n", n), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Troca todos de uma vez. Lista vazia desliga. */
    static void programar(Context c, String lista) {
        c.getSharedPreferences(GUARDA, Context.MODE_PRIVATE).edit().putString("lista", lista).apply();
        AlarmManager a = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        try {
            JSONArray l = new JSONArray(lista);
            for (int i = 0; i < QUANTOS; i++) {
                long em = i < l.length() ? l.getJSONObject(i).getLong("em") : 0;
                if (em > System.currentTimeMillis()) a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, em, toque(c, i));
                else a.cancel(toque(c, i));
            }
        } catch (JSONException e) { /* lista estragada: não toca nada */ }
    }

    @Override
    public void onReceive(Context c, Intent i) {
        String lista = c.getSharedPreferences(GUARDA, Context.MODE_PRIVATE).getString("lista", "[]");
        if (!TOCAR.equals(i.getAction())) {
            // o celular foi ligado de novo, ou o aplicativo foi atualizado: os alarmes se perdem
            programar(c, lista);
            return;
        }
        try {
            JSONObject x = new JSONArray(lista).getJSONObject(i.getIntExtra("n", 0));
            // atrasou demais, como quando o celular estava desligado: já não ajuda
            if (Math.abs(System.currentTimeMillis() - x.getLong("em")) > 3 * 3_600_000L) return;
            Novidades.avisar(c, x.getString("titulo"), x.getString("texto"));
        } catch (JSONException e) { /* nada para dizer */ }
    }
}
