import {money,csv} from './core.js';
export const billStatuses={pending:'Pendiente',sent:'Enviado',paid:'Pagado',void:'Anulado'};
export const billingCycles={weekly:'Semanal',fortnightly:'Cada 15 días',monthly:'Mensual'};
const cents=n=>Math.round(n*100);
export const packageCount=r=>r.legacy&&r.mode!=='fixed'?1:r.quantity;
export const formatDate=s=>s.slice(0,10).split('-').reverse().join('/');
export function validDate(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;}
export function shiftDate(day,days){if(!validDate(day))throw Error('Fecha inválida.');const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
export function cyclePeriod(day,cycle='fortnightly'){return {from:cycle==='monthly'?day.slice(0,7)+'-01':shiftDate(day,cycle==='weekly'?-6:-14),to:day};}
export function checkPeriod(from,to){if(!validDate(from)||!validDate(to)||from>to)throw Error('Revisá las fechas: Desde debe ser anterior o igual a Hasta.');}
export function assignedShipmentIds(state){return new Set((state.bills||[]).filter(b=>b.status!=='void').flatMap(b=>b.items.map(r=>r.id)));}
export function eligibleShipments(state,{clientId,from,to,source=''}){checkPeriod(from,to);const used=assignedShipmentIds(state);return state.shipments.filter(r=>r.clientId===clientId&&r.date>=from&&r.date<=to&&(!source||(r.source||'unspecified')===source)&&!used.has(r.id));}
export function summarizeShipments(rows){
 const zones=new Map();
 for(const row of rows){let z=zones.get(row.zone);if(!z){z={zone:row.zone,packages:0,totalCents:0,mercadolibre:0,other:0,unspecified:0,rates:[]};zones.set(row.zone,z);}
  const count=packageCount(row);z.packages+=count;z.totalCents+=cents(row.total);z[row.source||'unspecified']+=count;
  let rate=z.rates.find(r=>r.rate===row.rate&&r.mode===row.mode);if(!rate){rate={rate:row.rate,mode:row.mode,packages:0,totalCents:0};z.rates.push(rate);}rate.packages+=count;rate.totalCents+=cents(row.total);
 }
 const groups=[...zones.values()].sort((a,b)=>a.zone.localeCompare(b.zone,'es',{numeric:true})).map(z=>({...z,total:z.totalCents/100,rates:z.rates.map(r=>({...r,total:r.totalCents/100}))}));
 return {zones:groups,packages:groups.reduce((n,z)=>n+z.packages,0),total:groups.reduce((n,z)=>n+z.totalCents,0)/100};
}
export function dailyShipmentSummary(rows){
 const days=new Map();
 for(const row of rows){const key=JSON.stringify([row.clientId,row.date]);if(!days.has(key))days.set(key,{clientId:row.clientId,date:row.date,items:[]});days.get(key).items.push(row);}
 return [...days.values()].map(({items,...day})=>({...day,...summarizeShipments(items)})).sort((a,b)=>b.date.localeCompare(a.date)||a.clientId.localeCompare(b.clientId));
}
export function dailyShipmentBreakdown(rows){
 const buckets=new Map();for(const row of rows){const key=JSON.stringify([row.clientId,row.date]);if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(row);}
 return dailyShipmentSummary(rows).map(day=>{
  const groups=['other','mercadolibre','unspecified'].map(source=>{
   const lines=new Map();
   for(const row of buckets.get(JSON.stringify([day.clientId,day.date])).filter(r=>(r.source||'unspecified')===source)){
    const key=JSON.stringify([row.zone,row.rate,row.mode]);if(!lines.has(key))lines.set(key,{zone:row.zone,rate:row.rate,mode:row.mode,packages:0,totalCents:0});const line=lines.get(key);line.packages+=packageCount(row);line.totalCents+=cents(row.total);
   }
   return {source,lines:[...lines.values()].sort((a,b)=>a.zone.localeCompare(b.zone,'es',{numeric:true})||a.rate-b.rate||a.mode.localeCompare(b.mode)).map(({totalCents,...line})=>({...line,total:totalCents/100}))};
  }).filter(group=>group.lines.length);
  return {...day,groups};
 });
}
export function createBill(state,{clientId,from,to,source='',createdAt=new Date().toISOString(),createdOn=createdAt.slice(0,10)}){
 const client=state.clients.find(c=>c.id===clientId);if(!client)throw Error('Seleccioná una empresa.');
 const rows=eligibleShipments(state,{clientId,from,to,source});if(!rows.length)throw Error('No hay envíos pendientes para este período. Los que ya pertenecen a una liquidación no se vuelven a incluir.');
 const items=rows.map(({raw,...r})=>structuredClone(r)),summary=summarizeShipments(items),sequence=Math.max(0,...(state.bills||[]).map(b=>b.sequence||0))+1;
 return {id:crypto.randomUUID(),sequence,number:`R-${String(sequence).padStart(5,'0')}`,clientId,clientName:client.name,from,to,source,status:'pending',createdAt,createdOn,items,total:summary.total,packages:summary.packages,sentAt:null,paidAt:null,paymentReference:'',...(client.demo?{demo:true}:{})};
}
export function markBillSent(bill,date){if(!validDate(date))throw Error('Ingresá una fecha de envío válida.');if(bill.status!=='pending')throw Error('Solo se pueden marcar como enviadas las liquidaciones pendientes.');if(date<(bill.createdOn||bill.createdAt.slice(0,10)))throw Error('La fecha de envío no puede ser anterior a la generación.');return {...bill,status:'sent',sentAt:date+'T12:00:00Z'};}
export function markBillPaid(bill,date,reference=''){if(!validDate(date))throw Error('Ingresá una fecha de pago válida.');if(!['pending','sent'].includes(bill.status))throw Error('Esta liquidación ya está pagada o anulada.');if(date<(bill.createdOn||bill.createdAt.slice(0,10))||(bill.sentAt&&date<bill.sentAt.slice(0,10)))throw Error('La fecha de pago no puede ser anterior a la generación o al envío.');return {...bill,status:'paid',paidAt:date+'T12:00:00Z',paymentReference:reference.trim()};}
export function voidBill(bill,reason,date){if(!['pending','sent'].includes(bill.status))throw Error('Solo se pueden anular liquidaciones sin pagar.');if(!reason.trim())throw Error('Indicá el motivo de la anulación.');if(!validDate(date)||date<(bill.createdOn||bill.createdAt.slice(0,10)))throw Error('Revisá la fecha de anulación.');return {...bill,status:'void',voidAt:date+'T12:00:00Z',voidReason:reason.trim()};}
// La numeración se mantiene en los datos históricos, pero se omite en mensajes y exportaciones.
export function billingMessage(bill){
 const s=summarizeShipments(bill.items),types={other:'🏠 *Particular:*',mercadolibre:'🛒 *Mercado Libre:*',unspecified:'📋 *Sin clasificar:*'};
 return `Hola, *${bill.clientName}*. 👋\n\n🧾 *Liquidación de envíos*\n📅 *Período:* ${formatDate(bill.from)} al ${formatDate(bill.to)} (ambos inclusive).\n\n📦 *Resumen por zona*\n${s.zones.map(z=>`• ${z.zone}: ${z.packages} paquete${z.packages===1?'':'s'} · ${money(z.total)}${z.mercadolibre?' (Mercado Libre: '+z.mercadolibre+')':''}`).join('\n')}\n\n🗓️ *Detalle por día:*\n${dailyShipmentBreakdown(bill.items).map(d=>`*${formatDate(d.date)}*\n${d.groups.map(g=>`${types[g.source]}\n${g.lines.map(r=>`• ${r.zone}: ${r.packages} paquete${r.packages===1?'':'s'} · tarifa ${money(r.rate)} ${r.mode==='fixed'?'por envío':r.mode==='kg'?'por kg':'por km'}`).join('\n')}`).join('\n')}\n*Total del día:* ${d.packages} paquete${d.packages===1?'':'s'} · ${money(d.total)}`).join('\n\n')}\n\n📦 *Cantidad total:* ${s.packages} paquete${s.packages===1?'':'s'}\n💰 *Total a abonar: ${money(s.total)}*\n\n¡Muchas gracias! 😊`;
}
export function billCsv(bill,detailed=false){const s=summarizeShipments(bill.items),header=[['Empresa',bill.clientName],['Desde',bill.from],['Hasta',bill.to],['Estado',billStatuses[bill.status]],[]];return csv(detailed?[...header,['Fecha','Zona','Comuna','Destinatario','Dirección','Referencia','Origen','Paquetes','Tarifa ARS','Modalidad','Subtotal ARS'],...bill.items.map(r=>[r.date,r.zone,r.commune||'',r.recipient||'',r.address||'',r.reference||'',r.source==='mercadolibre'?'Mercado Libre':r.source==='other'?'Particular':'Sin clasificar',packageCount(r),String(r.rate).replace('.',','),r.mode,String(r.total).replace('.',',')]),[],['TOTAL PAQUETES',s.packages],['TOTAL ARS',String(s.total).replace('.',',')]]:[...header,['Zona','Paquetes','Mercado Libre','Particular','Sin clasificar','Subtotal ARS'],...s.zones.map(z=>[z.zone,z.packages,z.mercadolibre,z.other,z.unspecified,String(z.total).replace('.',',')]),['TOTAL',s.packages,'','','',String(s.total).replace('.',',')]]);}
export function validateBills(state){
 if(state.bills===undefined)state.bills=[];
 if(!Array.isArray(state.bills)||state.bills.length>50000)throw Error('Liquidaciones de cobro inválidas.');
 const ids=new Set(),numbers=new Set(),assigned=new Set();
 for(const b of state.bills){
  if(!b||typeof b.id!=='string'||!/^[a-zA-Z0-9_-]+$/.test(b.id)||ids.has(b.id)||!Number.isInteger(b.sequence)||b.sequence<1||b.number!==`R-${String(b.sequence).padStart(5,'0')}`||numbers.has(b.number)||!Object.hasOwn(billStatuses,b.status)||!state.clients.some(c=>c.id===b.clientId)||(typeof b.clientName!=='string'||!b.clientName.trim())||!Array.isArray(b.items)||!b.items.length||typeof b.createdAt!=='string'||!Number.isFinite(Date.parse(b.createdAt)))throw Error('Liquidación de cobro inválida.');
  const createdDay=b.createdOn||b.createdAt.slice(0,10);if(!validDate(createdDay))throw Error('Fecha de generación inválida.');
  for(const field of ['sentAt','paidAt','voidAt'])if(b[field]!=null&&(typeof b[field]!=='string'||!validDate(b[field].slice(0,10))||!Number.isFinite(Date.parse(b[field]))||b[field].slice(0,10)<createdDay))throw Error('Fecha de estado inválida.');
  if(b.status!=='paid'&&b.paidAt||b.status==='pending'&&b.sentAt||b.paidAt&&b.sentAt&&b.paidAt.slice(0,10)<b.sentAt.slice(0,10))throw Error('Las fechas no coinciden con el estado del cobro.');
  checkPeriod(b.from,b.to);ids.add(b.id);numbers.add(b.number);const itemIds=new Set();
  for(const r of b.items){const original=state.shipments.find(s=>s.id===r.id);if(!r||itemIds.has(r.id)||r.clientId!==b.clientId||r.date<b.from||r.date>b.to||!validDate(r.date)||!Number.isFinite(r.total)||r.total<0||!Number.isFinite(r.quantity)||r.quantity<=0||(!r.legacy&&!Number.isSafeInteger(r.quantity))||!Number.isFinite(r.rate)||r.rate<0||typeof r.zone!=='string'||!['fixed','kg','km'].includes(r.mode)||!['mercadolibre','other','unspecified',undefined].includes(r.source))throw Error('Detalle de liquidación inválido.');itemIds.add(r.id);
   const expected=r.legacy&&r.mode==='fixed'?r.rate:r.legacy?r.rate*r.quantity:r.rate*r.quantity;if(cents(r.total)!==cents(expected))throw Error('El subtotal de la liquidación es inválido.');
   if(b.status!=='void'){if(!original||assigned.has(r.id)||original.clientId!==b.clientId||cents(original.total)!==cents(r.total)||original.date!==r.date||original.zone!==r.zone||original.rate!==r.rate||original.mode!==r.mode||original.quantity!==r.quantity||(original.source||'unspecified')!==(r.source||'unspecified'))throw Error('Un envío está duplicado o falta en una liquidación.');assigned.add(r.id);}
  }
  const summary=summarizeShipments(b.items);if(b.total!==summary.total||b.packages!==summary.packages)throw Error('Los totales de la liquidación no coinciden.');
  if(b.status==='sent'&&!validDate(b.sentAt?.slice(0,10))||b.status==='paid'&&!validDate(b.paidAt?.slice(0,10))||b.status==='void'&&(!validDate(b.voidAt?.slice(0,10))||!b.voidReason?.trim()))throw Error('Estado de cobro incompleto.');
 }
 return state;
}
