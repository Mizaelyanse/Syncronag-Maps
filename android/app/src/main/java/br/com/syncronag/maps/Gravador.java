package br.com.syncronag.maps;

import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;
import androidx.core.content.ContextCompat;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * O serviço no campo, do lado do Android. Segue vivo com a tela apagada e com a página dormindo:
 * recebe o GPS, grava cada posição em arquivo e, se a página ficar quieta, pinta e envia sozinho.
 */
public class Gravador extends Service {

    interface Ouvinte {
        void ponto(long hora, double lng, double lat, double precisao);
    }

    static final String INICIAR = "iniciar", PARAR = "parar", PEDIDO = "pedido", PONTOS = "gravador.pontos", CONFIG = "gravador.json";
    private static final int AVISO = 28360, ALARME = 28361;
    private static final long ENVIO = 10_000, QUIETA = 25_000, MUDO = 120_000, LIMITE = 14 * 3_600_000L, ESQUECIDO = 2 * 3_600_000L;

    static volatile Ouvinte ouvinte;
    /** Até quando a página já pintou e o servidor confirmou, na hora do GPS; e quando ela disse isso, no relógio. */
    static volatile long pintadoAte, disseEm;
    static volatile boolean ligado;
    /** Quanto já tinha andado quando a página falou pela última vez, e quanto andou desde então. */
    private static volatile double metros;
    private static volatile long andando;
    /** O último ponto que chegou, na hora do GPS. */
    static volatile long ultimoPonto;

    private HandlerThread fio;
    private Handler mao;
    private ExecutorService rede;
    private FusedLocationProviderClient gps;
    private LocationCallback retorno;
    private PowerManager.WakeLock trava;
    private FileOutputStream arquivo;
    private Folha folha;
    private JSONObject cfg;
    /** Já pisou no talhão: antes disso a posição dele não sai do celular. */
    private boolean entrou;
    private long comeco, chegouEm, andouEm, foraDesde, ultimoEnvio;
    private Location ultima, andouDe;
    private boolean avisouMudo, enviando;
    /** Metros por segundo, suavizada. */
    private double velocidade;
    private BroadcastReceiver economia;

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        if (i != null && PARAR.equals(i.getAction())) {
            encerrar();
            return START_NOT_STICKY;
        }
        try {
            // o Android pode religar o serviço sem o pedido: ele está no arquivo
            File f = new File(getFilesDir(), CONFIG);
            String pedido = i == null ? null : i.getStringExtra(PEDIDO);
            boolean volta = pedido == null;
            if (volta) pedido = new String(java.nio.file.Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
            else gravar(f, pedido);
            cfg = new JSONObject(pedido);
            frente();
            if (fio == null) ligar();
            if (!volta) comecar();
            else if (folha == null) comecar();
            ligado = true;
            return START_STICKY;
        } catch (Exception e) {
            encerrar();
            return START_NOT_STICKY;
        }
    }

