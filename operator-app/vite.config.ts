import {defineConfig,type Plugin} from "vite";
import react from "@vitejs/plugin-react";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {readdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
const outDir=fileURLToPath(new URL("./dist",import.meta.url));
// Generate a cache list from the exact static build. No report API, external
// URL or IndexedDB data is cached; new caches replace old shells only after
// successful installation.
function offlineShell():Plugin{
 return {name:"fleetstep-operator-shell",apply:"build",async closeBundle(){
  const assets=(await readdir(join(outDir,"assets"))).sort().map(name=>"/assets/"+name);
  const files=["/","/manifest.webmanifest","/favicon.svg","/apple-touch-icon.png","/icon-192.png","/icon-512.png",...assets];
  const hash=createHash("sha256");for(const file of files){hash.update(file+"\0");hash.update(await readFile(join(outDir,file==="/"?"index.html":file)));}
  const cache="fleetstep-operator-shell-"+hash.digest("hex").slice(0,16);
  const worker=`const CACHE=${JSON.stringify(cache)},FILES=${JSON.stringify(files)};
self.addEventListener("install",event=>event.waitUntil((async()=>{const c=await caches.open(CACHE);await c.addAll(FILES);await self.skipWaiting()})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith("fleetstep-operator-shell-")&&name!==CACHE)await caches.delete(name);await self.clients.claim()})()));
self.addEventListener("fetch",event=>{const req=event.request,url=new URL(req.url);if(req.method!=="GET"||url.origin!==self.location.origin)return;if(req.mode==="navigate"&&(url.pathname==="/"||url.pathname==="/index.html")){event.respondWith(fetch(req).catch(()=>caches.open(CACHE).then(c=>c.match("/"))));return;}if(FILES.includes(url.pathname)&&!url.search)event.respondWith(caches.open(CACHE).then(async c=>(await c.match(req))||fetch(req)));});
`;
  await writeFile(join(outDir,"sw.js"),worker);
 }};
}
export default defineConfig({
 root:fileURLToPath(new URL(".",import.meta.url)),
 plugins:[react(),offlineShell()],
 resolve:{alias:{"@":fileURLToPath(new URL("..",import.meta.url))}},
 build:{outDir,emptyOutDir:true},
});
