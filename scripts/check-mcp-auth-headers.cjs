const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),ts=require('typescript');
const source=fs.readFileSync('lib/tool-executor.ts','utf8'),ast=ts.createSourceFile('tool-executor.ts',source,ts.ScriptTarget.Latest,true);
const names=['bearerAuthValue','setMcpHeader','cleanHeaders','buildMcpAuthHeaders','getMcpSessionHeaders','describeMcpUnauthorized'];
const functions=ast.statements.filter(node=>ts.isFunctionDeclaration(node)&&names.includes(node.name?.text)).map(node=>node.getText(ast)).join('\n');
const context={exports:{}};vm.runInNewContext(ts.transpileModule(functions+'\nexports.api={'+names.join(',')+'};',{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);const api=context.exports.api;
for(const key of ['authorization','Authorization','AUTHORIZATION']){
 const server={accessToken:'  Bearer SYNTHETIC_NEW_TOKEN  ',headers:{[key]:'Bearer SYNTHETIC_OLD_TOKEN'},sessionId:'new-session'};
 for(const headers of [api.buildMcpAuthHeaders(server),api.getMcpSessionHeaders(server)]){
  assert.equal(Object.keys(headers).filter(k=>k.toLowerCase()==='authorization').length,1);
  assert.equal(new Headers(headers).get('authorization'),'Bearer SYNTHETIC_NEW_TOKEN');
 }
}
assert.equal(new Headers(api.getMcpSessionHeaders({headers:{'mcp-session-id':'old'},sessionId:'new'})).get('mcp-session-id'),'new');
assert.equal(new Headers(api.buildMcpAuthHeaders({headers:{authorization:'Custom credential'}})).get('authorization'),'Custom credential');
assert(api.describeMcpUnauthorized('Bearer resource_metadata="https://example.invalid/meta"','401',true).includes('未接受当前访问凭证'));
assert(api.describeMcpUnauthorized('Bearer','401').includes('Token'));
assert(api.describeMcpUnauthorized('Bearer resource_metadata="https://example.invalid/meta"','401').includes('OAuth'));
assert(api.describeMcpUnauthorized('Bearer','请先登录',true).includes('应用登录已过期'));
console.log('PASS: MCP token/header casing precedence, whitespace/Bearer normalization, session-header deduplication and correct 401 guidance.');
