package br.app.manascanner;

import ai.onnxruntime.*;
import android.content.Context;
import android.graphics.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.nio.*;
import java.nio.channels.FileChannel;
import java.util.*;

/** Original Android adapter for CollectorVision's published ONNX model and catalog formats. */
final class CollectorEngine {
 static final boolean AVAILABLE = true;
 private static final int DIMS=128, DETECTOR=384, EMBEDDER=448;
 private final Context app;
 private OrtEnvironment environment;
 private OrtSession corners, embedder;
 private ShortBuffer table;
 private String[] cardIds, oracleIds;

 CollectorEngine(Context context){app=context.getApplicationContext();}

 private static byte[] bytes(InputStream stream)throws IOException{
  try(InputStream in=stream;ByteArrayOutputStream out=new ByteArrayOutputStream()){
   byte[] buffer=new byte[65536];int count;
   while((count=in.read(buffer))!=-1)out.write(buffer,0,count);
   return out.toByteArray();
  }
 }
 private String[] ids(String name)throws Exception{
  JSONArray a=new JSONArray(new String(bytes(app.getAssets().open("cv/"+name)),java.nio.charset.StandardCharsets.UTF_8));
  String[] ids=new String[a.length()];
  for(int i=0;i<ids.length;i++)ids[i]=a.optString(i,"");
  return ids;
 }
 private void init()throws Exception{
  if(embedder!=null)return;
  String[] newCards=ids("cards.json"), newOracles=ids("oracle.json");
  File modelFolder=new File(app.getFilesDir(),"collectorvision-milo-20260709");
  if(!modelFolder.isDirectory()&&!modelFolder.mkdirs())throw new IOException("catalog directory");
  File local=new File(modelFolder,"embeddings.bin");
  long size=(long)newCards.length*DIMS*2;
  if(newOracles.length!=newCards.length||newCards.length<1)throw new IOException("catalog IDs");
  if(!local.isFile()||local.length()!=size){
   try(InputStream in=app.getAssets().open("cv/embeddings.bin");FileOutputStream out=new FileOutputStream(local)){
    byte[] block=new byte[65536];int n;
    while((n=in.read(block))!=-1)out.write(block,0,n);
   }
  }
  if(local.length()!=size)throw new IOException("catalog size");
  ShortBuffer newTable;
  try(RandomAccessFile f=new RandomAccessFile(local,"r")){
   newTable=f.getChannel().map(FileChannel.MapMode.READ_ONLY,0,size).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
  }
  environment=OrtEnvironment.getEnvironment();
  OrtSession det=null;
  try(OrtSession.SessionOptions opt=new OrtSession.SessionOptions()){
   opt.setIntraOpNumThreads(Math.max(1,Math.min(4,Runtime.getRuntime().availableProcessors()/2)));
   opt.setInterOpNumThreads(1);
   opt.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
   det=environment.createSession(bytes(app.getAssets().open("cv/detector.onnx")),opt);
   embedder=environment.createSession(bytes(app.getAssets().open("cv/milo.onnx")),opt);
  }catch(Exception e){if(det!=null)det.close();throw e;}
  corners=det; table=newTable; cardIds=newCards;oracleIds=newOracles;
 }

