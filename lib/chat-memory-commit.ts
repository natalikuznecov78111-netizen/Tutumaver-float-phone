import type {ChatMessage,ChatSession} from './chat-storage';
import {kvGet,kvSet,registerKvMigration} from './kv-db';
import {queueNativeMemoryUpdate} from './native-memory-update';
import {loadMemoryConfig} from './memory-storage';
const KEY='ai_phone_chat_memory_commits_v1';registerKvMigration(KEY);
/** Invoked only by the first successful persistence of a new message, never edit/import. */
export function commitChatMemory(message:ChatMessage,session:ChatSession|undefined,previous:ChatMessage|undefined,lastUserId?:string){
 if(!session||!['user','assistant'].includes(message.role)||['failed','sending','rejected'].includes(message.status||'')||message.isRetracted)return;
 if(['tool_notice','tool_result','tool_call','memory_write_request','voice_call','video_call','group_voice_call','group_video_call'].includes(message.mediaType||'')||message.mediaData?.callEvent||(!message.content.trim()&&!message.mediaType))return;
 if(previous?.role===message.role)return;
 const source=session.isGroup?'group_chat':'chat';if(loadMemoryConfig().shortTermAllowedSources?.[source]===false)return;
 const turn=message.role==='user'?message.id:lastUserId||'opening';const key=`${session.id}:${message.role}:${turn}`;
 let seen:string[]=[];try{seen=JSON.parse(kvGet(KEY)||'[]')}catch{}if(seen.includes(key))return;
 kvSet(KEY,JSON.stringify([...seen,key].slice(-4000)));
 queueNativeMemoryUpdate(session.isGroup?session.participantIds||[]:[session.contactId],source,1,message.createdAt);
}
