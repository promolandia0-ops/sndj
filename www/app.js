/* SNDJ · Sistema do Bar do João — app (site + Android) */
(()=>{'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const r2=v=>Math.round((+v||0)*100)/100;
const brl=v=>r2(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const bizDay=ts=>ymd(new Date(ts-5*3600e3));
const hhmm=t=>new Date(t).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
const mins=ts=>{const m=Math.max(0,Math.round((Date.now()-ts)/60000));return m<60?m+' min':Math.floor(m/60)+'h'+String(m%60).padStart(2,'0')};
const ago=ts=>{const m=Math.max(0,Math.round((Date.now()-ts)/60000));if(m<1)return'agora mesmo';if(m<60)return`há ${m} minuto${m>1?'s':''}`;const h=Math.round(m/60);return`há aproximadamente ${h} hora${h>1?'s':''}`};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const LS={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const lbl=t=>'Mesa '+t;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const NATIVE=!!(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform());

const SAMPLE=[['Original 600ml','Cervejas',15,'nada'],['Heineken 600ml','Cervejas',16,'nada'],['Skol litrão','Cervejas',15,'nada'],['Chopp 300ml','Cervejas',9.9,'bar'],['Refrigerante 600ml','Bebidas',9,'nada'],['Coca-Cola KS','Bebidas',6,'nada'],['Água','Bebidas',4,'nada'],['Caipirinha de limão','Drinks',18,'bar'],['Porção de batata frita','Porções',32,'cozinha'],['Panceta','Porções',38,'cozinha'],['Calabresa acebolada','Porções',36,'cozinha'],['Espeto (unidade)','Espetos',10,'cozinha'],['Coxinha frita','Salgados',7,'cozinha'],['Pastel (4 un.)','Salgados',24,'cozinha'],['Prato feito do dia','Pratos',29.9,'cozinha']];
const DEST={cozinha:'Cozinha',bar:'Bar',nada:'Sem preparo'};
const PAYM=['Dinheiro','Cartão de crédito','Cartão de débito','Pix','Fiado','Vale-refeição'];
function restaurantProfile(current=cfg){
  if(typeof current?.waiterioSettings!=='string')return null;
  try{const p=JSON.parse(current.waiterioSettings);return p&&typeof p==='object'&&!Array.isArray(p)?p:null}catch(e){return null}
}
function normalizePayModes(list){
  if(!Array.isArray(list))return [];
  const seen=new Set();
  return list.filter(x=>typeof x==='string').map(x=>x.trim().slice(0,32)).filter(x=>{const k=norm(x);if(!x||seen.has(k)||seen.size>=24)return false;seen.add(k);return true});
}
const payModes=(current=cfg)=>{const modes=normalizePayModes(restaurantProfile(current)?.payments);return modes.length?modes:PAYM};
const isFiado=m=>norm(m).trim()==='fiado';
const isCash=m=>norm(m).trim()==='dinheiro';
const ROLES={gerente:'Gerente',garcom:'Garçom',cozinha:'Cozinha'};
const TABS={pedidos:'Pedidos',mesas:'Mesas',menu:'Menu',cozinha:'Cozinha',equipe:'Equipa',relatorios:'Relatórios',imprimir:'Imprimir',restaurante:'Restaurante',conta:'Conta'};
const CAN={gerente:['pedidos','mesas','menu','cozinha','equipe','relatorios','imprimir','restaurante','conta'],garcom:['pedidos','mesas','cozinha','conta'],cozinha:['cozinha','conta']};
const STL={new:'na fila',prep:'preparando',ready:'pronto',done:'entregue'};
const AUTHERR={'auth/invalid-credential':'E-mail ou senha incorretos.','auth/wrong-password':'E-mail ou senha incorretos.','auth/user-not-found':'E-mail ou senha incorretos.','auth/invalid-login-credentials':'E-mail ou senha incorretos.','auth/email-already-in-use':'Esse e-mail já tem conta.','auth/weak-password':'A senha precisa ter pelo menos 6 caracteres.','auth/invalid-email':'E-mail inválido.','auth/network-request-failed':'Sem internet. Verifique a conexão.','auth/too-many-requests':'Muitas tentativas. Espere alguns minutos.','auth/missing-password':'Digite a senha.'};

const app=$('#app'),nav=$('#nav');
let FB=null,auth=null,db=null,user=null,authReady=false,me=null,meReady=false,subs=[],subscribed=false;
let cfgReady=false,cfg=null,menu=[],orders=[],tickets=[],staff=[],tInit=false,menuRev=0;
let view=LS.get('sndj-view','pedidos'),back='pedidos',cur=null,carts=LS.get('sndj-carts',{}),cat='Todos',q='',pane='menu',kdsF=LS.get('sndj-kds','todos');
let audio=null,busy=false,dlgKind='',contaSig='',pay={m:'Dinheiro',sel:[],recv:'',cli:''},askFn=null,edit=null,openPay=false;
let rDay=bizDay(Date.now()),rPeriod=1,rData=null,rSub=null,rUnsub=null;
const saveCarts=()=>LS.set('sndj-carts',carts);
if(!TABS[view])view='pedidos';

/* espera a gravação no servidor por até 1,5 s; sem internet ela fica guardada e segue depois */
function w(p){return new Promise((res,rej)=>{let t=setTimeout(()=>{t=0;res()},1500);p.then(()=>{if(t){clearTimeout(t);res()}},e=>{if(t){clearTimeout(t);rej(e)}else fail(e)})})}
let rid=null;
const C=x=>db.collection('r/'+rid+'/'+x),Dd=x=>db.doc('r/'+rid+'/'+x);
const AU=(...a)=>firebase.firestore.FieldValue.arrayUnion(...a);

function installServiceLayout(){
  const style=document.createElement('style');
  style.id='sndj-service-layout';
  style.textContent=`
:root{--bg:#dce1e3;--card:#fff;--pan:#f7f8f8;--pan2:#e8eaeb;--ink:#56595a;--mut:#6c7376;--line:#dedfe0;--blue:#3b8dc8;--blue2:#2875aa;--grn:#65b352}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
.hd1{background:#3b8dc8;min-height:56px;padding:8px 12px;gap:8px;box-shadow:none}#barName{font-size:18px}
.av{width:36px;height:36px;background:#4687b2;font-size:16px}
.tabs{background:#fff;scrollbar-width:thin;padding:0;min-height:44px}
.tabs button{position:relative;min-width:106px;min-height:44px;padding:5px 14px;color:#555;font-size:12px;font-weight:700;border:0;border-bottom:7px solid transparent}
.tabs button::after{position:absolute;content:'';width:1px;background:#dedfe0;right:0;top:10px;bottom:4px}
.tabs button.on{border-bottom-color:var(--blue);background:#edf5fa}
.wrap.orders-wrap{max-width:none;padding:16px 15px 90px}
.np{width:min(480px,100%);min-height:48px;margin:0 auto 16px;background:#fff;font-size:17px;color:#5c5f60}
.ocs{justify-content:flex-start;gap:15px}.oc{width:180px;max-width:100%}
.oc .hc{padding:8px 5px 0 9px}.oc .tt{font-size:19px;color:#575a5b}.oc .dots{font-size:17px;min-height:24px;padding:0 6px}
.oc .cb{padding:0 9px 7px}.oc .ago{font-size:12px;margin-bottom:3px}.oc .its{font-size:15px;line-height:1.22}
.oc .ft{font-size:14px;margin-top:6px}.oc .pg{min-height:33px;font-size:13px;color:#626667}
.oc:has(.bd.ready){background:#d2e7f5}
.waitmenu{width:min(100%,500px);margin:0 auto;background:#fff;box-shadow:0 1px 4px #0003}
.waitmenu .wm-row,.waitmenu .wm-head,.waitmenu .wm-add{display:flex;justify-content:space-between;align-items:center;min-height:48px;width:100%;text-align:left;padding:8px 14px;border-bottom:1px solid var(--line);font-size:17px;color:#5b5d5e}
.waitmenu .wm-head,.waitmenu .wm-add{font-weight:700}.waitmenu .wm-add{color:#69777d}
.waitmenu button:hover,.waitmenu button:focus-visible{background:#eaf4fb}.waitmenu .wm-off{color:#7e7e7e;text-decoration:line-through}
.waitmenu .pnl{padding:16px;box-shadow:none;border-bottom:1px solid var(--line);margin-bottom:0}
.floor-layout{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:16px;max-width:960px;margin:0 auto}
.floor-map{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;padding:20px;background:#f2d4af;box-shadow:0 1px 4px #0003}
.floor-map button{font-size:14px;font-weight:500;padding:0;display:grid;justify-items:center;gap:2px}
.floor-map .tile{display:block;width:min(48px,100%);aspect-ratio:1;background:white;border:2px solid #666}
.floor-map button.occupied .tile{background:#cce5f5}.floor-map button.partial .tile{background:#ffe4a4}
.floor-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}
.floor-list .mesa:last-child:nth-child(odd){grid-column:1/-1}
.floor-list .mesa{min-height:48px;aspect-ratio:auto;padding:8px 12px;gap:3px}.floor-list .n{font-size:17px;font-weight:500}.floor-list .s{font-size:12px}.floor-list .oc2{background:#cce5f5;color:#40484d}
@media(max-width:700px){.tabs button{min-width:82px;min-height:42px;padding-inline:9px}.floor-layout{grid-template-columns:1fr}.floor-map{padding:12px}.ocs{gap:9px}.oc{width:calc((100% - 9px)/2)}.oc .tt{font-size:16px}.oc .ft{font-size:12px}.wrap.orders-wrap{padding-inline:9px}}
@media(max-width:340px){.oc{width:100%}}
.waiterio-mode .orders-wrap .ocs{max-width:970px;margin-inline:auto}
.orders-fab{display:none}
.waiterio-mode .orders-fab{display:grid;place-items:center;position:fixed;bottom:16px;right:16px;z-index:8;width:62px;height:62px;border-radius:50%;background:var(--grn);color:white;font-size:39px;line-height:1;box-shadow:0 2px 4px #0003}
.waiterio-mode .floor-wrap{padding-top:15px}
.waiterio-mode .floor-list .free-text{display:none}
.waiterio-mode .floor-map{position:relative;grid-template-columns:repeat(5,75px);gap:0;padding:24px 22px 6px;background:repeating-linear-gradient(96deg,#efd1aa22 0 7px,#ba9b7522 9px 10px,#f4dbb522 15px 19px),linear-gradient(105deg,#eacba3,#f4d7ac 65%,#eac499)}
.waiterio-mode .floor-map button:not(.floor-settings){height:75px;align-content:start}
.waiterio-mode .floor-map .tile{width:50px}
.floor-settings{background:transparent;border:0;font-size:21px;color:#56595a;position:absolute;right:12px;bottom:12px}
.waiterio-order .hd1 .av{background:none;width:28px}.waiterio-order .hdu{display:block}
.order-header-action{display:grid;place-items:center;background:none;color:#fff;min-width:36px;min-height:40px;font-size:23px}
.waiterio-order .order-detail-wrap{max-width:none;padding:15px 15px 88px}
.waiterio-order .order-detail-bar,.waiterio-order .ped #cats{display:none}
.waiterio-order .ped #busca{display:none;margin-bottom:12px}
.waiterio-order.order-searching .ped #busca{display:block}
.waiterio-order .ped{grid-template-columns:minmax(0,1fr) minmax(240px,290px);column-gap:28px}
.waiterio-order .itens{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;max-width:820px}
.waiterio-order .it{border-radius:0;min-height:56px;text-align:center;justify-content:center;padding:6px 8px}
.waiterio-order .it b{font-weight:500;font-size:16px}
.waiterio-order .it:not(.off) .pr{display:none}
.waiterio-order .com .order-info{margin-bottom:12px;background:white;padding:8px 10px;border-bottom:1px solid var(--line)}
.waiterio-order .order-info p{margin:0;padding:4px 0;display:flex;justify-content:space-between;gap:4px}
.waiterio-order .tabs{justify-content:flex-start}
@media (prefers-reduced-motion: no-preference){button[data-a]:not(:disabled):active,a.btn:active{opacity:.86}}
.order-categories{display:flex;flex:none;min-width:100%}
.order-categories button{flex:0 0 106px;max-width:106px;overflow:hidden;text-overflow:ellipsis}
.dlg:has(.pay-overview){background:var(--bg);align-items:flex-start;padding:72px 12px 16px;overflow:auto}
.box:has(.pay-overview){background:transparent;box-shadow:none;padding:0;width:min(480px,100%);max-height:none;overflow:visible}
.pay-page-top{position:fixed;top:0;left:0;right:0;background:var(--blue);color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 12px;min-height:56px;z-index:1;font-size:18px}
.pay-page-top button{color:inherit;min-width:42px;min-height:44px;font-size:21px}

.pay-overview .pay-row{width:100%;text-align:left;background:#fff;border:0;border-bottom:1px solid var(--line);color:inherit;border-radius:0}
.pay-overview .pay-row.on{background:#d7edf8}
.quick-methods{position:fixed;top:55px;left:0;right:0;overflow-x:auto;display:flex;align-items:stretch;justify-content:safe center;background:#fff;box-shadow:0 1px 3px #0003;z-index:2}
.quick-methods button{flex:0 0 auto;padding:0 15px;min-height:40px;border:0;border-radius:0;border-bottom:3px solid transparent;color:#263439;background:#fff;font-size:12px;font-weight:700;text-transform:uppercase}
.quick-methods button.on{border-bottom-color:var(--blue);background:#e3f0f8}
.pay-choice .pay-paper{margin-top:36px}
.quick-line{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;min-height:44px;color:inherit}
.quick-line strong{font-weight:500}
.quick-alter{width:100%;border:0;border-radius:0;background:#fff;text-align:left}
.quick-edit{display:block;padding:8px 14px}
.quick-edit label{display:block;margin-bottom:6px}
.quick-dots h2{margin:0;padding:10px;text-align:center;color:white;background:var(--blue);font-size:18px}
.quick-dots .mlist button{border:0;border-bottom:1px solid var(--line);background:white;color:inherit;width:100%;padding:13px;text-align:center;border-radius:0}
.box:has(.quick-dots){padding:0;width:min(320px,95vw)}
.quick-report-head{font-weight:700;background:#e4e9ee}
@media(min-width:1150px){.waiterio-order .itens{grid-template-columns:repeat(5,minmax(0,1fr))}}

.pay-overview .pay-paper{background:#fff;box-shadow:0 2px 5px #0003}
.pay-overview .pay-paper-top,.pay-overview .pay-row{display:grid;grid-template-columns:34px minmax(0,1fr) auto;align-items:center;padding:7px 10px;gap:8px;min-height:48px;border-bottom:1px solid var(--line)}
.pay-overview .pay-paper-top{grid-template-columns:40px 1fr 40px;text-align:center;font-weight:700}
.pay-overview .pay-symbol{font-size:20px;min-width:40px;min-height:34px;padding:0}
.pay-overview .pay-confirm{display:block;width:100%;border-radius:0;min-height:48px;font-size:16px}
.settings-detail{max-width:720px;margin:0 auto}.settings-detail .pnl{background:#fff}
@media(max-width:900px){.waiterio-mode .floor-map{grid-template-columns:repeat(5,minmax(0,1fr));padding-inline:10px}.waiterio-mode .floor-map button:not(.floor-settings){height:auto;min-height:64px}.waiterio-mode .floor-map .tile{width:min(48px,95%)}.waiterio-order .itens{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:700px){.waiterio-order .ped{grid-template-columns:1fr}.waiterio-order .itens{grid-template-columns:repeat(2,minmax(0,1fr))}.waiterio-mode .orders-fab{width:52px;height:52px;font-size:32px}.waiterio-mode .floor-map{padding-bottom:34px}.order-categories button{flex-basis:90px;max-width:90px}}

`;
  document.head.appendChild(style);
}

/* ---------- início ---------- */
function init(){
  installServiceLayout();
  const firebaseConfig=window.SNDJ_FIREBASE;
  if(!window.firebase||!firebaseConfig||!firebaseConfig.apiKey||/COLE/.test(firebaseConfig.apiKey)){app.innerHTML=`<div class="center"><div class="card"><h1>Configuração pendente</h1><p class="mut">Faltam os dados do Firebase no arquivo <b>firebase-config.js</b>. Veja o passo a passo no README do projeto.</p></div></div>`;return}
  FB=firebaseConfig;firebase.initializeApp(firebaseConfig);auth=firebase.auth();db=firebase.firestore();
  try{db.enablePersistence({synchronizeTabs:true}).catch(()=>{})}catch(e){}
  auth.onAuthStateChanged(u=>{
    user=u;authReady=true;unsubAll();me=null;meReady=false;cfg=null;cfgReady=false;menu=[];orders=[];tickets=[];staff=[];tInit=false;rSub=null;rData=null;app.dataset.v='';dClose();
    rid=null;
    if(u){if(view==='conta')view='pedidos'}else{render();return}
    subs.push(db.doc('users/'+u.uid).onSnapshot(us=>{
      const r=us.exists?us.data().rid:null;
      if(!r){rid=null;me=null;meReady=true;render();return}
      if(r===rid)return;
      rid=r;
      subs.push(C('staff').doc(u.uid).onSnapshot(s=>{
        me=s.exists?{id:u.uid,...s.data()}:null;meReady=true;
        if(me&&!subscribed)subscribe();
        if(me?.role==='gerente'&&rid)runCatalogImport(rid,u.uid);
        render()},()=>{me=null;meReady=true;render()}));
    },()=>{me=null;meReady=true;render()}));
    render();
  });
  const net=()=>{const n=$('#note');if(navigator.onLine)n.classList.add('hide');else{n.textContent='Sem internet: os pedidos ficam guardados neste aparelho e são enviados quando a conexão voltar.';n.classList.remove('hide')}};
  addEventListener('online',net);addEventListener('offline',net);net();
  if(NATIVE)try{const A=window.Capacitor.Plugins.App;A&&A.addListener('backButton',()=>{
    if($('#dlg'))return dClose();
    if(view==='pedido')return go(back);
    const first=me&&(CAN[me.role]||[])[0];
    if(me&&view!==first)return go(first);
    A.exitApp()})}catch(e){}
}
function unsubAll(){subs.forEach(f=>{try{f()}catch(e){}});subs=[];subscribed=false;if(rUnsub){try{rUnsub()}catch(e){}rUnsub=null}}
function menuOrder(a,b){
  const ap=Number.isSafeInteger(a.waiterioPosition)?a.waiterioPosition:Number.MAX_SAFE_INTEGER;
  const bp=Number.isSafeInteger(b.waiterioPosition)?b.waiterioPosition:Number.MAX_SAFE_INTEGER;
  return ap-bp||(a.cat||'').localeCompare(b.cat||'','pt-BR')||String(a.name).localeCompare(b.name,'pt-BR');
}
function catalogKey(c,n){return JSON.stringify([norm(c).trim(),norm(n).trim()])}
function catalogDestination(category){
  const c=norm(category).trim();
  return ['costela','pratos','salgados','marmita'].includes(c)?'cozinha':['doses','caipirinha'].includes(c)?'bar':'nada';
}
function catalogPlan(payload,existing){
  if(!payload||payload.version!==1||!Array.isArray(payload.rows)||payload.count!==payload.rows.length||payload.rows.length===0||payload.rows.length>440)throw new Error('Cardápio de importação inválido.');
  const used=new Set(),seenPos=new Set();
  const demand=new Map();
  for(const row of payload.rows)if(Array.isArray(row)&&row.length===4){const k=catalogKey(row[1],row[2]);if(!demand.has(k))demand.set(k,new Set());demand.get(k).add(row[3]);}
  const groups=new Map();
  for(const row of existing){if(row.waiterioArchived===true)continue;const k=catalogKey(row.cat,row.name);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(row);}
  const keep=payload.rows.map(raw=>{
    if(!Array.isArray(raw)||raw.length!==4)throw new Error('Linha inválida no cardápio.');
    const [pos,cat,name,cents]=raw;
    if(!Number.isSafeInteger(pos)||pos<1||seenPos.has(pos)||typeof cat!=='string'||!cat.trim()||cat.length>100||typeof name!=='string'||!name.trim()||name.length>150||!Number.isSafeInteger(cents)||cents<0||cents>99999999)throw new Error('Item inválido no cardápio.');
    seenPos.add(pos);
    const group=catalogKey(cat,name);
    const choices=(groups.get(group)||[]).filter(x=>!used.has(x.id));
    const match=choices.find(x=>Math.round(Number(x.price)*100)===cents)||choices.find(x=>!demand.get(group)?.has(Math.round(Number(x.price)*100)));
    const id=match?.id||'waiterio-v1-'+pos;
    if(used.has(id))throw new Error('Identificador duplicado no cardápio.');
    used.add(id);
    return {id,fields:{name,cat,price:cents/100,dest:match&&DEST[match.dest]?match.dest:catalogDestination(cat),on:true,waiterioPosition:pos,waiterioArchived:false}};
  });
  const excluded=existing.filter(row=>!used.has(row.id)&&row.waiterioArchived!==true);
  if(excluded.length+keep.length+1>490)throw new Error('O cardápio excedeu o limite de uma importação.');
  return {keep,excluded};
}
const catalogInit=new Set();
async function runCatalogImport(r,account){
  // The source is stored privately by the project admin; never fetch Waiterio credentials or menu from the web.
  const key=r+'/'+account;
  if(catalogInit.has(key))return;
  catalogInit.add(key);
  const root='r/'+r+'/',ref=db.doc(root+'config/menuImport');
  try{
    const state=await ref.get({source:'server'});
    if(!state.exists||state.data().status!=='pending')return;
    const payload=JSON.parse(state.data().payload);
    const list=await db.collection(root+'menu').get({source:'server'});
    if(rid!==r||user?.uid!==account||me?.role!=='gerente'){catalogInit.delete(key);return}
    const plan=catalogPlan(payload,list.docs.map(d=>({id:d.id,...d.data()})));
    const b=db.batch();
    for(const next of plan.keep)b.set(db.doc(root+'menu/'+next.id),next.fields,{merge:true});
    for(const old of plan.excluded)b.update(db.doc(root+'menu/'+old.id),{on:false,waiterioArchived:true});
    b.update(ref,{status:'complete',appliedCount:plan.keep.length,hiddenCount:plan.excluded.length,appliedAt:Date.now()});
    await b.commit();
    if(rid===r&&user?.uid===account)toast('Cardápio importado: '+plan.keep.length+' itens.',5000);
  }catch(e){catalogInit.delete(key);if(rid===r&&user?.uid===account)toast('Não foi possível importar agora. Abra o Menu e tente de novo.')}
}

function subscribe(){
  subscribed=true;
  const err=e=>{if(e&&e.code==='permission-denied')return;toast('Erro ao ler os dados. Verifique a internet.')};
  subs.push(Dd('config/main').onSnapshot(s=>{cfg=s.exists?s.data():null;menuRev++;cfgReady=true;render()},e=>{cfgReady=true;err(e);render()}));
  subs.push(C('menu').onSnapshot(s=>{menu=s.docs.map(d=>({id:d.id,...d.data()})).filter(m=>m.waiterioArchived!==true).sort(menuOrder);menuRev++;render()},err));
  subs.push(C('orders').onSnapshot(s=>{orders=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.openedAt-b.openedAt);render()},err));
  subs.push(C('staff').onSnapshot(s=>{staff=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>String(a.name).localeCompare(b.name));if(view==='equipe')render()},err));
  subs.push(C('tickets').onSnapshot(s=>{
    const old=new Map(tickets.map(k=>[k.id,k.status]));
    tickets=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.at-b.at);
    if(tInit&&me){for(const k of tickets){const o=old.get(k.id);
      if(o===undefined&&view==='cozinha')beep(2);
      if(o&&o!=='ready'&&k.status==='ready'&&view!=='cozinha'){toast(lbl(k.table)+': pedido pronto para servir');beep(1)}}}
    tInit=true;render()},err));
}
const ord=t=>orders.find(o=>o.table===t);
const activeT=()=>tickets.filter(k=>k.status!=='done');
const paidKeys=o=>new Set((o.payments||[]).flatMap(p=>p.keys||[]));
const serviceRate=o=>Math.max(0,Number(o.serviceRate??cfg?.service)||0);
function totals(o){
  const sub=r2((o.items||[]).reduce((a,i)=>a+(i.price+(i.extra||0))*i.qty,0));
  const svc=o.service?r2(sub*serviceRate(o)/100):0;
  const disc=r2(o.discount);const total=Math.max(0,r2(sub+svc-disc));
  const paid=r2((o.payments||[]).reduce((a,p)=>a+p.v,0));
  return{sub,svc,disc,total,paid,rest:r2(total-paid)};
}
function aggregate(items){const m=new Map();for(const i of items||[]){const u=i.price+(i.extra||0),k=i.name+'|'+u+'|'+(i.note||'');const x=m.get(k)||{name:i.name,note:i.note||'',qty:0,v:0};x.qty+=i.qty;x.v=r2(x.v+u*i.qty);m.set(k,x)}return[...m.values()]}
function fail(e){const c=e&&e.code||'';toast(AUTHERR[c]||(c==='permission-denied'?'Sem permissão para isso. Fale com o gerente.':c==='resource-exhausted'?'Limite gratuito do dia atingido no Firebase.':'Não foi possível salvar. Tente de novo.'))}
function go(v,t){if(v==='pedido'){back=view==='pedido'?back:view;cur=t;q='';cat='Todos';pane=ord(t)?'com':'menu'}else cur=null;view=v;if(v!=='pedido')LS.set('sndj-view',v);dClose();render();scrollTo(0,0);animateScreen()}
const loading=msg=>{app.dataset.v='';app.innerHTML=`<div class="center"><div class="card"><h1>SNDJ</h1><p class="mut">${msg||'Carregando o sistema…'}</p></div></div>`};

/* ---------- desenho ---------- */
const SNDJ_EASE='cubic-bezier(.2,.65,.3,1)';
const sndjAnimations=new WeakMap();
function sndjMotion(el,frames,duration){
  if(!el||typeof el.animate!=='function'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  sndjAnimations.get(el)?.cancel();
  const effect=el.animate(frames,{duration,easing:SNDJ_EASE});
  sndjAnimations.set(el,effect);
}
function animateScreen(){
  // Opacity does not reposition fixed buttons or block the next tap.
  sndjMotion(app,[{opacity:.86},{opacity:1}],155);
}
function animateDialog(box){
  const payPaper=box.querySelector('.pay-paper');
  const surface=payPaper||box;
  sndjMotion(surface,[{opacity:.82,translate:'0 5px'},{opacity:1,translate:'0 0'}],165);
}
function animateTap(button){
  sndjMotion(button,[{scale:'.974',filter:'brightness(.94)'},{scale:'1',filter:'brightness(1)'}],125);
}
function shell(k,h){if(app.dataset.v!==k){app.dataset.v=k;app.innerHTML=h;return true}return false}
function render(){
  document.body.classList.remove('waiterio-order','waiterio-mode');
  if(!authReady)return loading();
  if(!user){nav.innerHTML='';$('#hdu').textContent='';return vAuth()}
  if(!meReady)return loading();
  if(!me){nav.innerHTML='';$('#hdu').textContent=user.email||'';return vNoAccess()}
  if(!cfgReady)return loading();
  if(!cfg){nav.innerHTML='';return vSetup()}
  $('#barName').textContent=cfg.name||'Bar do João';document.title='SNDJ · '+(cfg.name||'Bar do João');
  $('#avatar').textContent=(String(me.name||'').trim()[0]||'?').toUpperCase();$('#hdu').textContent=me.name+' · '+(ROLES[me.role]||'');
  const tabs=CAN[me.role]||['conta'];
  if(view==='pedido'&&(!cur||!tabs.includes('pedidos')))view=tabs[0];
  if(view!=='pedido'&&!tabs.includes(view))view=tabs[0];
  const profile=restaurantProfile(),oView=profile&&view==='pedido';
  document.body.classList.toggle('waiterio-mode',!!profile);
  document.body.classList.toggle('waiterio-order',!!oView);
  const na=activeT().length,cv=view==='pedido'?back:view;
  if(oView){
    $('#barName').textContent=lbl(cur);
    $('#avatar').innerHTML=`<button type="button" class="order-header-action" data-a="tab" data-v="${esc(back)}" aria-label="Voltar">←</button>`;
    $('#hdu').innerHTML='<button type="button" class="order-header-action" data-a="order-search" aria-label="Pesquisar no menu">⌕</button>';
    if(!$('#orderCats'))nav.innerHTML='<div id="orderCats" class="order-categories" aria-label="Categorias do cardápio"></div>';
  }else{
    document.body.classList.remove('order-searching');
    nav.innerHTML=tabs.map(k=>`<button data-a="tab" data-v="${k}" class="${cv===k?'on':''}">${TABS[k]}${k==='cozinha'&&na?' ('+na+')':''}${k==='pedidos'&&orders.length&&!profile?' ('+orders.length+')':''}</button>`).join('');
  }
  ({pedidos:vPedidos,mesas:vMesas,pedido:vPedido,menu:vMenu,cozinha:vCozinha,equipe:vEquipe,relatorios:vRel,imprimir:vImprimir,restaurante:vRest,conta:vConta})[view]();
  if(dlgKind==='payintro')drawPayOverview();
  if(dlgKind==='paychoice'){const o=ord(cur);const sig=o?paymentOrderVersion(o):'';if(sig!==contaSig){if(!o)dClose();else{pay.custom=undefined;drawPayChoice()}}}
  if(dlgKind==='conta'){const o=ord(cur);const sig=o?paymentOrderVersion(o):'';if(sig!==contaSig){if(!o)dClose();else drawConta()}}
}

/* ---------- entrar / criar conta ---------- */
let authMode='login';
function vAuth(){
  $('#barName').textContent='SNDJ';$('#avatar').textContent='S';
  const cad=authMode==='cadastro';
  shell('auth:'+authMode,`<div class="center"><form class="card" id="${cad?'cf':'lf'}">
  <div class="seg2"><button type="button" class="${cad?'':'on'}" data-a="amode" data-v="login">Entrar</button><button type="button" class="${cad?'on':''}" data-a="amode" data-v="cadastro">Criar conta</button></div>
  ${cad?`<h1>Criar conta</h1><p class="mut">Crie a conta do dono e o seu restaurante. Depois é só entrar com o e-mail e a senha.</p><div class="fg1">
  <label>Seu nome<input id="c-n" autocomplete="name" required maxlength="30"></label>
  <label>Nome do restaurante<input id="c-r" required maxlength="40" placeholder="Ex.: Bar do João"></label>
  <label>E-mail<input id="c-e" type="email" autocomplete="email" required></label>
  <label>Senha (mínimo 6)<input id="c-p" type="password" autocomplete="new-password" required minlength="6"></label>
  <label>Repita a senha<input id="c-p2" type="password" autocomplete="new-password" required minlength="6"></label></div>
  <button class="btn p" type="submit" style="width:100%;margin-top:16px">Criar conta</button>
  <div class="bar" style="margin:14px 0 0"><span class="mut">Já tem conta?</span><button type="button" class="lk" data-a="amode" data-v="login">Entrar</button></div>`
  :`<h1>Entrar</h1><p class="mut">Entre com o e-mail e a senha da sua conta.</p><div class="fg1">
  <label>E-mail<input id="l-e" type="email" autocomplete="email" required></label>
  <label>Senha<input id="l-p" type="password" autocomplete="current-password" required minlength="6"></label></div>
  <button class="btn p" type="submit" style="width:100%;margin-top:16px">Entrar</button>
  <div class="bar" style="margin:14px 0 0"><button type="button" class="lk" data-a="esqueci">Esqueci minha senha</button><span class="mut">·</span><button type="button" class="lk" data-a="amode" data-v="cadastro">Criar conta</button></div>`}
  </form></div>`);
}
async function doAuth(){
  const e=$('#l-e').value.trim(),p=$('#l-p').value;if(busy)return;
  busy=true;try{await auth.signInWithEmailAndPassword(e,p)}catch(err){
    if(err&&(err.code==='auth/invalid-credential'||err.code==='auth/user-not-found'||err.code==='auth/wrong-password'||err.code==='auth/invalid-login-credentials'))
      toast('E-mail ou senha errados. Se ainda não tem conta, toque em Criar conta.',5000);
    else fail(err)}finally{busy=false}
}
/* cria a conta do dono + o restaurante dele (cada conta de dono tem o seu restaurante, como no Waiterio) */
async function criarRestaurante(u,nome,restaurante){
  const root='r/'+u.uid+'/';
  const account=db.doc('users/'+u.uid), manager=db.doc(root+'staff/'+u.uid), setup=db.doc(root+'config/main');
  const membership=await account.get({source:'server'});
  if(membership.exists&&membership.data().rid!==u.uid){
    const e=new Error('Conta vinculada a outro restaurante');e.code='permission-denied';throw e;
  }
  const profile=await manager.get({source:'server'});
  if(!profile.exists)await manager.set({name:nome,role:'gerente',email:u.email||'',at:Date.now()});
  // Grava os dados iniciais antes do vínculo e não altera o rid da sessão.
  // Só o listener da conta deve abrir as inscrições do restaurante.
  const config=await setup.get({source:'server'});
  if(!config.exists){
    const b=db.batch();
    b.set(setup,{name:restaurante||'Meu restaurante',tables:12,service:10,pixKey:'',pixName:'',pixCity:''});
    for(const [name,c,price,dest] of SAMPLE)b.set(db.collection(root+'menu').doc(),{name,cat:c,price,dest,on:true});
    await b.commit();
  }
  if(!membership.exists)await account.set({rid:u.uid,role:'gerente',email:u.email||'',name:nome,at:Date.now()});
}
async function doCadastro(){
  if(busy)return;
  const nome=$('#c-n').value.trim(),rest=$('#c-r').value.trim(),e=$('#c-e').value.trim().toLowerCase(),p=$('#c-p').value,p2=$('#c-p2').value;
  if(p!==p2)return toast('As senhas não são iguais');
  if(p.length<6)return toast('A senha precisa ter pelo menos 6 caracteres');
  busy=true;
  try{
    const cred=await auth.createUserWithEmailAndPassword(e,p);
    await criarRestaurante(cred.user,nome,rest);
    view='pedidos';toast('Conta criada! Bem-vindo, '+nome+'.',4000);
  }catch(err){
    if(err&&err.code==='auth/email-already-in-use'){authMode='login';render();setTimeout(()=>{const x=$('#l-e');if(x)x.value=e},0);toast('Esse e-mail já tem conta. Entre com a sua senha.',5000)}
    else if(err&&err.code==='auth/invalid-email')toast('E-mail inválido');
    else if(err&&err.code==='auth/weak-password')toast('Senha fraca: use pelo menos 6 caracteres');
    else fail(err)}
  finally{busy=false}
}
function vNoAccess(){
  shell('noaccess',`<div class="center"><div class="card"><h1>Sua conta ainda não tem restaurante</h1><p class="mut">Se você é dono, crie o seu restaurante agora. Se é garçom ou cozinha, peça para o gerente cadastrar você em Equipe.</p>
  <label style="display:block;margin:12px 0">Nome do restaurante<input id="nr-r" maxlength="40" placeholder="Ex.: Bar do João"></label>
  <button class="btn p" type="button" data-a="novorest" style="width:100%">Criar meu restaurante</button>
  <button class="btn l" type="button" data-a="logout" style="width:100%;margin-top:8px">Sair</button></div></div>`);
}

/* ---------- configuração inicial ---------- */
function vSetup(){
  if(me?.role!=='gerente'){vNoAccess();return}
  shell('setup',`<div class="center"><form class="card" id="sf"><h1>Dados do bar</h1><p class="mut">Falta preencher os dados do bar.</p><div class="fg1">
  <label>Nome do bar<input id="s-n" value="Bar do João" maxlength="40" required></label>
  <label>Número de mesas<input id="s-m" type="number" min="1" max="200" value="12" required></label>
  <label>Taxa de serviço (%)<input id="s-s" type="number" min="0" max="30" step="0.5" value="10"></label>
  <label class="ck"><input type="checkbox" id="s-x" checked> Começar com um menu de exemplo (dá para editar e apagar)</label></div>
  <button class="btn p" type="submit" style="width:100%;margin-top:16px">Abrir o bar</button>
  <button class="btn l" type="button" data-a="logout" style="width:100%;margin-top:8px">Sair</button></form></div>`);
}
async function doSetup(){
  if(busy||me?.role!=='gerente')return;busy=true;
  try{
    await Dd('config/main').set({name:$('#s-n').value.trim()||'Bar do João',tables:Math.max(1,Math.min(200,+$('#s-m').value||12)),service:+$('#s-s').value||0,pixKey:'',pixName:'',pixCity:''});
    if($('#s-x')&&$('#s-x').checked){const b=db.batch();for(const [name,c,price,dest] of SAMPLE)b.set(C('menu').doc(),{name,cat:c,price,dest,on:true});await b.commit()}
    view='pedidos';
  }catch(e){fail(e)}finally{busy=false}
}

/* ---------- pedidos (cards) ---------- */
function vPedidos(){
  shell('pedidos','<div class="wrap orders-wrap"><button class="np" data-a="novo">Novo pedido</button><div class="ocs" id="ocs"></div><button class="orders-fab" type="button" data-a="novo" aria-label="Novo pedido">+</button></div>');
  $('#ocs').innerHTML=orders.length?orders.map(o=>{const tt=totals(o),rd=tickets.filter(k=>k.order===o.id&&k.status==='ready').length;
    return `<article class="oc"><div class="hc"><button class="tt" data-a="abrir" data-t="${esc(o.table)}">${esc(lbl(o.table))}${rd?`<span class="bd">${rd} pronto${rd>1?'s':''}</span>`:''}${tt.paid>0?'<span class="bd y">pagando</span>':''}</button><button class="dots" data-a="dots" data-t="${esc(o.table)}" aria-label="Mais opções">⋮</button></div>
    <button class="cb" data-a="abrir" data-t="${esc(o.table)}"><span class="ago">${ago(o.openedAt)}</span><div class="its">${aggregate(o.items).map(i=>`<div>${i.qty} ${esc(i.name)}${i.note?`<small>${esc(i.note)}</small>`:''}</div>`).join('')}</div><div class="ft"><span>${esc(o.waiter||'')}</span><span class="num">${brl(tt.total)}</span></div></button>
    <button class="pg" data-a="pagar" data-t="${esc(o.table)}">Pagamento</button></article>`}).join(''):'<p class="empty">Nenhum pedido aberto. Toque em NOVO PEDIDO para começar.</p>';
}
function dlgNovo(){
  const n=+cfg.tables||10,free=Array.from({length:n},(_,i)=>String(i+1)).filter(t=>!ord(t));
  dOpen(`<h2>Novo pedido</h2><label>Mesa (número ou nome)<input id="av" maxlength="30" placeholder="ex.: 5, BAR, Viagem Maria"></label>${free.length?`<div class="sec">Mesas livres</div><div class="cats" style="flex-wrap:wrap">${free.map(t=>`<button class="chip" data-a="avt" data-t="${t}">${t}</button>`).join('')}</div>`:''}<div class="acts" style="margin-top:14px"><button class="btn l" data-a="close">Cancelar</button><button class="btn p" data-a="avok">Abrir</button></div>`);
}
function dlgDots(t){
  if(!restaurantProfile())return dlgDotsLegacy(t);
  dOpen(`<div class="quick-dots"><h2>${esc(lbl(t))}</h2><div class="mlist"><button data-a="order-close" data-mode="canceled" data-t="${esc(t)}">Cancelar</button><button data-a="order-close" data-mode="hidden" data-t="${esc(t)}">Ocultar</button><button data-a="${NATIVE?'cpy2':'prt2'}" data-t="${esc(t)}">${NATIVE?'Copiar total':'Imprimir total'}</button><button data-a="pagar" data-t="${esc(t)}">Pagamento</button></div></div>`);
}
// Firestore does not guarantee a map's key iteration order across snapshots.
const stableOrderData=value=>JSON.stringify(value,(_key,v)=>
  v&&Object.prototype.toString.call(v)==='[object Object]'?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v
);
const paymentOrderVersion=o=>stableOrderData([o.items||[],o.payments||[],o.discount||0,!!o.service,o.people||1]);
function requestArchiveOrder(t,mode){
  const o=ord(t);if(!o)return dClose();
  const hide=mode==='hidden';
  if(o.payments?.length&&!hide)return toast('Essa comanda tem pagamento. Remova o pagamento antes de cancelar.');
  if(lockedDraft(t)||carts[t]?.length)return toast('Envie ou descarte os itens pendentes antes de liberar a mesa.');
  if(hide){
    ask(`Ocultar ${lbl(t)}? A mesa fica livre e a comanda permanece no relatório.`,'Ocultar',()=>archiveOrder(o,'hidden'));
    return;
  }
  if(busy)return toast('Aguarde a operação em andamento.');
  if(!navigator.onLine)return toast('Conecte-se para cancelar a comanda.');
  dClose();
  archiveOrder(o,'canceled');
}
async function archiveOrder(o,mode){
  if(busy)return;
  if(!navigator.onLine)return toast('Conecte-se para liberar a mesa.');
  const now=Date.now(),day=bizDay(now),actor=me.name,restaurant=rid,account=user?.uid;
  const ref=Dd('orders/'+o.id),archive=Dd('sales/'+day+'/orders/'+o.id);
  const itemVersion=stableOrderData(o.items||[]),payVersion=stableOrderData(o.payments||[]);
  const known=tickets.filter(k=>k.order===o.id&&k.status!=='done').map(k=>k.id);
  busy=true;
  try{
    await db.runTransaction(async tx=>{
      const s=await tx.get(ref);if(!s.exists)throw new Error('Essa comanda já foi fechada.');
      const latest=s.data();
      if(String(latest.table)!==String(o.table))throw new Error('A comanda foi movida. Abra a mesa atual.');
      if(mode==='canceled'&&latest.payments?.length)throw new Error('Essa comanda tem pagamento. Remova o pagamento antes de cancelar.');
      if(stableOrderData(latest.items||[])!==itemVersion)throw new Error('Os itens da comanda foram alterados em outro aparelho. Abra a comanda atualizada.');
      if(stableOrderData(latest.payments||[])!==payVersion)throw new Error('O pagamento da comanda foi alterado. Abra a comanda atualizada.');
      const refs=[...new Set([...known,...(latest.items||[]).map(x=>x.tk).filter(x=>typeof x==='string'&&x&&!x.includes('/'))])].map(id=>db.doc('r/'+restaurant+'/tickets/'+id));
      const tk=await Promise.all(refs.map(r=>tx.get(r)));
      const tt=totals(latest);
      tx.set(archive,{...mapOrderSale(latest,tt,now,actor,day),closeStatus:mode,orderTotal:tt.total,total:tt.paid});
      tx.delete(ref);
      tk.forEach((s,i)=>{if(s.exists&&s.data().order===o.id&&s.data().status!=='done')tx.delete(refs[i])});
    });
    if(rid!==restaurant||user?.uid!==account)return;
    orders=orders.filter(x=>x.id!==o.id);
    tocarSininho();toast(mode==='canceled'?'Comanda cancelada. '+lbl(o.table)+' liberada.':lbl(o.table)+' liberada');
    if(view==='pedido'&&cur===o.table)go(back==='pedido'?'pedidos':back);
    else render();
  }catch(e){
    if(rid!==restaurant||user?.uid!==account)return;
    if(e?.code==='unavailable'||!navigator.onLine)toast('Sem conexão. A mesa não foi liberada.');
    else paymentError(e);
  }finally{busy=false}
}
function dlgDotsLegacy(t){dOpen(`<h2>${esc(lbl(t))}</h2><div class="mlist"><button class="btn l" data-a="abrir" data-t="${esc(t)}">Abrir pedido</button><button class="btn l" data-a="pagar" data-t="${esc(t)}">Pagamento</button><button class="btn l" data-a="transf2" data-t="${esc(t)}">Trocar / juntar mesa</button><button class="btn l" data-a="cpy2" data-t="${esc(t)}">Copiar conta</button>${NATIVE?'':`<button class="btn l" data-a="prt2" data-t="${esc(t)}">Imprimir conta</button>`}</div><button class="btn" style="width:100%;margin-top:10px" data-a="close">Fechar</button>`)}

/* ---------- mesas ---------- */
function vMesas(){
  const profile=restaurantProfile();
  shell('mesas',`<div class="wrap floor-wrap">${profile?'':`<div class="bar"><h1>Mesas</h1><span class="mut num" id="ms"></span><button class="btn p" data-a="novo">Novo pedido</button></div>`}<div class="floor-layout"><div class="floor-map" id="floorMap" aria-label="Mapa de mesas"></div><div class="floor-list" id="mg" aria-label="Lista de mesas"></div></div><div class="legend"><span><i style="background:#fff"></i>Livre</span><span><i style="background:var(--blue)"></i>Ocupada</span><span><i style="background:var(--yel)"></i>Pagando</span><span><i style="background:var(--grn)"></i>Pedido pronto</span></div></div>`);
  const n=+cfg.tables||10,nums=Array.from({length:n},(_,i)=>String(i+1));
  const extra=[...new Set([...orders.map(o=>o.table),...Object.keys(carts).filter(k=>carts[k]&&carts[k].length)])].filter(t=>!nums.includes(t));
  $('#floorMap').innerHTML=nums.map(t=>{const o=ord(t);return `<button class="${o?(totals(o).paid>0?'partial':'occupied'):''}" type="button" data-a="abrir" data-t="${esc(t)}" aria-label="${esc(lbl(t))}"><span class="tile" aria-hidden="true"></span><span>${esc(t)}</span></button>`;}).join('')+(profile&&me.role==='gerente'?'<button class="floor-settings" type="button" data-a="tab" data-v="restaurante" aria-label="Configurar mesas">⚙</button>':'');
  $('#mg').innerHTML=[...nums,...extra].map(t=>{const o=ord(t),c=(carts[t]||[]).length,rd=tickets.filter(k=>k.table===t&&k.status==='ready').length;let cls='',s='Livre';
    if(o){const tt=totals(o);cls=tt.paid>0?'pg2':'oc2';s=brl(tt.total)+' · '+mins(o.openedAt)}
    return `<button class="mesa ${cls}" data-a="abrir" data-t="${esc(t)}"><span class="n ${/^\d+$/.test(t)?'':'t'}">${esc(t)}</span><span class="s num ${!o?'free-text':''}">${esc(s)}</span>${rd?`<span class="bd">${rd} pronto${rd>1?'s':''}</span>`:c?'<span class="bd y">rascunho</span>':''}</button>`}).join('');
  if($('#ms'))$('#ms').textContent=`${orders.length} abertas · ${brl(orders.reduce((a,o)=>a+totals(o).total,0))}`;
}

/* ---------- pedido aberto ---------- */
function vPedido(){
  shell('pedido:'+cur,`<div class="wrap order-detail-wrap"><div class="bar order-detail-bar"><button class="btn l" data-a="tab" data-v="${back}">← Voltar</button><h1>${esc(lbl(cur))}</h1><button class="btn l" data-a="transf">Trocar / juntar mesa</button></div>
  <div class="tabsm"><button class="btn" data-a="pane" data-p="menu" id="tpm">Menu</button><button class="btn" data-a="pane" data-p="com" id="tpc">Comanda</button></div>
  <div class="ped" id="ped"><section class="pm"><input id="busca" type="search" placeholder="Buscar no menu" autocomplete="off"><div class="cats" id="cats"></div><div class="itens" id="itens"></div></section><aside class="com" id="com"></aside></div><button class="btn g fab" id="fab" data-a="enviar"></button></div>`);
  fillMenu();fillCom();
  if(openPay){openPay=false;if(ord(cur))dlgConta()}
}
function fillMenu(){
  const orderCats=$('#orderCats'),sections=menuCategories();
  const cats=orderCats&&sections.length?sections:['Todos',...sections];
  if(!cats.includes(cat))cat=cats[0];
  const container=orderCats||$('#cats');
  const catHtml=cats.map(c=>`<button class="${orderCats?'':'chip '}${c===cat?'on':''}" data-a="cat" data-c="${esc(c)}" aria-pressed="${c===cat}">${esc(c)}</button>`).join('');
  if(container.innerHTML!==catHtml)container.innerHTML=catHtml;
  const qq=norm(q),list=sortedMenuItems(menu.filter(m=>(orderCats&&qq||cat==='Todos'||(m.cat||'Outros')===cat)&&(!qq||norm(m.name).includes(qq))));
  $('#itens').innerHTML=list.length?list.map(m=>`<button class="it ${m.on===false?'off':''}" data-a="add" data-id="${esc(m.id)}"><b>${esc(m.name)}</b><span class="pr num">${m.on===false?'Esgotado':brl(m.price)}</span></button>`).join(''):`<p class="mut">${menu.length?'Nada encontrado.':'Menu vazio. O gerente cadastra os itens na aba Menu.'}</p>`;
}
function itemSt(i){if(i.dest==='nada'||!i.tk)return'';const k=tickets.find(x=>x.id===i.tk);const s=k?k.status:'done';return `<span class="st ${s}">${STL[s]}</span>`}
function fillCom(){
  const t=cur,o=ord(t),c=carts[t]||[],tt=o&&totals(o),pk=o?paidKeys(o):new Set();
  const cs=r2(c.reduce((a,i)=>a+(i.price+(i.extra||0))*i.qty,0)),cq=c.reduce((a,i)=>a+i.qty,0);
  const ex=i=>i.note||i.extra?`<small>${esc(i.note||'')}${i.extra?' +'+brl(i.extra):''}</small>`:'';
  let h=restaurantProfile()?`<div class="order-info"><p><span>Mesa</span><strong>${esc(t)}</strong></p><p><span>Clientes</span><span>${Math.max(1,+o?.people||1)}</span></p><button class="lk" data-a="transf">Trocar / juntar mesa</button></div><div class="lst">`:`<h2>Comanda</h2><div class="mut" style="font-size:14px">${o?`Aberta às ${hhmm(o.openedAt)} por ${esc(o.waiter)} · ${mins(o.openedAt)}`:'Pedido novo'}</div><div class="lst">`;
  if(c.length)h+='<div class="sec">A enviar</div>'+c.map((i,ix)=>`<div class="row"><div class="qty"><button data-a="menos" data-i="${ix}" aria-label="Menos">−</button><button data-a="mais" data-i="${ix}" aria-label="Mais">+</button></div><div><b>${i.qty} ${esc(i.name)}</b>${ex(i)}<button class="lk" data-a="obs" data-i="${ix}">${i.note||i.extra?'Editar observação':'+ Observação'}</button></div><span class="num">${brl((i.price+(i.extra||0))*i.qty)}</span></div>`).join('');
  if(o)h+='<div class="sec">Já enviados</div>'+o.items.map(i=>`<div class="row"><span class="q">${i.qty}</span><div>${esc(i.name)} ${itemSt(i)}${pk.has(i.k)?' <span class="st ready">pago</span>':''}${ex(i)}</div><button class="x num" data-a="rmv" data-k="${esc(i.k)}" title="Cancelar item">${brl((i.price+(i.extra||0))*i.qty)}</button></div>`).join('');
  if(!o&&!c.length)h+='<p class="mut">Toque nos itens do menu para montar o pedido.</p>';
  h+='</div>';
  if(o)h+=`<div class="ln"><span>Subtotal</span><span class="num">${brl(tt.sub)}</span></div>${tt.svc?`<div class="ln"><span>Serviço ${esc(serviceRate(o))}%</span><span class="num">${brl(tt.svc)}</span></div>`:''}${tt.paid?`<div class="ln"><span>Já pago</span><span class="num">${brl(tt.paid)}</span></div>`:''}<div class="tot"><span>Total</span><span class="num">${brl(tt.total)}</span></div>`;
  if(c.length)h+=`<div class="ln"><span>A enviar</span><span class="num">${brl(cs)}</span></div>`;
  h+=`<div class="acts"><button class="btn g" data-a="enviar" ${c.length?'':'disabled'}>Enviar${cq?' ('+cq+')':''}</button><button class="btn p" data-a="conta" ${o?'':'disabled'}>Pagamento</button></div>`;
  $('#com').innerHTML=h;
  $('#ped').dataset.p=pane;$('#tpm').classList.toggle('on',pane==='menu');$('#tpc').classList.toggle('on',pane==='com');
  $('#tpc').textContent='Comanda'+(o?' · '+brl(tt.total):'');
  const f=$('#fab');f.classList.toggle('hide',!(c.length&&pane==='menu'));f.textContent=`Enviar ${cq} ${cq>1?'itens':'item'} · ${brl(cs)}`;
}
function addItem(id){if(lockedDraft(cur))return toast('Aguarde a confirmação do envio.');const m=menu.find(x=>x.id===id);if(!m||m.on===false)return;const c=carts[cur]||(carts[cur]=[]);const e=c.find(i=>i.mid===id&&!i.note&&!i.extra);
  if(e)e.qty++;else c.push({k:uid(),mid:id,name:m.name,price:+m.price,qty:1,dest:m.dest||'cozinha'});saveCarts();fillCom();toast('+1 '+m.name,900)}
const sendingTables=new Set();
const sendKey=(t,restaurant=rid)=>JSON.stringify([restaurant,t]);
const lockedDraft=t=>sendingTables.has(sendKey(t));
function makeOrderBatch(restaurant,t,lines,order,actor,rate,now){
  const root='r/'+restaurant+'/',refs={};
  const items=lines.map(i=>{
    const ref=i.dest==='nada'?null:(refs[i.dest]||(refs[i.dest]=db.collection(root+'tickets').doc()));
    const row={k:i.k,mid:i.mid,name:i.name,price:i.price,qty:i.qty,dest:i.dest,tk:ref?ref.id:'',at:now,by:actor};
    if(i.note)row.note=i.note;
    if(i.extra)row.extra=i.extra;
    return row;
  });
  const orderRef=order?db.doc(root+'orders/'+order.id):db.collection(root+'orders').doc();
  const batch=db.batch();
  if(order)batch.update(orderRef,{items:AU(...items)});
  else batch.set(orderRef,{table:t,items,openedAt:now,waiter:actor,service:rate>0,serviceRate:rate,discount:0,payments:[],people:1});
  for(const [dest,ref] of Object.entries(refs))batch.set(ref,{
    order:orderRef.id,table:t,waiter:actor,dest,items:items.filter(i=>i.dest===dest).map(i=>({k:i.k,name:i.name,qty:i.qty,note:i.note||''})),status:'new',at:now
  });
  return {batch, destinations:Object.keys(refs), keys:new Set(items.map(i=>i.k))};
}
async function enviar(){
  const t=cur,restaurant=rid,account=user?.uid,draft=carts[t]||[];
  if(!draft.length||busy||!restaurant||!account)return;
  if(lockedDraft(t))return toast('Aguardando a confirmação deste pedido.');
  if(!navigator.onLine)return toast('Sem internet. O rascunho continua guardado neste aparelho.');
  const key=sendKey(t,restaurant);
  sendingTables.add(key);
  const sameSession=()=>rid===restaurant&&user?.uid===account;
  const notice=setTimeout(()=>{if(sameSession())toast('Aguardando confirmação. Não envie os mesmos itens de novo.',4500)},5000);
  try{
    const {batch,destinations,keys}=makeOrderBatch(restaurant,t,draft.map(i=>({...i})),ord(t),me.name,Math.max(0,+cfg.service||0),Date.now());
    await batch.commit();
    if(!sameSession())return;
    carts[t]=(carts[t]||[]).filter(i=>!keys.has(i.k));
    saveCarts();
    const labels=destinations.map(d=>(DEST[d]||d).toLowerCase());
    toast('Pedido confirmado'+(labels.length?' para '+labels.join(' e '):''));
    if(cur===t)pane='com';
    render();return true;
  }catch(e){if(sameSession())fail(e)}
  finally{clearTimeout(notice);sendingTables.delete(key)}
}
function dlgObs(ix){if(lockedDraft(cur))return toast('Aguarde a confirmação do envio.');const i=carts[cur][ix];if(!i)return;
  dOpen(`<h2>${esc(i.name)}</h2><label>Observação<input id="o-n" value="${esc(i.note||'')}" maxlength="120" placeholder="ex.: sem cebola"></label><div class="cats" style="flex-wrap:wrap">${['sem cebola','bem passado','ao ponto','sem gelo','bem gelada','pouco sal','para viagem'].map(s=>`<button class="chip" data-a="obsq" data-s="${s}">${s}</button>`).join('')}</div><label>Acréscimo (R$)<input id="o-x" type="number" inputmode="decimal" step="0.01" min="0" value="${i.extra||''}" placeholder="0,00"></label><div class="acts" style="margin-top:14px"><button class="btn l" data-a="close">Cancelar</button><button class="btn p" data-a="obsok" data-i="${ix}">Salvar</button></div>`)}
async function cancelItem(k){
  const o=ord(cur);if(!o)return;const x=o.items.find(i=>i.k===k);if(!x)return;
  if(paidKeys(o).has(k))return toast('Esse item já foi pago. Remova o pagamento antes.');
  ask(`Cancelar ${x.qty} ${x.name}?`,'Cancelar item',async()=>{
    try{const items=o.items.filter(i=>i.k!==k);
      if(!items.length&&!(o.payments||[]).length){
        const ref=Dd('orders/'+o.id);
        await db.runTransaction(async tx=>{
          const snap=await tx.get(ref);
          if(!snap.exists)throw new Error('A comanda já foi fechada.');
          const latest=snap.data();
          if(latest.items?.length!==1||latest.items[0].k!==k||latest.items[0].qty!==x.qty||latest.payments?.length)throw new Error('A comanda mudou. Confira os itens antes de cancelar.');
          tx.delete(ref);
        });
        tocarSininho();
      }
      else await w(Dd('orders/'+o.id).update({items,canceled:AU({...x,cBy:me.name,cAt:Date.now()})}));
      const t=x.tk&&tickets.find(z=>z.id===x.tk);
      if(t&&t.status!=='done'){const its=t.items.slice(),j=its.findIndex(y=>y.k?y.k===x.k:y.name===x.name&&y.qty===x.qty&&(y.note||'')===(x.note||''));
        if(j>=0){its.splice(j,1);if(its.length)await w(Dd('tickets/'+t.id).update({items:its}));else await w(Dd('tickets/'+t.id).delete())}}
      toast('Item cancelado');
    }catch(e){fail(e)}});
}
function dlgTransf(){dOpen(`<h2>Trocar ou juntar ${esc(lbl(cur))}</h2><p class="mut" style="margin-top:0">Se a mesa de destino já estiver aberta, as duas comandas viram uma só.</p><label>Mesa de destino<input id="tr" maxlength="30" placeholder="ex.: 7 ou BAR"></label><div class="acts" style="margin-top:14px"><button class="btn l" data-a="close">Cancelar</button><button class="btn p" data-a="trok">Mover</button></div>`)}
async function transf(){
  const to=($('#tr').value||'').trim().replace(/^mesa\s+/i,'');if(!to||to===cur)return dClose();if(lockedDraft(cur)||lockedDraft(to))return toast('Há um envio em confirmação em uma das mesas.');
  try{const o=ord(cur),dst=ord(to);
    if(o){if(dst){await w(Dd('orders/'+dst.id).update({items:AU(...o.items),payments:AU(...(o.payments||[]))}));await w(Dd('orders/'+o.id).delete())}
      else await w(Dd('orders/'+o.id).update({table:to}));
      for(const k of tickets.filter(z=>z.order===o.id&&z.status!=='done'))await w(Dd('tickets/'+k.id).update(dst?{table:to,order:dst.id}:{table:to}))}
    if(carts[cur]&&carts[cur].length){carts[to]=[...(carts[to]||[]),...carts[cur]];delete carts[cur];saveCarts()}
    toast(lbl(cur)+' → '+lbl(to));const was=view;cur=to;dClose();if(was==='pedido')app.dataset.v='';render();
  }catch(e){fail(e)}
}

/* ---------- sinal breve de mesa liberada ---------- */
let mesaBellAudio=null;
function prepararSininho(){
  try{
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC)return;
    if(!mesaBellAudio||mesaBellAudio.state==='closed')mesaBellAudio=new AC();
    if(mesaBellAudio.state!=='running')mesaBellAudio.resume()?.catch(()=>{});
  }catch(_){}
}
function tocarSininho(){
  try{
    const ctx=mesaBellAudio;
    if(!ctx||ctx.state!=='running')return;
    const now=ctx.currentTime;
    for(const [pitch,volume,release] of [[1190,.075,.46],[2388,.028,.31],[3230,.012,.23],[4735,.006,.13]]){
      const osc=ctx.createOscillator(),env=ctx.createGain();
      osc.type='sine';osc.frequency.value=pitch;
      osc.connect(env);env.connect(ctx.destination);
      env.gain.setValueAtTime(.0001,now);
      env.gain.exponentialRampToValueAtTime(volume,now+.003);
      env.gain.exponentialRampToValueAtTime(.0001,now+release);
      osc.onended=()=>{osc.disconnect();env.disconnect()};
      osc.start(now);osc.stop(now+release+.012);
    }
  }catch(_){}
}

/* ---------- pagamento ---------- */
function dlgConta(){pay={m:payModes()[0],sel:[],recv:'',cli:'',fresh:true};contaSig='';if(restaurantProfile())drawPayOverview();else drawConta()}
function paySubset(o){
  const marked=paidKeys(o);
  const available=o.items.filter(i=>!marked.has(i.k));
  pay.sel=pay.sel.filter(k=>available.some(i=>i.k===k));
  return {available,value:pay.sel.length?Math.min(totals(o).rest,selValue(o)):totals(o).rest};
}
function drawPayOverview(){
  const o=ord(cur);if(!o)return dClose();
  const tt=totals(o),{available,value}=paySubset(o);
  const rows=available.map(i=>`<button type="button" class="pay-row ${pay.sel.includes(i.k)?'on':''}" data-a="pay-item" data-k="${esc(i.k)}" aria-pressed="${pay.sel.includes(i.k)}"><span>${pay.sel.includes(i.k)?'✓':esc(i.qty)}</span><span>${esc(i.name)}</span><span class="num">${brl((i.price+(i.extra||0))*i.qty)}</span></button>`).join('');
  const body=`<div class="pay-overview"><div class="pay-page-top"><button data-a="close" aria-label="Voltar">←</button><span style="margin-right:auto">Pagamento</span><button data-a="pay-advanced" data-focus="c-d" aria-label="Desconto">%</button></div><div class="pay-paper">
  <div class="pay-paper-top"><button type="button" class="pay-symbol" data-a="pay-select" aria-label="Selecionar todos os itens">${pay.sel.length?'✓✓':'↔'}</button><strong>${tt.rest?'Por pagar':'Conta paga'}</strong><button type="button" class="pay-symbol" data-a="${NATIVE?'copiar':'imprimir'}" aria-label="${NATIVE?'Copiar conta':'Imprimir conta'}">${NATIVE?'▣':'⎙'}</button></div>
  ${tt.rest?rows:''}
  <button type="button" class="btn g pay-confirm" data-a="${tt.rest?'pay-choice':'finalizar'}">${tt.rest?'Pagar '+brl(value):'Finalizar e liberar mesa'}</button></div></div>`;
  if(dlgKind==='payintro'&&$('#dlg')?.firstChild?.innerHTML===body)return;
  dOpen(body,'payintro',true);
}
function drawPayChoice(){
  const o=ord(cur);if(!o)return dClose();
  const tt=totals(o),{value}=paySubset(o),methods=payModes(),m=methods.includes(pay.m)?pay.m:methods[0];
  pay.m=m;
  const body=`<div class="pay-overview pay-choice"><div class="pay-page-top"><button data-a="pay-back" aria-label="Voltar para Por pagar">←</button><span>Pagar pedido para ${esc(o.table)}</span></div>
  <div class="quick-methods" aria-label="Métodos de pagamento">${methods.map(x=>`<button type="button" class="${x===m?'on':''}" data-a="quick-method" data-m="${esc(x)}" aria-pressed="${x===m}">${esc(x)}</button>`).join('')}</div>
  <div class="pay-paper"><div class="quick-line"><span>Pago</span><strong>${brl(tt.paid)}</strong></div><div class="quick-line"><span>Montante devido</span><strong>${brl(value)}</strong></div>
  <button type="button" class="quick-line quick-alter" data-a="pay-alter">Alterar</button>
  ${pay.alter?`<div class="quick-edit"><label>Valor<input id="quick-v" type="number" step="0.01" min="0.01" inputmode="decimal" value="${esc(pay.custom??value.toFixed(2))}"></label>${isCash(m)?`<label>Recebido em dinheiro<input id="quick-r" type="number" step="0.01" inputmode="decimal" value="${esc(pay.recv||'')}"></label>`:''}<button class="lk" data-a="pay-advanced">Mais opções</button></div>`:''}
  ${isFiado(m)?`<label class="quick-edit">Nome do cliente<input id="quick-f" maxlength="40" value="${esc(pay.cli||'')}"></label>`:''}
  <button type="button" class="btn g pay-confirm" data-a="quick-pay" ${value>0?'':'disabled'}>Pago com ${esc(m)}</button></div></div>`;
  contaSig=paymentOrderVersion(o);
  dOpen(body,'paychoice',true);
}
function mapOrderSale(order,tt,now,who,day){
  return {...order,sub:tt.sub,svc:tt.svc,disc:tt.disc,total:tt.total,paid:tt.paid,closedAt:now,closedBy:who,day,svcRate:order.service?serviceRate(order):0};
}
async function quickPayment(){
  const o=ord(cur);if(!o||busy)return;
  if(!navigator.onLine)return toast('Conecte-se para registrar pagamentos.');
  const shown=paySubset(o).value,method=pay.m,t=cur,client=isFiado(method)?($('#quick-f')?.value||'').trim():'';
  if(isFiado(method)&&!client){$('#quick-f')?.focus();return toast('Informe o nome do cliente do fiado');}
  const v=pay.alter?r2($('#quick-v')?.value):shown;
  if(!(v>0))return toast('Informe o valor');
  const now=Date.now(),day=bizDay(now),request={id:uid(),v,method,client,keys:pay.sel.slice(),received:isCash(method)?r2($('#quick-r')?.value)||v:v,now,by:me.name};
  const ref=Dd('orders/'+o.id),sale=Dd('sales/'+day+'/orders/'+o.id);
  const expected=paymentOrderVersion(o);
  busy=true;
  try{
    const result=await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);if(!snap.exists)throw new Error('A comanda já foi fechada ou movida.');
      const latest=snap.data();
      if(paymentOrderVersion(latest)!==expected)throw new Error('A comanda mudou. Confira o valor e tente de novo.');
      const payment=paymentFor(latest,request);
      const paid={...latest,payments:[...(latest.payments||[]),payment],serviceRate:serviceRate(latest)};
      const tt=totals(paid);
      if(tt.rest<=0.004){
        tx.set(sale,mapOrderSale(paid,tt,now,request.by,day));
        tx.delete(ref);
        return {closed:true,payment};
      }
      tx.update(ref,{payments:paid.payments,serviceRate:paid.serviceRate});
      return {closed:false,payment};
    });
    if(result.closed){
      tocarSininho();dClose();toast(lbl(t)+' liberada'+(result.payment.troco?' · troco '+brl(result.payment.troco):''));
      if(view==='pedido'&&cur===t)go(back==='pedido'?'pedidos':back);
    }else{
      pay={m:method,sel:[],recv:'',cli:'',fresh:true};
      if(view==='pedido'&&cur===t&&$('#dlg'))drawPayOverview();
      toast('Pagamento parcial registrado. A mesa continua aberta.');
    }
  }catch(e){paymentError(e)}finally{busy=false}
}
function drawConta(){
  const o=ord(cur);if(!o)return dClose();
  contaSig=paymentOrderVersion(o);
  const tt=totals(o),ppl=Math.max(1,+o.people||1),pk=paidKeys(o),methods=payModes(),canChargeService=serviceRate(o)>0&&(Number(cfg.service)>0||o.service===true);
  if(!methods.includes(pay.m))pay.m=methods[0];
  pay.sel=pay.sel.filter(k=>o.items.some(i=>i.k===k)&&!pk.has(k));
  const def=pay.sel.length?Math.min(selValue(o),tt.rest):tt.rest;
  const keepV=dlgKind==='conta'&&$('#c-v')?$('#c-v').value:'';
  dOpen(`<h2>Pagamento · ${esc(lbl(cur))}</h2>
  <p class="mut" style="margin:0 0 6px;font-size:14px">Toque nos itens para pagar só uma parte da conta.</p>
  <div>${o.items.map(i=>{const p=pk.has(i.k),s=pay.sel.includes(i.k);return `<button class="sel ${p?'pd':s?'on':''}" data-a="${p?'':'selit'}" data-k="${esc(i.k)}" ${p?'disabled':''}><span class="c">${p||s?'✓':''}</span><span>${i.qty} ${esc(i.name)}${p?' · pago':''}</span><span class="num">${brl((i.price+(i.extra||0))*i.qty)}</span></button>`}).join('')}</div>
  <div class="ln" style="margin-top:8px"><span>Subtotal</span><span class="num">${brl(tt.sub)}</span></div>
${canChargeService?`<label class="ck" style="padding:6px 0"><input type="checkbox" id="c-s" ${o.service?'checked':''}> Taxa de serviço ${esc(serviceRate(o))}% <span class="num" style="margin-left:auto">${brl(tt.svc)}</span></label>`:''}
  <div class="g2"><label>Desconto (R$)<input id="c-d" type="number" inputmode="decimal" min="0" step="0.01" value="${o.discount||''}" placeholder="0,00"></label><label>Dividir por (pessoas)<input id="c-p" type="number" min="1" max="50" value="${ppl}"></label></div>
  <div class="tot"><span>Total</span><span class="num">${brl(tt.total)}</span></div>
  ${ppl>1?`<p class="mut" style="margin:0">${ppl} pessoas: ${brl(tt.total/ppl)} cada</p>`:''}
  ${(o.payments||[]).length?'<div class="sec">Pagamentos</div>'+o.payments.map((p,ix)=>`<div class="ln"><span>${esc(p.m)}${p.cli?' · '+esc(p.cli):''}${p.troco?' (troco '+brl(p.troco)+')':''}</span><span class="num">${brl(p.v)} <button class="lk" data-a="rmpay" data-i="${ix}">remover</button></span></div>`).join(''):''}
  ${tt.rest>0.004?`<div class="tot" style="color:var(--red)"><span>Falta pagar</span><span class="num">${brl(tt.rest)}</span></div>
   <div class="pays">${methods.map(m=>`<button class="btn ${pay.m===m?'on':''}" data-a="pm" data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div>
   <div class="g2"><label>Valor${pay.sel.length?' (itens selecionados'+(o.service?' + serviço':'')+')':''}<input id="c-v" type="number" inputmode="decimal" step="0.01" min="0" value="${keepV&&!pay.fresh?keepV:def.toFixed(2)}"></label>${isCash(pay.m)?`<label>Recebido em dinheiro<input id="c-r" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(pay.recv)}" placeholder="0,00"></label>`:isFiado(pay.m)?`<label>Nome do cliente<input id="c-f" maxlength="40" value="${esc(pay.cli)}" placeholder="quem vai pagar depois"></label>`:'<div></div>'}</div>
   <p id="c-t" class="num" style="margin:4px 0;font-weight:700"></p>
   ${pay.m==='Pix'?(cfg.pixKey?'<div id="qr" class="qr"><p class="mut">Gerando QR Code Pix…</p></div>':'<p class="mut" style="font-size:14px">Cadastre a chave Pix na aba Restaurante para mostrar o QR Code aqui.</p>'):''}
   <div class="acts" style="margin-top:10px">${ppl>1?`<button class="btn l" data-a="parte">1 parte (${brl(tt.total/ppl)})</button>`:'<span></span>'}<button class="btn g" data-a="addpay">Registrar pagamento</button></div>`
  :`<div class="tot" style="color:var(--grn)"><span>Conta paga</span><span class="num">${brl(tt.paid)}</span></div><button class="btn g" style="width:100%" data-a="finalizar">Finalizar e liberar mesa</button>`}
  <div class="acts" style="margin-top:10px;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))"><button class="btn l" data-a="copiar">Copiar conta</button>${NATIVE?'':'<button class="btn l" data-a="imprimir">Imprimir</button>'}<a class="btn l" style="text-align:center;text-decoration:none;display:grid;place-items:center;color:inherit" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(recibo(o))}">WhatsApp</a></div>
  <button class="btn" style="width:100%;margin-top:8px" data-a="close">Voltar</button>`,'conta',true);
  pay.fresh=false;trocoUpd();
}
function selValue(o,keys=pay.sel){const s=r2(o.items.filter(i=>keys.includes(i.k)).reduce((a,i)=>a+(i.price+(i.extra||0))*i.qty,0));return o.service?r2(s*(1+serviceRate(o)/100)):s}
let qrT=0;
function trocoUpd(){const v=+($('#c-v')&&$('#c-v').value)||0,r=+($('#c-r')&&$('#c-r').value)||0,el=$('#c-t');if(el)el.textContent=isCash(pay.m)&&r>0?(r>=v?'Troco: '+brl(r-v):'Faltam '+brl(v-r)+' em dinheiro'):'';
  if(pay.m==='Pix'&&cfg.pixKey&&$('#qr')){clearTimeout(qrT);qrT=setTimeout(()=>drawQR(v),250)}}
function paymentFor(o,request){
  const tt=totals(o),keys=request.keys;
  if(tt.rest<=0)throw new Error('A conta já está paga.');
  if(keys.length){
    const marked=paidKeys(o);
    if(keys.some(k=>marked.has(k)||!o.items.some(i=>i.k===k)))throw new Error('Os itens mudaram. Confira a comanda antes de cobrar.');
    const exact=Math.min(tt.rest,selValue(o,keys));
    if(Math.abs(request.v-exact)>0.004)throw new Error('Para marcar os itens como pagos, registre '+brl(exact)+'.');
  }
  if(request.v>tt.rest)throw new Error('O saldo mudou. Confira o valor antes de cobrar.');
  if(request.received<request.v)throw new Error('Recebido menor que o valor.');
  const p={id:request.id,m:request.method,v:request.v,at:request.now,by:request.by};
  if(keys.length)p.keys=keys;
  if(request.client)p.cli=request.client;
  if(isCash(request.method)&&request.received>request.v)p.troco=r2(request.received-request.v);
  return p;
}
function paymentError(err){if(err?.code==='unavailable'||!navigator.onLine)toast('Sem conexão. Nenhum pagamento foi confirmado.');else if(!err?.code&&err?.message)toast(err.message);else fail(err)}
async function addPay(){
  const o=ord(cur);if(!o||busy)return;
  const v=r2($('#c-v').value);
  if(!(v>0))return toast('Informe o valor');
  if(!navigator.onLine)return toast('Conecte-se para registrar pagamentos.');
  const method=pay.m,client=isFiado(method)?($('#c-f')?.value||'').trim():'';
  if(isFiado(method)&&!client)return toast('Informe o nome do cliente do fiado');
  const request={id:uid(),v,method,client,keys:pay.sel.slice(),received:isCash(method)?r2($('#c-r')?.value)||v:v,now:Date.now(),by:me.name};
  const ref=Dd('orders/'+o.id);
  busy=true;
  try{
    const p=await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);
      if(!snap.exists)throw new Error('A comanda já foi fechada ou movida.');
      const latest=snap.data();
      const previous=(latest.payments||[]).find(x=>x.id===request.id);
      if(previous)return previous;
      const next=paymentFor(latest,request);
      tx.update(ref,{payments:[...(latest.payments||[]),next],serviceRate:serviceRate(latest)});
      return next;
    });
    pay={m:method,sel:[],recv:'',cli:'',fresh:true};
    toast(p.m+' '+brl(p.v)+' registrado'+(p.troco?' · troco '+brl(p.troco):''));
  }catch(e){paymentError(e)}finally{busy=false}
}
async function removePay(index){
  const o=ord(cur),selected=o?.payments?.[index]; if(!selected||busy)return;
  if(!navigator.onLine)return toast('Conecte-se para remover pagamentos.');
  const ref=Dd('orders/'+o.id);
  busy=true;
  try{await db.runTransaction(async tx=>{
    const snap=await tx.get(ref);if(!snap.exists)throw new Error('A comanda já foi fechada.');
    const p=snap.data().payments||[], key=JSON.stringify(selected);
    const matches=p.flatMap((x,i)=>(selected.id?x.id===selected.id:JSON.stringify(x)===key)?[i]:[]);
    if(matches.length!==1)throw new Error('A lista de pagamentos mudou. Confira a conta.');
    tx.update(ref,{payments:p.filter((_,i)=>i!==matches[0])});
  });toast('Pagamento removido');}
  catch(e){paymentError(e)}finally{busy=false}
}
async function finalizar(){
  const o=ord(cur);if(!o||busy)return;
  if(!navigator.onLine)return toast('Conecte-se para finalizar a conta.');
  const now=Date.now(), d=bizDay(now), who=me.name;
  const ref=Dd('orders/'+o.id),sale=Dd('sales/'+d+'/orders/'+o.id);
  busy=true;
  try{
    const t=await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);if(!snap.exists)throw new Error('A comanda já foi fechada.');
      const latest=snap.data(),tt=totals(latest);
      if(tt.rest>0.004)throw new Error('Ainda falta pagar '+brl(tt.rest)+'. Confira o saldo.');
      tx.set(sale,{...latest,sub:tt.sub,svc:tt.svc,disc:tt.disc,total:tt.total,paid:tt.paid,closedAt:now,closedBy:who,day:d,svcRate:latest.service?serviceRate(latest):0});
      tx.delete(ref);
      return latest.table;
    });
    tocarSininho();dClose();toast(lbl(t)+' liberada');go(back==='pedido'?'pedidos':back);
  }catch(e){paymentError(e)}finally{busy=false}
}
function recibo(o,tt=totals(o),rate=serviceRate(o)){
  const L=[String(cfg.name||'').toUpperCase(),`${lbl(o.table)} · ${new Date(o.closedAt||Date.now()).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}`,'------------------------',...aggregate(o.items).map(i=>`${i.qty} ${i.name}  ${brl(i.v)}`),'------------------------',`Subtotal ${brl(tt.sub)}`];
  if(tt.svc)L.push(`Serviço ${rate}% ${brl(tt.svc)}`);if(tt.disc)L.push(`Desconto -${brl(tt.disc)}`);L.push(`TOTAL ${brl(tt.total)}`);
  const p=Math.max(1,+o.people||1);if(p>1)L.push(`${p} pessoas: ${brl(tt.total/p)} cada`);
  (o.payments||[]).forEach(x=>L.push(`Pago ${x.m}${x.cli?' ('+x.cli+')':''}: ${brl(x.v)}${x.troco?' (troco '+brl(x.troco)+')':''}`));
  if(cfg.pixKey)L.push('Pix: '+cfg.pixKey);L.push('Não é documento fiscal');return L.join('\n');
}
function printText(txt){if(NATIVE)return toast('Para imprimir, use o SNDJ no computador.');const p=$('#print');p.textContent=txt;setTimeout(()=>window.print(),50)}
/* Pix copia e cola (BR Code estático) */
function crc16(s){let c=0xFFFF;for(let i=0;i<s.length;i++){c^=s.charCodeAt(i)<<8;for(let j=0;j<8;j++)c=c&0x8000?((c<<1)^0x1021)&0xFFFF:(c<<1)&0xFFFF}return c.toString(16).toUpperCase().padStart(4,'0')}
const ascii=s=>norm(s).toUpperCase().replace(/[^A-Z0-9 ]/g,'').trim();
function pixKeyNorm(k){k=String(k||'').trim();if(k.includes('@'))return k;if(/^\+/.test(k))return '+'+k.replace(/\D/g,'');if(/^[0-9.\-\/ ()]+$/.test(k))return k.replace(/\D/g,'');return k}
function pixCode(v){const f=(id,x)=>id+String(x.length).padStart(2,'0')+x;
  const p=f('00','01')+f('26',f('00','br.gov.bcb.pix')+f('01',pixKeyNorm(cfg.pixKey)))+f('52','0000')+f('53','986')+(v>0?f('54',v.toFixed(2)):'')+f('58','BR')+f('59',(ascii(cfg.pixName||cfg.name)||'BAR').slice(0,25))+f('60',(ascii(cfg.pixCity)||'BRASIL').slice(0,15))+f('62',f('05','***'))+'6304';
  return p+crc16(p)}
