import test from 'node:test';
import assert from 'node:assert/strict';
import * as X from 'xlsx';
import {dailyBillExcel} from './excel-files.js';
import {initialState,createShipment} from './model.js';
import {createBill} from './billing.js';

test('exporta XLSX real con seis columnas, fechas y tipos agrupados y totales sin duplicación',async()=>{
 const state=initialState();state.clients=[{id:'a',name:'Empresa A',phone:'',rates:{caba:100.25,gba1:200}}];
 for(const [date,zoneId,quantity,source] of [['2026-12-18','caba',2,'other'],['2026-12-18','gba1',3,'other'],['2026-12-18','caba',1,'mercadolibre'],['2026-12-17','caba',4,'other']])state.shipments.push(createShipment(state,{clientId:'a',date,zoneId,quantity,source}));
 const bill=createBill(state,{clientId:'a',from:'2026-12-17',to:'2026-12-18'}),before=JSON.stringify(bill);state.clients[0].rates.caba=999;
 const data=await dailyBillExcel(bill,X),book=X.read(data,{type:'array',cellNF:true,cellDates:false}),sheet=book.Sheets['Desglose diario'];
 assert.deepEqual(book.SheetNames,['Desglose diario']);assert.equal(sheet.A1.v,'Empresa A');assert.deepEqual(X.utils.sheet_to_json(sheet,{header:1,range:4})[0],['Fecha','Zona','Paquetes','Tarifa empresa','Tipo de paquete','Subtotal']);
 assert.equal(sheet.A6.t,'n');const date=X.SSF.parse_date_code(sheet.A6.v);assert.deepEqual([date.y,date.m,date.d],[2026,12,18]);assert.equal(sheet.A6.z,'dd/mm/yyyy');assert.equal(sheet.E6.v,'Particular');assert.equal(sheet.E8.v,'Mercado Libre');assert.equal(sheet.D6.v,100.25);assert.equal(sheet.F6.v,200.5);assert.match(sheet.F6.z,/#,##0.00/);
 const merges=sheet['!merges'].map(X.utils.encode_range);assert.ok(merges.includes('A6:A7'));assert.ok(merges.includes('E6:E7'));assert.equal(sheet.C9.f,'SUM(C6:C8)');assert.equal(sheet.C9.v,6);assert.equal(sheet.F9.v,900.75);
 assert.equal(sheet.C12.f,'SUM(C9,C11)');assert.equal(sheet.C12.v,bill.packages);assert.equal(sheet.F12.f,'SUM(F9,F11)');assert.equal(sheet.F12.v,bill.total);assert.equal(bill.total,1301.75);assert.equal(JSON.stringify(bill),before);
});
