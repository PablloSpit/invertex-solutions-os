package br.com.invertex.whatsapp;
import android.app.Activity; import android.app.NotificationChannel; import android.app.NotificationManager;
import android.content.Intent; import android.net.Uri; import android.os.Build; import android.os.Bundle;
import android.provider.Settings; import android.widget.Toast; import android.view.Gravity; import android.view.ViewGroup;
import android.webkit.CookieManager; import android.webkit.JavascriptInterface; import android.webkit.WebChromeClient;
import android.webkit.WebSettings; import android.webkit.WebView; import android.webkit.WebViewClient;
import android.widget.FrameLayout; import android.widget.ImageView; import android.widget.LinearLayout;
public class PanelActivity extends Activity {
    public static final String EXTRA_MODE="mode"; public static final String MODE_SYSTEM="system";
    public static final String EXTRA_PATH="path";
    private static final String BASE="https://invertex-solutions-os.vercel.app";
    private WebView webView;
    boolean isWhatsappPanel(){ return false; }
    private String url(){ return isWhatsappPanel()?BASE+"/whatsapp-ia?app=android":BASE+"/dashboard"; }
    public class NativeBridge {
        @JavascriptInterface public void requestNotifications(){ runOnUiThread(() -> requestNativeNotifications(true)); }
        /** Notificações do APK: registra a busca periódica nativa. */
        @JavascriptInterface public void setNotificationsEnabled(boolean enabled,String deviceId){
            runOnUiThread(() -> {
                if(deviceId!=null && !deviceId.isEmpty()){
                    getSharedPreferences(MainActivity.PREFS,MODE_PRIVATE).edit()
                        .putString(NotificationPollReceiver.KEY_DEVICE_ID,deviceId).apply();
                }
                if(enabled) requestNativeNotifications(false);
                NotificationPollReceiver.setEnabled(PanelActivity.this,enabled);
                Toast.makeText(PanelActivity.this,
                    enabled?"Notificações ativadas neste aparelho.":"Notificações desativadas neste aparelho.",
                    Toast.LENGTH_SHORT).show();
            });
        }
        @JavascriptInterface public String getFcmToken(){
            // Busca o token FCM atual (reflexão: build sem Firebase
            // continua compilando) e guarda para o registro no servidor.
            try {
                Class<?> fm = Class.forName("com.google.firebase.messaging.FirebaseMessaging");
                Object inst = fm.getMethod("getInstance").invoke(null);
                Object task = fm.getMethod("getToken").invoke(inst);
                Class<?> listener = Class.forName("com.google.android.gms.tasks.OnSuccessListener");
                Object proxy = java.lang.reflect.Proxy.newProxyInstance(
                    getClass().getClassLoader(), new Class<?>[]{listener},
                    (pr, m, a) -> {
                        if (a != null && a.length == 1 && a[0] instanceof String) {
                            getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE)
                                .edit().putString("fcm_token", (String) a[0]).apply();
                        }
                        return null;
                    });
                task.getClass().getMethod("addOnSuccessListener", listener).invoke(task, proxy);
            } catch (Exception ignored) {
                // Sem Firebase neste build: vale a busca periódica.
            }
            return getSharedPreferences(MainActivity.PREFS,MODE_PRIVATE)
                .getString("fcm_token","");
        }
        @JavascriptInterface public boolean isNotificationsEnabled(){
            return NotificationPollReceiver.isEnabled(PanelActivity.this);
        }
        /** Interruptor da bolinha dentro do sistema (aba WhatsApp Auto).
            Permissões só são pedidas ao ligar. */
        @JavascriptInterface public boolean isBubbleEnabled(){
            return getSharedPreferences(MainActivity.PREFS,MODE_PRIVATE)
                .getBoolean(MainActivity.KEY_ENABLED,false);
        }
        @JavascriptInterface public boolean hasOverlayPermission(){
            return Settings.canDrawOverlays(PanelActivity.this);
        }
        @JavascriptInterface public void setBubbleEnabled(boolean enabled){
            runOnUiThread(() -> applyBubbleEnabled(enabled));
        }
        /** Caixinha do WhatsApp IA: expandir/minimizar/fechar. */
        @JavascriptInterface public void expandPanel(){
            runOnUiThread(() -> setPanelSize(true));
        }
        @JavascriptInterface public void minimizePanel(){
            runOnUiThread(() -> moveTaskToBack(true));
        }
        @JavascriptInterface public void closePanel(){
            runOnUiThread(() -> { moveTaskToBack(true); });
        }
    }
    void applyBubbleEnabled(boolean enabled){
        getSharedPreferences(MainActivity.PREFS,MODE_PRIVATE).edit()
            .putBoolean(MainActivity.KEY_ENABLED,enabled).apply();
        if(!enabled){
            stopService(new Intent(this,BubbleService.class));
            Toast.makeText(this,"Bolinha desativada.",Toast.LENGTH_SHORT).show();
            return;
        }
        requestNativeNotifications(false);
        if(!Settings.canDrawOverlays(this)){
            Toast.makeText(this,"Permita aparecer sobre outros aplicativos e volte ao sistema.",
                Toast.LENGTH_LONG).show();
            startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:"+getPackageName())));
            return;
        }
        startBubble();
        Toast.makeText(this,"Bolinha ativada.",Toast.LENGTH_SHORT).show();
    }
    void startBubble(){
        Intent i=new Intent(this,BubbleService.class);
        if(Build.VERSION.SDK_INT>=26) startForegroundService(i); else startService(i);
    }
    void requestNativeNotifications(boolean test){
        if(Build.VERSION.SDK_INT>=33) requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},2);
        NotificationManager nm=(NotificationManager)getSystemService(NOTIFICATION_SERVICE);
        if(nm!=null && Build.VERSION.SDK_INT>=26){
            NotificationChannel ch=new NotificationChannel("invertex","InVertex",NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("Vendas, leads e avisos do sistema"); nm.createNotificationChannel(ch);
        }
        if(test && nm!=null){
            android.app.Notification n=new android.app.Notification.Builder(this,"invertex")
                .setSmallIcon(R.drawable.ic_launcher_foreground).setContentTitle("Notificações ativadas")
                .setContentText("Você receberá vendas, leads e avisos da InVertex.")
                .setAutoCancel(true).build();
            try{ nm.notify(1001,n); }catch(Exception ignored){}
        }
    }
    private boolean expanded=false;
    void setPanelSize(boolean full){
        expanded=full;
        android.view.Window w=getWindow();
        android.util.DisplayMetrics dm=getResources().getDisplayMetrics();
        android.view.WindowManager.LayoutParams lp=w.getAttributes();
        if(full || !isWhatsappPanel()){
            lp.width=android.view.ViewGroup.LayoutParams.MATCH_PARENT;
            lp.height=android.view.ViewGroup.LayoutParams.MATCH_PARENT;
            lp.gravity=Gravity.CENTER; lp.dimAmount=0f;
        } else {
            // Caixinha: só conversas, ancorada embaixo, sem tela cheia.
            lp.width=(int)(dm.widthPixels*0.94f);
            lp.height=(int)(dm.heightPixels*0.80f);
            lp.gravity=Gravity.BOTTOM|Gravity.CENTER_HORIZONTAL;
            lp.dimAmount=0.35f;
        }
        w.setAttributes(lp);
        w.addFlags(android.view.WindowManager.LayoutParams.FLAG_DIM_BEHIND);
    }
    @Override protected void onCreate(Bundle s){
        super.onCreate(s);
        setPanelSize(false);
        final FrameLayout root=new FrameLayout(this);
        // Abertura primeiro na tela: clicar no icone ja mostra as
        // pecas conectando, sem pausa branca esperando o WebView.
        final OpeningView[] openingRef=new OpeningView[1];
        if(!isWhatsappPanel()){
            OpeningView opening=new OpeningView(this);
            openingRef[0]=opening;
            root.addView(opening,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
            opening.setOnDone(() -> root.removeView(opening));
        }
        setContentView(root);
        if(openingRef[0]!=null) openingRef[0].start();
        // WebView nasce no proximo quadro, atras da abertura.
        root.post(() -> createWebView(root, openingRef, s));
    }
    private void createWebView(FrameLayout root, OpeningView[] openingRef, Bundle saved){
        webView=new WebView(this);
        WebSettings st=webView.getSettings(); st.setJavaScriptEnabled(true); st.setDomStorageEnabled(true);
        st.setDatabaseEnabled(true); st.setLoadWithOverviewMode(true); st.setUseWideViewPort(true);
        st.setUserAgentString(st.getUserAgentString()+" InVertexApp/2.15 Android");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView,true);
        webView.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView v,String u){
                if(openingRef[0]!=null) openingRef[0].setPageReady();
            }
        }); webView.setWebChromeClient(new WebChromeClient());
        webView.addJavascriptInterface(new NativeBridge(),"InVertexNative");
        root.addView(webView,0,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
        String path=getIntent()!=null?getIntent().getStringExtra(EXTRA_PATH):null;
        if(saved!=null && webView.restoreState(saved)!=null && path==null){
            // Recentes/processo recriado: volta onde parou.
            if(openingRef[0]!=null) openingRef[0].setPageReady();
        } else {
            webView.loadUrl(path!=null && path.startsWith("/") && !isWhatsappPanel()?BASE+path:url());
        }
        if(!isWhatsappPanel()) UpdateChecker.check(this);
        NotificationPollReceiver.pollNow(this);
    }
    @Override protected void onNewIntent(Intent intent){ super.onNewIntent(intent); setIntent(intent);
        String path=intent!=null?intent.getStringExtra(EXTRA_PATH):null;
        // Icone/recents sem destino: fica onde parou, sem recarregar
        // Dashboard. So navega quando vem caminho (notificacao).
        if(!isWhatsappPanel() && webView!=null && path!=null && path.startsWith("/"))
            webView.loadUrl(BASE+path); }
    @Override protected void onResume(){ super.onResume(); BubbleService.setBubbleVisible(false);
        // Voltou da tela de permissão com o interruptor ligado: sobe a bolinha.
        if(getSharedPreferences(MainActivity.PREFS,MODE_PRIVATE)
                .getBoolean(MainActivity.KEY_ENABLED,false)
            && Settings.canDrawOverlays(this)) startBubble();
    }
    @Override protected void onPause(){ super.onPause(); BubbleService.setBubbleVisible(true); }
    @Override protected void onSaveInstanceState(Bundle o){ super.onSaveInstanceState(o); if(webView!=null) webView.saveState(o); }
    @Override public void onBackPressed(){ if(webView!=null && webView.canGoBack()) webView.goBack(); else moveTaskToBack(true); }
}
