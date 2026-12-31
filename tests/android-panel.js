const assert=require('node:assert/strict'),fs=require('node:fs'),build=require('../tools/shared');
const read=n=>fs.readFileSync('App/'+n,'utf8').replace(/\r\n/g,'\n');
const ios=build(read);
assert(ios.includes('app.ladaniwa.kadr'));
const info={platform:'android',identifier:'app.ladaniwa.kadr.foundation',version:'2.9.5',build:20905};
const html=build(n=>{
  assert(!/plist|\.def|\.h$/.test(n),n);
  return fs.existsSync('android/panel/'+n)?fs.readFileSync('android/panel/'+n,'utf8'):read(n);
},info);
assert(html.includes(JSON.stringify(info)));
assert(!ios.includes(info.identifier));
assert(html.includes(read('protocol.js')) && html.includes(read('core.js')));
assert.throws(()=>build(read,{...info,identifier:'</script>'}));
console.log('Android and iOS metadata isolated');
