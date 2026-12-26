const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const exportsForTest={};vm.runInNewContext(ts.transpileModule(fs.readFileSync('components/ytb/ytb-card-events.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:exportsForTest});
let opened=0;const open=()=>opened++;
exportsForTest.openYtbCard({target:{closest:()=>null}},open);assert.equal(opened,1);
for(const control of ['button','a','[data-card-stop]'])exportsForTest.openYtbCard({target:{closest:selector=>selector.includes(control)?{}:null}},open);assert.equal(opened,1,'translation/channel/menu controls must not navigate twice');
const target={};let prevented=false;exportsForTest.keyYtbCard({target,currentTarget:target,key:' ',preventDefault(){prevented=true}},open);assert(prevented);assert.equal(opened,2);
exportsForTest.keyYtbCard({target:{},currentTarget:target,key:'Enter',preventDefault(){}},open);assert.equal(opened,2);
console.log('PASS: card whitespace opens video/live; title/channel/menu gestures stay isolated; keyboard surface navigation works without stealing nested controls.');
