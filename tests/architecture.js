'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const read=name=>fs.readFileSync('App/'+name,'utf8');
const main=read('main.m');
assert.doesNotMatch(main.match(/@interface Cinema[^]*?@end/)[0].match(/.*pendingWrites.*/)?.[0]||'',/pendingWrites/);
const store=read('KadrStore.m');
assert.match(store,/__weak id<KadrStoreDelegate>/);
assert.match(store,/writer.maxConcurrentOperationCount=1/);
assert.match(store,/activeWrites.count \|\| deleting/);
assert(!main.includes('NSURLSessionDataDelegate') && !main.includes('nw_path_monitor_t'));
const network=read('KadrRequestClient.m'),path=read('KadrPathMonitor.m');
assert.match(path,/revision!=ticket/);
assert.match(path,/nw_path_monitor_cancel/);
assert.match(network,/__weak id<KadrRequestPolicy>/);
for(const field of ['HTTPShouldSetCookies=NO','URLCache=nil','HTTPCookieStorage=nil','URLCredentialStorage=nil'])
  assert.equal(network.split(field).length,3);
assert.match(network,/data.length>262144-imageBody.length/);
assert.match(network,/data.length>524288-releaseBody.length/);
