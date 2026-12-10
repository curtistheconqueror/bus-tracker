/* Explicit opt-in for the single Claude Haiku endpoint OpenRouter lists
   without Safety Retention. Keep legacy model overrides available for rollback. */
const HAIKU_MODEL="anthropic/claude-haiku-5.5";
const HAIKU_SNAPSHOT="anthropic/claude-haiku-5.5-20261007";

export function hostedDownSheetRouting(runtimeEnv:Record<string,string|undefined>,legacyModel:string,probe=false){
 if(!probe&&(runtimeEnv.HOSTED_DOWN_SHEET_PROBE!==undefined||runtimeEnv.HOSTED_DOWN_SHEET_ROUTE!=="haiku-5.5-vertex-global"))return {model:legacyModel};
 return {
  model:HAIKU_MODEL,
  provider:{only:["google-vertex/global"],allow_fallbacks:false,require_parameters:true,data_collection:"deny",zdr:true},
 };
}

export function probeProviderEvidence(payload:{id?:string;model?:string;provider?:string}){
 if(payload.provider!=="Google"||(payload.model!==HAIKU_MODEL&&payload.model!==HAIKU_SNAPSHOT)||
  typeof payload.id!=="string"||!/^gen-[a-zA-Z0-9-]{1,128}$/.test(payload.id))return null;
 return {id:payload.id,model:payload.model,provider:payload.provider};
}

export function scanConfidenceSchema(routing:ReturnType<typeof hostedDownSheetRouting>){
 // Claude structured outputs reject numeric bounds. Check them locally.
 return routing.provider
  ? {type:"number",description:"Confidence from 0 to 1, inclusive."}
  : {type:"number",minimum:0,maximum:1};
}
