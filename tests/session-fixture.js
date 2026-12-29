// Simulator loopback only. No personal data, requests or cookie values are logged.
const http=require('node:http');
const server=http.createServer((req,res)=>{
  // Fixed, synthetic loopback marker. A read never refreshes the expiry.
  if(!['/read','/default','/temporary'].includes(req.url))return res.writeHead(404).end();
  const signedIn=(req.headers.cookie||'').split(/; */).includes('fixtureAuth=D');
  if(req.url==='/default')res.setHeader('Set-Cookie','fixtureAuth=D; HttpOnly; Path=/; Max-Age=600; SameSite=Lax');
  res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});
  res.end(`<!doctype html><title>pending</title><script>
    const write={'/default':'D','/temporary':'T'}[location.pathname];
    if(write){
      document.cookie='fixture='+write+'; Max-Age=1800; SameSite=Lax; Path=/';
      localStorage.setItem('fixture',write);
    }
    const cookie=document.cookie.split('; ').find(x=>x.startsWith('fixture='));
    const value=localStorage.getItem('fixture');
    document.title=!cookie && value===null ? 'empty' :
      (value==='D'||value==='T') && cookie==='fixture='+value ? value : 'mismatch';
    // JS must never see the marker. Server auth and client state must agree
    // after recreating the view, restarting, isolating stores and purging.
    if(document.cookie.includes('fixtureAuth=') ||
       (location.pathname!=='/default' && ${signedIn} !== (document.title==='D')))
      document.title='mismatch';
  </script>`);
});
server.listen(0,'127.0.0.1',()=>require('node:fs').writeFileSync(process.argv[2],String(server.address().port)));
