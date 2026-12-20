import test from 'node:test';
import assert from 'node:assert/strict';
import {copyReceiptImage,prepareReceiptFiles} from './receipt-share.js';
class Item{constructor(data){this.data=data}static supports(type){return type==='image/png'}}
const png=()=>new Blob(['image bytes'],{type:'image/png'});
function fixture(extra={}){
 const events=[],blob=png();let copiedItem,downloads=0;
 const api={clipboard:{write(items){events.push('copy');copiedItem=items[0];return items[0].data['image/png'].then(()=>events.push('copied'))}}};
 const config={phone:'5491112345678',text:'Hola, empresa.\nTotal: $ 22.000,00 ✅',filename:'empresa-cobro.png',createImage:()=>{events.push('image');return blob},download(name,data,type){assert.equal(name,'empresa-cobro.png');assert.equal(data,blob);assert.equal(type,'image/png');downloads++;events.push('download')},...extra};
 return {events,blob,config,deps:{api,Item},get copiedItem(){return copiedItem},get downloads(){return downloads}};
}
test('la copia empieza en el click y genera y descarga el PNG sin depender de una ventana emergente',async()=>{
 const f=fixture(),pending=prepareReceiptFiles(f.config,f.deps);assert.deepEqual(f.events,['copy']);
 const result=await pending;assert.equal(result.copied,true);assert.equal(result.downloaded,true);assert.equal(f.downloads,1);assert.equal(await f.copiedItem.data['image/png'],f.blob);assert.deepEqual(Object.keys(f.copiedItem.data),['image/png']);const url=new URL(result.url);assert.equal(url.hostname,'api.whatsapp.com');assert.equal(url.searchParams.get('phone'),'5491112345678');assert.equal(url.searchParams.get('text'),f.config.text);
});
test('si no hay permiso o soporte de portapapeles igual descarga',async()=>{
 for(const api of [{},{clipboard:{write(){return Promise.reject(Error('Denied'))}}}]){const f=fixture();const result=await prepareReceiptFiles(f.config,{...f.deps,api});assert.equal(result.copied,false);assert.equal(result.downloaded,true)}
 assert.equal(await copyReceiptImage(Promise.resolve(png()),{},undefined),false);
});
test('si falla el PNG conserva el enlace con texto sin informar copia ni descarga exitosa',async()=>{
 const f=fixture({createImage(){throw Error('No canvas')}}),result=await prepareReceiptFiles(f.config,f.deps);assert.equal(result.imageError,true);assert.equal(result.copied,false);assert.equal(result.downloaded,false);assert.equal(new URL(result.url).searchParams.get('text'),f.config.text);
});
test('un permiso de copia pendiente no bloquea indefinidamente la preparación',async()=>{
 const f=fixture(),result=await prepareReceiptFiles(f.config,{...f.deps,copyTimeout:1,api:{clipboard:{write:()=>new Promise(()=>{})}}});assert.equal(result.copied,false);assert.equal(result.downloaded,true);
});
test('un número inválido no inicia copia o descarga de datos',()=>{
 const f=fixture({phone:'123'});assert.throws(()=>prepareReceiptFiles(f.config,f.deps),/teléfono/);assert.deepEqual(f.events,[]);
});
test('la descarga fallida se distingue de una copia PNG exitosa',async()=>{
 const f=fixture({download(){throw Error('Download blocked')}}),result=await prepareReceiptFiles(f.config,f.deps);assert.equal(result.downloadError,true);assert.equal(result.downloaded,false);assert.equal(result.copied,true);
});
