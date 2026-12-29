package br.com.invertex.whatsapp;
import android.app.Activity; import android.app.AlertDialog;
import android.app.Notification; import android.app.NotificationChannel; import android.app.NotificationManager; import android.app.PendingIntent;
import android.content.Context; import android.content.Intent;
import android.net.Uri; import android.os.Build;
import android.widget.Toast;
import org.json.JSONObject; import java.io.BufferedReader; import java.io.InputStreamReader;
import java.net.HttpURLConnection; import java.net.URL;
public class UpdateChecker {
  /** Código realmente instalado (PackageManager), nunca constante manual:
      constante desatualizada fazia pedir a mesma versão em ciclo. */
  static long installedVersionCode(Activity a){
    try{
      android.content.pm.PackageInfo pi=a.getPackageManager()
        .getPackageInfo(a.getPackageName(),0);
      return Build.VERSION.SDK_INT>=28 ? pi.getLongVersionCode() : pi.versionCode;
    }catch(Exception e){ return Long.MAX_VALUE; }
  }
  private static final String BASE = "https://invertex-solutions-os.vercel.app";
  public static void check(Activity a) {
    new Thread(() -> {
      try {
        HttpURLConnection c=(HttpURLConnection)new URL(BASE+"/api/app-version?t="+System.currentTimeMillis()).openConnection();
        c.setUseCaches(false); c.setRequestProperty("Cache-Control","no-cache"); c.setConnectTimeout(8000); c.setReadTimeout(8000);
        if(c.getResponseCode()!=200) return;
        BufferedReader r=new BufferedReader(new InputStreamReader(c.getInputStream(),"UTF-8"));
        StringBuilder sb=new StringBuilder(); String line;
        while((line=r.readLine())!=null) sb.append(line);
        JSONObject android=new JSONObject(sb.toString()).optJSONObject("android");
        if(android==null) return;
        long code=android.optLong("versionCode",0);
        String name=android.optString("versionName",""), apk=android.optString("apkUrl",""), notes=android.optString("notes","");
        // Só versão mais nova: igual ou antiga nunca avisa (anti-loop).
        if(code<=installedVersionCode(a)||apk.isEmpty()) return;
        notifyNewVersion(a,code,name);
        if(apk.startsWith("/")) apk=BASE+apk;
        final String url=apk;
        a.runOnUiThread(() -> new AlertDialog.Builder(a).setTitle("Atualização disponível")
          .setMessage("Nova versão "+name+(notes.isEmpty()?"":"\n"+notes))
          .setPositiveButton("Instalar agora",(d,w)->download(a,url))
          .setNegativeButton("Depois",null).show());
      } catch(Exception ignored) {}
    }).start();
  }
  /** Notificação automática da versão nova (uma vez por versionCode).
      Instalar sem abrir o instalador não é permitido pelo Android para
      app comum: "Instalar agora" baixa e abre a confirmação do sistema. */
  private static void notifyNewVersion(Activity a,long code,String name){
    try{
      android.content.SharedPreferences prefs=a.getSharedPreferences("updates",Context.MODE_PRIVATE);
      if(prefs.getLong("notifiedVersionCode",0)>=code) return;
      prefs.edit().putLong("notifiedVersionCode",code).apply();
      NotificationManager nm=(NotificationManager)a.getSystemService(Context.NOTIFICATION_SERVICE);
      if(Build.VERSION.SDK_INT>=26){
        nm.createNotificationChannel(new NotificationChannel(
          "invertex_updates","Atualizações do aplicativo",NotificationManager.IMPORTANCE_DEFAULT));
      }
      Intent open=new Intent(a,PanelActivity.class);
      open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP);
      PendingIntent pi=PendingIntent.getActivity(a,7101,open,
        PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
      Notification.Builder b=Build.VERSION.SDK_INT>=26
        ? new Notification.Builder(a,"invertex_updates") : new Notification.Builder(a);
      b.setSmallIcon(android.R.drawable.stat_sys_download_done)
       .setContentTitle("Nova versão "+name+" disponível")
       .setContentText("Toque para abrir e instalar agora.")
       .setContentIntent(pi).setAutoCancel(true);
      nm.notify(7101,b.build());
    }catch(Exception ignored){}
  }
  /** Abre o download oficial no navegador. O app nao baixa nem instala
      APK por conta propria: esse padrao (dropper) fazia o Play Protect
      classificar o InVertex como nocivo e bloquear a instalacao. */
  private static void download(Activity a,String apk){
    try{
      Intent open=new Intent(Intent.ACTION_VIEW,Uri.parse(apk));
      open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      a.startActivity(open);
      Toast.makeText(a,"Baixe e instale a nova versao pelo navegador.",Toast.LENGTH_LONG).show();
    }catch(Exception e){
      Toast.makeText(a,"Nao foi possivel abrir o download agora. Tente de novo.",Toast.LENGTH_LONG).show();
    }
  }
}
