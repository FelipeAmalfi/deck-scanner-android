package br.app.manascanner;

import android.graphics.*;
import android.hardware.Camera;
import android.view.*;
import android.widget.*;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.util.List;

/** Camera preview and guide in Android. Frames are sampled in memory, not stored as photos. */
@SuppressWarnings("deprecation")
final class LiveCamera extends FrameLayout implements TextureView.SurfaceTextureListener {
 private final Main host;
 private final CollectorEngine collector;
 private final TextureView preview;
 private final View guide;
 private final TextView status;
 private Camera camera;
 private boolean reading, closed;
 private long lastPreviewUpdate;
 private String phase="";
 private static final String WAITING="Aguardando imagem da câmera…";
 private static final String PROCESSING="Carregando reconhecimento local…";
 private static final String SEARCHING="Buscando a carta. Centralize, evite reflexos e aproxime se necessário.";
 private static final String CHECKING="Possível carta. Segure parada para confirmar.";

 LiveCamera(Main host, CollectorEngine engine){
  super(host); this.host=host; this.collector=engine;
  setBackgroundColor(0xff10121b);
  preview=new TextureView(host);
  addView(preview,new LayoutParams(-1,-1));
  guide=new View(host){
   private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
   @Override protected void onDraw(Canvas c){
    RectF box=box(getWidth(),getHeight());
    paint.setStyle(Paint.Style.FILL);paint.setColor(0x98000000);
    c.drawRect(0,0,getWidth(),box.top,paint);c.drawRect(0,box.bottom,getWidth(),getHeight(),paint);
    c.drawRect(0,box.top,box.left,box.bottom,paint);c.drawRect(box.right,box.top,getWidth(),box.bottom,paint);
    paint.setStyle(Paint.Style.STROKE);paint.setStrokeWidth(4);paint.setColor(0xffc5ff98);
    c.drawRoundRect(box,12,12,paint);
   }
  };
  addView(guide,new LayoutParams(-1,-1));
  LinearLayout bar=new LinearLayout(host);
  bar.setOrientation(LinearLayout.VERTICAL);
  bar.setPadding(dp(16),dp(12),dp(16),dp(16));
  bar.setBackgroundColor(0xe610121b);
  status=new TextView(host);status.setTextColor(0xffffffff);status.setTextSize(16);
  status.setText(collector==null?"Enquadre uma carta inteira no retângulo, em pé e sem reflexos.":WAITING);
  bar.addView(status);
  LinearLayout actions=new LinearLayout(host);
  Button copy=new Button(host);copy.setText("Nova cópia");
  copy.setOnClickListener(v->host.liveEvent("rearm",""));
  Button review=new Button(host);review.setText("Revisar");
  review.setOnClickListener(v->host.closeLive());
  actions.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
  actions.addView(review,new LinearLayout.LayoutParams(0,-2,1));bar.addView(actions);
  addView(bar,new LayoutParams(-1,-2,Gravity.BOTTOM));
  preview.setSurfaceTextureListener(this);
 }
 private int dp(int d){return Math.round(d*getResources().getDisplayMetrics().density);}
 private static RectF box(float w,float h){
  float width=Math.min(w*.78f,h*.61f*.715f), height=width/.715f;
  return new RectF((w-width)/2,(h-height)*.44f,(w+width)/2,(h-height)*.44f+height);
 }
 @Override public void onSurfaceTextureAvailable(SurfaceTexture surface,int w,int h){
  try{
   Camera.CameraInfo info=new Camera.CameraInfo();
   int back=-1;
   for(int i=0;i<Camera.getNumberOfCameras();i++){
    Camera.getCameraInfo(i,info);
    if(info.facing==Camera.CameraInfo.CAMERA_FACING_BACK){back=i;break;}
   }
   if(back<0)throw new IllegalStateException();
   camera=Camera.open(back);
   int rotation=host.getWindowManager().getDefaultDisplay().getRotation();
   int degrees=(rotation==Surface.ROTATION_90?90:rotation==Surface.ROTATION_180?180:rotation==Surface.ROTATION_270?270:0);
   int orientation=(info.orientation-degrees+360)%360;
   camera.setDisplayOrientation(orientation);
   Camera.Parameters p=camera.getParameters();
   List<String> focus=p.getSupportedFocusModes();
   if(focus!=null && focus.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE))
    p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
   Camera.Size size=p.getPreviewSize();
   boolean swap=orientation%180!=0;
   float fw=swap?size.height:size.width,fh=swap?size.width:size.height;
   float scale=Math.max(w/fw,h/fh);
   Matrix transform=new Matrix();
   transform.setScale(fw*scale/w,fh*scale/h,w/2f,h/2f);
   preview.setTransform(transform);
   camera.setParameters(p);
   camera.setPreviewTexture(surface);
   camera.startPreview();
   android.util.Log.d("ManaCV","Camera preview started");
   host.liveEvent("ready","");
  }catch(Exception e){host.closeLive();host.liveEvent("error","Não consegui abrir a câmera traseira. Você ainda pode buscar pelo nome.");}
 }
 @Override public void onSurfaceTextureSizeChanged(SurfaceTexture surface,int w,int h){}
 @Override public boolean onSurfaceTextureDestroyed(SurfaceTexture surface){ release();return true; }
 @Override public void onSurfaceTextureUpdated(SurfaceTexture surface){lastPreviewUpdate=android.os.SystemClock.elapsedRealtime();}

 void frame(){
  if(closed || reading)return;
  if(camera==null || lastPreviewUpdate==0 || android.os.SystemClock.elapsedRealtime()-lastPreviewUpdate>1500){
   if(collector!=null)setPhase(WAITING);
   host.liveEvent(collector==null?"frame":"cv-waiting","");return;
  }
  // Sample the exact visible guide from the transformed preview.
  int w=Math.min(720,preview.getWidth()), h=Math.max(1,Math.round(w*preview.getHeight()/(float)Math.max(1,preview.getWidth())));
  if(w<1)return;
  Bitmap full;
  try{full=preview.getBitmap(w,h);}
  catch(IllegalStateException stopped){full=null;}
  if(full==null){
   if(collector!=null)setPhase(WAITING);
   host.liveEvent(collector==null?"frame":"cv-waiting","");return;
  }
  RectF rect=box(w,h);
  if(collector!=null){
   // Crop around the guide before detection. Keep a 10% margin on each side
   // for perspective and framing errors without shrinking the card into the background.
   rect.inset(-rect.width()*.10f,-rect.height()*.10f);
   int l=Math.max(0,Math.round(rect.left)), t=Math.max(0,Math.round(rect.top));
   int r=Math.min(w,Math.round(rect.right)), b=Math.min(h,Math.round(rect.bottom));
   Bitmap roi=Bitmap.createBitmap(full,l,t,r-l,b-t);
   if(roi!=full)full.recycle();
   recognize(roi);return;
  }
  Bitmap card=Bitmap.createBitmap(full,Math.round(rect.left),Math.round(rect.top),Math.round(rect.width()),Math.round(rect.height()));
  if(card!=full)full.recycle();
  reading=true;
  new Thread(()->{
   String payload="";
   try(ByteArrayOutputStream buffer=new ByteArrayOutputStream()){
    card.compress(Bitmap.CompressFormat.JPEG,82,buffer);
    payload=Base64.encodeToString(buffer.toByteArray(),Base64.NO_WRAP);
   }catch(Exception ignored){}finally{card.recycle();}
   final String jpeg=payload;
   host.runOnUiThread(()->{reading=false;if(!closed)host.liveEvent("frame",jpeg);});
  },"mana-live-frame").start();
 }
 private void recognize(Bitmap bitmap){
  reading=true;
  if(phase.isEmpty()||phase.equals(WAITING))setPhase(PROCESSING);
  host.collectorQueue.execute(()->{
   String result="";
   String error=null;
   try{result=collector.identify(bitmap);}
   catch(Exception|LinkageError failure){
    android.util.Log.e("ManaCV","Local recognition unavailable",failure);error="Não consegui carregar o reconhecimento local.";
   }finally{bitmap.recycle();}
   final String message=error==null?result:error;
   final String event=error==null?"cv-result":"cv-error";
   host.runOnUiThread(()->{
    reading=false;
    if(closed)return;
    if(event.equals("cv-error"))setPhase(message);
    else if(!phase.startsWith("+"))setPhase(resultPhase(message));
    host.liveEvent(event,message);
   });
  });
 }
 private static String resultPhase(String value){return value.isEmpty()?SEARCHING:CHECKING;}
 private void setPhase(String value){
  if(value.equals(phase))return;
  phase=value;
  status.setText(value.startsWith("+")?value.substring(1):value);
  if(collector!=null)android.util.Log.d("ManaCV",status.getText().toString());
 }
 void feedback(String value){
  boolean hit=value.startsWith("+");
  setPhase(value);
  if(hit)performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
 }
 private void release(){if(camera!=null){try{camera.stopPreview();}finally{camera.release();camera=null;}}}
 void dispose(){closed=true;release();}
}
