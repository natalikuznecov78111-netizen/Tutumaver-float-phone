import type {MouseEvent,KeyboardEvent} from 'react';
/** Title translation, channel navigation and menus keep their own gestures. */
export function openYtbCard(e:MouseEvent<HTMLElement>,open:()=>void){
 const target=e.target as HTMLElement;
 if(target.closest('button,a,input,textarea,select,[data-card-stop]'))return;
 open();
}
export function keyYtbCard(e:KeyboardEvent<HTMLElement>,open:()=>void){
 if(e.target===e.currentTarget&&(e.key==='Enter'||e.key===' ')){e.preventDefault();open();}
}
