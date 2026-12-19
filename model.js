import {validateBills,assignedShipmentIds,validDate} from './billing.js';
export const sourceLabels={mercadolibre:'Mercado Libre',other:'No Mercado Libre',unspecified:'Sin clasificar'};
export const shipmentSource=r=>r.source||'unspecified';
import {normalize,amount,validateState as validateV1} from './core.js';
export const canonicalZone=name=>({caba:'caba',gba1:'gba1',zona1:'gba1',gba2:'gba2',zona2:'gba2',gba3:'gba3',zona3:'gba3'}[normalize(name)]||normalize(name));
export const baseZones=()=>['CABA','GBA 1','GBA 2','GBA 3'].map(name=>({id:canonicalZone(name),name,communes:[]}));
export const initialState=()=>({version:2,zones:baseZones(),clients:[],shipments:[],bills:[]});
export function fixedTotal(rate,quantity=1){if(!Number.isFinite(rate)||rate<0||!Number.isSafeInteger(quantity)||quantity<1)throw Error('Ingresá una tarifa válida y una cantidad entera de envíos.');const total=Math.round(rate*quantity*100)/100;if(!Number.isSafeInteger(Math.round(total*100)))throw Error('El importe es demasiado grande.');return total;}
export function validateState(s){
 if(s?.version===1)return migrate(validateV1(s));
 if(!s||s.version!==2||!['zones','clients','shipments'].every(k=>Array.isArray(s[k])&&s[k].length<50000))throw Error('El respaldo no tiene el formato esperado.');
 if(s.uploadedFiles!==undefined&&(!Array.isArray(s.uploadedFiles)||s.uploadedFiles.length>50000||!s.uploadedFiles.every(n=>typeof n==='string'&&n.trim())))throw Error('Registro de archivos inválido.');
 for(const list of [s.zones,s.clients,s.shipments])if(!list.every(x=>x&&typeof x.id==='string'&&/^[a-zA-Z0-9_-]+$/.test(x.id))||new Set(list.map(x=>x.id)).size!==list.length)throw Error('Identificadores inválidos.');
 if(!s.zones.every(z=>typeof z.name==='string'&&z.name.trim()&&Array.isArray(z.communes)&&z.communes.every(c=>typeof c==='string'&&c.trim())))throw Error('Zonas o comunas inválidas.');
 if(!s.clients.every(c=>typeof c.name==='string'&&c.name.trim()&&typeof c.phone==='string'&&(!c.aliases||Array.isArray(c.aliases)&&c.aliases.every(a=>typeof a==='string'))&&c.rates&&typeof c.rates==='object'&&!Array.isArray(c.rates)&&Object.entries(c.rates).every(([id,r])=>s.zones.some(z=>z.id===id)&&(r===null||(Number.isFinite(r)&&r>=0)))))throw Error('Empresas o tarifas inválidas.');
 if(!s.shipments.every(r=>(r.source===undefined||Object.hasOwn(sourceLabels,r.source))&&s.clients.some(c=>c.id===r.clientId)&&typeof r.zone==='string'&&typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isFinite(r.total)&&r.total===(r.legacy?amount(r.mode,r.rate,r.quantity):fixedTotal(r.rate,r.quantity))))throw Error('Liquidaciones inválidas.');
 return validateBills(s);
}
function migrate(old){
 const zones=baseZones();
 return {version:2,zones,bills:[],migratedFromV1:true,clients:old.clients.map(c=>{
   const z=old.zones.find(z=>z.id===c.zoneId),id=canonicalZone(z.name);
   return {id:c.id,name:c.name,phone:c.phone,rates:z.mode==='fixed'&&zones.some(x=>x.id===id)?{[id]:z.rate}:{},legacyPricing:{zone:z.name,mode:z.mode,rate:z.rate}};
 }),shipments:old.shipments.map(r=>({...r,legacy:true}))};
}
export function createShipment(state,{clientId,zoneId,commune='',recipient='',date,quantity=1,raw='',address='',reference='',source='other'}){
 if(!Object.hasOwn(sourceLabels,source))throw Error('Elegí un origen de paquete válido.');
 const c=state.clients.find(c=>c.id===clientId),z=state.zones.find(z=>z.id===zoneId);
 if(!c||!z)throw Error('Seleccioná una empresa y una zona.');
 const rate=c.rates[z.id];if(rate===null||rate===undefined)throw Error(`Falta la tarifa de ${c.name} para ${z.name}. Completala en Empresas.`);
 if(commune&&!z.communes.includes(commune))throw Error('La comuna no pertenece a la zona seleccionada.');
 return {id:crypto.randomUUID(),clientId,zoneId,zone:z.name,commune,recipient,date,quantity,rate,total:fixedTotal(rate,quantity),mode:'fixed',raw,address,reference,source};
}
const words=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,' ').replace(/\s+/g,' ').trim();
export function suggestLocality(text,zones){
 const haystack=' '+words(text)+' ';
 const matches=zones.flatMap(z=>z.communes.map(commune=>({zoneId:z.id,commune,key:words(commune.replace(/\s*\([^)]*\)/g,''))}))).filter(x=>x.key&&haystack.includes(' '+x.key+' '));
 const longest=matches.filter(x=>!matches.some(y=>y.key!==x.key&&y.key.includes(x.key)&&y.key.length>x.key.length));
 const unique=[...new Map(longest.map(x=>[x.zoneId+'|'+x.key,x])).values()];
 return {candidates:unique,zoneId:unique.length===1?unique[0].zoneId:'',commune:unique.length===1?unique[0].commune:''};
}

export function editShipment(state,id,values){
 const original=state.shipments.find(r=>r.id===id);if(!original)throw Error('El envío ya no existe.');
 if(assignedShipmentIds(state).has(id))throw Error('Este envío pertenece a una liquidación. Anulá primero el cobro para poder editarlo.');
 if(!validDate(values.date))throw Error('Ingresá una fecha válida.');
 const c=state.clients.find(c=>c.id===values.clientId),z=state.zones.find(z=>z.id===values.zoneId);
 if(!c||!z)throw Error('Seleccioná una empresa y una zona.');
 if(values.commune&&!z.communes.includes(values.commune)&&!(original.zoneId===z.id&&original.commune===values.commune))throw Error('La comuna no pertenece a la zona seleccionada.');
 if(!Object.hasOwn(sourceLabels,values.source))throw Error('Elegí un origen de paquete válido.');
 const samePricing=original.clientId===c.id&&(original.zoneId===z.id||(!original.zoneId&&original.zone===z.name));
 const legacy=!!original.legacy&&samePricing,mode=legacy?original.mode:'fixed',rate=samePricing?original.rate:c.rates[z.id];
 if(rate==null)throw Error(`Falta la tarifa de ${c.name} para ${z.name}. Completala en Empresas.`);
 const total=legacy?amount(mode,rate,values.quantity):fixedTotal(rate,values.quantity);
 return {...original,...values,id:original.id,zone:z.name,mode,rate,total,legacy};
}
