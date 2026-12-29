'use strict';
const $=s=>document.querySelector(s),IA='https://archive.org';
const el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k);return e};
const N=window.noodle&&window.noodle.storage?window.noodle:null;
const store={async get(k,d){try{const v=N?await N.storage.get(k):JSON.parse(localStorage.getItem(k));return v??d}catch{return d}},
 // Writes to one key go out one at a time, newest last, so a quick second save is never overtaken.
 _q:{},set(k,v){const j=JSON.stringify(v),q=this._q;return q[k]=(q[k]||Promise.resolve()).then(async()=>{try{N?await N.storage.set(k,JSON.parse(j)):localStorage.setItem(k,j)}catch(e){console.warn('save failed',k,e);toast('That could not be saved.')}})}};
let saved={},moments=[],progress={},seen=[];
const fmt=s=>{s=Math.max(0,Math.floor(s||0));const h=s/3600|0,m=(s%3600)/60|0,x=String(s%60).padStart(2,'0');return h?`${h}:${String(m).padStart(2,'0')}:${x}`:`${m}:${x}`};
const era=y=>!y||y<1930?'e0':y<1940?'e1':y<1950?'e2':'e3';
const first=v=>Array.isArray(v)?v[0]:v;
const cleanTitle=t=>String(first(t)||'Untitled').replace(/\.(avi|mp4|mpe?g|mkv)$/i,'').replace(/_/g,' ').replace(/\s*[\(\[][^)\]]*\b(1[89]\d\d)\b[^)\]]*[\)\]]/g,'').replace(/\s+-?\s*1[89]\d\d$/,'').replace(/\s+/g,' ').trim()||String(first(t));
const plain=h=>{const d=new DOMParser().parseFromString([].concat(h||'').join('\n').replace(/<br\s*\/?>|<\/(p|div)>/gi,'\n'),'text/html');return d.body.textContent.replace(/\n{3,}/g,'\n\n').trim()};
const img=id=>`${IA}/services/img/${encodeURIComponent(id)}`;
let slots=5;const line=[];
async function getJSON(u,tries=2){if(slots>0)slots--;else await new Promise(r=>line.push(r));try{return await fetchJSON(u,tries)}finally{line.length?line.shift()():slots++}}
async function fetchJSON(u,tries){for(let i=0;;i++){const c=new AbortController(),t=setTimeout(()=>c.abort(),25000);try{const r=await fetch(u,{signal:c.signal});if(!r.ok)throw Error('HTTP '+r.status);return await r.json()}catch(e){if(i>=tries-1)throw e;await new Promise(r=>setTimeout(r,700))}finally{clearTimeout(t)}}}

