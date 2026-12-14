package br.app.manascanner;
import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.*;

public class Photo extends ContentProvider {
 public static final Uri URI=Uri.parse("content://br.app.manascanner.photo/name.jpg");
 public boolean onCreate(){return true;}
 public String getType(Uri uri){return "image/jpeg";}
 static File file(Context ctx){return new File(ctx.getCacheDir(),"name.jpg");}
 public ParcelFileDescriptor openFile(Uri u,String mode)throws FileNotFoundException{
  if(!URI.equals(u))throw new FileNotFoundException();
  return ParcelFileDescriptor.open(file(getContext()),ParcelFileDescriptor.parseMode(mode));
 }
 public Cursor query(Uri u,String[] p,String s,String[] a,String o){
  MatrixCursor cursor=new MatrixCursor(new String[]{"_display_name","_size"});
  cursor.addRow(new Object[]{"name.jpg",file(getContext()).length()});
  return cursor;
 }
 public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
 public int delete(Uri u,String s,String[] a){return 0;}
 public int update(Uri u,ContentValues v,String s,String[] a){return 0;}
}