function drawQR(v){const el=$('#qr');if(!el)return;try{const code=pixCode(r2(v)),qr=window.qrcode(0,'M');qr.addData(code);qr.make();
  el.innerHTML=qr.createSvgTag(4,2)+`<p class="mut" style="margin:4px 0">Pix de ${brl(v)} para ${esc(cfg.pixName||cfg.name)}</p><button class="btn l" data-a="cpix">Copiar Pix copia e cola</button>`;el.dataset.code=code}
  catch(e){el.textContent='Não consegui gerar o QR Code agora.'}}

/* ---------- cozinha ---------- */
function vCozinha(){
  shell('cozinha','<div class="wrap"><div class="bar"><h1>Cozinha e bar</h1><div class="cats" style="margin:0" id="kf"></div></div><div class="kds" id="kds"></div></div>');
  $('#kf').innerHTML=[['todos','Tudo'],['cozinha','Cozinha'],['bar','Bar']].map(([k,l])=>`<button class="chip ${kdsF===k?'on':''}" data-a="kf" data-k="${k}">${l}</button>`).join('')+`<button class="chip ${audio?'on':''}" data-a="som">${audio?'Som ligado':'Ativar som'}</button>`;
  const list=activeT().filter(k=>kdsF==='todos'||k.dest===kdsF);
  $('#kds').innerHTML=list.length?list.map(k=>{const m=Math.round((Date.now()-k.at)/60000);return `<article class="tk ${k.status}"><header><h3>${esc(lbl(k.table))}</h3><span class="num ${m>=20&&k.status!=='ready'?'late':'mut'}">${hhmm(k.at)} · ${m} min</span></header><div class="mut" style="padding:0 14px;font-size:14px">${esc(DEST[k.dest]||'')} · ${esc(k.waiter||'')} · ${STL[k.status]}</div><ul>${(k.items||[]).map(i=>`<li><b>${esc(i.qty)}</b>${esc(i.name)}${i.note?`<em>${esc(i.note)}</em>`:''}</li>`).join('')}</ul><div class="ft">${k.status==='new'?`<button class="btn y" data-a="tk" data-id="${esc(k.id)}" data-s="prep">Preparar</button><button class="btn g" data-a="tk" data-id="${esc(k.id)}" data-s="ready">Pronto</button>`:k.status==='prep'?`<button class="btn g" data-a="tk" data-id="${esc(k.id)}" data-s="ready">Pronto</button>`:`<button class="btn l" data-a="tk" data-id="${esc(k.id)}" data-s="done">Entregue</button>`}${NATIVE?'':`<button class="btn l" style="flex:0 0 auto" data-a="tkprt" data-id="${esc(k.id)}" aria-label="Imprimir comanda">Imprimir</button>`}</div></article>`}).join(''):'<p class="empty">Nenhum pedido na fila. Os novos aparecem aqui na hora, com aviso sonoro se o som estiver ligado.</p>';
}