    private void frente() throws JSONException {
        canais(this);
        ServiceCompat.startForeground(this, AVISO, new NotificationCompat.Builder(this, "servico").setSmallIcon(R.drawable.ic_trajeto).setColor(0xFFF08A1A)
            .setContentTitle(cfg.optString("titulo", "Serviço")).setContentText("Serviço em andamento. Pode guardar o celular.").setContentIntent(abrir(this)).setOngoing(true).setOnlyAlertOnce(true)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).setCategory(Notification.CATEGORY_SERVICE).build(), Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0);
    }

    static void canais(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("servico", "Serviço no campo", NotificationManager.IMPORTANCE_LOW));
        NotificationChannel a = new NotificationChannel("alarme", "O GPS parou", NotificationManager.IMPORTANCE_HIGH);
        a.enableVibration(true);
        m.createNotificationChannel(a);
    }

    private static PendingIntent abrir(Context c) {
        return PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private void ligar() {
        fio = new HandlerThread("gravador");
        fio.start();
        mao = new Handler(fio.getLooper());
        rede = Executors.newSingleThreadExecutor();
        trava = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "syncronag:gravador");
        trava.setReferenceCounted(false);
        trava.acquire(LIMITE);
        economia = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                PowerManager p = (PowerManager) c.getSystemService(POWER_SERVICE);
                if (p.isPowerSaveMode() && !p.isIgnoringBatteryOptimizations(c.getPackageName())) alarme("A economia de bateria foi ligada", "Ela pode parar o serviço. Desligue a economia ou ponha o celular no carregador.");
            }
        };
        ContextCompat.registerReceiver(this, economia, new IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    /** Outro serviço, ou o mesmo depois de uma pausa: arquivo novo. */
    @SuppressLint("MissingPermission")
    private void comecar() throws JSONException, IOException {
        final JSONObject c = cfg;
        final Folha nova = new Folha(c.getDouble("oeste"), c.getDouble("norte"), c.getDouble("mx"), c.getDouble("my"), c.getDouble("leste"), c.getDouble("sul"), c.optDouble("tolerancia", 1), c.optDouble("folga", 15));
        final FileOutputStream novo = new FileOutputStream(new File(getFilesDir(), PONTOS), c.optBoolean("continua", false));
        mao.post(() -> {
            fechar();
            arquivo = novo;
            folha = nova;
            long agora = System.currentTimeMillis();
            comeco = chegouEm = andouEm = agora;
            foraDesde = ultimoEnvio = 0;
            entrou = false;
            ultima = andouDe = null;
            avisouMudo = false;
        });
        disseEm = System.currentTimeMillis();
        pintadoAte = 0;
        if (retorno == null) {
            retorno = new LocationCallback() {
                @Override
                public void onLocationResult(LocationResult r) {
                    // todos os pontos, e não só o último: com o processador ocupado eles chegam juntos
                    for (Location l : r.getLocations()) receber(l);
                }
            };
            gps = LocationServices.getFusedLocationProviderClient(this);
            gps.requestLocationUpdates(new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 1000).setMaxUpdateDelayMillis(1000).setMinUpdateIntervalMillis(1000).build(), retorno, fio.getLooper());
            mao.postDelayed(this::batida, ENVIO);
        }
    }

    private void receber(Location l) {
        long hora = l.getTime();
        if (hora <= ultimoPonto && ultimoPonto - hora < 3_600_000) return;
        ultimoPonto = hora;
        chegouEm = System.currentTimeMillis();
        if (avisouMudo) {
            avisouMudo = false;
            getSystemService(NotificationManager.class).cancel(ALARME);
        }
        if (ultima != null) {
            long dt = hora - ultima.getTime();
            double d = l.distanceTo(ultima), v = dt > 0 ? d / (dt / 1000.0) : 0;
            // parado não conta: a média é só andando
            if (dt <= 30_000 && v >= 0.4 && v < 25 && l.getAccuracy() <= 50) {
                metros += d;
                andando += dt;
                velocidade = velocidade == 0 ? v : velocidade * 0.7 + v * 0.3;
            } else if (v < 0.4) velocidade = 0;
        }
        ultima = l;
        if (andouDe == null || l.distanceTo(andouDe) > 30) {
            andouDe = l;
            andouEm = chegouEm;
        }
        try {
            if (arquivo != null) arquivo.write((hora + "," + l.getLongitude() + "," + l.getLatitude() + "," + l.getAccuracy() + "\n").getBytes(StandardCharsets.US_ASCII));
        } catch (IOException e) { /* sem espaço no celular: o resto continua */ }
        // o que a página já confirmou não precisa ir de novo
        if (hora > pintadoAte && folha != null) folha.ponto(hora, l.getLongitude(), l.getLatitude(), l.getAccuracy());
        if (folha != null && l.getAccuracy() <= 50) foraDesde = folha.dentro(l.getLongitude(), l.getLatitude()) ? 0 : foraDesde == 0 ? chegouEm : foraDesde;
        if (folha == null || foraDesde == 0) entrou = true;
        Ouvinte o = ouvinte;
        if (o != null) o.ponto(hora, l.getLongitude(), l.getLatitude(), l.getAccuracy());
    }

    private void batida() {
        if (fio == null) return;
        long agora = System.currentTimeMillis();
        try {
            if (arquivo != null) arquivo.getFD().sync();
        } catch (IOException e) { /* tenta na próxima */ }
        boolean trabalhando = ultima != null && foraDesde == 0 && agora - andouEm < 300_000 + MUDO;
        if (!avisouMudo && trabalhando && agora - chegouEm > MUDO) {
            avisouMudo = true;
            alarme("O GPS parou de responder", "O serviço não está sendo gravado. Toque para abrir e confira a localização.");
        }
        // foi embora e esqueceu, ou passou de um dia de trabalho
        if (agora - comeco > LIMITE || agora - andouEm > ESQUECIDO || (foraDesde > 0 && agora - foraDesde > ESQUECIDO)) {
            enviar("parado", true);
            return;
        }
        // com a página dormindo, serviço novo também chega por aqui
        if (agora - disseEm > QUIETA && rede != null) rede.execute(() -> Novidades.conferirNoServico(getApplicationContext()));
        if (agora - disseEm > QUIETA && !enviando) enviar(foraDesde > 0 && agora - foraDesde > 60_000 ? "parado" : "andando", false);
        mao.postDelayed(this::batida, ENVIO);
    }

    /** A página está quieta: o que foi pintado desde então vai por aqui. */
    private void enviar(String estado, boolean acabou) {
        final JSONObject b = new JSONObject();
        try {
            b.put("p_chave", cfg.getString("chave")).put("p_id", cfg.getString("servico")).put("p_folha", cfg.getString("folha")).put("p_estado", estado);
            b.put("p_pintura", folha == null || folha.vazia() ? JSONObject.NULL : folha.texto());
            if (ultima != null && entrou && "andando".equals(estado)) {
                b.put("p_lng", ultima.getLongitude()).put("p_lat", ultima.getLatitude());
                b.put("p_ritmo", new JSONObject().put("v", Math.round((chegouEm > System.currentTimeMillis() - 15_000 ? velocidade : 0) * 36) / 10.0).put("media", andando > 20_000 ? Math.round(metros / (andando / 1000.0) * 36) / 10.0 : 0).put("m", Math.round(metros)).put("min", andando / 60_000));
            }
        } catch (JSONException e) {
            if (acabou) encerrar();
            return;
        }
        enviando = true;
        final String corpo = b.toString();
        rede.execute(() -> {
            String r = null;
            try {
                r = pedir(corpo);
            } catch (Exception e) { /* sem sinal: vai na próxima, com tudo */ }
            final String veio = r;
            Handler m = mao;
            if (m == null) return;
            m.post(() -> {
                enviando = false;
                if (acabou || (veio != null && veio.matches("\"(feito|sumiu|outro)\""))) encerrar();
            });
        });
    }

    private String pedir(String corpo) throws IOException, JSONException {
        HttpURLConnection c = (HttpURLConnection) new URL(cfg.getString("url") + "/rest/v1/rpc/servico_entregar").openConnection();
        try {
            c.setConnectTimeout(15_000);
            c.setReadTimeout(20_000);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            c.setRequestProperty("apikey", cfg.getString("apikey"));
            try (OutputStream o = c.getOutputStream()) {
                o.write(corpo.getBytes(StandardCharsets.UTF_8));
            }
            if (c.getResponseCode() != 200) return null;
            try (java.io.InputStream e = c.getInputStream()) {
                byte[] b = new byte[64];
                int n = e.read(b);
                return n > 0 ? new String(b, 0, n, StandardCharsets.UTF_8).trim() : null;
            }
        } finally {
            c.disconnect();
        }
    }

    static void ritmo(double m, long ms) {
        metros = m;
        andando = ms;
    }

    /** A página acordou, leu os pontos e já entregou a pintura até aqui. */
    static void pintou(long ate) {
        pintadoAte = Math.max(pintadoAte, ate);
        disseEm = System.currentTimeMillis();
        Gravador g = este;
        if (g != null && g.mao != null) g.mao.post(() -> {
            if (g.folha != null && ultimoPonto - pintadoAte < 15_000) g.folha.limpar();
        });
    }

    private static volatile Gravador este;

    @Override
    public void onCreate() {
        super.onCreate();
        este = this;
    }

    private void alarme(String titulo, String texto) {
        try {
            getSystemService(NotificationManager.class).notify(ALARME, new NotificationCompat.Builder(this, "alarme").setSmallIcon(R.drawable.ic_trajeto).setColor(0xFFB3261E).setContentTitle(titulo).setContentText(texto)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(texto)).setPriority(NotificationCompat.PRIORITY_HIGH).setCategory(Notification.CATEGORY_ALARM).setContentIntent(abrir(this)).setAutoCancel(true).build());
        } catch (RuntimeException e) { /* sem permissão de avisar */ }
    }

    private void fechar() {
        try {
            if (arquivo != null) arquivo.close();
        } catch (IOException e) { /* já gravou o que deu */ }
        arquivo = null;
    }

    private void encerrar() {
        ligado = false;
        new File(getFilesDir(), CONFIG).delete();
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        ligado = false;
        if (este == this) este = null;
        if (gps != null && retorno != null) gps.removeLocationUpdates(retorno);
        if (economia != null) unregisterReceiver(economia);
        if (trava != null && trava.isHeld()) trava.release();
        Handler m = mao;
        mao = null;
        if (m != null) m.post(this::fechar);
        if (fio != null) fio.quitSafely();
        fio = null;
        if (rede != null) rede.shutdown();
        super.onDestroy();
    }

    /** Grava inteiro ou não grava: a energia pode cair no meio. */
    static void gravar(File f, String texto) throws IOException {
        File novo = new File(f.getPath() + ".novo");
        try (FileOutputStream o = new FileOutputStream(novo)) {
            o.write(texto.getBytes(StandardCharsets.UTF_8));
            o.getFD().sync();
        }
        if (!novo.renameTo(f)) throw new IOException("gravar");
    }
}
