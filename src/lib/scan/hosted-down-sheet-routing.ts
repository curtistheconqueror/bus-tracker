/* Explicit opt-in for the single Claude Haiku endpoint OpenRouter lists
   without Safety Retention. Keep legacy model overrides available for rollback. */
const HAIKU_MODEL="anthropic/claude-haiku-5.5";
const HAIKU_SNAPSHOT="anthropic/claude-haiku-5.5-20261007";
const HAIKU_MODE="haiku-5.5-vertex-global";

export function readHostedDownSheetMode(binding:unknown){
 if(binding===HAIKU_MODE)return {kind:"live"} as const;
 if(binding==null||binding===""||binding==="off")return {kind:"off"} as const;
 if(typeof binding==="string"){
  const probe=binding.match(/^probe:([0-9]{13}:[a-f0-9]{64})$/);
  if(probe?.[0]===binding)return {kind:"probe",credential:probe[1]} as const;
 }
 return {kind:"invalid"} as const;
}

export function hostedDownSheetRouting(legacyModel:string,pinned:boolean){
 if(!pinned)return {model:legacyModel};
 return {
  model:HAIKU_MODEL,
  provider:{only:["google-vertex/global"],allow_fallbacks:false,require_parameters:true,data_collection:"deny",zdr:true},
 };
}

export type HostedProviderMetadata={id?:string;model?:string;provider?:string};

export function hostedProviderEvidence(payload:HostedProviderMetadata|null){
 if(payload?.provider!=="Google"||(payload.model!==HAIKU_MODEL&&payload.model!==HAIKU_SNAPSHOT)||
  typeof payload.id!=="string"||!/^gen-[a-zA-Z0-9-]{1,128}$/.test(payload.id))return null;
 return {id:payload.id,model:payload.model,provider:payload.provider};
}

// Report selection before upload parsing. It is independent of upstream status.
export function hostedScanJson(mode:ReturnType<typeof readHostedDownSheetMode>,probe=false){
 const route=probe?"synthetic-probe":mode.kind==="live"?HAIKU_MODE:"legacy";
 return (body:unknown,status=200)=>Response.json(body,{status,headers:{
  "Cache-Control":"no-store","X-FleetStep-Scan-Mode":mode.kind,"X-FleetStep-Scan-Route":route,
 }});
}

export function scanConfidenceSchema(routing:ReturnType<typeof hostedDownSheetRouting>){
 // Claude structured outputs reject numeric bounds. Check them locally.
 return routing.provider
  ? {type:"number",description:"Confidence from 0 to 1, inclusive."}
  : {type:"number",minimum:0,maximum:1};
}
