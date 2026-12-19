import test from 'node:test';
import assert from 'node:assert/strict';
import {canShareReceipt,receiptShareData} from './receipt-share.js';
test('solo ofrece compartir archivos cuando el navegador admite el PNG',()=>{
 const file=new File(['png'],'cobro.png',{type:'image/png'});
 assert.equal(canShareReceipt(file,{}),false);assert.equal(canShareReceipt(file,{share(){},canShare:()=>false}),false);assert.equal(canShareReceipt(file,{share(){},canShare(){throw Error('Bloqueado')}}),false);
 let tested;assert.equal(canShareReceipt(file,{share(){},canShare(data){tested=data;return true}}),true);assert.deepEqual(tested,{files:[file]});
});
test('comparte el PNG y el mensaje editado completo sin transformar su contenido',()=>{
 const file=new File(['png'],'empresa-2026-12-01-2026-12-15.png',{type:'image/png'}),text='Hola, Empresa.\nPeríodo: 01/12/2026 al 15/12/2026\nTotal: $ 22.000,00 ✅';
 const data=receiptShareData(file,text);assert.equal(data.files[0],file);assert.equal(data.text,text);assert.deepEqual(Object.keys(data),['files','text']);assert.equal(receiptShareData(file,'').text,'');
});