 private static FloatBuffer tensor(Bitmap bmp,int size){
  Bitmap scaled=Bitmap.createScaledBitmap(bmp,size,size,true);
  int n=size*size;
  int[] px=new int[n];
  scaled.getPixels(px,0,size,0,0,size,size);
  if(scaled!=bmp)scaled.recycle();
  FloatBuffer a=ByteBuffer.allocateDirect(n*3*4).order(ByteOrder.nativeOrder()).asFloatBuffer();
  for(int x:px)a.put((((x>>>16)&255)/255f-.485f)/.229f);
  for(int x:px)a.put((((x>>>8)&255)/255f-.456f)/.224f);
  for(int x:px)a.put(((x&255)/255f-.406f)/.225f);
  a.rewind();return a;
 }
 private OrtSession.Result infer(OrtSession s,Bitmap b,int size)throws OrtException{
  try(OnnxTensor t=OnnxTensor.createTensor(environment,tensor(b,size),new long[]{1,3,size,size})){
   return s.run(Collections.singletonMap(s.getInputNames().iterator().next(),t));
  }
 }
 private static float[] output(OrtSession.Result rs,String name,int expected){
  OnnxValue found=rs.get(name).orElseThrow(()->new IllegalStateException(name));
  FloatBuffer b=((OnnxTensor)found).getFloatBuffer();
  if(b.remaining()<expected)throw new IllegalStateException(name+" shape");
  float[] a=new float[expected];b.get(a);return a;
 }
 private static float[] embedding(OrtSession.Result rs){
  FloatBuffer b=((OnnxTensor)rs.get(0)).getFloatBuffer();
  if(b.remaining()!=DIMS)throw new IllegalStateException("embedding dimension");
  float[] e=new float[DIMS]; b.get(e);
  double norm=0;
  for(float x:e)norm+=x*x;
  if(!Double.isFinite(norm)||norm<=0)throw new IllegalStateException("empty embedding");
  float den=(float)Math.sqrt(norm);
  for(int i=0;i<e.length;i++)e[i]/=den;
  return e;
 }
 private static float[] quad(float[] raw,int w,int h){
  final float[][] pts=new float[4][2];
  double centerX=0,centerY=0;
  for(int i=0;i<4;i++){
   if(!Float.isFinite(raw[2*i])||!Float.isFinite(raw[2*i+1]))return null;
   pts[i][0]=Math.max(0,Math.min(1,raw[2*i]))*(w-1);
   pts[i][1]=Math.max(0,Math.min(1,raw[2*i+1]))*(h-1);
   centerX+=pts[i][0]/4;centerY+=pts[i][1]/4;
  }
  final double cx=centerX,cy=centerY;
  Arrays.sort(pts,Comparator.comparingDouble(p->Math.atan2(p[1]-cy,p[0]-cx)));
  int start=0;double area=0;
  for(int i=0;i<4;i++){
   if(pts[i][0]/w+pts[i][1]/h<pts[start][0]/w+pts[start][1]/h)start=i;
   float[] a=pts[i],b=pts[(i+1)%4];
   area+=a[0]*b[1]-b[0]*a[1];
   if(Math.hypot(a[0]-b[0],a[1]-b[1])<Math.min(w,h)*.14)return null;
  }
  if(area/2<w*h*.11 || area/2>w*h*.97)return null;
  float[] q=new float[8];
  for(int i=0;i<4;i++){q[2*i]=pts[(start+i)%4][0];q[2*i+1]=pts[(start+i)%4][1];}
  double width=Math.hypot(q[2]-q[0],q[3]-q[1])+Math.hypot(q[6]-q[4],q[7]-q[5]);
  double height=Math.hypot(q[6]-q[0],q[7]-q[1])+Math.hypot(q[4]-q[2],q[5]-q[3]);
  return width/height>.44&&width/height<1.05?q:null;
 }
 private static Bitmap flatten(Bitmap image,float[] quad){
  Matrix map=new Matrix();int d=EMBEDDER-1;
  if(!map.setPolyToPoly(quad,0,new float[]{0,0,d,0,d,d,0,d},0,4))return null;
  Bitmap crop=Bitmap.createBitmap(EMBEDDER,EMBEDDER,Bitmap.Config.ARGB_8888);
  Canvas c=new Canvas(crop);c.drawColor(Color.BLACK);
  c.drawBitmap(image,map,new Paint(Paint.FILTER_BITMAP_FLAG));return crop;
 }
 synchronized String identify(Bitmap image)throws Exception{
  init();
  float[] quad;
  try(OrtSession.Result r=infer(corners,image,DETECTOR)){
   float sharpness=output(r,"sharpness",1)[0];
   if(!Float.isFinite(sharpness)||sharpness<.02f)return "";
   quad=quad(output(r,"corners",8),image.getWidth(),image.getHeight());
  }
  if(quad==null)return "";
  Bitmap crop=flatten(image,quad);if(crop==null)return "";
  float[] e;
  try(OrtSession.Result r=infer(embedder,crop,EMBEDDER)){e=embedding(r);}
  finally{crop.recycle();}
  CvCatalogSearch.Hit hit=CvCatalogSearch.search(table,oracleIds,e);
  if(hit==null)return "";
  return new JSONObject().put("id",cardIds[hit.row]).put("oracle",oracleIds[hit.row]).put("score",hit.score).toString();
 }
}
