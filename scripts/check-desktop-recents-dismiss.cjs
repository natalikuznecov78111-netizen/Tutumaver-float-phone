const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),{JSDOM}=require('jsdom');
const dom=new JSDOM('<div id="root"></div>',{url:'https://recents-test.invalid'});
for(const key of ['window','document','HTMLElement','Element','Node'])global[key]=dom.window[key];
global.IS_REACT_ACT_ENVIRONMENT=true;global.ResizeObserver=class{observe(){}disconnect(){}};
window.matchMedia=()=>({matches:false});
HTMLElement.prototype.setPointerCapture=function(){};
Object.defineProperty(HTMLElement.prototype,'offsetWidth',{get:()=>400});
Object.defineProperty(HTMLElement.prototype,'offsetHeight',{get(){return this.classList.contains('desktop-recents')?800:450;}});
Object.defineProperty(HTMLElement.prototype,'clientWidth',{get:()=>300});
HTMLElement.prototype.getBoundingClientRect=function(){return {left:0,top:100,width:400,height:this.offsetHeight,right:400,bottom:100+this.offsetHeight};};
const React=require('react'),{createRoot}=require('react-dom/client');
const code=ts.transpileModule(fs.readFileSync('components/desktop-recents.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
const m={exports:{}};new Function('require','module','exports',code)(require,m,m.exports);const {DesktopRecents}=m.exports;
let removed=[],opened=0;
function preview(){const node=document.createElement('div');node.setAttribute('data-recent-frozen','');node.style.setProperty('visibility','visible','important');const child=document.createElement('div');child.textContent='页面底部内容';child.style.setProperty('visibility','visible','important');node.append(child);return {node,width:400,height:600,scrolls:[]};}
function Harness(){const [apps,setApps]=React.useState([{id:'theme',preview:preview()}]),[shown,setShown]=React.useState(true);return shown?React.createElement(DesktopRecents,{apps,label:()=> '主题',renderIcon:()=> '图标',onOpen:()=>opened++,onClose(){},onRemove:id=>{removed.push(id);setApps(a=>a.filter(x=>x.id!==id));},onClear:()=>{setApps([]);setShown(false);}}):null;}
const root=createRoot(document.getElementById('root'));
const event=(el,type,x,y)=>React.act(()=>el.dispatchEvent(new window.MouseEvent(type,{bubbles:true,button:0,clientX:x,clientY:y})));
async function settle(){await React.act(async()=>new Promise(r=>setTimeout(r,270)));}
(async()=>{try{
 React.act(()=>root.render(React.createElement(Harness)));
 let shot=document.querySelector('.recent-shot');event(shot,'pointerdown',200,300);event(shot,'pointermove',200,270);
 let original=document.querySelector('.recent-strip .recent-card'),ghost=document.querySelector('.recent-drag-ghost');
 assert.equal(original.style.opacity,'0');assert.equal(original.style.animation,'none');assert.equal(original.style.pointerEvents,'none');
 assert.equal(original.querySelector('[data-recent-frozen]').style.visibility,'visible','frozen descendants reproduce original regression');
 assert(ghost.querySelector('.recent-title'));assert(ghost.querySelector('.recent-shot'),'whole card, including title and preview, moves together');
 event(shot,'pointerup',200,270);await settle();assert(!document.querySelector('.recent-drag-ghost'));assert.equal(removed.length,0);assert.equal(original.style.opacity,'');
 event(shot,'pointerdown',200,300);event(shot,'pointermove',260,298);event(shot,'pointerup',260,298);assert(!document.querySelector('.recent-drag-ghost'));assert.equal(removed.length,0);assert.equal(opened,0);
 event(shot,'pointerdown',200,300);event(shot,'pointermove',200,180);event(shot,'pointerup',200,180);assert(document.querySelector('.recent-drag-ghost').style.transform.includes('-1000px'));await settle();assert.deepEqual(removed,['theme']);assert.equal(document.querySelectorAll('.recent-card').length,0);assert.equal(document.querySelectorAll('.recent-drag-ghost').length,0);
 console.log('PASS desktop recents: frozen visible descendants hidden as a whole; entire card ghost slides; short swipe restores; horizontal swipe preserves; completed dismiss removes original and copy.');
 }finally{React.act(()=>root.unmount());dom.window.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