/* ---------- catalogue ---------- */
const CLEAN=' AND NOT subject:(erotic OR nudity OR nudie OR sexploitation OR exploitation OR porn OR adult) AND NOT title:(sex OR nude OR nudist OR striptease OR burlesque)';
const GENRES={'All features':'collection:feature_films','Silent':'collection:silent_films','Film noir':'collection:feature_films AND subject:"film noir"','Horror and sci-fi':'collection:SciFi_Horror','Comedy':'collection:Comedy_Films','Westerns':'collection:feature_films AND subject:western','Cartoons':'collection:animationandcartoons','Vintage shorts':'collection:prelinger'};
const DECADES={'Any year':[1890,1969],'Before 1920':[1890,1919],'1920s':[1920,1929],'1930s':[1930,1939],'1940s':[1940,1949],'1950s':[1950,1959],'1960s':[1960,1969]};
const SORTS={'Popular':'downloads desc','Best reviewed':'avg_rating desc','Oldest first':'year asc'};
async function find({q='',genre='All features',decade='Any year',sort='Popular',rows=48,page=1,min=0}){
 const [a,b]=DECADES[decade],words=q.replace(/[^\p{L}\p{N}\s']/gu,' ').trim();
 let s=(words?'(collection:feature_films OR collection:silent_films OR collection:SciFi_Horror OR collection:Comedy_Films OR collection:animationandcartoons OR collection:prelinger)':'('+GENRES[genre]+')')+` AND mediatype:movies`+(words?' AND NOT subject:(porn OR pornography)':CLEAN);
 // Many uploads carry only a date, not a year. A search covers every year unless a decade is chosen.
 if(!words||decade!=='Any year')s+=` AND (year:[${a} TO ${b}] OR date:[${a}-01-01 TO ${b}-12-31])`;
 if(words)s+=` AND (${words.split(/\s+/).filter(w=>!/^(AND|OR|NOT)$/.test(w)).join(' AND ')})`;
 if(sort==='Best reviewed')min=Math.max(min,8);if(min)s+=` AND num_reviews:[${min} TO 99999]`;
 const p=new URLSearchParams({q:s,'fl[]':'identifier,title,year,date,avg_rating,num_reviews,downloads,creator','sort[]':SORTS[sort],rows,page,output:'json'});
 const r=(await getJSON(`${IA}/advancedsearch.php?${p}`)).response;if(!r)throw Error('The Archive returned no results');
 const names=new Set();
 return{total:r.numFound,raw:r.docs.length,films:r.docs.map(d=>({id:d.identifier,title:cleanTitle(d.title),year:+first(d.year)||+String(first(d.date)||'').slice(0,4)||0,rating:+d.avg_rating||0,reviews:+d.num_reviews||0})).filter(f=>{const k=f.title.toLowerCase().replace(/^the /,'').replace(/[^\p{L}\p{N}]/gu,'');if(names.has(k))return false;names.add(k);return true})};
}
const seconds=l=>{if(!l)return 0;const p=String(l).split(':').map(Number);return p.some(isNaN)?0:p.reduce((a,b)=>a*60+b,0)};
const metaCache=new Map();
function details(id){if(!metaCache.has(id)){const p=getJSON(`${IA}/metadata/${encodeURIComponent(id)}`).then(d=>parse(id,d));p.catch(()=>metaCache.delete(id));metaCache.set(id,p)}return metaCache.get(id)}
function parse(id,d){
 if(!d.metadata||!d.files)throw Error('This film is no longer on the Archive');
 const url=n=>`${IA}/download/${encodeURIComponent(id)}/${n.split('/').map(encodeURIComponent).join('/')}`;
 const base=n=>n.replace(/\.[^.]+$/,'').replace(/(_512kb|\.ia|_edit|_archive)$/i,'');
 const vids=d.files.filter(f=>/\.(mp4|m4v)$/i.test(f.name)&&!f.private).map(f=>({name:f.name,base:base(f.name),url:url(f.name),direct:d.server&&d.dir?`https://${d.server}${d.dir}/${f.name.split('/').map(encodeURIComponent).join('/')}`:null,len:seconds(f.length),size:+f.size||0,h:+f.height||0})).map(v=>({...v,mbps:v.len?v.size*8/v.len/1e6:0}));
 if(!vids.length)throw Error('This one has no version that can stream');
 const groups=new Map();for(const v of vids){if(!groups.has(v.base))groups.set(v.base,[]);groups.get(v.base).push(v)}
 let parts=[...groups].map(([name,src])=>({name,len:Math.max(...src.map(s=>s.len)),src:src.sort((a,b)=>b.h-a.h||b.size-a.size)}));
 const longest=parts.reduce((a,b)=>b.len>a.len?b:a);
 // DVD rips carry the whole film plus its chunks: when the longest covers the rest, it is the film.
 const rest=parts.filter(p=>p!==longest&&p.len>60),sum=rest.reduce((a,p)=>a+p.len,0);
 parts=(sum&&Math.abs(sum-longest.len)<longest.len*.05)||!sum?[longest]:parts.filter(p=>p.len>60).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
 if(!parts.length)parts=[longest];
 for(const p of parts){p.stills=d.files.filter(f=>f.name.startsWith(`${id}.thumbs/${p.name}_`)).map(f=>({t:+(f.name.match(/_(\d+)\.jpg$/)||[])[1],url:url(f.name)})).filter(s=>!isNaN(s.t)&&(!p.len||s.t<=p.len)).sort((a,b)=>a.t-b.t);
  p.subs=d.files.filter(f=>/\.(srt|vtt)$/i.test(f.name)&&(parts.length===1||f.name.startsWith(p.name))).map(f=>({name:/asr/i.test(f.name)?'Automatic subtitles (rough)':'Subtitles: '+f.name.replace(/\.(srt|vtt)$/i,'').slice(-18),url:url(f.name)}))}
 const m=d.metadata;
 return{id,title:cleanTitle(m.title),year:+String(first(m.year)||first(m.date)||'').slice(0,4)||0,by:[].concat(m.director||m.creator||[]).join(', '),desc:plain(m.description),parts,main:parts.length===1?0:Math.max(0,parts.indexOf(longest))};
}
// The best picture that streams comfortably; the rest stay available as fallbacks.
const pick=p=>{const i=p.src.findIndex(s=>s.mbps&&s.mbps<=4);return i<0?p.src.length-1:i};
const near=(st,t)=>st.reduce((a,s)=>!a||Math.abs(s.t-t)<Math.abs(a.t-t)?s:a,null);

/* ---------- cards ---------- */
// The Archive's own thumbnail is usually the credits, so visible cards swap in a still from inside the film.
let stillOf={},busy=0,waiting=[],stillTimer;
const pump=()=>{while(busy<3&&waiting.length){const j=waiting.shift();if(!j.el.isConnected)continue;busy++;details(j.f.id).then(d=>{const p=d.parts[d.main],s=near(p.stills,p.len*.38);stillOf[j.f.id]=s?s.url:'';if(s)j.use(s.url);clearTimeout(stillTimer);stillTimer=setTimeout(()=>{const k=Object.entries(stillOf).slice(-1500);stillOf=Object.fromEntries(k);store.set('stills',stillOf)},1500)}).catch(e=>{if(/^This/.test(e.message))j.el.remove()}).finally(()=>{busy--;pump()})}};
const eye=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){eye.unobserve(e.target);waiting.push(e.target._job);pump()}});
const brief=f=>({id:f.id,title:f.title,year:f.year});
function card(f,o={}){
 let still=o.img||stillOf[f.id]||img(f.id);const im=el('img',{src:still,loading:'lazy',alt:'',draggable:false}),pic=el('div',{className:'pic'},im);
 if(o.pct)pic.append(el('i',{style:`width:${Math.min(100,o.pct)}%`}));
 const b=el('button',{className:'film',onclick:()=>o.go?o.go():openSheet(f)},pic,el('strong',{textContent:f.title}),el('small',{textContent:o.sub??[f.year||'',f.reviews>2?`${f.rating.toFixed(1)} from ${f.reviews} reviews`:''].filter(Boolean).join(', ')}));
 if(!o.go){let st=null,over=false,line,timer; // drag the pointer across a card to skim the film
  pic.onpointerenter=e=>{if(e.pointerType==='touch')return;over=true;timer=setTimeout(()=>details(f.id).then(d=>{st=d.parts[d.main].stills;if(over&&st.length){for(const s of st)new Image().src=s.url;pic.append(line=el('b'))}}).catch(()=>{}),350)};
  pic.onpointermove=e=>{if(!st||!st.length||!line)return;const r=pic.getBoundingClientRect(),x=Math.min(.999,Math.max(0,(e.clientX-r.left)/r.width));im.src=st[x*st.length|0].url;line.style.left=x*100+'%'};
  pic.onpointerleave=()=>{over=false;clearTimeout(timer);line?.remove();line=null;im.src=still}}
 if(!o.img&&stillOf[f.id]===undefined){b._job={f,el:b,use:u=>{still=u;if(!b.matches(':hover'))im.src=u}};eye.observe(b)}
 return b}
