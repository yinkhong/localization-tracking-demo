import {readFile,writeFile} from 'node:fs/promises';
// Preserve the standalone homepage and independently built demo subdirectories.
const root=new URL('../',import.meta.url);
const dist=new URL('dist/',root);
let html=await readFile(new URL('index.html',dist),'utf8');
async function inline(expr,wrap){
 const match=html.match(expr);
 if(!match)throw new Error('Expected one Vite asset reference.');
 const asset=await readFile(new URL(match[1],dist),'utf8');
 html=html.replace(match[0],()=>wrap(asset));
}
await inline(/<script type="module"(?: crossorigin)? src="\.\/(assets\/[^"]+)"><\/script>/u,asset=>'<script type="module">'+asset.replace(/<\/script/ig,'<\\/script')+'</script>');
await inline(/<link rel="stylesheet"(?: crossorigin)? href="\.\/(assets\/[^"]+)">/u,asset=>'<style>'+asset+'</style>');
const iconLicense=(await readFile(new URL('src/icons.jsx',root),'utf8')).match(/MIT License[\s\S]*?OTHER DEALINGS IN THE SOFTWARE\./i)?.[0];
const previous=await readFile(new URL('docs/index.html',root),'utf8');
const oldNotice=previous.match(/<!-- Hairline Icons[\s\S]*?-->/u)?.[0];
if(oldNotice)html=html.replace('<head>','<head>\n'+oldNotice+'\n');
else if(iconLicense)html=html.replace('<head>','<head>\n<!-- Hairline Icons\n'+iconLicense+'\n-->\n');
await writeFile(new URL('docs/index.html',root),html);
