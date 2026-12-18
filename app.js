import {whatsappUrl} from './csv-import.js';
import {planCatalog} from './catalog-import.js';
import {initialState,validateState,createShipment,suggestLocality} from './model.js';
import {money,csv,normalize} from './core.js';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID(), today=()=>new Date().toLocaleDateString('en-CA');
const units={fixed:'por envío',kg:'por kg',km:'por km'};
const key='ronda-v1';let state;let loadError='';try{const raw=localStorage.getItem(key);if(raw&&JSON.parse(raw).version===1&&!localStorage.getItem('ronda-respaldo-v1'))localStorage.setItem('ronda-respaldo-v1',raw);state=raw?validateState(JSON.parse(raw)):initialState();}catch{state=initialState();loadError='No pudimos leer los datos guardados. No se sobrescribieron. Restaurá un respaldo para recuperarlos.';}
const messageDrafts=new Map();
let tab='shipments',query='',filter='',saveBlocked=!!loadError,preview=[],selectedClientId='',importCompanyId='';
function toast(msg){$('#toast').textContent=msg;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,5500)}
function commit(next){if(saveBlocked){toast('Restaurá un respaldo antes de modificar los datos.');return false}try{localStorage.setItem(key,JSON.stringify(next));state=next;render();return true}catch{toast('No se pudo guardar. Revisá el espacio o los permisos del navegador.');return false}}
function mutate(fn){const next=structuredClone(state);fn(next);validateState(next);return commit(next)}
function download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
const options=(items,value)=>items.map(x=>`<option value="${esc(x.id)}" ${x.id===value?'selected':''}>${esc(x.name)}</option>`).join('');
const field=(label,name,value='',type='text',extra='')=>`<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}" required ${extra}></label>`;
const select=(label,name,opts)=>`<label class="field">${label}<select name="${name}" required>${opts}</select></label>`;
function modal(title,html,submit,wide=false){$('#dialog').classList.toggle('wide-dialog',wide);$('#dialog-title').textContent=title;$('#fields').innerHTML=html+'<p id="form-error" class="error" role="alert"></p>';$('#editor button[type=submit]').textContent='Guardar';$('#editor button[type=submit]').disabled=false;$('#editor').onsubmit=e=>{e.preventDefault();try{submit(new FormData(e.target))}catch(error){$('#form-error').textContent=error.message}};$('#dialog').showModal()}
function close(){ $('#dialog').close() }$('#close-dialog').onclick=close;$('#cancel').onclick=close;
function editZone(id){
 const z=state.zones.find(x=>x.id===id);
 modal(z?'Editar zona y comunas':'Nueva zona',field('Nombre de la zona','name',z?.name)+`<label class="field">Comunas / localidades (una por línea)<textarea name="communes" rows="10">${esc(z?.communes.join('\n')||'')}</textarea></label><p class="notes">Las tarifas se configuran en cada empresa. Una comuna puede figurar en más de una zona y requerirá revisión.</p>`,f=>{
  const name=f.get('name').trim();if(!name)throw Error('Ingresá un nombre.');if(state.zones.some(x=>x.id!==id&&normalize(x.name)===normalize(name)))throw Error('Ya existe una zona con ese nombre.');
  const entry={id:id||uid(),name,communes:[...new Set(f.get('communes').split('\n').map(s=>s.trim()).filter(Boolean))]};
  if(mutate(s=>{if(z)s.zones=s.zones.map(x=>x.id===id?entry:x);else s.zones.push(entry)}))close();
 });
}
function editClient(id){
 const c=state.clients.find(x=>x.id===id);
 modal(c?'Editar empresa y tarifas':'Nueva empresa',field('Nombre de la empresa','name',c?.name)+`<label class="field">WhatsApp (con código de país, opcional)<input name="phone" type="tel" value="${esc(c?.phone)}" placeholder="54911…"></label><h2>Tarifa fija por envío · ARS</h2><div class="rate-fields">${state.zones.map(z=>`<label class="field">${esc(z.name)}<input name="rate-${z.id}" type="number" min="0" step="0.01" value="${c?.rates[z.id]??''}" placeholder="Pendiente"></label>`).join('')}</div><p class="notes">Una tarifa vacía queda pendiente; impide liquidar envíos de esa empresa a esa zona. Los precios históricos se conservan.</p>`,f=>{
  const name=f.get('name').trim(),phone=f.get('phone').replace(/[\s()+-]/g,'');if(!name)throw Error('Ingresá un nombre.');if(state.clients.some(x=>x.id!==id&&normalize(x.name)===normalize(name)))throw Error('Ya existe una empresa con ese nombre.');if(phone&&!/^[1-9]\d{7,14}$/.test(phone))throw Error('Revisá el teléfono y el código de país.');
  const rates=Object.fromEntries(state.zones.map(z=>{const v=f.get('rate-'+z.id);return [z.id,v===''?null:Number(v)]}));
  const entry={id:id||uid(),name,phone,rates};if(mutate(s=>{if(c)s.clients=s.clients.map(x=>x.id===id?entry:x);else s.clients.push(entry)}))close();
 },true);
}
function newShipment(){
 if(!state.clients.length){toast('Primero cargá las empresas y sus tarifas.');return}
 modal('Registrar envío',select('Empresa','clientId',options(state.clients,selectedClientId))+select('Zona de destino','zoneId',options(state.zones))+`<label class="field">Comuna / localidad<select name="commune"></select></label>`+field('Fecha','date',today(),'date')+field('Cantidad de envíos','quantity',1,'number','min="1" step="1"')+`<label class="field">Destinatario / referencia (opcional)<input name="recipient"></label><p class="notes" id="calc-help"></p>`,f=>{
  const row=createShipment(state,{clientId:f.get('clientId'),zoneId:f.get('zoneId'),commune:f.get('commune'),date:f.get('date'),quantity:Number(f.get('quantity')),recipient:f.get('recipient')});if(mutate(s=>s.shipments.push(row)))close();
 });
 const update=()=>{const c=state.clients.find(c=>c.id===$('[name=clientId]').value),z=state.zones.find(z=>z.id===$('[name=zoneId]').value);const r=c?.rates[z?.id];$('#calc-help').textContent=r==null?'Tarifa pendiente para esta empresa y zona.':`${money(r)} por envío · ${c.name} · ${z.name}`};
 const communes=()=>{const z=state.zones.find(z=>z.id===$('[name=zoneId]').value);$('[name=commune]').innerHTML='<option value="">Sin comuna / zona elegida manualmente</option>'+z.communes.map(c=>`<option>${esc(c)}</option>`).join('');update()};
 $('[name=zoneId]').onchange=communes;$('[name=clientId]').onchange=update;communes();
}
function remove(kind,id){
 if(kind==='zones'&&(state.clients.some(c=>c.rates[id]!=null)||state.shipments.some(r=>r.zoneId===id))){toast('Esta zona tiene tarifas o envíos asociados. Quitá las tarifas de las empresas antes de eliminarla.');return}
 if(kind==='clients'&&state.shipments.some(r=>r.clientId===id)){toast('Esta empresa tiene envíos registrados.');return}
 if(confirm('¿Eliminar este registro? Esta acción no se puede deshacer.'))mutate(s=>{s[kind]=s[kind].filter(x=>x.id!==id);if(kind==='zones')for(const c of s.clients)delete c.rates[id]});
}
const views={shipments:['01 / LIQUIDACIONES','Cada envío, en su cuenta.','Revisá los envíos, calculá las tarifas y prepará tus cobros.','＋ Nuevo envío'],clients:['02 / EMPRESAS','Tus clientes, bien ubicados.','Cada empresa con su tarifa fija para cada zona de destino.','＋ Nueva empresa'],zones:['03 / ZONAS Y TARIFAS','Una tarifa para cada destino.','Cuatro zonas generales y sus comunas o localidades.','＋ Nueva zona'],messages:['04 / MENSAJES','Todo listo para cobrar.','Un mensaje por empresa, con el detalle de sus envíos registrados.','↓ Exportar detalle']};
function filtered(){return state.shipments.filter(r=>{const c=state.clients.find(c=>c.id===r.clientId);return normalize(c?.name||'').includes(normalize(query))&&(!filter||r.zone===filter)})}
function render(){const v=views[tab];$('#section-number').textContent=v[0];$('#title').textContent=v[1];$('#subtitle').textContent=v[2];$('#main-action').textContent=v[3];$('#bulk-action').hidden=!['clients','zones'].includes(tab);$('#bulk-action').textContent=tab==='clients'?'↑ Subir empresas CSV':'↑ Subir zonas y tarifas CSV';document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));if(tab==='shipments')renderShipments();else if(tab==='clients')renderClients();else if(tab==='zones')renderZones();else renderMessages()}
function renderShipments(){const rows=filtered(),total=rows.reduce((s,r)=>s+r.total,0);$('#content').innerHTML=`${!state.clients.length?'<p class="notice">Para comenzar, cargá el CSV de zonas y el de empresas con sus tarifas desde las secciones correspondientes.</p>':state.migratedFromV1?'<p class="notice">Se conservaron los envíos y contactos anteriores. Configurá las tarifas fijas por empresa para los nuevos envíos; los cobros históricos no se recalculan.</p>':''}<div class="stats"><div class="stat"><span class="stat-label">IMPORTE A LIQUIDAR</span><strong>${money(total)}</strong><small>↗ Calculado con la tarifa de cada envío</small></div><div class="stat"><span class="stat-label">ENVÍOS REGISTRADOS</span><strong>${rows.length.toString().padStart(2,'0')}</strong><small>En la vista actual</small></div><div class="stat"><span class="stat-label">EMPRESAS A COBRAR</span><strong>${new Set(rows.map(r=>r.clientId)).size.toString().padStart(2,'0')}</strong><small>Mensajes agrupados por empresa</small></div></div><div class="work-grid"><section class="import-panel"><div class="import-icon">▧</div><h2>De una imagen a tu liquidación.</h2><p>Elegí la empresa y cargá una o varias fotos: una etiqueta por imagen.</p><label class="field company-picker">Empresa de las etiquetas<select id="label-company" aria-label="Empresa de las etiquetas"><option value="">Seleccionar empresa…</option>${options(state.clients,selectedClientId)}</select></label><label class="upload">↑ Seleccionar imágenes<input id="image" type="file" multiple accept="image/png,image/jpeg,image/webp" hidden><small>Una etiqueta por imagen · hasta 30 fotos de 15 MB</small></label><button id="paste">Pegar texto</button><button id="demo-text">Probar con un ejemplo ↗</button><div id="ocr-status" class="status-line" role="status"></div><p class="hint">Procesado en tu navegador. La lectura de imágenes necesita internet para descargar el lector.</p></section><section class="panel shipments-list"><div class="panel-head"><h2>Detalle de envíos <small> / ${rows.length}</small></h2><button id="export">↓ Exportar CSV</button><div class="toolbar"><input id="search" aria-label="Buscar empresa" placeholder="Buscar empresa…" value="${esc(query)}"><select id="zone-filter" aria-label="Filtrar zona"><option value="">Todas las zonas</option>${[...new Set(state.shipments.map(r=>r.zone))].map(z=>`<option ${z===filter?'selected':''}>${esc(z)}</option>`).join('')}</select></div></div><div class="table-scroll"><table><thead><tr><th>EMPRESA / FECHA</th><th>ZONA</th><th>CANTIDAD</th><th>IMPORTE</th><th></th></tr></thead><tbody>${rows.map(r=>{const c=state.clients.find(c=>c.id===r.clientId);return `<tr><td><div class="company"><span class="avatar">${esc(c.name.split(' ').slice(0,2).map(s=>s[0]).join(''))}</span><div>${esc(c.name)}<small>${r.date.split('-').reverse().join('/')}</small></div></div></td><td><span class="badge">${esc(r.zone)}</span><small>${esc(r.commune||r.recipient|| (r.legacy?'Histórico anterior':'Zona manual'))}</small></td><td>${r.quantity.toLocaleString('es-AR')} ${r.legacy?(r.mode==='fixed'?'envío':r.mode):'envío(s)'}<small>${money(r.rate)} ${units[r.mode]}</small></td><td class="number">${money(r.total)}</td><td><button class="icon-button" data-delete="shipments" data-id="${r.id}" aria-label="Eliminar envío de ${esc(c.name)}">×</button></td></tr>`}).join('')||'<tr><td colspan="5" class="empty">Todavía no hay envíos en esta vista.</td></tr>'}</tbody></table></div></section></div>`;$('#search').oninput=e=>{query=e.target.value;const start=e.target.selectionStart;renderShipments();$('#search').focus();$('#search').setSelectionRange(start,start)};$('#zone-filter').onchange=e=>{filter=e.target.value;renderShipments()};$('#export').onclick=exportCsv;$('#label-company').onchange=e=>{selectedClientId=e.target.value};$('#paste').onclick=()=>startText('');$('#demo-text').onclick=()=>startText('Destinatario: Cliente de ejemplo\nDirección: Calle de ejemplo 123\nLocalidad: Palermo\nReferencia: pedido de prueba');$('#image').onchange=ocr;bindDeletes()}
function renderClients(){
 $('#content').innerHTML=`<section class="panel"><div class="panel-head"><h2>Tarifas fijas por empresa</h2><small>ARS por envío · ${state.clients.length} empresas</small></div><div class="table-scroll"><table><thead><tr><th>EMPRESA</th>${state.zones.map(z=>`<th>${esc(z.name)}</th>`).join('')}<th>WHATSAPP</th><th>ACCIONES</th></tr></thead><tbody>${state.clients.map(c=>`<tr><td>${esc(c.name)}</td>${state.zones.map(z=>`<td class="number">${c.rates[z.id]==null?'<span class="pending">Pendiente</span>':money(c.rates[z.id])}</td>`).join('')}<td>${esc(c.phone)||'Sin teléfono'}</td><td><button data-edit-client="${c.id}">Editar</button> <button data-delete="clients" data-id="${c.id}" class="icon-button" aria-label="Eliminar ${esc(c.name)}">×</button></td></tr>`).join('')||`<tr><td colspan="${state.zones.length+3}" class="empty">Subí el CSV de empresas y tarifas para comenzar.</td></tr>`}</tbody></table></div></section>`;
 document.querySelectorAll('[data-edit-client]').forEach(b=>b.onclick=()=>editClient(b.dataset.editClient));bindDeletes();
}
function renderZones(){
 $('#content').innerHTML=`<p class="notes">La tarifa depende de la empresa y la zona. Las localidades repetidas o que abarcan parte de una zona requieren revisión de la etiqueta.</p><div class="zone-cards">${state.zones.map(z=>`<section class="panel"><div class="panel-head"><h2>${esc(z.name)}</h2><small>${z.communes.length} comunas / localidades</small><div><button data-edit-zone="${z.id}">Editar</button><button data-delete="zones" data-id="${z.id}" class="icon-button" aria-label="Eliminar ${esc(z.name)}">×</button></div></div><div class="commune-list">${z.communes.length?z.communes.map(c=>`<span class="badge">${esc(c)}</span>`).join(''):'<p class="notes">Cargá las comunas desde el CSV por columnas.</p>'}</div></section>`).join('')}</div>`;
 document.querySelectorAll('[data-edit-zone]').forEach(b=>b.onclick=()=>editZone(b.dataset.editZone));bindDeletes();
}
function message(c,rows){return `Hola, ${c.name}. Te compartimos el detalle de los envíos registrados:\n\n${rows.map(r=>`• ${r.date.split('-').reverse().join('/')} · ${r.zone}${r.commune?' / '+r.commune:''} · ${r.quantity.toLocaleString('es-AR')} ${r.legacy?(r.mode==='fixed'?'envío':r.mode):'envío(s)'}: ${money(r.total)}`).join('\n')}\n\nTotal a abonar: ${money(rows.reduce((s,r)=>s+r.total,0))}\n\n¡Muchas gracias!`}
function renderMessages(){
  const clients=state.clients.filter(c=>state.shipments.some(r=>r.clientId===c.id));
  $('#content').innerHTML=`<p class="notes">El botón abre WhatsApp Web o la aplicación de tu computadora con el mensaje preparado. Solo queda presionar Enviar en WhatsApp. Incluye todos los envíos registrados.</p><div class="messages">${clients.map(c=>{
    const text=messageDrafts.get(c.id)??message(c,state.shipments.filter(r=>r.clientId===c.id));
    let url='';try{if(c.phone)url=whatsappUrl(c.phone,text)}catch{}
    return `<section class="panel message-card"><div class="message-header"><div><h2>${esc(c.name)}</h2><p class="notes">${url?esc('Destino: +'+c.phone):'Agregá un teléfono válido con código de país para abrir el chat.'}</p></div><div class="toolbar">${url?`<a class="button primary" role="button" data-wa="${c.id}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Enviar por Whatsapp</a>`:`<button class="primary" data-phone="${c.id}">Enviar por Whatsapp</button>`}<button data-copy="${c.id}">Copiar</button></div></div><textarea aria-label="Mensaje para ${esc(c.name)}" id="msg-${c.id}" rows="7">${esc(text)}</textarea></section>`;
  }).join('')||'<div class="empty">Registrá un envío para preparar un mensaje.</div>'}</div>`;
  for(const c of clients){
    const input=document.getElementById('msg-'+c.id);
    input.oninput=()=>{
      messageDrafts.set(c.id,input.value);
      const link=document.querySelector(`[data-wa="${c.id}"]`);
      if(link)link.href=whatsappUrl(c.phone,input.value);
    };
  }
  document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=async()=>{
    const el=document.getElementById('msg-'+b.dataset.copy);
    try{await navigator.clipboard.writeText(el.value);toast('Mensaje copiado.')}
    catch{el.select();toast('Seleccionamos el texto. Usá Ctrl+C o ⌘C para copiar.')}
  });
  document.querySelectorAll('[data-phone]').forEach(b=>b.onclick=()=>{
    messageDrafts.set(b.dataset.phone,document.getElementById('msg-'+b.dataset.phone).value);
    editClient(b.dataset.phone);
  });
  // La navegación nativa del enlace no depende del permiso de portapapeles.
  document.querySelectorAll('[data-wa]').forEach(link=>link.onclick=()=>{
    const text=document.getElementById('msg-'+link.dataset.wa).value;
    navigator.clipboard?.writeText(text).catch(()=>{});
  });
}

