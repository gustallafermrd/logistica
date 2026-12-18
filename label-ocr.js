import {recognitionScore} from './label-parser.js';
function canvas(w,h){const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;}
function paperBounds(source){
 const scale=Math.min(1,320/Math.max(source.width,source.height)),small=canvas(source.width*scale,source.height*scale),ctx=small.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0,small.width,small.height);
 const {data}=ctx.getImageData(0,0,small.width,small.height),w=small.width,h=small.height,mask=new Uint8Array(w*h),queue=new Int32Array(w*h);let best=null;
 for(let i=0;i<mask.length;i++){const r=data[i*4],g=data[i*4+1],b=data[i*4+2];mask[i]=Math.min(r,g,b)>140&&Math.max(r,g,b)-Math.min(r,g,b)<48?1:0;}
 for(let start=0;start<mask.length;start++)if(mask[start]){
  let head=0,tail=1,minX=w,minY=h,maxX=0,maxY=0;queue[0]=start;mask[start]=0;
  while(head<tail){const i=queue[head++],x=i%w,y=Math.floor(i/w);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);for(const n of [x?i-1:-1,x<w-1?i+1:-1,y?i-w:-1,y<h-1?i+w:-1])if(n>=0&&mask[n]){mask[n]=0;queue[tail++]=n}}
  if(!best||tail>best.size)best={size:tail,minX,minY,maxX,maxY};
 }
 if(!best||best.size<w*h*.1)return {x:0,y:0,width:source.width,height:source.height};
 const pad=12,x=Math.max(0,best.minX-pad),y=Math.max(0,best.minY-pad),right=Math.min(w,best.maxX+pad),bottom=Math.min(h,best.maxY+pad);
 if(right-x<w*.25||bottom-y<h*.25)return {x:0,y:0,width:source.width,height:source.height};
 return {x:x/scale,y:y/scale,width:(right-x)/scale,height:(bottom-y)/scale};
}
function prepare(source,rect,angle,maxSize=1900,binary=false){
 const rad=angle*Math.PI/180,co=Math.abs(Math.cos(rad)),si=Math.abs(Math.sin(rad)),scale=Math.min(2,maxSize/Math.max(rect.width,rect.height)),w=rect.width*scale,h=rect.height*scale;
 const c=canvas(w*co+h*si+40,w*si+h*co+40),ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.translate(c.width/2,c.height/2);ctx.rotate(rad);ctx.drawImage(source,rect.x,rect.y,rect.width,rect.height,-w/2,-h/2,w,h);
 const image=ctx.getImageData(0,0,c.width,c.height),d=image.data,gray=new Uint8Array(c.width*c.height),hist=new Uint32Array(256);
 for(let i=0;i<gray.length;i++){gray[i]=Math.round(d[i*4]*.299+d[i*4+1]*.587+d[i*4+2]*.114);hist[gray[i]]++;}
 let sum=0,lo=0,hi=255;for(let i=0;i<256;i++){sum+=hist[i];if(sum>gray.length*.02){lo=i;break}}sum=0;for(let i=255;i>=0;i--){sum+=hist[i];if(sum>gray.length*.02){hi=i;break}}
 let integral;if(binary){const stride=c.width+1;integral=new Float64Array(stride*(c.height+1));for(let y=0;y<c.height;y++){let row=0;for(let x=0;x<c.width;x++){row+=gray[y*c.width+x];integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+row}}}
 for(let i=0;i<gray.length;i++){
  let v;if(binary){const x=i%c.width,y=Math.floor(i/c.width),x0=Math.max(0,x-25),x1=Math.min(c.width,x+26),y0=Math.max(0,y-25),y1=Math.min(c.height,y+26),s=c.width+1,avg=(integral[y1*s+x1]-integral[y0*s+x1]-integral[y1*s+x0]+integral[y0*s+x0])/((x1-x0)*(y1-y0));v=gray[i]<avg-12?0:255;}
  else v=Math.max(0,Math.min(255,(gray[i]-lo)*255/Math.max(50,hi-lo)));
  d[i*4]=d[i*4+1]=d[i*4+2]=v;
 }
 ctx.putImageData(image,0,0);return c;
}
export async function recognizeLabel(worker,file,state,onProgress=()=>{}){
 const bitmap=await createImageBitmap(file);let best=null;const readings=[];
 try{
  const rect=paperBounds(bitmap);
  const run=async(angle,psm,binary=false,max=1900,bounds=rect)=>{
   onProgress(`Probando orientación ${angle}°${binary?' y contraste adaptativo':''}…`);
   await worker.setParameters({tessedit_pageseg_mode:String(psm),preserve_interword_spaces:'1',user_defined_dpi:'300'});
   const input=prepare(bitmap,bounds,angle,max,binary),{data}=await worker.recognize(input,{}, {text:true,blocks:false,hocr:false,tsv:false});
   const score=recognitionScore(data,state),reading={text:data.text,confidence:data.confidence,score,angle,psm};readings.push(reading);if(!best||score>best.score)best=reading;input.width=input.height=1;
  };
  for(const angle of [0,90,180,270]){await run(angle,11,false,1800);await run(angle,6,false,1800);}
  const angle=best.angle;const full={x:0,y:0,width:bitmap.width,height:bitmap.height};
  await run(angle,3,false,2400,full);
  await run(angle,11,false,2400,full);
  await run(angle,6,true,2400,full);
  await run(angle,11,false,2200);
  await run(angle,6,true,2200);
  if(best.score<140){await run(angle-12,3,false,2200);await run(angle+12,3,false,2200);}
  return {...best,readings};
 }finally{bitmap.close()}
}
