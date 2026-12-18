import {readCsv} from './csv-import.js';
import {normalize} from './core.js';
import {canonicalZone} from './model.js';
export function planCatalog(source,kind,state){
 const {headers,rows}=readCsv(source);
 if(kind==='zones'){
   // El listado por columnas: cada encabezado es una zona y cada celda una comuna.
   if(!headers.includes('zona'))return headers.map((header,col)=>{
     const known={caba:'CABA',gba1:'GBA 1',gba2:'GBA 2',gba3:'GBA 3',zona1:'GBA 1',zona2:'GBA 2',zona3:'GBA 3'};
     const name=known[header]||header,existing=state.zones.find(z=>canonicalZone(z.name)===canonicalZone(name));
     const communes=[...new Set(rows.map(r=>r[col]?.trim()).filter(Boolean))];
     return {line:col+1,name,id:existing?.id,action:existing?'Actualizar':'Agregar',value:{name,communes},detail:`${communes.length} comunas / localidades`,errors:rows.some(r=>r.length!==headers.length)?['Hay filas con una cantidad incorrecta de columnas.']:[]};
   });
   return rows.map((r,i)=>{const d=Object.fromEntries(headers.map((h,j)=>[h,r[j]||'']));const existing=state.zones.find(z=>canonicalZone(z.name)===canonicalZone(d.zona));const errors=[];if(!d.zona.trim())errors.push('Falta el nombre.');if(r.length!==headers.length)errors.push('Cantidad de columnas incorrecta.');return {line:i+2,name:d.zona,id:existing?.id,action:existing?'Actualizar':'Agregar',value:{name:d.zona,communes:d.comunas?d.comunas.split('|').map(s=>s.trim()).filter(Boolean):existing?.communes||[]},detail:d.comunas||'Sin cambios de comunas',errors};});
 }
 const nameColumn=headers.includes('empresa')?'empresa':'marca';if(!headers.includes(nameColumn))throw Error('Falta la columna empresa o marca.');
 const seen=new Set();
 return rows.map((r,i)=>{
   const d=Object.fromEntries(headers.map((h,j)=>[h,r[j]??''])),name=d[nameColumn],existing=state.clients.find(c=>normalize(c.name)===normalize(name)),errors=[];
   if(!name.trim())errors.push('Falta el nombre.');if(seen.has(normalize(name)))errors.push('Empresa repetida.');seen.add(normalize(name));if(r.length!==headers.length)errors.push('Cantidad de columnas incorrecta.');
   const rates={...existing?.rates};let count=0;
   for(const [j,h] of headers.entries()){
     const zone=state.zones.find(z=>canonicalZone(z.name)===canonicalZone(h));if(!zone)continue;count++;
     const raw=r[j]||'';if(!raw.trim()){rates[zone.id]=null;continue}
     // Admite pesos argentinos: $3.900,00; sin símbolo: 3900 o 3900,00.
     const cleaned=raw.replace(/[$\s]/g,'');let n;
     if(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(cleaned))n=Number(cleaned.replaceAll('.','').replace(',','.'));
     else if(/^\d+([.,]\d{1,2})?$/.test(cleaned))n=Number(cleaned.replace(',','.'));
     if(!Number.isFinite(n)||n<0)errors.push(`Tarifa inválida en ${zone.name}.`);else rates[zone.id]=n;
   }
   if(!count)errors.push('Incluí columnas CABA, GBA 1, GBA 2 y GBA 3 (también acepta Zona 1, 2 y 3).');
   const phone=headers.includes('telefono')?d.telefono.replace(/[\s()+-]/g,''):existing?.phone||'';
   if(phone&&!/^[1-9]\d{7,14}$/.test(phone))errors.push('Teléfono inválido.');
   return {line:i+2,name,id:existing?.id,action:existing?'Actualizar':'Agregar',value:{name,phone,rates,aliases:existing?.aliases||[]},detail:`${Object.values(rates).filter(r=>r!==null).length} tarifas cargadas`,errors};
 });
}
