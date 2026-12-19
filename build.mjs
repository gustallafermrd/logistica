import {copyFile, mkdir, rm} from 'node:fs/promises';

const output = new URL('./dist/', import.meta.url);
const files = ['index.html', 'style.css', 'app.js', 'core.js', 'csv-import.js', 'model.js', 'catalog-import.js', 'label-parser.js', 'label-ocr.js', 'billing.js', 'billing-ui.js', 'demo-data.js', 'cloud-client.js', 'public-config.js', 'shipment-list.js', 'receipt-image.js', 'receipt-share.js', 'icons-LICENSE.txt'];
await rm(output, {recursive: true, force: true});
await mkdir(output, {recursive: true});
await Promise.all(files.map(file => copyFile(new URL(file, import.meta.url), new URL(file, output))));
console.log(`Sitio estático generado en dist/ (${files.length} archivos).`);

await mkdir(new URL('vendor/',output),{recursive:true});
await copyFile(new URL('vendor/supabase.js',import.meta.url),new URL('vendor/supabase.js',output));

await copyFile(new URL('vendor/receipt-image.js',import.meta.url),new URL('vendor/receipt-image.js',output));
