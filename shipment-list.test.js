import test from 'node:test';
import assert from 'node:assert/strict';
import {shipmentPage,newestShipments} from './shipment-list.js';
test('pagina 100 envíos y conserva todos los resultados sin duplicaciones',()=>{
 const rows=Array.from({length:205},(_,i)=>({id:String(i),date:`2026-12-${String(1+i%28).padStart(2,'0')}`}));
 const a=shipmentPage(rows,1),b=shipmentPage(rows,2),c=shipmentPage(rows,3);
 assert.deepEqual([a.rows.length,b.rows.length,c.rows.length],[100,100,5]);assert.deepEqual([a.start,a.end,b.start,b.end,c.start,c.end],[1,100,101,200,201,205]);assert.equal(c.pages,3);assert.equal(new Set([...a.rows,...b.rows,...c.rows].map(r=>r.id)).size,205);assert.equal(rows[0].id,'0');
});
test('ordena primero por fecha y desempata con el último cargado, sin cambiar el historial',()=>{
 const rows=[{id:'primero',date:'2026-12-19'},{id:'viejo',date:'2026-11-01'},{id:'ultimo',date:'2026-12-19'}];assert.deepEqual(newestShipments(rows).map(r=>r.id),['ultimo','primero','viejo']);assert.equal(rows[0].id,'primero');
});
test('ajusta la página al filtrar o borrar y representa correctamente una lista vacía',()=>{
 const filtered=shipmentPage([{id:'a',date:'2026-12-19'}],3);assert.equal(filtered.page,1);assert.equal(filtered.end,1);const empty=shipmentPage([],2);assert.deepEqual([empty.page,empty.pages,empty.start,empty.end,empty.total],[1,1,0,0,0]);assert.deepEqual(empty.rows,[]);
});
