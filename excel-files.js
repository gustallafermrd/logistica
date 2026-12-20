import {shipmentHeaders} from './shipment-import.js';
import {dailyShipmentBreakdown,summarizeShipments,formatDate,billStatuses} from './billing.js';
export async function readShipmentExcel(file,library){
 const X=library||await import('./vendor/excel.js');const book=X.read(await file.arrayBuffer(),{type:'array',sheetRows:5003});if(book.SheetNames.length!==1)throw Error('Usá un Excel con una sola hoja de envíos.');
 const rows=X.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,defval:'',raw:true});if(!rows.length)return rows;
 const col=rows[0].findIndex(h=>String(h).toLowerCase().trim()==='fecha');
 if(col>=0)for(const row of rows.slice(1))if(typeof row[col]==='number'){const d=X.SSF.parse_date_code(row[col],{date1904:!!book.Workbook?.WBProps?.date1904});if(d)row[col]=`${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`}
 return rows;
}
export async function shipmentExcelTemplate(){const X=await import('./vendor/excel.js'),book=X.utils.book_new();X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([shipmentHeaders,['Nombre de la empresa','2026-12-19','CABA','Palermo','Cliente de ejemplo','Calle 123','Pedido 001',1,'No']]),'Envios');return X.write(book,{type:'array',bookType:'xlsx'});}

export async function dailyBillExcel(bill,library){
 const X=library||await import('./vendor/excel.js'),days=dailyShipmentBreakdown(bill.items),summary=summarizeShipments(bill.items);
 const rows=[[bill.clientName],[`Período: ${formatDate(bill.from)} al ${formatDate(bill.to)}`],[`Estado: ${billStatuses[bill.status]}`],[],['Fecha','Zona','Paquetes','Tarifa empresa','Tipo de paquete','Subtotal']];
 const merges=[0,1,2].map(r=>({s:{r,c:0},e:{r,c:5}})),dayTotals=[],dateRows=[];
 for(const day of days){
  const dayStart=rows.length;
  for(const group of day.groups){
   const start=rows.length;
   group.lines.forEach((line,index)=>{
    rows.push([index===0?Date.parse(day.date+'T00:00:00Z')/86400000+25569:null,line.zone,line.packages,line.rate,index===0?(group.source==='other'?'Particular':group.source==='mercadolibre'?'Mercado Libre':'Sin clasificar'):null,line.total]);
   });
   dateRows.push(start);
   if(rows.length-start>1)for(const c of [0,4])merges.push({s:{r:start,c},e:{r:rows.length-1,c}});
  }
  const end=rows.length;
  rows.push([`TOTAL DEL DÍA · ${formatDate(day.date)}`,null,{t:'n',f:`SUM(C${dayStart+1}:C${end})`,v:day.packages},null,null,{t:'n',f:`SUM(F${dayStart+1}:F${end})`,v:day.total}]);
  merges.push({s:{r:end,c:0},e:{r:end,c:1}},{s:{r:end,c:3},e:{r:end,c:4}});dayTotals.push(end+1);
 }
 const last=rows.length;
 rows.push(['TOTAL DEL PERÍODO',null,{t:'n',f:dayTotals.length?`SUM(${dayTotals.map(r=>'C'+r).join(',')})`:'0',v:summary.packages},null,null,{t:'n',f:dayTotals.length?`SUM(${dayTotals.map(r=>'F'+r).join(',')})`:'0',v:summary.total}]);
 merges.push({s:{r:last,c:0},e:{r:last,c:1}},{s:{r:last,c:3},e:{r:last,c:4}});
 const sheet=X.utils.aoa_to_sheet(rows,{cellDates:false,dateNF:'dd/mm/yyyy'});
 sheet['!merges']=merges;sheet['!cols']=[{wch:30},{wch:18},{wch:12},{wch:20},{wch:23},{wch:22}];sheet['!rows']=rows.map((_,r)=>({hpt:r===0?26:r===4?25:22}));
 for(const r of dateRows)sheet[X.utils.encode_cell({r,c:0})].z='dd/mm/yyyy';
 for(let r=5;r<rows.length;r++)for(const c of [3,5]){const cell=sheet[X.utils.encode_cell({r,c})];if(cell?.t==='n')cell.z='"$" #,##0.00';}
 const book=X.utils.book_new();X.utils.book_append_sheet(book,sheet,'Desglose diario');
 return X.write(book,{type:'array',bookType:'xlsx'});
}
