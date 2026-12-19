import {toBlob} from './vendor/receipt-image.js';
export async function receiptImage(element){
 if(!element)throw Error('Abrí el detalle del cobro antes de descargarlo.');
 await document.fonts.ready;
 // Un ancho estable conserva las seis columnas completas también desde el teléfono.
 const sheet=document.createElement('section');sheet.className='panel receipt-document receipt-export';sheet.setAttribute('aria-hidden','true');
 Object.assign(sheet.style,{position:'absolute',left:'-100000px',top:'0',width:'1000px',maxWidth:'none',margin:'0',pointerEvents:'none'});
 const copy=element.cloneNode(true);copy.removeAttribute('id');copy.querySelectorAll('[id]').forEach(node=>node.removeAttribute('id'));sheet.append(copy);document.body.append(sheet);
 try{
  const blob=await toBlob(sheet,{pixelRatio:2,backgroundColor:'#ffffff',preferredFontFormat:'woff2',style:{position:'static',left:'auto',top:'auto'}});
  if(!blob)throw Error('No se pudo crear la imagen. Volvé a intentar.');return blob;
 }finally{sheet.remove()}
}
