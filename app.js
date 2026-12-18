import {analyzeLabel,analyzeReadings,identifyDestination,sortedLocalities} from './label-parser.js';
import {recognizeLabel} from './label-ocr.js';
import {whatsappUrl} from './csv-import.js';
import {planCatalog} from './catalog-import.js';
import {initialState,validateState,createShipment,sourceLabels,shipmentSource} from './model.js';
import {money,csv,normalize} from './core.js';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID(), today=()=>new Date().toLocaleDateString('en-CA');
const units={fixed:'por envío',kg:'por kg',km:'por km'};
const key='ronda-v1';let state;let loadError='';try{const raw=localStorage.getItem(key);if(raw&&JSON.parse(raw).version===1&&!localStorage.getItem('ronda-respaldo-v1'))localStorage.setItem('ronda-respaldo-v1',raw);state=raw?validateState(JSON.parse(raw)):initialState();}catch{state=initialState();loadError='No pudimos leer los datos guardados. No se sobrescribieron. Restaurá un respaldo para recuperarlos.';}
const messageDrafts=new Map();
let tab='shipments',query='',filter='',saveBlocked=!!loadError,preview=[],selectedClientId='',importCompanyId='',zoneLayout='list',zoneSort='commune',zoneDirection=1,zoneSearch='',zoneFilter='',selectedMercadoLibre=false,importSource='other',sourceFilter='';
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
 modal(c?'Editar empresa y tarifas':'Nueva empresa',field('Nombre de la empresa','name',c?.name)+`<label class="field">Nombres alternativos en la etiqueta (opcional, separados por coma)<input name="aliases" value="${esc((c?.aliases||[]).join(', '))}"></label>`+`<label class="field">WhatsApp (con código de país, opcional)<input name="phone" type="tel" value="${esc(c?.phone)}" placeholder="54911…"></label><h2>Tarifa fija por envío · ARS</h2><div class="rate-fields">${state.zones.map(z=>`<label class="field">${esc(z.name)}<input name="rate-${z.id}" type="number" min="0" step="0.01" value="${c?.rates[z.id]??''}" placeholder="Pendiente"></label>`).join('')}</div><p class="notes">Una tarifa vacía queda pendiente; impide liquidar envíos de esa empresa a esa zona. Los precios históricos se conservan.</p>`,f=>{
  const name=f.get('name').trim(),phone=f.get('phone').replace(/[\s()+-]/g,'');if(!name)throw Error('Ingresá un nombre.');if(state.clients.some(x=>x.id!==id&&normalize(x.name)===normalize(name)))throw Error('Ya existe una empresa con ese nombre.');if(phone&&!/^[1-9]\d{7,14}$/.test(phone))throw Error('Revisá el teléfono y el código de país.');
  const rates=Object.fromEntries(state.zones.map(z=>{const v=f.get('rate-'+z.id);return [z.id,v===''?null:Number(v)]}));
  const aliases=f.get('aliases').split(',').map(s=>s.trim()).filter(Boolean);const entry={id:id||uid(),name,phone,rates,aliases};if(mutate(s=>{if(c)s.clients=s.clients.map(x=>x.id===id?entry:x);else s.clients.push(entry)}))close();
 },true);
}
function newShipment(){
 if(!state.clients.length){toast('Primero cargá las empresas y sus tarifas.');return}
 modal('Registrar envío',select('Empresa','clientId',options(state.clients,selectedClientId))+select('Zona de destino','zoneId',options(state.zones))+`<label class="field">Comuna / localidad<select name="commune"></select></label>`+field('Fecha','date',today(),'date')+field('Cantidad de envíos','quantity',1,'number','min="1" step="1"')+`<label class="source-check"><input type="checkbox" name="mercadolibre" ${selectedMercadoLibre?'checked':''}> Paquetes de Mercado Libre</label><label class="field">Dirección (opcional)<input name="address"></label>`+`<label class="field">Destinatario / referencia (opcional)<input name="recipient"></label><p class="notes" id="calc-help"></p>`,f=>{
  const row=createShipment(state,{clientId:f.get('clientId'),zoneId:f.get('zoneId'),commune:f.get('commune'),date:f.get('date'),quantity:Number(f.get('quantity')),recipient:f.get('recipient'),address:f.get('address')||'',source:f.has('mercadolibre')?'mercadolibre':'other'});if(mutate(s=>s.shipments.push(row)))close();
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
function filtered(){return state.shipments.filter(r=>{const c=state.clients.find(c=>c.id===r.clientId);return normalize(c?.name||'').includes(normalize(query))&&(!filter||r.zone===filter)&&(!sourceFilter||shipmentSource(r)===sourceFilter)})}
function render(){const v=views[tab];$('#section-number').textContent=v[0];$('#title').textContent=v[1];$('#subtitle').textContent=v[2];$('#main-action').textContent=v[3];$('#bulk-action').hidden=!['clients','zones'].includes(tab);$('#bulk-action').textContent=tab==='clients'?'↑ Subir empresas CSV':'↑ Subir zonas y tarifas CSV';document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));if(tab==='shipments')renderShipments();else if(tab==='clients')renderClients();else if(tab==='zones')renderZones();else renderMessages()}
function renderShipments(){const rows=filtered(),total=rows.reduce((s,r)=>s+r.total,0);$('#content').innerHTML=`${!state.clients.length?'<p class="notice">Para comenzar, cargá el CSV de zonas y el de empresas con sus tarifas desde las secciones correspondientes.</p>':state.migratedFromV1?'<p class="notice">Se conservaron los envíos y contactos anteriores. Configurá las tarifas fijas por empresa para los nuevos envíos; los cobros históricos no se recalculan.</p>':''}<div class="stats"><div class="stat"><span class="stat-label">IMPORTE A LIQUIDAR</span><strong>${money(total)}</strong><small>↗ Calculado con la tarifa de cada envío</small></div><div class="stat"><span class="stat-label">ENVÍOS REGISTRADOS</span><strong>${rows.length.toString().padStart(2,'0')}</strong><small>En la vista actual</small></div><div class="stat"><span class="stat-label">EMPRESAS A COBRAR</span><strong>${new Set(rows.map(r=>r.clientId)).size.toString().padStart(2,'0')}</strong><small>Mensajes agrupados por empresa</small></div></div><div class="work-grid"><section class="import-panel"><div class="import-icon">▧</div><h2>De una imagen a tu liquidación.</h2><p>Detectá la empresa y el destino de cada etiqueta. Podés indicar la empresa del lote si no está impresa.</p><label class="field company-picker">Empresa del lote (opcional)<select id="label-company" aria-label="Empresa de las etiquetas"><option value="">Detectar automáticamente</option>${options(state.clients,selectedClientId)}</select></label><label class="source-check batch-source"><input type="checkbox" id="mercadolibre-batch" ${selectedMercadoLibre?'checked':''}> <span>Paquetes de Mercado Libre<small>Se aplicará a todas las fotos del lote; podés corregirlo por etiqueta antes de guardar.</small></span></label><label class="upload">↑ Seleccionar imágenes<input id="image" type="file" multiple accept="image/png,image/jpeg,image/webp" hidden><small>Una etiqueta por imagen · hasta 30 fotos de 15 MB</small></label><button id="paste">Pegar texto</button><button id="demo-text">Probar con un ejemplo ↗</button><div id="ocr-status" class="status-line" role="status"></div><p class="hint">Procesado en tu navegador. La lectura de imágenes necesita internet para descargar el lector.</p></section><section class="panel shipments-list"><div class="panel-head"><h2>Detalle de envíos <small> / ${rows.length}</small></h2><button id="export">↓ Exportar CSV</button><div class="toolbar"><input id="search" aria-label="Buscar empresa" placeholder="Buscar empresa…" value="${esc(query)}"><select id="zone-filter" aria-label="Filtrar zona"><option value="">Todas las zonas</option>${[...new Set(state.shipments.map(r=>r.zone))].map(z=>`<option ${z===filter?'selected':''}>${esc(z)}</option>`).join('')}</select><select id="source-filter" aria-label="Filtrar origen de paquetes"><option value="">Todos los paquetes</option>${Object.entries(sourceLabels).map(([id,name])=>`<option value="${id}" ${sourceFilter===id?'selected':''}>${name}</option>`).join('')}</select></div></div><div class="table-scroll"><table><thead><tr><th>EMPRESA / FECHA</th><th>ZONA</th><th>ORIGEN</th><th>CANTIDAD</th><th>IMPORTE</th><th></th></tr></thead><tbody>${rows.map(r=>{const c=state.clients.find(c=>c.id===r.clientId);return `<tr><td><div class="company"><span class="avatar">${esc(c.name.split(' ').slice(0,2).map(s=>s[0]).join(''))}</span><div>${esc(c.name)}<small>${r.date.split('-').reverse().join('/')}</small></div></div></td><td><span class="badge">${esc(r.zone)}</span><small>${esc(r.commune||r.recipient|| (r.legacy?'Histórico anterior':'Zona manual'))}</small></td><td><span class="badge ${shipmentSource(r)==='mercadolibre'?'mercadolibre-badge':''}">${sourceLabels[shipmentSource(r)]}</span></td><td>${r.quantity.toLocaleString('es-AR')} ${r.legacy?(r.mode==='fixed'?'envío':r.mode):'envío(s)'}<small>${money(r.rate)} ${units[r.mode]}</small></td><td class="number">${money(r.total)}</td><td><button class="icon-button" data-delete="shipments" data-id="${r.id}" aria-label="Eliminar envío de ${esc(c.name)}">×</button></td></tr>`}).join('')||'<tr><td colspan="6" class="empty">Todavía no hay envíos en esta vista.</td></tr>'}</tbody></table></div></section></div>`;$('#search').oninput=e=>{query=e.target.value;const start=e.target.selectionStart;renderShipments();$('#search').focus();$('#search').setSelectionRange(start,start)};$('#zone-filter').onchange=e=>{filter=e.target.value;renderShipments()};$('#export').onclick=exportCsv;$('#source-filter').onchange=e=>{sourceFilter=e.target.value;renderShipments()};$('#mercadolibre-batch').onchange=e=>{selectedMercadoLibre=e.target.checked};$('#label-company').onchange=e=>{selectedClientId=e.target.value};$('#paste').onclick=()=>startText('');$('#demo-text').onclick=()=>startText('Destinatario: Cliente de ejemplo\nDirección: Calle de ejemplo 123\nLocalidad: Palermo\nReferencia: pedido de prueba');$('#image').onchange=ocr;bindDeletes()}
function renderClients(){
 $('#content').innerHTML=`<section class="panel"><div class="panel-head"><h2>Tarifas fijas por empresa</h2><small>ARS por envío · ${state.clients.length} empresas</small></div><div class="table-scroll"><table><thead><tr><th>EMPRESA</th>${state.zones.map(z=>`<th>${esc(z.name)}</th>`).join('')}<th>WHATSAPP</th><th>ACCIONES</th></tr></thead><tbody>${state.clients.map(c=>`<tr><td>${esc(c.name)}</td>${state.zones.map(z=>`<td class="number">${c.rates[z.id]==null?'<span class="pending">Pendiente</span>':money(c.rates[z.id])}</td>`).join('')}<td>${esc(c.phone)||'Sin teléfono'}</td><td><button data-edit-client="${c.id}">Editar</button> <button data-delete="clients" data-id="${c.id}" class="icon-button" aria-label="Eliminar ${esc(c.name)}">×</button></td></tr>`).join('')||`<tr><td colspan="${state.zones.length+3}" class="empty">Subí el CSV de empresas y tarifas para comenzar.</td></tr>`}</tbody></table></div></section>`;
 document.querySelectorAll('[data-edit-client]').forEach(b=>b.onclick=()=>editClient(b.dataset.editClient));bindDeletes();
}
function renderZones(){
 const rows=sortedLocalities(state.zones,{sort:zoneSort,direction:zoneDirection,query:zoneSearch,zoneId:zoneFilter});
 const zones=[...state.zones].filter(z=>!zoneFilter||z.id===zoneFilter).sort((a,b)=>a.name.localeCompare(b.name,'es',{numeric:true}));
 const header=(key,label)=>`<th aria-sort="${zoneSort===key?(zoneDirection===1?'ascending':'descending'):'none'}"><button class="sort-button" data-zone-sort="${key}">${label} ${zoneSort===key?(zoneDirection===1?'↑':'↓'):'↕'}</button></th>`;
 const columns=zones.map(z=>rows.filter(r=>r.zoneId===z.id));
 $('#content').innerHTML=`<section class="panel"><div class="panel-head"><h2>Comunas y localidades <small> / ${rows.length}</small></h2><div class="toolbar"><input id="commune-search" aria-label="Buscar comuna o localidad" placeholder="Buscar localidad…" value="${esc(zoneSearch)}"><select id="catalog-zone-filter" aria-label="Filtrar por zona"><option value="">Todas las zonas</option>${options(state.zones,zoneFilter)}</select><select id="zone-layout" aria-label="Vista de zonas"><option value="list" ${zoneLayout==='list'?'selected':''}>Listado</option><option value="columns" ${zoneLayout==='columns'?'selected':''}>Columnas por zona</option></select><button id="zone-order">${zoneDirection===1?'A → Z':'Z → A'}</button></div></div><div class="zone-management">${zones.map(z=>`<div><span class="badge">${esc(z.name)}</span> <button data-edit-zone="${z.id}">Editar zona y comunas</button><button class="icon-button" data-delete="zones" data-id="${z.id}" aria-label="Eliminar ${esc(z.name)}">×</button></div>`).join('')}</div><div class="table-scroll zone-table"><table><thead><tr>${zoneLayout==='list'?header('commune','COMUNA / LOCALIDAD')+header('zone','ZONA'):zones.map(z=>`<th>${esc(z.name)}</th>`).join('')}</tr></thead><tbody>${zoneLayout==='list'?rows.map(r=>`<tr><td>${esc(r.commune)}</td><td><span class="badge">${esc(r.zone)}</span></td></tr>`).join(''):Array.from({length:Math.max(0,...columns.map(c=>c.length))},(_,i)=>`<tr>${columns.map(c=>`<td>${esc(c[i]?.commune||'')}</td>`).join('')}</tr>`).join('')}${!rows.length?`<tr><td colspan="${zoneLayout==='list'?2:Math.max(1,zones.length)}" class="empty">No hay localidades en esta vista. Cargá el CSV de zonas o cambiá el filtro.</td></tr>`:''}</tbody></table></div></section><p class="notes">Orden inicial: localidades de A a Z. Tocá el encabezado de una columna para ordenar. Las localidades compartidas por más de una zona se conservan para revisar el destino.</p>`;
 $('#commune-search').oninput=e=>{zoneSearch=e.target.value;const caret=e.target.selectionStart;renderZones();$('#commune-search').focus();$('#commune-search').setSelectionRange(caret,caret)};
 $('#catalog-zone-filter').onchange=e=>{zoneFilter=e.target.value;renderZones()};$('#zone-layout').onchange=e=>{zoneLayout=e.target.value;renderZones()};$('#zone-order').onclick=()=>{zoneDirection*=-1;renderZones()};
 document.querySelectorAll('[data-zone-sort]').forEach(b=>b.onclick=()=>{if(zoneSort===b.dataset.zoneSort)zoneDirection*=-1;else{zoneSort=b.dataset.zoneSort;zoneDirection=1}renderZones()});
 document.querySelectorAll('[data-edit-zone]').forEach(b=>b.onclick=()=>editZone(b.dataset.editZone));bindDeletes();
}
function message(c,rows){return `Hola, ${c.name}. Te compartimos el detalle de los envíos registrados:\n\n${rows.map(r=>`• ${r.date.split('-').reverse().join('/')} · ${r.zone}${r.commune?' / '+r.commune:''} · ${sourceLabels[shipmentSource(r)]} · ${r.quantity.toLocaleString('es-AR')} ${r.legacy?(r.mode==='fixed'?'envío':r.mode):'envío(s)'}: ${money(r.total)}`).join('\n')}\n\nTotal a abonar: ${money(rows.reduce((s,r)=>s+r.total,0))}\n\n¡Muchas gracias!`}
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
function exportCsv(){const rows=tab==='shipments'?filtered():state.shipments;download(`ronda-envios-${today()}.csv`,csv([['Fecha','Empresa','Zona','Comuna','Destinatario','Dirección','Referencia','Origen','Cantidad','Tarifa ARS','Total ARS','Tipo'],...rows.map(r=>[r.date,state.clients.find(c=>c.id===r.clientId)?.name,r.zone,r.commune||'',r.recipient||'',r.address||'',r.reference||'',sourceLabels[shipmentSource(r)],r.quantity,String(r.rate).replace('.',','),String(r.total).replace('.',','),r.legacy?'Histórico '+r.mode:'Fijo por envío'])]),'text/csv;charset=utf-8');toast('Detalle exportado.')}
function startText(text){importCompanyId=selectedClientId;importSource=selectedMercadoLibre?'mercadolibre':'other';textModal(text)}
function textModal(text){modal('Leer datos de una etiqueta',`<p class="notes">Pegá el texto de una etiqueta. Buscaremos la empresa impresa y la dirección de entrega; después podrás verificar los campos y el precio.</p><textarea name="text" rows="9" required>${esc(text)}</textarea>`,f=>{preview=[{...analyzeLabel(f.get('text'),state,importCompanyId),source:importSource}];close();previewModal()});$('#editor button[type=submit]').textContent='Identificar destino →'}
function previewModal(){
 modal('Revisar etiquetas y tarifas',`<p class="notes">Primero verificá la empresa y la dirección de entrega; luego la zona y el precio. Una etiqueta equivale a un envío, aunque contenga varios productos. El importe «Cobrar» de la etiqueta no se usa como tarifa logística.</p>${preview.map((r,i)=>`<section class="label-review"><h2>Etiqueta ${i+1}${r.filename?' · '+esc(r.filename):''}</h2>${r.isTariff?'<p class="error">Esta imagen parece un tarifario, no una etiqueta de envío. Quitala del lote.</p>':''}<p class="notes">${esc(r.companyNotice)}${r.companyHint?' · Marca: '+esc(r.companyHint):''}</p><div class="review-fields">${select('Empresa de la etiqueta','client-'+i,'<option value="">Seleccionar empresa…</option>'+options(state.clients,r.clientId))}${select('Origen del paquete','source-'+i,Object.entries(sourceLabels).filter(([id])=>id!=='unspecified').map(([id,name])=>`<option value="${id}" ${r.source===id?'selected':''}>${name}</option>`).join(''))}<label class="field">Destinatario<input name="recipient-${i}" value="${esc(r.recipient)}"></label><label class="field address-field">Dirección de entrega<input name="address-${i}" value="${esc(r.address)}" placeholder="Verificá la calle, altura y localidad"></label><label class="field">Referencia / pedido<input name="reference-${i}" value="${esc(r.reference)}"></label>${select('Zona de destino','zone-'+i,'<option value="">Seleccionar zona…</option>'+options(state.zones,r.zoneId))}<label class="field">Comuna / localidad<select name="commune-${i}" aria-label="Comuna de la etiqueta ${i+1}"></select></label></div><button type="button" data-recheck="${i}">Determinar zona desde dirección</button><p class="notes" id="dest-evidence-${i}">${r.zoneId?esc(r.evidence)+(r.commune?' · '+esc(r.commune):''):r.candidates.length?'Destino ambiguo: elegí la zona correcta.':'No se pudo identificar el destino. Elegí la zona manualmente.'}</p><p class="label-price" id="row-price-${i}"></p><details><summary>Ver texto original${r.confidence!=null?' · calidad OCR '+Math.round(r.confidence)+'%':''}</summary><pre>${esc(r.raw)}</pre></details>${r.previewUrl?`<details><summary>Ver foto</summary><img class="label-photo" src="${esc(r.previewUrl)}" alt="Foto de la etiqueta ${i+1}"></details>`:''}<button type="button" data-discard-label="${i}" class="subtle">Quitar etiqueta del lote</button></section>`).join('')}${field('Fecha de los envíos','date',today(),'date')}`,f=>{
  if(!preview.length)throw Error('No hay etiquetas para guardar.');
  if(preview.some(r=>r.isTariff))throw Error('Quitá la imagen del tarifario: solo se liquidan etiquetas de envío.');
  const rows=preview.map((r,i)=>createShipment(state,{clientId:f.get('client-'+i),zoneId:f.get('zone-'+i),commune:f.get('commune-'+i),recipient:f.get('recipient-'+i),address:f.get('address-'+i),reference:f.get('reference-'+i),date:f.get('date'),quantity:1,raw:r.raw,source:f.get('source-'+i)}));
  if(mutate(s=>s.shipments.push(...rows))){close();toast(`${rows.length} envíos agregados.`)}
 },true);
 preview.forEach((r,i)=>{
  const zone=$(`[name="zone-${i}"]`),commune=$(`[name="commune-${i}"]`),client=$(`[name="client-${i}"]`);
  const price=()=>{const rate=state.clients.find(c=>c.id===client.value)?.rates[zone.value];$('#row-price-'+i).textContent=!client.value?'Seleccioná la empresa para calcular.':!zone.value?'Seleccioná el destino para calcular.':rate==null?'Tarifa pendiente: completala en Empresas antes de confirmar.':`${money(rate)} · tarifa fija por este envío`};
  const update=()=>{const z=state.zones.find(z=>z.id===zone.value);commune.innerHTML='<option value="">Zona elegida manualmente / sin comuna</option>'+(z?.communes||[]).slice().sort((a,b)=>a.localeCompare(b,'es')).map(c=>`<option ${c===r.commune?'selected':''}>${esc(c)}</option>`).join('');price()};zone.onchange=update;client.onchange=price;update();
  $(`[data-recheck="${i}"]`).onclick=()=>{const destination=identifyDestination($(`[name="address-${i}"]`).value,state.zones);Object.assign(r,destination);zone.value=destination.zoneId;update();$('#dest-evidence-'+i).textContent=destination.zoneId?destination.evidence+(destination.commune?' · '+destination.commune:''):'No se pudo determinar una zona única. Revisá la dirección o elegí la zona manualmente.';};
 });
 document.querySelectorAll('[data-discard-label]').forEach(b=>b.onclick=()=>{
  preview.forEach((r,i)=>{r.source=$(`[name="source-${i}"]`).value;r.clientId=$(`[name="client-${i}"]`).value;r.zoneId=$(`[name="zone-${i}"]`).value;r.commune=$(`[name="commune-${i}"]`).value;r.recipient=$(`[name="recipient-${i}"]`).value;r.address=$(`[name="address-${i}"]`).value;r.reference=$(`[name="reference-${i}"]`).value});
  const [removed]=preview.splice(Number(b.dataset.discardLabel),1);if(removed.previewUrl)URL.revokeObjectURL(removed.previewUrl);close();if(preview.length)previewModal();else toast('No quedan etiquetas en el lote.');
 });
 $('#editor button[type=submit]').textContent='Confirmar y agregar';
}
let ocrBusy=false;
async function ocr(e){
 const files=[...e.target.files];if(!files.length||ocrBusy)return;
 if(!state.clients.length){toast('Cargá las empresas y sus tarifas antes de procesar etiquetas.');e.target.value='';return}
 if(files.length>30||files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>15*1024*1024)){toast('Hasta 30 imágenes JPG, PNG o WEBP, de 15 MB cada una.');e.target.value='';return}
 importCompanyId=selectedClientId;importSource=selectedMercadoLibre?'mercadolibre':'other';ocrBusy=true;let worker;const status=msg=>{if($('#ocr-status'))$('#ocr-status').textContent=msg};document.querySelectorAll('nav button').forEach(b=>b.disabled=true);$('#main-action').disabled=true;e.target.disabled=true;$('#label-company').disabled=true;$('#mercadolibre-batch').disabled=true;$('#paste').disabled=true;$('#demo-text').disabled=true;for(const r of preview)if(r.previewUrl)URL.revokeObjectURL(r.previewUrl);preview=[];
 try{
  status('Descargando el lector de texto…');
  if(!window.Tesseract)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';script.onload=resolve;script.onerror=()=>reject(Error('No se pudo descargar el lector. Revisá tu conexión.'));document.head.append(script)});
  worker=await window.Tesseract.createWorker('spa',1);let count=0;
  for(const file of files){const number=++count;const result=await recognizeLabel(worker,file,state,msg=>status(`Etiqueta ${number} de ${files.length} · ${msg}`));const raw=result.text.trim();preview.push({...analyzeReadings(result,state,importCompanyId),source:importSource,filename:file.name,confidence:result.confidence,previewUrl:URL.createObjectURL(file)});}
  status('Lectura terminada. Revisá los destinos.');previewModal();
 }catch(error){toast(error.message||'Error al leer las imágenes.');status('No se guardó ningún envío. Podés volver a intentar o pegar el texto.')}
 finally{if(worker)await worker.terminate();ocrBusy=false;document.querySelectorAll('nav button').forEach(b=>b.disabled=false);$('#main-action').disabled=false;if($('#image')){$('#image').disabled=false;$('#label-company').disabled=false;$('#mercadolibre-batch').disabled=false;$('#paste').disabled=false;$('#demo-text').disabled=false}}
}
$('#bulk-action').onclick=()=>bulkModal(tab);$('#main-action').onclick=()=>({shipments:newShipment,clients:()=>editClient(),zones:()=>editZone(),messages:exportCsv}[tab])();document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{messageDrafts.clear();tab=b.dataset.tab;query='';filter='';sourceFilter='';render()});$('#backup').onclick=()=>download(`ronda-respaldo-${today()}.json`,JSON.stringify(state,null,2),'application/json');$('#restore').onclick=()=>$('#restore-file').click();$('#restore-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>20*1024*1024)throw Error('El respaldo supera los 20 MB.');const next=validateState(JSON.parse(await file.text()));if(confirm(`Este respaldo contiene ${next.clients.length} empresas, ${next.zones.length} zonas y ${next.shipments.length} envíos. ¿Reemplazar los datos actuales?`)){const blocked=saveBlocked;saveBlocked=false;if(commit(next))toast('Respaldo restaurado.');else saveBlocked=blocked}}catch(error){toast(error.message||'No se pudo leer el respaldo.')}finally{e.target.value=''}};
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
