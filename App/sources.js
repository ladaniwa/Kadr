// Declarative source adapters. Never download executable code from a website.
const Sources=(()=>{
  const catalog=[
    {name:'Rezka',host:'rezka.fi',adapter:'episodes'},
    {name:'KinoGo',host:'kinogo.luxury'},
    {get name(){return t('mosfilm')},host:'www.mosfilm.ru',path:'/cinema/'},
    {name:'HDRezka',host:'act.hdrezka.inc',adapter:'episodes',path:'/filmy/'},
    {name:'Wikimedia Commons',host:'commons.wikimedia.org',path:'/wiki/Category:Films'},
    {name:'Blender Studio',host:'studio.blender.org',path:'/films/'},
    {name:'Korean Film Archive',host:'www.kmdb.or.kr',path:'/eng/main'}
  ];
  // Host-specific selectors are data, never scripts from a provider.
  function adapter(host){
    const preset=catalog.find(s=>s.host===host);
    return preset?.adapter||'html5';
  }
  return {catalog,adapter, home(host){
    if(!host)return '';
    return 'https://'+host+(catalog.find(s=>s.host===host)?.path||'/');
  }};
})();
const catalog=Sources.catalog;
const home=()=>Sources.home(prefs.host);
