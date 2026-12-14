'use strict'
;(function(){
 let active=false, starting=false, epoch=0, entries=[], stable='', streak=0, latched='', lastLookup=-Infinity, resetAt=0
 const index=new Map(), queried=new Set()
 const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
 let cvMode=false,cvWarmed=false,cvCache=new Map(),cvBusy=false,cvReviewVersion=0
 function cvHit(value){
  if(!active||!cvMode)return
  try{
   if(!cvWarmed){cvWarmed=true;tell('Enquadre a carta inteira. O reconhecimento roda no aparelho.')}
   if(!value){stable='';streak=0;return}
   const hit=JSON.parse(value)
   if(!uuid.test(hit.id)||!uuid.test(hit.oracle))return
   const key=hit.oracle
   if(stable!==key){stable=key;streak=1;return}
   if(++streak<2||latched===key)return
   latched=key
   entries.push({vision:hit,selected:'',foil:false,qty:1,...(cvCache.has(hit.id)?{candidate:cvCache.get(hit.id)}:{})})
   tell('+Carta reconhecida · '+entries.length+' na sessão')
  }finally{timer()}
 }
 async function resolveReview(version){
  if(cvBusy)return
  cvBusy=true
  try{
   for(const item of entries.slice()){
    if(active||!$('#live-items')||version!==cvReviewVersion)return
    if(!item.vision||item.candidate)continue
    try{
     const hint=await api(item.vision.id)
     if(!hint.id||!uuid.test(hint.oracle_id))throw Error('Sem dados')
     const prints=await api('search?unique=prints&order=released&q='+encodeURIComponent('game:paper lang:en oracleid:'+hint.oracle_id))
     if(!Array.isArray(prints.data))throw Error('Sem dados')
     const hintCard=card(hint)
     const options=[hintCard,...prints.data.filter(d=>d.id!==hint.id).map(card)]
     item.candidate={options,incomplete:!!prints.has_more}
     if(cvCache.size>=180)cvCache.delete(cvCache.keys().next().value)
     cvCache.set(item.vision.id,item.candidate)
    }catch{item.cvPending=true}
    if(!active&&$('#live-items')&&version===cvReviewVersion)drawReview()
   }
  }finally{
   cvBusy=false
   if(!active&&$('#live-items')&&version!==cvReviewVersion)void resolveReview(cvReviewVersion)
  }
 }

 let knownProbes=[]
 const normText=value=>String(value??'').replace(/[^\p{L}\p{M} ,’'-]/gu,' ').trim().replace(/\s+/g,' ')
 const tell=text=>{if(active)Android.liveFeedback(text)}
 const timer=()=>{const e=epoch;setTimeout(()=>{if(active&&e===epoch)Android.nextLiveFrame()},150)}
 function clip(im,x,y,w,h){
  const c=document.createElement('canvas')
  c.width=720;c.height=Math.max(1,Math.round(720*h*im.height/(w*im.width)))
  c.getContext('2d').drawImage(im,x*im.width,y*im.height,w*im.width,h*im.height,0,0,c.width,c.height)
  return c
 }
 function probes(im){
  // Central portion of the art window. Small shifts tolerate imperfect guide alignment.
  let out=[]
  for (let x of [.12,.15,.18]) for(let y of [.16,.19,.22]){
   let d=ArtMatch.sample(im,[x*im.width,y*im.height,.70*im.width,.35*im.height])
   if(d)out.push(d)
  }
  return out
 }
 async function discover(im,token) {
  if(performance.now()-lastLookup<1200)return
  lastLookup=performance.now()
  const title=clip(im,.08,.045,.83,.11)
  const w=await getOcrWorker()
  await w.setParameters({tessedit_pageseg_mode:'7'})
  const {data}=await w.recognize(title)
  if(!active||token!==epoch)return
  const raw=normText(data.text)
  if(raw.length<3 || raw.length>45 || (data.confidence??0)<38)return
  const key=raw.toLowerCase()
  if(queried.has(key))return
  if(queried.size>=60)queried.clear()
  queried.add(key)
  let hit
  try {
   const translated=await api('search?unique=cards&include_multilingual=true&q='+encodeURIComponent('game:paper (lang:pt or lang:en) "'+raw+'"'))
   hit=translated.data?.slice(0,4)||[]
   if(!hit.length){
    const named=await api('named?fuzzy='+encodeURIComponent(raw))
    hit=named.oracle_id?[named]:[]
   }
   for(const item of hit){
    if(!active||epoch!==token)return
    if(typeof item.oracle_id!=='string')continue
    const source=await api('search?unique=prints&order=released&q='+encodeURIComponent('game:paper lang:en oracleid:'+item.oracle_id))
    if(!active||epoch!==token)return
    const byArt=new Map()
    for(const print of source.data||[]){
     const face=print.card_faces?.[0], images=print.image_uris||face?.image_uris
     const art=print.illustration_id||face?.illustration_id
     if(!art || !images?.normal || !images.normal.startsWith('https://cards.scryfall.io/'))continue
     if(!byArt.has(art))byArt.set(art,{art,url:images.normal,options:[],incomplete:!!source.has_more})
     byArt.get(art).options.push(card(print))
    }
    // Limit image requests. Cache each descriptor for the remainder of the session.
    for(const group of Array.from(byArt.values()).slice(0,12)){
     if(!active||epoch!==token)return
     if(index.has(group.art))continue
     try {
      const response=await fetch(group.url,{signal:AbortSignal.timeout(4000)})
      if(!response.ok)continue
      const image=await createImageBitmap(await response.blob())
      try {
       const descriptor=ArtMatch.sample(image,[.15*image.width,.19*image.height,.70*image.width,.35*image.height])
       if(descriptor&&active&&epoch===token){
        if(index.size>=180)index.delete(index.keys().next().value)
        index.set(group.art,{...group,descriptor})
       }
      }finally{image.close()}
     }catch{ /* Reference unavailable: never accept an OCR-only hit. */ }
    }
   }
  }catch(err){queried.delete(key);throw err}
 }
 function consider(match,sample) {
  if(!match){stable='';streak=0;return}
  const {candidate}=match
  if(stable!==candidate.art){stable=candidate.art;streak=1;return}
  if(++streak<2||latched===candidate.art)return
  latched=candidate.art;knownProbes=sample;resetAt=0
  entries.push({candidate,selected:'',foil:false,qty:1})
  tell('+'+candidate.options[0].en+' · '+entries.length+' na sessão')
 }
 async function read(data) {
  const token=epoch
  try {
   if(!data)return
   const blob=await (await fetch('data:image/jpeg;base64,'+data)).blob()
   const im=await createImageBitmap(blob)
   try {
    if(!active||token!==epoch)return
    const sample=probes(im)
    // A different card or a clear guide for >600 ms rearms the same illustration.
    if(latched && (!sample.length || Math.max(...sample.map((d,i)=>ArtMatch.similarity(d,knownProbes[i])))<.49)){
     resetAt ||= performance.now()
     if(performance.now()-resetAt>600){latched='';stable='';streak=0;resetAt=0}
    }else resetAt=0
    let match=ArtMatch.select(sample,Array.from(index.values()))
    if(!match && sample.length && !latched){
     tell('Procurando a arte. Mantenha a carta inteira no quadro.')
     await discover(im,token)
     if(!active||token!==epoch)return
     match=ArtMatch.select(sample,Array.from(index.values()))
    }
    consider(match,sample)
   }finally{im.close()}
  }catch{if(active&&token===epoch)tell('Sem confirmação pela arte. Confira o foco ou a conexão.')}
  finally{if(active&&token===epoch)timer()}
 }
 function start(){
  if(active||starting)return
  if(!window.Android?.startLive){notice('Disponível no APK Android.');return}
  cvMode=!!window.Android?.hasCollector?.();starting=true; Android.startLive()
 }
 function review(){
  const version=++cvReviewVersion
  drawReview()
  void resolveReview(version)
 }
 function drawReview(){
  modal('Revisar leituras', '<div class=row><button id=live-again>Continuar escaneando</button><button class=primary id=live-save>Salvar selecionadas</button><button id=live-retry hidden>Buscar detalhes</button></div><div id=live-items></div>')
  $('#live-again').onclick=start
  $('#live-retry').onclick=()=>{for(const item of entries)item.cvPending=false;review()}
  $('#live-retry').hidden=!entries.some(item=>item.cvPending&&!item.candidate)

  if(!entries.length)$('#live-items').textContent='Nenhuma carta reconhecida pela arte. Tente novamente ou feche para voltar à coleção.'
  for(const [i,item] of entries.entries()){
   const element=document.createElement('div')
   if(!item.candidate){
    element.innerHTML='<hr><b>Carta '+(i+1)+' reconhecida</b><p>'+(item.cvPending?'Os detalhes precisam de conexão com o Scryfall.':'Buscando os detalhes para revisão…')+'</p><button>Remover</button>'
    element.querySelector('button').onclick=()=>{entries.splice(i,1);review()}
    $('#live-items').append(element);continue
   }
   const {options,incomplete}=item.candidate
   element.innerHTML='<hr><b>'+esc(options[0].en)+'</b><label>Edição<select aria-label="Edição '+(i+1)+'"><option value="">Confirme a edição e o número</option>'+options.map((p,index)=>'<option value="'+(index+1)+'">'+esc(p.set+' #'+p.num+' · '+p.ed)+'</option>').join('')+'</select></label>'+(incomplete?'<small>Nem todas as impressões estão listadas. Se não encontrar a sua, use a busca manual.</small>':'')+'<div class=row><label>Foil <input style="width:auto;display:inline" type=checkbox></label><label>Quantidade <input type=number min=1 max=99></label><button>Remover</button></div>'
   const [foil,qty]=element.querySelectorAll('input')
   const select=element.querySelector('select')
   select.value=item.selected;foil.checked=item.foil;qty.value=item.qty
   select.onchange=()=>item.selected=select.value
   foil.onchange=()=>item.foil=foil.checked
   qty.onchange=()=>item.qty=Number(qty.value)
   element.querySelector('button').onclick=()=>{entries.splice(i,1);review()}
   $('#live-items').append(element)
  }
  $('#live-save').disabled=!entries.length
  $('#live-save').onclick=()=>{
   const ready=entries.filter(item=>item.selected)
   if(!ready.length)return notice('Confirme a edição de pelo menos uma carta.')
   if(ready.some(item=>!Number.isInteger(item.qty)||item.qty<1||item.qty>99))return notice('Use quantidades de 1 a 99.')
   const cards=db.cards.slice()
   for(const entry of ready){
    const c=entry.candidate.options[Number(entry.selected)-1]
    const item={...c,qty:entry.qty,foil:entry.foil,usd:entry.foil?c.shiny:c.regular,folder:'',time:Date.now()}
    const i=cards.findIndex(p=>p.id===item.id&&folder(p)===folder(item)&&p.foil===item.foil)
    if(i>=0){item.qty+=cards[i].qty;cards[i]=item}else cards.push(item)
   }
   const next={...db,cards}
   try{localStorage.mana=JSON.stringify(next)}catch{return notice('Espaço insuficiente. Faça backup antes de salvar.')}
   db=next; entries=entries.filter(item=>!ready.includes(item)); render()
   if(entries.length){review();notice(ready.length+' registro(s) salvo(s). O restante ainda precisa de revisão.')}
   else dlg.close()
  }
 }
 window.ManaLive={start,event(type,value){
  if(type==='ready'){starting=false;active=true;epoch++;stable='';streak=0;latched='';if(cvMode)tell('Preparando reconhecimento local. Enquadre a carta inteira.');timer()}
  if(type==='frame'&&active)void read(value)
  if(type==='cv-result'&&active)cvHit(value)
  if(type==='cv-error'&&active)tell(value+' Volte e use a busca manual.')
  if(type==='rearm'){latched='';stable='';streak=0}
  if(type==='closed'){starting=false;active=false;epoch++;review()}
  if(type==='error'){starting=false;active=false;epoch++;notice(value)}
 }}
})()
