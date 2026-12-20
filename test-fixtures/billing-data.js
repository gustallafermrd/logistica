import {initialState,createShipment} from '../model.js';
import {createBill,markBillSent,markBillPaid,shiftDate} from '../billing.js';
export function makeBillingDemo(day){
 const s=initialState();s.demo=true;s.zones[0].communes=['Palermo','Caballito'];s.zones[1].communes=['Olivos'];s.zones[2].communes=['Tigre'];s.zones[3].communes=['Pilar'];
 s.clients=[['lima','Casa Lima','weekly',[1200,1800,2300,2900]],['nube','Nube Textil','fortnightly',[1500,2100,2600,3200]],['sur','Estudio Sur','monthly',[1700,2200,2800,3500]]].map(([id,name,billingCycle,rates])=>({id:'demo-'+id,name:'DEMO · '+name,phone:'',aliases:[],billingCycle,demo:true,rates:Object.fromEntries(s.zones.map((z,i)=>[z.id,rates[i]]))}));
 for(const [ci,c] of s.clients.entries())for(const offset of [28,24,20,17,13,10,7,5,3,1,0])for(let zi=0;zi<4;zi++){if((offset+zi+ci)%3===0)continue;const z=s.zones[zi];s.shipments.push({...createShipment(s,{clientId:c.id,zoneId:z.id,commune:z.communes[0],date:shiftDate(day,-offset),quantity:1+(zi+ci)%3,source:(offset+zi)%2?'other':'mercadolibre',recipient:'Destinatario de ejemplo',address:'Dirección ficticia',reference:`DEMO-${ci+1}-${offset}-${zi+1}`}),demo:true});}
 s.bills=[];
 const add=(client,from,to,status,created)=>{let b=createBill(s,{clientId:client.id,from:shiftDate(day,from),to:shiftDate(day,to),createdAt:shiftDate(day,created)+'T12:00:00Z'});if(status==='sent'||status==='paid')b=markBillSent(b,shiftDate(day,created));if(status==='paid')b=markBillPaid(b,shiftDate(day,created+1),'Transferencia de ejemplo');s.bills.push(b);};
 add(s.clients[0],-30,-22,'paid',-21);add(s.clients[0],-21,-15,'sent',-14);add(s.clients[1],-30,-16,'paid',-15);add(s.clients[1],-15,-1,'pending',0);add(s.clients[2],-30,-16,'paid',-15);
 return s;
}
