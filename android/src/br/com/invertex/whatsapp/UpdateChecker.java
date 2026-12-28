package br.com.invertex.whatsapp;
import android.app.Activity; import android.app.AlertDialog; import android.app.DownloadManager;
import android.content.BroadcastReceiver; import android.content.Context; import android.content.Intent;
import android.content.IntentFilter; import android.database.Cursor; import android.net.Uri; import android.os.Build;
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
        if(code<=installedVersionCode(a)||apk.isEmpty()) return;
        if(apk.startsWith("/")) apk=BASE+apk;
        final String url=apk;
        a.runOnUiThread(() -> new AlertDialog.Builder(a).setTitle("Atualização disponível")
          .setMessage("Nova versão "+name+(notes.isEmpty()?"":"\n"+notes))
          .setPositiveButton("Atualizar",(d,w)->download(a,url))
          .setNegativeButton("Depois",null).show());
      } catch(Exception ignored) {}
    }).start();
  }
  private static void download(Activity a,String apk){
    try{
      DownloadManager dm=(DownloadManager)a.getSystemService(Context.DOWNLOAD_SERVICE);
      DownloadManager.Request req=new DownloadManager.Request(Uri.parse(apk));
      req.setTitle("InVertex Android"); req.setDescription("Baixando atualização");
      req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
      req.setDestinationInExternalFilesDir(a,null,"invertex-android.apk");
      req.setMimeType("application/vnd.android.package-archive");
      long id=dm.enqueue(req);
      Toast.makeText(a,"Baixando atualização…",Toast.LENGTH_SHORT).show();
      BroadcastReceiver receiver=new BroadcastReceiver(){
        @Override public void onReceive(Context ctx,Intent intent){
          long done=intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID,-1);
          if(done!=id) return;
          try{ ctx.unregisterReceiver(this); }catch(Exception ignored){}
          Uri uri=dm.getUriForDownloadedFile(id);
          if(uri==null){ Toast.makeText(ctx,"Download concluído. Abra Downloads para instalar.",Toast.LENGTH_LONG).show(); return; }
          Intent install=new Intent(Intent.ACTION_VIEW);
          install.setDataAndType(uri,"application/vnd.android.package-archive");
          install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_ACTIVITY_NEW_TASK);
          try{ ctx.startActivity(install); }
          catch(Exception e){ Toast.makeText(ctx,"Permita instalar aplicativos e toque na notificação do download.",Toast.LENGTH_LONG).show(); }
        }
      };
      if(Build.VERSION.SDK_INT>=33) a.registerReceiver(receiver,new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE),Context.RECEIVER_EXPORTED);
      else a.registerReceiver(receiver,new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE));
    }catch(Exception e){
      Toast.makeText(a,"Não foi possível baixar agora. Tente de novo.",Toast.LENGTH_LONG).show();
    }
  }
}