function bindDeletes(){document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>remove(b.dataset.delete,b.dataset.id))}
function exportCsv(){const rows=tab==='shipments'?filtered():state.shipments;download(`ronda-envios-${today()}.csv`,csv([['Fecha','Empresa','Zona','Comuna','Destinatario','Cantidad','Tarifa ARS','Total ARS','Tipo'],...rows.map(r=>[r.date,state.clients.find(c=>c.id===r.clientId)?.name,r.zone,r.commune||'',r.recipient||'',r.quantity,String(r.rate).replace('.',','),String(r.total).replace('.',','),r.legacy?'Histórico '+r.mode:'Fijo por envío'])]),'text/csv;charset=utf-8');toast('Detalle exportado.')}
function startText(text){if(!selectedClientId){toast('Seleccioná la empresa de las etiquetas.');$('#label-company').focus();return}importCompanyId=selectedClientId;textModal(text)}
function textModal(text){modal('Revisar texto de la etiqueta',`<p class="notes">Empresa: ${esc(state.clients.find(c=>c.id===importCompanyId)?.name)}. Una etiqueta equivale a un envío. Revisá el texto y luego confirmá la comuna o zona de destino. Por ahora la lectura busca localidades del listado; adaptaremos el formato cuando tengamos una etiqueta real.</p><textarea name="text" rows="9" required>${esc(text)}</textarea>`,f=>{const raw=f.get('text');preview=[{raw,...suggestLocality(raw,state.zones)}];close();previewModal()});$('#editor button[type=submit]').textContent='Revisar destino →'}
function previewModal(){
 modal('Revisar destinos y tarifas',`<p class="notes">Empresa: <strong>${esc(state.clients.find(c=>c.id===importCompanyId)?.name)}</strong>. Una fila por etiqueta. Las coincidencias de texto son sugerencias: verificá el destino antes de confirmar. Podés elegir solo la zona si la localidad no está en el listado.</p>${preview.map((r,i)=>`<div class="label-review"><h2>Etiqueta ${i+1}${r.filename?' · '+esc(r.filename):''}</h2><details><summary>Ver texto extraído</summary><pre>${esc(r.raw)}</pre></details><p class="notes">${r.zoneId?'Destino sugerido: '+esc(r.commune):r.candidates.length?'Hay varias coincidencias. Elegí el destino correcto.':'Destino sin identificar. Seleccioná la zona manualmente.'}</p><div class="review-fields">${select('Zona de destino','zone-'+i,'<option value="">Seleccionar zona…</option>'+options(state.zones,r.zoneId))}<label class="field">Comuna / localidad<select name="commune-${i}"></select></label><label class="field">Destinatario / referencia (opcional)<input name="recipient-${i}"></label></div><p class="notes" id="row-price-${i}"></p></div>`).join('')}${field('Fecha de los envíos','date',today(),'date')}`,f=>{
  const rows=preview.map((r,i)=>createShipment(state,{clientId:importCompanyId,zoneId:f.get('zone-'+i),commune:f.get('commune-'+i),recipient:f.get('recipient-'+i),date:f.get('date'),quantity:1,raw:r.raw}));
  if(!rows.length)throw Error('No hay etiquetas para agregar.');if(mutate(s=>s.shipments.push(...rows))){close();toast(`${rows.length} envíos agregados.`)}
 },true);
 preview.forEach((r,i)=>{const zone=$(`[name="zone-${i}"]`),commune=$(`[name="commune-${i}"]`);const update=()=>{const z=state.zones.find(z=>z.id===zone.value);commune.innerHTML='<option value="">Zona elegida manualmente / sin comuna</option>'+(z?.communes||[]).map(c=>`<option ${c===r.commune?'selected':''}>${esc(c)}</option>`).join('');const rate=state.clients.find(c=>c.id===importCompanyId)?.rates[z?.id];$('#row-price-'+i).textContent=rate==null?'Tarifa pendiente: completala en Empresas antes de confirmar.':`${money(rate)} por este envío`};zone.onchange=update;update()});
 $('#editor button[type=submit]').textContent='Confirmar y agregar';
}
let ocrBusy=false;
async function ocr(e){
 const files=[...e.target.files];if(!files.length||ocrBusy)return;
 if(!selectedClientId){toast('Seleccioná la empresa antes de subir las etiquetas.');e.target.value='';return}
 if(files.length>30||files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>15*1024*1024)){toast('Hasta 30 imágenes JPG, PNG o WEBP, de 15 MB cada una.');e.target.value='';return}
 importCompanyId=selectedClientId;ocrBusy=true;let worker;const status=msg=>{if($('#ocr-status'))$('#ocr-status').textContent=msg};document.querySelectorAll('nav button').forEach(b=>b.disabled=true);$('#main-action').disabled=true;e.target.disabled=true;$('#label-company').disabled=true;$('#paste').disabled=true;$('#demo-text').disabled=true;preview=[];
 try{
  status('Descargando el lector de texto…');
  if(!window.Tesseract)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';script.onload=resolve;script.onerror=()=>reject(Error('No se pudo descargar el lector. Revisá tu conexión.'));document.head.append(script)});
  worker=await window.Tesseract.createWorker('spa',1);let count=0;
  for(const file of files){status(`Leyendo etiqueta ${++count} de ${files.length}…`);const result=await worker.recognize(file);const raw=result.data.text.trim();preview.push({raw:raw||'(Sin texto legible: elegí el destino manualmente)',filename:file.name,...suggestLocality(raw,state.zones)})}
  status('Lectura terminada. Revisá los destinos.');previewModal();
 }catch(error){toast(error.message||'Error al leer las imágenes.');status('No se guardó ningún envío. Podés volver a intentar o pegar el texto.')}
 finally{if(worker)await worker.terminate();ocrBusy=false;document.querySelectorAll('nav button').forEach(b=>b.disabled=false);$('#main-action').disabled=false;if($('#image')){$('#image').disabled=false;$('#label-company').disabled=false;$('#paste').disabled=false;$('#demo-text').disabled=false}}
}
$('#bulk-action').onclick=()=>bulkModal(tab);$('#main-action').onclick=()=>({shipments:newShipment,clients:()=>editClient(),zones:()=>editZone(),messages:exportCsv}[tab])();document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{messageDrafts.clear();tab=b.dataset.tab;query='';filter='';render()});$('#backup').onclick=()=>download(`ronda-respaldo-${today()}.json`,JSON.stringify(state,null,2),'application/json');$('#restore').onclick=()=>$('#restore-file').click();$('#restore-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>20*1024*1024)throw Error('El respaldo supera los 20 MB.');const next=validateState(JSON.parse(await file.text()));if(confirm(`Este respaldo contiene ${next.clients.length} empresas, ${next.zones.length} zonas y ${next.shipments.length} envíos. ¿Reemplazar los datos actuales?`)){const blocked=saveBlocked;saveBlocked=false;if(commit(next))toast('Respaldo restaurado.');else saveBlocked=blocked}}catch(error){toast(error.message||'No se pudo leer el respaldo.')}finally{e.target.value=''}};
render();if(loadError)toast(loadError);else commit(state);

function bulkModal(kind){
  const clients=kind==='clients';
  const headers=clients?['empresa',...state.zones.map(z=>z.name),'telefono']:['CABA','GBA 1','GBA 2','GBA 3'];
  const example=clients?['Empresa de ejemplo',...state.zones.map(()=>''),'']:['Palermo','Olivos','Tigre','Pilar'];
  let file;
  modal(clients?'Subir empresas desde CSV':'Subir zonas y tarifas desde CSV',`
    <p class="notes">Hasta 5.000 filas por archivo. Se aceptan comas o punto y coma como separador. Si el nombre ya existe, se actualizará ese registro; los demás se agregarán.</p>
    <div class="csv-format"><strong>Columnas: ${headers.join(' · ')}</strong><p>${clients?'Una columna de precio por zona. Acepta Zona 1, Zona 2 y Zona 3 como GBA 1, GBA 2 y GBA 3. Celda vacía = tarifa pendiente. Teléfono opcional con código de país; si se omite la columna se conserva el actual.':'Formato por columnas: una zona por encabezado y sus comunas debajo, como el CSV recibido. Las comunas de cada zona importada reemplazan su listado anterior. No modifica las tarifas de empresas.'}</p></div>
    <button type="button" id="csv-template">↓ Descargar plantilla CSV</button>
    <label class="field">Archivo CSV<input id="bulk-file" type="file" accept=".csv,text/csv" required></label>
    <p id="csv-file-status" class="notes" role="status">Elegí un archivo para revisar sus filas.</p>`,async()=>{
      const button=$('#editor button[type=submit]');
      if(!file)throw Error('Seleccioná un archivo CSV.');
      button.disabled=true;
      try{
        if(file.size>5*1024*1024)throw Error('El archivo supera los 5 MB.');
        const plan=planCatalog(await file.text(),kind,state);
        button.disabled=false;close();bulkPreview(kind,plan);
      }catch(error){$('#form-error').textContent=error.message;button.disabled=false}
    });
  $('#editor button[type=submit]').textContent='Revisar CSV →';
  $('#bulk-file').onchange=e=>{file=e.target.files[0];$('#csv-file-status').textContent=file?file.name:'Elegí un archivo para revisar sus filas.'};
  $('#csv-template').onclick=()=>download(`plantilla-${clients?'empresas':'zonas'}.csv`,csv([headers,example]),'text/csv;charset=utf-8');
}
function bulkPreview(kind,plan){
  const invalid=plan.filter(r=>r.errors.length),added=plan.filter(r=>!r.id).length;
  modal('Revisar carga masiva',`
    <p class="notes">${plan.length} filas: ${added} para agregar y ${plan.length-added} para actualizar. ${invalid.length?'Corregí los errores en el archivo y volvé a subirlo. No se guardará ninguna fila hasta que el archivo sea válido.':'Todo listo para importar. Revisá los cambios antes de confirmar.'}</p>
    <div class="table-scroll bulk-preview"><table><thead><tr><th>FILA</th><th>NOMBRE</th><th>${kind==='clients'?'TARIFAS':'COMUNAS'}</th><th>ACCIÓN / VALIDACIÓN</th></tr></thead><tbody>${plan.map(r=>`<tr><td>${r.line}</td><td>${esc(r.name)}</td><td>${esc(r.detail)}</td><td>${r.errors.length?`<span class="error">${r.errors.map(esc).join('<br>')}</span>`:r.action}</td></tr>`).join('')}</tbody></table></div>
    <button type="button" id="other-csv">↑ Elegir otro CSV</button>`,()=>{
      if(invalid.length)throw Error('El archivo tiene errores. Corregilo y volvé a subirlo.');
      if(mutate(s=>{for(const r of plan){const entry={...r.value,id:r.id||uid()};if(r.id)s[kind]=s[kind].map(x=>x.id===r.id?entry:x);else s[kind].push(entry)}})){
        close();toast(`${plan.length} ${kind==='clients'?'empresas':'zonas'} importadas.`);
      }
    },true);
  $('#editor button[type=submit]').textContent='Confirmar importación';
  $('#editor button[type=submit]').disabled=invalid.length>0;
  $('#other-csv').onclick=()=>{close();$('#editor button[type=submit]').disabled=false;bulkModal(kind)};
}
