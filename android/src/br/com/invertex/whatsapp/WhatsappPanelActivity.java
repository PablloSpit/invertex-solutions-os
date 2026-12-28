package br.com.invertex.whatsapp;
/** Painel isolado do WhatsApp IA: tarefa própria, só conversas.
    Nunca reaproveita a tela do sistema InVertex. */
public class WhatsappPanelActivity extends PanelActivity {
    @Override boolean isWhatsappPanel(){ return true; }
}
