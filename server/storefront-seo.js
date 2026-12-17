import fs from 'node:fs';
import {handlePosDeliveryCatalog} from './pos-delivery-catalog.js';
const origin='https://bringness.de';
const categories=['essen','lebensmittel','kiosk','blumen','mode'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const escapeMarkup=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function productUrl(shop,product,category='mode'){const q=new URLSearchParams({category,restaurant:shop});if(product)q.set('product',product);return origin+'/bestellen/?'+q;}
export function productData(shop,item){
  const data={'@context':'https://schema.org','@type':'Product',name:item.name,sku:item.id,url:productUrl(shop.id,item.id,shop.category)};
  if(item.description)data.description=item.description;
  if(typeof item.image==='string' && /^(https:\/\/|\/(?!\/))/.test(item.image))data.image=new URL(item.image,origin).href;
  if(Number.isInteger(item.cents)&&item.cents>0&&!item.depositCents)data.offers={'@type':'Offer',url:data.url,priceCurrency:'EUR',price:(item.cents/100).toFixed(2),seller:{'@type':'Organization',name:shop.name}};
  return data;
}
export function createStorefrontSeo(db,{catalog=handlePosDeliveryCatalog,template=()=>fs.readFileSync(new URL('../apps/web/public/bestellen/index.html',import.meta.url),'utf8')}={}){
  async function read(shop,category){
    const url=new URL('/api/v1/delivery-catalog?mode=delivery&browse=1',origin);
    url.searchParams.set('category',category);
    if(shop)url.searchParams.set('restaurantId',shop);
    let result;
    await catalog({method:'GET',headers:{}},{},url,db,{json(_res,status,data){if(status!==200)throw Error('Public catalog unavailable');result=data;return true;}});
    if(!Array.isArray(result?.restaurants))throw Error('Invalid public catalog');
    return result.restaurants.filter(shop=>shop.id!=='8acc9c2b-3bfe-4d8d-94c2-c2cc6c8f1da8').map(shop=>({...shop,category}));
  }
  function send(req,res,status,content,type='text/html; charset=utf-8'){
    res.writeHead(status,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff',...(status!==200?{'x-robots-tag':'noindex'}:{})});res.end(req.method==='HEAD'?undefined:content);return true;
  }
  return async(req,res)=>{
    const url=new URL(req.url,origin),path=url.pathname,category=url.searchParams.get('category')??'mode';
    const page=['/bestellen/','/bestellen'].includes(path)&&categories.includes(category)&&url.searchParams.has('restaurant')&&url.searchParams.has('product')&&!url.searchParams.has('demo');
    const sitemap=path==='/product-sitemap.xml';
    const feed=path==='/product-feed.xml';
    if(!page&&!sitemap&&!feed)return false;
    if(!['GET','HEAD'].includes(req.method))return send(req,res,405,'Methode nicht erlaubt.');
    try{
      if(sitemap){
        const shopId=url.searchParams.get('restaurant');
        if(shopId){
          if(!uuid.test(shopId)||!categories.includes(category))return send(req,res,404,'Nicht gefunden.');
          const shop=(await read(shopId,category)).find(s=>s.id===shopId);
          if(!shop)return send(req,res,404,'Nicht gefunden.');
          const urls=(shop.menu??[]).map(item=>productUrl(shop.id,item.id,category));
          if(urls.length>50000)throw Error('Sitemap URL limit');
          return send(req,res,200,'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(u=>'<url><loc>'+escapeMarkup(u)+'</loc></url>').join('')+'</urlset>','application/xml; charset=utf-8');
        }
        const urls=[];
        for(const category of categories)for(const shop of await read(null,category))urls.push(origin+'/product-sitemap.xml?'+new URLSearchParams({category,restaurant:shop.id}));
        if(urls.length>50000)throw Error('Sitemap index limit');
        return send(req,res,200,'<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+urls.map(u=>'<sitemap><loc>'+escapeMarkup(u)+'</loc></sitemap>').join('')+'</sitemapindex>','application/xml; charset=utf-8');
      }
      const shopId=url.searchParams.get('restaurant'),itemId=url.searchParams.get('product');
      if(!categories.includes(category)||!uuid.test(shopId??'')||(itemId!==null&&!uuid.test(itemId)))return send(req,res,404,'Produkt oder Shop nicht gefunden.');
      const shop=(await read(shopId,category)).find(s=>s.id===shopId);
      if(!shop)return send(req,res,404,'Produkt oder Shop nicht gefunden.');
      const items=shop.menu??[],item=itemId?items.find(i=>i.id===itemId):null;
      if(itemId&&!item)return send(req,res,404,'Produkt nicht verfügbar.');
      if(feed){
        const tag=(k,v)=>'<g:'+k+'>'+escapeMarkup(v)+'</g:'+k+'>';
        const rows=items.filter(i=>{const d=productData(shop,i);return d.image&&d.description&&d.offers;}).map(i=>{const d=productData(shop,i);return '<item>'+tag('id',shop.id+'_'+i.id)+tag('title',i.name)+tag('description',i.description)+tag('link',d.url)+tag('image_link',d.image)+tag('price',d.offers.price+' EUR')+'</item>';});
        return send(req,res,200,'<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>'+escapeMarkup(shop.name)+'</title><link>'+escapeMarkup(productUrl(shop.id,null,category))+'</link><description>Öffentliche Produktdaten; Versand, Varianten und Verfügbarkeit vor Merchant-Center-Freigabe ergänzen.</description>'+rows.join('')+'</channel></rss>','application/xml; charset=utf-8');
      }
      const canonical=productUrl(shop.id,item?.id,category),title=(item?item.name+' · ':'')+'Bringness';
      const data=productData(shop,item);
      const description=item?.description||`${shop.name}: ${items.length} Artikel im Sortiment ansehen.`;
      let html=template().replace(/<meta name="robots"[^>]*>/,'<meta name="robots" content="index, follow">').replace(/<title>[^<]*<\/title>/,'<title>'+escapeMarkup(title)+'</title>');
      html=html.replace('</head>','<link rel="canonical" href="'+escapeMarkup(canonical)+'"><meta name="description" content="'+escapeMarkup(description)+'"><script id="storefrontProductData" type="application/ld+json">'+JSON.stringify(data).replace(/</g,'\\u003c')+'</script><script src="/brand-logo.js"></script></head>');
      const visible=item?[item]:items;
      const summary='<section id="publicProductSummary"><h1>'+escapeMarkup(item?.name||shop.name)+'</h1>'+visible.map(i=>{const d=productData(shop,i);return '<article><h2><a href="'+escapeMarkup(d.url)+'">'+escapeMarkup(i.name)+'</a></h2>'+(d.image?'<img width="240" src="'+escapeMarkup(d.image)+'" alt="'+escapeMarkup(i.name)+'">':'')+'<p>'+escapeMarkup(i.description||'')+'</p><p>'+escapeMarkup((i.cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'}))+' inkl. MwSt.'+(i.depositCents>0?' zzgl. '+escapeMarkup((i.depositCents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'}))+' Pfand':'')+'</p></article>';}).join('')+'</section>';
      html=html.replace('<main>', '<main>'+summary);
      return send(req,res,200,html);
    }catch{return send(req,res,503,'Produktdaten vorübergehend nicht verfügbar. Bitte erneut versuchen.');}
  };
}
