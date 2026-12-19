export const shipmentPageSize=100;
// El orden original también representa el orden de carga; el último gana en fechas iguales.
export function newestShipments(rows){return rows.map((row,index)=>({row,index})).sort((a,b)=>b.row.date.localeCompare(a.row.date)||b.index-a.index).map(({row})=>row);}
export function shipmentPage(rows,requestedPage=1){
 const ordered=newestShipments(rows),total=ordered.length,pages=Math.max(1,Math.ceil(total/shipmentPageSize));
 const page=Math.min(pages,Math.max(1,Math.floor(Number(requestedPage))||1)),offset=(page-1)*shipmentPageSize;
 return {rows:ordered.slice(offset,offset+shipmentPageSize),page,pages,total,start:total?offset+1:0,end:Math.min(offset+shipmentPageSize,total)};
}
