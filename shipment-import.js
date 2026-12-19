import {normalize} from './core.js';
import {canonicalZone,createShipment} from './model.js';
import {identifyDestination} from './label-parser.js';
export const shipmentHeaders=['Empresa','Fecha','Zona','Comuna','Destinatario','Direccion','Referencia','Cantidad','Mercado Libre'];
export function shipmentDate(value,fallback){const raw=String(value??'').trim();if(!raw){if(!fallback)throw Error('Indicá una fecha para el envío.');return shipmentDate(fallback,'')}const m=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/),date=m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:raw;if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)throw Error('Fecha inválida. Usá AAAA-MM-DD o DD/MM/AAAA.');return date;}
export function planShipments(matrix,state,{date,clientId='',source='other'}={}){
 if(matrix.length<2)throw Error('El archivo no contiene envíos.');if(matrix.length>5001)throw Error('Hasta 5.000 envíos por archivo.');
 const headers=matrix[0].map(h=>normalize(String(h))),seen=new Set();for(const h of headers){if(h&&seen.has(h))throw Error('Hay encabezados repetidos.');seen.add(h)}
 if(!headers.includes('empresa')&&!headers.includes('marca')&&!clientId)throw Error('Falta la columna Empresa. También podés elegir la empresa del lote antes de cargar el Excel.');
 if(!headers.some(h=>['zona','comuna','localidad','direccion'].includes(h)))throw Error('Incluí Zona, Comuna/Localidad o Dirección para determinar el destino.');
 return matrix.slice(1).map((cells,i)=>({cells,line:i+2})).filter(({cells})=>cells.some(x=>String(x??'').trim())).map(({cells,line})=>{
  const d=Object.fromEntries(headers.map((h,j)=>[h,String(cells[j]??'').trim()]));let shipment=null;const errors=[];
  try{
   const name=d.empresa||d.marca,clients=name?state.clients.filter(c=>[c.name,...c.aliases||[]].some(n=>normalize(n)===normalize(name))):state.clients.filter(c=>c.id===clientId);if(clients.length!==1)throw Error('Empresa desconocida o ambigua.');
   let zone=d.zona?state.zones.find(z=>canonicalZone(z.name)===canonicalZone(d.zona)):null;let commune=d.comuna||d.localidad||'';
   if(d.zona&&!zone)throw Error('Zona desconocida.');
   if(!zone){const found=identifyDestination([d.direccion,commune].filter(Boolean).join(', '),state.zones);zone=state.zones.find(z=>z.id===found.zoneId);if(!commune)commune=found.commune||''}
   if(!zone)throw Error('No se pudo determinar una zona única. Completá Zona en el Excel.');
   if(commune){const exact=zone.communes.find(c=>normalize(c)===normalize(commune));if(!exact)throw Error('La comuna no pertenece a la zona.');commune=exact}
   let origin=source;const raw=d.mercadolibre||d.origen||'';if(raw){const v=normalize(raw);if(['si','true','1','x','mercadolibre'].includes(v))origin='mercadolibre';else if(['no','false','0','other','otros','nomercadolibre'].includes(v))origin='other';else throw Error('Mercado Libre debe indicar Sí o No.')}
   shipment=createShipment(state,{clientId:clients[0].id,zoneId:zone.id,commune,recipient:d.destinatario,date:shipmentDate(d.fecha,date),quantity:d.cantidad?Number(d.cantidad.replace(',','.')):1,address:d.direccion,reference:d.referencia||d.pedido,source:origin});
  }catch(error){errors.push(error.message)}
  return {line,shipment,errors,name:d.empresa||d.marca||state.clients.find(c=>c.id===clientId)?.name||'',zone:d.zona||shipment?.zone||'',quantity:shipment?.quantity||d.cantidad||1};
 });
}
