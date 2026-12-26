// Component event tests; these do not replace device/browser layout and font checks.
const fs=require('node:fs'),ts=require('typescript'),vm=require('node:vm'),assert=require('node:assert/strict');
let cursor=0,slots=[],config={enabled:true,pinHash:'pin',pinLength:4},entered=0;
const react={useState(v){const i=cursor++;if(!(i in slots))slots[i]=typeof v==='function'?v():v;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v;}];},useRef(v){const i=cursor++;return slots[i]||(slots[i]={current:v});},useEffect(){}};
const exportsForTest={};
const mocks={react,'react/jsx-runtime':{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},
  '@/lib/phone-lock':{loadPhoneLock:()=>config,hashPhonePin:async()=>''},'./phone-lock.css':{},
  './phone-lock-clock':{PhoneLockClock:'clock'},'@/components/music/lock-music-player':{LockMusicPlayer:'music'},
  'lucide-react':{Flashlight:'flashlight',Camera:'camera'},'@/lib/back-navigation':{useAppBack(){}}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/phone-lock-screen.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText,{exports:exportsForTest,require:id=>mocks[id]});
let tree;
const render=()=>{cursor=0;tree=exportsForTest.PhoneLockScreen({ready:true,onEnter:()=>entered++});};
const nodes=n=>!n||typeof n!=='object'?[]:[n,...[n.props?.children].flat(Infinity).flatMap(nodes)];
const has=t=>nodes(tree).some(n=>n.type===t);
const cls=t=>nodes(tree).find(n=>n.props?.className===t);
const event=(x,y,range=false)=>({clientX:x,clientY:y,target:{closest:()=>range?{}:null},preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}});
render();assert(has('clock')&&has('music'));assert(cls('phone-lock-shortcuts'));
tree.props.onPointerDownCapture(event(30,300,true));tree.props.onPointerUpCapture(event(180,200));render();assert(has('clock'),'Range drag must not unlock');
tree.props.onPointerDownCapture(event(30,300));tree.props.onPointerUpCapture(event(180,290));render();assert(has('clock'),'Horizontal gestures must not unlock');
tree.props.onPointerDownCapture(event(30,300));tree.props.onPointerUpCapture(event(35,150));
const click=event(35,150);tree.props.onClickCapture(click);assert(click.prevented&&click.stopped,'Swipe from controls must suppress follow-up click');
render();assert.equal(tree.props['data-stage'],'pin');assert(!has('clock')&&!has('music'));assert(!cls('phone-lock-shortcuts'));
assert.equal(cls('phone-lock-dots').props.children.length,4);
assert(!nodes(tree).some(n=>n.type==='button'&&n.props.children==='删除'));
const keys=cls('phone-lock-keys').props.children;assert.equal(keys.length,10);
keys[0].props.onClick();render();assert(nodes(tree).some(n=>n.type==='button'&&n.props.children==='删除'));
nodes(tree).find(n=>n.type==='button'&&n.props.children==='取消').props.onClick();render();assert(has('clock'));
config={...config,pinHash:''};render();tree.props.onPointerDownCapture(event(50,300));tree.props.onPointerUpCapture(event(50,100));assert.equal(entered,1);
console.log('PASS lock events: whole-screen vertical swipe, horizontal/range exclusion, click suppression, PIN-only content, length dots, conditional delete, cancel and password-free entry. No rendered-device layout/font verification.');
