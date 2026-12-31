const button=document.querySelector('#play');
let nextID=0, ru=false, statusKey='';
function statusText(key){
  statusKey=key;
  document.querySelector('#status').textContent=key==='streamError'?
    (ru?'Ошибка воспроизведения':'Playback failed'):'';
}
function language(tag){
  const lang=tag==='ru'?'ru':'en';
  document.documentElement.lang=Shared.preferences.read({language:lang,hosts:[]},lang).language;
  ru=document.documentElement.lang==='ru';
  document.querySelector('#info').textContent=(ru?'На устройстве':'On this device')+'   ·   00:24';
  document.querySelector('#title').textContent=ru?'За горизонт':'Beyond the horizon';
  statusText(statusKey);
  button.querySelector('b').textContent=ru?'Смотреть':'Play';
}
language(navigator.language.startsWith('ru')?'ru':'en');
const channel=createChannel(bridgeSchema,packet=>window.KadrHost.postMessage(JSON.stringify(packet)),({type,value})=>{
  if(type==='path') button.disabled=!channel.hasCapability('playback');
  if(type==='controlsExit'||type==='streamError'){
    channel.send('stop',{id:value});
    if(type==='streamError')statusText(type);
  }
});
function receive(packet){
  const error=channel.receive(packet);
  if(!error && packet.type==='ownership')button.disabled=!!channel.owner().id||!channel.hasCapability('playback');
  return error;
}
button.onclick=()=>{
  if(button.disabled)return;
  statusText('');
  button.disabled=true;
  const host='appassets.androidplatform.net';
  const error=channel.send('stream',{id:++nextID,url:'https://'+host+'/demo.mp4',host,
    pathEpoch:channel.state().pathEpoch,time:0,limit:0,wifi:'fast'});
  if(error)button.disabled=false;
};
