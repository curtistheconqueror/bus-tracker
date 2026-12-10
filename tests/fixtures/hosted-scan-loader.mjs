export function resolve(specifier,context,next){
 if(specifier==="cloudflare:workers"){
  return {url:"data:text/javascript,export const env=globalThis[Symbol.for('fleetstep.test.scan.env')]",shortCircuit:true};
 }
 if(specifier.startsWith("@/"))return next(new URL("../../"+specifier.slice(2)+".ts",import.meta.url).href,context);
 return next(specifier,context);
}