/* ---------- relatórios ---------- */
function reportDays(end,count){
  const d=new Date(end+'T12:00:00Z');
  if(!Number.isFinite(d.getTime()))return [];
  return Array.from({length:Math.max(1,Math.min(31,count))},(_,i)=>new Date(d-i*86400000).toISOString().slice(0,10));
}
function subRep(){
  const key=[rid,rDay,rPeriod].join('|');if(rSub===key)return;
  if(rUnsub){rUnsub();rUnsub=null}
  rSub=key;rData=null;
  const got=s=>s.docs.map(d=>({id:d.id,...d.data()}));
  const done=data=>{if(rSub!==key)return;rData=data.sort((a,b)=>a.closedAt-b.closedAt);if(view==='relatorios')fillRep()};
  const error=e=>{if(rSub!==key)return;rData=[];fail(e);if(view==='relatorios')fillRep()};
  if(rPeriod===1)rUnsub=C(`sales/${rDay}/orders`).onSnapshot(s=>done(got(s)),error);
  else Promise.all(reportDays(rDay,rPeriod).map(d=>C(`sales/${d}/orders`).get().then(got))).then(d=>done(d.flat()),error);
}
function vRel(){
  shell('relatorios',`<div class="wrap"><div class="bar"><label>Período <select id="r-period"><option value="1" ${rPeriod===1?'selected':''}>Dia</option><option value="7" ${rPeriod===7?'selected':''}>Últimos 7 dias</option><option value="30" ${rPeriod===30?'selected':''}>Últimos 30 dias</option></select></label><label>Data final<input type="date" id="r-d" value="${rDay}"></label><button class="btn l" data-a="r-today">Hoje</button><button class="btn p" data-a="csv">Exportar .csv</button>${NATIVE?'':'<button class="btn l" data-a="r-print">Imprimir</button>'}</div><div id="rep"></div></div>`);
  subRep();fillRep();
}
function sec(title,total,rows){return `<section class="rs"><div class="rh"><span>${title}</span><span class="num">${total}</span></div>${rows||'<div class="ri mut">Sem dados.</div>'}</section>`}
function fillRep(){
  const el=$('#rep');if(!el)return;if(!rData){el.innerHTML='<p class="mut">Carregando vendas…</p>';return}
  const n=rData.length,tot=r2(rData.reduce((a,o)=>a+o.total,0)),svc=r2(rData.reduce((a,o)=>a+(o.svc||0),0)),disc=r2(rData.reduce((a,o)=>a+(o.disc||0),0));
  const byM=Object.create(null),byQ=Object.create(null),byW=Object.create(null),fiado=[];
  rData.forEach(o=>{(o.payments||[]).forEach(p=>{byM[p.m]=r2((byM[p.m]||0)+p.v);if(isFiado(p.m))fiado.push({cli:p.cli||'',v:p.v,t:o.table})});
    if(!o.closeStatus)aggregate(o.items).forEach(i=>{const x=byQ[i.name]||(byQ[i.name]={q:0,v:0});x.q+=i.qty;x.v=r2(x.v+i.v)});
    const w2=o.waiter||'—';byW[w2]=r2((byW[w2]||0)+o.total)});
  const pq=Object.values(byQ).reduce((a,x)=>a+x.q,0),pv=r2(Object.values(byQ).reduce((a,x)=>a+x.v,0));
  const ab=r2(orders.reduce((a,o)=>a+totals(o).total,0));
  el.innerHTML=`<div class="rl">${n?'<div class="rr quick-report-head"><span>Horário</span><span>Serviço</span><span class="h">Cancelado</span><span class="h">Pago</span><span class="h">Método de pagamento</span><span class="h">Garçom</span><span class="r">Total</span></div>'+rData.map(o=>{const ms=[...new Set((o.payments||[]).map(p=>p.m))].join(', ').toLowerCase();return `<button class="rr" data-a="sale" data-id="${esc(o.id)}"><span class="num">${rPeriod>1?new Date(o.closedAt).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' ':''}${hhmm(o.closedAt)}</span><span>${esc(lbl(o.table))}</span><span class="h num">${o.closeStatus==='canceled'?'Sim':'0'}</span><span class="h">${o.closeStatus==='hidden'?'Oculto':o.closeStatus==='canceled'?'Não':'✓'}</span><span class="h">${esc(ms)}</span><span class="h">${esc(o.waiter||'')}</span><span class="r num">${brl(o.total)}</span></button>`}).join(''):'<div class="ri mut">Nenhuma conta fechada nesse dia.</div>'}</div>
  ${sec('Resumo',brl(tot),`<div class="ri"><span>Contas fechadas</span><span class="r">${n}</span></div><div class="ri"><span>Ticket médio</span><span class="r num">${brl(n?tot/n:0)}</span></div>${svc?`<div class="ri"><span>Taxa de serviço</span><span class="r num">${brl(svc)}</span></div>`:''}<div class="ri"><span>Descontos</span><span class="r num">${brl(disc)}</span></div><div class="ri"><span>Pedidos em aberto agora</span><span class="r num">${brl(ab)}</span></div>`)}
  ${sec('Métodos de pagamento',brl(r2(Object.values(byM).reduce((a,v)=>a+v,0))),[...new Set([...payModes(),...Object.keys(byM)])].filter(m=>byM[m]).map(m=>`<div class="ri"><span>${esc(m)}</span><span class="r num">${brl(byM[m])}</span></div>`).join(''))}
  ${fiado.length?sec('Fiado',brl(fiado.reduce((v,p)=>v+p.v,0)),fiado.map(f=>`<div class="ri"><span>${esc(f.cli)} <span class="mut">· ${esc(lbl(f.t))}</span></span><span class="r num">${brl(f.v)}</span></div>`).join('')):''}
  ${sec('Usuários',brl(tot),Object.entries(byW).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="ri"><span>${esc(k)}</span><span class="r num">${brl(v)}</span></div>`).join(''))}
  ${sec(pq+' Pratos',brl(pv),Object.entries(byQ).sort((a,b)=>b[1].q-a[1].q).map(([k,x])=>`<div class="ri"><span>${x.q} ${esc(k)}</span><span class="r num">${brl(x.v)}</span></div>`).join(''))}`;
}
async function exportCSV(){
  if(!rData||!rData.length)return toast('Sem vendas nesse dia');
  const f=v=>r2(v).toFixed(2).replace('.',','),qq=s=>'"'+String(s??'').replace(/"/g,'""')+'"';
  const csv=[['Dia','Hora','Mesa','Garçom','Subtotal','Serviço','Desconto','Recebido','Pagamentos','Itens','Situação'].join(';'),...rData.map(o=>[o.day,hhmm(o.closedAt),qq(lbl(o.table)),qq(o.waiter),f(o.sub),f(o.svc),f(o.disc),f(o.total),qq((o.payments||[]).map(p=>p.m+(p.cli?' ('+p.cli+')':'')+' '+f(p.v)).join(' + ')),qq(aggregate(o.items).map(i=>i.qty+' '+i.name).join(', ')),qq(o.closeStatus==='hidden'?'Oculto':o.closeStatus==='canceled'?'Cancelado':'Pago')].join(';'))].join('\r\n');
  if(NATIVE)return copy(csv,'CSV copiado. Cole numa planilha.');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv;charset=utf-8'}));a.download=`sndj-vendas-${rDay}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
}

