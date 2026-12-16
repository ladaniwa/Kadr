'use strict';
const assert=require('node:assert/strict');
module.exports=file=>{
  const hosts=name=>[...new Set(file(name).trim().split(/\s+/))].map(host=>{
    assert(/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host),'Invalid filter host');
    return host;
  });
  const block=(pattern,extra={})=>({trigger:{'url-filter':pattern,...extra},action:{type:'block'}});
  const exact=host=>'^https?://'+host.replaceAll('.','\\.')+'/';
  const core=hosts('domains.txt');
  // Keep the high-priority rules independent of the larger exact-host list.
  const filters=core.flatMap(host=>[block(exact(host)),block('^https?://[a-z0-9.-]+\\.'+host.replaceAll('.','\\.')+'/')]);
  for(const path of ['yandex.ru/ads/','yandex.ru/an/','mc.yandex.ru/watch/']){
    filters.push(block(exact(path.split('/')[0])+path.split('/').slice(1).join('/')));
  }
  const endpoint='^https?://[^/]+/';
  for(const type of ['vast','vpaid','vmap','preroll','midroll','postroll','adv-vast','vastadvert','video-ads','clickunder','popunder']){
    // Match complete URL path components only, including extensions and query strings.
    filters.push(block(endpoint+type+'[./?]'));
    filters.push(block(endpoint+'[^?]+/'+type+'[./?]'));
    filters.push(block(endpoint+type+'$'));
  }
  for(const host of ['vast','vpaid','adserver','ads','adservice','adclick','preroll','popunder']){
    filters.push(block('^https?://'+host+'\\.'));
  }
  filters.push(block(endpoint+'point/\\?method=video_link&xl='));
  filters.push(block(endpoint+'help/aHR0c',{'if-domain':['*rezka.fi','*rezka.ag']}));
  filters.push(block(endpoint+'[^?]*[?&]ad_type=preroll'));
  filters.push(block(endpoint+'[^?]*\\?[^#]*[&]ad_type=preroll'));
  const extended=hosts('adaway-domains.txt').filter(host=>!core.some(d=>d===host||host.endsWith('.'+d)))
    .map(host=>block(exact(host)));
  return {filters,extended};
};
