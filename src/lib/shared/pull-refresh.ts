// A deliberate, one-finger downward pull from the page header. Work in
// CSS pixels, so the threshold doesn't change with device pixel ratio.
export const PULL_REFRESH_THRESHOLD=84;
export const PULL_REFRESH_SLOP=12;
export type PullProgress={kind:"wait"|"pull"|"armed"|"cancel";distance:number};
export function pullProgress(dx:number,dy:number):PullProgress{
 if(!Number.isFinite(dx)||!Number.isFinite(dy)||dy< -PULL_REFRESH_SLOP||
    (Math.abs(dx)>PULL_REFRESH_SLOP&&Math.abs(dx)>Math.max(0,dy)*0.65))return {kind:"cancel",distance:0};
 if(dy<PULL_REFRESH_SLOP)return {kind:"wait",distance:0};
 return {kind:dy>=PULL_REFRESH_THRESHOLD?"armed":"pull",distance:Math.min(64,Math.max(0,dy)*0.65)};
}
export function installedAppMode(win:Pick<Window,"matchMedia">,nav:Navigator&{standalone?:boolean}){
 return nav.standalone===true||win.matchMedia("(display-mode: standalone)").matches;
}
// The whole page must be safe, not just the item touched. In particular a
// stopped draft can be open without an input retaining focus.
const blockedSelector=[
 '[data-refresh-blocked="true"]','[role="dialog"]','[aria-modal="true"]','dialog[open]',
 '.shade','.down-shade','.log-shade','.fixed-shade','.part-prompt-shade','.quick-filter-drawer',
 '.phone-command-sheet','.op-form','.op-account-form','form:not(.locate-command)',
].join(",");
const interactiveSelector='button,a,input,textarea,select,label,summary,[contenteditable]:not([contenteditable="false"]),[role="button"],[role="link"],[tabindex]:not([tabindex="-1"])';
function visible(win:Window,el:Element){
 const style=win.getComputedStyle(el);return el.getClientRects().length>0&&style.visibility!=="hidden"&&style.display!=="none";
}
export function hasRefreshBlocker(win:Window,doc:Document){
 return doc.body.matches(".modal-scroll-locked,.defect-editor-open")||
  Array.from(doc.querySelectorAll(blockedSelector)).some(el=>visible(win,el));
}
export function canPullRefresh(win:Window,doc:Document,header:HTMLElement,path:string){
 return win.location.pathname+win.location.search===path&&header.isConnected&&
  Math.abs(win.scrollY)<=1&&Math.abs(doc.scrollingElement?.scrollTop??0)<=1&&Math.abs(header.parentElement?.scrollTop??0)<=1&&
  (win.visualViewport?.scale??1)<=1.01&&doc.visibilityState==="visible"&&
  win.navigator.onLine!==false&&!hasRefreshBlocker(win,doc)&&
  !doc.activeElement?.matches('input,textarea,select,[contenteditable="true"]');
}
export function pullHeader(target:EventTarget|null):HTMLElement|null{
 // Restrict gesture starts to the real page header, never bus cards, map
 // drag targets, share lists, editors, or nested scroll containers.
 if(!(target instanceof Element)||target.closest(interactiveSelector))return null;
 return target.closest<HTMLElement>("main>header");
}