/* ---------- menu ---------- */
function menuCategories(profile=restaurantProfile()){
  const stored=Array.isArray(profile?.categories)?profile.categories.filter(x=>typeof x==='string'):[];
  return [...new Set([...stored,...menu.map(m=>m.cat||'Outros')])];
}
function sortedMenuItems(items,profile=restaurantProfile()){
  const rank=new Map((Array.isArray(profile?.itemOrder)?profile.itemOrder:[]).map((id,index)=>[id,index]));
  return rank.size?items.slice().sort((a,b)=>(rank.get(a.id)??1e9)-(rank.get(b.id)??1e9)):items;
}
async function editMenuProfile(fn){
  if(me?.role!=='gerente'||busy)return false;
  busy=true;const ref=Dd('config/main');
  try{
    const updated=await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);const latest=restaurantProfile(snap.data());if(!latest)throw new Error('Perfil do restaurante indisponível.');
      const profile=fn(latest);
      if(!profile)return null;
      const wait=JSON.stringify(profile);tx.update(ref,{waiterioSettings:wait});return wait;
    });
    if(updated){cfg={...cfg,waiterioSettings:updated};menuRev++;render();}
    return !!updated;
  }catch(e){paymentError(e);return false}finally{busy=false}
}
function dlgMenuOrder(kind,category=''){
  const cats=kind==='categories',values=cats?menuCategories():sortedMenuItems(menu.filter(m=>(m.cat||'Outros')===category));
  dOpen(`<h2>Reordenar ${cats?'categorias':'pratos'}</h2><div class="mlist">${values.map((x,i)=>{const id=cats?x:x.id,name=cats?x:x.name;return `<div class="ln"><button type="button" class="lk" data-a="menu-shift" data-k="${kind}" data-cat="${esc(category)}" data-id="${esc(id)}" data-step="-1" ${i?'':'disabled'} aria-label="Mover ${esc(name)} para cima">↑</button><span>${esc(name)}</span><button type="button" class="lk" data-a="menu-shift" data-k="${kind}" data-cat="${esc(category)}" data-id="${esc(id)}" data-step="1" ${i<values.length-1?'':'disabled'} aria-label="Mover ${esc(name)} para baixo">↓</button></div>`}).join('')||'<p>Nenhum prato nesta categoria.</p>'}</div><button class="btn l" data-a="close">Concluir</button>`,'menuorder',true);
}
async function shiftMenuItem(kind,c,id,step){
  if(await editMenuProfile(latest=>{
    const cats=kind==='categories',list=cats?menuCategories(latest):sortedMenuItems(menu.filter(m=>(m.cat||'Outros')===c),latest).map(m=>m.id);
    const i=list.indexOf(id),j=i+step;if(i<0||j<0||j>=list.length)return null;
    [list[i],list[j]]=[list[j],list[i]];
    if(cats)return {...latest,categories:list};
    const affected=new Set(list),previous=Array.isArray(latest.itemOrder)?latest.itemOrder:[];
    return {...latest,itemOrder:[...previous.filter(x=>!affected.has(x)),...list]};
  }))dlgMenuOrder(kind,c);
}
function vMenu(){
  const built=shell('menu',`<div class="wrap"><div class="waitmenu"><button class="wm-add" type="button" data-a="menu-add">Adicionar nova categoria</button>${restaurantProfile()?'<button class="wm-add" type="button" data-a="category-order">Reordenar categorias</button>':''}
  <form class="pnl hide" id="mf"><h3 id="mft">Novo item</h3><div class="fg"><label>Nome<input id="f-n" required maxlength="150"></label><label>Categoria<input id="f-c" list="catl" maxlength="100" placeholder="Ex.: Porções"></label><label>Preço (R$)<input id="f-p" type="number" inputmode="decimal" step="0.01" min="0" required></label><label>Vai para<select id="f-d"><option value="cozinha">Cozinha</option><option value="bar">Bar</option><option value="nada">Sem preparo</option></select></label></div><datalist id="catl"></datalist>
  <div class="bar" style="margin:12px 0 0"><button class="btn p" type="submit">Salvar item</button><button class="btn l" type="button" data-a="fx">Cancelar</button><button class="btn l hide" id="f-on" type="button" data-a="menu-availability"></button><button class="btn r hide" id="f-del" type="button" data-a="menu-remove">Excluir</button></div></form><div id="ml"></div></div><div class="bar" style="max-width:500px;justify-content:space-between;margin:10px auto"><button class="lk" type="button" data-a="menu-import">Importar</button><span class="mut" id="mc"></span></div></div>`);
  const list=$('#ml');
  if(!built&&list.dataset.rev===String(menuRev))return;
  list.dataset.rev=String(menuRev);
  $('#mc').textContent=menu.length+' itens';
  $('#catl').innerHTML=menuCategories().map(c=>`<option value="${esc(c)}">`).join('');
  const groups=new Map(menuCategories().map(c=>[c,[]]));
  for(const m of sortedMenuItems(menu)){const cat=m.cat||'Outros';if(!groups.has(cat))groups.set(cat,[]);groups.get(cat).push(m);}
  list.innerHTML=groups.size?[...groups].map(([cat,items])=>`<section><div class="wm-head">${esc(cat)}</div>${items.map(m=>`<button class="wm-row ${m.on===false?'wm-off':''}" type="button" data-a="medit" data-id="${esc(m.id)}"><span>${esc(m.name)}</span><span class="num">${Number(m.price).toFixed(2)}</span></button>`).join('')}<button class="wm-add" type="button" data-a="menu-add" data-cat="${esc(cat)}">Adicionar novo prato</button>${restaurantProfile()&&items.length>1?`<button class="wm-add" data-a="dish-order" data-cat="${esc(cat)}">Reordenar pratos</button>`: ''}</section>`).join(''):'<p class="empty">Nenhum item cadastrado.</p>';
}
function showMenuForm(cat=''){
  edit=null;
  const f=$('#mf');f.reset();f.classList.remove('hide');
  $('#mft').textContent='Novo item';$('#f-c').value=cat;
  $('#f-on').classList.add('hide');$('#f-del').classList.add('hide');
  f.scrollIntoView({behavior:'smooth',block:'start'});$('#f-n').focus({preventScroll:true});
}
function mEdit(id){
  const m=menu.find(x=>x.id===id);if(!m)return;
  showMenuForm(m.cat||'');edit=id;
  $('#f-n').value=m.name;$('#f-p').value=m.price;$('#f-d').value=m.dest||'cozinha';$('#mft').textContent='Editar item';
  $('#f-on').textContent=m.on===false?'Marcar disponível':'Marcar esgotado';$('#f-on').classList.remove('hide');$('#f-del').classList.remove('hide');
}
function mReset(){edit=null;const f=$('#mf');if(f){f.reset();f.classList.add('hide');}}
async function mSave(){
  const d={name:$('#f-n').value.trim(),cat:$('#f-c').value.trim()||'Outros',price:r2($('#f-p').value),dest:$('#f-d').value};if(!d.name)return;
  try{if(edit){await Dd('menu/'+edit).set(d,{merge:true})}else await C('menu').doc().set({...d,on:true});toast(edit?'Item atualizado':'Item adicionado');mReset()}catch(e){fail(e)}
}
async function menuAvailability(){
  const m=menu.find(x=>x.id===edit);if(!m)return;
  try{await Dd('menu/'+m.id).update({on:m.on===false});mReset();toast(m.on===false?'Item disponível':'Item esgotado')}catch(e){fail(e)}
}
function menuRemove(){
  const m=menu.find(x=>x.id===edit);if(!m)return;
  ask(`Excluir “${m.name}” do menu?`,'Excluir',async()=>{try{await Dd('menu/'+m.id).delete();mReset()}catch(e){fail(e)}});
}

