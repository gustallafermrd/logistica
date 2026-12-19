import {build} from 'esbuild';
await build({stdin:{contents:"export {createClient} from '@supabase/supabase-js';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,outfile:'vendor/supabase.js'});

await build({stdin:{contents:"export {toBlob} from 'html-to-image';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,outfile:'vendor/receipt-image.js'});

await build({stdin:{contents:"export {read,write,utils,SSF} from 'xlsx';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,outfile:'vendor/excel.js'});
await build({stdin:{contents:"export {getDocument,GlobalWorkerOptions} from 'pdfjs-dist/build/pdf.mjs';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,outfile:'vendor/pdf.js'});
const {copyFile,cp,mkdir}=await import('node:fs/promises');
await copyFile('node_modules/pdfjs-dist/build/pdf.worker.mjs','vendor/pdf.worker.mjs');
await mkdir('vendor/pdf-assets',{recursive:true});
for(const folder of ['cmaps','standard_fonts','wasm'])await cp('node_modules/pdfjs-dist/'+folder,'vendor/pdf-assets/'+folder,{recursive:true});
await copyFile('node_modules/pdfjs-dist/LICENSE','vendor/pdf-assets/LICENSE');
await copyFile('node_modules/xlsx/LICENSE','vendor/excel-LICENSE');
