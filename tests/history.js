'use strict';
// Rebuild only from the pinned commits, including their own bundler and version parser.
const {execFileSync}=require('node:child_process'),fs=require('node:fs'),assert=require('node:assert/strict');
const pins={
  1:['4f9be13d80ef92a2d5cd3915e5b59d899c76eebb','ba7b50e45f8a6aa2646e739a11d817b5bada04c5e709860092ac7e8f951fa6fa'],
  2:['de64d0a4d476598fae79f37c2fe44127cd5da6ff','0d69818565a81a459545992bc79ff8d268c4a21904e23bdd769c513ff881cf1d']
};
module.exports=function historical(build,html){
  const [commit,digest]=pins[build];
  if(html===undefined){
    const cwd=fs.mkdtempSync('.build/history-');
    const archive=execFileSync('git',['archive',commit,'App','tools/shared.js','tools/version.js'],{maxBuffer:8*1024*1024});
    execFileSync('tar',['-xf','-'],{cwd,input:archive});
    execFileSync(process.execPath,['tools/shared.js'],{cwd});
    html=fs.readFileSync(cwd+'/.build/shared/Panel.html','utf8');
  }
  assert.equal(require('node:crypto').createHash('sha256').update(html).digest('hex'),digest,'historical panel mismatch');
  return html;
};
if(require.main===module)for(const b of [1,2])console.log('PASS pinned panel',b,module.exports(b).length);
