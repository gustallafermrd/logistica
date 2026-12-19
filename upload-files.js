export const maxLabelBatch=100;
export const fileKey=name=>String(name).normalize('NFKC').trim().toLocaleLowerCase('es');
export function importedFiles(state){return new Set([...(state.uploadedFiles||[]).filter(x=>typeof x==='string'),...state.shipments.map(r=>r.sourceFileName).filter(Boolean)].map(fileKey));}
export function checkUploadNames(files,state){const known=importedFiles(state),seen=new Set();for(const file of files){const key=fileKey(file.name);if(!key)throw Error('Hay un archivo sin nombre.');if(seen.has(key))throw Error(`El nombre «${file.name}» está repetido en este lote. Elegí archivos con nombres diferentes.`);if(known.has(key))throw Error(`El archivo «${file.name}» ya fue cargado. No se volvió a importar.`);seen.add(key)}}
export function rememberFiles(state,names){state.uploadedFiles=[...new Set([...(state.uploadedFiles||[]),...names.filter(Boolean)].map(fileKey))];}
