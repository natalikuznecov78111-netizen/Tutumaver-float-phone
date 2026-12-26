const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const values=new Map(),events=[];let enabled=true;const mocks={
 './kv-db':{registerKvMigration(){},kvGet:k=>values.get(k),kvSet:(k,v)=>values.set(k,v)},
 './memory-storage':{loadMemoryConfig:()=>({shortTermAllowedSources:{chat:enabled,group_chat:enabled}})},
 './native-memory-update':{queueNativeMemoryUpdate:(...e)=>events.push(e)},
};const mod={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync('lib/chat-memory-commit.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(id=>mocks[id],mod,mod.exports);
const commit=mod.exports.commitChatMemory,session={id:'s',contactId:'a'},message=(id,role='user',extra={})=>({id,role,content:'hello',status:'sent',createdAt:'2026-12-05T00:00:00Z',...extra});
commit(message('u'),session);assert.equal(events.length,1);commit(message('u'),session);assert.equal(events.length,1);
commit(message('a','assistant'),session,message('u'),'u');assert.equal(events.length,2);
commit(message('a2','assistant'),session,message('a','assistant'),'u');commit(message('reroll','assistant'),session,message('u'),'u');assert.equal(events.length,2);
for(const status of ['failed','sending','rejected'])commit(message(status,'assistant',{status}),session,message('u'),'u2');assert.equal(events.length,2);
commit(message('call','assistant',{mediaType:'voice_call'}),session,message('u'),'u2');assert.equal(events.length,2);
commit(message('g'),{id:'group',isGroup:true,participantIds:['a','b']});assert.deepEqual(events.at(-1).slice(0,3),[['a','b'],'group_chat',1]);
enabled=false;commit(message('off'),session);assert.equal(events.length,3);
assert(!fs.readFileSync('lib/chat-engine.ts','utf8').includes('incrementEventCounter(session.contactId)'));
assert(!fs.readFileSync('lib/group-chat-engine.ts','utf8').includes('scheduleGroupMemorySummarization('));
console.log('PASS Chat memory: once per committed side/turn, consecutive bubbles/reroll dedup, failed/rejected/sending/call exclusions, group/source switch, removed completion +2.');
