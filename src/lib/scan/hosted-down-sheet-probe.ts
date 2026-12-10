export const PROBE_HEADER="X-FleetStep-Scan-Probe";
const fixtureHashes=[
 "d02b5d3a35a78e03d7169a802eb52ab4e3a21cac4d8562d1ce2ab3c46ec70e74",
 "61a0553779eb0b2d0190690293829031d11ca79fac66a85f592d5ac455889b57",
];
const fixtureSize=176012;

async function sha256(bytes:ArrayBuffer|Uint8Array<ArrayBuffer>){
 const digest=await crypto.subtle.digest("SHA-256",bytes);
 return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
}

export async function authorizedProbe(config:string|undefined,token:string){
 const parsed=config?.match(/^([0-9]{13}):([a-f0-9]{64})$/);
 const now=Date.now();
 if(!parsed||!(/^[a-f0-9]{64}$/).test(token)||Number(parsed[1])<=now||Number(parsed[1])>now+3600000)return false;
 const digest=await sha256(new TextEncoder().encode(token));
 let difference=0;
 for(let index=0;index<digest.length;index++)difference|=digest.charCodeAt(index)^parsed[2].charCodeAt(index);
 return difference===0;
}

export async function readProbeFixtures(form:FormData){
 const parts=[...form.entries()];
 if(parts.length!==fixtureHashes.length||parts.some(([field,file])=>field!=="photos"||!(file instanceof File)||
  file.type!=="image/png"||file.size!==fixtureSize))return null;
 const buffers=await Promise.all(parts.map(([,file])=>(file as File).arrayBuffer()));
 const hashes=await Promise.all(buffers.map(sha256));
 return hashes.every((hash,index)=>hash===fixtureHashes[index])?buffers:null;
}
