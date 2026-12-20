import {normalize} from './core.js';

// Comas o punto y coma; admite campos entre comillas y saltos dentro de campos.
export function readCsv(source) {
  const text=source.replace(/^\uFEFF/,'');
  let quoted=false, commas=0, semis=0;
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"')i++;else quoted=!quoted;}
    else if(!quoted){if(c==='\n'||c==='\r')break;if(c===',')commas++;if(c===';')semis++;}
  }
  const delimiter=semis>=commas?';':',';
  let rows=[],row=[],value='',inQuotes=false,closed=false;
  function cell(){row.push(value.trim());value='';closed=false;}
  function line(){cell();if(row.some(v=>v!==''))rows.push(row);row=[];}
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(inQuotes){if(c==='"'){if(text[i+1]==='"'){value+='"';i++;}else{inQuotes=false;closed=true;}}else value+=c;continue;}
    if(c==='"'){if(value.trim()||closed)throw Error('CSV inválido: comillas dentro de un campo sin delimitar.');value='';inQuotes=true;}
    else if(c===delimiter)cell();
    else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();}
    else {if(closed&&c.trim())throw Error('CSV inválido: hay texto después de cerrar las comillas.');if(!closed)value+=c;}
  }
  if(inQuotes)throw Error('CSV inválido: falta cerrar una comilla.');
  line();
  if(rows.length<2)throw Error('El CSV debe incluir encabezados y al menos una fila.');
  if(rows.length>5001)throw Error('Podés importar hasta 5.000 filas por archivo.');
  const headers=rows.shift().map(normalize);
  if(new Set(headers).size!==headers.length)throw Error('Hay encabezados repetidos.');
  return {headers,rows};
}
export function planImport(source,kind,state){
  const {headers,rows}=readCsv(source);
  const required=kind==='clients'?['empresa','zona']:['zona','modalidad','tarifa'];
  for(const name of required)if(!headers.includes(name))throw Error(`Falta la columna «${name}».`);
  const seen=new Set();
  return rows.map((cells,index)=>{
    const line=index+2,errors=[];
    if(cells.length!==headers.length)errors.push('La cantidad de columnas no coincide con los encabezados.');
    const data=Object.fromEntries(headers.map((h,i)=>[h,cells[i]??'']));
    const name=data[kind==='clients'?'empresa':'zona'],normalized=normalize(name);
    if(!normalized)errors.push('El nombre es obligatorio.');
    if(seen.has(normalized))errors.push('Nombre repetido en este archivo.');
    seen.add(normalized);
    const existing=state[kind].filter(x=>normalize(x.name)===normalized);
    if(existing.length>1)errors.push('Hay más de un registro guardado con ese nombre.');
    const value={name};
    if(kind==='clients'){
      const zones=state.zones.filter(z=>normalize(z.name)===normalize(data.zona));
      if(zones.length!==1)errors.push('La zona no existe o es ambigua. Cargá primero el tarifario.');
      value.zoneId=zones[0]?.id;
      value.phone=(data.telefono??'').replace(/[\s()+-]/g,'');
      if(value.phone&&!/^\d{8,15}$/.test(value.phone))errors.push('Teléfono inválido: usá código de país y entre 8 y 15 dígitos.');
      // Si no se incluye la columna, conservar el teléfono actual.
      if(!headers.includes('telefono'))value.phone=existing[0]?.phone??'';
    }else{
      const modes={fijo:'fixed',fija:'fixed',envio:'fixed',porenvio:'fixed',fixed:'fixed',kg:'kg',porkg:'kg',kilo:'kg',km:'km',porkm:'km',kilometro:'km'};
      value.mode=modes[normalize(data.modalidad)];
      if(!value.mode)errors.push('Modalidad inválida: usá fijo, kg o km.');
      if(!/^\d+(?:[.,]\d{1,2})?$/.test(data.tarifa))errors.push('Tarifa inválida: usá un número positivo, sin separador de miles.');
      value.rate=Number(data.tarifa.replace(',','.'));
      if(!Number.isFinite(value.rate)||value.rate<0)errors.push('Tarifa inválida.');
    }
    return {line,name,detail:kind==='clients'?data.zona:`${data.modalidad} · $ ${data.tarifa}`,id:existing[0]?.id,action:existing.length?'Actualizar':'Agregar',value,errors};
  });
}
export function whatsappUrl(phone,text){
  const digits=String(phone).replace(/[\s()+-]/g,'');
  if(!/^[1-9]\d{7,14}$/.test(digits))throw Error('Agregá un teléfono válido con código de país.');
  // Evita la redirección de wa.me, que puede sustituir emojis por U+FFFD.
  return `https://api.whatsapp.com/send/?phone=${digits}&text=${encodeURIComponent(text)}`;
}
