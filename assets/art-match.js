/* Local visual comparison for aligned, standard art frames. OCR is not a match signal. */
'use strict'
const ArtMatch = (() => {
 const SIDE = 16
 function describe(rgba) {
  const n = rgba.length / 4, grey = [], cb = [], cr = []
  for (let i = 0; i < rgba.length; i += 4) {
   const [r,g,b] = [rgba[i], rgba[i+1], rgba[i+2]]
   grey.push(.299*r + .587*g + .114*b); cb.push(b-g); cr.push(r-g)
  }
  const mean = grey.reduce((a,v)=>a+v,0)/n
  const sd = Math.sqrt(grey.reduce((a,v)=>a+(v-mean)**2,0)/n)
  if (sd < 11) return null
  return { l:grey.map(v=>(v-mean)/sd), cb, cr }
 }
 function similarity(a,b) {
  if (!a || !b || a.l.length!==b.l.length) return -1
  let l=0, c=0
  for(let i=0;i<a.l.length;i++){
   l+=a.l[i]*b.l[i]
   c+=Math.min(110,Math.abs(a.cb[i]-b.cb[i])+Math.abs(a.cr[i]-b.cr[i]))
  }
  return l/a.l.length-.28*(c/a.l.length/110)
 }
 function select(probes, candidates) {
  const ranked=candidates.map(candidate=>({
   candidate, score:Math.max(-1,...probes.map(probe=>similarity(probe,candidate.descriptor)))
  })).sort((a,b)=>b.score-a.score)
  const [best,next]=ranked
  if(!best || best.score<.66 || (next && best.score-next.score<.075)) return null
  return best
 }
 function sample(image, rect) {
  const canvas=document.createElement('canvas');canvas.width=canvas.height=SIDE
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(image,...rect,0,0,SIDE,SIDE)
  return describe(ctx.getImageData(0,0,SIDE,SIDE).data)
 }
 return {describe,similarity,select,sample}
})()
if(typeof module!=='undefined')module.exports=ArtMatch
