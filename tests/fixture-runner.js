// Retry only a reported host AVAssetWriter failure, before simulator launch.
// A crash, compile error, timeout, or app assertion must never be retried here.
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const [output,mode='standard'] = process.argv.slice(2);
if(!output || fs.existsSync(output)) throw new Error('Expected a new fixture output path');
const directory=fs.mkdtempSync(path.join(path.dirname(output),'.fixture-attempt-'));
let success=false;
try {
  for(let attempt=1;attempt<=2;attempt++) {
    const file=path.join(directory,`attempt-${attempt}.mp4`);
    const run=spawnSync('xcrun',['swift','tests/fixture.swift',file,mode],{
      stdio:'inherit',timeout:180000,killSignal:'SIGKILL'
    });
    if(run.status===0) {
      if(!fs.statSync(file).size) throw new Error('Fixture generator produced an empty movie');
      fs.renameSync(file,output);
      success=true;
      break;
    }
    console.error(`Fixture generation ${mode}, attempt ${attempt}: ${run.error?.code||run.signal||run.status}`);
    // Exit 75 is emitted by fixture.swift only for writer generation errors.
    if(run.status!==75 || attempt===2)break;
    fs.rmSync(file,{force:true});
    console.error('Retrying host writer once with a fresh process and output');
  }
} finally {fs.rmSync(directory,{recursive:true,force:true});}
if(!success)process.exitCode=1;