const rail=(title,cards)=>el('div',{className:'shelf'},el('h2',{textContent:title}),el('div',{className:'rail'},...cards));

/* ---------- now showing ---------- */
let pool=[],now=null,ready=null,front=$('#va'),rear=$('#vb'),stageRun=0;
let away=false;                                          // the window is closed but the noodlet runs on
const stageVisible=()=>!away&&!$('#home').hidden&&$('#player').hidden&&$('#sheet').hidden&&!document.hidden;
const drop=x=>{x.onseeked=x.onerror=x.onloadedmetadata=null;x.removeAttribute('src');x.load()};
function stopPreparing(){if(ready){ready=null;drop(rear)}}
async function candidate(){for(let i=0;i<8;i++){
 let f=pool.find(x=>!seen.includes(x.id));if(!f){seen=[];f=pool[Math.random()*pool.length|0]}if(!f)break;
 seen.push(f.id);seen=seen.slice(-150);
 try{const d=await details(f.id),p=d.parts[d.main];if(p.len<240)continue;store.set('seen',seen);return{f,d,t:p.len*(.12+Math.random()*.6)}}catch(e){console.warn('skipped',f.id,e.message)}}
 throw Error('The Archive is slow right now')}
// A film's index alone is a few megabytes, so the title and a still go up first and the picture fades in when it arrives.
async function cue(video){const n=await candidate(),p=n.d.parts[n.d.main],s=p.src[pick(p)];
 n.loaded=new Promise((ok,no)=>{let direct=!!s.direct;video.onloadedmetadata=()=>{video.currentTime=n.t};video.onseeked=()=>{video.onseeked=null;ok()};
  video.onerror=()=>{if(direct){direct=false;video.src=s.url;video.load()}else no(Error('unplayable'))};video.preload='auto';video.src=direct?s.direct:s.url;video.load()});
 n.loaded.catch(()=>{});return n}
async function showNext(){
 const run=++stageRun,b=$('#hnext');b.disabled=true;b.textContent='Finding one…';
 try{const n=ready?await ready:await cue(rear);ready=null;if(run!==stageRun)return;
  [front,rear]=[rear,front];now=n;rear.classList.remove('on');front.classList.remove('on');drop(rear);
  const st=near(n.d.parts[n.d.main].stills,n.t);$('#soft').style.backgroundImage=`url("${st?st.url:img(n.f.id)}")`;
  $('#ht').textContent=n.f.title;$('#ht').className=era(n.f.year);
  $('#hm').textContent=[n.f.year||'',n.d.by.slice(0,60),fmt(n.d.parts[n.d.main].len)].filter(Boolean).join('  ·  ');$('#hd').textContent=n.d.desc.replace(/\s+/g,' ').slice(0,260);label($('#hsave'),n.f.id);
  n.loaded.then(()=>{if(now!==n)return;front.classList.add('on');syncStage();setTimeout(prefetch,2500)},()=>{if(now===n&&stageVisible())showNext()});
 }catch(e){ready=null;if(!now){$('#ht').textContent='Nothing on yet';$('#hm').textContent=e.message+'. Try again, or browse below.'}}
 finally{if(run===stageRun){b.disabled=false;b.textContent='Something else'}}}
const prefetch=()=>{if(!ready&&now&&stageVisible()){const p=ready=cue(rear);p.catch(()=>{if(ready===p)ready=null})}};
const syncStage=()=>{if(now)stageVisible()?front.play().catch(()=>{}):front.pause()};
document.addEventListener('visibilitychange',syncStage);

