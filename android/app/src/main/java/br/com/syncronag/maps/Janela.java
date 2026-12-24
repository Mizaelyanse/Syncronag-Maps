package br.com.syncronag.maps;

import android.graphics.Color;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Cor atrás das barras do sistema, em cima e embaixo da tela. */
@CapacitorPlugin(name = "Janela")
public class Janela extends Plugin {

    @PluginMethod
    @SuppressWarnings("deprecation")
    public void cor(PluginCall call) {
        int cor;
        try {
            cor = Color.parseColor(call.getString("cor", ""));
        } catch (RuntimeException e) {
            call.reject("Cor inválida.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            getActivity().getWindow().getDecorView().setBackgroundColor(cor);
            getActivity().getWindow().setNavigationBarColor(cor);
            call.resolve();
        });
    }
}
