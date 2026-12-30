package br.com.syncronag.maps;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;

/**
 * O caminho que o celular pinta sozinho enquanto a página dorme, no mesmo formato de src/servico/stroke.ts:
 * metros a partir do canto do talhão, cada ponto como diferença do anterior, em decímetros.
 */
final class Folha {

    /** Pior que isto, a posição não serve. Mais rápido que isto, em metros por segundo, é erro do GPS. Mesmos valores de src/servico/run.ts. */
    private static final double BORRADO = 50, RAPIDO = 25, PASSO = 0.8;
    private static final long SEM_SINAL = 180_000;

    private final double oeste, norte, mx, my, leste, sul, tolerancia, folga;
    private final List<List<double[]>> tracos = new ArrayList<>();
    private double[] ultimo;
    private long quando;

    Folha(double oeste, double norte, double mx, double my, double leste, double sul, double tolerancia, double folga) {
        this.oeste = oeste;
        this.norte = norte;
        this.mx = mx;
        this.my = my;
        this.leste = leste;
        this.sul = sul;
        this.tolerancia = tolerancia;
        this.folga = folga;
    }

    boolean dentro(double lng, double lat) {
        return lng > oeste - folga / mx && lng < leste + folga / mx && lat < norte + folga / my && lat > sul - folga / my;
    }

    /** Acrescenta uma posição. Fora do talhão só serve de ligação para quem volta. */
    void ponto(long hora, double lng, double lat, double precisao) {
        if (precisao > BORRADO || hora <= quando) return;
        double[] p = { (lng - oeste) * mx, (norte - lat) * my };
        double dt = (hora - quando) / 1000.0;
        double d = ultimo == null ? 0 : distancia(ultimo, p);
        if (ultimo != null && hora - quando < SEM_SINAL && d / dt >= RAPIDO) return;
        boolean liga = ultimo != null && hora - quando < SEM_SINAL;
        if (dentro(lng, lat)) {
            List<double[]> t = tracos.isEmpty() ? null : tracos.get(tracos.size() - 1);
            if (liga && t != null && distancia(t.get(t.size() - 1), ultimo) < PASSO) {
                if (distancia(t.get(t.size() - 1), p) >= PASSO) t.add(p);
                else return;
            } else {
                t = new ArrayList<>();
                if (liga) t.add(ultimo);
                t.add(p);
                tracos.add(t);
            }
        }
        ultimo = p;
        quando = hora;
    }

    /** A página acordou e já pintou até aqui. O último ponto fica, para o próximo trecho sair emendado. */
    void limpar() {
        tracos.clear();
    }

    boolean vazia() {
        return tracos.isEmpty();
    }

    String texto() {
        Bytes b = new Bytes();
        long x = 0, y = 0;
        for (List<double[]> t : tracos) {
            List<double[]> reto = endireitar(t);
            b.numero(reto.size());
            for (double[] p : reto) {
                long a = Math.round(p[0] * 10), c = Math.round(p[1] * 10);
                b.numero(a - x);
                b.numero(c - y);
                x = a;
                y = c;
            }
        }
        return "L|" + Base64.getEncoder().encodeToString(b.pronto()) + "|";
    }

    private static double distancia(double[] a, double[] b) {
        return Math.hypot(a[0] - b[0], a[1] - b[1]);
    }

    private static double ateReta(double[] p, double[] a, double[] b) {
        double dx = b[0] - a[0], dy = b[1] - a[1], q = dx * dx + dy * dy;
        double t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (q == 0 ? 1 : q)));
        return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    }

    private List<double[]> endireitar(List<double[]> s) {
        if (s.size() < 3) return s;
        boolean[] fica = new boolean[s.size()];
        fica[0] = fica[s.size() - 1] = true;
        ArrayList<int[]> fila = new ArrayList<>();
        fila.add(new int[] { 0, s.size() - 1 });
        while (!fila.isEmpty()) {
            int[] f = fila.remove(fila.size() - 1);
            double longe = tolerancia;
            int onde = -1;
            for (int k = f[0] + 1; k < f[1]; k++) {
                double d = ateReta(s.get(k), s.get(f[0]), s.get(f[1]));
                if (d > longe) {
                    longe = d;
                    onde = k;
                }
            }
            if (onde > 0) {
                fica[onde] = true;
                fila.add(new int[] { f[0], onde });
                fila.add(new int[] { onde, f[1] });
            }
        }
        List<double[]> r = new ArrayList<>();
        for (int i = 0; i < s.size(); i++) if (fica[i]) r.add(s.get(i));
        return r;
    }

    private static final class Bytes {
        private byte[] b = new byte[1024];
        private int n;

        void numero(long v) {
            long k = v < 0 ? -v * 2 - 1 : v * 2;
            for (; k > 127; k >>= 7) byteUm((int) (k & 127) | 128);
            byteUm((int) k);
        }

        private void byteUm(int v) {
            if (n == b.length) b = Arrays.copyOf(b, n * 2);
            b[n++] = (byte) v;
        }

        byte[] pronto() {
            return Arrays.copyOf(b, n);
        }
    }
}
