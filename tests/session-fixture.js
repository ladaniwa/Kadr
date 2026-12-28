// Simulator loopback only. No personal data, requests or cookie values are logged.
const http=require('node:http');
const server=http.createServer((req,res)=>{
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
  </script>`);
});
server.listen(0,'127.0.0.1',()=>require('node:fs').writeFileSync(process.argv[2],String(server.address().port)));
