'use strict';
const fs=require('node:fs'), path=require('node:path'), build=require('../../tools/shared');
const [out,identifier,version,code]=process.argv.slice(2);
const read=n=>fs.readFileSync(path.join(__dirname,
  ['panel.html','foundation.css','foundation.js'].includes(n)?'.':'../../App',n),'utf8').replace(/\r\n/g,'\n');
const html=build(read,{platform:'android',identifier,version,build:Number(code)});
fs.mkdirSync(out,{recursive:true});
fs.writeFileSync(path.join(out,'Panel.html'),html.replace('POSTER_DATA',fs.readFileSync(path.join(__dirname,'dusk.webp')).toString('base64')));
fs.writeFileSync(path.join(out,'Bridge.json'),read('Bridge.json'));