/* ---------- equipe ---------- */
function vEquipe(){
  shell('equipe',`<div class="wrap"><div class="bar"><h1>Equipe</h1></div><div class="pnl"><div id="eq"></div></div>
  <form id="ef" class="pnl"><h3>Cadastrar pessoa</h3><div class="fg"><label>Nome<input id="e-n" required maxlength="30"></label><label>E-mail<input id="e-e" type="email" required autocomplete="off"></label><label>Senha (mínimo 6)<input id="e-p" type="text" required minlength="6" autocomplete="off"></label><label>Função<select id="e-r"><option value="garcom">Garçom</option><option value="cozinha">Cozinha</option><option value="gerente">Gerente</option></select></label></div>
  <button class="btn g" type="submit" style="margin-top:12px">Cadastrar</button>
  <p class="mut" style="font-size:14px;margin-bottom:0">A pessoa entra no site ou no app com esse e-mail e senha. Garçom vê Pedidos, Mesas e Cozinha. Cozinha vê só a fila de pedidos. Gerente vê tudo.</p></form></div>`);
  $('#eq').innerHTML=`<table class="stack"><thead><tr><th>Nome</th><th>E-mail</th><th>Função</th><th></th></tr></thead><tbody>${staff.map(s=>`<tr><td>${esc(s.name)}</td><td>${esc(s.email||'')}</td><td><select data-role="${esc(s.id)}" ${s.id===me.id?'disabled':''} style="min-height:36px;padding:4px 8px">${Object.entries(ROLES).map(([k,l])=>`<option value="${k}" ${s.role===k?'selected':''}>${l}</option>`).join('')}</select></td><td class="r">${s.email?`<button class="lk" data-a="sreset" data-id="${esc(s.id)}">Redefinir senha</button>`:''}${s.id===me.id?' <span class="mut">· você</span>':` · <button class="lk" style="color:var(--red)" data-a="sdel" data-id="${esc(s.id)}">Remover</button>`}</td></tr>`).join('')}</tbody></table>`;
}
async function addStaff(){
  const name=$('#e-n').value.trim(),email=$('#e-e').value.trim().toLowerCase(),pw=$('#e-p').value,role=$('#e-r').value;if(busy)return;
  if(pw.length<6)return toast('A senha precisa ter pelo menos 6 caracteres');
  busy=true;let sec=null;
  try{sec=firebase.apps.find(a=>a.name==='cadastro')||firebase.initializeApp(FB,'cadastro');
    const cred=await sec.auth().createUserWithEmailAndPassword(email,pw);
    await db.doc('users/'+cred.user.uid).set({rid,role,email,name,at:Date.now()});
    await C('staff').doc(cred.user.uid).set({name,role,email,at:Date.now()});
    await sec.auth().signOut();toast(name+' cadastrado. Entra com '+email);$('#ef').reset();
  }catch(e){if(e&&e.code==='auth/email-already-in-use')toast('Esse e-mail já tem conta no sistema. Se a pessoa foi removida antes, cadastre com outro e-mail.');else fail(e)}
  finally{busy=false;try{sec&&sec.auth().signOut()}catch(e){}}
}

