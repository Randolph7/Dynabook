// SVG hit testing stays in the viewBox, even with Safari letterboxing.
export function gesture(svg,{begin,move,finish,cancel}){
  let id=null,penSeen=false;
  function position(e){
    const point=svg.createSVGPoint();
    point.x=e.clientX; point.y=e.clientY;
    return point.matrixTransform(svg.getScreenCTM().inverse());
  }
  svg.classList.add("interactive");
  svg.onpointerdown=e=>{
    if(e.pointerType==="pen")penSeen=true;
    if(id!==null||e.button!==0||(penSeen&&e.pointerType==="touch"))return;
    e.preventDefault();
    const p=position(e);
    if(begin(p,e)===false)return;
    id=e.pointerId;svg.setPointerCapture(id);
    move?.(p);
  };
  svg.onpointermove=e=>{if(e.pointerId===id)move?.(position(e))};
  svg.onpointerup=svg.onpointercancel=svg.onlostpointercapture=e=>{
    if(e.pointerId!==id)return;
    id=null;
    if(e.type==="pointerup")finish(position(e));
    else cancel?.();
  };
}
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
