import test from 'node:test';
import assert from 'node:assert/strict';
import {copyReceiptImage,startReceiptSend} from './receipt-share.js';
class Item{constructor(data){this.data=data}static supports(type){return type==='image/png'}}
const png=()=>new Blob(['image bytes'],{type:'image/png'});
function fixture(extra={}){
 const events=[],blob=png();let copiedItem,chatUrl,downloads=0;
 const api={clipboard:{write(items){events.push('copy');copiedItem=items[0];return items[0].data['image/png'].then(()=>events.push('copied'))}}};
 const config={phone:'5491112345678',text:'Hola, empresa.\nTotal: $ 22.000,00 ✅',filename:'empresa-cobro.png',createImage:()=>{events.push('image');return blob},download(name,data,type){assert.equal(name,'empresa-cobro.png');assert.equal(data,blob);assert.equal(type,'image/png');downloads++;events.push('download')},...extra};
 const deps={api,Item,openChat(){events.push('open');return {navigate(url){chatUrl=url;events.push('navigate');return true},close(){events.push('close')}}}};
 return {events,blob,config,deps,get copiedItem(){return copiedItem},get chatUrl(){return chatUrl},get downloads(){return downloads}};
}
test('inicia la copia y reserva la pestaña en el click; descarga PNG y abre el teléfono con el texto íntegro',async()=>{
 const f=fixture(),pending=startReceiptSend(f.config,f.deps);assert.deepEqual(f.events,['copy','open']);
 const result=await pending;assert.equal(result.copied,true);assert.equal(result.downloaded,true);assert.equal(result.opened,true);assert.equal(f.downloads,1);assert.equal(await f.copiedItem.data['image/png'],f.blob);assert.deepEqual(Object.keys(f.copiedItem.data),['image/png']);assert.ok(f.events.indexOf('download')<f.events.indexOf('navigate'));const url=new URL(f.chatUrl);assert.equal(url.pathname,'/5491112345678');assert.equal(url.searchParams.get('text'),f.config.text);
});
test('si no hay permiso o soporte de portapapeles igual descarga y abre WhatsApp',async()=>{
 for(const api of [{},{clipboard:{write(){return Promise.reject(Error('Denied'))}}}]){const f=fixture();const result=await startReceiptSend(f.config,{...f.deps,api});assert.equal(result.copied,false);assert.equal(result.downloaded,true);assert.equal(result.opened,true)}
 assert.equal(await copyReceiptImage(Promise.resolve(png()),{},undefined),false);
});
test('si la pestaña es bloqueada conserva la descarga, la copia y un enlace para reintentar',async()=>{
 const f=fixture(),result=await startReceiptSend(f.config,{...f.deps,openChat:()=>null});assert.equal(result.opened,false);assert.equal(result.copied,true);assert.equal(result.downloaded,true);assert.equal(new URL(result.url).searchParams.get('text'),f.config.text);
});
test('si falla el PNG todavía abre el chat con texto, sin informar una copia ni descarga exitosa',async()=>{
 const f=fixture({createImage(){throw Error('No canvas')}}),result=await startReceiptSend(f.config,f.deps);assert.equal(result.imageError,true);assert.equal(result.copied,false);assert.equal(result.downloaded,false);assert.equal(result.opened,true);
});
test('si no se confirma el teléfono cierra la pestaña reservada sin abrir el chat ni descargar',async()=>{
 const f=fixture({ready:Promise.resolve(false)}),result=await startReceiptSend(f.config,f.deps);assert.equal(result.cancelled,true);assert.equal(result.opened,false);assert.equal(f.downloads,0);assert.ok(f.events.includes('close'));assert.ok(!f.events.includes('image'));
});
test('un permiso de copia que queda pendiente no bloquea indefinidamente el chat',async()=>{
 const f=fixture(),result=await startReceiptSend(f.config,{...f.deps,copyTimeout:1,api:{clipboard:{write:()=>new Promise(()=>{})}}});assert.equal(result.copied,false);assert.equal(result.downloaded,true);assert.equal(result.opened,true);
});
test('un número inválido no inicia ventanas ni copia o descarga datos',()=>{
 const f=fixture({phone:'123'});assert.throws(()=>startReceiptSend(f.config,f.deps),/teléfono/);assert.deepEqual(f.events,[]);
});
test('la descarga fallida se distingue de una copia PNG exitosa',async()=>{
 const f=fixture({download(){throw Error('Download blocked')}}),result=await startReceiptSend(f.config,f.deps);assert.equal(result.downloadError,true);assert.equal(result.downloaded,false);assert.equal(result.copied,true);assert.equal(result.opened,true);
});