/* ---------- restaurante, conta ---------- */
function vImprimir(){
  shell('imprimir','<div class="wrap settings-detail"><div class="pnl"><h3>Impressoras</h3><p class="mut">Imprima pelo navegador no computador. Selecione a impressora térmica na janela de impressão.</p><button class="btn l" type="button" data-a="print-test">Imprimir teste</button></div><div class="pnl"><h3>Pedidos abertos</h3><div id="print-orders"></div></div></div>');
  $('#print-orders').innerHTML=orders.map(o=>`<div class="ln"><span>${esc(lbl(o.table))}</span><button class="btn l" data-a="print-order" data-id="${esc(o.id)}">${NATIVE?'Copiar conta':'Imprimir conta'}</button></div>`).join('')||'<p class="mut">Nenhum pedido aberto.</p>';
}
const contactFields={phone:'Telefone',street:'Rua',postalCode:'CEP',city:'Cidade',state:'Estado',country:'País'};
function vRest(){
  const p=restaurantProfile(),contact=p?.contact||{};
  shell('restaurante',`<div class="wrap settings-detail"><div class="bar"><h1>Restaurante</h1></div>
  <form class="pnl" id="af"><h3>Info</h3><div class="fg">
  <label>Nome do restaurante<input id="a-n" maxlength="40" value="${esc(cfg.name||'')}"></label>
  <label>Número de mesas<input id="a-m" type="number" min="1" max="200" value="${esc(cfg.tables||10)}"></label>
  <label>Moeda<input value="R$ BRL" readonly></label>
  <label>Taxa de serviço (%)<input id="a-s" type="number" min="0" max="30" step="0.5" value="${esc(cfg.service??0)}"></label></div>
  ${p?`<h3 style="margin-top:18px">Métodos de pagamento</h3><label>Um método por linha<textarea id="a-pay" rows="${Math.min(8,payModes().length)}" maxlength="800">${esc(payModes().join('\n'))}</textarea></label>
  <h3 style="margin-top:18px">Serviços</h3><p class="mut">Mesa. Entrega e Leve embora não estão ativos.</p>
  <h3 style="margin-top:18px">Localização e contato</h3><div class="fg">${Object.entries(contactFields).map(([key,label])=>`<label>${label}<input id="a-contact-${key}" maxlength="100" value="${esc(contact[key]||'')}"></label>`).join('')}</div>`:''}
  <h3 style="margin-top:18px">Pix</h3><div class="fg">
  <label>Chave Pix<input id="a-k" maxlength="77" value="${esc(cfg.pixKey||'')}" placeholder="CPF, CNPJ, e-mail, +55 celular ou aleatória"></label>
  <label>Nome do recebedor<input id="a-pn" maxlength="25" value="${esc(cfg.pixName||'')}" placeholder="como está no banco"></label>
  <label>Cidade do Pix<input id="a-pc" maxlength="15" value="${esc(cfg.pixCity||'')}"></label></div>
  <button class="btn p" type="submit" style="margin-top:14px">Salvar</button></form></div>`);
}
function vConta(){
  shell('conta','<div class="wrap"><div class="bar"><h1>Conta</h1></div><div id="ct"></div></div>');
  $('#ct').innerHTML=`<div class="pnl"><h3>${esc(me.name)} · ${ROLES[me.role]||''}</h3><p class="mut" style="margin-top:0">${esc(user.email)}</p><div class="bar" style="margin:0"><button class="btn l" data-a="minhasenha">Mudar minha senha</button><button class="btn r" data-a="logout">Sair</button></div></div>
  <div class="pnl"><h3>Aviso sonoro</h3><p class="mut" style="margin-top:0">Toca quando um pedido chega na cozinha ou quando fica pronto. Precisa ser ligado em cada aparelho, toda vez que abrir.</p><button class="btn ${audio?'g':'l'}" data-a="som">${audio?'Som ligado':'Ligar som'}</button></div>
  <div class="pnl"><h3>Sobre o SNDJ</h3><p class="mut" style="margin:0">Sistema do ${esc(cfg.name||'Bar do João')}. Site e app ficam conectados em tempo real. Sem internet, os pedidos ficam guardados no aparelho e são enviados quando a conexão voltar. Não emite nota fiscal (NFC-e).</p></div>`;
}
async function saveCfg(ch){try{await Dd('config/main').update(ch);return true}catch(e){fail(e);return false}}

