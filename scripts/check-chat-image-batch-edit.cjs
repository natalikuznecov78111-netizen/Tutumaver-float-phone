const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
require("fake-indexeddb/auto");
const Dexie=require("dexie").default;
if(typeof global.CustomEvent!=="function")global.CustomEvent=class CustomEvent{constructor(type, options){this.type=type;this.detail=options?.detail}};
const root=path.join(__dirname,"..");
const source=file=>fs.readFileSync(path.join(root,file),"utf8");
const compile=code=>ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exp={exports:{}};
new Function("module","exports",compile(source("lib/chat-image-batch-edit.ts")))(exp,exp.exports);
const core=exp.exports;
const storage=source("lib/chat-storage.ts");
const storageAst=ts.createSourceFile("chat-storage.ts",storage,ts.ScriptTarget.Latest,true);
const writeNode=storageAst.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==="saveImageBatchText");
assert.ok(writeNode);
const room=source("components/chat/chat-room.tsx");
assert.match(room,/planImageBatchEdit\(loadChatMessages\(scope.sessionId\), scope\)/);
assert.match(room,/图片 · 保留原位/);
assert.match(room,/saveImageBatchText\(plan.scope,patches\)/);
assert.match(room, /!mustKeepStoredMessage\(msg\)/);
assert.match(storage,/usesStoredTextForImageBatch\(batchMessages\)/);
assert.match(storage,/usesStoredTextForImageBatch\(roundMessages\)/);

async function test(){
 const db=new Dexie("chat-image-batch-edit-test");
 db.version(1).stores({messages:"id"});
 const make=(id,content,overrides={})=>({id,content,sessionId:"dm",responseBatchId:"batch",role:"assistant",order:Number(id)||1,
    status:"sent",createdAt:"2026-12-14T15:30:00.000Z",rawResponseText:"OLD_RAW_WITH_PHOTO_PROMPT",...overrides});
 const f=make("3","",{mediaType:"image",mediaUrl:"asset://old",mediaData:{label:"before",imageSource:"generated",imageGenerationStatus:"generated",useReferenceImage:true}});
 const f2=make("5","",{mediaType:"image",mediaUrl:"asset://other",mediaData:{label:"before",imageGenerationStatus:"pending"}});
 const rows=[make("1","重复"),make("2","重复"),f,make("4","结尾"),f2,make("6","",{mediaType:"transfer",mediaData:{amount:500,status:"received"}})];
 await db.messages.bulkPut(rows);
 const scope=core.imageBatchScopeOf(rows[0],false);
 const snap=core.planImageBatchEdit(rows,scope);
 assert.deepEqual(snap.rows.map(r=>[r.id,r.kind]),[["1","text"],["2","text"],["3","image"],["4","text"],["5","image"],["6","other"]]);
 assert.ok(!JSON.stringify(snap).includes("before")&&!JSON.stringify(snap).includes("OLD_RAW_WITH_PHOTO_PROMPT"));
 assert.equal(core.planImageBatchEdit([rows[0]],scope),null);
 const round=rows.map((row,i)=>({...row,sessionId:"group",responseRoundId:"round",responseBatchId:"b"+i}));
 assert.deepEqual(core.planImageBatchEdit(round,core.imageBatchScopeOf(round[2],true)).rows.map(r=>r.id),rows.map(r=>r.id));

 const testWindow=new EventTarget();const events=[];testWindow.addEventListener("chat-messages-updated",e=>events.push(e.detail));
 const h=new Function("chatDb","prepareImageBatchTextRows","window","seed",`
 let _messagesCache=seed.slice(), notices=[];
 const getLastVisibleSessionMessage=()=>_messagesCache.find(row=>row.id==="4"), sessions=[{id:"dm",lastMessageId:"4"}];
 const loadChatSessions=()=>sessions, saveChatSessions=()=>{}, getChatMessagePreview=row=>row.content;
 const emitChatPluginEvent=(name,event)=>notices.push([name,event.id]);
 ${compile(writeNode.getText().replace(/^export /,""))}
 return {saveImageBatchText,get:()=>_messagesCache,replacePhoto:(photo)=>{_messagesCache=_messagesCache.map(row=>row.id===photo.id?photo:row)},notices,sessions};
 `)(db,core.prepareImageBatchTextRows,testWindow,rows);

 // Regenerating an image while the editor is open must not roll back any field.
 const regenerated={...f,mediaUrl:"asset://latest",mediaData:{...f.mediaData,label:"latest custom",photoLibraryId:"preserve-me",useReferenceImage:false}};
 await db.messages.put(regenerated);h.replacePhoto(regenerated);
 await h.saveImageBatchText(scope,[{id:"1",expected:"重复",content:"只改了第一条"},{id:"4",expected:"结尾",content:"改了尾巴"}]);
 assert.deepEqual(h.get().map(m=>m.id),["1","2","3","4","5","6"]);
 assert.equal(h.get()[1].content,"重复");
 assert.deepEqual(await db.messages.get("3"),regenerated);
 assert.deepEqual(await db.messages.get("5"),f2);
 assert.deepEqual(await db.messages.get("6"),rows[5]);
 assert.equal((await db.messages.get("4")).content,"改了尾巴");
 assert.equal(h.sessions[0].lastMessagePreview,"改了尾巴");
 assert.equal(events.length,1);
 assert.deepEqual(h.notices.map(n=>n[1]),["1","4"]);
 const untouched=await db.messages.get("1");
 await assert.rejects(h.saveImageBatchText(scope,[{id:"3",expected:"",content:"伪造图片编辑"}]),/已经变化/);
 await assert.rejects(h.saveImageBatchText(scope,[{id:"2",expected:"不匹配",content:"坏写入"},{id:"1",expected:"只改了第一条",content:"不该写"}]),/已经变化/);
 await assert.rejects(h.saveImageBatchText(scope,[{id:"2",expected:"重复",content:" "}]),/留空/);
 assert.deepEqual(await db.messages.get("1"),untouched);
 // A competing durable edit must roll back the entire requested patch.
 const durableSecond={...rows[1],content:"另一个编辑器已经改了"};
 await db.messages.put(durableSecond);
 await assert.rejects(h.saveImageBatchText(scope,[{id:"1",expected:"只改了第一条",content:"不能部分写"},{id:"2",expected:"重复",content:"试图覆盖"}]),/已经变化/);
 assert.deepEqual(await db.messages.get("1"),untouched);
 assert.deepEqual(await db.messages.get("2"),durableSecond);
 assert.ok(core.isStoredImageBatchMessage(h.get()[0],false,core.storedImageBatchKeys(h.get().filter(r=>!core.isBatchImage(r)),false)));
 await db.delete();
 console.log("PASS: stable image and card IDs; current asset/prompt during edit; identical text, multiple images, group scope, no raw prompt or partial writes");
}
test().catch(e=>{console.error(e);process.exitCode=1;});
