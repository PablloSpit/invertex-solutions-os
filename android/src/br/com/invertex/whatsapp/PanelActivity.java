package br.com.invertex.whatsapp;
import android.app.Activity; import android.app.NotificationChannel; import android.app.NotificationManager;
import android.content.Intent; import android.net.Uri; import android.os.Build; import android.os.Bundle;
import android.provider.MediaStore; import android.provider.Settings;
import android.content.ContentValues; import android.os.Environment;
import android.util.Base64; import java.io.File; import java.io.FileOutputStream;
import java.io.OutputStream; import android.widget.Toast; import android.view.Gravity; import android.view.ViewGroup;
import android.content.pm.PackageManager; import android.webkit.CookieManager; import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface; import android.webkit.PermissionRequest; import android.webkit.ValueCallback; import android.webkit.WebChromeClient;
import android.webkit.WebSettings; import android.webkit.WebView; import android.webkit.WebViewClient;
import android.widget.FrameLayout; import android.widget.ImageView; import android.widget.LinearLayout;
public class PanelActivity extends Activity {
    public static final String EXTRA_MODE="mode"; public static final String MODE_SYSTEM="system";
    public static final String EXTRA_PATH="path";
    private static final String BASE="https://invertex-solutions-os.vercel.app";
    private WebView webView;
    private PermissionRequest pendingWebPermission;
    private GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;
    private ValueCallback<Uri[]> filePathCallback;
    private static final int REQ_WEB_PERMISSION=10;
    private static final int REQ_GEO_PERMISSION=11;
    private static final int REQ_FILE_CHOOSER=12;
    private boolean hasPermission(String permission){
        return Build.VERSION.SDK_INT<23 || checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;
    }
    private String[] missingPermissions(String[] permissions){
        java.util.ArrayList<String> missing=new java.util.ArrayList<>();
        for(String permission:permissions) if(!hasPermission(permission)) missing.add(permission);
        return missing.toArray(new String[0]);
    }
    boolean isWhatsappPanel(){ return false; }
    private String url(){ return isWhatsappPanel()?BASE+"/whatsapp-ia?app=android":BASE+"/dashboard"; }
    public class NativeBridge {
        @JavascriptInterface public void setLandscape(boolean on){ runOnUiThread(() -> setRequestedOrientation(on?android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE:android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED)); }
        @JavascriptInterface public void requestNotifications(){ runOnUiThread(() -> requestNativeNotifications(true)); }
        /** Pede só o grupo usado (microfone/camera/galeria/localizacao/calendario). */
        @JavascriptInterface public void requestAppPermission(String kind){
            runOnUiThread(() -> {
                String[] wanted;
                if("microfone".equals(kind)) wanted=new String[]{"android.permission.RECORD_AUDIO"};
                else if("camera".equals(kind)) wanted=new String[]{"android.permission.CAMERA"};
                else if("galeria".equals(kind)) wanted=Build.VERSION.SDK_INT>=33
                    ? new String[]{"android.permission.READ_MEDIA_IMAGES","android.permission.READ_MEDIA_VIDEO","android.permission.READ_MEDIA_AUDIO"}
                    : new String[]{"android.permission.READ_EXTERNAL_STORAGE"};
                else if("localizacao".equals(kind)) wanted=new String[]{"android.permission.ACCESS_FINE_LOCATION","android.permission.ACCESS_COARSE_LOCATION"};
                else if("calendario".equals(kind)) wanted=new String[]{"android.permission.READ_CALENDAR","android.permission.WRITE_CALENDAR"};
                else return;
                String[] missing=missingPermissions(wanted);
                if(missing.length>0) requestPermissions(missing,REQ_WEB_PERMISSION);
            });
        }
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

