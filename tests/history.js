'use strict';
// Rebuild only from the pinned commits, including their own bundler and version parser.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),assert=require('node:assert/strict');
const {gunzipSync}=require('node:zlib'),path=require('node:path');
const maxArchive=8*1024*1024;
function extractArchive(bytes,cwd){
  // Validate the full gzip stream (CRC and length) before running any archived code.
  const tar=gunzipSync(bytes,{maxOutputLength:maxArchive});
  // A tar reader can stop at the end marker without consuming Git's record padding.
  // A named file, unlike spawnSync's stdin pipe, has no writer that can hit EPIPE.
  const name='historical.tar',file=path.join(cwd,name);
  fs.writeFileSync(file,tar,{flag:'wx'});
  try { execFileSync('tar',['-xf',name],{cwd,stdio:['ignore','pipe','pipe']}); }
  finally { fs.unlinkSync(file); }
}
const pins={
  1:['4f9be13d80ef92a2d5cd3915e5b59d899c76eebb','ba7b50e45f8a6aa2646e739a11d817b5bada04c5e709860092ac7e8f951fa6fa'],
  2:['de64d0a4d476598fae79f37c2fe44127cd5da6ff','0d69818565a81a459545992bc79ff8d268c4a21904e23bdd769c513ff881cf1d'],
  4:['78cfbe2728d91a35b71a893c0d4f42465459e268','95771db41a9d602045a9f8e1794b3b3f71757b918dcb3887be842c4d1c946ef7'],
  3:['88d7ca8b48f72848174f9addc0b781cb9dca0787','66236c5c278873f0be4d2476d904f4b09317fba835fec6b9b4b926c1c4e2113a']
};
module.exports=function historical(build,html){
  const [commit,digest]=pins[build];
  if(html===undefined){
    const cwd=fs.mkdtempSync('.build/history-');
    try {
      const archive=execFileSync('git',['archive','--format=tar.gz',commit,'App','tools/shared.js','tools/version.js',...(build>=3?['tools/contract.js']:[])],{maxBuffer:maxArchive});
      extractArchive(archive,cwd);
      execFileSync(process.execPath,['tools/shared.js'],{cwd});
      html=fs.readFileSync(cwd+'/.build/shared/Panel.html','utf8');
    } finally { fs.rmSync(cwd,{recursive:true,force:true}); }
  }
  assert.equal(require('node:crypto').createHash('sha256').update(html).digest('hex'),digest,'historical panel mismatch');
  return html;
};
module.exports.extractArchive=extractArchive;
if(require.main===module)for(const b of [1,2,3,4])console.log('PASS pinned panel',b,module.exports(b).length);
