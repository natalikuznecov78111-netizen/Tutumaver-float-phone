const fs=require("node:fs"),assert=require("node:assert/strict");
const ts=require("typescript"),path=require("node:path"),vm=require("node:vm");
const read=p=>fs.readFileSync(path.resolve(__dirname,"..",p),"utf8");
const base=100000,end=200000;
let ytb={channels:[{id:"character:a",ownerId:"a",ownerType:"character",name:"A",handle:"@a"}],streams:[],threads:[],groups:[],earnings:[]};
let wvs={lives:[],communities:[]};
const chars=[{id:"a",name:"A"}];
const modules={};
function load(name){if(modules[name])return modules[name];const exports={};modules[name]=exports;const src=ts.transpileModule(read("lib/"+name+".ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const stubs={"./character-storage":{loadCharacters:()=>chars},"./settings-storage":{resolveUserIdentity:()=>undefined},"./ytb-storage":{loadYtbState:()=>ytb,saveYtbState:s=>{ytb=s},makeYtbChannel:(id,t,name)=>({id:t+":"+id,ownerId:id,ownerType:t,name})},"./weverse-storage":{loadWeverseState:()=>wvs,updateWeverseLive:(id,patch)=>{wvs={...wvs,lives:wvs.lives.map(l=>l.id===id?{...l,...patch}:l)}}},"./ytb-video-context":{ytbVideoProjectionEntries:()=>[]},"./live-world-sync":{summarizeWeverseLive:async()=>{throw Error("unexpected generation")}},"./ytb-summary":{summarizeYtbSources:async()=>{throw Error("unexpected generation")}}};vm.runInNewContext(src,{exports,require:id=>stubs[id]||load(id.slice(2)),Date,console},{filename:name+".js"});return exports;}
const mem=load("ytb-memory"),sync=load("live-memory-sync");
for(let i=0;i<5;i++)ytb.streams.push({id:"l"+i,title:"Live "+i,saved:true,status:"ended",channelId:"character:a",startedAt:base,endedAt:end,lines:[{id:"s"+i,at:base+10,kind:"speech",original:"HELLO"}],comments:[],calls:[]});
for(const live of ytb.streams){const row=mem.ytbMemorySources(ytb,"a").find(x=>x.id===live.id);live.memorySummaries={[row.cacheKey]:{fingerprint:row.fingerprint,content:"draft "+live.id,draftOnly:true,at:end}};}
assert.equal(mem.projectYtbMemory(ytb,"a").length,0);
assert.equal(sync.syncLiveMemory("ytb","l0").synced,1);assert.equal(sync.syncLiveMemory("ytb","l1").synced,1);
assert.equal(mem.projectYtbMemory(ytb,"a").length,2);
(async()=>{let r=await sync.batchSyncLiveMemory("a");assert.equal(r.synced,3);assert.equal(r.skipped,2);assert.equal(r.failed.length,0);assert.equal(mem.projectYtbMemory(ytb,"a").length,5);
r=await sync.batchSyncLiveMemory("a");assert.equal(r.synced,0);assert.equal(r.skipped,5);
const row=sync.liveMemorySections("ytb","l0")[0];sync.editLiveMemory("ytb","l0",row.key,"edited");
assert.equal(sync.liveMemorySections("ytb","l0")[0].status,"changed");assert.ok(mem.projectYtbMemory(ytb,"a").some(x=>x.content==="draft l0"));sync.syncLiveMemory("ytb","l0");assert.equal(mem.projectYtbMemory(ytb,"a").length,5);assert.ok(mem.projectYtbMemory(ytb,"a").some(x=>x.content==="edited"));
const w=load("weverse-live-memory");const live={id:"w",communityId:"c",hostCharacterIds:["a"],startedAt:base,endedAt:end,status:"ended",title:"W",segments:[],comments:[]};wvs.lives.push(live);
const rows=sync.liveMemorySections("weverse","w");assert.equal(rows.length,1);live.memorySummaries={[rows[0].key]:{fingerprint:rows[0].fingerprint,shared:false,content:"WVS draft",draftOnly:true}};
assert.equal(w.buildWeverseLiveMemory(live,"a","Weverse 社区",x=>x).length,0);sync.syncLiveMemory("weverse","w");assert.equal(w.buildWeverseLiveMemory(wvs.lives[0],"a","Weverse 社区",x=>x)[0].content,"WVS draft");
assert.ok(read("components/memory/live-memory-dialog.module.css").includes("white-space:nowrap"));console.log("Live memory draft, sync, 2+3 dedup, edit and WVS projection checks passed");
})().catch(e=>{console.error(e);process.exitCode=1});