/* ---------- diálogo, aviso, som ---------- */
function dOpen(h,kind='',keep){const fresh=!$('#dlg'),changed=dlgKind!==kind;dlgKind=kind;let d=$('#dlg');
  if(!d){d=document.createElement('div');d.id='dlg';d.className='dlg';d.innerHTML='<div class="box" role="dialog" aria-modal="true"></div>';document.body.appendChild(d)}
  const box=d.firstChild,st=box.scrollTop;box.innerHTML=h;if(keep)box.scrollTop=st;if(fresh||changed)animateDialog(box);
  if(fresh&&!keep){const f=box.querySelector('input:not([type=checkbox])');if(f)f.focus()}}
function dClose(){dlgKind='';contaSig='';const d=$('#dlg');if(d)d.remove()}
function ask(text,ok,fn){askFn=fn;dOpen(`<h2>${esc(text)}</h2><div class="acts" style="margin-top:16px"><button class="btn l" data-a="close">Voltar</button><button class="btn r" data-a="askok">${esc(ok)}</button></div>`)}
let tT=0;function toast(m,ms=2800){let t=$('#toast');if(!t){t=document.createElement('div');t.id='toast';t.className='toast';t.setAttribute('role','status');document.body.appendChild(t)}t.textContent=m;t.classList.remove('hide');clearTimeout(tT);tT=setTimeout(()=>t.classList.add('hide'),ms)}
function som(){try{if(audio){audio.close();audio=null}else{audio=new (window.AudioContext||window.webkitAudioContext)();beep(1)}}catch(e){audio=null;toast('Som indisponível neste aparelho')}app.dataset.v='';render()}
function beep(n){if(!audio)return;try{for(let i=0;i<n;i++){const o=audio.createOscillator(),g=audio.createGain(),t0=audio.currentTime+i*.28;o.frequency.value=880;o.connect(g);g.connect(audio.destination);g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(.35,t0+.02);g.gain.exponentialRampToValueAtTime(.0001,t0+.22);o.start(t0);o.stop(t0+.24)}}catch(e){}}
async function copy(txt,okMsg){try{await navigator.clipboard.writeText(txt);toast(okMsg)}catch(e){toast('Não consegui copiar neste aparelho')}}
function openTable(t){t=String(t||'').trim().replace(/^mesa\s+/i,'');if(!t)return;go('pedido',t)}

