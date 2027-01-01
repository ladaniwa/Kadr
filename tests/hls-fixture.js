// Local synthetic media test. Requires Node, a POSIX shell, ffmpeg and ffprobe.
// Run from any directory: node tests/hls-fixture.js
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os');
const path=require('node:path'),http=require('node:http'),crypto=require('node:crypto');
const {spawn,spawnSync}=require('node:child_process');
const {once}=require('node:events');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'kadr-hls-'));
const video=[['video','video',192,108,10],['v360','v360-',640,360,31],['v720','v720-',1280,720,31]];
const audio=[['a',1],['b',2]];
const segments=Array.from({length:3},(_,i)=>i);
const names=['master.m3u8',...video.flatMap(([p,s])=>[p+'.m3u8',...segments.map(i=>s+i+'.ts')]),
  ...audio.flatMap(([p])=>[p+'.m3u8',...segments.map(i=>p+i+'.ts')]),
  'captions.m3u8',...segments.map(i=>'caption'+i+'.vtt')].sort();
const run=(cmd,args)=>{
  const r=spawnSync(cmd,args,{encoding:'utf8',timeout:90000,maxBuffer:2*1024*1024});
  assert.equal(r.status,0,cmd+' '+args.join(' ')+'\n'+(r.error||r.stderr||r.signal||''));
  return r.stdout;
};
const lines=(dir,name)=>fs.readFileSync(path.join(dir,name),'utf8').trim().split(/\r?\n/);
function validate(dir){
  assert.deepEqual(fs.readdirSync(dir).sort(),names,'complete, exact fixture files');
  const master=lines(dir,'master.m3u8');
  assert.deepEqual(master.filter(x=>!x.startsWith('#')),video.map(([p])=>p+'.m3u8'));
  const alternatives=master.filter(x=>x.startsWith('#EXT-X-MEDIA:'));
  assert.deepEqual(alternatives,[
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Audio A",LANGUAGE="en",DEFAULT=YES,AUTOSELECT=YES,CHANNELS="1",URI="a.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Audio B",LANGUAGE="ru",DEFAULT=NO,AUTOSELECT=YES,CHANNELS="2",URI="b.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="captions",NAME="English captions",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,FORCED=NO,URI="captions.m3u8"'
  ]);
  const variants=master.filter(x=>x.startsWith('#EXT-X-STREAM-INF:'));
  assert.equal(variants.length,video.length);
  for(const [i,[p,,w,h,level]] of video.entries()){
    const bandwidth=[120000,130000,155000][i],code='avc1.42c0'+level.toString(16).padStart(2,'0');
    assert.equal(variants[i],`#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},RESOLUTION=${w}x${h},CODECS="${code},mp4a.40.2",AUDIO="audio",SUBTITLES="captions",CLOSED-CAPTIONS=NONE`);
    assert.equal(master[master.indexOf(variants[i])+1],p+'.m3u8');
  }
  // No remote URL, key or other URI-bearing tag can reach the local decoder.
  assert.equal(master.filter(x=>/URI=/i.test(x)).length,3);
  assert.ok(master.every(x=>x==='#EXTM3U'||x==='#EXT-X-VERSION:3'||alternatives.includes(x)||
    variants.includes(x)||video.some(([p])=>x===p+'.m3u8')));
  for(const [p,s,ext] of [...video.map(([p,s])=>[p,s,'.ts']),...audio.map(([p])=>[p,p,'.ts']),['captions','caption','.vtt']]){
    const l=lines(dir,p+'.m3u8');
    assert.deepEqual(l.filter(x=>!x.startsWith('#')),segments.map(i=>s+i+ext));
    assert.deepEqual(l.slice(0,5),['#EXTM3U','#EXT-X-VERSION:3','#EXT-X-TARGETDURATION:4',
      '#EXT-X-MEDIA-SEQUENCE:0','#EXT-X-PLAYLIST-TYPE:VOD']);
    assert.equal(l.length,12); assert.equal(l.at(-1),'#EXT-X-ENDLIST');
    const durations=segments.map(i=>Number(l[5+2*i].match(/^#EXTINF:([\d.]+),$/)?.[1]));
    assert.ok(durations.every(t=>Math.abs(t-4)<.03));
    assert.ok(Math.abs(durations.reduce((a,b)=>a+b,0)-12)<.04);
    for(const i of segments)assert.equal(l[6+2*i],s+i+ext);
  }
  for(const i of segments){
    const start=String(4*i).padStart(2,'0'),end=String(4*i+3).padStart(2,'0');
    assert.deepEqual(lines(dir,'caption'+i+'.vtt'),['WEBVTT','X-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:126000','',
      '00:00:'+start+'.000 --> 00:00:'+end+'.800','Lens '+(i+1)]);
  }
}
const sha=dir=>names.map(n=>crypto.createHash('sha256').update(fs.readFileSync(path.join(dir,n))).digest('hex'));
function request(port,url,method='GET',headers={}){
  return new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port,path:url,method,headers},res=>{
      const chunks=[];res.on('data',c=>chunks.push(c));
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks)}));res.on('error',reject);
    });
    req.on('error',reject);req.setTimeout(5000,()=>req.destroy(new Error('fixture HTTP timeout')));req.end();
  });
}
async function verifyLoopback(label,dir){
  const host=fs.mkdtempSync(path.join(temp,'server-')),hls=path.join(host,'hls');
  fs.cpSync(dir,hls,{recursive:true});
  fs.copyFileSync(path.join(__dirname,'media-server.js'),path.join(host,'server.js'));
  for(const forbidden of ['secret.ts','video3.ts','v720-3.ts'])fs.writeFileSync(path.join(hls,forbidden),'not a fixture');
  const portFile=path.join(host,'port');
  const server=spawn(process.execPath,[path.join(host,'server.js'),portFile],{stdio:'inherit'});
  let error;server.on('error',e=>{error=e;});
  try{
    for(let i=0;i<250&&!fs.existsSync(portFile);i++){
      assert.ok(!error && server.exitCode===null,'fixture server stopped before listening');
      await wait(20);
    }
    const port=Number(fs.readFileSync(portFile,'utf8'));
    assert.ok(Number.isInteger(port)&&port>0&&port<65536);
    for(const name of names){
      const body=fs.readFileSync(path.join(dir,name));
      const r=await request(port,'/'+name);
      assert.equal(r.status,200,name);assert.deepEqual(r.body,body,name);
      assert.equal(Number(r.headers['content-length']),body.length);
      const head=await request(port,'/'+name,'HEAD');
      assert.equal(head.status,200);assert.equal(head.body.length,0);
      assert.equal(Number(head.headers['content-length']),body.length);
      const range=await request(port,'/'+name,'GET',{Range:'bytes=0-7'});
      assert.equal(range.status,206);assert.deepEqual(range.body,body.subarray(0,8));
      assert.equal(range.headers['content-range'],'bytes 0-7/'+body.length);
    }
    for(const u of ['/secret.ts','/video3.ts','/v720-3.ts','/../master.m3u8','/%2e%2e/master.m3u8','/v720.m3u8?foo=1','/missing.m3u8']){
      assert.equal((await request(port,u)).status,404,u);
    }
    assert.equal((await request(port,'/master.m3u8','POST')).status,404);
    assert.equal((await request(port,'/master.m3u8','GET',{Range:'bytes=999999-'})).status,416);
    const url=p=>'http://127.0.0.1:'+port+'/'+p+'.m3u8';
    const probe=p=>JSON.parse(run('ffprobe',['-v','error','-protocol_whitelist','http,tcp','-show_streams','-of','json',url(p)])).streams;
    const master=JSON.parse(run('ffprobe',['-v','error','-protocol_whitelist','http,tcp','-show_programs','-of','json',url('master')])).programs;
    assert.equal(master.length,video.length);
    for(const [i,program] of master.entries()){
      assert.deepEqual(program.streams.filter(s=>s.codec_type==='video').map(s=>[s.width,s.height]),[video[i].slice(2,4)]);
      assert.deepEqual(program.streams.filter(s=>s.codec_type==='audio').map(s=>s.channels).sort(),[1,2]);
    }
    const decode=(p,stream)=>run('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','http,tcp','-i',url(p),
      '-map',stream,'-nostats','-progress','pipe:1','-f','null','-']);
    for(const [p,,w,h,level] of video){
      const [s,...others]=probe(p);
      assert.equal(others.length,0,p);
      assert.equal(s.codec_name,'h264');assert.ok(s.profile.includes('Baseline'));assert.equal(s.level,level);
      assert.equal(s.width,w);assert.equal(s.height,h);assert.equal(s.sample_aspect_ratio,'1:1');
      assert.equal(s.r_frame_rate,'12/1');assert.equal(s.pix_fmt,'yuv420p');
      const frames=[...decode(p,'0:v:0').matchAll(/^frame=(\d+)$/gm)];
      assert.equal(Number(frames.at(-1)?.[1]),144,p+' decoded frame count');
      if(h>=360){
        // Inspect the actual decoded mid-segment image, not just manifest metadata.
        const r=spawnSync('ffmpeg',['-nostdin','-v','error','-xerror','-protocol_whitelist','http,tcp',
          '-i','http://127.0.0.1:'+port+'/'+p+'-1.ts','-frames:v','1','-vf','scale=320:180:flags=area',
          '-f','rawvideo','-pix_fmt','rgb24','pipe:1'],{timeout:15000,maxBuffer:1024*1024});
        assert.equal(r.status,0,p+' frame '+r.stderr);assert.equal(r.stdout.length,320*180*3);
        const rgb=(x,y)=>r.stdout.subarray((y*320+x)*3,(y*320+x)*3+3);
        for(const [x,y] of [[0,90],[319,90],[160,0],[160,179]]){
          const [r,g,b]=rgb(x,y);
          assert.ok(r>150&&g>150&&b<Math.min(r,g)-70,p+' yellow edge');
        }
        assert.ok(Math.max(...rgb(160,90))<120,p+' dark circle center');
        const white=(x,y)=>Math.min(...rgb(x,y))>160;
        const axes=[
          Array.from({length:100},(_,i)=>i+110).filter(x=>white(x,90)).map(x=>Math.abs(x-159.5)),
          Array.from({length:100},(_,i)=>i+40).filter(y=>white(160,y)).map(y=>Math.abs(y-89.5))
        ];
        assert.ok(axes.every(a=>a.length>=4&&a.every(d=>Math.abs(d-45)<4)),p+' circle radii');
      }
    }
    for(const [p,channels] of audio){
      const [s,...others]=probe(p);assert.equal(others.length,0,p);
      assert.equal(s.codec_name,'aac');assert.equal(s.profile,'LC');assert.equal(s.channels,channels);assert.equal(s.sample_rate,'48000');
      const times=[...decode(p,'0:a:0').matchAll(/^out_time_us=(\d+)$/gm)];
      assert.ok(Math.abs(Number(times.at(-1)?.[1])-12000000)<100000,p+' decoded duration');
    }
    console.log('PASS '+label+': loopback allowlist, ranges, master, circle/edges and H.264/AAC decoding');
  }finally{
    if(server.exitCode===null && server.pid){const done=once(server,'exit');server.kill();await done;}
  }
}
(async()=>{
  const checked=path.join(__dirname,'hls');
  validate(checked);
  // Keep the source checkout pristine even if testing the old generator.
  const tool=path.join(temp,'tool');fs.mkdirSync(path.join(tool,'hls'),{recursive:true});
  fs.copyFileSync(path.join(__dirname,'generate-hls.sh'),path.join(tool,'generate-hls.sh'));
  const a=path.join(temp,'a'),b=path.join(temp,'b');
  for(const dir of [a,b]){fs.mkdirSync(dir);run('sh',[path.join(tool,'generate-hls.sh'),dir]);validate(dir);}
  assert.deepEqual(sha(a),sha(b),'same toolchain must generate identical fixture bytes');
  console.log('PASS generated twice: 25 exact fixture files, deterministic SHA-256, complete playlists');
  await verifyLoopback('checked-in',checked);
  await verifyLoopback('regenerated',a);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>fs.rmSync(temp,{recursive:true,force:true}));
