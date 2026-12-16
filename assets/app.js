const $=s=>document.querySelector(s), dlg=$('dialog'), panel=$('section')
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
const colors={W:'Branco',U:'Azul',B:'Preto',R:'Vermelho',G:'Verde'}
const identity=c=>Object.keys(colors).filter(k=>c.ci.includes(k)).map(k=>colors[k]).join(' + ')||'Incolor'
const folder=c=>c.folder||identity(c), name=c=>c.pt||c.en
const opts=a=>a.map(v=>'<option>'+esc(v)+'</option>').join('')
let db=JSON.parse(localStorage.mana||'{"cards":[],"folders":[]}'), tab='', visible=[], generation=0
function save(next){
 try{localStorage.mana=JSON.stringify(next)}catch{alert('Espaço insuficiente. Faça um backup.');return}
 db=next;dlg.close();render()
}
function modal(title,html){
 generation++;$('h2').textContent=title;panel.innerHTML=html;notice('');if(!dlg.open)dlg.showModal()
}
function notice(s){$('#notice').textContent=s}
$('#close').onclick=()=>dlg.close()
dlg.onclose=()=>generation++
const folders=()=>[...new Set([...db.folders,...db.cards.map(folder)])].sort()
const money=c=>c.usd?'US$ '+Number(c.usd).toFixed(2).replace('.',','):'Sem preço'
function row(c){
 return `<article>${c.img?'<img loading="lazy" src="'+esc(c.img)+'">':''}<div class=grow><b>${esc(name(c))}</b><small>${esc(c.set)} #${esc(c.num)} · Mana ${c.mv} ${c.foil?'· Foil':''}</small><small>${esc(folder(c))}</small></div><div>${c.qty?c.qty+'×':''}<small>${money(c)}</small></div></article>`
}
const types={Creature:'Criatura',Artifact:'Artefato',Enchantment:'Encantamento',Instant:'Instantânea',Sorcery:'Feitiço',Land:'Terreno',Planeswalker:'Planeswalker',Battle:'Batalha'}
for(let [key,label] of Object.entries(types))$('#kind').add(new Option(label,key))
for(let [key,label] of Object.entries({...colors,C:'Incolor'}))$('#color').add(new Option(label,key))
function render(){
 let tabs=['',...folders()]
 if(!tabs.includes(tab))tab=''
 $('#tabs').innerHTML=tabs.map(t=>`<button class="${tab===t?'active':''}">${esc(t||'Todas')}</button>`).join('')
 ;[...$('#tabs').children].forEach((b,i)=>b.onclick=()=>{tab=tabs[i];render()})
 let q=norm($('#query').value),m=$('#mana').value,k=$('#color').value
 visible=db.cards.filter(c=>(!tab||folder(c)===tab)&&norm([c.en,c.pt,c.set,c.ed].join(' ')).includes(q)&&(m===''||+m===c.mv)&&c.type.includes($('#kind').value)&&(!k||(k==='C'?!c.ci.length:c.ci.includes(k))))
 let az=(a,b)=>name(a).localeCompare(name(b),'pt')
 visible.sort([az,(a,b)=>az(b,a),(a,b)=>a.mv-b.mv,(a,b)=>b.mv-a.mv,(a,b)=>b.usd-a.usd,(a,b)=>b.time-a.time][$('#sort').selectedIndex])
 let total=visible.reduce((s,c)=>s+c.qty,0)
 $('#stats').textContent=total+' carta(s) · '+visible.length+' registro(s) · '+folders().length+' pasta(s)'
 let main=$('main')
 main.innerHTML=visible.map(row).join('')||`<div id=blank><img src=mana.png><h2>${db.cards.length?'Nenhuma carta aqui':'Sua primeira carta'}</h2><p>${db.cards.length?'Confira os filtros e a pasta selecionada.':'Escaneie ao vivo ou digite para buscar. A identidade de cor define a pasta automaticamente.'}</p><button class=primary>Adicionar carta</button></div>`
 if(!visible.length)main.querySelector('button').onclick=add
 else [...main.children].forEach((el,i)=>el.onclick=()=>edit(visible[i]))
}
for(let el of document.querySelectorAll('body > div input,details input,details select'))el.oninput=render
let worker,queue=Promise.resolve()
function getOcrWorker(){
 let base=location.origin+'/ocr/'
 worker??=Tesseract.createWorker(['por','eng'],1,{langPath:base.slice(0,-1),workerPath:base+'worker.min.js',corePath:base+'tesseract-core-lstm.wasm.js'})
 return worker
}
function api(path){
 const task=queue.then(async()=>{
 let r=await fetch('https://api.scryfall.com/cards/'+path,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(18000)})
 if(r.status===404)return {data:[]}
 if(!r.ok)throw Error('Scryfall indisponível')
 return r.json()
 })
 queue=task.catch(()=>{}).then(()=>new Promise(done=>setTimeout(done,140)))
 return task
}
function card(d){
 let face=d.card_faces?.[0]
 return {id:d.id,pt:d.lang==='pt'?(d.printed_name||face?.printed_name||''):'',en:d.name,ci:d.color_identity,type:d.type_line||'',set:d.set.toUpperCase(),ed:d.set_name,num:d.collector_number,mv:d.cmc||0,img:(d.image_uris||face?.image_uris)?.normal||'',usd:d.nonfoil?d.prices.usd:d.prices.usd_foil,regular:d.prices.usd,shiny:d.prices.usd_foil,foil:!d.nonfoil&&d.foil,oracle:d.oracle_id,lang:d.lang}
}
async function results(query,versions=false){
 let token=++generation
 notice('Buscando no Scryfall…')
 $('#results').innerHTML=''
 try{
 let path='search?include_multilingual=true&unique='+ (versions?'prints':'cards') +'&order=released&q='+encodeURIComponent(query)
 let found=[]
 while(path){
 let data=await api(path)
 if(token!==generation)return
 found.push(...data.data.map(card))
 path=versions&&data.next_page?data.next_page.split('/cards/')[1]:null
 }
 if(!versions){
 let term=norm($('#term').value.trim())
 let exact=c=>[c.en,c.pt].some(x=>norm(x)===term)
 found.sort((a,b)=>Number(exact(b))-Number(exact(a)))
 let seen=new Set()
 found=found.filter(c=>!seen.has(c.oracle)&&seen.add(c.oracle))
 }
 notice(found.length?'':'Nenhum resultado. Confira o nome ou tente em inglês.')
 let box=$('#results')
 box.innerHTML=found.map(row).join('')
 ;[...box.children].forEach((el,i)=>el.onclick=()=>versions?edit({...found[i],pt:$('#results').dataset.pt||''}):prints(found[i]))
 }catch{if(token===generation)notice('Falha na consulta. Confira a internet e tente novamente.')}
}
function prints(c){
 modal('Escolha a impressão','<p>Confira a arte, a edição e o número da carta.</p><button id=back>Nova busca</button><div id=results></div>')
 $('#back').onclick=add;$('#results').dataset.pt=c.pt
 results('oracleid:'+c.oracle+' game:paper lang:en',true)
}
function add(){
 modal('Adicionar carta',`${window.Android?.startLive?'<button class="primary" id="live-scan">Escanear ao vivo</button>':''}<small>Para a busca por foto, enquadre só a faixa com o nome, na horizontal. Evite reflexos e símbolos de mana.</small><label class=btn>◎ Fotografar nome<input hidden style="display:none" type=file accept="image/*" capture=environment></label><canvas hidden id=photo></canvas><form class=row><input required id=term placeholder="Nome em português ou inglês"><button class=primary>Buscar</button></form><div id=results></div>`)
 if($('#live-scan'))$('#live-scan').onclick=()=>window.ManaLive.start()
 $('form').onsubmit=e=>{e.preventDefault();let q=$('#term').value.trim().replace(/["()]/g,'');if(q)results('game:paper (lang:pt or lang:en) "'+q+'"')}
 $('section input[type=file]').onchange=async e=>{
 let file=e.target.files[0];if(!file)return
 let token=++generation
 notice('Lendo a foto no aparelho…')
 try{
 let im=await createImageBitmap(file)
 if(token!==generation)return
 let canvas=$('#photo');canvas.hidden=false;canvas.width=1400;canvas.height=Math.min(2300,1400*im.height/im.width)
 canvas.getContext('2d').drawImage(im,0,0,canvas.width,canvas.height);im.close()
 let w=await getOcrWorker();await w.setParameters({tessedit_pageseg_mode:'6'})
 let {data}=await w.recognize(canvas)
 if(token!==generation)return
 $('#term').value=data.text.split('\n').find(x=>/\p{L}{3}/u.test(x))?.replace(/[^\p{L} ,’'-]/gu,'').trim()||''
 if($('#term').value)$('form').requestSubmit()
 else notice('Não consegui ler. Tente novamente ou digite o nome.')
 }catch{worker=null;if(token===generation)notice('Não consegui abrir a foto. Digite o nome para continuar.')}
 }
}
$('#add').onclick=add
async function edit(c){
 let existing=db.cards.includes(c)
 modal('Conferir carta',row(c)+`<p>${esc(c.en)} · ${esc(c.ed)} · Scryfall, por unidade</p><label>Nome em português<input id=pt value="${esc(c.pt)}" placeholder="Sem tradução • usar inglês"></label><label>Quantidade<input type=number min=1 max=9999 id=qty value="${c.qty||1}"></label><label>Acabamento<select id=finish><option>Normal</option><option>Foil</option></select></label><label>Pasta<select id=dest><option value="">Automática · ${identity(c)}</option>${opts(folders())}</select></label><div class=row><button class="primary grow" id=ok>Salvar</button>${existing?'<button class=danger id=remove>Excluir</button>':''}</div>`)
 $('#dest').value=c.folder||''
 $('#finish').selectedIndex=c.foil?1:0
 $('#finish').onchange=()=>{$('article').outerHTML=row({...c,foil:!!$('#finish').selectedIndex,usd:$('#finish').selectedIndex?c.shiny:c.regular})}
 if(existing)$('#remove').onclick=()=>{if(confirm('Excluir este registro?'))save({...db,cards:db.cards.filter(x=>x!==c)})}
 $('#ok').onclick=()=>{
 let qty=+$('#qty').value
 if(!Number.isInteger(qty)||qty<1||qty>9999)return notice('Quantidade inválida.')
 let foil=!!$('#finish').selectedIndex
 let item={...c,qty,foil,usd:foil?c.shiny:c.regular,folder:$('#dest').value,pt:$('#pt').value.trim(),time:Date.now()}
 let cards=db.cards.filter(x=>x!==c)
 let match=cards.find(x=>x.id===item.id&&folder(x)===folder(item)&&x.foil===foil)
 if(match){item.qty+=match.qty;cards=cards.filter(x=>x!==match)}
 tab=folder(item);$('#query').value=$('#mana').value=$('#kind').value=$('#color').value=''
 save({...db,cards:[...cards,item]})
 }
 if(!c.pt){
 let token=generation
 $('#ok').disabled=true;notice('Procurando tradução…')
 try{
 let r=await api('search?q='+encodeURIComponent('oracleid:'+c.oracle+' lang:pt'))
 if(token!==generation)return
 if(r.data.length&&!$('#pt').value)$('#pt').value=card(r.data[0]).pt
 notice($('#pt').value?'':'Sem tradução disponível. Você pode preencher o nome.')
 }catch{if(token===generation)notice('Tradução indisponível.')}finally{if(token===generation)$('#ok').disabled=false}
 }
}
function download(file,data){
 if(window.Android)return Android.save(file,data)
 let link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data]));link.download=file;link.click()
}
$('#out').onclick=()=>{
 modal('Exportar lista',`<small>Somente os resultados visíveis · ${visible.length} registro(s)</small><select id=platform><option>LigaMagic · PT-BR</option><option>Archidekt · EN</option><option>Inventário detalhado · CSV</option></select><textarea readonly></textarea><p id=hint></p><button class=primary id=send>Salvar arquivo</button>`)
 function preview(){
 let i=$('#platform').selectedIndex
 let lines=visible.map(c=>i===2?[c.qty,c.en,c.pt,c.set,c.num,c.foil?'Foil':'Normal',folder(c),c.usd].map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(','):i===1?`${c.qty} ${c.en.split(' // ')[0]} (${c.set}) ${c.num}${c.foil?' *F*':''}`:`${c.qty} ${name(c).split(' // ')[0]}`)
 if(i===2)lines.unshift('Quantidade,Inglês,Português,Edição,Número,Acabamento,Pasta,USD')
 $('textarea').value=lines.join('\n')
 $('#hint').textContent=['Lista simples, sem edição. '+visible.filter(c=>!c.pt).length+' com nome em inglês por falta de tradução. Para preservar versões, salve também o CSV.','Confira edição, número e acabamento após importar.','Inclui a versão de cada carta e o preço salvo.'][i]
 $('#send').disabled=!visible.length
 $('#send').onclick=()=>download(['LigaMagic.txt','Archidekt.txt','Mana.csv'][i],$('textarea').value)
 }
 $('#platform').onchange=preview;preview()
}
$('#more').onclick=()=>{
 modal('Pastas e backup','<div class=row><input id=newfolder placeholder="Nome da pasta"><button id=create>Criar</button></div><p>As pastas automáticas aparecem ao salvar cartas. Toque numa carta para movê-la.</p><button id=backup>Salvar backup</button><label class=btn>Restaurar arquivo JSON<input type=file hidden style="display:none"></label><small>Os dados ficam neste aparelho. Faça backup antes de desinstalar. Os preços em dólar são da consulta ao Scryfall, sem atualização automática.</small>')
 $('#create').onclick=()=>{
 let v=$('#newfolder').value.trim()
 if(!v||folders().includes(v))return notice('Escolha um nome novo.')
 tab=v;save({...db,folders:[...db.folders,v]})
 }
 $('#backup').onclick=()=>download('mana.json',JSON.stringify(db))
 $('section input[type=file]').onchange=async e=>{
 try{
 let d=JSON.parse(await e.target.files[0].text())
 if(!Array.isArray(d.folders)||!Array.isArray(d.cards)||!d.folders.every(x=>typeof x==='string')||!d.cards.every(c=>['en','pt','type','id','set','num','folder','img','ed','oracle'].every(k=>typeof c[k]==='string')&&Array.isArray(c.ci)&&Number.isFinite(c.mv)&&[c.usd,c.shiny,c.regular].every(v=>v==null||typeof v==='string')&&Number.isInteger(c.qty)&&c.qty>0&&(!c.img||c.img.startsWith('https://cards.scryfall.io/'))))throw Error()
 if(confirm('Substituir toda a coleção pelo backup?')){tab='';save(d)}
 }catch{notice('Arquivo inválido.')}
 }
}
render()