const SHELVES=[['Dark streets','Film noir'],['Before sound','Silent'],['Things from beyond','Horror and sci-fi'],['Comedies','Comedy'],['Out west','Westerns'],['Cartoons','Cartoons'],['Lessons in modern living','Vintage shorts']];
async function drawShelves(){
 const box=$('#shelves');box.replaceChildren();
 const slot=el('div',{id:'cont'});box.append(slot);drawContinue();
 const cache=await store.get('shelves',{});
 for(const[title,genre]of SHELVES){const s=el('div');box.append(s);(async()=>{
  try{let c=cache[genre];if(!c||Date.now()-c.at>864e5){c={at:Date.now(),films:(await find({genre,rows:60,min:genre==='Vintage shorts'?3:4})).films};cache[genre]=c;await store.set('shelves',cache)}
   const day=Date.now()/864e5|0,o=c.films.map((f,i)=>[((i*7919+day*104729)%997),f]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]); // a fresh order each day
   s.replaceWith(rail(title,o.slice(0,20).map(f=>card(f))))}
  catch(e){s.replaceWith(el('div',{className:'shelf'},el('h2',{textContent:title}),el('p',{className:'empty',textContent:'This shelf could not be loaded. It will try again next time.'})))}})()}}
const continuing=()=>Object.values(progress).filter(p=>p.t>30&&p.d&&p.t<p.d*.95).sort((a,b)=>b.at-a.at);
const contCard=p=>card(p.film,{pct:p.t/p.d*100,sub:`${fmt(p.d-p.t)} left`,go:()=>play(p.film,{part:p.part,t:p.t})});
function drawContinue(){const c=continuing(),s=$('#cont');s&&s.replaceChildren(...(c.length?[rail('Keep watching',c.slice(0,12).map(contCard))]:[]))}

/* ---------- browse ---------- */
const B={genre:'All features',decade:'Any year',sort:'Popular',q:'',page:1};let bRun=0;
function chips(box,opts,key){$(box).replaceChildren(...Object.keys(opts).map(k=>el('button',{textContent:k,className:B[key]===k?'on':'',onclick:()=>{B[key]=k;if(key==='genre'){B.q='';$('#q').value=''}browse()}})))}
async function browse(more){
 const run=++bRun;if(!more){B.page=1;$('#results').replaceChildren()}
 chips('#genres',GENRES,'genre');chips('#decades',DECADES,'decade');chips('#sorts',SORTS,'sort');if(B.q)document.querySelectorAll('#genres .on').forEach(x=>x.className='');
 $('#count').textContent='Looking…';$('#more').hidden=true;
 try{const r=await find({...B});if(run!==bRun)return;$('#results').append(...r.films.map(f=>card(f)));
  $('#count').textContent=r.total?`${r.total.toLocaleString()} ${B.q?`results for “${B.q}”`:'films'}`:`Nothing found${B.q?` for “${B.q}”`:''}. Try fewer words or another decade.`;$('#more').hidden=B.page*48>=r.total}
 catch(e){if(run===bRun){$('#count').textContent='The Internet Archive did not answer. Try again in a moment.';$('#more').hidden=!more;if(more)B.page--}}}
