package br.app.manascanner;

import java.nio.ShortBuffer;

/** Float16 Scryfall gallery scoring. Score separation is measured across card identities. */
final class CvCatalogSearch {
 static final int DIMENSIONS=128;
 private static final float[] HALF=new float[65536];
 static{
  for(int bits=0;bits<HALF.length;bits++){
   int exponent=(bits>>>10)&31, fraction=bits&1023;
   float magnitude=exponent==0 ? Math.scalb((float)fraction,-24)
      : exponent==31 ? (fraction==0 ? Float.POSITIVE_INFINITY : Float.NaN)
      : Math.scalb(1f+fraction/1024f,exponent-15);
   HALF[bits]=(bits&32768)==0?magnitude:-magnitude;
  }
 }
 static final class Hit {
  final int row;
  final float score;
  Hit(int row,float score){this.row=row;this.score=score;}
 }
 static Hit search(ShortBuffer table,String[] oracleIds,float[] normalized){
  if(normalized.length!=DIMENSIONS||table.limit()!=(long)oracleIds.length*DIMENSIONS)
   throw new IllegalArgumentException("CollectorVision gallery shape");
  int first=-1,other=-1; float best=-2,runner=-2;
  for(int row=0,base=0;row<oracleIds.length;row++,base+=DIMENSIONS){
   float score=0;
   for(int i=0;i<DIMENSIONS;i++)score+=normalized[i]*HALF[table.get(base+i)&65535];
   if(score>best){
    if(first>=0&&!oracleIds[row].equals(oracleIds[first])){runner=best;other=first;}
    first=row;best=score;
   }else if(first>=0&&!oracleIds[row].equals(oracleIds[first])&&score>runner){runner=score;other=row;}
  }
  if(first<0||best<.55f||(other>=0&&best-runner<.045f))return null;
  return new Hit(first,best);
 }
}
