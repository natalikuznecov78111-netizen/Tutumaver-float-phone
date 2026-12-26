/** A refresh gesture must begin at the top; it never re-arms mid-swipe. */
export const PULL_REFRESH_THRESHOLD = 56;
export function createPullRefreshGesture(){
 let start:{x:number;y:number}|null=null,distance=0;
 return {
  begin(x:number,y:number,eligible:boolean){start=eligible?{x,y}:null;distance=0;},
  move(x:number,y:number){
   if(!start)return 0;
   const dx=x-start.x,dy=y-start.y;
   if(dy < -8 || Math.abs(dx)>Math.max(8,Math.abs(dy))){start=null;distance=0;return 0;}
   distance=Math.min(92,Math.max(0,dy-8));return distance;
  },
  release(){const fire=!!start&&distance>=PULL_REFRESH_THRESHOLD;start=null;distance=0;return fire;},
  cancel(){start=null;distance=0;},
 };
}
