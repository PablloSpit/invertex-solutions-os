package br.com.invertex.whatsapp;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/**
 * Porta de entrada do app: sem tela intermediária. Abre direto o
 * sistema (login ou já logado) no PanelActivity e sai de cena.
 * Ativar/desativar a bolinha é interruptor dentro do sistema,
 * na aba WhatsApp Auto, via ponte nativa.
 */
public class MainActivity extends Activity {

    public static final String PREFS = "invertex_whatsapp";
    public static final String KEY_ENABLED = "bubble_enabled";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent i = new Intent(this, PanelActivity.class);
        i.putExtra(PanelActivity.EXTRA_MODE, PanelActivity.MODE_SYSTEM);
        i.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(i);
        overridePendingTransition(0, 0);
        finish();
    }
}
