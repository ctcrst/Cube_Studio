import { build } from 'esbuild';
import {readFile,writeFile} from 'node:fs/promises';

const pack=async(entry,define={})=>(await build({
  entryPoints:[entry], bundle:true, format:'iife', target:['safari16','chrome110'],
  platform:'browser', minify:true, legalComments:'none', write:false,define
})).outputFiles[0].text;
const worker=await pack('src/solver-worker.js');
const voice=await readFile('src/scan-voice.mp3','base64');
const js=await pack('src/app.js',{SOLVER_SOURCE:JSON.stringify(worker),SCAN_VOICE:JSON.stringify(voice)});
const css=await pack('src/style.css');
const html=await readFile('src/shell.html','utf8');
const notices=await Promise.all(['three','lucide','cubejs'].map(async n=>`${n}\n${await readFile(`node_modules/${n}/LICENSE`,'utf8')}`));
notices.unshift(`Cube Studio\n${await readFile('LICENSE','utf8')}`);
const output=html.replace('/*STYLE*/',()=>css).replace('/*SCRIPT*/',()=>js.replace(/<\/script/gi,'<\\/script'))
  .replace('<!--NOTICES-->',()=>`<!--\n${notices.join('\n\n')}\n-->`);
if(/<script[^>]+\bsrc=|<link[^>]+rel="stylesheet"|@import\s/i.test(output)) throw Error('Expected an offline bundle');
// index.html is the frozen original edition. Never replace it on a rebuild.
await writeFile('direct.html',output);
console.log(`direct.html · ${Buffer.byteLength(output).toLocaleString('en')} bytes · inline CSS, JS, worker, speech & licenses`);
