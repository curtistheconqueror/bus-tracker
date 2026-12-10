/* Explicit opt-in for the single Claude Haiku endpoint OpenRouter lists
   without Safety Retention. Keep legacy model overrides available for rollback. */
const HAIKU_MODEL="anthropic/claude-haiku-5.5";

export function hostedDownSheetRouting(runtimeEnv:Record<string,string|undefined>,legacyModel:string){
 if(runtimeEnv.HOSTED_DOWN_SHEET_ROUTE!=="haiku-5.5-vertex-global")return {model:legacyModel};
 return {
  model:HAIKU_MODEL,
  provider:{only:["google-vertex/global"],allow_fallbacks:false,require_parameters:true,data_collection:"deny",zdr:true},
 };
}

export function scanConfidenceSchema(routing:ReturnType<typeof hostedDownSheetRouting>){
 // Claude structured outputs reject numeric bounds. Check them locally.
 return routing.provider
  ? {type:"number",description:"Confidence from 0 to 1, inclusive."}
  : {type:"number",minimum:0,maximum:1};
}
