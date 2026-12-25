import fs from 'node:fs';
const root=new URL('../',import.meta.url),out=new URL('dist/worker-assets/',root);
fs.mkdirSync(new URL('src/',out),{recursive:true});
for(const n of ['index.html','style.css','ui.mjs'])fs.copyFileSync(new URL('public/'+n,root),new URL(n,out));
for(const n of ['engine.mjs','demo.mjs','voice.mjs'])fs.copyFileSync(new URL('src/'+n,root),new URL('src/'+n,out));
