package br.com.syncronag.maps;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(Atualizador.class);
        registerPlugin(Janela.class);
        registerPlugin(Campo.class);
        registerPlugin(Arquivo.class);
        super.onCreate(savedInstanceState);
    }
}
