import {checkUploadNames,rememberFiles,maxLabelBatch} from './upload-files.js';
import {planShipments} from './shipment-import.js';
import {readShipmentExcel,shipmentExcelTemplate} from './excel-files.js';
import {pdfLabels} from './pdf-labels.js';
import {shipmentPage,newestShipments} from './shipment-list.js';
import {supabase,loadCloud,saveCloud,cloudError} from './cloud-client.js';
import {createBillingUI} from './billing-ui.js';
import {makeBillingDemo} from './demo-data.js';
import {billingCycles,assignedShipmentIds} from './billing.js';
import {analyzeLabel,analyzeReadings,identifyDestination,sortedLocalities} from './label-parser.js';
import {recognizeLabel} from './label-ocr.js';
import {whatsappUrl} from './csv-import.js';
import {planCatalog} from './catalog-import.js';
import {initialState,validateState,createShipment,editShipment,sourceLabels,shipmentSource} from './model.js';
import {money,csv,normalize} from './core.js';
const $=s=>document.querySelector(s), esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>crypto.randomUUID(), today=()=>new Date().toLocaleDateString('en-CA');
const units={fixed:'por envío',kg:'por kg',km:'por km'};
const key='ronda-v1';let state;let loadError='';try{const raw=localStorage.getItem(key);if(raw&&JSON.parse(raw).version===1&&!localStorage.getItem('ronda-respaldo-v1'))localStorage.setItem('ronda-respaldo-v1',raw);state=raw?validateState(JSON.parse(raw)):initialState();}catch{state=initialState();loadError='No pudimos leer los datos guardados. No se sobrescribieron. Restaurá un respaldo para recuperarlos.';}
const storedSnapshots=new Map([[key,localStorage.getItem(key)]]);
const demoKey='ronda-demo-cobros-v1';let demoMode=false,realState=state,realSaveBlocked=false;
let shipmentsPage=1;
let tab='shipments',query='',filter='',saveBlocked=!!loadError,preview=[],selectedClientId='',importCompanyId='',zoneLayout='list',zoneSort='commune',zoneDirection=1,zoneSearch='',zoneFilter='',selectedMercadoLibre=false,importSource='other',sourceFilter='';
realSaveBlocked=saveBlocked;
let cloudUser=null,cloudRevision=0,cloudReady=false,writeBusy=false,bootGeneration=0;
const billingUI=createBillingUI({getState:()=>state,mutate,modal,close,toast,download,editClient,today,go:t=>{tab=t;render();window.scrollTo(0,0)}});
function toast(msg){$('#toast').textContent=msg;$('#toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').hidden=true,5500)}
async function commit(next){
 if(saveBlocked){toast('Actualizá los datos antes de continuar.');return false}
 if(writeBusy){toast('Esperá a que termine el guardado.');return false}
 if(demoMode){
  try{const current=localStorage.getItem(demoKey);if(storedSnapshots.has(demoKey)&&current!==storedSnapshots.get(demoKey)){toast('La demo cambió en otra pestaña. Recargá esta página.');return false}const raw=JSON.stringify(next);localStorage.setItem(demoKey,raw);storedSnapshots.set(demoKey,raw);if(next.shipments.length>state.shipments.length)shipmentsPage=1;state=next;render();return true}catch{toast('No se pudo guardar la demo en este navegador.');return false}
 }
 if(!cloudReady||!cloudUser){toast('Iniciá sesión para guardar.');return false}
 const userId=cloudUser.id;writeBusy=true;$('#workspace').inert=true;$('#storage-status').textContent='Guardando en Supabase…';
 try{
  const result=await saveCloud(next,cloudRevision,uid());
  if(cloudUser?.id!==userId||!cloudReady)return false;
  cloudRevision=result.revision;if(next.shipments.length>state.shipments.length)shipmentsPage=1;state=next;realState=next;render();return true;
 }catch(error){saveBlocked=true;toast(cloudError(error)+' Usá «Actualizar datos» para comprobar el estado guardado.');return false}
 finally{writeBusy=false;$('#workspace').inert=false;$('#storage-status').textContent=saveBlocked?'Guardado sin confirmar · actualizá los datos':''}
}
async function mutate(fn){if(writeBusy)return false;const next=structuredClone(state);fn(next);validateState(next);return commit(next)}
function download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.style.display='none';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
const options=(items,value)=>items.map(x=>`<option value="${esc(x.id)}" ${x.id===value?'selected':''}>${esc(x.name)}</option>`).join('');
const field=(label,name,value='',type='text',extra='')=>`<label class="field">${label}<input name="${name}" type="${type}" value="${esc(value)}" required ${extra}></label>`;
const select=(label,name,opts)=>`<label class="field">${label}<select name="${name}" required>${opts}</select></label>`;
let modalGeneration=0;
function modal(title,html,submit,wide=false){
 const generation=++modalGeneration;$('#dialog').classList.toggle('wide-dialog',wide);$('#dialog-title').textContent=title;$('#fields').innerHTML=html+'<p id="form-error" class="error" role="alert"></p>';const button=$('#editor button[type=submit]');button.textContent='Guardar';button.disabled=false;
 $('#editor').onsubmit=async e=>{e.preventDefault();if(button.disabled)return;button.disabled=true;try{await submit(new FormData(e.target))}catch(error){if(generation===modalGeneration)$('#form-error').textContent=error.message}finally{if(generation===modalGeneration)button.disabled=false}};$('#dialog').showModal();
}
function close(){ $('#dialog').close() }$('#close-dialog').onclick=close;$('#cancel').onclick=close;
function editZone(id){
 const z=state.zones.find(x=>x.id===id);
 modal(z?'Editar zona y comunas':'Nueva zona',field('Nombre de la zona','name',z?.name)+`<label class="field">Comunas / localidades (una por línea)<textarea name="communes" rows="10">${esc(z?.communes.join('\n')||'')}</textarea></label><p class="notes">Las tarifas se configuran en cada empresa. Una comuna puede figurar en más de una zona y requerirá revisión.</p>`,async f=>{
  const name=f.get('name').trim();if(!name)throw Error('Ingresá un nombre.');if(state.zones.some(x=>x.id!==id&&normalize(x.name)===normalize(name)))throw Error('Ya existe una zona con ese nombre.');
  const entry={id:id||uid(),name,communes:[...new Set(f.get('communes').split('\n').map(s=>s.trim()).filter(Boolean))]};
  if(await mutate(s=>{if(z)s.zones=s.zones.map(x=>x.id===id?entry:x);else s.zones.push(entry)}))close();
 });
}
function editClient(id){
 const c=state.clients.find(x=>x.id===id);
 modal(c?'Editar empresa y tarifas':'Nueva empresa',field('Nombre de la empresa','name',c?.name)+`<label class="field">Nombres alternativos en la etiqueta (opcional, separados por coma)<input name="aliases" value="${esc((c?.aliases||[]).join(', '))}"></label>`+`<label class="field">WhatsApp (con código de país, opcional)<input name="phone" type="tel" value="${esc(c?.phone)}" placeholder="54911…"></label><label class="field">Modalidad de cobro<select name="billingCycle">${Object.entries(billingCycles).map(([id,label])=>`<option value="${id}" ${(c?.billingCycle||'fortnightly')===id?'selected':''}>${label}</option>`).join('')}</select></label><h2>Tarifa fija por envío · ARS</h2><div class="rate-fields">${state.zones.map(z=>`<label class="field">${esc(z.name)}<input name="rate-${z.id}" type="number" min="0" step="0.01" value="${c?.rates[z.id]??''}" placeholder="Pendiente"></label>`).join('')}</div><p class="notes">Una tarifa vacía queda pendiente; impide liquidar envíos de esa empresa a esa zona. Los precios históricos se conservan.</p>`,async f=>{
  const name=f.get('name').trim(),phone=f.get('phone').replace(/[\s()+-]/g,'');if(!name)throw Error('Ingresá un nombre.');if(state.clients.some(x=>x.id!==id&&normalize(x.name)===normalize(name)))throw Error('Ya existe una empresa con ese nombre.');if(phone&&!/^[1-9]\d{7,14}$/.test(phone))throw Error('Revisá el teléfono y el código de país.');
  const rates=Object.fromEntries(state.zones.map(z=>{const v=f.get('rate-'+z.id);return [z.id,v===''?null:Number(v)]}));
  const aliases=f.get('aliases').split(',').map(s=>s.trim()).filter(Boolean);const entry={...c,id:id||uid(),name,phone,rates,aliases,billingCycle:f.get('billingCycle')};if(await mutate(s=>{if(c)s.clients=s.clients.map(x=>x.id===id?entry:x);else s.clients.push(entry)}))close();
 },true);
}
function newShipment(){
 if(!state.clients.length){toast('Primero cargá las empresas y sus tarifas.');return}
 modal('Registrar envío',select('Empresa','clientId',options(state.clients,selectedClientId))+select('Zona de destino','zoneId',options(state.zones))+`<label class="field">Comuna / localidad<select name="commune"></select></label>`+field('Fecha','date',today(),'date')+field('Cantidad de envíos','quantity',1,'number','min="1" step="1"')+`<label class="source-check"><input type="checkbox" name="mercadolibre" ${selectedMercadoLibre?'checked':''}> Paquetes de Mercado Libre</label><label class="field">Dirección (opcional)<input name="address"></label>`+`<label class="field">Destinatario / referencia (opcional)<input name="recipient"></label><p class="notes" id="calc-help"></p>`,async f=>{
  const row=createShipment(state,{clientId:f.get('clientId'),zoneId:f.get('zoneId'),commune:f.get('commune'),date:f.get('date'),quantity:Number(f.get('quantity')),recipient:f.get('recipient'),address:f.get('address')||'',source:f.has('mercadolibre')?'mercadolibre':'other'});if(await mutate(s=>s.shipments.push(row)))close();
 });
 const update=()=>{const c=state.clients.find(c=>c.id===$('[name=clientId]').value),z=state.zones.find(z=>z.id===$('[name=zoneId]').value);const r=c?.rates[z?.id];$('#calc-help').textContent=r==null?'Tarifa pendiente para esta empresa y zona.':`${money(r)} por envío · ${c.name} · ${z.name}`};
 const communes=()=>{const z=state.zones.find(z=>z.id===$('[name=zoneId]').value);$('[name=commune]').innerHTML='<option value="">Sin comuna / zona elegida manualmente</option>'+z.communes.map(c=>`<option>${esc(c)}</option>`).join('');update()};
 $('[name=zoneId]').onchange=communes;$('[name=clientId]').onchange=update;communes();
}
function editShipmentDialog(id){
 const row=state.shipments.find(r=>r.id===id);if(!row)return;
 if(assignedShipmentIds(state).has(id)){toast('Este envío pertenece a una liquidación. Anulá primero el cobro para poder editarlo.');return}
 const zoneId=row.zoneId||state.zones.find(z=>z.name===row.zone)?.id;
 modal('Editar envío',select('Empresa','clientId',options(state.clients,row.clientId))+select('Zona de destino','zoneId',options(state.zones,zoneId))+`<label class="field">Comuna / localidad<select name="commune"></select></label>`+field('Fecha','date',row.date,'date')+field(row.legacy&&row.mode!=='fixed'?'Cantidad ('+row.mode+')':'Cantidad de envíos','quantity',row.quantity,'number',`min="${row.legacy&&row.mode!=='fixed'?'0.01':'1'}" step="${row.legacy&&row.mode!=='fixed'?'any':'1'}"`)+select('Origen de los paquetes','source',Object.entries(sourceLabels).map(([value,label])=>`<option value="${value}" ${shipmentSource(row)===value?'selected':''}>${label}</option>`).join(''))+`<label class="field">Dirección (opcional)<input name="address" value="${esc(row.address)}"></label><label class="field">Destinatario (opcional)<input name="recipient" value="${esc(row.recipient)}"></label><label class="field">Referencia (opcional)<input name="reference" value="${esc(row.reference)}"></label><p class="notes" id="calc-help"></p>`,async f=>{
  const values={clientId:f.get('clientId'),zoneId:f.get('zoneId'),commune:f.get('commune'),date:f.get('date'),quantity:Number(f.get('quantity')),source:f.get('source'),address:f.get('address').trim(),recipient:f.get('recipient').trim(),reference:f.get('reference').trim()};
  if(await mutate(s=>{const entry=editShipment(s,id,values);s.shipments=s.shipments.map(r=>r.id===id?entry:r)})){close();toast('Envío actualizado.');}
 });
 const update=()=>{const c=state.clients.find(c=>c.id===$('[name=clientId]').value),z=state.zones.find(z=>z.id===$('[name=zoneId]').value),same=c?.id===row.clientId&&(z?.id===zoneId),rate=same?row.rate:c?.rates[z?.id];$('#calc-help').textContent=rate==null?'Tarifa pendiente para esta empresa y zona.':`${money(rate)} ${same?units[row.mode]:'por envío'}. ${same?'Se conserva la tarifa aplicada al envío.':'Se aplica la tarifa de la empresa y zona seleccionadas.'}`;};
 const communes=(initial=false)=>{const z=state.zones.find(z=>z.id===$('[name=zoneId]').value),names=[...(z?.communes||[])];if(initial&&row.commune&&!names.includes(row.commune))names.push(row.commune);$('[name=commune]').innerHTML='<option value="">Sin comuna / zona elegida manualmente</option>'+names.map(c=>`<option ${initial&&c===row.commune?'selected':''}>${esc(c)}</option>`).join('');update();};
 $('[name=zoneId]').onchange=()=>communes();$('[name=clientId]').onchange=update;communes(true);
}
async function remove(kind,id){
 if(kind==='shipments'&&assignedShipmentIds(state).has(id)){toast('Este envío pertenece a una liquidación. No se puede eliminar sin anular primero el cobro.');return}
 if(kind==='clients'&&(state.bills||[]).some(b=>b.clientId===id)){toast('Esta empresa tiene un historial de liquidaciones y pagos. Se conserva para mantener los comprobantes.');return}
 if(kind==='zones'&&(state.clients.some(c=>c.rates[id]!=null)||state.shipments.some(r=>r.zoneId===id))){toast('Esta zona tiene tarifas o envíos asociados. Quitá las tarifas de las empresas antes de eliminarla.');return}
 if(kind==='clients'&&state.shipments.some(r=>r.clientId===id)){toast('Esta empresa tiene envíos registrados.');return}
 if(confirm('¿Eliminar este registro? Esta acción no se puede deshacer.'))await mutate(s=>{s[kind]=s[kind].filter(x=>x.id!==id);if(kind==='zones')for(const c of s.clients)delete c.rates[id]});
}
const views={shipments:['01 / ENVÍOS','Cada envío, en su cuenta.','Cargá etiquetas y revisá los paquetes antes de liquidar.','＋ Nuevo envío'],clients:['02 / EMPRESAS','Cada empresa, al día.','Consultá sus envíos, cobros pendientes y pagos procesados.','＋ Nueva empresa'],billing:['03 / COBROS','Tus cobros, bajo control.','Liquidaciones por período, recibos enviados y pagos recibidos.','＋ Nueva liquidación'],zones:['04 / ZONAS Y TARIFAS','Una tarifa para cada destino.','Cuatro zonas generales y sus comunas o localidades.','＋ Nueva zona'],messages:['05 / MENSAJES','Todo listo para cobrar.','Recibos por empresa y período, listos para WhatsApp.','＋ Nueva liquidación']};
function filtered(){return state.shipments.filter(r=>{const c=state.clients.find(c=>c.id===r.clientId);return normalize(c?.name||'').includes(normalize(query))&&(!filter||r.zone===filter)&&(!sourceFilter||shipmentSource(r)===sourceFilter)})}
function render(){
 const v=views[tab],detail=billingUI.heading(tab);$('#section-number').textContent=v[0];$('#title').textContent=detail?.title||v[1];$('#subtitle').textContent=detail?.subtitle||v[2];$('#main-action').textContent=detail?.action||v[3];$('#bulk-action').hidden=!['clients','zones'].includes(tab)||!!detail?.hideBulk;$('#bulk-action').textContent=tab==='clients'?'↑ Subir empresas CSV':'↑ Subir zonas y tarifas CSV';
 document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));$('#billing-demo').textContent=demoMode?'Volver a mis datos':'Probar demo de cobros';$('#demo-notice').hidden=!demoMode;$('#reset-billing-demo').hidden=!demoMode;document.body.classList.toggle('demo-mode',demoMode);$('.demo').textContent=demoMode?'MODO DEMO · datos ficticios':'Datos en Supabase';$('#cloud-refresh').hidden=demoMode;$('#cloud-logout').hidden=demoMode;$('#storage-status').textContent=!demoMode&&saveBlocked?'Actualizá los datos':'';
 if(tab==='shipments')renderShipments();else if(tab==='clients')billingUI.renderClients();else if(tab==='billing')billingUI.renderBilling();else if(tab==='zones')renderZones();else billingUI.renderMessages();
}
function renderShipments(){const rows=filtered(),paging=shipmentPage(rows,shipmentsPage);shipmentsPage=paging.page;const total=rows.reduce((s,r)=>s+r.total,0);$('#content').innerHTML=`${!state.clients.length?'<p class="notice">Para comenzar, cargá el CSV de zonas y el de empresas con sus tarifas desde las secciones correspondientes.</p>':state.migratedFromV1?'<p class="notice">Se conservaron los envíos y contactos anteriores. Configurá las tarifas fijas por empresa para los nuevos envíos; los cobros históricos no se recalculan.</p>':''}<div class="stats"><div class="stat"><span class="stat-label">IMPORTE DE LOS ENVÍOS</span><strong>${money(total)}</strong><small>↗ Calculado con la tarifa de cada envío</small></div><div class="stat"><span class="stat-label">ENVÍOS REGISTRADOS</span><strong>${rows.length.toString().padStart(2,'0')}</strong><small>En la vista actual</small></div><div class="stat"><span class="stat-label">EMPRESAS EN ESTA VISTA</span><strong>${new Set(rows.map(r=>r.clientId)).size.toString().padStart(2,'0')}</strong><small>Consultá su saldo en Empresas</small></div></div><div class="work-grid"><section class="import-panel"><div class="import-panel-heading"><div class="import-icon">▧</div><div><h2>De una imagen a tu liquidación.</h2><p>Detectá la empresa y el destino de cada etiqueta. Podés indicar la empresa del lote si no está impresa.</p></div></div><label class="field company-picker">Empresa del lote (opcional)<select id="label-company" aria-label="Empresa de las etiquetas"><option value="">Detectar automáticamente</option>${options(state.clients,selectedClientId)}</select></label><label class="source-check batch-source"><input type="checkbox" id="mercadolibre-batch" ${selectedMercadoLibre?'checked':''}> <span>Paquetes de Mercado Libre<small>Se aplicará a todas las fotos del lote; podés corregirlo por etiqueta antes de guardar.</small></span></label><label class="upload">↑ Subir imágenes o PDF<input id="image" type="file" multiple accept="image/png,image/jpeg,image/webp,application/pdf,.pdf" hidden><small>Imágenes y PDF juntos · hasta ${maxLabelBatch} etiquetas por lote</small></label><div class="shipment-input-actions"><button id="upload-excel" class="primary">↑ Carga masiva Excel</button><button id="manual-shipment">＋ Envío individual</button></div><div id="ocr-status" class="status-line" role="status"></div><p class="hint">Procesado en tu navegador. La lectura de imágenes necesita internet para descargar el lector.</p></section><section class="panel shipments-list"><div class="panel-head"><h2>Detalle de envíos <small> / ${rows.length}</small></h2><button id="export">↓ Exportar CSV</button><div class="toolbar"><input id="search" aria-label="Buscar empresa" placeholder="Buscar empresa…" value="${esc(query)}"><select id="zone-filter" aria-label="Filtrar zona"><option value="">Todas las zonas</option>${[...new Set(state.shipments.map(r=>r.zone))].map(z=>`<option ${z===filter?'selected':''}>${esc(z)}</option>`).join('')}</select><select id="source-filter" aria-label="Filtrar origen de paquetes"><option value="">Todos los paquetes</option>${Object.entries(sourceLabels).map(([id,name])=>`<option value="${id}" ${sourceFilter===id?'selected':''}>${name}</option>`).join('')}</select></div></div><div class="table-scroll"><table><thead><tr><th>EMPRESA / FECHA</th><th>ZONA</th><th>ORIGEN</th><th>CANTIDAD</th><th>IMPORTE</th><th></th></tr></thead><tbody>${paging.rows.map(r=>{const c=state.clients.find(c=>c.id===r.clientId);return `<tr><td><div class="company"><span class="avatar">${esc(c.name.split(' ').slice(0,2).map(s=>s[0]).join(''))}</span><div>${esc(c.name)}<small>${r.date.split('-').reverse().join('/')}</small></div></div></td><td><span class="badge">${esc(r.zone)}</span><small>${esc(r.commune||r.recipient|| (r.legacy?'Histórico anterior':'Zona manual'))}</small></td><td><span class="badge ${shipmentSource(r)==='mercadolibre'?'mercadolibre-badge':''}">${sourceLabels[shipmentSource(r)]}</span></td><td>${r.quantity.toLocaleString('es-AR')} ${r.legacy?(r.mode==='fixed'?'envío':r.mode):'envío(s)'}<small>${money(r.rate)} ${units[r.mode]}</small></td><td class="number">${money(r.total)}</td><td><div class="shipment-actions"><button class="icon-button shipment-edit" data-edit-shipment="${r.id}" aria-label="Editar envío de ${esc(c.name)}" title="Editar envío"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5M4 20l4-1L21 6a2.1 2.1 0 0 0-3-3L5 16l-1 4Z"/></svg></button><button class="icon-button shipment-delete" data-delete="shipments" data-id="${r.id}" aria-label="Eliminar envío de ${esc(c.name)}" title="Eliminar envío"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 14h12l1-14M10 10v6M14 10v6"/></svg></button></div></td></tr>`}).join('')||'<tr><td colspan="6" class="empty">Todavía no hay envíos en esta vista.</td></tr>'}</tbody></table></div><div class="shipments-pagination" aria-label="Paginación de envíos"><span role="status">Mostrando ${paging.start}–${paging.end} de ${paging.total} envíos</span><div class="toolbar"><button id="shipments-previous" ${paging.page===1?'disabled':''}>← Anterior</button><span>Página ${paging.page} de ${paging.pages}</span><button id="shipments-next" ${paging.page===paging.pages?'disabled':''}>Siguiente →</button></div></div></section></div>`;$('#shipments-previous').onclick=()=>{shipmentsPage--;renderShipments();$('.shipments-list').scrollIntoView({block:'start'})};$('#shipments-next').onclick=()=>{shipmentsPage++;renderShipments();$('.shipments-list').scrollIntoView({block:'start'})};$('#search').oninput=e=>{query=e.target.value;shipmentsPage=1;const start=e.target.selectionStart;renderShipments();$('#search').focus();$('#search').setSelectionRange(start,start)};$('#zone-filter').onchange=e=>{filter=e.target.value;shipmentsPage=1;renderShipments()};$('#export').onclick=exportCsv;$('#source-filter').onchange=e=>{sourceFilter=e.target.value;shipmentsPage=1;renderShipments()};$('#mercadolibre-batch').onchange=e=>{selectedMercadoLibre=e.target.checked};$('#label-company').onchange=e=>{selectedClientId=e.target.value};$('#image').onchange=ocr;$('#upload-excel').onclick=uploadShipmentExcel;$('#manual-shipment').onclick=newShipment;document.querySelectorAll('[data-edit-shipment]').forEach(b=>b.onclick=()=>editShipmentDialog(b.dataset.editShipment));bindDeletes()}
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
function bindDeletes(){document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>remove(b.dataset.delete,b.dataset.id))}
function exportCsv(){const rows=newestShipments(tab==='shipments'?filtered():state.shipments);download(`ronda-envios-${today()}.csv`,csv([['Fecha','Empresa','Zona','Comuna','Destinatario','Dirección','Referencia','Origen','Cantidad','Tarifa ARS','Total ARS','Tipo'],...rows.map(r=>[r.date,state.clients.find(c=>c.id===r.clientId)?.name,r.zone,r.commune||'',r.recipient||'',r.address||'',r.reference||'',sourceLabels[shipmentSource(r)],r.quantity,String(r.rate).replace('.',','),String(r.total).replace('.',','),r.legacy?'Histórico '+r.mode:'Fijo por envío'])]),'text/csv;charset=utf-8');toast('Detalle exportado.')}
function previewModal(){
 modal('Revisar etiquetas y tarifas',`<p class="notes">Primero verificá la empresa y la dirección de entrega; luego la zona y el precio. Una etiqueta equivale a un envío, aunque contenga varios productos. El importe «Cobrar» de la etiqueta no se usa como tarifa logística.</p>${preview.map((r,i)=>`<section class="label-review"><h2>Etiqueta ${i+1}${r.filename?' · '+esc(r.filename):''}</h2>${r.isTariff?'<p class="error">Esta imagen parece un tarifario, no una etiqueta de envío. Quitala del lote.</p>':''}<p class="notes">${esc(r.companyNotice)}${r.companyHint?' · Marca: '+esc(r.companyHint):''}</p><div class="review-fields">${select('Empresa de la etiqueta','client-'+i,'<option value="">Seleccionar empresa…</option>'+options(state.clients,r.clientId))}${select('Origen del paquete','source-'+i,Object.entries(sourceLabels).filter(([id])=>id!=='unspecified').map(([id,name])=>`<option value="${id}" ${r.source===id?'selected':''}>${name}</option>`).join(''))}<label class="field">Destinatario<input name="recipient-${i}" value="${esc(r.recipient)}"></label>${field('Fecha de los envíos','date-'+i,r.date||today(),'date')}<label class="field address-field">Dirección de entrega<input name="address-${i}" value="${esc(r.address)}" placeholder="Verificá la calle, altura y localidad"></label><label class="field">Referencia / pedido<input name="reference-${i}" value="${esc(r.reference)}"></label>${select('Zona de destino','zone-'+i,'<option value="">Seleccionar zona…</option>'+options(state.zones,r.zoneId))}<div class="locality-action-row"><label class="field">Comuna / localidad<select name="commune-${i}" aria-label="Comuna de la etiqueta ${i+1}"></select></label><button type="button" data-recheck="${i}">Determinar zona desde dirección</button></div></div><p class="notes" id="dest-evidence-${i}">${r.zoneId?esc(r.evidence)+(r.commune?' · '+esc(r.commune):''):r.candidates.length?'Destino ambiguo: elegí la zona correcta.':'No se pudo identificar el destino. Elegí la zona manualmente.'}</p><p class="label-price" id="row-price-${i}"></p><details><summary>Ver texto original${r.confidence!=null?' · calidad OCR '+Math.round(r.confidence)+'%':''}</summary><pre>${esc(r.raw)}</pre></details>${r.previewUrl?`<details><summary>Ver foto</summary><img class="label-photo" src="${esc(r.previewUrl)}" alt="Foto de la etiqueta ${i+1}"></details>`:''}<button type="button" data-discard-label="${i}" class="danger-button">Quitar etiqueta del lote</button></section>`).join('')}`,async f=>{
  if(!preview.length)throw Error('No hay etiquetas para guardar.');
  if(preview.some(r=>r.isTariff))throw Error('Quitá la imagen del tarifario: solo se liquidan etiquetas de envío.');
  const names=[...new Set(preview.map(r=>r.sourceFileName).filter(Boolean))];checkUploadNames(names.map(name=>({name})),state);
  const rows=preview.map((r,i)=>({...createShipment(state,{clientId:f.get('client-'+i),zoneId:f.get('zone-'+i),commune:f.get('commune-'+i),recipient:f.get('recipient-'+i),address:f.get('address-'+i),reference:f.get('reference-'+i),date:f.get('date-'+i),quantity:1,raw:r.raw,source:f.get('source-'+i)}),...(r.sourceFileName?{sourceFileName:r.sourceFileName,...(r.sourcePage?{sourcePage:r.sourcePage}:{})}:{})}));
  if(await mutate(s=>{checkUploadNames(names.map(name=>({name})),s);s.shipments.push(...rows);rememberFiles(s,names)})){close();toast(`${rows.length} envíos agregados.`)}
 },true);
 preview.forEach((r,i)=>{
  const zone=$(`[name="zone-${i}"]`),commune=$(`[name="commune-${i}"]`),client=$(`[name="client-${i}"]`);
  const price=()=>{const rate=state.clients.find(c=>c.id===client.value)?.rates[zone.value];$('#row-price-'+i).textContent=!client.value?'Seleccioná la empresa para calcular.':!zone.value?'Seleccioná el destino para calcular.':rate==null?'Tarifa pendiente: completala en Empresas antes de confirmar.':`${money(rate)} · tarifa fija por este envío`};
  const update=()=>{const z=state.zones.find(z=>z.id===zone.value);commune.innerHTML='<option value="">Zona elegida manualmente / sin comuna</option>'+(z?.communes||[]).slice().sort((a,b)=>a.localeCompare(b,'es')).map(c=>`<option ${c===r.commune?'selected':''}>${esc(c)}</option>`).join('');price()};zone.onchange=update;client.onchange=price;update();
  $(`[data-recheck="${i}"]`).onclick=()=>{const destination=identifyDestination($(`[name="address-${i}"]`).value,state.zones);Object.assign(r,destination);zone.value=destination.zoneId;update();$('#dest-evidence-'+i).textContent=destination.zoneId?destination.evidence+(destination.commune?' · '+destination.commune:''):'No se pudo determinar una zona única. Revisá la dirección o elegí la zona manualmente.';};
 });
 document.querySelectorAll('[data-discard-label]').forEach(b=>b.onclick=()=>{
  if(!confirm('¿Quitar esta etiqueta del lote? No se agregará como envío.'))return;
  preview.forEach((r,i)=>{r.source=$(`[name="source-${i}"]`).value;r.clientId=$(`[name="client-${i}"]`).value;r.zoneId=$(`[name="zone-${i}"]`).value;r.commune=$(`[name="commune-${i}"]`).value;r.recipient=$(`[name="recipient-${i}"]`).value;r.address=$(`[name="address-${i}"]`).value;r.reference=$(`[name="reference-${i}"]`).value;r.date=$(`[name="date-${i}"]`).value});
  const [removed]=preview.splice(Number(b.dataset.discardLabel),1);if(removed.previewUrl)URL.revokeObjectURL(removed.previewUrl);close();if(preview.length)previewModal();else toast('No quedan etiquetas en el lote.');
 });
 $('#editor button[type=submit]').textContent='Confirmar y agregar';
}
let ocrBusy=false;
async function ocr(e){
 const files=[...e.target.files];if(!files.length||ocrBusy)return;
 if(!state.clients.length){toast('Cargá las empresas y sus tarifas antes de procesar etiquetas.');e.target.value='';return}
 try{checkUploadNames(files,state);if(files.length>maxLabelBatch||files.some(f=>!(/\.(jpe?g|png|webp|pdf)$/i.test(f.name))||f.size>(/\.pdf$/i.test(f.name)?20:15)*1024*1024))throw Error(`Hasta ${maxLabelBatch} archivos: JPG, PNG o WEBP de 15 MB y PDF de 20 MB.`);}catch(error){toast(error.message);e.target.value='';return}
 importCompanyId=selectedClientId;importSource=selectedMercadoLibre?'mercadolibre':'other';ocrBusy=true;let worker;
 const status=msg=>{if($('#ocr-status'))$('#ocr-status').textContent=msg};
 const controls=['#main-action','#bulk-action','#billing-demo','#image','#label-company','#mercadolibre-batch','#upload-excel','#manual-shipment'];
 document.querySelectorAll('nav button').forEach(b=>b.disabled=true);for(const selector of controls)if($(selector))$(selector).disabled=true;
 for(const r of preview)if(r.previewUrl)URL.revokeObjectURL(r.previewUrl);preview=[];
 const getWorker=async()=>{
  if(worker)return worker;status('Descargando el lector de texto…');
  if(!window.Tesseract)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';script.onload=resolve;script.onerror=()=>reject(Error('No se pudo descargar el lector. Revisá tu conexión.'));document.head.append(script)});
  worker=await window.Tesseract.createWorker('spa',1);return worker;
 };
 const read=async(blob,name,text='',sourcePage=null)=>{
  if(preview.length>=maxLabelBatch)throw Error(`Hasta ${maxLabelBatch} etiquetas entre todos los archivos y páginas.`);
  status('Leyendo '+name+'…');let parsed=analyzeLabel(text,state,importCompanyId),confidence=null;
  if(text.trim().length<40||!parsed.address){const result=await recognizeLabel(await getWorker(),blob,state,msg=>status(name+' · '+msg));parsed=analyzeReadings(result,state,importCompanyId);confidence=result.confidence;}
  preview.push({...parsed,source:importSource,filename:name,sourceFileName:currentFile.name,sourcePage,confidence,previewUrl:URL.createObjectURL(blob)});
 };
 let currentFile;
 try{
  for(const file of files){currentFile=file;
   if(/\.pdf$/i.test(file.name))for await(const page of pdfLabels(file,maxLabelBatch-preview.length))await read(page.blob,`${file.name} · página ${page.page} de ${page.totalPages}`,page.text,page.page);
   else await read(file,file.name);
  }
  status('Lectura terminada. Revisá los destinos.');previewModal();
 }catch(error){for(const r of preview)if(r.previewUrl)URL.revokeObjectURL(r.previewUrl);preview=[];toast(error.message||'Error al leer los archivos.');status('No se guardó ningún envío. Revisá el archivo y volvé a intentar.')}
 finally{try{if(worker)await worker.terminate()}finally{ocrBusy=false;document.querySelectorAll('nav button').forEach(b=>b.disabled=false);for(const selector of controls)if($(selector))$(selector).disabled=false;e.target.value=''}}
}
function uploadShipmentExcel(){
 if(!state.clients.length){toast('Primero cargá las empresas y sus tarifas.');return}
 let file;
 modal('Carga masiva de envíos desde Excel',`<p class="notes">Una fila por registro de envío. La tarifa y el total se calculan según la empresa y la zona. Usá una sola hoja y hasta 5.000 filas.</p><button type="button" id="shipment-template">↓ Descargar plantilla Excel</button><label class="field">Archivo Excel<input id="shipment-excel-file" type="file" accept=".xlsx,.xls" required></label>${field('Fecha si la fila no tiene fecha','excel-date',today(),'date')}<p class="notes">Incluí Empresa, Fecha, Zona o Dirección, Comuna, Destinatario, Referencia, Cantidad y Mercado Libre (Sí/No). Si elegiste una empresa del lote, se usará para las filas sin empresa.</p>`,async f=>{
  if(!file)throw Error('Elegí un archivo Excel.');if(file.size>10*1024*1024)throw Error('Hasta 10 MB por archivo Excel.');if(!/\.xlsx?$/i.test(file.name))throw Error('Elegí un archivo .xlsx o .xls.');checkUploadNames([file],state);
  const originalState=state,originalMode=demoMode,generation=modalGeneration;const matrix=await readShipmentExcel(file);if(state!==originalState||demoMode!==originalMode||generation!==modalGeneration||!$('#dialog').open)return;
  const plan=planShipments(matrix,state,{date:f.get('excel-date'),clientId:selectedClientId,source:selectedMercadoLibre?'mercadolibre':'other'});if(!plan.length)throw Error('El Excel no contiene envíos.');close();reviewShipmentExcel(file,plan);
 },true);
 $('#shipment-excel-file').onchange=e=>file=e.target.files[0];$('#shipment-template').onclick=async()=>{try{download('plantilla-envios.xlsx',await shipmentExcelTemplate(),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}catch(error){toast(error.message)}};
 $('#editor button[type=submit]').textContent='Revisar envíos';
}
function reviewShipmentExcel(file,plan){
 const errors=plan.filter(r=>r.errors.length),total=plan.reduce((n,r)=>n+(r.shipment?.total||0),0);
 modal('Revisar envíos del Excel',`<p class="notes">${plan.length} registros · ${errors.length} filas con errores · ${money(total)}. ${errors.length?'Corregí el Excel y volvé a subirlo; no se guardará ninguna fila hasta que todo sea válido.':'Revisá las cantidades, destinos y tarifas antes de confirmar.'}</p><div class="table-scroll bulk-preview"><table><thead><tr><th>FILA</th><th>EMPRESA</th><th>FECHA</th><th>ZONA</th><th>CANTIDAD</th><th>TOTAL</th><th>REVISIÓN</th></tr></thead><tbody>${plan.map(r=>`<tr><td>${r.line}</td><td>${esc(r.name)}</td><td>${esc(r.shipment?.date||'')}</td><td>${esc(r.zone)}</td><td>${esc(r.quantity)}</td><td>${r.shipment?money(r.shipment.total):'—'}</td><td>${r.errors.length?`<span class="error">${r.errors.map(esc).join('<br>')}</span>`:'Listo'}</td></tr>`).join('')}</tbody></table></div><button type="button" id="choose-shipment-excel">Elegir otro Excel</button>`,async()=>{
  if(errors.length)throw Error('Corregí las filas con errores antes de importar.');checkUploadNames([file],state);
  if(await mutate(s=>{checkUploadNames([file],s);s.shipments.push(...plan.map(r=>({...r.shipment,sourceFileName:file.name,sourceRow:r.line})));rememberFiles(s,[file.name])})){close();toast(`${plan.length} registros de envío importados.`)}
 },true);
 $('#choose-shipment-excel').onclick=()=>{close();uploadShipmentExcel()};$('#editor button[type=submit]').textContent='Confirmar importación';$('#editor button[type=submit]').disabled=!!errors.length;
}

$('#bulk-action').onclick=()=>bulkModal(tab);$('#main-action').onclick=()=>{if(tab==='shipments')newShipment();else if(tab==='zones')editZone();else billingUI.mainAction(tab)};document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{billingUI.navigate(b.dataset.tab);tab=b.dataset.tab;query='';filter='';sourceFilter='';shipmentsPage=1;render();window.scrollTo(0,0)});
$('#billing-demo').onclick=()=>{
 if(writeBusy||ocrBusy)return;
 if(!demoMode){realState=state;realSaveBlocked=saveBlocked;try{const raw=localStorage.getItem(demoKey);storedSnapshots.set(demoKey,raw);state=raw?validateState(JSON.parse(raw)):validateState(makeBillingDemo(today()))}catch{state=validateState(makeBillingDemo(today()))}demoMode=true;saveBlocked=false;$('#workspace').hidden=false;$('#cloud-gate').hidden=true;}
 else{state=realState;demoMode=false;saveBlocked=realSaveBlocked;const url=new URL(location.href);url.searchParams.delete('demo');history.replaceState(null,'',url);bootCloud();}
 billingUI.reset();tab='clients';query='';filter='';sourceFilter='';shipmentsPage=1;render();
};
$('#reset-billing-demo').onclick=async()=>{if(demoMode){billingUI.reset();tab='clients';if(await commit(validateState(makeBillingDemo(today()))))toast('Ejemplos ficticios reiniciados.')}};
$('#gate-demo').onclick=()=>$('#billing-demo').click();
$('#cloud-refresh').onclick=()=>{if(!writeBusy&&!ocrBusy){close();bootCloud()}};
$('#cloud-logout').onclick=async()=>{if(writeBusy||ocrBusy)return;const {error}=await supabase.auth.signOut({scope:'local'});if(error)toast(cloudError(error));else{cloudUser=null;cloudReady=false;bootCloud()}};
supabase.auth.onAuthStateChange((event)=>{if(event==='SIGNED_OUT'){cloudUser=null;cloudReady=false;saveBlocked=true;if(!demoMode){++bootGeneration;showLogin()}}});
if(new URL(location.href).searchParams.get('demo')==='billing')$('#billing-demo').click();else bootCloud();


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
    <button type="button" id="other-csv">↑ Elegir otro CSV</button>`,async()=>{
      if(invalid.length)throw Error('El archivo tiene errores. Corregilo y volvé a subirlo.');
      if(await mutate(s=>{for(const r of plan){const entry={...r.value,id:r.id||uid()};if(r.id)s[kind]=s[kind].map(x=>x.id===r.id?{...x,...entry}:x);else s[kind].push(entry)}})){
        close();toast(`${plan.length} ${kind==='clients'?'empresas':'zonas'} importadas.`);
      }
    },true);
  $('#editor button[type=submit]').textContent='Confirmar importación';
  $('#editor button[type=submit]').disabled=invalid.length>0;
  $('#other-csv').onclick=()=>{close();$('#editor button[type=submit]').disabled=false;bulkModal(kind)};
}

function showGate(html){$('#workspace').hidden=true;$('#cloud-gate').hidden=false;$('#gate-content').innerHTML=html;close()}
function showLogin(message=''){
 showGate(`<h1>Tu operación, en privado.</h1><p>Ingresá con la cuenta de la operadora para consultar y guardar los datos en Supabase.</p><form id="login-form"><label class="field">Correo<input name="email" type="email" autocomplete="username" required></label><label class="field">Contraseña<input name="password" type="password" autocomplete="current-password" required></label><p id="login-error" class="error" role="alert">${esc(message)}</p><button class="primary" type="submit">Entrar</button></form><p class="notes">La cuenta se crea una sola vez desde el panel de Supabase. La sesión queda guardada en este navegador.</p>`);
 $('#login-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('button'),f=new FormData(form);button.disabled=true;$('#login-error').textContent='';try{const {error}=await supabase.auth.signInWithPassword({email:f.get('email').trim(),password:f.get('password')});if(error)throw error;form.reset();await bootCloud()}catch(error){if($('#login-error'))$('#login-error').textContent=cloudError(error)}finally{button.disabled=false}};
}
async function bootCloud(){
 const generation=++bootGeneration;cloudReady=false;if(demoMode)return;
 showGate('<h1>Conectando tu espacio…</h1><p>Consultando los datos guardados en Supabase.</p>');
 try{
  const {data,error}=await supabase.auth.getSession();if(error)throw error;if(generation!==bootGeneration||demoMode)return;
  cloudUser=data.session?.user||null;if(!cloudUser){showLogin();return}
  const snapshot=await loadCloud();if(generation!==bootGeneration||demoMode)return;
  cloudRevision=snapshot.revision;
  if(snapshot.state===null){showMigration(generation);return}
  state=validateState(snapshot.state);realState=state;saveBlocked=false;realSaveBlocked=false;cloudReady=true;billingUI.reset();render();$('#cloud-gate').hidden=true;$('#workspace').hidden=false;
 }catch(error){if(generation!==bootGeneration||demoMode)return;showGate(`<h1>Falta conectar tu espacio.</h1><p class="error">${esc(cloudError(error))}</p><div class="toolbar"><button id="gate-retry" class="primary">Volver a intentar</button><button id="gate-logout">Cambiar de cuenta</button></div>`);$('#gate-retry').onclick=bootCloud;$('#gate-logout').onclick=()=>$('#cloud-logout').click()}
}
function showMigration(generation){
 let candidate=realState;
 const describe=s=>`${s.clients.length} empresas · ${s.zones.length} zonas · ${s.shipments.length} envíos · ${(s.bills||[]).length} liquidaciones`;
 showGate(`<h1>Tu espacio está listo.</h1><p>La base de datos todavía está vacía. Podés importar los datos de este navegador o un respaldo JSON. Se conservan sus tarifas, fechas y comprobantes.</p><p id="migration-summary">${esc(loadError||describe(candidate))}</p><div class="toolbar"><button id="migration-backup">Descargar respaldo local</button><label class="button">Elegir respaldo JSON<input id="migration-file" type="file" accept=".json" hidden></label></div><div class="toolbar"><button id="migration-import" class="primary" ${loadError?'disabled':''}>Importar estos datos a Supabase</button><button id="migration-empty">Empezar vacío</button></div><p class="notes">La copia que ya estaba guardada en este navegador se conserva. La demo se guarda por separado y no se importa.</p><p id="migration-error" class="error" role="alert"></p>`);
 $('#migration-backup').disabled=!!loadError;$('#migration-backup').onclick=()=>download(`ronda-antes-de-supabase-${today()}.json`,JSON.stringify(candidate,null,2),'application/json');
 $('#migration-file').onchange=async e=>{try{const file=e.target.files[0];if(!file)return;if(file.size>20*1024*1024)throw Error('El respaldo supera los 20 MB.');candidate=validateState(JSON.parse(await file.text()));if(candidate.demo||['clients','shipments','bills'].some(k=>(candidate[k]||[]).some(x=>x.demo)))throw Error('Elegí un respaldo de datos reales; la demo no se importa.');$('#migration-summary').textContent=describe(candidate);$('#migration-import').disabled=false;$('#migration-backup').disabled=false;$('#migration-error').textContent=''}catch(error){$('#migration-import').disabled=true;$('#migration-error').textContent=error.message}finally{e.target.value=''}};
 const initialize=async next=>{
  if(demoMode||generation!==bootGeneration||writeBusy)return;
  writeBusy=true;$('#cloud-gate').inert=true;
  try{validateState(next);await saveCloud(next,cloudRevision,uid());if(generation===bootGeneration&&!demoMode)await bootCloud()}
  catch(error){if($('#migration-error'))$('#migration-error').textContent=cloudError(error)+' Si no se confirmó el resultado, recargá la página antes de reintentar.'}
  finally{writeBusy=false;$('#cloud-gate').inert=false}
 };
 $('#migration-import').onclick=()=>initialize(candidate);
 $('#migration-empty').onclick=()=>{if(confirm('¿Crear el espacio vacío? Los datos de este navegador seguirán en el respaldo local y no se importarán.'))initialize(initialState())};
}
