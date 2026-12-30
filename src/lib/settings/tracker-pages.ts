/* The five pages, written down once. Data only - no JSX - so the test runner
   and any page can import it. The rendering lives in tracker-nav.tsx.

   Five copies of this list drifted: the Facility Map called itself FLEET
   TRACKER in its own nav while every other page called it FACILITY MAP, and
   adding a page was five edits, each a chance to get the order or a label
   wrong on one screen and not the others. */

export type TrackerPage={href:string;label:string};

export const TRACKER_PAGES:readonly TrackerPage[]=[
 {href:"/",label:"FACILITY MAP"},
 {href:"/down-sheet",label:"DOWN SHEET"},
 {href:"/defect-log",label:"DEFECT LOG"},
 {href:"/fixed-repairs",label:"FIXED REPAIRS"},
 {href:"/parts",label:"PARTS"},
 {href:"/lists",label:"FLEET CAMPAIGNS"},
 /* The two surfaces that are about PEOPLE AND PLACES rather than about buses,
    added the night Curtis slipped on oil in the shop.

    They sit here rather than inside the Defect Log because a defect is
    attached to a fleet number and these are not: the oil was on the floor,
    it belonged to no bus, and filing it against one would have buried a
    safety record in a maintenance history. Curtis: "you're right it doesn't
    belong in defect".

    SHOP TALK is deliberately next to INCIDENTS, because it is the cheap
    version of one — a hazard posted and cleared is an incident that never
    had to be filed. */
 {href:"/incidents",label:"INCIDENTS"},
 {href:"/shop-talk",label:"SHOP TALK"},
 /* The gear is a page now. Every settings panel in the app lives behind it,
    so the per-page gear buttons are gone. */
 {href:"/settings",label:"⚙ SETTINGS"},
];

/* The same list minus the page you are on, with whatever counts that page can
   supply. The Facility Map's desktop menu is "the other surfaces, behind one
   button", and the reason to glance at it is to see what is waiting elsewhere. */
export function otherPages(counts:Partial<Record<string,number>>,current="/"){
 return TRACKER_PAGES.filter(page=>page.href!==current)
  .map(page=>({href:page.href,label:page.label,count:counts[page.href]}));
}
