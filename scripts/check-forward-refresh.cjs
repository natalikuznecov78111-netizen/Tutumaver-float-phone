const fs=require('fs'),vm=require('vm'),ts=require('typescript'),assert=require('node:assert/strict');
const box={exports:{},setTimeout,clearTimeout};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/chat-message-refresh.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:99}}).outputText,box);
(async()=>{
 const target=new EventTarget();let refreshes=0;
 const stop=box.exports.subscribeChatMessageRefresh('B',()=>refreshes++,target);
 const send=message=>{const event=new Event('chat-message-pushed');event.detail={message};target.dispatchEvent(event)};
 const tick=()=>new Promise(r=>setTimeout(r,5));
 send({sessionId:'A',mediaType:'chat_record'});await tick();assert.equal(refreshes,0);
 send({sessionId:'B',mediaType:'chat_record'});assert.equal(refreshes,0,'refresh waits for sender append');await tick();assert.equal(refreshes,1);
 send({sessionId:'B',mediaData:{callEvent:'end'}});await tick();assert.equal(refreshes,2);
 send({sessionId:'B'});send({sessionId:'B'});await tick();assert.equal(refreshes,3,'same turn inserts coalesce');
 send({sessionId:'B'});stop();await tick();assert.equal(refreshes,3,'unsubscribe cancels pending refresh');
 assert(fs.readFileSync('components/chat/chat-room.tsx','utf8').includes('subscribeChatMessageRefresh(session.id, syncMessagesFromStorage)'));
 console.log('PASS cached Chat refresh: target isolation, append ordering, forward/call inserts, coalescing and cleanup');
})().catch(e=>{console.error(e);process.exitCode=1});
