import {whatsappUrl} from './csv-import.js';

export function copyReceiptImage(imagePromise,api=globalThis.navigator,Item=globalThis.ClipboardItem){
 try{
  if(!api?.clipboard?.write||!Item||(Item.supports&&!Item.supports('image/png')))return Promise.resolve(false);
  // La escritura comienza durante el click; el PNG puede terminar de generarse después.
  return Promise.resolve(api.clipboard.write([new Item({'image/png':imagePromise})])).then(()=>true,()=>false);
 }catch{return Promise.resolve(false)}
}
function boundedCopy(promise,timeout){return new Promise(resolve=>{const timer=setTimeout(()=>resolve(false),timeout);promise.then(value=>{clearTimeout(timer);resolve(value)},()=>{clearTimeout(timer);resolve(false)})})}
// El chat se abre mediante un enlace HTML nativo, independiente de esta preparación.
// La copia comienza en el click y el PNG se genera en paralelo a la navegación.
export function prepareReceiptFiles({phone,text,filename,createImage,download},{api=globalThis.navigator,Item=globalThis.ClipboardItem,copyTimeout=4000}={}){
 const url=whatsappUrl(phone,text);
 const imagePromise=Promise.resolve().then(createImage);
 const copying=copyReceiptImage(imagePromise,api,Item);
 return (async()=>{
  const result={url,copied:false,downloaded:false,imageError:false,downloadError:false};
  let blob;
  try{blob=await imagePromise}catch{result.imageError=true;return result}
  try{download(filename,blob,'image/png');result.downloaded=true}catch{result.downloadError=true}
  result.copied=await boundedCopy(copying,copyTimeout);return result;
 })();
}
