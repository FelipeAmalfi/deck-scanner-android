package br.app.manascanner;
import android.app.Activity;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.*;
import android.widget.Toast;
import java.io.*;

public class Main extends Activity {
 static final String BASE="https://appassets.androidplatform.net/";
 ValueCallback<Uri[]> callback;
 String pending;
 WebView web;
 LiveCamera live;
 final java.util.concurrent.ExecutorService collectorQueue=java.util.concurrent.Executors.newSingleThreadExecutor();
 CollectorEngine collector;
 @JavascriptInterface public boolean hasCollector(){return CollectorEngine.AVAILABLE;}
 final int CAMERA_REQUEST = 41;
 @JavascriptInterface public void startLive(){
  runOnUiThread(()->{
   if(live!=null)return;
   if(checkSelfPermission(android.Manifest.permission.CAMERA)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
    requestPermissions(new String[]{android.Manifest.permission.CAMERA},CAMERA_REQUEST);
   }else showLive();
  });
 }
 void showLive(){
  if(live!=null)return;
  if(CollectorEngine.AVAILABLE && collector==null)collector=new CollectorEngine(this);
  live=new LiveCamera(this,collector);
  addContentView(live,new android.view.ViewGroup.LayoutParams(-1,-1));
 }
 @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] grants){
  super.onRequestPermissionsResult(code,permissions,grants);
  if(code!=CAMERA_REQUEST)return;
  if(grants.length>0 && grants[0]==android.content.pm.PackageManager.PERMISSION_GRANTED)showLive();
  else liveEvent("error","Permita o uso da câmera para escanear ao vivo.");
 }
 void liveEvent(String event,String value){
  web.evaluateJavascript("window.ManaLive?.event("+org.json.JSONObject.quote(event)+","+org.json.JSONObject.quote(value)+")",null);
 }
 @JavascriptInterface public void nextLiveFrame(){
  runOnUiThread(()->{if(live!=null)live.frame();});
 }
 @JavascriptInterface public void liveFeedback(String value){
  runOnUiThread(()->{if(live!=null)live.feedback(value);});
 }
 void closeLive(){
  if(live==null)return;
  live.dispose();
  ((android.view.ViewGroup)live.getParent()).removeView(live);
  live=null;
  liveEvent("closed","");
 }
 @Override protected void onPause(){ closeLive();super.onPause(); }
 @Override public void onConfigurationChanged(android.content.res.Configuration config){
  super.onConfigurationChanged(config);
  closeLive();
 }

 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  web=new WebView(this);
  setContentView(web);
  WebSettings settings=web.getSettings();
  settings.setJavaScriptEnabled(true);
  settings.setDomStorageEnabled(true);
  settings.setUserAgentString(settings.getUserAgentString()+" ManaScanner/0.1");
  settings.setAllowFileAccess(false);
  web.addJavascriptInterface(this,"Android");
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
   public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
    String url=r.getUrl().toString();
    if(url.startsWith("https://api.scryfall.com/")||url.startsWith("https://cards.scryfall.io/"))return null;
    if(url.startsWith(BASE)){
     String path=r.getUrl().getPath().substring(1);
     String mime=path.endsWith(".js")?"application/javascript":path.endsWith(".html")?"text/html":path.endsWith(".png")?"image/png":"application/octet-stream";
     try{return new WebResourceResponse(mime,mime.startsWith("image")||path.endsWith(".gz")?null:"UTF-8",getAssets().open(path));}
     catch(IOException ignored){}
    }
    return new WebResourceResponse("text/plain","UTF-8",null);
   }
  });
  web.setWebChromeClient(new WebChromeClient(){
   public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> cb,FileChooserParams p){
    callback=cb;
    Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
    if(p.isCaptureEnabled()){
     Photo.file(Main.this).delete();
     pick=new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,Photo.URI)
       .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION|Intent.FLAG_GRANT_READ_URI_PERMISSION);
     pick.setClipData(ClipData.newRawUri("foto",Photo.URI));
    }
    try{startActivityForResult(pick,p.isCaptureEnabled()?1:2);}
    catch(ActivityNotFoundException ex){callback=null;cb.onReceiveValue(null);toast("Aplicativo indisponível");}
    return true;
   }
  });
  web.loadUrl(BASE+"index.html");
 }
 void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
 @JavascriptInterface public void save(String name,String text){
  runOnUiThread(()->{
   pending=text;
   String mime=name.endsWith(".json")?"application/json":name.endsWith(".csv")?"text/csv":"text/plain";
   startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,name),3);
  });
 }
 protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);
  Uri uri=data==null?null:data.getData();
  if(request==3){
   if(result==RESULT_OK&&uri!=null&&pending!=null){
    try(OutputStream out=getContentResolver().openOutputStream(uri)){out.write(pending.getBytes("UTF-8"));toast("Arquivo salvo");}
    catch(Exception ex){toast("Erro ao salvar arquivo");}
   }
   pending=null;
  }else if(callback!=null){
   if(request==1){revokeUriPermission(Photo.URI,3);uri=Photo.URI;}
   callback.onReceiveValue(result==RESULT_OK&&uri!=null?new Uri[]{uri}:null);
   callback=null;
  }
 }
 public void onBackPressed(){
  if(live!=null){closeLive();return;}
  web.evaluateJavascript("document.querySelector('dialog').open",v->{
   if("true".equals(v))web.evaluateJavascript("document.querySelector('dialog').close()",null);
   else moveTaskToBack(true);
  });
 }
}