        /** Baixar documento de verdade: WebView nao baixa blob:, entao
            a pagina manda o arquivo e o Android salva em Downloads. */
        @JavascriptInterface public boolean saveFileBase64(String name,String mime,String base64){
            try {
                byte[] bytes=Base64.decode(base64,Base64.DEFAULT);
                Uri uri=writeToDownloads(safeName(name),mime,bytes);
                runOnUiThread(() -> Toast.makeText(PanelActivity.this,
                    uri!=null?"Arquivo salvo na pasta Downloads.":"Nao foi possivel salvar o arquivo.",
                    Toast.LENGTH_LONG).show());
                return uri!=null;
            } catch(Exception e){ return false; }
        }
        /** Compartilhar documento: salva em Downloads e abre a folha
            de compartilhamento do Android com o arquivo anexado. */
        @JavascriptInterface public boolean shareFileBase64(String name,String mime,String base64,String title){
            try {
                byte[] bytes=Base64.decode(base64,Base64.DEFAULT);
                String safe=safeName(name);
                Uri uri=writeToDownloads(safe,mime,bytes);
                if(uri==null) return false;
                Intent send=new Intent(Intent.ACTION_SEND);
                send.setType(mime!=null&&!mime.isEmpty()?mime:"application/octet-stream");
                send.putExtra(Intent.EXTRA_STREAM,uri);
                if(title!=null&&!title.isEmpty()) send.putExtra(Intent.EXTRA_SUBJECT,title);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> startActivity(Intent.createChooser(send,"Compartilhar")));
                return true;
            } catch(Exception e){ return false; }
        }
        private String safeName(String name){
            String n=name==null?"documento":name.replaceAll("[^A-Za-z0-9._ -]","-").trim();
            return n.isEmpty()?"documento":n;
        }
        private Uri writeToDownloads(String name,String mime,byte[] bytes){
            try {
                if(Build.VERSION.SDK_INT>=29){
                    ContentValues v=new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME,name);
                    v.put(MediaStore.Downloads.MIME_TYPE,
                        mime!=null&&!mime.isEmpty()?mime:"application/octet-stream");
                    v.put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS);
                    Uri uri=getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,v);
                    if(uri==null) return null;
                    try(OutputStream out=getContentResolver().openOutputStream(uri)){
                        if(out==null) return null;
                        out.write(bytes);
                    }
                    return uri;
                }
                File dir=getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if(dir==null) return null;
                if(!dir.exists()) dir.mkdirs();
                File f=new File(dir,name);
                try(FileOutputStream out=new FileOutputStream(f)){ out.write(bytes); }
                return Uri.fromFile(f);
            } catch(Exception e){ return null; }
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
        st.setGeolocationEnabled(true); st.setMediaPlaybackRequiresUserGesture(false);
        st.setUserAgentString(st.getUserAgentString()+" InVertexApp/2.22 Android");
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView,true);
        webView.setWebViewClient(new WebViewClient(){
            @Override public void onPageFinished(WebView v,String u){
                if(openingRef[0]!=null) openingRef[0].setPageReady();
            }
        }); webView.setWebChromeClient(new WebChromeClient(){
            @Override public void onPermissionRequest(final PermissionRequest request){
                runOnUiThread(() -> {
                    java.util.ArrayList<String> wanted=new java.util.ArrayList<>();
                    for(String resource:request.getResources()){
                        if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) wanted.add("android.permission.RECORD_AUDIO");
                        else if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) wanted.add("android.permission.CAMERA");
                    }
                    String[] missing=missingPermissions(wanted.toArray(new String[0]));
                    if(missing.length==0){ request.grant(request.getResources()); return; }
                    if(pendingWebPermission!=null) pendingWebPermission.deny();
                    pendingWebPermission=request;
                    requestPermissions(missing,REQ_WEB_PERMISSION);
                });
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request){
                if(pendingWebPermission==request) pendingWebPermission=null;
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){
                if(hasPermission("android.permission.ACCESS_FINE_LOCATION")
                    || hasPermission("android.permission.ACCESS_COARSE_LOCATION")){
                    callback.invoke(origin,true,false); return;
                }
                pendingGeoOrigin=origin; pendingGeoCallback=callback;
                requestPermissions(new String[]{"android.permission.ACCESS_FINE_LOCATION","android.permission.ACCESS_COARSE_LOCATION"},REQ_GEO_PERMISSION);
            }
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
                if(filePathCallback!=null) filePathCallback.onReceiveValue(null);
                filePathCallback=callback;
                try {
                    Intent intent=params.createIntent();
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    startActivityForResult(Intent.createChooser(intent,"Escolher arquivo"),REQ_FILE_CHOOSER);
                    return true;
                } catch(Exception e){
                    filePathCallback=null; callback.onReceiveValue(null); return false;
                }
            }
        });
        webView.addJavascriptInterface(new NativeBridge(),"InVertexNative");
        webView.setDownloadListener((url,userAgent,disposition,mime,length) -> {
            try { startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url))); }
            catch(Exception ignored){}
        });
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
    @Override public void onRequestPermissionsResult(int requestCode,String[] permissions,int[] grantResults){
        super.onRequestPermissionsResult(requestCode,permissions,grantResults);
        boolean granted=grantResults.length>0;
        for(int result:grantResults) if(result!=PackageManager.PERMISSION_GRANTED) granted=false;
        if(requestCode==REQ_WEB_PERMISSION && pendingWebPermission!=null){
            if(granted) pendingWebPermission.grant(pendingWebPermission.getResources());
            else pendingWebPermission.deny();
            pendingWebPermission=null;
        }
        if(requestCode==REQ_GEO_PERMISSION && pendingGeoCallback!=null){
            pendingGeoCallback.invoke(pendingGeoOrigin,granted,false);
            pendingGeoCallback=null; pendingGeoOrigin=null;
        }
    }
    @Override protected void onActivityResult(int requestCode,int resultCode,Intent data){
        super.onActivityResult(requestCode,resultCode,data);
        if(requestCode!=REQ_FILE_CHOOSER || filePathCallback==null) return;
        Uri[] result=null;
        if(resultCode==RESULT_OK && data!=null){
            if(data.getClipData()!=null && data.getClipData().getItemCount()>0){
                result=new Uri[data.getClipData().getItemCount()];
                for(int i=0;i<result.length;i++) result[i]=data.getClipData().getItemAt(i).getUri();
            } else if(data.getData()!=null) result=new Uri[]{data.getData()};
        }
        filePathCallback.onReceiveValue(result);
        filePathCallback=null;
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
