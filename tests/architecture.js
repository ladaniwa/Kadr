'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const read=name=>fs.readFileSync('App/'+name,'utf8');
const main=read('main.m');
assert.doesNotMatch(main.match(/@interface Cinema[^]*?@end/)[0].match(/.*pendingWrites.*/)?.[0]||'',/pendingWrites/);
const store=read('KadrStore.m');
assert.match(store,/__weak id<KadrStoreDelegate>/);
assert.match(store,/writer.maxConcurrentOperationCount=1/);
assert.match(store,/activeWrites.count \|\| deleting/);
