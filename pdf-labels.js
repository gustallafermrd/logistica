import {maxLabelBatch} from './upload-files.js';
export async function* pdfLabels(file,remaining=maxLabelBatch){
 const P=await import('./vendor/pdf.js');P.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.mjs',import.meta.url).href;
 const root=new URL('./vendor/pdf-assets/',import.meta.url).href;
 const task=P.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,cMapUrl:root+'cmaps/',cMapPacked:true,standardFontDataUrl:root+'standard_fonts/',wasmUrl:root+'wasm/'});
 try{
  const pdf=await task.promise;if(pdf.numPages>remaining)throw Error(`El PDF tiene ${pdf.numPages} páginas. Hasta ${maxLabelBatch} etiquetas entre todos los archivos.`);
  for(let n=1;n<=pdf.numPages;n++){
   const page=await pdf.getPage(n),base=page.getViewport({scale:1}),viewport=page.getViewport({scale:Math.min(3,2200/Math.max(base.width,base.height))}),canvas=document.createElement('canvas');canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
   await page.render({canvasContext:canvas.getContext('2d'),viewport}).promise;
   const content=await page.getTextContent();let text='';for(const item of content.items)if('str'in item)text+=item.str+(item.hasEOL?'\n':' ');
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=1;page.cleanup();if(!blob)throw Error('No se pudo leer la página '+n);
   yield {blob,text,page:n,totalPages:pdf.numPages};
  }
 }catch(error){if(error?.name==='PasswordException')throw Error('El PDF tiene contraseña. Subí una copia sin contraseña.');throw error}
 finally{await task.destroy().catch(()=>{})}
}
