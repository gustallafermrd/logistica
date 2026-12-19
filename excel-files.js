import {shipmentHeaders} from './shipment-import.js';
export async function readShipmentExcel(file,library){
 const X=library||await import('./vendor/excel.js');const book=X.read(await file.arrayBuffer(),{type:'array',sheetRows:5003});if(book.SheetNames.length!==1)throw Error('Usá un Excel con una sola hoja de envíos.');
 const rows=X.utils.sheet_to_json(book.Sheets[book.SheetNames[0]],{header:1,defval:'',raw:true});if(!rows.length)return rows;
 const col=rows[0].findIndex(h=>String(h).toLowerCase().trim()==='fecha');
 if(col>=0)for(const row of rows.slice(1))if(typeof row[col]==='number'){const d=X.SSF.parse_date_code(row[col],{date1904:!!book.Workbook?.WBProps?.date1904});if(d)row[col]=`${d.y}-${String(d.m).padStart(2,'0')}-${String(d.d).padStart(2,'0')}`}
 return rows;
}
export async function shipmentExcelTemplate(){const X=await import('./vendor/excel.js'),book=X.utils.book_new();X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([shipmentHeaders,['Nombre de la empresa','2026-12-19','CABA','Palermo','Cliente de ejemplo','Calle 123','Pedido 001',1,'No']]),'Envios');return X.write(book,{type:'array',bookType:'xlsx'});}
