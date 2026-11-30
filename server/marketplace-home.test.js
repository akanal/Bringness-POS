import test from 'node:test';
import assert from 'node:assert/strict';
import {serveMarketplaceHome} from './marketplace-home.js';
function run(url='/',host='bringness.de',method='GET',mode='pos') {
  const req={url,headers:{host},method},res={writeHead(status,headers){this.status=status;this.headers=headers;},end(body){this.body=body;}};
  return {handled:serveMarketplaceHome(req,res,mode),req,res};
}
test('consumer homepage leads to ordering and preserves search parameters',()=>{
  for(const host of ['bringness.de','www.bringness.de']) {
    for(const [url,location] of [['/','/bestellen/'],['/?q=test','/bestellen/?q=test'],['/index.html','/bestellen/']]) {
      const {handled,res}=run(url,host);
      assert.equal(handled,true);
      assert.equal(res.status,302);
      assert.equal(res.headers.location,location);
      assert.equal(res.body,undefined);
    }
  }
});
test('HEAD is empty; API, POS, other hosts, other modes and writes retain original routes',()=>{
  assert.equal(run('/','bringness.de','HEAD').res.body,undefined);
  for(const url of ['/api/v1/shop/status','/pos/','/service/','/shop/'])assert.equal(run(url).handled,false);
  for(const host of ['bringness-pos.de','bringness-ai.com','bringness.de.evil'])assert.equal(run('/',host).handled,false);
  assert.equal(run('/','bringness.de','POST').handled,false);
  assert.equal(run('/','bringness.de','GET','combined').handled,false);
  const old=run('/pos-info.html?from=shop');assert.equal(old.handled,false);assert.equal(old.req.url,'/index.html?from=shop');
});
