import {normalize} from './core.js';
import {suggestLocality,canonicalZone} from './model.js';
export const cleanWords=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,' ').replace(/\s+/g,' ').trim();
const trim=s=>s.replace(/^[\s:|•.\-¡!"']+|[\s|]+$/g,'').trim();
export function extractDelivery(raw){
 const lines=raw.replace(/\r/g,'').split('\n').map(trim).filter(Boolean);
 const heading=/^(?:direcci[oó0]n(?:\s+de\s+entrega)?|domicilio)\b\s*[:|]?\s*/i;
 let index=lines.findIndex(s=>heading.test(s));
 let addressLines=[];
 if(index>=0){
  // En tablas, la calle puede aparecer arriba de la etiqueta DIRECCION centrada verticalmente.
  if(index>0&&/^[a-záéíóúñ][a-záéíóúñ .,-]{5,}$/i.test(lines[index-1])&&!/^(?:nombre|telefono|enviar|localidad|argentina|notas|cliente)/i.test(cleanWords(lines[index-1])))addressLines.push(lines[index-1]);
  const first=trim(lines[index].replace(heading,''));if(first)addressLines.push(first);
  for(let i=index+1;i<lines.length&&addressLines.length<7;i++){
   if(/^(?:aclaraciones|cobrar|producto|subtotal|tel[eé]fono|dni|cuit|orden|notas|www\.|https?:|medio de pago|env[ií]o)\b/i.test(lines[i]))break;
   addressLines.push(lines[i]);if(/^argentina\b/i.test(lines[i]))break;
  }
 }else{
  index=lines.findIndex(s=>/^localidad\b/i.test(s));
  if(index>=0)addressLines=lines.slice(index,index+3);
 }
 const address=addressLines.filter(s=>!/^argentina$/i.test(s)&&/[a-záéíóúñ]{2}|\d/i.test(s)&&!/^localidad$/i.test(s)).map(s=>s.replace(/^localidad\s*[:|]?\s*/i,'').replace(/^[*•|]\s*/, '').replace(/[, ]+$/,'')).join(', ');
 const destinationText=addressLines.length?addressLines.join('\n'):lines.filter(s=>!/^env[ií]o\b|moto gratis|caba y gba|lunes a viernes/i.test(s)).join('\n');
 let recipient='';const send=lines.findIndex(s=>/^enviar\s+a\s*:?/i.test(s));
 if(send>=0)recipient=trim(lines[send].replace(/^enviar\s+a\s*:?/i,''))||lines[send+1]||'';
 if(!recipient){const i=lines.findIndex(s=>/^(?:nombre|destinatario|cliente)\b/i.test(s));if(i>=0)recipient=trim(lines[i].replace(/^(?:nombre|destinatario|cliente)\b\s*[:|]?/i,''))||lines[i+1]||'';}
 const ref=raw.match(/\b(?:orden|pedido|referencia|moto)\s*[#:|]?\s*(\d{3,})\b/i)?.[1]||'';
 return {address,destinationText,recipient,reference:ref};
}
function distance(a,b){const row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){let prev=row[0];row[0]=i;for(let j=1;j<=b.length;j++){const old=row[j];row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=old}}return row[b.length]}
export function identifyDestination(text,zones){
 let result=suggestLocality(text,zones),evidence='Coincidencia con el listado de localidades';
 // Una errata de OCR solo es una sugerencia y nunca resuelve candidatos en zonas distintas.
 if(!result.candidates.length){
  const tokens=cleanWords(text).split(' '),matches=[];
  for(const z of zones)for(const commune of z.communes){const name=cleanWords(commune.replace(/\([^)]*\)/g,'')),parts=name.split(' ');if(name.length<6)continue;
   for(let i=0;i<=tokens.length-parts.length;i++){const window=tokens.slice(i,i+parts.length).join(' ');if(window.length>=6&&distance(name,window)===1){matches.push({zoneId:z.id,commune});break}}
  }
  if(matches.length){result={candidates:matches,zoneId:matches.length===1?matches[0].zoneId:'',commune:matches.length===1?matches[0].commune:''};evidence='Posible localidad con un carácter mal leído: revisá la sugerencia';}
 }
 const named=new Set(result.candidates.map(r=>r.zoneId));
 if(!result.zoneId&&named.size===1){result.zoneId=[...named][0];result.commune='';}
 // Capital Federal y CABA identifican zona aunque la etiqueta no indique barrio.
 const words=' '+cleanWords(text)+' ',capital=/\b(?:caba|capital federal|ciudad autonoma de buenos aires)\b/.test(words);
 const caba=zones.find(z=>canonicalZone(z.name)==='caba');
 if(capital&&caba){if(!named.size||named.size===1&&named.has(caba.id)){result.zoneId=caba.id;evidence=result.commune?evidence:'La dirección indica CABA / Capital Federal';}else{result.zoneId='';result.commune='';evidence='La dirección contiene destinos de distintas zonas; requiere revisión';}}
 return {...result,evidence};
}
export function identifyCompany(raw,clients){
 const lines=raw.split('\n'),boundary=lines.findIndex(line=>/^(?:enviar a|nombre|destinatario|cliente|direccion|domicilio)\b/.test(cleanWords(line))),footerIndex=lines.findIndex(line=>/^cobrar\b/.test(cleanWords(line)));
 const brandText=boundary<0?raw:lines.slice(0,boundary).join('\n')+'\n'+(footerIndex>=0?lines.slice(footerIndex).join('\n'):'');
 const haystack=' '+cleanWords(brandText)+' ';
 let matches=clients.flatMap(c=>[c.name,...(c.aliases||[])].map(name=>({id:c.id,name:c.name,key:cleanWords(name)}))).filter(c=>c.key.length>=3&&haystack.includes(' '+c.key+' '));
 matches=matches.filter(c=>!matches.some(other=>other.id!==c.id&&other.key.length>c.key.length&&other.key.includes(c.key)));
 matches=[...new Map(matches.map(c=>[c.id,c])).values()];
 const footer=raw.match(/\b[a-z]*dumentaria\b\s*[-—–|:]+\s*([a-z]{4,})\b/i)?.[1];
 const domain=[...raw.matchAll(/\b(?:www\.)?([a-z][a-z0-9-]{3,})\.(?:com\.ar|com|ar)\b/gi)].map(m=>m[1]).find(s=>!['whatsapp','mercadopago','tiendanube','instagram','facebook'].includes(s.toLowerCase()))||footer;
 if(matches.length===1)return {detectedClientId:matches[0].id,companyHint:matches[0].name,companyCandidates:matches};
 if(domain){const compact=clients.filter(c=>[c.name,...(c.aliases||[])].some(n=>normalize(n)===normalize(domain)));if(compact.length===1)return {detectedClientId:compact[0].id,companyHint:compact[0].name,companyCandidates:compact};}
 return {detectedClientId:'',companyHint:domain?domain.toUpperCase():'',companyCandidates:matches};
}
export function analyzeLabel(raw,state,fallbackClientId=''){
 const delivery=extractDelivery(raw),destination=identifyDestination(delivery.destinationText,state.zones),company=identifyCompany(raw,state.clients);
 const isTariff=company.companyCandidates.length>=3&&(/tarifa|marca/i.test(raw)||((raw.match(/\$/g)||[]).length>=4));
 const unknownBrand=!company.detectedClientId&&!!company.companyHint;
 const clientId=company.detectedClientId||(unknownBrand||company.companyCandidates.length>1?'':fallbackClientId);
 let companyNotice=company.detectedClientId?'Empresa identificada en la etiqueta':unknownBrand?`Marca leída: ${company.companyHint}. No está en el catálogo; agregala con sus tarifas o elegí la empresa correcta.`:clientId?'Empresa elegida para el lote; la marca no pudo identificarse en la etiqueta.':'No se identificó la empresa. Seleccionala para calcular la tarifa.';
 if(company.detectedClientId&&fallbackClientId&&company.detectedClientId!==fallbackClientId)companyNotice+=' · Es distinta de la empresa elegida para el lote; verificá la selección.';
 return {raw,...delivery,...destination,...company,clientId,companyNotice,isTariff};
}
export function recognitionScore(data,state){
 const text=data.text||'',letters=(text.match(/[a-záéíóúñ]{3,}/gi)||[]).length;
 if(letters<2)return 0;
 const meaningful=(cleanWords(text).match(/\b(?:direccion|entrega|enviar|localidad|capital|federal|caba|nombre|telefono|orden|pedido|argentina)\b/g)||[]).length;
 const parsed=analyzeLabel(text,state);
 return Math.min(90,Number(data.confidence)||0)*0.5+Math.min(letters,80)*0.4+meaningful*6+(parsed.zoneId?20:0)+(parsed.address?15:0)+(/\d{2,}/.test(parsed.address)?15:0)+(parsed.detectedClientId?12:parsed.companyHint?8:0);
}
export function sortedLocalities(zones,{sort='commune',direction=1,query='',zoneId=''}={}){
 const collator=new Intl.Collator('es',{sensitivity:'base',numeric:true}),needle=cleanWords(query);
 return zones.filter(z=>!zoneId||z.id===zoneId).flatMap(z=>z.communes.map(commune=>({commune,zone:z.name,zoneId:z.id}))).filter(r=>cleanWords(r.commune+' '+r.zone).includes(needle)).sort((a,b)=>direction*(sort==='zone'?collator.compare(a.zone,b.zone)||collator.compare(a.commune,b.commune):collator.compare(a.commune,b.commune)||collator.compare(a.zone,b.zone)));
}

// Combinar lecturas de la misma orientación evita perder datos repartidos entre celdas.
export function analyzeReadings(result,state,fallbackClientId=''){
 const angularDistance=(a,b)=>Math.min(((a-b)%360+360)%360,((b-a)%360+360)%360);
 const readings=(result.readings||[result]).filter(r=>angularDistance(r.angle||0,result.angle||0)<=20).sort((a,b)=>b.score-a.score);
 const analyzed=readings.map(r=>({...analyzeLabel(r.text||'',state,fallbackClientId),quality:r.confidence||0}));
 const best=analyzeLabel(result.text||'',state,fallbackClientId);
 const companies=[...new Set(analyzed.map(r=>r.detectedClientId).filter(Boolean))];
 if(companies.length===1){const match=analyzed.find(r=>r.detectedClientId===companies[0]);Object.assign(best,{clientId:match.clientId,detectedClientId:match.detectedClientId,companyHint:match.companyHint,companyNotice:match.companyNotice});}
 else if(companies.length>1){best.clientId='';best.companyNotice='Se leyeron varias empresas. Elegí la correcta.';}
 else {const unknown=analyzed.find(r=>r.companyHint);if(unknown)Object.assign(best,{clientId:'',companyHint:unknown.companyHint,companyNotice:unknown.companyNotice});}
 const destinations=analyzed.filter(r=>r.zoneId),zones=new Set(destinations.map(r=>r.zoneId));
 if(zones.size===1){const match=destinations.find(r=>r.commune&&!/carácter mal leído/.test(r.evidence))||destinations[0];Object.assign(best,{zoneId:match.zoneId,commune:match.commune,evidence:match.evidence,candidates:match.candidates});}
 else if(zones.size>1){best.zoneId='';best.commune='';best.evidence='Las lecturas de la dirección difieren: verificá la zona manualmente.';}
 const addressScore=r=>(r.address?10:0)+(/\d{2,}/.test(r.address)?25:0)+(r.address.match(/[a-záéíóúñ]{3,}/gi)||[]).length+Math.min(10,r.quality/10);
 const address=[...analyzed].filter(r=>r.address).sort((a,b)=>addressScore(b)-addressScore(a))[0];if(address)best.address=address.address;
 if(!best.recipient)best.recipient=analyzed.find(r=>r.recipient)?.recipient||'';
 if(!best.reference)best.reference=analyzed.find(r=>r.reference)?.reference||'';
 best.isTariff=analyzed.some(r=>r.isTariff);
 return best;
}
