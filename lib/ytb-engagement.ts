/** Displayed totals are a stored simulation; loading a page never creates new engagement. */
export function commentTotal(item:{id:string;commentCount?:number;comments:unknown[];likes?:number;views?:number}){
 if(Number.isFinite(item.commentCount)&&item.commentCount!>=0)return Math.max(item.comments.length,Math.floor(item.commentCount!));
 let hash=0;for(const c of item.id)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
 const popularity=Math.max(0,item.likes??(item.views||0)*.06);
 return Math.max(5,item.comments.length,Math.round(popularity*(.025+(hash%100)/1000)));
}
export function generatedViews(value:unknown,subscribers:number,random=Math.random){
 if(value!==null&&value!==undefined&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=0)return Math.min(1e11,Math.floor(Number(value)));
 return Math.max(1,Math.round(Math.max(30,subscribers)*(.08+random()*2.2)*(random()<.04?12:1)));
}
