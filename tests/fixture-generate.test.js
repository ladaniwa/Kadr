// Exercise the real host generator with a disposable stand-in for xcrun.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kadr-fixture-generate-'));
try {
  const fake = path.join(root, 'xcrun');
  fs.writeFileSync(fake, `#!/usr/bin/env node
const fs=require('node:fs');
const [swift,source,output,mode]=process.argv.slice(2);
if(swift!=='swift'||source!=='tests/fixture.swift'||mode!=='archive') process.exit(3);
if(fs.existsSync(output)) process.exit(4);
const count=(fs.existsSync(process.env.COUNT)?+fs.readFileSync(process.env.COUNT):0)+1;
fs.writeFileSync(process.env.COUNT,String(count));
fs.writeFileSync(output, count===1 && process.env.CASE!=='ok'?'partial':'fixture');
if(process.env.CASE==='writer' && count===1 || process.env.CASE==='alwaysWriter') process.exit(75);
if(process.env.CASE==='other') process.exit(1);
`, {mode:0o700});
  for (const [kind,attempts,success] of [['ok',1,true],['writer',2,true],['alwaysWriter',2,false],['other',1,false]]) {
    const dir=fs.mkdtempSync(path.join(root,'case-'));
    const count=path.join(dir,'count');
    const output=path.join(dir,'fixture.mp4');
    const run=spawnSync(process.execPath,['tests/fixture-generate.js',output,'archive'],{
      encoding:'utf8',env:{...process.env,PATH:`${root}${path.delimiter}${process.env.PATH}`,COUNT:count,CASE:kind}
    });
    assert.equal(run.status===0,success,`${kind}: ${run.stderr}`);
    assert.ok(fs.existsSync(count),`${kind}: wrapper did not invoke generator`);
    assert.equal(+fs.readFileSync(count),attempts,kind);
    assert.equal(fs.existsSync(output),success,kind);
    if(success)assert.equal(fs.readFileSync(output,'utf8'),'fixture');
    assert.deepEqual(fs.readdirSync(dir).sort(),success?['count','fixture.mp4']:['count']);
    if(kind==='writer')assert.match(run.stderr,/retry/i);
  }
  console.log('PASS fixture generation: success, writer retry, bounded writer failure, no retry for other failure');
} finally {fs.rmSync(root,{recursive:true,force:true});}
