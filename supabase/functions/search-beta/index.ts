import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Pool } from 'https://deno.land/x/postgres@v0.19.3/mod.ts';

const EXA_KEY     = Deno.env.get('EXA_KEY');
const YOU_KEY     = Deno.env.get('YOU_KEY');
const JINA_KEY    = Deno.env.get('JINA_KEY');
const SERPAPI_KEY = Deno.env.get('SERP_API_KEY') || Deno.env.get('SERPAPI_KEY');
const EBAY_APP_ID  = Deno.env.get('EBAY_APP_ID');
const EBAY_CERT_ID = Deno.env.get('EBAY_CERT_ID');
const NEON_URL    = Deno.env.get('NEON_DATABASE_URL');
const NEON_POOL   = NEON_URL ? new Pool(NEON_URL, 3, true) : null;
const EMBED_DIM   = 512;
const SERP_CACHE = new Map<string, { until: number; value: unknown }>();
const SEARCH_LIMITS = new Map<string, { count: number; reset: number }>();
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' };

function clean(s='') { return String(s).replace(/\s+/g,' ').trim(); }
function hostnameOf(u:string) { try { return new URL(u).hostname.replace('www.',''); } catch { return ''; } }
function fav(url:string) { return `https://www.google.com/s2/favicons?sz=32&domain_url=${encodeURIComponent(url)}`; }
function capPerDomain(rows:any[],max=2) { const s:Record<string,number>={}; return rows.filter(r=>{ const d=hostnameOf(r.url); s[d]=(s[d]??0)+1; return s[d]<=max; }); }
function canonicalUrlKey(value:string) {
  try {
    const parsed = new URL(value);
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.length > 1 ? parsed.pathname.replace(/\/+$/, '') : '/';
    return hostname + pathname + parsed.search;
  } catch {
    return value;
  }
}
function dedupe(arr:any[]) {
  const seen = new Set<string>();
  return arr.filter(row => {
    if (!row.url) return false;
    const key = canonicalUrlKey(row.url);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function exaSearch(q:string,opts:{type?:string;numResults?:number;category?:string}={}) {
  if (!EXA_KEY) return null;
  try {
    const body:any={query:q,numResults:opts.numResults??25,type:opts.type??'auto',contents:{summary:{query:q},highlights:{query:q,numSentences:2}}};
    if (opts.category) body.category=opts.category;
    const res=await fetch('https://api.exa.ai/search',{method:'POST',headers:{'x-api-key':EXA_KEY,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8_000)});
    if (!res.ok){console.error('Exa',res.status,await res.text());return null;}
    return await res.json();
  } catch(e){console.error('exaSearch:',e);return null;}
}
function exaToWeb(data:any) { return (data?.results||[]).map((r:any)=>({title:clean(r.title||r.url),url:r.url,desc:clean(r.summary||r.highlights?.join(' ')||r.text?.slice(0,200)||''),thumb:r.image||'',favicon:fav(r.url),source:hostnameOf(r.url),age:r.publishedDate?new Date(r.publishedDate).toLocaleDateString():''})); }
function exaToNews(data:any) { return (data?.results||[]).map((r:any)=>({title:clean(r.title||r.url),url:r.url,desc:clean(r.summary||r.highlights?.join(' ')||''),source:hostnameOf(r.url),age:r.publishedDate?new Date(r.publishedDate).toLocaleDateString():'',thumb:r.image||'',favicon:fav(r.url)})); }

async function youWeb(q:string) {
  if (!YOU_KEY) return [];
  try {
    const res=await fetch(`https://you.com/api/search?q=${encodeURIComponent(q)}&count=15`,{headers:{'X-API-Key':YOU_KEY,'Accept':'application/json'},signal:AbortSignal.timeout(6_000)});
    if (!res.ok){console.error('You.com',res.status);return[];}
    const data=await res.json();
    return (data.web?.results||data.results||data.hits||[]).map((r:any)=>({title:clean(r.title||r.name||''),url:r.url,desc:clean(r.snippet||r.description||''),thumb:r.thumbnail||'',favicon:fav(r.url),source:hostnameOf(r.url),age:''}));
  } catch(e){console.error('youWeb:',e);return[];}
}
async function youNews(q:string) {
  if (!YOU_KEY) return null;
  try {
    const res=await fetch(`https://you.com/api/search?q=${encodeURIComponent(q)}&count=15&sources=news`,{headers:{'X-API-Key':YOU_KEY,'Accept':'application/json'},signal:AbortSignal.timeout(6_000)});
    if (!res.ok) return null;
    const data=await res.json();
    const articles=data.news?.results||data.news||[];
    if (!articles.length) return null;
    return articles.map((r:any)=>({title:clean(r.title||''),url:r.url||r.link,desc:clean(r.description||r.snippet||''),source:r.source||hostnameOf(r.url||r.link||''),age:r.age||r.published_date||'',thumb:r.thumbnail||r.image||'',favicon:fav(r.url||r.link||'')}));
  } catch(e){console.error('youNews:',e);return null;}
}
async function hnNews(q:string) {
  try {
    const res=await fetch(`https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&hitsPerPage=15`,{signal:AbortSignal.timeout(5_000)});
    if (!res.ok) return null;
    const data=await res.json();
    const hits=(data.hits||[]).filter((h:any)=>h.url||h.story_text);
    if (!hits.length) return null;
    return hits.map((h:any)=>({title:clean(h.title||''),url:h.url||`https://news.ycombinator.com/item?id=${h.objectID}`,desc:clean(h.story_text||`${h.points??0} points · ${h.num_comments??0} comments`),source:h.url?hostnameOf(h.url):'news.ycombinator.com',age:h.created_at?new Date(h.created_at).toLocaleDateString():'',thumb:'',favicon:fav(h.url||'https://news.ycombinator.com')}));
  } catch(e){console.error('hnNews:',e);return null;}
}

async function embedQuery(text:string):Promise<number[]|null> {
  if (!JINA_KEY) return null;
  try {
    const res=await fetch('https://api.jina.ai/v1/embeddings',{method:'POST',headers:{'Authorization':`Bearer ${JINA_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:'jina-embeddings-v3',task:'retrieval.query',dimensions:EMBED_DIM,input:[text.slice(0,2000)]}),signal:AbortSignal.timeout(4_000)});
    if (!res.ok) return null;
    return (await res.json()).data?.[0]?.embedding??null;
  } catch { return null; }
}

async function searchNeon(q:string,n=10):Promise<any[]> {
  if (!NEON_POOL) return [];
  let client:any;
  try {
    // Run the indexed full-text lookup while the optional query embedding is generated.
    const [textResult, emb] = await Promise.all([
      (async () => {
        const c = await NEON_POOL.connect();
        try {
          return await c.queryObject<any>(
            `SELECT id,url,domain,title,description,image_url,
               LEFT(body_text,6000) AS snippet,
               ts_rank_cd(search_vector,plainto_tsquery('english',$1),32) AS text_score,
               COALESCE(page_rank,0) AS page_rank
             FROM crawled_pages
             WHERE status='ok'
               AND search_vector @@ plainto_tsquery('english',$1)
             ORDER BY text_score DESC
             LIMIT $2`,
            [q, Math.min(n * 8, 80)]
          );
        } finally {
          c.release();
        }
      })(),
      embedQuery(q)
    ]);
    const candidates = new Map<string,any>();
    const addCandidate = (row:any, score:number) => {
      const key = canonicalUrlKey(row.url);
      if (!key) return;
      const previous = candidates.get(key);
      if (!previous || score > previous._score) candidates.set(key, {
        title:row.title||row.url,
        url:row.url,
        desc:row.description||row.snippet||'',
        thumb:row.image_url||'',
        favicon:fav(row.url),
        source:hostnameOf(row.url),
        age:'',
        _from360:true,
        _score:score
      });
    };
    for (const row of textResult.rows) {
      const textScore = Math.min((Number(row.text_score)||0)*4,1);
      const authorityScore = Math.sqrt(Math.max(0, Math.min(1, Number(row.page_rank)||0)));
      addCandidate(row, 0.76*textScore + 0.24*authorityScore);
    }

    // Add a direct homepage candidate for an exact site-name or domain query.
    // A one-word query only gets this boost when the homepage title matches exactly.
    const navQuery = clean(q).toLowerCase().replace(/^www\./, '');
    const isExplicitDomain = navQuery.includes('.');
    const navHost = isExplicitDomain ? navQuery : `${navQuery}.com`;
    if (navQuery && navQuery.length <= 253 && !navQuery.includes(' ') && /^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/.test(navHost)) {
      let navClient:any;
      try {
        navClient = await NEON_POOL.connect();
        const navResult = await navClient.queryObject<any>(
          `SELECT id,url,domain,title,description,image_url,
             LEFT(body_text,6000) AS snippet,
             ts_rank_cd(search_vector,plainto_tsquery('english',$3),32) AS text_score,
             COALESCE(page_rank,0) AS page_rank
           FROM crawled_pages
           WHERE status='ok'
             AND lower(domain)=lower($1)
             AND url ~ '^https?://[^/]+/?$'
             AND ($2::boolean OR lower(title)=lower($3))
           ORDER BY CASE WHEN url ILIKE 'https://%' THEN 0 ELSE 1 END,
             COALESCE(page_rank,0) DESC,
             last_crawled_at DESC NULLS LAST
           LIMIT 1`,
          [navHost, isExplicitDomain, q]
        );
        if (navResult.rows.length) addCandidate(navResult.rows[0], 1.35);
      } finally {
        if (navClient) navClient.release();
      }
    }

    // Keep the HNSW ordering expression bare so PostgreSQL can use the ANN index.
    if (emb) {
      client = await NEON_POOL.connect();
      try {
        const vector = '[' + emb.join(',') + ']';
        const vectorResult = await client.queryObject<any>(
          `SELECT id,url,domain,title,description,image_url,
             LEFT(body_text,6000) AS snippet,
             ts_rank_cd(search_vector,plainto_tsquery('english',$2),32) AS text_score,
             COALESCE(page_rank,0) AS page_rank,
             1-(embedding <=> $1::vector) AS vector_score
           FROM crawled_pages
           WHERE status='ok' AND embedding IS NOT NULL AND embed_model='jina-v3'
           ORDER BY embedding <=> $1::vector
           LIMIT $3`,
          [vector,q,Math.min(n*4,80)]
        );
        for (const row of vectorResult.rows) {
          const textScore = Math.min((Number(row.text_score)||0)*4,1);
          const vectorScore = Math.max(0,Math.min(1,Number(row.vector_score)||0));
          const pageRank = Number(row.page_rank)||0;
          const authorityScore = Math.sqrt(Math.max(0, Math.min(1, pageRank)));
          addCandidate(row,0.50*vectorScore+0.30*textScore+0.20*authorityScore);
        }
      } finally {
        client.release();
        client = null;
      }
    }
    return capPerDomain(
      [...candidates.values()].sort((a,b)=>b._score-a._score),
      2
    ).slice(0,n);
  } catch(e) {
    console.error('searchNeon:',e);
    return [];
  } finally {
    if (client) client.release();
  }
}

async function queueForCrawl(urls:string[]) {
  if (!urls.length || !NEON_POOL) return;
  let client:any;
  try {
    client = await NEON_POOL.connect();
    const unique = [...new Set(urls.filter((url:string)=>typeof url==='string' && url.startsWith('http')))];
    if (!unique.length) return;
    await client.queryObject(
      `INSERT INTO crawl_queue(url,depth,status,added_at)
       SELECT seed_url,1,'pending',now()
       FROM unnest($1::text[]) AS seeds(seed_url)
       ON CONFLICT(url) DO NOTHING`,
      [unique]
    );
  } catch(e) {
    console.error('queueForCrawl:',e);
  } finally {
    if (client) client.release();
  }
}

let ebayToken:{v:string;exp:number}|null=null;
async function getEbayToken(){if(!EBAY_APP_ID||!EBAY_CERT_ID)return null;if(ebayToken&&ebayToken.exp>Date.now())return ebayToken.v;try{const res=await fetch('https://api.ebay.com/identity/v1/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Authorization':`Basic ${btoa(EBAY_APP_ID+':'+EBAY_CERT_ID)}`},body:'grant_type=client_credentials&scope=https://api.ebay.com/oauth/api_scope',signal:AbortSignal.timeout(8_000)});if(!res.ok)return null;const d=await res.json();if(!d.access_token)return null;ebayToken={v:d.access_token,exp:Date.now()+(d.expires_in-60)*1000};return ebayToken.v;}catch{return null;}}
async function ebayShopping(q:string){const tok=await getEbayToken();if(!tok)return null;try{const res=await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?q=${encodeURIComponent(q)}&limit=15`,{headers:{'Authorization':`Bearer ${tok}`,'X-EBAY-C-MARKETPLACE-ID':'EBAY_US'},signal:AbortSignal.timeout(8_000)});if(!res.ok)return null;const d=await res.json();return(d.itemSummaries||[]).map((it:any)=>({title:clean(it.title||''),url:it.itemWebUrl||it.itemHref||'',price:it.price?`$${it.price.value}`:'',rating:null,reviews:null,source:'eBay',thumb:it.image?.imageUrl||it.thumbnailImages?.[0]?.imageUrl||'',desc:it.condition||''}));}catch{return null;}}
function cachedSerp<T>(key:string):T|null {
  const entry=SERP_CACHE.get(key);
  if(!entry)return null;
  if(Date.now()>entry.until){SERP_CACHE.delete(key);return null;}
  return entry.value as T;
}
function saveSerpCache(key:string,value:unknown,ttl=60_000) {
  if(SERP_CACHE.size>250){
    const now=Date.now();
    for(const [cacheKey,entry] of SERP_CACHE)if(now>entry.until)SERP_CACHE.delete(cacheKey);
    if(SERP_CACHE.size>250)SERP_CACHE.clear();
  }
  SERP_CACHE.set(key,{value,until:Date.now()+ttl});
}
async function serpapiRequest(engine:string,params:Record<string,string>={}) {
  if(!SERPAPI_KEY)throw new Error('SERP_API_KEY is not configured.');
  const url=new URL('https://serpapi.com/search');
  url.searchParams.set('engine',engine);url.searchParams.set('api_key',SERPAPI_KEY);url.searchParams.set('output','json');
  for(const [key,value] of Object.entries(params))if(value)url.searchParams.set(key,value);
  const res=await fetch(url,{signal:AbortSignal.timeout(12_000)});
  const data=await res.json().catch(()=>({}));
  if(!res.ok||data.error)throw new Error('SerpApi '+engine+' failed ('+res.status+').');
  return data;
}
function productPrice(item:any) {
  if(typeof item?.price==='string')return clean(item.price);
  if(typeof item?.price==='number')return '$'+item.price;
  if(item?.price&&typeof item.price==='object')return clean(item.price.raw||item.price.value||item.price.formatted||'');
  if(item?.extracted_price!=null)return '$'+item.extracted_price;
  return clean(item?.price_text||'');
}
function ebayIdFromUrl(value:string) {
  try{const url=new URL(value);if(!/(^|\.)ebay\.com$/i.test(url.hostname))return '';const match=url.pathname.match(/\/itm\/(?:[^/]+\/)?(\d{8,})/i);return match?match[1]:'';}catch{return '';}
}
function normalizeShoppingItem(item:any,provider:string,label:string) {
  const url=clean(item?.product_link||item?.link||item?.product_url||item?.url||'');
  const title=clean(item?.title||item?.name||item?.product_name||'');
  if(!title||!/^https?:\/\//i.test(url))return null;
  const id=clean(item?.product_id||item?.asin||item?.sku_id||item?.tcin||'')||(provider==='ebay'?ebayIdFromUrl(url):'');
  const rating=item?.rating??item?.reviews?.rating??null;
  const reviews=item?.reviews_count??item?.reviews??item?.ratings_total??null;
  return {title,url,price:productPrice(item),rating:rating==null?null:(Number.isFinite(Number(rating))?Number(rating):null),reviews:reviews==null?null:(Number.isFinite(Number(reviews))?Number(reviews):null),source:label,provider,productId:provider==='ebay'?id:'',thumb:clean(item?.thumbnail||item?.thumbnail_url||item?.image||item?.image_url||''),desc:clean(item?.snippet||item?.description||item?.condition||item?.brand||'')};
}
function shoppingRows(data:any) {
  const rows=data?.shopping_results||data?.organic_results||data?.products||data?.results||[];
  return Array.isArray(rows)?rows:[];
}
async function serpapiShopping(q:string) {
  const cacheKey='shopping:'+q.toLowerCase();const hit=cachedSerp<any>(cacheKey);if(hit)return hit;
  const engines=[
    {id:'amazon',label:'Amazon',params:{k:q,amazon_domain:'amazon.com'}},
    {id:'best_buy',label:'Best Buy',params:{q,country:'us'}},
    {id:'bing_shopping',label:'Bing Shopping',params:{q,mkt:'en-US'}},
    {id:'ebay',label:'eBay',params:{_nkw:q,ebay_domain:'ebay.com'}},
    {id:'target',label:'Target',params:{q}},
    {id:'walmart',label:'Walmart',params:{query:q,walmart_domain:'walmart.com'}},
    {id:'google_shopping',label:'Google Shopping',params:{q}},
  ];
  const responses=await Promise.allSettled(engines.map(engine=>serpapiRequest(engine.id,engine.params)));
  const shopping:any[]=[];const shoppingProviders:Record<string,{status:string;count:number}>={};
  responses.forEach((result,index)=>{const engine=engines[index];if(result.status==='rejected'){shoppingProviders[engine.id]={status:'unavailable',count:0};return;}const rows=shoppingRows(result.value);const normalized=rows.map((item:any)=>normalizeShoppingItem(item,engine.id,engine.label)).filter(Boolean).slice(0,8);shoppingProviders[engine.id]={status:'ok',count:normalized.length};shopping.push(...normalized);});
  const seen=new Set<string>();const products=shopping.filter(item=>{const key=canonicalUrlKey(item.url);if(!key||seen.has(key))return false;seen.add(key);return true;}).slice(0,48);
  if(!products.length){const fallback=await ebayShopping(q);if(fallback?.length){for(const item of fallback)item.provider='ebay-api';products.push(...fallback);shoppingProviders.ebay_api={status:'ok',count:fallback.length};}}
  const value={shopping:products,shoppingProviders};saveSerpCache(cacheKey,value,90_000);return value;
}
async function serpapiEbayProduct(productId:string) {
  const id=clean(productId,100);if(!/^\d{8,20}$/.test(id))throw new Error('A valid eBay item ID is required.');
  const cacheKey='ebay-product:'+id;const hit=cachedSerp<any>(cacheKey);if(hit)return hit;
  const data=await serpapiRequest('ebay_product',{product_id:id,ebay_domain:'ebay.com'});
  const product=data?.product_results||data?.product_result||data?.product||{};
  const images=Array.isArray(product.images)?product.images.map((value:any)=>clean(typeof value==='string'?value:value?.link||value?.url||'')).filter(Boolean):[];
  const features=Array.isArray(product.highlights)?product.highlights.map((value:any)=>clean(value)).filter(Boolean).slice(0,8):[];
  const value={title:clean(product.title||product.name||'eBay item'),price:productPrice(product),rating:product.rating??null,reviews:product.reviews??product.reviews_count??null,description:clean(product.description||product.subtitle||'',1800),brand:clean(product.brand||'',160),condition:clean(product.condition||'',100),seller:clean(product.seller?.name||product.seller||'',160),image:images[0]||clean(product.thumbnail||''),features,link:clean(product.link||product.product_link||('https://www.ebay.com/itm/'+id),1200)};
  saveSerpCache(cacheKey,value,5*60_000);return value;
}
function normalizeSerpWeb(data:any,engine:string) {
  const rows=data?.organic_results||data?.web_results||data?.results||[];const label=engine==='brave'?'Brave':engine==='bing'?'Bing':'Google';
  return (Array.isArray(rows)?rows:[]).slice(0,15).map((row:any)=>{const url=clean(row?.link||row?.url||'');return {title:clean(row?.title||url),url,desc:clean(row?.snippet||row?.description||row?.content||''),thumb:clean(row?.thumbnail||row?.image||''),favicon:row?.favicon||fav(url),source:(hostnameOf(url)||clean(row?.source||''))+' · '+label,age:clean(row?.date||row?.published||row?.age||'')};}).filter(row=>row.title&&/^https?:\/\//i.test(row.url));
}
async function serpapiWeb(q:string) {
  const cacheKey='web:'+q.toLowerCase();
  const hit=cachedSerp<any[]>(cacheKey);
  if(hit)return hit;
  if(!SERPAPI_KEY)return [];
  const engines=['brave','bing','google'];
  const settled=await Promise.allSettled(engines.map(engine=>serpapiRequest(engine,{q})));
  const rows:any[]=[];
  settled.forEach((result,index)=>{if(result.status==='fulfilled')rows.push(...normalizeSerpWeb(result.value,engines[index]));});
  saveSerpCache(cacheKey,rows,60_000);
  return rows;
}

function searchRateAllowed(req:Request,tab:string) {
  const ip=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')?.split(',')[0].trim()||'unknown';
  const limit=tab==='shopping'?8:tab==='product-details'?24:tab==='news'?20:18;
  const key=ip+':'+tab;
  const now=Date.now();
  const entry=SEARCH_LIMITS.get(key);
  if(!entry||now>entry.reset){SEARCH_LIMITS.set(key,{count:1,reset:now+60_000});return true;}
  if(entry.count>=limit)return false;
  entry.count++;
  return true;
}

Deno.serve(async(req)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:CORS});
  try{
    const{q,tab='web',page=1,safe='moderate',product_id}=await req.json();
    if(!['web','news','shopping','product-details'].includes(tab))return new Response(JSON.stringify({error:'Unsupported search tab'}),{status:400,headers:{...CORS,'Content-Type':'application/json'}});
    if(!searchRateAllowed(req,tab))return new Response(JSON.stringify({error:'Too many searches. Please try again shortly.'}),{status:429,headers:{...CORS,'Content-Type':'application/json'}});
    if(tab==='product-details'){
      const details=await serpapiEbayProduct(clean(product_id||''));
      return new Response(JSON.stringify({product_details:details,tab}),{headers:{...CORS,'Content-Type':'application/json'}});
    }
    if(!q?.trim())return new Response(JSON.stringify({error:'Missing q'}),{status:400,headers:{...CORS,'Content-Type':'application/json'}});

    if(tab==='news'){
      const[exaData,youArticles]=await Promise.all([exaSearch(q,{type:'neural',numResults:20,category:'news'}),youNews(q)]);
      let articles:any[]|null=null;
      if(exaData?.results?.length)articles=exaToNews(exaData);
      else if(youArticles?.length)articles=youArticles;
      else articles=await hnNews(q);
      if(!articles?.length){const idx=await searchNeon(q,12);articles=idx.map(r=>({title:r.title,url:r.url,desc:r.desc,source:hostnameOf(r.url),age:'',thumb:r.thumb||'',favicon:r.favicon}));}
      return new Response(JSON.stringify({news:articles||[],tab:'news',q}),{headers:{...CORS,'Content-Type':'application/json'}});
    }

    if(tab==='shopping'){
      const result=await serpapiShopping(q);
      let products=result.shopping;
      if(!products.length){const rows=await searchNeon(q,15);products=rows.map(r=>({title:r.title,url:r.url,price:'',rating:null,reviews:null,source:hostnameOf(r.url),thumb:r.thumb||'',desc:r.desc}));}
      return new Response(JSON.stringify({shopping:products,shoppingProviders:result.shoppingProviders,tab:'shopping',q}),{headers:{...CORS,'Content-Type':'application/json'}});
    }

    // WEB — 360 index, Exa, You.com and SerpApi engines in parallel
    const[indexResults,exaData,youData,serpResults]=await Promise.all([searchNeon(q,10),exaSearch(q,{type:'auto',numResults:30}),youWeb(q),serpapiWeb(q)]);
    const exaResults=exaToWeb(exaData);
    const external=dedupe([...exaResults,...youData,...serpResults]);
    queueForCrawl(external.filter(r=>!indexResults.find((x:any)=>x.url===r.url)).map(r=>r.url).slice(0,30));
    const web=dedupe([...indexResults,...external]);
    return new Response(JSON.stringify({web,images:[],kp:null,paa:[],tab:'web',countText:web.length?`${web.length} result${web.length!==1?'s':''}`:'' ,currentPage:page,totalPages:1}),{headers:{...CORS,'Content-Type':'application/json'}});

  }catch(err){
    return new Response(JSON.stringify({error:String(err)}),{status:500,headers:{...CORS,'Content-Type':'application/json'}});
  }
});
