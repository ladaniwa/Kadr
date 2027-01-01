// Local fixture only. No upstream, account, request logging or arbitrary paths.
const fs=require('node:fs'),http=require('node:http');
const types={m3u8:'application/vnd.apple.mpegurl',ts:'video/mp2t',vtt:'text/vtt'};
const data=new Map();
for(const name of fs.readdirSync(__dirname+'/hls')){
  if(/^(?:(?:master|video|v360|v720|a|b|captions)\.m3u8|(?:video|v360-|v720-|a|b)[0-2]\.ts|caption[0-2]\.vtt)$/.test(name))
    data.set('/'+name,fs.readFileSync(__dirname+'/hls/'+name));
}
const server=http.createServer((req,res)=>{
  const body=data.get(req.url);
  if(!body || !['HEAD','GET'].includes(req.method))return res.writeHead(404).end();
  const range=req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
  const from=range?Number(range[1]):0;
  const end=range?.[2]?Math.min(Number(range[2])+1,body.length):body.length;
  if(from>=end)return res.writeHead(416).end();
  if(range)res.setHeader('Content-Range','bytes '+from+'-'+(end-1)+'/'+body.length);
  res.writeHead(range?206:200,{'Content-Length':end-from,'Accept-Ranges':'bytes','Cache-Control':'no-store',
    'Content-Type':types[req.url.split('.').pop()]});
  res.end(req.method==='HEAD'?undefined:body.subarray(from,end));
});
server.listen(0,'127.0.0.1',()=>fs.writeFileSync(process.argv[2],String(server.address().port)));
