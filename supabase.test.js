import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {initialState,createShipment,validateState} from './model.js';
import {createBill,markBillSent,markBillPaid,voidBill} from './billing.js';
const owner='00000000-0000-4000-8000-000000000001',stranger='00000000-0000-4000-8000-000000000002';
function fixture(){const s=initialState();s.uploadedFiles=['etiqueta-1.jpg'];s.zones[0].communes=['Caballito','La Boca'];s.clients=[{id:'empresa',name:'Empresa de prueba',phone:'',rates:{caba:3900,gba1:null}}];s.shipments=[createShipment(s,{clientId:'empresa',zoneId:'caba',quantity:2,date:'2026-12-01',source:'mercadolibre'}),createShipment(s,{clientId:'empresa',zoneId:'caba',date:'2026-12-02'})];return s;}
test('Supabase: permisos, persistencia transaccional, históricos y prevención de cobros duplicados',async t=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;insert into auth.users values('${owner}','operadora@example.invalid',now()),('${stranger}','otro@example.invalid',now());`);
  await db.exec(await readFile(new URL('./supabase/setup.sql',import.meta.url),'utf8'));
  await db.exec(`insert into private.ronda_operators values('${owner}',now());`);
  async function as(role,id=''){await db.exec(`reset role;set role ${role};`);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);}
  const load=async()=> (await db.query('select public.ronda_load_state() result')).rows[0].result;
  const save=async(s,revision,id=crypto.randomUUID())=>(await db.query('select public.ronda_save_state($1::jsonb,$2::bigint,$3::uuid) result',[JSON.stringify(s),revision,id])).rows[0].result;
  await t.test('anon y cuentas ajenas no leen ni escriben',async()=>{
   await as('anon');await assert.rejects(load,/permission denied/);
   await as('authenticated',stranger);await assert.rejects(load,/autorizado/);assert.equal((await db.query('select * from public.ronda_companies')).rows.length,0);await assert.rejects(save(fixture(),0),/autorizado/);await assert.rejects(db.query('select * from private.ronda_operators'),/permission denied/);
  });
  await db.exec('reset role');
  await db.exec(await readFile(new URL('./supabase/setup.sql',import.meta.url),'utf8')); // reinstalar no borra datos ni duplica políticas
  await as('authenticated',owner);assert.deepEqual(await load(),{revision:0,state:null});let s=fixture(),revision=0;
  await t.test('guarda y recupera sin perder campos; protege contra pestañas antiguas e intentos repetidos',async()=>{
   const request=crypto.randomUUID();revision=(await save(s,0,request)).revision;assert.deepEqual((await load()).state,s);assert.equal((await save(s,0,request)).revision,1);await assert.rejects(save({...s,notes:'otro'},0,request),/otro contenido/);await assert.rejects(save(s,0),/REVISION_CONFLICT/);await assert.rejects(db.query('delete from public.ronda_companies'),/permission denied/);
  });
  await t.test('recibo activo reserva envíos en SQL y revierte toda escritura inválida',async()=>{
   s.bills.push(createBill(s,{clientId:'empresa',from:'2026-12-01',to:'2026-12-15',createdAt:'2026-12-16T12:00:00Z'}));revision=(await save(s,revision)).revision;
   const duplicate=structuredClone(s);duplicate.bills.push({...duplicate.bills[0],id:'duplicado',number:'R-00002',sequence:2});await assert.rejects(save(duplicate,revision),/unique|duplicate/);assert.deepEqual((await load()).state,s);
   const changed=structuredClone(s);changed.bills[0].total=10;await assert.rejects(save(changed,revision),/detalle/);
   const erased=structuredClone(s);erased.bills=[];await assert.rejects(save(erased,revision),/historial/);
  });
  await t.test('conserva tarifa histórica al editar empresa y registra un solo pago',async()=>{
   s.clients[0].rates.caba=9999;revision=(await save(s,revision)).revision;
   s.bills[0]=markBillSent(s.bills[0],'2026-12-17');revision=(await save(s,revision)).revision;
   s.bills[0]=markBillPaid(s.bills[0],'2026-12-18','Transferencia');revision=(await save(s,revision)).revision;
   assert.equal((await db.query('select amount from public.ronda_payments')).rows[0].amount,'11700');assert.equal((await load()).state.bills[0].items[0].rate,3900);validateState((await load()).state);
   const reopened=structuredClone(s);reopened.bills[0].status='pending';await assert.rejects(save(reopened,revision),/Transición/);
   const edited=structuredClone(s);edited.shipments[0].address='Otra dirección';await assert.rejects(save(edited,revision),/envío liquidado/);
   await as('authenticated',stranger);assert.equal((await db.query('select * from public.ronda_payments')).rows.length,0);await as('authenticated',owner);
  });
  await t.test('anulación libera envíos; los históricos por peso se conservan',async()=>{
   const row=createShipment(s,{clientId:'empresa',zoneId:'caba',date:'2026-12-18'});s.shipments.push(row);const b=createBill(s,{clientId:'empresa',from:'2026-12-18',to:'2026-12-18',createdAt:'2026-12-18T12:00:00Z'});s.bills.push(b);revision=(await save(s,revision)).revision;s.bills[1]=voidBill(b,'Error de período','2026-12-18');revision=(await save(s,revision)).revision;
   s.bills.push(createBill(s,{clientId:'empresa',from:'2026-12-18',to:'2026-12-18',createdAt:'2026-12-18T12:00:00Z'}));revision=(await save(s,revision)).revision;
   s.shipments.push({id:'antiguo',clientId:'empresa',zone:'Zona anterior',date:'2026-12-19',mode:'kg',quantity:1.25,rate:100,total:125,legacy:true});s.bills.push(createBill(s,{clientId:'empresa',from:'2026-12-19',to:'2026-12-19',createdAt:'2026-12-19T12:00:00Z'}));revision=(await save(s,revision)).revision;assert.deepEqual((await load()).state,s);
  });
  await t.test('otra operadora autorizada solo accede a sus propios registros; un correo sin confirmar queda bloqueado',async()=>{
   await db.exec('reset role');await db.exec(`insert into private.ronda_operators values('${stranger}',now());`);
   await as('authenticated',stranger);assert.deepEqual(await load(),{revision:0,state:null});assert.equal((await db.query('select * from public.ronda_settlements')).rows.length,0);await save(initialState(),0);
   await as('authenticated',owner);assert.deepEqual((await load()).state,s);
   await db.exec('reset role');await db.exec(`update auth.users set email_confirmed_at=null where id='${stranger}'`);await as('authenticated',stranger);await assert.rejects(load,/autorizado/);
  });
  await t.test('una colaboradora autorizada comparte el espacio y su revisión, sin acceso a espacios ajenos',async()=>{
   const member='00000000-0000-4000-8000-000000000003';
   await db.exec('reset role');await db.exec(`insert into auth.users values('${member}','colaboradora@example.invalid',now());`);
   await db.exec(await readFile(new URL('./supabase/shared-workspace.sql',import.meta.url),'utf8'));
   const authorize=(await readFile(new URL('./supabase/authorize-shared-user.sql',import.meta.url),'utf8')).replaceAll('OWNER_EMAIL','operadora@example.invalid').replaceAll('MEMBER_EMAIL','colaboradora@example.invalid');
   await db.exec(authorize);await db.exec(authorize); // habilitación repetible
   await as('authenticated',member);assert.deepEqual((await load()).state,s);assert.ok((await db.query('select * from public.ronda_payments')).rows.length>0);await assert.rejects(db.query('update private.ronda_operators set workspace_owner_id=null'),/permission denied/);
   const oldRevision=revision;s.clients[0].phone='5491112345678';revision=(await save(s,revision)).revision;
   await as('authenticated',owner);assert.deepEqual((await load()).state,s);await assert.rejects(save(s,oldRevision),/REVISION_CONFLICT/);
   await db.exec('reset role');await db.exec(`update auth.users set email_confirmed_at=now() where id='${stranger}'`);
   await as('authenticated',stranger);assert.deepEqual((await load()).state,initialState());assert.equal((await db.query('select * from public.ronda_payments')).rows.length,0);
   await db.exec('reset role');await assert.rejects(db.exec(authorize.replaceAll('colaboradora@example.invalid','otro@example.invalid')),/datos propios/);
   await db.exec(`delete from private.ronda_operators where user_id='${member}'`);await as('authenticated',member);await assert.rejects(load,/autorizado/);await assert.rejects(save(s,revision),/autorizado/);assert.equal((await db.query('select * from public.ronda_companies')).rows.length,0);
  });
 }finally{await db.close();}
});