/* ---------- eventos ---------- */
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-a]');
  if(!b){if(e.target.id==='dlg')dClose();return}
  const d=b.dataset,a=d.a;if(!a)return;
  if(b.matches('button:not(:disabled), a[href]'))animateTap(b);
  switch(a){
  case'tab':{
    const t=cur,dest=d.v,returning=view==='pedido'&&restaurantProfile()&&carts[t]?.length;
    if(!returning){go(dest);break}
    if(lockedDraft(t)){toast('Aguarde a confirmação do envio.');break}
    dOpen('<h2>Salvar alterações</h2><p>Deseja salvar as alterações feitas?</p><div class="acts"><button class="btn l" data-a="draft-no" data-v="'+esc(dest)+'">Não</button><button class="btn g" data-a="draft-yes" data-v="'+esc(dest)+'">Sim</button></div>');
    break;
  }
  case'draft-no':if(cur&&!lockedDraft(cur)){delete carts[cur];saveCarts();go(d.v)}break;
  case'draft-yes':{const t=cur;dClose();if(await enviar()&&cur===t&&!carts[t]?.length)go(d.v);break;}
  case'logout':dClose();authMode='login';auth.signOut();break;
  case'amode':authMode=d.v;render();break;
  case'novorest':{if(busy)break;busy=true;try{await criarRestaurante(user,(user.email||'Dono').split('@')[0],($('#nr-r').value||'').trim());view='pedidos'}catch(err){fail(err)}finally{busy=false}break}
  case'esqueci':{const em=($('#l-e').value||'').trim();if(!em)return toast('Digite seu e-mail primeiro');try{await auth.sendPasswordResetEmail(em);toast('Se '+em+' tiver conta, chega um link em até 5 minutos. Olhe também o Spam / Lixo eletrônico. Não tem conta? Toque em Criar conta.',7000)}catch(err){if(err&&err.code==='auth/user-not-found')toast('Não existe conta com esse e-mail. Toque em Criar conta.',5000);else fail(err)}break}
  case'minhasenha':try{await auth.sendPasswordResetEmail(user.email);toast('Enviamos um link para '+user.email+' criar uma nova senha. Olhe também o Spam.',5000)}catch(err){fail(err)}break;
  case'som':som();break;
  case'novo':dlgNovo();break;
  case'avt':openTable(d.t);break;
  case'avok':openTable($('#av').value);break;
  case'abrir':openTable(d.t);break;
  case'pagar':openPay=true;openTable(d.t);break;
  case'dots':dlgDots(d.t);break;
  case'order-close':prepararSininho();requestArchiveOrder(d.t,d.mode);break;
  case'transf2':cur=d.t;dlgTransf();break;
  case'cpy2':{const o=ord(d.t);if(o)copy(recibo(o),'Conta copiada');break}
  case'prt2':{const o=ord(d.t);dClose();if(o)printText(recibo(o));break}
  case'pane':pane=d.p;fillCom();scrollTo(0,0);break;
  case'cat':cat=d.c;fillMenu();break;
  case'add':addItem(d.id);break;
  case'mais':case'menos':{if(lockedDraft(cur))return toast('Aguarde a confirmação do envio.');const c=carts[cur],i=c&&c[+d.i];if(!i)return;i.qty+=a==='mais'?1:-1;if(i.qty<1)c.splice(+d.i,1);saveCarts();fillCom();break}
  case'obs':dlgObs(+d.i);break;
  case'obsq':{const el=$('#o-n');el.value=el.value?el.value+', '+d.s:d.s;break}
  case'obsok':{if(lockedDraft(cur))return toast('Aguarde a confirmação do envio.');const i=carts[cur]&&carts[cur][+d.i];if(i){i.note=$('#o-n').value.trim();i.extra=r2($('#o-x').value)||0;saveCarts()}dClose();fillCom();break}
  case'rmv':{const o=ord(cur);if(o?.items?.length===1&&!o.payments?.length)prepararSininho();cancelItem(d.k);break}
  case'enviar':enviar();break;
  case'transf':dlgTransf();break;
  case'trok':transf();break;
  case'order-search':{const open=document.body.classList.toggle('order-searching');const field=$('#busca');if(open){pane='menu';fillCom();field?.focus();}else if(field){field.value='';q='';fillMenu()}break}
  case'conta':dlgConta();break;
  case'pay-details':case'pay-advanced':drawConta();if(d.focus)$('#'+d.focus)?.focus();break;
  case'pay-item':{const i=pay.sel.indexOf(d.k);if(i>=0)pay.sel.splice(i,1);else pay.sel.push(d.k);drawPayOverview();break}
  case'pay-select':{const o=ord(cur);if(o){const {available}=paySubset(o);pay.sel=pay.sel.length?[]:available.map(i=>i.k);drawPayOverview()}break}
  case'pay-back':drawPayOverview();break;
  case'pay-choice':pay.alter=false;pay.custom=undefined;drawPayChoice();break;
  case'quick-method':pay.m=d.m;drawPayChoice();break;
  case'pay-alter':pay.alter=!pay.alter;drawPayChoice();if(pay.alter)$('#quick-v')?.focus();break;
  case'quick-pay':prepararSininho();quickPayment();break;
  case'selit':{const k=d.k,i=pay.sel.indexOf(k);if(i>=0)pay.sel.splice(i,1);else pay.sel.push(k);pay.fresh=true;drawConta();break}
  case'pm':if($('#c-f'))pay.cli=$('#c-f').value;pay.m=d.m;drawConta();break;
  case'parte':{const o=ord(cur);if(!o)return;const tt=totals(o);$('#c-v').value=Math.min(tt.rest,r2(tt.total/Math.max(1,+o.people||1))).toFixed(2);trocoUpd();break}
  case'addpay':addPay();break;
  case'rmpay':removePay(+d.i);break
  case'finalizar':prepararSininho();finalizar();break;
  case'copiar':{const o=ord(cur);if(o)copy(recibo(o),'Conta copiada');break}
  case'imprimir':{const o=ord(cur);if(o)printText(recibo(o));break}
  case'print-test':printText((cfg.name||'SNDJ')+'\nTeste de impressão SNDJ');break;
  case'print-order':{const o=orders.find(x=>x.id===d.id);if(o){if(NATIVE)copy(recibo(o),'Conta copiada');else printText(recibo(o));}break}
  case'cpix':{const el=$('#qr');if(el&&el.dataset.code)copy(el.dataset.code,'Pix copia e cola copiado');break}
  case'kf':kdsF=d.k;LS.set('sndj-kds',kdsF);vCozinha();break;
  case'tk':try{if(d.s==='done')await w(Dd('tickets/'+d.id).delete());else await w(Dd('tickets/'+d.id).update({status:d.s,[d.s+'At']:Date.now()}))}catch(err){fail(err)}break;
  case'tkprt':{const k=tickets.find(x=>x.id===d.id);if(k)printText([lbl(k.table).toUpperCase(),`${hhmm(k.at)} · ${k.waiter||''} · ${DEST[k.dest]||''}`,'------------------------',...(k.items||[]).map(i=>`${i.qty} ${i.name}${i.note?'\n   > '+i.note:''}`)].join('\n'));break}
  case'csv':exportCSV();break;
  case'r-today':rDay=bizDay(Date.now());rPeriod=1;if($('#r-period'))$('#r-period').value='1';if($('#r-d'))$('#r-d').value=rDay;subRep();fillRep();break;
  case'r-print':{if(rData?.length)printText(['Relatório · '+rDay,...rData.map(o=>hhmm(o.closedAt)+' · '+lbl(o.table)+' · '+(o.closeStatus==='canceled'?'Cancelado':o.closeStatus==='hidden'?'Oculto':'Pago')+' · '+brl(o.total)),'TOTAL RECEBIDO '+brl(rData.reduce((sum,o)=>sum+o.total,0))].join('\n'));break;}
  case'sale':{const o=rData&&rData.find(x=>x.id===d.id);if(o)dOpen(`<h2>${esc(lbl(o.table))} · ${hhmm(o.closedAt)}</h2><pre class="rc">${esc(recibo(o,{sub:o.sub,svc:o.svc,disc:o.disc,total:o.total},o.svcRate??cfg.service))}</pre><p class="mut" style="font-size:14px">Aberta por ${esc(o.waiter||'')}, fechada por ${esc(o.closedBy||'')}.${o.closeStatus==='canceled'?' Comanda cancelada.':o.closeStatus==='hidden'?' Comanda oculta, sem registrar pagamento adicional.':''}</p><div class="acts" style="grid-template-columns:repeat(auto-fit,minmax(110px,1fr))"><button class="btn l" data-a="close">Fechar</button>${NATIVE?'':`<button class="btn l" data-a="prsale" data-id="${esc(o.id)}">Imprimir</button>`}<button class="btn p" data-a="cpsale" data-id="${esc(o.id)}">Copiar</button></div>`);break}
  case'cpsale':case'prsale':{const o=rData&&rData.find(x=>x.id===d.id);if(!o)return;const txt=recibo(o,{sub:o.sub,svc:o.svc,disc:o.disc,total:o.total},o.svcRate??cfg.service);if(a==='cpsale')copy(txt,'Recibo copiado');else printText(txt);break}
  case'menu-add':if(d.cat||!restaurantProfile())showMenuForm(d.cat||'');else dOpen('<form id="new-cat"><h2>Adicionar nova categoria</h2><label>Nome<input id="new-cat-name" required maxlength="100"></label><div class="acts"><button type="button" class="btn l" data-a="close">Cancelar</button><button class="btn g" type="submit">Salvar</button></div></form>');break;
  case'category-order':dlgMenuOrder('categories');break;
  case'dish-order':dlgMenuOrder('items',d.cat);break;
  case'menu-shift':shiftMenuItem(d.k,d.cat,d.id,Number(d.step));break;
  case'menu-availability':menuAvailability();break;
  case'menu-remove':menuRemove();break;
  case'menu-import':{if(me?.role==='gerente'&&rid&&user?.uid){catalogInit.delete(rid+'/'+user.uid);runCatalogImport(rid,user.uid);}break}
  case'medit':mEdit(d.id);break;
  case'fx':mReset();break;
  case'mtog':{const m=menu.find(x=>x.id===d.id);if(m)try{await w(Dd('menu/'+m.id).update({on:m.on===false}))}catch(err){fail(err)}break}
  case'mdel':{const m=menu.find(x=>x.id===d.id);if(m)ask(`Excluir “${m.name}” do menu?`,'Excluir',async()=>{try{await w(Dd('menu/'+m.id).delete());if(edit===m.id)mReset()}catch(err){fail(err)}});break}
  case'sdel':{const s=staff.find(x=>x.id===d.id);if(s)ask(`Remover ${s.name} da equipe? Ele não vai mais conseguir entrar.`,'Remover',async()=>{try{await w(C('staff').doc(s.id).delete());try{await db.doc('users/'+s.id).delete()}catch(e){}toast(s.name+' removido')}catch(err){fail(err)}});break}
  case'sreset':{const s=staff.find(x=>x.id===d.id);if(s&&s.email)try{await auth.sendPasswordResetEmail(s.email);toast('Link de nova senha enviado para '+s.email,4000)}catch(err){fail(err)}break}
  case'askok':{const f=askFn;askFn=null;dClose();if(f)f();break}
  case'close':dClose();break;
  }
});
document.addEventListener('input',e=>{const id=e.target.id;
  if(id==='busca'){q=e.target.value;fillMenu()}
  else if(id==='c-v'||id==='c-r'){if(id==='c-r')pay.recv=e.target.value;trocoUpd()}
  else if(id==='c-f'||id==='quick-f')pay.cli=e.target.value;
  else if(id==='quick-v')pay.custom=e.target.value;
  else if(id==='quick-r')pay.recv=e.target.value});
document.addEventListener('change',async e=>{const id=e.target.id,o=dlgKind==='conta'&&ord(cur);
  try{
    if(id==='c-s'&&o)await w(Dd('orders/'+o.id).update({service:e.target.checked}));
    else if(id==='c-d'&&o)await w(Dd('orders/'+o.id).update({discount:Math.min(totals({...o,discount:0}).total,Math.max(0,r2(e.target.value)))}));
    else if(id==='c-p'&&o)await w(Dd('orders/'+o.id).update({people:Math.max(1,Math.min(50,Math.round(+e.target.value||1)))}));
    else if(id==='r-d'&&e.target.value){rDay=e.target.value;subRep();fillRep()}
    else if(id==='r-period'){rPeriod=Number(e.target.value)||1;subRep();fillRep()}
    else if(e.target.dataset.role){await w(C('staff').doc(e.target.dataset.role).update({role:e.target.value}));toast('Função atualizada')}
  }catch(err){fail(err)}
});
document.addEventListener('submit',async e=>{e.preventDefault();const id=e.target.id;
  if(id==='lf')doAuth();
  else if(id==='cf')doCadastro();
  else if(id==='sf')doSetup();
  else if(id==='mf')mSave();
  else if(id==='new-cat'){
    const name=$('#new-cat-name')?.value.trim();if(!name)return;
    if(await editMenuProfile(latest=>{
      const cats=menuCategories(latest);
      if(cats.some(c=>norm(c)===norm(name)))throw new Error('Essa categoria já existe.');
      return {...latest,categories:[...cats,name]};
    })){dClose();toast('Categoria adicionada');}
  }
  else if(id==='ef')addStaff();
  else if(id==='af'){
    const changes={name:$('#a-n').value.trim()||'Bar do João',tables:Math.max(1,Math.min(200,Math.round(+$('#a-m').value||10))),service:Math.min(30,Math.max(0,+$('#a-s').value||0)),pixKey:$('#a-k').value.trim(),pixName:$('#a-pn').value.trim(),pixCity:$('#a-pc').value.trim()};
    const p=restaurantProfile(),methodText=$('#a-pay');
    if(p&&methodText){
      const payments=normalizePayModes(methodText.value.split(/\r?\n/));
      if(!payments.length)return toast('Informe ao menos um método de pagamento.');
      const contact=Object.fromEntries(Object.keys(contactFields).map(k=>[k,($('#a-contact-'+k)?.value||'').trim()]));
      changes.waiterioSettings=JSON.stringify({...p,payments,contact});
    }
    if(await saveCfg(changes))toast('Dados do restaurante salvos');
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('#dlg'))dClose();
  else if(e.key==='Enter'&&e.target.id==='av'){e.preventDefault();openTable(e.target.value)}
  else if(e.key==='Enter'&&e.target.id==='tr'){e.preventDefault();transf()}
});
setInterval(()=>{if(!me||!cfg||$('#dlg'))return;if(view==='cozinha')vCozinha();else if(view==='mesas')vMesas();else if(view==='pedidos')vPedidos()},30000);
if('serviceWorker'in navigator&&!NATIVE&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
init();
})();
