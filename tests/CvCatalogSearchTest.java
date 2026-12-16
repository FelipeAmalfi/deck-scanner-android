package br.app.manascanner;
import java.nio.ShortBuffer;

public class CvCatalogSearchTest {
 public static void main(String[] args){
  // ±1 in binary16: 0x3c00 and 0xbc00.
  float[] query=new float[CvCatalogSearch.DIMENSIONS];query[0]=1f;
  short[] gallery=new short[3*CvCatalogSearch.DIMENSIONS];
  gallery[0]=(short)0x3c00; gallery[128]=(short)0x3c00; gallery[256]=(short)0xbc00;
  ShortBuffer data=ShortBuffer.wrap(gallery);
  CvCatalogSearch.Hit hit=CvCatalogSearch.search(data,new String[]{"oracleA","oracleA","oracleB"},query);
  if(hit==null||hit.row!=0||hit.score!=1f)throw new AssertionError("same-card reprints should not create ambiguity");
  if(CvCatalogSearch.search(data,new String[]{"oracleA","oracleB","oracleC"},query)!=null)
   throw new AssertionError("an equally likely different card must be rejected");
  query[0]=-1f;
  hit=CvCatalogSearch.search(data,new String[]{"oracleA","oracleA","oracleB"},query);
  if(hit==null||hit.row!=2)throw new AssertionError("negative FP16 values should work");
  query[0]=0f;
  if(CvCatalogSearch.search(data,new String[]{"oracleA","oracleA","oracleB"},query)!=null)
   throw new AssertionError("low similarity should be rejected");
  System.out.println("4 gallery tests passed.");
 }
}