$('#more').onclick=()=>{B.page++;browse(true)};
$('#search').onsubmit=e=>{e.preventDefault();const t=$('#q').value.trim(),m=t.match(/archive\.org\/(?:details|download|embed)\/([^\/?#\s]+)/i);if(m){$('#q').value='';$('#q').blur();return openLink(decodeURIComponent(m[1]))}B.q=t;B.decade='Any year';view('browse')};

/* ---------- my films ---------- */
function drawMine(){
 const box=$('#mine'),c=continuing(),s=Object.values(saved).sort((a,b)=>b.at-a.at);box.replaceChildren();
 const block=(t,cards,empty)=>box.append(el('div',{className:'block'},el('h2',{textContent:t}),cards.length?el('div',{className:'grid'},...cards):el('p',{className:'empty',textContent:empty})));
 if(c.length)block('Keep watching',c.map(contCard));
 block('Saved films',s.map(x=>card(x.film)),'Press Save on any film and it will wait for you here.');
 block('Moments',[...moments].reverse().map(m=>{const k=card(m.film,{img:m.img,sub:`${fmt(m.t)}${m.note?' · '+m.note:''}`,go:()=>play(m.film,{part:m.part,t:m.t})});
  return el('div',{},k,el('button',{textContent:'Remove',style:'margin-top:6px;padding:3px 9px;font-size:12px',onclick:()=>{moments=moments.filter(x=>x!==m);store.set('moments',moments);drawMine()}}))}),'While a film plays, press B to bookmark the moment you are at.')}
const label=(b,id)=>{b.textContent=saved[id]?'Saved':'Save';b.setAttribute('aria-pressed',!!saved[id])};
function toggleSave(f,b){if(saved[f.id])delete saved[f.id];else saved[f.id]={film:brief(f),at:Date.now()};store.set('saved',saved);label(b,f.id);if(now&&now.f.id===f.id)label($('#hsave'),f.id)}

/* ---------- film sheet ---------- */
async function openSheet(f){
 const p=$('#sheet .panel');$('#sheet').hidden=false;$('#sheet').scrollTop=0;syncStage();
 const sv=el('button');label(sv,f.id);sv.onclick=()=>toggleSave(f,sv);
 const go=el('button',{className:'main',textContent:'Watch',disabled:true}),row=el('div',{className:'row'},go,sv,el('button',{textContent:'Close',onclick:closeSheet})),meta=el('p',{className:'meta',textContent:f.year||''});
 p.replaceChildren(el('h1',{textContent:f.title,className:era(f.year)}),meta,row);const token=p.token={};go.focus();
 try{const d=await details(f.id);if(p.token!==token)return;const m=d.parts[d.main],pr=progress[f.id];
  meta.textContent=[f.year||d.year||'',d.by.slice(0,90),d.parts.length>1?`${d.parts.length} parts`:fmt(m.len)].filter(Boolean).join('  ·  ');
  warm(d,pr?Math.min(pr.part,d.parts.length-1):d.parts.length>1?0:d.main);go.disabled=false;const res=pr&&pr.t>30&&pr.t<pr.d*.95;go.textContent=res?`Resume at ${fmt(pr.t)}`:'Watch';go.onclick=()=>play(f,res?{part:pr.part,t:pr.t}:{part:d.parts.length>1?0:d.main,t:0});
  if(res)go.after(el('button',{textContent:'Start again',onclick:()=>play(f,{part:0,t:0})}));
  if(d.desc)p.append(el('p',{className:'desc',textContent:d.desc}));
  if(d.parts.length>1)p.append(el('h3',{textContent:'Parts'}),el('div',{className:'row'},...d.parts.map((x,i)=>el('button',{textContent:`${i+1}. ${x.name.replace(/_/g,' ').slice(0,44)}`,onclick:()=>play(f,{part:i,t:0})}))));
  if(m.stills.length>3){const n=Math.ceil(m.stills.length/24);p.append(el('h3',{textContent:'Jump in anywhere'}),el('div',{className:'stills'},...m.stills.filter((_,i)=>i%n===0).map(s=>el('button',{title:`Play from ${fmt(s.t)}`,onclick:()=>play(f,{part:d.main,t:s.t})},el('img',{src:s.url,loading:'lazy',alt:''}),el('span',{textContent:fmt(s.t)})))))}
  p.append(el('p',{style:'margin:22px 0 0'},el('a',{href:`${IA}/details/${f.id}`,target:'_blank',textContent:'See it on the Internet Archive'})));
 }catch(e){if(p.token===token){go.remove();p.append(el('p',{textContent:e.message.startsWith('This')?e.message+'.':'The Internet Archive did not answer. Close this and try again.'}))}}}
async function openLink(id){toast('Opening that link…');try{const d=await details(id);$('#toast').hidden=true;openSheet({id,title:d.title,year:d.year})}catch(e){toast(/^This/.test(e.message)?e.message+'.':'The Internet Archive did not answer. Try again in a moment.')}}
function closeSheet(keepWarm){if(keepWarm!==true)cool();$('#sheet').hidden=true;$('#sheet .panel').token=null;syncStage()}
$('#sheet').onclick=e=>{if(e.target.id==='sheet')closeSheet()};

/* ---------- player ---------- */
const v=$('#v');let P=null,idle,lastSave=0,subURL;
const say=t=>{$('#msg').hidden=!t;$('#msg').textContent=t||''};
async function play(f,{part,t=0}={}){
 closeSheet(true);stopPreparing();const me=P={f,part:0,src:0,stalls:[],tried:0};$('#player').hidden=false;$('#player').classList.remove('mini');syncStage();$('#pt').textContent=f.title;say('Opening…');label($('#psave'),f.id);wake();
 try{const d=await details(f.id);if(P!==me)return;P.d=d;P.part=Math.min(part??d.main,d.parts.length-1);
  $('#parts').hidden=d.parts.length<2;$('#parts').replaceChildren(...d.parts.map((p,i)=>new Option(`Part ${i+1}`,i)));loadPart(P.part,t)}
 catch(e){if(P===me)say(e.message.startsWith('This')?e.message+'.':'The Internet Archive did not answer. Close this and try again.')}}
function loadPart(i,t){P.part=i;$('#parts').value=i;const p=P.d.parts[i];P.src=pick(p);P.tried=0;P.stalls=[];
 $('#qual').replaceChildren(...p.src.map((s,k)=>new Option((s.h?s.h+'p':'Version '+(k+1))+(s.mbps?`, ${s.mbps.toFixed(1)} Mbps`:''),k)));$('#qual').hidden=p.src.length<2;
 $('#subs').replaceChildren(new Option('No subtitles',''),...p.subs.map(s=>new Option(s.name,s.url)));$('#subs').hidden=!p.subs.length;subtitles('');load(t)}
let warmed='';
function warm(d,i){if(P)return;stopPreparing();const p=d.parts[i],s=p.src[pick(p)],u=s.direct||s.url;if(warmed===u)return;warmed=u;v.pause();v.preload='auto';v.src=u;v.load()}
function cool(){if(!P&&warmed){warmed='';v.removeAttribute('src');v.load()}}
function load(t,alt){const s=P.d.parts[P.part].src[P.src],u=!alt&&s.direct||s.url;$('#qual').value=P.src;P.want=t;P.alt=!!alt;say(t?'Finding your place…':'Loading the film…');clearTimeout(P.slow);const me=P;P.slow=setTimeout(()=>{if(P===me&&v.readyState<3&&!v.error)say('Still loading. The Archive can take a little while to send the first frame.')},6000);if(warmed===u&&!v.error){if(v.readyState>0)v.onloadedmetadata()}else{v.src=u;v.load()}warmed='';v.play().catch(()=>{});ticks()}
v.onloadedmetadata=()=>{if(P&&P.want>1)v.currentTime=Math.min(P.want,(v.duration||1e9)-2)};
v.onplaying=()=>{if(!P)return;clearTimeout(P.slow);say('');P.want=0;P.tried=0;clearTimeout(P.wait)};
v.onwaiting=()=>{if(!P||v.seeking)return;const me=P;clearTimeout(P.wait);P.wait=setTimeout(()=>{if(P!==me||v.paused||v.readyState>2)return;say('Buffering…');const n=Date.now();P.stalls=P.stalls.filter(x=>n-x<12e4).concat(n);
 if(P.stalls.length>=3&&P.src<P.d.parts[P.part].src.length-1){P.src++;P.stalls=[];toast('Your connection is struggling, so this is now a smaller version.');load(v.currentTime)}},2500)};
v.onseeking=()=>{if(P)say('')};
v.onerror=()=>{if(!P||!P.d)return;const p=P.d.parts[P.part],t=v.currentTime||P.want||0,s=p.src[P.src];P.tried++;
 if(!P.alt&&s.direct&&P.tried<8)return load(t,true);
 if(P.src<p.src.length-1&&P.tried<8){P.src++;return load(t)}
 say('This film will not play. The Archive may be busy, or the file is damaged. Try another version or come back later.')};
v.onended=()=>{keep(true);if(P&&P.d&&P.part<P.d.parts.length-1)loadPart(P.part+1,0);else{wake();v.pause()}};
v.onplay=v.onpause=()=>{$('#pp').textContent=$('#mpp').textContent=v.paused?'Play':'Pause';wake();if(v.paused)keep(true)};
v.ontimeupdate=()=>{const d=v.duration||0;$('#time').textContent=`${fmt(v.currentTime)} / ${fmt(d)}`;$('#done').style.width=d?v.currentTime/d*100+'%':0;keep()};
v.onprogress=()=>{for(let i=0;i<v.buffered.length;i++)if(v.buffered.start(i)<=v.currentTime&&v.buffered.end(i)>=v.currentTime)$('#buf').style.width=v.buffered.end(i)/v.duration*100+'%'};
function keep(force){if(!P||!P.d||!v.duration||P.want||(!force&&Date.now()-lastSave<8000))return;lastSave=Date.now();
 progress[P.f.id]={film:brief(P.f),part:P.part,t:v.currentTime,d:v.duration,at:Date.now()};const k=Object.values(progress).sort((a,b)=>b.at-a.at).slice(0,60);progress=Object.fromEntries(k.map(x=>[x.film.id,x]));store.set('progress',progress)}
function closePlayer(){if(!P)return;keep(true);clearTimeout(P.wait);P=null;leavePip();pipOff();if(document.fullscreenElement)document.exitFullscreen();v.pause();v.removeAttribute('src');v.load();subtitles('');$('#player').hidden=true;$('#player').classList.remove('mini');$('#toast').hidden=true;drawContinue();if(!$('#mine').hidden)drawMine();syncStage();setTimeout(prefetch,1500)}
const toggle=()=>v.paused?v.play().catch(()=>{}):v.pause(),skip=s=>{v.currentTime=Math.min(Math.max(0,v.currentTime+s),v.duration||0);wake()};
$('#close').onclick=closePlayer;$('#pp').onclick=toggle;v.onclick=()=>isMini()?mini(false):toggle();$('#back').onclick=()=>skip(-10);$('#fwd').onclick=()=>skip(10);
$('#psave').onclick=()=>P&&toggleSave(P.f,$('#psave'));
/* volume: a wedge the height of the buttons. Drag across it, scroll over it, use up and down, or double-click to mute */
const vol=$('#vol');
function drawVol(){const n=v.muted?0:v.volume;vol.style.setProperty('--v',n);vol.classList.toggle('off',!n);vol.setAttribute('aria-valuenow',Math.round(n*100));vol.setAttribute('aria-valuetext',n?Math.round(n*100)+'%':'Muted')}
function setVol(n){n=Math.min(1,Math.max(0,n));if(n<.03)n=0;v.muted=!n;if(n){v.volume=n;store.set('volume',n)}drawVol();wake()}
{const at=e=>{const b=vol.firstElementChild.getBoundingClientRect();return (e.clientX-b.left)/b.width};let on=false;
vol.onpointerdown=e=>{if(e.button)return;on=true;vol.setPointerCapture(e.pointerId);setVol(at(e))};vol.onpointermove=e=>{if(on)setVol(at(e))};vol.onpointerup=vol.onpointercancel=()=>{on=false};
vol.ondblclick=()=>{v.muted=!v.muted;drawVol()};vol.addEventListener('wheel',e=>{e.preventDefault();setVol((v.muted?0:v.volume)-Math.sign(e.deltaY)*.04)},{passive:false})}
v.addEventListener('volumechange',drawVol);
const nudge=n=>setVol((v.muted?0:v.volume)+n);
$('#parts').onchange=e=>loadPart(+e.target.value,0);$('#qual').onchange=e=>{const t=v.currentTime;P.src=+e.target.value;P.tried=0;load(t)};
$('#fs').onclick=full;v.ondblclick=()=>{if(!isMini())full()};
function full(){if(document.fullscreenElement)document.exitFullscreen();else if($('#player').requestFullscreen)$('#player').requestFullscreen().catch(()=>N?.window?.toggleFullScreen?.());else N?.window?.toggleFullScreen?.()}
const mini=on=>{if(on&&document.fullscreenElement)document.exitFullscreen();$('#player').classList.toggle('mini',on);if(on){keep(true);$('#toast').hidden=true;drawContinue();if(!$('#mine').hidden)drawMine()}wake()},isMini=()=>/\b(mini|pip)\b/.test($('#player').className);
/* the system mini player floats over other apps; the corner player is the fallback */
const inPip=()=>document.pictureInPictureElement===v||v.webkitPresentationMode==='picture-in-picture';
async function goMini(){if(!P)return;if(inPip())return leavePip();
 try{if(!document.pictureInPictureEnabled||!v.requestPictureInPicture||v.readyState<1)throw 0;if(document.fullscreenElement)await document.exitFullscreen();await v.requestPictureInPicture()}catch{mini(true)}}
async function leavePip(){if(!inPip())return;try{await document.exitPictureInPicture()}catch{try{v.webkitSetPresentationMode('inline')}catch{}}}
/* never resize or move the video while the system lifts it out: that leaves it stuck in the window. Only fade the player away once it floats. */
let pipT;const pipOff=()=>{clearTimeout(pipT);$('#player').classList.remove('pip');$('#pipbar').hidden=true};
v.addEventListener('enterpictureinpicture',()=>{if(!P)return leavePip();clearTimeout(pipT);pipT=setTimeout(()=>{if(!P||!inPip())return;$('#player').classList.add('pip');$('#pipbar').hidden=false;keep(true);$('#toast').hidden=true;drawContinue();if(!$('#mine').hidden)drawMine()},900)});
v.addEventListener('leavepictureinpicture',()=>{pipOff();if(away){v.pause();keep(true);return}setTimeout(()=>{if(P&&!inPip()&&v.paused)closePlayer()},600)});
/* closing the window only puts it away: a floating film plays on, anything else pauses and keeps its place */
function pipBar(){const on=!!P&&inPip();clearTimeout(pipT);$('#player').classList.toggle('pip',on);$('#pipbar').hidden=!on}
addEventListener('hiddenchange',e=>{away=e.detail.hidden;if(away){if(P&&!inPip())v.pause();if(P)keep(true)}else{pipBar();if(P&&!inPip())wake();drawContinue()}syncStage()});
$('#pback').onclick=leavePip;$('#pstop').onclick=closePlayer;
$('#pip').onclick=goMini;$('#mbig').onclick=()=>inPip()?leavePip():mini(false);$('#mpp').onclick=toggle;$('#mclose').onclick=closePlayer;
async function subtitles(u){v.querySelectorAll('track').forEach(t=>t.remove());if(subURL){URL.revokeObjectURL(subURL);subURL=null}if(!u)return;
 try{const r=await(N&&window.noodle.fetch?window.noodle.fetch(u):fetch(u));if(!r.ok)throw 0;let s=(await r.text()).replace(/\r/g,'').replace(/^\uFEFF/,'');if(!s.startsWith('WEBVTT'))s='WEBVTT\n\n'+s.replace(/(\d\d:\d\d:\d\d)[,.](\d{1,3})/g,(_,a,b)=>a+'.'+b.padEnd(3,'0'));
  if($('#subs').value!==u)return;subURL=URL.createObjectURL(new Blob([s],{type:'text/vtt'}));const t=el('track',{kind:'subtitles',label:'Subtitles',srclang:'en',src:subURL});v.append(t);t.track.mode='showing'}catch{$('#subs').value='';toast('Those subtitles could not be loaded.')}}
$('#subs').onchange=e=>subtitles(e.target.value);
const at=e=>{const r=$('#scrub').getBoundingClientRect();return Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))};let drag=false;
$('#scrub').onpointerdown=e=>{if(!v.duration)return;drag=true;$('#scrub').setPointerCapture(e.pointerId);$('#done').style.width=at(e)*100+'%'};
$('#scrub').onpointerup=e=>{if(drag&&v.duration)v.currentTime=at(e)*v.duration;drag=false};
$('#scrub').onpointermove=e=>{if(!P||!P.d||!v.duration)return;const x=at(e),t=x*v.duration,s=near(P.d.parts[P.part].stills,t),w=$('#scrub').clientWidth;$('#tip').hidden=false;$('#tip').style.left=Math.min(w-80,Math.max(80,x*w))+'px';$('#tip img').hidden=!s;if(s&&$('#tip img').src!==s.url)$('#tip img').src=s.url;$('#tip span').textContent=fmt(t)};
$('#scrub').onpointerleave=()=>{$('#tip').hidden=true};
function ticks(){const d=v.duration||P?.d?.parts[P.part].len;$('#ticks').replaceChildren(...(P&&d?moments.filter(m=>m.film.id===P.f.id&&m.part===P.part).map(m=>el('b',{style:`left:${m.t/d*100}%`,title:m.note||fmt(m.t)})):[]))}
function mark(){if(!P||!P.d||!v.duration)return;const s=near(P.d.parts[P.part].stills,v.currentTime),m={film:brief(P.f),part:P.part,t:v.currentTime,note:'',at:Date.now(),img:s?s.url:null};moments.push(m);store.set('moments',moments);ticks();
 const i=el('input',{placeholder:'Add a note, if you like',maxLength:120}),done=()=>{m.note=i.value.trim();store.set('moments',moments);ticks();$('#toast').hidden=true;i.blur()};i.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'||e.key==='Escape')done()};i.onchange=()=>{m.note=i.value.trim();store.set('moments',moments)};toast(`Bookmarked ${fmt(m.t)}`,i,12000)}
$('#mark').onclick=mark;
function wake(){$('#player').classList.remove('idle');clearTimeout(idle);idle=setTimeout(()=>{if(P&&!v.paused&&$('#toast').hidden&&!drag)$('#player').classList.add('idle')},2800)}
$('#player').onpointermove=wake;let tt;function toast(t,x,ms=4000){const b=$('#toast');b.replaceChildren(el('span',{textContent:t}),...(x?[x]:[]));b.hidden=false;clearTimeout(tt);const h=()=>{if(x&&document.activeElement===x){tt=setTimeout(h,4000);return}b.hidden=true};tt=setTimeout(h,ms)}
addEventListener('keydown',e=>{if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)&&e.target.type!=='range'){if(e.key==='Escape')e.target.blur();return}if(e.metaKey||e.ctrlKey||e.altKey)return;
 const k=e.key.toLowerCase();if(P&&isMini()&&!'k '.includes(k)){if(k==='escape')$('#sheet').hidden?(inPip()?leavePip():mini(false)):closeSheet();else if(k==='/'){e.preventDefault();$('#q').focus()}return}
 if(P){const m={' ':toggle,k:toggle,arrowleft:()=>skip(-10),arrowright:()=>skip(10),b:mark,f:full,i:goMini,m:()=>{v.muted=!v.muted;drawVol()},arrowup:()=>nudge(.05),arrowdown:()=>nudge(-.05),escape:()=>{if(!document.fullscreenElement)closePlayer()}}[k];if(m&&!(k===' '&&e.target.tagName==='BUTTON')){e.preventDefault();m();wake()}}
 else if(k==='escape')closeSheet();else if(k==='/'){e.preventDefault();$('#q').focus()}else if(k==='n'&&stageVisible())showNext()});
addEventListener('pagehide',()=>keep(true));

/* ---------- start ---------- */
function view(n){for(const s of['home','browse','mine'])$('#'+s).hidden=s!==n;document.querySelectorAll('#bar nav button').forEach(b=>b.classList.toggle('on',b.dataset.view===n));$('#page').scrollTop=0;solid();if(n==='browse')browse();if(n==='mine')drawMine();syncStage()}
const solid=()=>$('#bar').classList.toggle('solid',$('#home').hidden||$('#page').scrollTop>60);$('#page').onscroll=solid;
document.querySelectorAll('#bar nav button').forEach(b=>b.onclick=()=>view(b.dataset.view));
$('#hnext').onclick=showNext;$('#hsave').onclick=()=>now&&toggleSave(now.f,$('#hsave'));$('#hwatch').onclick=()=>now&&play(now.f,{part:now.d.parts.length>1?0:now.d.main,t:0});$('#hjoin').onclick=()=>now&&play(now.f,{part:now.d.main,t:front.currentTime||now.t});
(async()=>{[stillOf,saved,moments,progress,seen]=await Promise.all([store.get('stills',{}),store.get('saved',{}),store.get('moments',[]),store.get('progress',{}),store.get('seen',[])]);v.volume=await store.get('volume',1);drawVol();
 drawShelves();
 try{let c=await store.get('pool',null);if(!c||!c.films.length||Date.now()-c.at>2592e5){const r=await Promise.all([find({rows:200,min:10}),find({genre:'Silent',rows:60,min:8})]);c={at:Date.now(),films:r.flatMap(x=>x.films).filter(f=>f.rating>=3.7)};store.set('pool',c)}
  pool=c.films.map(f=>[Math.random(),f]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);showNext()}
 catch(e){$('#ht').textContent='No signal';$('#hm').textContent='The Internet Archive did not answer. Check your connection and reopen.'}})();
