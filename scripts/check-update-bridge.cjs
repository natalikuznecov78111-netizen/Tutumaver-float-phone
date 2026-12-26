// Compile the installed bridge getter and production ID parser without Android or network.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const cap=fs.readFileSync(path.join(root,'node_modules/@capacitor/android/capacitor/src/main/java/com/getcapacitor/PluginCall.java'),'utf8');
const getter=cap.match(/public Long getLong\(String name, @Nullable Long defaultValue\) \{([\s\S]*?)\n    \}/)?.[1];
const updates=fs.readFileSync(path.join(root,'android/app/src/main/java/app/ii/phone/update/GitHubUpdates.java'),'utf8');
const parser=updates.match(/public static long parseAssetId\(Object value\) throws IOException \{([\s\S]*?)\n \}/)?.[1];
assert(getter&&parser,'extract the installed getter and actual production parser');
const plugin=fs.readFileSync(path.join(root,'android/app/src/main/java/app/ii/phone/FloatUpdatesPlugin.java'),'utf8');
assert(plugin.includes('GitHubUpdates.parseAssetId(call.getData().opt("assetId"))'),'native caller uses validated reader');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'float-update-bridge-'));
try {
 // Data only supplies opt(); both tested method bodies come directly from the installed/production Java.
 fs.writeFileSync(path.join(dir,'AssetIdBridgeTest.java'),[
 'import java.io.IOException;public class AssetIdBridgeTest{',
 'static class Data{Object value;Data(Object v){value=v;}Object opt(String key){return value;}}',
 'static Long legacy(Data data,String name,Long defaultValue){'+getter.replaceAll('this.data','data')+'}',
 'static long parseAssetId(Object value)throws IOException{'+parser+'}',
 'public static void main(String[]args)throws Exception{',
 'if(legacy(new Data(Integer.valueOf(701396331)),"assetId",null)!=null)throw new AssertionError("legacy Integer regression");',
 'if(legacy(new Data(Long.valueOf(701396331)),"assetId",null)!=701396331L)throw new AssertionError("legacy Long control");',
 'for(Object value:new Object[]{701396331,701396331L,701396331d,"701396331"})if(parseAssetId(value)!=701396331L)throw new AssertionError("valid ID rejected");',
 'for(Object value:new Object[]{null,0,-1,1.5,"x","9223372036854775808",Double.NaN,Double.POSITIVE_INFINITY,9007199254740992d}){try{parseAssetId(value);throw new AssertionError("invalid ID accepted: "+value);}catch(IOException expected){}}',
 'System.out.println("PASS update bridge: installed Integer/Long getter regression, actual ID parser, numeric/string variants and invalid-value rejection.");}}'
 ].join('\n'));
 const bin=name=>process.env.JAVA_HOME?path.join(process.env.JAVA_HOME,'bin',name):name;
 execFileSync(bin('javac'),['AssetIdBridgeTest.java'],{cwd:dir,stdio:'pipe',timeout:30000});
 process.stdout.write(execFileSync(bin('java'),['-cp',dir,'AssetIdBridgeTest'],{encoding:'utf8',timeout:30000}));
}finally{fs.rmSync(dir,{recursive:true,force:true});}
