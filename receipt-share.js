import {whatsappUrl} from './csv-import.js';

export function copyReceiptImage(imagePromise,api=globalThis.navigator,Item=globalThis.ClipboardItem){
 try{
  if(!api?.clipboard?.write||!Item||(Item.supports&&!Item.supports('image/png')))return Promise.resolve(false);
  // La escritura comienza durante el click; el PNG puede terminar de generarse después.
  return Promise.resolve(api.clipboard.write([new Item({'image/png':imagePromise})])).then(()=>true,()=>false);
 }catch{return Promise.resolve(false)}
}
export function reserveWhatsAppTab(browserWindow=window){
 const tab=browserWindow.open('about:blank','_blank');if(!tab)return null;
 tab.opener=null;tab.document.title='Preparando WhatsApp';tab.document.body.textContent='Preparando la imagen del cobro y abriendo WhatsApp…';
 return {navigate(url){if(tab.closed)return false;tab.location.replace(url);return true},close(){if(!tab.closed)tab.close()}};
}
function boundedCopy(promise,timeout){return new Promise(resolve=>{const timer=setTimeout(()=>resolve(false),timeout);promise.then(value=>{clearTimeout(timer);resolve(value)},()=>{clearTimeout(timer);resolve(false)})})}
// Se invoca directamente desde el click, antes de esperar render, red o portapapeles.
export function startReceiptSend({phone,text,filename,createImage,download,ready=true},{api=globalThis.navigator,Item=globalThis.ClipboardItem,openChat=reserveWhatsAppTab,copyTimeout=4000}={}){
 const url=whatsappUrl(phone,text);
 const imagePromise=Promise.resolve(ready).then(ok=>{if(!ok){const error=Error('Guardado cancelado');error.name='ReceiptSendCancelled';throw error}return createImage()});
 const copying=copyReceiptImage(imagePromise,api,Item);
 let chat=null;try{chat=openChat()}catch{}
 const navigate=()=>{try{return !!chat?.navigate(url)}catch{return false}};
 return (async()=>{
  const result={url,copied:false,downloaded:false,opened:false,cancelled:false,imageError:false,downloadError:false};
  let blob;
  try{blob=await imagePromise}catch(error){
   if(error?.name==='ReceiptSendCancelled'){result.cancelled=true;try{chat?.close()}catch{}}
   else{result.imageError=true;result.opened=navigate()}
   return result;
  }
  try{download(filename,blob,'image/png');result.downloaded=true}catch{result.downloadError=true}
  result.copied=await boundedCopy(copying,copyTimeout);
  result.opened=navigate();return result;
 })();
}
