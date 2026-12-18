export const MIN_WIDGET_SPAN=2,MAX_WIDGET_SPAN=6,MIN_WIDGET_HEIGHT=220,MAX_WIDGET_HEIGHT=820;
const bounded=(n,min,max)=>Math.min(max,Math.max(min,Math.round(n)));
export function widgetSpan(widget){
 const n=widget?.span;
 return typeof n==='number'&&Number.isFinite(n)?bounded(n,MIN_WIDGET_SPAN,MAX_WIDGET_SPAN):widget?.full?6:widget?.wide?3:2;
}
export function widgetHeight(widget){
 const n=widget?.height;
 return typeof n==='number'&&Number.isFinite(n)&&n>0?bounded(n,MIN_WIDGET_HEIGHT,MAX_WIDGET_HEIGHT):null;
}
export function moveWidget(items,id,targetId,after=false){
 if(id===targetId)return items;
 const idx=items.findIndex(x=>x.id===id);
 if(idx<0||!items.some(x=>x.id===targetId))return items;
 const next=items.filter(x=>x.id!==id);
 const target=next.findIndex(x=>x.id===targetId);
 next.splice(target+(after?1:0),0,items[idx]);
 return next.every((x,i)=>x===items[i])?items:next;
}
export function insertWidget(items,widget,anchor=null,after=true){
 if(items.some(x=>x.id===widget.id))return items;
 const idx=anchor==null?-1:items.findIndex(x=>x.id===anchor);
 if(idx<0)return after?[...items,widget]:[widget,...items];
 const at=idx+(after?1:0);
 return [...items.slice(0,at),widget,...items.slice(at)];
}
export function sizeWidget(items,id,span,height){
 return items.map(x=>x.id!==id?x:{...x,span:widgetSpan({...x,span}),height:widgetHeight({height})});
}
