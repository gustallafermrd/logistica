import {whatsappUrl} from './csv-import.js';

export function canShareReceipt(file,api=globalThis.navigator){
 try{return typeof api?.share==='function'&&typeof api?.canShare==='function'&&api.canShare({files:[file]})}catch{return false}
}
export function receiptShareData(file,text){return {files:[file],text};}
export function openReceiptShare({blob,filename,text,company,phone}){
 const url=whatsappUrl(phone,text),file=new File([blob],filename,{type:'image/png'}),imageUrl=URL.createObjectURL(blob);
 const dialog=document.createElement('dialog');dialog.className='receipt-share-dialog';dialog.setAttribute('aria-labelledby','receipt-share-title');
 dialog.innerHTML=`<div class="dialog-head"><h2 id="receipt-share-title">Compartir cobro</h2><button type="button" data-share-close aria-label="Cerrar">×</button></div><p class="share-recipient"></p><p class="notes share-help"></p><img class="share-receipt-preview" alt="Imagen del detalle de cobro"><label class="field">Mensaje para enviar<textarea class="share-message" rows="7" readonly></textarea></label><div class="share-receipt-actions"><button class="primary" type="button" data-share-native hidden>Compartir imagen y mensaje</button><button type="button" data-share-download>Descargar imagen</button><a class="button primary" data-share-whatsapp target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a><button type="button" data-share-copy>Copiar mensaje</button></div><p class="notes share-result" role="status"></p>`;
 const find=s=>dialog.querySelector(s),native=canShareReceipt(file);
 find('.share-recipient').textContent=`${company} · +${phone}`;
 find('.share-help').textContent=native?'Elegí «Compartir imagen y mensaje» y seleccioná WhatsApp y el contacto de la empresa. Si WhatsApp no incluye el texto, usá «Copiar mensaje». También podés descargar la imagen y adjuntarla en el chat.':'Descargá la imagen, abrí WhatsApp con el mensaje preparado y adjuntá la imagen con el clip del chat.';
 find('.share-message').value=text;find('.share-receipt-preview').src=imageUrl;find('[data-share-whatsapp]').href=url;
 const result=message=>find('.share-result').textContent=message;
 find('[data-share-close]').onclick=()=>dialog.close();
 find('[data-share-download]').onclick=()=>{const link=document.createElement('a');link.href=imageUrl;link.download=filename;document.body.append(link);link.click();link.remove();result('Imagen descargada. Adjuntala en WhatsApp con el clip del chat.');};
 find('[data-share-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(text);result('Mensaje copiado. Podés pegarlo en WhatsApp.')}catch{find('.share-message').focus();find('.share-message').select();result('Seleccionamos el mensaje. Usá ⌘C o Ctrl+C para copiarlo.')}};
 find('[data-share-whatsapp]').onclick=()=>{navigator.clipboard?.writeText(text).catch(()=>{});result('Adjuntá la imagen descargada en WhatsApp y revisá el mensaje antes de enviarlo.');};
 const share=find('[data-share-native]');share.hidden=!native;
 share.onclick=async()=>{
  share.disabled=true;
  try{
   // El archivo ya está listo: share se invoca en este click, sin esperar el render del PNG.
   await navigator.share(receiptShareData(file,text));
   result('Contenido entregado a la aplicación elegida. Revisá el contacto, la imagen y el texto antes de enviar.');
  }catch(error){result(error?.name==='AbortError'?'Se canceló la opción de compartir. Podés volver a intentarlo.':'No se pudo compartir con este equipo. Descargá la imagen y adjuntala en WhatsApp.');}
  finally{share.disabled=false}
 };
 dialog.addEventListener('close',()=>{URL.revokeObjectURL(imageUrl);dialog.remove()},{once:true});
 document.body.append(dialog);dialog.showModal();
}
