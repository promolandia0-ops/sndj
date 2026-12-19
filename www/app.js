/* SBDJ · Sistema do Bar do João — app (site + Android) */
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
const serviceKind=t=>/^@r-[a-z0-9]+$/.test(t)?'pickup':/^@e-[a-z0-9]+$/.test(t)?'delivery':'table';
const isNewOrder=t=>/^@n-[a-z0-9]+$/.test(t);
const serviceLabels={table:'Mesa',pickup:'Retirada',delivery:'Entrega'};
const orderLabel=(t,details)=>serviceKind(t)==='table'?'Mesa '+t:serviceLabels[serviceKind(t)]+(details?.name?' · '+details.name:'');
const lbl=t=>isNewOrder(t)?'Pedido '+hhmm(draftHandoff(t)?.openedAt||Date.now()):orderLabel(t,ord(t)?.handoff||draftHandoff(t));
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
let canceledOrders=[],canceledSources=new Map(),hiddenSources=new Map(),locallyHidden=new Set();
let view=LS.get('sndj-view','pedidos'),back='pedidos',cur=null,carts=LS.get('sndj-carts',{}),cat='Todos',q='',pane='menu',kdsF=LS.get('sndj-kds','todos');
let draftMenuKey=null;
let audio=null,busy=false,dlgKind='',contaSig='',pay={m:'Dinheiro',sel:[],recv:'',cli:''},askFn=null,edit=null,openPay=false;
let rDay=bizDay(Date.now()),rPeriod=1,rStart=null,rMode="today",rData=null,rSub=null,rUnsub=null;
const saveCarts=()=>LS.set('sndj-carts',carts);
const handoffKey=()=> 'sndj-service-drafts:'+rid;
const draftHandoff=t=>LS.get(handoffKey(),{})[t]||null;
const isTemporaryDraft=t=>isNewOrder(t)||serviceKind(t)!=='table';
// v1.0.15 already saved @n drafts and their restaurant metadata. Never
// display temporary orders from another restaurant on a shared device.
const resumableDraft=t=>isTemporaryDraft(t)&&!!draftHandoff(t)&&Array.isArray(carts[t])&&carts[t].length>0&&!ord(t);
function renderDrafts(){
  const panel=$('#savedOrderDrafts');if(!panel)return;
  const keys=Object.keys(carts).filter(resumableDraft).sort((a,b)=>(draftHandoff(b)?.openedAt||0)-(draftHandoff(a)?.openedAt||0));
  panel.hidden=keys.length===0;
  panel.innerHTML=keys.length?'<h2>Rascunhos</h2><div class="saved-draft-list">'+keys.map(t=>{
    const meta=draftHandoff(t),lines=carts[t],qty=lines.reduce((q,i)=>q+(Number(i.qty)||0),0);
    const label=isNewOrder(t)&&meta.table?'Mesa '+meta.table:lbl(t);
    return `<button type="button" class="saved-draft" data-a="resume-draft" data-t="${esc(t)}"><span><strong>${esc(label)}</strong><small>${esc(lines.map(i=>i.name).join(', '))}</small></span><span>${qty} ${qty===1?'item':'itens'}</span></button>`;
  }).join('')+'</div>':'';
}
function saveHandoff(t,details){const all=LS.get(handoffKey(),{});if(details)all[t]=details;else delete all[t];LS.set(handoffKey(),all);}
const discloseHandoff=(t)=>ord(t)?.handoff||draftHandoff(t)||{};
const cleanHandoff=(kind,record)=>({
  name:String(record?.name||'').trim().slice(0,100),
  phone:String(record?.phone||'').trim().slice(0,32),
  ...(kind==='delivery'?{address:String(record?.address||'').trim().slice(0,220)}:{}),
  date:/^\d{4}-\d{2}-\d{2}$/.test(record?.date||'')?record.date:ymd(new Date()),
  time:/^\d{2}:\d{2}$/.test(record?.time||'')?record.time:''
});
function serviceTabs(t,fixed=false){return '<div class="service-tabs" aria-label="Tipo de pedido">'+Object.entries(serviceLabels).map(([key,label])=>`<button type="button" data-a="service-kind" data-kind="${key}" aria-label="${label}" title="${label}" aria-pressed="${serviceKind(t)===key}" ${fixed?'disabled':''}>${serviceIcons[key]}</button>`).join('')+'</div>';}
const icon=(body)=>'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+body+'</svg>';
const serviceIcons={table:icon('<path d="M4 10h16M7 10v9m10-9v9M2 7l1 9h3m16-9-1 9h-3M3 16l-1 3m19-3 1 3"/>'),pickup:icon('<path d="M5 7h14l1 13H4L5 7zm4 2V6a3 3 0 0 1 6 0v3m-6 1c1 3 5 3 6 0"/>'),delivery:icon('<circle cx="5.5" cy="17" r="2.5"/><circle cx="18.5" cy="17" r="2.5"/><path d="M1 13h8l2 3h4l3.5-4-2-6H14M4 8h5v5H4z"/>')};
function renderHandoff(t,readonly){
  const kind=serviceKind(t),f=cleanHandoff(kind,discloseHandoff(t));
  const row=(id,label,type,max='')=>`<label class="service-field"><span>${label}</span><input data-handoff="${id}" type="${type}" value="${esc(f[id]||'')}" ${max?'maxlength="'+max+'"':''} ${readonly?'readonly':''}></label>`;
  return '<div class="compact-table">'+row('name','Cliente','text',100)+row('phone','Telefone','tel',32)+(kind==='delivery'?row('address','Endereço','text',220):'')+row('date',kind==='delivery'?'Data de entrega':'Data de retirada','date')+row('time',kind==='delivery'?'Hora de entrega':'Hora de retirada','time')+'</div>';
}
function selectOrderService(kind){
  if(!Object.hasOwn(serviceLabels,kind)||ord(cur)||lockedDraft(cur)||serviceKind(cur)===kind)return;
  const previous=cur;
  const next='@'+(kind==='table'?'n':kind==='pickup'?'r':'e')+'-'+uid();
  if(carts[previous]?.length){carts[next]=carts[previous];delete carts[previous];saveCarts();}
  const old=draftHandoff(previous);if(kind==='table')saveHandoff(next,{openedAt:old?.openedAt||Date.now()});else saveHandoff(next,{...cleanHandoff(kind,old),openedAt:old?.openedAt||Date.now()});
  if(old)saveHandoff(previous,null);
  go('pedido',next);
}
if(!TABS[view])view='pedidos';

/* espera a gravação no servidor por até 1,5 s; sem internet ela fica guardada e segue depois */
function w(p){return new Promise((res,rej)=>{let t=setTimeout(()=>{t=0;res()},1500);p.then(()=>{if(t){clearTimeout(t);res()}},e=>{if(t){clearTimeout(t);rej(e)}else fail(e)})})}
let rid=null;
const C=x=>db.collection('r/'+rid+'/'+x),Dd=x=>db.doc('r/'+rid+'/'+x);
const AU=(...a)=>firebase.firestore.FieldValue.arrayUnion(...a);

/* Bundled Figtree WOFF2 font license:
Copyright 2022 The Figtree Project Authors (https://github.com/erikdkennedy/figtree)

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at:
http://scripts.sil.org/OFL


-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded, 
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
*/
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
.quick-methods{position:fixed;top:56px;left:0;right:0;overflow-x:auto;display:flex;align-items:stretch;justify-content:safe center;background:#fff;box-shadow:0 1px 3px #0003;z-index:2}
.quick-methods button{flex:0 0 auto;padding:0 15px;min-height:40px;border:0;border-radius:0;border-bottom:3px solid transparent;color:#263439;background:#fff;font-size:12px;font-weight:700;text-transform:uppercase}
.quick-methods button.on{border-bottom-color:var(--blue);background:#e3f0f8}
.pay-choice .pay-paper{margin-top:36px}
.pay-choice .pay-page-top{background:#3f92d2}
.pay-overview .pay-row.paid{color:#9aa0a6}
.pay-overview .pay-row.paid span:first-child{color:#1a7f37}
.pay-overview .pay-row.paid .pago-badge{color:#1a7f37;font-style:normal;font-weight:700;text-decoration:none;margin-left:6px;font-size:14px}
.pay-overview .pay-row.paid s{text-decoration:line-through}
.pay-overview .pay-row.pay-parcial-line{color:#1a7f37;font-weight:700;background:#eef7ee}
.pay-overview .pay-partial-line-btn{width:100%;border-top:1px solid var(--line)}
.pay-choice .pay-order-title{flex:1;text-align:center;min-width:0;text-overflow:ellipsis;white-space:nowrap;overflow:hidden}
.pay-pix-panel{padding:8px;background:#fff}
.pay-pix-panel>button{width:100%;min-height:44px;text-transform:uppercase}
.pay-pix-panel #qr:not([hidden]){margin-top:8px}
.pay-overview.pay-choice .quick-line{color:#666}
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

@font-face{font-family:Figtree;src:url(data:font/woff2;base64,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) format('woff2');font-style:normal;font-weight:400 700;font-display:swap;unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF}
@font-face{font-family:Figtree;src:url(data:font/woff2;base64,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) format('woff2');font-style:normal;font-weight:400 700;font-display:swap;unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
/* SNDJ typography: measured on equivalent POS screens. Keep receipt and icon styles separate. */
body{font-family:Figtree,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen,Ubuntu,Cantarell,"Fira Sans","Droid Sans","Helvetica Neue",Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Segoe UI Symbol";line-height:1.4}
body button,body input,body select,body textarea{font-family:inherit}
body .num{font-variant-numeric:normal}
body .btn{letter-spacing:normal}
body #barName{font-size:18px;font-weight:400}
body .tabs button,body .order-categories button,body .quick-methods button{font-size:12px;font-weight:700;letter-spacing:normal}
body .np{font-size:18px;font-weight:700}
body .oc .tt{font-size:20px;font-weight:700;line-height:24px;overflow-wrap:anywhere}
body .oc .ago{font-size:12px;font-weight:400;line-height:normal}
body .oc .its{font-size:16px;font-weight:400;line-height:normal}
body .oc .its b,body .oc .its strong{font-weight:400}
body .oc .ft{font-size:16px;font-weight:400;line-height:normal}
body .oc .ft strong,body .oc .ft b{font-weight:400}
body .oc .pg{font-size:14px;font-weight:700}
body .floor-map button:not(.floor-settings){font-family:sans-serif;font-size:clamp(13px,3.8vw,16.84px);font-weight:400;line-height:1.15}
body .floor-list .mesa .n{font-size:18px;font-weight:400;line-height:25.2px}
body .waitmenu .wm-row,body .waitmenu .wm-head,body .waitmenu .wm-add{font-size:18px;line-height:25.2px}
body .waitmenu .wm-row{font-weight:400;gap:12px}
body .waiterio-order .it b,body .waiterio-order .order-info,body .waiterio-order .order-info strong{font-size:18px;font-weight:400;line-height:normal}
body .waiterio-order .it b,body .pay-overview .pay-row span:nth-child(2){overflow-wrap:anywhere}
body .waiterio-order .row .q,body .waiterio-order .row b{font-weight:400}
body .pay-page-top,body .pay-overview .quick-line{font-size:18px;font-weight:400}
body .pay-overview .quick-line strong{font-weight:400}
body .pay-overview .pay-paper-top strong,body .pay-overview .pay-confirm{font-size:18px;font-weight:700}
body .pay-overview .pay-row{font-size:18px;font-weight:400;line-height:normal}
body .pay-overview .pay-row span:first-child{font-size:16px}
body [data-a="r-today"]{font-size:18px;font-weight:400;text-transform:none}

/* Match the compact order screen without modifying the shared order logic. */
body.waiterio-order .order-detail-wrap{padding-inline:12px}
body.waiterio-order .ped{grid-template-columns:minmax(0,7fr) minmax(240px,2fr);gap:20px;align-items:start}
body.waiterio-order .itens{grid-template-columns:repeat(4,minmax(0,1fr));max-width:950px;gap:7px}
body.waiterio-order .it{min-height:62px;padding:8px 7px;background:#fff}
body.waiterio-order .it.off{background:var(--pan2)}
body.waiterio-order .it b{line-height:1.18}
body.waiterio-order .tabsm.hide{display:none}
body.waiterio-order .ped.compact-empty .com{padding:0}
body.waiterio-order .compact-table{font-size:18px;font-weight:400;line-height:1.2}
body.waiterio-order .compact-table>div{display:flex;justify-content:space-between;align-items:center;min-height:48px;padding:8px 14px;gap:12px}
body.waiterio-order .compact-table>div>span:last-child{text-align:right;overflow-wrap:anywhere}
@media(min-width:821px){body.waiterio-order .ped[data-p=menu].compact-empty .com{display:block}}
body.waiterio-order .com{padding:12px}
body.waiterio-order .com .lst:empty{display:none}
body.waiterio-order .order-categories button{flex:1 0 auto;max-width:none;min-width:76px;padding-inline:12px;overflow:visible;text-overflow:clip}
@media(min-width:1150px){body.waiterio-order .itens{grid-template-columns:repeat(5,minmax(0,1fr))}}
@media(max-width:960px){body.waiterio-order .itens{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:820px){body.waiterio-order .ped{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){body.waiterio-order .itens{grid-template-columns:repeat(2,minmax(0,1fr))}body.waiterio-order .order-detail-wrap{padding-inline:10px}}

/* Measured against equivalent native POS views; preserve phone breakpoint. */
body.waiterio-mode{--ink:#666;--blue:#3f92d2;--bg:#dce1e3}
body.waiterio-mode .hd1{background:#3f92d2}
body.waiterio-mode .tabs button.on{background:#fff;border-bottom-width:8px}
body.waiterio-order .order-detail-wrap{max-width:none;padding:16px 16px 88px}
body.waiterio-order .ped{grid-template-columns:minmax(0,1fr) 292px;column-gap:16px}
body.waiterio-order .itens{max-width:none;gap:8px}
body.waiterio-order .it{min-height:56px;padding:6px 8px;box-shadow:0 1.5px 4px #0003,0 .5px 2px #0003}
body.waiterio-order .it b{font-size:18px;font-weight:400;line-height:normal;color:#666}
body.waiterio-order .order-categories button{min-height:44px}
body.waiterio-order .order-categories button::after{bottom:8px}
.service-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));min-height:48px;color:#666}
.service-tabs button{display:grid;place-items:center;min-height:48px;padding:0;background:transparent}
.service-tabs button[aria-pressed=true]{background:#fff}
.service-tabs button:disabled{opacity:.55}.service-tabs button:disabled[aria-pressed=true]{opacity:1}
body.waiterio-order .com:has(.service-tabs){padding:0;background:transparent;box-shadow:none;top:116px}
body.waiterio-order .com:has(.service-tabs)>:not(.service-tabs){background:#fff}
body.waiterio-order .com .compact-table{box-shadow:0 1.5px 4px #0003,0 .5px 2px #0003}
body.waiterio-order .com .lst,body.waiterio-order .com>.acts,body.waiterio-order .com>.ln,body.waiterio-order .com>.tot{padding-inline:14px}
body.waiterio-order .com>.acts{padding-bottom:12px}
body.waiterio-order .compact-table .service-field{display:grid;grid-template-columns:minmax(80px,auto) minmax(0,1fr);gap:8px;align-items:center;min-height:48px;padding:2px 14px;color:inherit;font-size:16px;font-weight:400;border-bottom:1px solid var(--line)}
body.waiterio-order .service-field input{font-size:16px;border:0;text-align:right;min-height:40px;padding:5px}
body.waiterio-order .service-field input:focus-visible{outline:2px solid var(--blue)}
@media(max-width:820px){body.waiterio-order .ped{grid-template-columns:minmax(0,1fr)}body.waiterio-order .order-detail-wrap{padding-inline:10px}}
@media(max-width:600px){body.waiterio-order .it{min-height:62px}body.waiterio-order .it b{font-size:16px}}

body .saved-drafts{max-width:970px;margin:0 auto 16px}
body .saved-drafts[hidden]{display:none}
body .saved-drafts h2{font-size:16px;margin:0 0 6px;font-weight:700}
body .saved-draft-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr));gap:8px}
body .saved-draft{background:#fff;box-shadow:0 1px 3px #0003;text-align:left;padding:9px 12px;min-height:48px;display:flex;align-items:center;justify-content:space-between;gap:12px}
body .saved-draft small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--mut)}
body .saved-draft>span:last-child{flex:none;font-size:14px}
body.waiterio-order #fab{display:block;position:fixed;z-index:9;inset:auto 0 0;margin-inline:auto;width:min(40.5vw,620px);min-height:48px;padding:0 44px;border-radius:16px 16px 0 0;background:#5cb85c;color:#fff;text-align:center;font-size:16px;font-weight:600}
body.waiterio-order #fab.hide{display:none}
body.waiterio-order #fab svg{position:absolute;left:18px;top:50%;transform:translateY(-50%)}
body.waiterio-order .it{position:relative}
body.waiterio-order .it.picked{background:#fff0c2}
body.waiterio-order .tile-count{position:absolute;right:7px;top:4px;font-size:13px;color:#65542a}
body.waiterio-order .tile-count[hidden]{display:none}
body.waiterio-order .com .lst:has(.draft-lines){padding:0;background:transparent}
body.waiterio-order .draft-lines{display:grid;gap:8px;margin:8px 0}
body.waiterio-order .draft-line{display:grid;grid-template-columns:26px minmax(0,1fr) auto 32px;align-items:center;text-align:left;gap:5px;width:100%;padding:0 0 0 12px;min-height:48px;background:#fff0c2;box-shadow:0 1.5px 3px #0003;font-size:16px;font-weight:400}
body.waiterio-order .com>.acts{grid-template-columns:minmax(0,1fr)}
body.waiterio-order .draft-line small{display:block;font-size:13px}
body.waiterio-order .draft-dots{display:grid;place-items:center;align-self:stretch;border-left:1px solid #0001;font-size:21px}
body.waiterio-order .draft-line-menu{width:min(100%,238px);margin-left:auto;background:white;box-shadow:0 1.5px 3px #0003}
body.waiterio-order .draft-line-menu>button{display:block;width:100%;text-align:left;min-height:44px;padding:0 12px;border-bottom:1px solid var(--line)}
body.waiterio-order .draft-line-menu>button span{display:inline-block;width:24px;font-size:21px}
body.waiterio-order .draft-courses{display:grid;grid-template-columns:repeat(3,1fr)}
body.waiterio-order .draft-courses button{min-height:44px;background:#fff;border-right:1px solid var(--line)}
body.waiterio-order .draft-courses button[aria-pressed=true]{background:#d9eaf6;color:#184772;font-weight:700}
@media(max-width:820px){body.waiterio-order #fab{width:calc(100% - 24px);padding-bottom:env(safe-area-inset-bottom,0px)}}

/* Orders: card geometry measured at 1363 CSS pixels on the reference. */
.wrap.orders-wrap{padding-inline:16px}
.orders-wrap>.np{width:min(480px,100%);min-height:48px;margin:0 auto 16px}
.orders-wrap #ocs{display:grid;grid-template-columns:repeat(var(--cols,1),minmax(0,180px));align-items:start;gap:16px;width:100%;max-width:calc(var(--cols,1) * 196px - 16px);margin-inline:auto}
.orders-wrap #ocs>.empty{grid-column:1/-1}
.orders-wrap #ocs>.oc{position:relative;width:100%;min-width:0;border-radius:0;box-shadow:0 1.5px 4px #0000003d,0 .5px 2px #00000030}
.orders-wrap #ocs .hc{display:block;padding:0}
.orders-wrap #ocs .tt{display:block;width:100%;padding:8px 32px 0 8px;min-height:32px;color:#626262;line-height:24px;white-space:pre-line}
.orders-wrap #ocs .dots{position:absolute;inset:0 0 auto auto;display:grid;justify-content:center;align-content:start;width:32px;height:44px;padding:10px 0 0;color:#bbb;font-size:20px;line-height:20px}
.orders-wrap #ocs .cb{padding:0}
.orders-wrap #ocs .ago{padding:0 32px 0 8px;margin:0 0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#bbb;line-height:14px}
.orders-wrap #ocs .its{padding:0 8px;color:#666;line-height:18px;overflow-wrap:anywhere}
.orders-wrap #ocs .ft{margin:0;padding:8px;gap:6px;line-height:18px;color:#bbb;align-items:baseline}
.orders-wrap #ocs .ft span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.orders-wrap #ocs .ft .num{flex:none;white-space:nowrap}
.orders-wrap #ocs .pg{min-height:33px;padding:8px;border-top:1px solid #e4e4e4;color:#bbb;line-height:16px}
@media(prefers-contrast:more){.orders-wrap #ocs :is(.ago,.ft,.pg,.dots){color:#595959}}
@media(min-width:408px){.orders-wrap #ocs{--cols:2}}
@media(min-width:604px){.orders-wrap #ocs{--cols:3}}
@media(min-width:800px){.orders-wrap #ocs{--cols:4}}
@media(min-width:996px){.orders-wrap #ocs{--cols:5}}
@media(min-width:1192px){.orders-wrap #ocs{--cols:6}}
@media(min-width:1388px){.orders-wrap #ocs{--cols:7}}
@media(min-width:1584px){.orders-wrap #ocs{--cols:8}}
@media(min-width:1780px){.orders-wrap #ocs{--cols:9}}
@media(min-width:1976px){.orders-wrap #ocs{--cols:10}}
@media(max-width:407px){.wrap.orders-wrap{padding-inline:9px}.orders-wrap #ocs{grid-template-columns:repeat(2,minmax(0,1fr));max-width:376px;gap:10px}}
@media(max-width:340px){.orders-wrap #ocs{grid-template-columns:minmax(0,180px);max-width:180px}}

.orders-wrap #ocs .oc-canceled .its{text-decoration:line-through}.orders-wrap #ocs .oc-canceled .tt,.orders-wrap #ocs .oc-canceled .ago{color:#666}
#app,.hd,.box,.toast{-webkit-user-select:none;user-select:none}
#app :is(input,textarea,[contenteditable="true"],.rc,[data-copyable]),.box :is(input,textarea,[contenteditable="true"],.rc,[data-copyable]){-webkit-user-select:text;user-select:text}
/* The empty table and balance screen use the reference's measured dimensions. */
body.waiterio-order .com .service-field:has([data-new-order]){padding:0 16px;font-size:18px;line-height:normal;height:48px;border:0;gap:8px}
body.waiterio-order .com .service-field [data-new-order]{font-size:18px;font-weight:400;padding:0;color:#666;background:#fff;width:100%}
body.waiterio-order .com .compact-table:has([data-new-order]){box-shadow:0 1.5px 4px #0000003d,0 .5px 2px #00000030}
.dlg:has(.pay-original){padding:72px 16px 16px}
.pay-original .pay-page-top{background:#3f92d2;min-height:56px}
.pay-overview.pay-original .pay-paper{width:100%;font-size:18px;color:#666;box-shadow:none}
.pay-overview.pay-original .pay-paper-top{grid-template-columns:48px minmax(0,1fr) 48px;padding:0;gap:0;height:49px;color:#666;border-bottom:1px solid #e4e4e4}
.pay-original .pay-paper-top .pay-symbol{width:48px;height:48px;color:#666}
.pay-overview.pay-original .pay-row{grid-template-columns:48px minmax(0,1fr) auto;min-height:49px;padding:0 16px 0 0;gap:0;color:#666;border-bottom:1px solid #e4e4e4}
.pay-overview.pay-original .pay-row>span{font-size:18px;line-height:normal}
.pay-overview.pay-original .pay-row>span:first-child{text-align:center}
.pay-overview.pay-original .pay-row>span:nth-child(2){padding-right:8px}
.pay-overview .btn.pay-confirm{min-height:48px;background:#5cb85c;color:#fff;box-shadow:0 1.5px 4px #0000003d,0 .5px 2px #00000030}
.dlg:has(.pay-overview){padding:0;align-items:flex-start}
.dlg:has(.pay-overview) .box:has(.pay-overview){width:100%;max-width:none;box-shadow:none;border-radius:0}
.pay-overview .pay-page-top,.pay-overview .quick-methods{position:relative;top:auto;left:auto;right:auto}
.pay-overview .pay-paper{width:calc(100% - 24px);max-width:480px;margin:13px auto 16px}
.pay-overview.pay-original .pay-paper{width:calc(100% - 32px);margin:16px auto}


`;
  style.textContent+='.waiterio-mode .floor-map.map-custom{display:block;padding:12px 12px 43px}.map-tabs{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:8px}.map-tabs button[aria-pressed=true]{border-color:var(--blue);font-weight:700}.map-canvas{position:relative;min-height:360px;border:1px solid #a28462;background:#f1d2ac;overflow:hidden}.map-editor .map-canvas{min-height:255px}.map-editor .bar{margin:10px 0;gap:8px;align-items:end}.map-editor .acts{margin-top:10px}.floor-map.map-custom .map-canvas .map-pin,.map-editor .map-canvas .map-pin{position:absolute;display:grid;place-items:center;width:43px;height:43px;min-height:0;padding:0;transform:translate(-50%,-50%);background:none;overflow:visible}.map-canvas .map-pin .tile{width:32px;height:32px;aspect-ratio:auto;display:block;border:2px solid #666;background:#fff;transform:rotate(var(--turn))}.map-canvas .map-pin.occupied .tile{background:#cce5f5}.map-canvas .map-pin.partial .tile{background:#ffe4a4}.map-canvas .map-pin.small .tile{width:23px;height:23px}.map-canvas .map-pin.large .tile{width:40px;height:40px}.map-canvas .map-pin.circle .tile{border-radius:50%}.map-canvas .map-pin.rectangle .tile{height:60%}.map-name{position:absolute;color:#33250d;font-size:12px;line-height:1.1;max-width:76px;overflow:hidden;overflow-wrap:anywhere;text-align:center;bottom:-9px}.label-top .map-name{top:-9px;bottom:auto}.label-left .map-name{right:100%;bottom:auto}.label-right .map-name{left:100%;bottom:auto}.label-hidden .map-name{display:none}.map-canvas>p{margin:16px}@media(max-width:550px){.map-canvas{min-height:335px}.floor-map.map-custom .map-canvas .map-pin{width:32px;height:32px}.floor-map.map-custom .map-canvas .map-pin .tile{width:25px;height:25px}.floor-map.map-custom .map-canvas .map-pin.large .tile{width:32px;height:32px}}';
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
    user=u;authReady=true;unsubAll();me=null;meReady=false;cfg=null;cfgReady=false;menu=[];orders=[];canceledOrders=[];canceledSources.clear();hiddenSources.clear();locallyHidden.clear();tickets=[];staff=[];tInit=false;rSub=null;rData=null;app.dataset.v='';dClose();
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

function canceledKey(day,id){return day+'/'+id;}
function visibleCanceledOrders(){
  const visible=new Map(canceledOrders.map(o=>[canceledKey(o.day,o.id),o]));
  for(const [day,records] of canceledSources)for(const o of records)visible.set(canceledKey(day,o.id),o);
  return [...visible.values()].filter(o=>!locallyHidden.has(canceledKey(o.day,o.id))&&!hiddenSources.get(o.day)?.has(o.id));
}
function watchRecentCanceled(err){
  const account=user?.uid,restaurant=rid;
  const current=()=>account===user?.uid&&restaurant===rid;
  let key='',listeners=[];
  const stop=()=>{listeners.forEach(fn=>fn());listeners=[];};
  const bind=()=>{
    if(!current())return;
    const day0=bizDay(Date.now());
    if(day0===key)return;
    key=day0;stop();
    const recent=new Set([day0,bizDay(Date.now()-86400000)]);
    for(const day of canceledSources.keys())if(!recent.has(day))canceledSources.delete(day);
    for(const day of hiddenSources.keys())if(!recent.has(day))hiddenSources.delete(day);
    canceledOrders=canceledOrders.filter(o=>recent.has(o.day));
    for(const day of recent){
      listeners.push(C('sales/'+day+'/orders').where('visibleCanceled','==',true).onSnapshot(s=>{
        if(!current())return;
        canceledSources.set(day,s.docs.map(d=>({id:d.id,...d.data(),day})).filter(o=>o.closeStatus==='canceled'));
        if(view==='pedidos')render();
      },err));
      listeners.push(C('sales/visibilidade-'+day+'/orders').onSnapshot(s=>{
        if(!current())return;
        hiddenSources.set(day,new Set(s.docs.map(d=>d.id)));if(view==='pedidos')render();
      },err));
    }
  };
  bind();const timer=setInterval(bind,60000);subs.push(()=>{clearInterval(timer);stop()});
}
function subscribe(){
  subscribed=true;
  const err=e=>{if(e&&e.code==='permission-denied')return;toast('Erro ao ler os dados. Verifique a internet.')};
  subs.push(Dd('config/main').onSnapshot(s=>{const next=s.exists?s.data():null;if(['pixKey','pixName','pixCity','name'].some(k=>cfg?.[k]!==next?.[k]))clearPixPreview();cfg=next;menuRev++;cfgReady=true;render()},e=>{cfgReady=true;err(e);render()}));
  subs.push(C('menu').onSnapshot(s=>{menu=s.docs.map(d=>({id:d.id,...d.data()})).filter(m=>m.waiterioArchived!==true).sort(menuOrder);menuRev++;render()},err));
  subs.push(C('orders').onSnapshot(s=>{orders=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>a.openedAt-b.openedAt);render()},err));
  watchRecentCanceled(err);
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
function go(v,t){draftMenuKey=null;if(v==='pedido'){back=view==='pedido'?back:view;cur=t;q='';cat='Todos';pane=ord(t)||serviceKind(t)!=='table'?'com':'menu'}else cur=null;view=v;if(v!=='pedido')LS.set('sndj-view',v);dClose();render();scrollTo(0,0);animateScreen()}
const loading=msg=>{app.dataset.v='';app.innerHTML=`<div class="center"><div class="card"><h1>SBDJ</h1><p class="mut">${msg||'Carregando o sistema…'}</p></div></div>`};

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
  $('#barName').textContent=cfg.name||'Bar do João';document.title='SBDJ · '+(cfg.name||'Bar do João');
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
  if(dlgKind==='paypartial'){const o=ord(cur);if(!o)dClose();else{const sig=paymentOrderVersion(o);if(sig!==contaSig){contaSig=sig;ppHint()}}}
}

/* ---------- entrar / criar conta ---------- */
let authMode='login';
function vAuth(){
  $('#barName').textContent='SBDJ';$('#avatar').textContent='S';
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
  <div><label for="l-p">Senha</label><div style="display:flex;gap:8px;align-items:center">
  <input id="l-p" type="password" autocomplete="current-password" required minlength="6" style="flex:1;min-width:0">
  <button class="btn" type="button" data-a="toggleloginpass" aria-controls="l-p" aria-pressed="false" aria-label="Mostrar senha" title="Mostrar senha" style="display:grid;place-items:center;flex:none;min-width:44px;min-height:44px;padding:8px">
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.7"/><path id="l-p-slash" d="M3 3l18 18" style="display:none"/></svg>
  </button></div></div></div>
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


const accountOrderKey=()=>rid&&user?.uid?'sbdj-order-prefs:'+JSON.stringify([rid,user.uid]):'';
const accountSortValues={'mesa':'Mesa, pessoa, ...','antigo':'Mais antigos primeiro','recente':'Mais recentes primeiro'};
const accountHideValues=[0,1,5,15,30,60];
let accountOrderRevealKey='',accountOrderTimer=null;
function accountOrderPrefs(){
  const key=accountOrderKey(),p=(key&&LS.get(key,{}))||{};
  return {
    sort:Object.hasOwn(accountSortValues,p.sort)?p.sort:'antigo',
    autoHideMinutes:accountHideValues.includes(p.autoHideMinutes)?p.autoHideMinutes:0,
    hidePaid:p.hidePaid===true,
    onlyMine:p.onlyMine===true
  };
}
function displayOrders(active,canceled=[]){
  clearTimeout(accountOrderTimer);accountOrderTimer=null;
  const key=accountOrderKey(),p=accountOrderPrefs(),showAll=!!key&&accountOrderRevealKey===key;
  const t=Date.now(),delay=p.autoHideMinutes*60000,all=[...active,...canceled];
  const mine=o=>o.waiterUid?o.waiterUid===user?.uid:!!me?.name&&o.waiter===me.name;
  let nextCutoff=Infinity;
  const list=all.filter(o=>{
    if(showAll)return true;
    if(p.onlyMine&&!mine(o))return false;
    if(p.hidePaid&&!o.closeStatus){const tt=totals(o);if(tt.paid>0&&tt.rest<=0)return false;}
    if(!delay||!o.closeStatus||!Number.isFinite(+o.closedAt)||+o.closedAt<=0)return true;
    const cutoff=+o.closedAt+delay;
    if(t>=cutoff)return false;
    nextCutoff=Math.min(nextCutoff,cutoff);
    return true;
  });
  if(Number.isFinite(nextCutoff))accountOrderTimer=setTimeout(()=>{
    if(view==='pedidos'&&accountOrderKey()===key)render();
  },Math.max(30,nextCutoff-t+10));
  const time=(a,b)=>(+a.openedAt||0)-(+b.openedAt||0);
  const collator=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
  list.sort((a,b)=>p.sort==='recente'?-time(a,b):p.sort==='antigo'?time(a,b):collator.compare(String(a.table||''),String(b.table||''))||time(a,b));
  const wrap=$('.orders-wrap');
  if(wrap){
    let box=$('#accountOrderFilter');
    if(!box){
      box=document.createElement('div');box.id='accountOrderFilter';box.className='bar';
      box.style.cssText='justify-content:center;margin:0 0 12px';
      wrap.insertBefore(box,$('#ocs'));
    }
    const hiddenCount=all.length-list.length;
    box.hidden=!hiddenCount&&!showAll;
    box.style.display=box.hidden?'none':'flex';
    box.innerHTML=hiddenCount?'<span class="mut" role="status">'+hiddenCount+' '+(hiddenCount===1?'cartão fora da lista pelos filtros.':'cartões fora da lista pelos filtros.')+'</span><button class="btn l" type="button" data-a="account-order-reveal">Mostrar todos</button>':showAll?'<button class="btn l" type="button" data-a="account-order-reveal">Reaplicar filtros</button>':'';
  }
  return list;
}
function accountOrderPreferencesHtml(){
  const p=accountOrderPrefs();
  const opts=(k,name,val)=>'<option value="'+k+'" '+(k===val?'selected':'')+'>'+name+'</option>';
  const sel=Object.entries(accountSortValues).map(([k,v])=>opts(k,v,p.sort)).join('');
  const delay=accountHideValues.map(n=>opts(n,n?'Após '+n+' '+(n===1?'minuto':'minutos'):'Desativado',p.autoHideMinutes)).join('');
  return '<form class="pnl" id="accountOrderPrefsForm"><h3>Pedidos</h3>'
    +'<p class="mut">Preferências desta conta neste aparelho. Só mudam a tela de Pedidos, sem alterar comandas, mesas, pagamentos ou relatórios.</p>'
    +'<div class="fg"><label>Ordenar<select id="accountOrderSort">'+sel+'</select></label>'
    +'<label>Ocultar automaticamente<select id="accountOrderAutoHide">'+delay+'</select></label></div>'
    +'<p class="mut">O prazo vale apenas para cartões já encerrados. Pedidos em atendimento nunca somem por tempo.</p>'
    +'<div class="fg"><label class="ck"><input type="checkbox" id="accountOrderHidePaid" '+(p.hidePaid?'checked':'')+'> Esconder pagos</label>'
    +'<label class="ck"><input type="checkbox" id="accountOrderOnlyMine" '+(p.onlyMine?'checked':'')+'> Mostrar apenas meus</label></div>'
    +'<button class="btn p" type="submit" style="margin-top:12px">Salvar preferências</button></form>';
}
document.addEventListener('submit',e=>{
  if(e.target.id!=='accountOrderPrefsForm')return;
  e.preventDefault();
  const key=accountOrderKey();if(!key)return;
  const form=e.target,sort=form.querySelector('#accountOrderSort').value;
  const autoHideMinutes=Number(form.querySelector('#accountOrderAutoHide').value);
  if(!Object.hasOwn(accountSortValues,sort)||!accountHideValues.includes(autoHideMinutes))return;
  const p={sort,autoHideMinutes,hidePaid:form.querySelector('#accountOrderHidePaid').checked,onlyMine:form.querySelector('#accountOrderOnlyMine').checked};
  LS.set(key,p);
  if(JSON.stringify(LS.get(key,null))!==JSON.stringify(p))return toast('Não consegui guardar as preferências neste aparelho.');
  accountOrderRevealKey='';toast('Preferências salvas neste aparelho.');
});

/* ---------- pedidos (cards) ---------- */
function vPedidos(){
  shell('pedidos','<div class="wrap orders-wrap"><button class="np" data-a="novo">Novo pedido</button><section id="savedOrderDrafts" class="saved-drafts" aria-label="Pedidos ainda não enviados" hidden></section><div class="ocs" id="ocs"></div><button class="orders-fab" type="button" data-a="novo" aria-label="Novo pedido">+</button></div>');
  renderDrafts();
  const shown=displayOrders(orders,visibleCanceledOrders());
  $('#ocs').innerHTML=shown.length?shown.map(o=>{if(o.closeStatus==='canceled')return canceledCard(o);const tt=totals(o),rd=tickets.filter(k=>k.order===o.id&&k.status==='ready').length;
    return `<article class="oc"><div class="hc"><button class="tt" data-a="abrir" data-t="${esc(o.table)}">${esc(lbl(o.table))}${rd?`<span class="bd">${rd} pronto${rd>1?'s':''}</span>`:''}${tt.paid>0?`<span class="bd y">${tt.rest>0.004?'parcial':'pago'}</span>`:''}</button><button class="dots" data-a="dots" data-t="${esc(o.table)}" aria-label="Mais opções">⋮</button></div>
    <button class="cb" data-a="abrir" data-t="${esc(o.table)}"><span class="ago">${ago(o.openedAt)}</span><div class="its">${aggregate(o.items).map(i=>`<div>${i.qty} ${esc(i.name)}${i.note?`<small>${esc(i.note)}</small>`:''}</div>`).join('')}</div><div class="ft"><span>${esc(o.waiter||'')}</span><span class="num">${brl(tt.total)}</span></div></button>
    <button class="pg" data-a="pagar" data-t="${esc(o.table)}">Pagamento</button></article>`}).join(''):'<p class="empty">Nenhum pedido aberto. Toque em NOVO PEDIDO para começar.</p>';
}
function canceledCard(o){
  return `<article class="oc oc-canceled"><div class="hc"><div class="tt">${esc(orderLabel(o.table,o.handoff))}</div><button class="dots" data-a="dots-canceled" data-id="${esc(o.id)}" data-day="${esc(o.day)}" aria-label="Mais opções do pedido cancelado">⋮</button></div><div class="cb"><span class="ago">Cancelado · ${ago(o.closedAt)}</span><div class="its">${aggregate(o.items||[]).map(i=>`<div>${i.qty} ${esc(i.name)}</div>`).join('')}</div><div class="ft"><span>${esc(o.waiter||'')}</span><span class="num">${brl(o.orderTotal||0)}</span></div></div></article>`;
}
function canceledAction(day,id){
  const order=visibleCanceledOrders().find(o=>o.day===day&&o.id===id);if(!order)return;
  dOpen(`<div class="quick-dots"><h2>${esc(orderLabel(order.table,order.handoff))}</h2><div class="mlist"><button data-a="hide-canceled" data-day="${esc(day)}" data-id="${esc(id)}">Ocultar</button></div></div>`);
}
async function hideCanceled(day,id){
  const order=visibleCanceledOrders().find(o=>o.day===day&&o.id===id);
  if(!order||busy||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!id||id.includes('/'))return;
  if(!navigator.onLine)return toast('Conecte-se para ocultar este pedido.');
  const restaurant=rid,account=user?.uid;
  const ref=Dd('sales/visibilidade-'+day+'/orders/'+id);
  busy=true;
  try{
    await db.runTransaction(async tx=>{const existing=await tx.get(ref);if(!existing.exists)tx.set(ref,{hiddenAt:Date.now()});});
    if(rid!==restaurant||user?.uid!==account)return;
    locallyHidden.add(canceledKey(day,id));dClose();if(view==='pedidos')render();toast('Pedido ocultado.');
  }catch(e){if(rid===restaurant&&user?.uid===account)paymentError(e)}
  finally{busy=false}
}
function novoPedido(){
  if(!restaurantProfile())return dlgNovo();
  const key='@n-'+uid();saveHandoff(key,{openedAt:Date.now()});go('pedido',key);
}
function dlgNovo(){
  const n=+cfg.tables||10,free=Array.from({length:n},(_,i)=>String(i+1)).filter(t=>!ord(t));
  dOpen(`<h2>Novo pedido</h2>${restaurantProfile()?serviceTabs(''):''}<label>Mesa (número ou nome)<input id="av" maxlength="30" placeholder="ex.: 5, BAR, Viagem Maria"></label>${free.length?`<div class="sec">Mesas livres</div><div class="cats" style="flex-wrap:wrap">${free.map(t=>`<button class="chip" data-a="avt" data-t="${t}">${t}</button>`).join('')}</div>`:''}<div class="acts" style="margin-top:14px"><button class="btn l" data-a="close">Cancelar</button><button class="btn p" data-a="avok">Abrir</button></div>`);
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
const paymentOrderVersion=o=>stableOrderData([o.table,o.serviceRate||0,o.items||[],o.payments||[],o.discount||0,!!o.service,o.people||1]);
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
  let canceledRecord=null;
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
      const archived={...mapOrderSale(latest,tt,now,actor,day),closeStatus:mode,orderTotal:tt.total,total:tt.paid,...(mode==='canceled'?{visibleCanceled:true}:{})};
      tx.set(archive,archived);
      if(mode==='canceled')canceledRecord={...archived,id:o.id};
      tx.delete(ref);
      tk.forEach((s,i)=>{if(s.exists&&s.data().order===o.id&&s.data().status!=='done')tx.delete(refs[i])});
    });
    if(rid!==restaurant||user?.uid!==account)return;
    orders=orders.filter(x=>x.id!==o.id);
    if(canceledRecord)canceledOrders=[...canceledOrders.filter(x=>x.id!==o.id||x.day!==day),canceledRecord];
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


let mapRoom='main',mapTable='1',mapBusy=false;
const mapOptions={shape:{square:'Quadrado',circle:'Círculo',rectangle:'Retângulo'},size:{small:'Pequena',medium:'Média',large:'Ampla'},label:{bottom:'Inferior',top:'Topo',left:'Esquerda',right:'Direita',hidden:'Escondido'}};
const mapName=(value,fallback)=>String(value??'').trim().slice(0,40)||fallback;
const mapNumber=(value,low,high,fallback)=>typeof value==='number'&&Number.isFinite(value)?Math.min(high,Math.max(low,value)):fallback;
const mapChoice=(value,key,fallback)=>Object.hasOwn(mapOptions[key],String(value))?String(value):fallback;
const mapCount=c=>Math.max(1,Math.min(200,Math.trunc(+c.tables)||10));
function readMap(c=cfg){
  const raw=c.floorLayout||{},rooms=[{id:'main',name:'Salão'}],tables={};
  for(const r of (Array.isArray(raw.rooms)?raw.rooms:[]).slice(0,20)){
    if(r?.id==='main')rooms[0].name=mapName(r.name,'Salão');
    else if(typeof r?.id==='string'&&/^r-[a-z0-9]+$/.test(r.id)&&!rooms.some(v=>v.id===r.id))rooms.push({id:r.id,name:mapName(r.name,'Sala')});
  }
  for(const [id,a] of Object.entries(raw.tables||{})){
    if(!/^[1-9][0-9]{0,2}$/.test(id)||+id>200||!a||typeof a!=='object')continue;
    const d=mapDefault(id,mapCount(c));
    tables[id]={name:mapName(a.name,id),room:rooms.some(r=>r.id===a.room)?a.room:'main',x:mapNumber(a.x,0,100,d.x),y:mapNumber(a.y,0,100,d.y),rotation:mapNumber(a.rotation,-180,180,0),size:mapChoice(a.size,'size','medium'),shape:mapChoice(a.shape,'shape','square'),label:mapChoice(a.label,'label','bottom'),hidden:a.hidden===true};
  }
  return {rooms,tables};
}
function mapDefault(id,n){
  const i=+id-1,cols=Math.max(5,Math.ceil(Math.sqrt(n))),rows=Math.ceil(n/cols);
  return {name:id,room:'main',x:10+(i%cols)*80/(cols-1),y:10+Math.floor(i/cols)*80/Math.max(1,rows-1),rotation:0,size:'medium',shape:'square',label:'bottom'};
}
function mapDraw(data,ids,room,editing=false){
  return ids.map(id=>{
    const a=data.tables[id]||mapDefault(id,ids.length),o=ord(id),status=o?(totals(o).paid>0?'partial':'occupied'):'';
    if(a.room!==room||a.hidden&&!editing)return '';
    return '<button type="button" aria-label="Mesa '+id+', '+esc(a.name)+'" class="map-pin '+status+' '+a.size+' '+a.shape+' label-'+a.label+'" data-a="'+(editing?'map-open-table':'abrir')+'" data-t="'+id+'" style="left:'+(7+a.x*.86)+'%;top:'+(7+a.y*.86)+'%;--turn:'+a.rotation+'deg"><span class="tile" aria-hidden="true"></span><span class="map-name">'+esc(a.name)+(a.hidden?' (oculta)':'')+'</span></button>';
  }).join('')||'<p class="mut">Nenhuma mesa nesta sala.</p>';
}
const mapSelect=(options,value)=>options.map(([v,n])=>'<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+esc(n)+'</option>').join('');
function openMap(room=mapRoom,id=mapTable){
  if(!rid||!restaurantProfile()||me?.role!=='gerente')return;
  const data=readMap(),n=mapCount(cfg),ids=Array.from({length:n},(_,i)=>String(i+1));
  mapRoom=data.rooms.some(r=>r.id===room)?room:'main';mapTable=ids.includes(id)?id:'1';
  const a=data.tables[mapTable]||mapDefault(mapTable,n),rooms=data.rooms.map(r=>[r.id,r.name]);
  const field=(k,label,min,max)=>'<label>'+label+'<input type="number" name="'+k+'" min="'+min+'" max="'+max+'" step="any" required value="'+a[k]+'"></label>';
  const edit=(k,label,options)=>'<label>'+label+'<select name="'+k+'">'+mapSelect(options,a[k])+'</select></label>';
  dOpen('<div class="map-editor"><h2>Configurar mapa</h2><div class="bar"><label>Sala <select id="map-editor-room">'+mapSelect(rooms,mapRoom)+'</select></label><button type="button" class="btn l" data-a="map-add-room">Adicionar sala</button><button type="button" class="btn l" data-a="map-rename-room">Renomear sala</button><button type="button" class="btn l" data-a="map-remove-room" '+(mapRoom==='main'?'disabled':'')+'>Excluir sala vazia</button><button type="button" class="btn l" data-a="map-add-table">Adicionar nova mesa</button></div><div class="map-canvas">'+mapDraw(data,ids,mapRoom,true)+'</div><div class="bar"><label>Mesa <select id="map-editor-table">'+mapSelect(ids.map(i=>[i,'Mesa '+i]),mapTable)+'</select></label></div><form id="map-table-form"><div class="fg"><label>Nome no mapa<input name="name" maxlength="40" value="'+esc(a.name)+'"></label>'+edit('room','Sala da mesa',rooms)+field('x','Posição horizontal (%)',0,100)+field('y','Posição vertical (%)',0,100)+field('rotation','Rotação (°)',-180,180)+edit('size','Tamanho',Object.entries(mapOptions.size))+edit('shape','Forma',Object.entries(mapOptions.shape))+edit('label','Rótulo',Object.entries(mapOptions.label))+'<label><input type="checkbox" name="hidden" '+(a.hidden?'checked':'')+'> Ocultar apenas no mapa</label></div><p class="mut">Muda só o mapa. O número da mesa e os pedidos não mudam.</p><div class="acts"><button type="button" class="btn l" data-a="close">Voltar</button><button type="submit" class="btn p">Salvar mesa</button></div></form></div>','map-edit',true);
}
async function writeMap(change,message){
  if(mapBusy||!rid||!restaurantProfile()||me?.role!=='gerente')return;
  if(!navigator.onLine)return toast('Conecte-se para salvar o mapa.');
  const owner=rid,account=user?.uid,ref=Dd('config/main');
  mapBusy=true;
  try{
    await db.runTransaction(async tx=>{
      const snap=await tx.get(ref);
      if(!snap.exists)throw Error('Configuração do restaurante indisponível.');
      const c=snap.data(),data=readMap(c);
      const update=change(data,c)||{};
      tx.update(ref,{floorLayout:data,...update});
    });
    if(rid===owner&&user?.uid===account){
      toast(message);
      if(dlgKind.startsWith('map-'))dClose();
    }
  }catch(e){if(rid===owner&&user?.uid===account){if(e?.code)fail(e);else toast(e?.message||'Não foi possível salvar o mapa.');}}
  finally{mapBusy=false}
}
function mapRoomForm(mode){
  if(!rid||!restaurantProfile()||me?.role!=='gerente')return;
  const data=readMap(),room=data.rooms.find(r=>r.id===mapRoom);
  if(!room)return;
  if(mode==='remove'){
    if(room.id==='main')return;
    if(Object.values(data.tables).some(a=>a.room===room.id))return toast('Mude as mesas de sala antes de excluir.');
    dOpen('<h2>Excluir sala vazia?</h2><p>'+esc(room.name)+'</p><div class="acts"><button class="btn l" data-a="map-open">Voltar</button><button class="btn r" data-a="map-confirm-remove" data-room="'+esc(room.id)+'">Excluir sala</button></div>','map-room',true);
    return;
  }
  dOpen('<h2>'+(mode==='add'?'Adicionar sala':'Renomear sala')+'</h2><form id="map-room-form" data-mode="'+mode+'" data-room="'+esc(room.id)+'"><label>Nome da sala<input name="name" maxlength="40" required value="'+(mode==='rename'?esc(room.name):'')+'"></label><div class="acts"><button type="button" class="btn l" data-a="map-open">Voltar</button><button type="submit" class="btn p">Salvar sala</button></div></form>','map-room',true);
}
function mapAddTablePrompt(){
  if(me?.role!=='gerente'||!restaurantProfile())return;
  if(mapCount(cfg)>=200)return toast('Limite de 200 mesas.');
  dOpen('<h2>Adicionar nova mesa?</h2><p>Cria a próxima mesa numerada na sala. Não abre comanda.</p><div class="acts"><button class="btn l" data-a="map-open">Voltar</button><button class="btn p" data-a="map-confirm-add-table" data-room="'+esc(mapRoom)+'">Adicionar mesa</button></div>','map-room',true);
}
function mapAddTable(room){
  return writeMap((data,c)=>{
    if(!data.rooms.some(r=>r.id===room))throw Error('Sala não encontrada.');
    const n=mapCount(c);if(n>=200)throw Error('Limite de 200 mesas.');
    const id=String(n+1);
    data.tables[id]={...mapDefault(id,n+1),room};
    return {tables:n+1};
  },'Nova mesa adicionada.');
}
function deleteMapRoom(id){
  if(id==='main')return;
  return writeMap(data=>{
    if(!data.rooms.some(r=>r.id===id))throw Error('Sala não encontrada.');
    if(Object.values(data.tables).some(a=>a.room===id))throw Error('Mude as mesas de sala antes de excluir.');
    data.rooms=data.rooms.filter(r=>r.id!==id);
  },'Sala excluída.');
}
document.addEventListener('change',e=>{
  if(e.target.id==='map-editor-room')openMap(e.target.value);
  if(e.target.id==='map-editor-table'){const id=e.target.value;openMap(readMap().tables[id]?.room||'main',id);}
});
document.addEventListener('submit',e=>{
  const f=e.target;
  if(f.id!=='map-table-form'&&f.id!=='map-room-form')return;
  e.preventDefault();if(!f.reportValidity())return;
  const fields=new FormData(f),name=mapName(fields.get('name'),'');
  if(f.id==='map-room-form'){
    if(!name)return toast('Informe o nome da sala.');
    const add=f.dataset.mode==='add', id=add?'r-'+uid():f.dataset.room;
    return writeMap(data=>{
      if(data.rooms.some(r=>r.id!==id&&norm(r.name)===norm(name)))throw Error('Já existe uma sala com esse nome.');
      if(add){if(data.rooms.length>=20)throw Error('Limite de 20 salas.');data.rooms.push({id,name});}
      else{const r=data.rooms.find(r=>r.id===id);if(!r)throw Error('Sala não encontrada.');r.name=name;}
    },add?'Sala adicionada.':'Nome atualizado.');
  }
  const id=mapTable,room=String(fields.get('room'));
  return writeMap((data,c)=>{
    if(!/^[1-9][0-9]{0,2}$/.test(id)||+id>mapCount(c))throw Error('Mesa não encontrada.');
    if(!data.rooms.some(r=>r.id===room))throw Error('Sala não encontrada.');
    data.tables[id]={room,name:name||id,x:mapNumber(Number(fields.get('x')),0,100,50),y:mapNumber(Number(fields.get('y')),0,100,50),rotation:mapNumber(Number(fields.get('rotation')),-180,180,0),shape:mapChoice(fields.get('shape'),'shape','square'),size:mapChoice(fields.get('size'),'size','medium'),label:mapChoice(fields.get('label'),'label','bottom'),hidden:fields.get('hidden')==='on'};
  },'Mapa da mesa atualizado.');
});

/* ---------- mesas ---------- */
function vMesas(){
  const profile=restaurantProfile();
  shell('mesas',`<div class="wrap floor-wrap">${profile?'':`<div class="bar"><h1>Mesas</h1><span class="mut num" id="ms"></span><button class="btn p" data-a="novo">Novo pedido</button></div>`}<div class="floor-layout"><div class="floor-map" id="floorMap" aria-label="Mapa de mesas"></div><div class="floor-list" id="mg" aria-label="Lista de mesas"></div></div><div class="legend"><span><i style="background:#fff"></i>Livre</span><span><i style="background:var(--blue)"></i>Ocupada</span><span><i style="background:var(--yel)"></i>Pagando</span><span><i style="background:var(--grn)"></i>Pedido pronto</span></div></div>`);
  const n=+cfg.tables||10,nums=Array.from({length:n},(_,i)=>String(i+1));
  const extra=[...new Set([...orders.map(o=>o.table),...Object.keys(carts).filter(k=>carts[k]&&carts[k].length)])].filter(t=>!nums.includes(t)&&serviceKind(t)==='table'&&!isNewOrder(t));
  const map=$('#floorMap'),layout=profile?readMap():null;
  if(layout&&cfg.floorLayout){
    if(!layout.rooms.some(r=>r.id===mapRoom))mapRoom='main';
    map.classList.add('map-custom');
    map.innerHTML='<div class="map-tabs" aria-label="Salas">'+layout.rooms.map(r=>'<button class="btn l" type="button" data-a="map-view-room" data-room="'+esc(r.id)+'" aria-pressed="'+(r.id===mapRoom)+'">'+esc(r.name)+'</button>').join('')+'</div><div class="map-canvas">'+mapDraw(layout,nums,mapRoom)+'</div>';
  }else{
    map.classList.remove('map-custom');
    map.innerHTML=nums.map(t=>{const o=ord(t);return `<button class="${o?(totals(o).paid>0?'partial':'occupied'):''}" type="button" data-a="abrir" data-t="${esc(t)}" aria-label="${esc(lbl(t))}"><span class="tile" aria-hidden="true"></span><span>${esc(t)}</span></button>`;}).join(''); }
  if(profile&&me.role==='gerente')map.insertAdjacentHTML('beforeend','<button class="floor-settings" type="button" data-a="map-open" aria-label="Configurar mesas">⚙</button>');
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
const courses=['','Ⅰ','Ⅱ','Ⅲ'];
const sendIcon='<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="m3 3 19 9-19 9v-7l13-2L3 10z"/></svg>';
const orderMenuCache=new WeakMap();
function syncMenuCounts(){
  if(!restaurantProfile())return;
  const grid=$('#itens'),cached=grid&&orderMenuCache.get(grid);
  if(!cached)return;
  const counts=new Map();
  for(const i of carts[cur]||[])counts.set(i.mid,(counts.get(i.mid)||0)+Number(i.qty||0));
  for(const id of new Set([...cached.counts.keys(),...counts.keys()])){
    const n=counts.get(id)||0;
    if((cached.counts.get(id)||0)===n)continue;
    const tile=cached.tiles.get(id);
    if(tile){tile.b.classList.toggle('picked',n>0);tile.mark.textContent=n?String(n):'';tile.mark.hidden=!n;}
  }
  cached.counts=counts;
}
function orderDraftRow(i,ix){
  const open=draftMenuKey===i.k;
  return `<div class="draft-order-item"><button class="draft-line" type="button" data-a="draft-item-menu" data-i="${ix}" aria-expanded="${open}"><span>${i.qty}</span><span>${esc(i.name)}${i.extrasLabel?`<small>${esc(i.extrasLabel)} · ${brl(i.extra||0)}</small>`:''}${i.note?`<small>${esc(i.note)}</small>`:''}</span><span class="draft-course">${courses[i.course]||''}</span><span class="draft-dots" aria-hidden="true">⋮</span></button>
  ${open?`<div class="draft-line-menu"><button type="button" data-a="menos" data-i="${ix}"><span aria-hidden="true">−</span> Remover prato</button><button type="button" data-a="draft-note" data-i="${ix}"><span aria-hidden="true">+</span> ${i.note?'Editar nota':'Adicionar nota'}</button><div class="draft-courses" aria-label="Etapa de serviço">${courses.slice(1).map((c,j)=>`<button type="button" data-a="draft-course" data-i="${ix}" data-course="${j+1}" aria-label="Etapa ${j+1}" aria-pressed="${i.course===j+1}">${c}</button>`).join('')}</div></div>`:''}</div>`;
}
function fillMenu(){
  const orderCats=$('#orderCats'),sections=menuCategories();
  const cats=orderCats&&sections.length?sections:['Todos',...sections];
  if(!cats.includes(cat))cat=cats[0];
  const container=orderCats||$('#cats');
  const catHtml=cats.map(c=>`<button class="${orderCats?'':'chip '}${c===cat?'on':''}" data-a="cat" data-c="${esc(c)}" aria-pressed="${c===cat}">${esc(c)}</button>`).join('');
  if(container.innerHTML!==catHtml)container.innerHTML=catHtml;
  const qq=norm(q),grid=$('#itens'),key=JSON.stringify([menuRev,cat,qq,!!orderCats]);
  const state=orderMenuCache.get(grid);
  if(state?.key===key&&state.menu===menu){syncMenuCounts();return;}
  const list=sortedMenuItems(menu.filter(m=>(orderCats&&qq||cat==='Todos'||(m.cat||'Outros')===cat)&&(!qq||norm(m.name).includes(qq))));
  grid.innerHTML=list.length?list.map(m=>`<button class="it ${m.on===false?'off':''}" data-a="add" data-id="${esc(m.id)}"><b>${esc(m.name)}</b>${orderCats?'<span class="tile-count" aria-hidden="true" hidden></span>':''}<span class="pr num">${m.on===false?'Esgotado':brl(m.price)}</span></button>`).join(''):`<p class="mut">${menu.length?'Nada encontrado.':'Menu vazio. O gerente cadastra os itens na aba Menu.'}</p>`;
  const tiles=new Map();
  for(const b of grid.querySelectorAll('.it[data-id]')){const mark=b.querySelector('.tile-count');if(mark)tiles.set(b.dataset.id,{b,mark});}
  orderMenuCache.set(grid,{key,menu,tiles,counts:new Map()});
  syncMenuCounts();
}
function itemSt(i){if(i.dest==='nada'||!i.tk)return'';const k=tickets.find(x=>x.id===i.tk);const s=k?k.status:'done';return `<span class="st ${s}">${STL[s]}</span>`}
function fillCom(){
  const t=cur,o=ord(t),c=carts[t]||[],tt=o&&totals(o),pk=o?paidKeys(o):new Set();
  const cs=r2(c.reduce((a,i)=>a+(i.price+(i.extra||0))*i.qty,0)),cq=c.reduce((a,i)=>a+i.qty,0);
  const ex=i=>i.note||i.extra?`<small>${esc(i.note||'')}${i.extra?' +'+brl(i.extra):''}</small>`:'';
  const compact=Boolean(restaurantProfile()),empty=compact&&!o&&!c.length;
  $('#ped').classList.toggle('compact-empty',empty);

  const kind=serviceKind(t),pendingTable=isNewOrder(t),details=draftHandoff(t)||{};
  const editableTable=pendingTable||(!o&&compact&&kind==='table');
  const initialTable=details.table??(pendingTable?'':t);
  const newFields=`<div class="compact-table"><label class="service-field"><span>Mesa</span><input type="text" data-new-order="table" list="new-order-tables" autocomplete="off" maxlength="30" placeholder="mesa, pessoa, ..." value="${esc(initialTable)}"></label><datalist id="new-order-tables">${Array.from({length:+cfg.tables||10},(_,i)=>'<option value="'+(i+1)+'">').join('')}</datalist><label class="service-field"><span>Clientes</span><input type="number" data-new-order="people" min="1" max="200" value="${esc(Math.max(1,+details.people||1))}"></label></div>`;
  const tableInfo=serviceTabs(t,!!o)+(kind==='table'?(editableTable?newFields:`<div class="compact-table"><div><span>Mesa</span><span>${esc(t)}</span></div><div><span>Clientes</span><span>${Math.max(1,+o?.people||1)}</span></div></div>`):renderHandoff(t,!!o));
  let h=compact?tableInfo+'<div class="lst">':`<h2>Comanda</h2><div class="mut" style="font-size:14px">${o?`Aberta às ${hhmm(o.openedAt)} por ${esc(o.waiter)} · ${mins(o.openedAt)}`:'Pedido novo'}</div><div class="lst">`;
  if(c.length&&compact)h+='<div class="draft-lines">'+c.map(orderDraftRow).join('')+'</div>';
  if(c.length&&!compact)h+='<div class="sec">A enviar</div>'+c.map((i,ix)=>`<div class="row"><div class="qty"><button data-a="menos" data-i="${ix}" aria-label="Menos">−</button><button data-a="mais" data-i="${ix}" aria-label="Mais">+</button></div><div><b>${i.qty} ${esc(i.name)}</b>${ex(i)}<button class="lk" data-a="obs" data-i="${ix}">${i.note||i.extra?'Editar observação':'+ Observação'}</button></div><span class="num">${brl((i.price+(i.extra||0))*i.qty)}</span></div>`).join('');
  if(o)h+=''+o.items.map(i=>`<div class="row"><span class="q">${i.qty}</span><div>${esc(i.name)} ${i.course?'<span class="draft-course">'+(courses[i.course]||'')+'</span> ':''}${itemSt(i)}${pk.has(i.k)?' <span class="st ready">pago</span>':''}${ex(i)}</div><button class="x num" data-a="rmv" data-k="${esc(i.k)}" title="Cancelar item">${brl((i.price+(i.extra||0))*i.qty)}</button></div>`).join('');
  if(!compact&&!o&&!c.length)h+='<p class="mut">Toque nos itens do menu para montar o pedido.</p>';
  h+='</div>';
  if(o)h+=`<div class="ln"><span>Subtotal</span><span class="num">${brl(tt.sub)}</span></div>${tt.svc?`<div class="ln"><span>Serviço ${esc(serviceRate(o))}%</span><span class="num">${brl(tt.svc)}</span></div>`:''}${tt.paid?`<div class="ln"><span>Já pago</span><span class="num">${brl(tt.paid)}</span></div>`:''}<div class="tot"><span>Total</span><span class="num">${brl(tt.total)}</span></div>`;
  if(c.length&&!compact)h+=`<div class="ln"><span>A enviar</span><span class="num">${brl(cs)}</span></div>`;
  if(compact){if(o)h+='<div class="acts"><button class="btn p" data-a="conta">Pagamento</button></div>';}
  else h+=`<div class="acts"><button class="btn g" data-a="enviar" ${c.length?'':'disabled'}>Enviar${cq?' ('+cq+')':''}</button><button class="btn p" data-a="conta" ${o?'':'disabled'}>Pagamento</button></div>`;
  $('#com').innerHTML=empty?tableInfo:h;
  $('#ped').dataset.p=pane;$('#tpm').classList.toggle('on',pane==='menu');$('#tpc').classList.toggle('on',pane==='com');
  $('#tpc').textContent='Comanda'+(o?' · '+brl(tt.total):'');
  const f=$('#fab');f.classList.toggle('hide',!c.length||(!compact&&pane!=='menu'));
  if(compact){if(!f.querySelector('svg'))f.innerHTML=sendIcon+'<span>Enviar</span>';}
  else f.textContent=`Enviar ${cq} ${cq>1?'itens':'item'} · ${brl(cs)}`;
  syncMenuCounts();
}
function addItem(id,selected=null){if(lockedDraft(cur))return toast('Aguarde a confirmação do envio.');const m=menu.find(x=>x.id===id);if(!m||m.on===false)return;const extras=readMenuExtras(m.extras);
  if(selected===null&&extras.length){
    dOpen(`<form id="menu-extra-choice" data-mid="${esc(id)}" data-t="${esc(cur)}"><h2>${esc(m.name)}</h2>${m.description?`<p>${esc(m.description)}</p>`:''}
      ${extras.map((x,i)=>`<label class="ln"><input type="checkbox" name="extra" value="${i}" data-name="${esc(x.name)}" data-price="${x.price}"><span>${esc(x.name)}</span><span>${brl(x.price)}</span></label>`).join('')}
      <div class="acts"><button type="button" class="btn l" data-a="close">Voltar</button><button type="submit" class="btn g">Adicionar ao pedido</button></div></form>`,'menuextras');
    return;
  }
  const list=Array.isArray(selected)?selected:[], extra=r2(list.reduce((sum,x)=>sum+x.price,0));
  const group=list.map(x=>x.name).join(', ');
  const c=carts[cur]||(carts[cur]=[]);
  const e=c.find(i=>i.mid===id&&!i.note&&!i.course&&(i.extra||0)===extra&&(i.extrasLabel||'')===group);
  const line=e||{k:uid(),mid:id,name:m.name,price:+m.price,qty:0,dest:m.dest||'cozinha',...(group?{extra,extrasLabel:group}:{})};
  line.qty++;if(!e)c.push(line);
  if(restaurantProfile())draftMenuKey=line.k;
  saveCarts();fillCom();if(!restaurantProfile())toast('+1 '+m.name,900)}
const sendingTables=new Set();
const sendKey=(t,restaurant=rid)=>JSON.stringify([restaurant,t]);
const lockedDraft=t=>sendingTables.has(sendKey(t));
function makeOrderBatch(restaurant,t,lines,order,actor,rate,now,handoff=null,people=1){
  const root='r/'+restaurant+'/',refs={};
  const items=lines.map(i=>{
    const ref=i.dest==='nada'?null:(refs[i.dest]||(refs[i.dest]=db.collection(root+'tickets').doc()));
    const row={k:i.k,mid:i.mid,name:i.name,price:i.price,qty:i.qty,dest:i.dest,tk:ref?ref.id:'',at:now,by:actor};
    if(i.note||i.extrasLabel)row.note=[i.note,i.extrasLabel].filter(Boolean).join(' · ');
    if(i.extrasLabel)row.extrasLabel=i.extrasLabel;
    if(i.extra)row.extra=i.extra;
    if(i.course>=1&&i.course<=3)row.course=i.course;
    return row;
  });
  const orderRef=order?db.doc(root+'orders/'+order.id):db.collection(root+'orders').doc();
  const batch=db.batch();
  if(order)batch.update(orderRef,{items:AU(...items)});
  else batch.set(orderRef,{table:t,...(handoff?{handoff}:{}),items,openedAt:now,waiter:actor,service:rate>0,serviceRate:rate,discount:0,payments:[],people});
  for(const [dest,ref] of Object.entries(refs))batch.set(ref,{
    order:orderRef.id,table:t,waiter:actor,dest,items:items.filter(i=>i.dest===dest).map(i=>({k:i.k,name:i.name,qty:i.qty,note:i.note||'',...(i.course?{course:i.course}:{})})),status:'new',at:now
  });
  return {batch, destinations:Object.keys(refs), keys:new Set(items.map(i=>i.k))};
}
function afterConfirmedSend(t,target,kind){
  if(view==='pedido'&&cur===t){
    if(kind==='table'&&restaurantProfile()&&CAN[me?.role]?.includes('mesas'))return go('mesas');
    cur=target;pane='com';
  }
  render();
}
async function enviar(){
  const t=cur,restaurant=rid,account=user?.uid;let draft=carts[t]||[];
  if(!draft.length||busy||!restaurant||!account)return;
  if(lockedDraft(t))return toast('Aguardando a confirmação deste pedido.');
  if(!navigator.onLine)return toast('Sem internet. O rascunho continua guardado neste aparelho.');
  const pendingTable=isNewOrder(t),details=draftHandoff(t)||{};
  const kind=serviceKind(t),handoff=kind!=='table'&&!ord(t)?cleanHandoff(kind,details):null;
  const editableTable=pendingTable||(restaurantProfile()&&kind==='table'&&!ord(t));
  const target=editableTable?String(details.table??(pendingTable?'':t)).trim().replace(/^mesa\s+/i,'').trim():t;
  if(editableTable&&(!target||target.startsWith('@')||Object.hasOwn(Object.prototype,target))){pane='com';fillCom();$('[data-new-order=table]')?.focus();return toast('Informe um número ou nome válido no campo Mesa.');}
  if(lockedDraft(target))return toast('Aguarde a confirmação desta mesa.');
  const existing=ord(target),people=Math.max(1,Math.min(200,Math.trunc(+details.people)||1));
  if(existing){
    const known=new Set((existing.items||[]).map(i=>i.k));
    draft=draft.filter(i=>!known.has(i.k));
    if(!draft.length){
      delete carts[t];saveCarts();saveHandoff(t,null);
      afterConfirmedSend(t,target,kind);
      toast('Os itens já foram enviados.');return true;
    }
  }
  if(handoff&&!handoff.name)return toast('Informe o nome do cliente.');
  if(kind==='delivery'&&handoff&&!handoff.address)return toast('Informe o endereço de entrega.');
  const key=sendKey(t,restaurant);
  const targetKey=sendKey(target,restaurant);sendingTables.add(key);sendingTables.add(targetKey);
  const sameSession=()=>rid===restaurant&&user?.uid===account;
  const notice=setTimeout(()=>{if(sameSession())toast('Aguardando confirmação. Não envie os mesmos itens de novo.',4500)},5000);
  try{
    const {batch,destinations,keys}=makeOrderBatch(restaurant,target,draft.map(i=>({...i})),existing,me.name,Math.max(0,+cfg.service||0),Date.now(),handoff,people);
    await batch.commit();
    if(!sameSession())return;
    carts[t]=(carts[t]||[]).filter(i=>!keys.has(i.k));
    if(isTemporaryDraft(t))delete carts[t];
    saveCarts();if(handoff||editableTable)saveHandoff(t,null);
    const labels=destinations.map(d=>(DEST[d]||d).toLowerCase());
    toast('Pedido confirmado'+(labels.length?' para '+labels.join(' e '):''));
    afterConfirmedSend(t,target,kind);return true;
  }catch(e){if(sameSession())fail(e)}
  finally{clearTimeout(notice);sendingTables.delete(key);sendingTables.delete(targetKey)}
}
function dlgDraftNote(ix){
  if(lockedDraft(cur))return;
  const i=carts[cur]?.[ix];if(!i)return;
  dOpen(`<form id="draft-note-form" data-i="${ix}"><h2>${i.note?'Editar nota':'Adicionar nota'}</h2><input id="draft-note-text" aria-label="Nota do prato" maxlength="120" value="${esc(i.note||'')}"><div class="acts" style="margin-top:12px"><button type="button" class="btn l" data-a="close">Voltar</button><button type="submit" class="btn p">Adicionar</button></div></form>`,'draft-note');
  $('#draft-note-text')?.focus();
}
document.addEventListener('submit',e=>{
  if(e.target.id!=='draft-note-form')return;
  e.preventDefault();if(lockedDraft(cur))return;
  const row=carts[cur]?.[+e.target.dataset.i];if(!row)return dClose();
  row.note=$('#draft-note-text').value.trim();saveCarts();dClose();fillCom();
});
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
const compactPaymentLayout='compact-v1';
function dlgConta(){pay={m:payModes()[0],sel:[],recv:'',cli:'',fresh:true};contaSig='';drawPayOverview()}
function paymentPageAdvanced(focus){
  pay.advancedFrom=dlgKind==='paychoice'?'paychoice':dlgKind==='payintro'?'payintro':pay.advancedFrom;
  drawConta();
  if(focus){const el=$('#'+focus);el?.focus();if(el&&el.select)el.select();}
}
function paymentBackFromAdvanced(){
  if(pay.advancedFrom==='paychoice'){
    pay.alter=false;pay.custom=undefined;drawPayChoice();
  }else if(pay.advancedFrom==='payintro')drawPayOverview();
  else dClose();
}
function drawPartial(){
  const o=ord(cur);if(!o)return dClose();
  contaSig=paymentOrderVersion(o);
  const tt=totals(o),ppl=Math.max(1,+o.people||1);
  const def=pay.custom!=null&&pay.custom!==''?esc(pay.custom):'';
  dOpen(`<div class="pay-overview pay-choice"><div class="pay-page-top"><button type="button" data-a="pay-back" aria-label="Voltar">←</button><span class="pay-order-title">Pagar parcial · ${esc(lbl(cur))}</span></div>
  <div class="pay-paper">
  <div class="quick-line"><span>Falta pagar</span><strong>${brl(tt.rest)}</strong></div>
  <div class="g2" style="margin-top:10px"><label>Valor (R$)<input id="pp-v" type="number" inputmode="decimal" step="0.01" min="0.01" value="${def}" placeholder="0,00"></label><label>Dividir por (pessoas)<input id="pp-p" type="number" min="1" max="50" value="${ppl}"></label></div>
  <p id="pp-h" class="mut" style="margin:8px 0 0;min-height:18px"></p>
  <button type="button" class="btn g pay-confirm" data-a="pp-go" style="margin-top:12px">Continuar</button></div></div>`,'paypartial',true);
  ppHint();
  const f=$('#pp-v');if(f){f.focus();f.select&&f.select();}
}
function ppHint(){
  const o=ord(cur),el=$('#pp-h');if(!o||!el)return;
  const tt=totals(o),ppl=Math.max(1,Math.round(+($('#pp-p')?.value)||1)),v=+($('#pp-v')?.value)||0;
  let msg=ppl>1?`${ppl} pessoas: ${brl(r2(tt.rest/ppl))} cada`:'';
  if(v>tt.rest+0.004)msg='Esse valor paga a conta toda.';
  el.textContent=msg;
}
function paySubset(o){
  const marked=paidKeys(o);
  const available=o.items.filter(i=>!marked.has(i.k));
  pay.sel=pay.sel.filter(k=>available.some(i=>i.k===k));
  return {available,value:pay.sel.length?Math.min(totals(o).rest,selValue(o)):totals(o).rest};
}
function pixPaymentPanel(show){
  return show?'<div class="pay-pix-panel"><button type="button" class="btn l" data-a="gen-pix">Gerar Pix</button><div id="qr" class="qr" hidden></div></div>':'';
}
function pixPaymentAmount(o){
  const subset=paySubset(o).value;
  const field=dlgKind==='conta'?$('#c-v'):dlgKind==='paychoice'&&pay.alter?$('#quick-v'):null;
  const value=field?r2(field.value):subset;
  if(!(value>0)||value>totals(o).rest||(pay.sel.length&&Math.abs(subset-value)>0.004))return 0;
  return value;
}
function clearPixPreview(){
  const el=$('#qr');
  if(el){el.hidden=true;delete el.dataset.code;el.replaceChildren()}
}
function generatePaymentPix(){
  const o=ord(cur);
  if(!o||!$('#qr'))return;
  if(!cfg?.pixKey)return toast('Cadastre a chave Pix em Restaurante. Para celular, use +55, DDD e número.');
  const v=pixPaymentAmount(o);
  if(!(v>0))return toast('Confira o valor antes de gerar o Pix.');
  drawQR(v);
}
function drawPayOverview(){
  const o=ord(cur);if(!o)return dClose();
  const tt=totals(o),{available,value}=paySubset(o);
  const showPayAmount=n=>r2(n).toFixed(2);
  const pk=paidKeys(o);
  const linhaItem=i=>{
    const amount=showPayAmount((i.price+(i.extra||0))*i.qty);
    if(pk.has(i.k))return `<div class="pay-row paid"><span>✓</span><span class="pay-item-name"><s>${esc(i.qty)} ${esc(i.name)}</s> <em class="pago-badge">pago</em></span><span class="num"><s>${esc(amount)}</s></span></div>`;
    const sel=pay.sel.includes(i.k);
    return `<button type="button" class="pay-row ${sel?'on':''}" data-a="pay-item" data-k="${esc(i.k)}" aria-pressed="${sel}"><span>${sel?'✓':esc(i.qty)}</span><span class="pay-item-name">${esc(i.name)}</span><span class="num">${esc(amount)}</span></button>`;
  };
  const rows=o.items.map(linhaItem).join('');
  const pagoParcial=tt.paid>0.004&&tt.rest>0.004?`<div class="pay-row pay-parcial-line"><span>✓</span><span>Pago parcial</span><span class="num">−${showPayAmount(tt.paid)}</span></div>`:'';
  const body=`<div class="pay-overview pay-original" data-payment-layout="${compactPaymentLayout}"><div class="pay-page-top"><button data-a="close" aria-label="Voltar">←</button><span style="margin-right:auto">Pagamento</span><button data-a="pay-advanced" data-focus="c-d" aria-label="Desconto">%</button></div><div class="pay-paper">
  <div class="pay-paper-top"><button type="button" class="pay-symbol" data-a="pay-select" aria-label="Selecionar todos os itens">${pay.sel.length?'✓✓':'↔'}</button><strong>${tt.rest?'Por pagar':'Conta paga'}</strong><button type="button" class="pay-symbol" data-a="${NATIVE?'copiar':'imprimir'}" aria-label="${NATIVE?'Copiar conta':'Imprimir conta'}">${NATIVE?'▣':'⎙'}</button></div>
  ${rows}${pagoParcial}
  <button type="button" class="btn g pay-confirm" data-a="${tt.rest?'pay-choice':'finalizar'}">${tt.rest?'Pagar R$'+showPayAmount(value):'Finalizar e liberar mesa'}</button>${tt.rest?`<button type="button" class="btn l pay-partial-line-btn" data-a="pay-partial">Pagar parcial</button>`:''}${pixPaymentPanel(tt.rest>0)}</div></div>`;
  if(dlgKind==='payintro'&&$('#dlg')?.firstChild?.innerHTML===body)return;
  dOpen(body,'payintro',true);
}
function drawPayChoice(){
  const o=ord(cur);if(!o)return dClose();
  const tt=totals(o),{value}=paySubset(o),methods=payModes(),m=methods.includes(pay.m)?pay.m:methods[0];
  pay.m=m;
  const body=`<div class="pay-overview pay-choice" data-payment-layout="${compactPaymentLayout}"><div class="pay-page-top"><button type="button" data-a="pay-back" aria-label="Voltar para Por pagar">←</button><span class="pay-order-title">Pagar pedido para ${esc(isNewOrder(o.table)?orderLabel(o.table,o.handoff):o.table)}</span></div>
  <div class="quick-methods" aria-label="Métodos de pagamento">${methods.map(x=>`<button type="button" class="${x===m?'on':''}" data-a="quick-method" data-m="${esc(x)}" aria-pressed="${x===m}">${esc(x)}</button>`).join('')}</div>
  <div class="pay-paper"><div class="quick-line"><span>Pago</span><strong>${brl(tt.paid)}</strong></div><div class="quick-line"><span>Montante devido</span><strong>${brl(value)}</strong></div>
  <button type="button" class="quick-line quick-alter" data-a="pay-alter">Pagar parcial</button>
  ${pay.alter?`<div class="quick-edit"><label>Valor<input id="quick-v" type="number" step="0.01" min="0.01" inputmode="decimal" value="${esc(pay.custom??value.toFixed(2))}"></label>${isCash(m)?`<label>Recebido em dinheiro<input id="quick-r" type="number" step="0.01" inputmode="decimal" value="${esc(pay.recv||'')}"></label>`:''}<button class="lk" data-a="pay-advanced">Mais opções</button></div>`:''}
  ${isFiado(m)?`<label class="quick-edit">Nome do cliente<input id="quick-f" maxlength="40" value="${esc(pay.cli||'')}"></label>`:''}
  <button type="button" class="btn g pay-confirm" data-a="quick-pay" ${value>0?'':'disabled'}>Pago com ${esc(m)}</button>${pixPaymentPanel(m==='Pix'&&tt.rest>0)}</div></div>`;
  const tabScroll=$('.quick-methods')?.scrollLeft||0;
  contaSig=paymentOrderVersion(o);
  dOpen(body,'paychoice',true);
  if($('.quick-methods'))$('.quick-methods').scrollLeft=tabScroll;
}
function mapOrderSale(order,tt,now,who,day){
  return {...(order.handoff?{handoff:order.handoff}:{}),...order,sub:tt.sub,svc:tt.svc,disc:tt.disc,total:tt.total,paid:tt.paid,closedAt:now,closedBy:who,day,svcRate:order.service?serviceRate(order):0};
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
   ${pixPaymentPanel(pay.m==='Pix')}
   <div class="acts" style="margin-top:10px">${ppl>1?`<button class="btn l" data-a="parte">1 parte (${brl(tt.total/ppl)})</button>`:'<span></span>'}<button class="btn g" data-a="addpay">Registrar pagamento</button></div>`
  :`<div class="tot" style="color:var(--grn)"><span>Conta paga</span><span class="num">${brl(tt.paid)}</span></div><button class="btn g" style="width:100%" data-a="finalizar">Finalizar e liberar mesa</button>`}
  <div class="acts" style="margin-top:10px;grid-template-columns:repeat(auto-fit,minmax(120px,1fr))"><button class="btn l" data-a="copiar">Copiar conta</button>${NATIVE?'':'<button class="btn l" data-a="imprimir">Imprimir</button>'}<a class="btn l" style="text-align:center;text-decoration:none;display:grid;place-items:center;color:inherit" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(recibo(o))}">WhatsApp</a></div>
  <button class="btn" style="width:100%;margin-top:8px" data-a="pay-advanced-back">Voltar</button>`,'conta',true);
  pay.fresh=false;trocoUpd();
}
function selValue(o,keys=pay.sel){const s=r2(o.items.filter(i=>keys.includes(i.k)).reduce((a,i)=>a+(i.price+(i.extra||0))*i.qty,0));return o.service?r2(s*(1+serviceRate(o)/100)):s}
function trocoUpd(){
  const o=ord(cur),rest=o?totals(o).rest:0;
  const v=+($('#c-v')&&$('#c-v').value)||0,r=+($('#c-r')&&$('#c-r').value)||0,el=$('#c-t');if(!el)return;
  let msg='';
  if(isCash(pay.m)&&r>0)msg=r>=v?'Troco: '+brl(r-v):'Faltam '+brl(v-r)+' em dinheiro';
  if(v>rest+0.004){msg=(msg?msg+' · ':'')+'Pagou a mais: troco '+brl(r2(v-rest));}
  el.textContent=msg;
}
function paymentFor(o,request){
  const tt=totals(o),keys=request.keys;
  if(tt.rest<=0)throw new Error('A conta já está paga.');
  if(keys.length){
    const marked=paidKeys(o);
    if(keys.some(k=>marked.has(k)||!o.items.some(i=>i.k===k)))throw new Error('Os itens mudaram. Confira a comanda antes de cobrar.');
    const exact=Math.min(tt.rest,selValue(o,keys));
    if(Math.abs(request.v-exact)>0.004)throw new Error('Para marcar os itens como pagos, registre '+brl(exact)+'.');
  }
  if(request.received<request.v)throw new Error('Recebido menor que o valor.');
  // Pagou a mais (ex.: conta 330, pagou 335): fecha o que falta e o excedente vira troco/sobra.
  const vAplic=keys.length?request.v:Math.min(request.v,tt.rest);
  const p={id:request.id,m:request.method,v:vAplic,at:request.now,by:request.by};
  if(keys.length)p.keys=keys;
  if(request.client)p.cli=request.client;
  const troco=r2(request.received-vAplic);
  if(troco>0)p.troco=troco;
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
  const L=[String(cfg.name||'').toUpperCase(),`${orderLabel(o.table,o.handoff)} · ${new Date(o.closedAt||Date.now()).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})}`,'------------------------',...aggregate(o.items).map(i=>`${i.qty} ${i.name}  ${brl(i.v)}`),'------------------------',`Subtotal ${brl(tt.sub)}`];
  if(tt.svc)L.push(`Serviço ${rate}% ${brl(tt.svc)}`);if(tt.disc)L.push(`Desconto -${brl(tt.disc)}`);L.push(`TOTAL ${brl(tt.total)}`);
  const p=Math.max(1,+o.people||1);if(p>1)L.push(`${p} pessoas: ${brl(tt.total/p)} cada`);
  (o.payments||[]).forEach(x=>L.push(`Pago ${x.m}${x.cli?' ('+x.cli+')':''}: ${brl(x.v)}${x.troco?' (troco '+brl(x.troco)+')':''}`));
  if(cfg.pixKey)L.push('Pix: '+cfg.pixKey);L.push('Não é documento fiscal');return L.join('\n');
}
function printText(txt){if(NATIVE)return toast('Para imprimir, use o SBDJ no computador.');const p=$('#print');p.textContent=txt;setTimeout(()=>window.print(),50)}
/* Pix copia e cola (BR Code estático) */
function crc16(s){let c=0xFFFF;for(let i=0;i<s.length;i++){c^=s.charCodeAt(i)<<8;for(let j=0;j<8;j++)c=c&0x8000?((c<<1)^0x1021)&0xFFFF:(c<<1)&0xFFFF}return c.toString(16).toUpperCase().padStart(4,'0')}
const ascii=s=>norm(s).toUpperCase().replace(/[^A-Z0-9 ]/g,'').trim();
function pixKeyNorm(k){
  k=String(k||'').trim();
  if(/^\+?[0-9.\-/ ()]+$/.test(k)){
    const d=k.replace(/\D/g,'');
    if(k.startsWith('+')||/^55\d{10,11}$/.test(d))return '+'+d;
    if(d.length===10||(/^\(\d{2}\)/.test(k)&&d.length===11))return '+55'+d;
    return d;
  }
  return k;
}
function pixCode(v){const f=(id,x)=>id+String(x.length).padStart(2,'0')+x;
  const key=pixKeyNorm(cfg.pixKey);
  if(!(v>0)||!Number.isFinite(v)||key.length>77||!(/^(?:\+[1-9]\d{7,14}|\d{11}|\d{14}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[^\s@\x80-\uFFFF]+@[^\s@\x80-\uFFFF]+\.[^\s@\x80-\uFFFF]+)$/i.test(key)))throw new Error('Chave ou valor inválido.');
  const p=f('00','01')+f('26',f('00','br.gov.bcb.pix')+f('01',key))+f('52','0000')+f('53','986')+f('54',v.toFixed(2))+f('58','BR')+f('59',(ascii(cfg.pixName||cfg.name)||'BAR').slice(0,25))+f('60',(ascii(cfg.pixCity)||'BRASIL').slice(0,15))+f('62',f('05','***'))+'6304';
  return p+crc16(p)}
function drawQR(v){const el=$('#qr');if(!el)return;delete el.dataset.code;el.hidden=false;try{const code=pixCode(r2(v)),qr=window.qrcode(0,'M');qr.addData(code);qr.make();
  el.innerHTML=qr.createSvgTag(4,2)+`<p class="mut" style="margin:4px 0">Pix de ${brl(v)} para ${esc(cfg.pixName||cfg.name)}</p><button class="btn l" data-a="cpix">Copiar Pix copia e cola</button>`;el.dataset.code=code}
  catch(e){el.textContent='Não consegui gerar o QR Code. Confira a chave Pix em Restaurante.'}}

/* ---------- cozinha ---------- */
function vCozinha(){
  shell('cozinha','<div class="wrap"><div class="bar"><h1>Cozinha e bar</h1><div class="cats" style="margin:0" id="kf"></div></div><div class="kds" id="kds"></div></div>');
  $('#kf').innerHTML=[['todos','Tudo'],['cozinha','Cozinha'],['bar','Bar']].map(([k,l])=>`<button class="chip ${kdsF===k?'on':''}" data-a="kf" data-k="${k}">${l}</button>`).join('')+`<button class="chip ${audio?'on':''}" data-a="som">${audio?'Som ligado':'Ativar som'}</button>`;
  const list=activeT().filter(k=>kdsF==='todos'||k.dest===kdsF);
  $('#kds').innerHTML=list.length?list.map(k=>{const m=Math.round((Date.now()-k.at)/60000);return `<article class="tk ${k.status}"><header><h3>${esc(lbl(k.table))}</h3><span class="num ${m>=20&&k.status!=='ready'?'late':'mut'}">${hhmm(k.at)} · ${m} min</span></header><div class="mut" style="padding:0 14px;font-size:14px">${esc(DEST[k.dest]||'')} · ${esc(k.waiter||'')} · ${STL[k.status]}</div><ul>${(k.items||[]).slice().sort((a,b)=>(a.course||1)-(b.course||1)).map(i=>`<li><b>${esc(i.qty)}</b>${i.course?(courses[i.course]||'')+' · ':''}${esc(i.name)}${i.note?`<em>${esc(i.note)}</em>`:''}</li>`).join('')}</ul><div class="ft">${k.status==='new'?`<button class="btn y" data-a="tk" data-id="${esc(k.id)}" data-s="prep">Preparar</button><button class="btn g" data-a="tk" data-id="${esc(k.id)}" data-s="ready">Pronto</button>`:k.status==='prep'?`<button class="btn g" data-a="tk" data-id="${esc(k.id)}" data-s="ready">Pronto</button>`:`<button class="btn l" data-a="tk" data-id="${esc(k.id)}" data-s="done">Entregue</button>`}${NATIVE?'':`<button class="btn l" style="flex:0 0 auto" data-a="tkprt" data-id="${esc(k.id)}" aria-label="Imprimir comanda">Imprimir</button>`}</div></article>`}).join(''):'<p class="empty">Nenhum pedido na fila. Os novos aparecem aqui na hora, com aviso sonoro se o som estiver ligado.</p>';
}

/* ---------- relatórios ---------- */
function reportDays(end,count){
  const d=new Date(end+'T12:00:00Z');
  if(!Number.isFinite(d.getTime()))return [];
  return Array.from({length:Math.max(1,Math.min(90,count))},(_,i)=>new Date(d-i*86400000).toISOString().slice(0,10));
}
const reportDate=d=>Date.parse(d+'T12:00:00Z');
function selectReportMode(mode,value){
  const current=bizDay(Date.now()),today=new Date(reportDate(current)),yesterday=reportDays(current,2)[1];
  if(mode==='start'){rStart=value||rDay;rMode='range';}
  else if(mode==='end'){rDay=value||current;if(rMode!=='range')rMode='date';}
  else {
    rMode=mode;rDay=current;rStart=null;
    if(mode==='yesterday')rDay=yesterday;
    if(mode==='week')rStart=reportDays(current,7)[(today.getUTCDay()+6)%7];
    if(mode==='month')rStart=current.slice(0,8)+'01';
    if(mode==='range')rStart=rDay;
  }
  const span=rStart?Math.round((reportDate(rDay)-reportDate(rStart))/86400000)+1:0;
  rPeriod=rStart?span:({last7:7,last30:30,last90:90}[rMode]||1);
  renderReportFilters();subRep();fillRep();
}
function renderReportFilters(){
  if(!$('#r-period'))return;
  $('#r-period').value=rMode;
  $('#r-d').value=rDay;
  $('#r-start').value=rStart||rDay;
  $('#r-s-label').hidden=rMode!=='range';
  $('#r-s-label').style.display=rMode==='range'?'':'none';
}
function subRep(){
  const key=[rid,rDay,rStart,rPeriod].join('|');if(rSub===key)return;
  if(rUnsub){rUnsub();rUnsub=null}
  rSub=key;rData=null;
  const got=s=>s.docs.map(d=>({id:d.id,...d.data()}));
  const done=data=>{if(rSub!==key)return;rData=data.sort((a,b)=>a.closedAt-b.closedAt);if(view==='relatorios')fillRep()};
  const error=e=>{if(rSub!==key)return;rData=[];fail(e);if(view==='relatorios')fillRep()};
  if(!Number.isFinite(rPeriod)||rPeriod<1||rPeriod>90){rData=[];return;}
  if(rPeriod===1)rUnsub=C(`sales/${rDay}/orders`).onSnapshot(s=>done(got(s)),error);
  else (async()=>{
    const days=reportDays(rDay,rPeriod),data=[];
    for(let i=0;i<days.length;i+=10){
      if(rSub!==key)return;
      const pages=await Promise.all(days.slice(i,i+10).map(d=>C(`sales/${d}/orders`).get().then(got)));
      for(const page of pages)data.push(...page);
    }
    done(data);
  })().catch(error);
}
function vRel(){
  shell('relatorios',`<div class="wrap"><div class="bar"><label>Período <select id="r-period">${Object.entries({today:'Hoje',yesterday:'Ontem',week:'Esta semana',month:'Este mês',last7:'Últimos 7 dias',last30:'Últimos 30 dias',last90:'Últimos 90 dias',date:'Data personalizada',range:'Intervalo personalizado'}).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></label><label id="r-s-label" hidden>Data inicial<input type="date" id="r-start"></label><label>Data final<input type="date" id="r-d" value="${rDay}"></label><button class="btn l" data-a="r-today">Hoje</button><button class="btn p" data-a="csv">Exportar .csv</button>${NATIVE?'':'<button class="btn l" data-a="r-print">Imprimir</button>'}</div><div id="rep"></div></div>`);
  renderReportFilters();subRep();fillRep();
}
function sec(title,total,rows){return `<section class="rs"><div class="rh"><span>${title}</span><span class="num">${total}</span></div>${rows||'<div class="ri mut">Sem dados.</div>'}</section>`}
function fillRep(){
  const el=$('#rep');if(!el)return;if(!Number.isFinite(rPeriod)||rPeriod<1||rPeriod>90){el.innerHTML='<p class="empty">Informe um intervalo válido de até 90 dias.</p>';return}if(!rData){el.innerHTML='<p class="mut">Carregando vendas…</p>';return}
  const n=rData.length,tot=r2(rData.reduce((a,o)=>a+o.total,0)),svc=r2(rData.reduce((a,o)=>a+(o.svc||0),0)),disc=r2(rData.reduce((a,o)=>a+(o.disc||0),0));
  const byM=Object.create(null),byQ=Object.create(null),byW=Object.create(null),fiado=[];
  rData.forEach(o=>{(o.payments||[]).forEach(p=>{byM[p.m]=r2((byM[p.m]||0)+p.v);if(isFiado(p.m))fiado.push({cli:p.cli||'',v:p.v,t:o.table})});
    if(!o.closeStatus)aggregate(o.items).forEach(i=>{const x=byQ[i.name]||(byQ[i.name]={q:0,v:0});x.q+=i.qty;x.v=r2(x.v+i.v)});
    const w2=o.waiter||'—';byW[w2]=r2((byW[w2]||0)+o.total)});
  const pq=Object.values(byQ).reduce((a,x)=>a+x.q,0),pv=r2(Object.values(byQ).reduce((a,x)=>a+x.v,0));
  const ab=r2(orders.reduce((a,o)=>a+totals(o).total,0));
  el.innerHTML=`<div class="rl">${n?'<div class="rr quick-report-head"><span>Horário</span><span>Serviço</span><span class="h">Cancelado</span><span class="h">Pago</span><span class="h">Método de pagamento</span><span class="h">Garçom</span><span class="r">Total</span></div>'+rData.map(o=>{const ms=[...new Set((o.payments||[]).map(p=>p.m))].join(', ').toLowerCase();return `<button class="rr" data-a="sale" data-id="${esc(o.id)}"><span class="num">${rPeriod>1?new Date(o.closedAt).toLocaleDateString('pt-BR',{day:'2-digit',month:'2-digit'})+' ':''}${hhmm(o.closedAt)}</span><span>${esc(orderLabel(o.table,o.handoff))}</span><span class="h num">${o.closeStatus==='canceled'?'Sim':'0'}</span><span class="h">${o.closeStatus==='hidden'?'Oculto':o.closeStatus==='canceled'?'Não':'✓'}</span><span class="h">${esc(ms)}</span><span class="h">${esc(o.waiter||'')}</span><span class="r num">${brl(o.total)}</span></button>`}).join(''):'<div class="ri mut">Nenhuma conta fechada nesse período.</div>'}</div>
  ${sec('Resumo',brl(tot),`<div class="ri"><span>Contas fechadas</span><span class="r">${n}</span></div><div class="ri"><span>Ticket médio</span><span class="r num">${brl(n?tot/n:0)}</span></div>${svc?`<div class="ri"><span>Taxa de serviço</span><span class="r num">${brl(svc)}</span></div>`:''}<div class="ri"><span>Descontos</span><span class="r num">${brl(disc)}</span></div><div class="ri"><span>Pedidos em aberto agora</span><span class="r num">${brl(ab)}</span></div>`)}
  ${sec('Métodos de pagamento',brl(r2(Object.values(byM).reduce((a,v)=>a+v,0))),[...new Set([...payModes(),...Object.keys(byM)])].filter(m=>byM[m]).map(m=>`<div class="ri"><span>${esc(m)}</span><span class="r num">${brl(byM[m])}</span></div>`).join(''))}
  ${fiado.length?sec('Fiado',brl(fiado.reduce((v,p)=>v+p.v,0)),fiado.map(f=>`<div class="ri"><span>${esc(f.cli)} <span class="mut">· ${esc(lbl(f.t))}</span></span><span class="r num">${brl(f.v)}</span></div>`).join('')):''}
  ${sec('Usuários',brl(tot),Object.entries(byW).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`<div class="ri"><span>${esc(k)}</span><span class="r num">${brl(v)}</span></div>`).join(''))}
  ${sec(pq+' Pratos',brl(pv),Object.entries(byQ).sort((a,b)=>b[1].q-a[1].q).map(([k,x])=>`<div class="ri"><span>${x.q} ${esc(k)}</span><span class="r num">${brl(x.v)}</span></div>`).join(''))}`;
}
async function exportCSV(){
  if(!rData||!rData.length)return toast('Sem vendas nesse dia');
  const f=v=>r2(v).toFixed(2).replace('.',','),qq=s=>'"'+String(s??'').replace(/"/g,'""')+'"';
  const csv=[['Dia','Hora','Mesa','Garçom','Subtotal','Serviço','Desconto','Recebido','Pagamentos','Itens','Situação'].join(';'),...rData.map(o=>[o.day,hhmm(o.closedAt),qq(orderLabel(o.table,o.handoff)),qq(o.waiter),f(o.sub),f(o.svc),f(o.disc),f(o.total),qq((o.payments||[]).map(p=>p.m+(p.cli?' ('+p.cli+')':'')+' '+f(p.v)).join(' + ')),qq(aggregate(o.items).map(i=>i.qty+' '+i.name).join(', ')),qq(o.closeStatus==='hidden'?'Oculto':o.closeStatus==='canceled'?'Cancelado':'Pago')].join(';'))].join('\r\n');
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
  <form class="pnl hide" id="mf"><h3 id="mft">Novo item</h3><div class="fg"><label>Nome<input id="f-n" required maxlength="150"></label><label>Categoria<input id="f-c" list="catl" maxlength="100" placeholder="Ex.: Porções"></label><label>Preço (R$)<input id="f-p" type="number" inputmode="decimal" step="0.01" min="0" required></label><label>Vai para<select id="f-d"><option value="cozinha">Cozinha</option><option value="bar">Bar</option><option value="nada">Sem preparo</option></select></label></div>
  <label>Descrição<textarea id="f-desc" rows="2" maxlength="400"></textarea></label>
  <label>URL da foto (HTTPS)<input id="f-photo" type="url" maxlength="1000" placeholder="https://..."></label><a id="f-photo-preview" class="lk" target="_blank" rel="noopener noreferrer" hidden>Abrir foto atual</a>
  <label><input id="f-visible" type="checkbox" checked> Visível para clientes</label>
  <label>Extras por item (um por linha: Nome | Preço)<textarea id="f-extras" rows="3" maxlength="1200" placeholder="Queijo extra | 4,50"></textarea></label><datalist id="catl"></datalist>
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
  $('#f-on').classList.add('hide');$('#f-del').classList.add('hide');$('#f-photo-preview').hidden=true;$('#f-photo-preview').removeAttribute('href');
  f.scrollIntoView({behavior:'smooth',block:'start'});$('#f-n').focus({preventScroll:true});
}
function mEdit(id){
  const m=menu.find(x=>x.id===id);if(!m)return;
  showMenuForm(m.cat||'');edit=id;
  $('#f-n').value=m.name;$('#f-p').value=m.price;
  $('#f-desc').value=m.description||'';$('#f-photo').value=m.photo||'';$('#f-visible').checked=m.customerVisible!==false;
  if(/^https:\/\/[^\s]+$/i.test(m.photo||'')){$('#f-photo-preview').href=m.photo;$('#f-photo-preview').hidden=false;}
  $('#f-extras').value=readMenuExtras(m.extras).map(e=>e.name+' | '+e.price.toFixed(2)).join('\n');$('#f-d').value=m.dest||'cozinha';$('#mft').textContent='Editar item';
  $('#f-on').textContent=m.on===false?'Marcar disponível':'Marcar esgotado';$('#f-on').classList.remove('hide');$('#f-del').classList.remove('hide');
}
function mReset(){edit=null;const f=$('#mf');if(f){f.reset();f.classList.add('hide');}}
function readMenuExtras(extras){
  if(!Array.isArray(extras))return [];
  return extras.filter(e=>typeof e?.name==='string'&&e.name.trim()&&typeof e.price==='number'&&Number.isFinite(e.price)&&e.price>=0&&e.price<=9999).slice(0,20).map(e=>({name:e.name.trim().slice(0,60),price:r2(e.price)}));
}
function parseMenuExtras(raw){
  const rows=raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if(rows.length>20)return null;
  const list=[];
  for(const row of rows){
    const parts=row.split('|').map(x=>x.trim());
    if(parts.length!==2||!parts[0]||parts[0].length>60||parts[0].includes('\n')||!/^\d{1,4}(?:[,.]\d{1,2})?$/.test(parts[1]))return null;
    if(list.some(x=>norm(x.name)===norm(parts[0])))return null;
    list.push({name:parts[0],price:r2(parts[1].replace(',','.'))});
  }
  return list;
}
async function mSave(){
  const d={name:$('#f-n').value.trim(),cat:$('#f-c').value.trim()||'Outros',price:r2($('#f-p').value),dest:$('#f-d').value};if(!d.name)return;
  const photo=$('#f-photo').value.trim(),extras=parseMenuExtras($('#f-extras').value);
  if(photo&&!/^https:\/\/[^\s]+$/i.test(photo))return toast('Use uma URL HTTPS para a foto.');
  if(!extras)return toast('Confira os extras: use Nome | Preço, sem repetir nomes.');
  Object.assign(d,{description:$('#f-desc').value.trim(),photo,customerVisible:$('#f-visible').checked,extras});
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
  <form id="ef" class="pnl"><h3>Cadastrar pessoa</h3><div class="fg"><label>Nome<input id="e-n" required maxlength="30"></label><label>E-mail<input id="e-e" type="email" required autocomplete="off"></label><label>Senha (mínimo 6)<input id="e-p" type="password" required minlength="6" autocomplete="off"></label><label>Função<select id="e-r"><option value="garcom">Garçom</option><option value="cozinha">Cozinha</option><option value="gerente">Gerente</option></select></label></div>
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
  <h3 style="margin-top:18px">Serviços</h3><p class="mut">Mesa, Retirada e Entrega podem ser lançados pela equipe. O sistema não envia pedidos a entregadores.</p>
  <h3 style="margin-top:18px">Localização e contato</h3><div class="fg">${Object.entries(contactFields).map(([key,label])=>`<label>${label}<input id="a-contact-${key}" maxlength="100" value="${esc(contact[key]||'')}"></label>`).join('')}</div>`:''}
  <h3 style="margin-top:18px">Pix</h3><div class="fg">
  <label>Chave Pix<input id="a-k" maxlength="77" value="${esc(cfg.pixKey||'')}" placeholder="CPF, CNPJ, e-mail, +55 celular ou aleatória"></label>
  <label>Nome do recebedor<input id="a-pn" maxlength="25" value="${esc(cfg.pixName||'')}" placeholder="como está no banco"></label>
  <label>Cidade do Pix<input id="a-pc" maxlength="15" value="${esc(cfg.pixCity||'')}"></label></div>
  <button class="btn p" type="submit" style="margin-top:14px">Salvar</button></form></div>`);
}
/* Copiar menu: conteúdo portátil; não é um token de acesso. */
const menuCopyLimit=256000,menuCopyMaxItems=480;
let menuCopyBusy=false,menuCopyPreview=null;
const menuCopyAllowed=()=>!!rid&&me?.role==='gerente'&&!!user?.uid;
function menuCopyMessage(error){
  if(error?.code==='permission-denied')return 'Só um gerente do restaurante pode copiar o menu.';
  if(error?.code==='unavailable'||!navigator.onLine)return 'Conecte-se à internet e tente novamente.';
  return error?.code?'Não foi possível copiar o menu.':error?.message||'Não foi possível copiar o menu.';
}
const menuCopyOwner=()=>[rid,user?.uid];
const menuCopySame=([a,b])=>menuCopyAllowed()&&rid===a&&user.uid===b;
const menuCopyText=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
function menuCopyData(c,rows){
  if(!c||!Array.isArray(rows)||!rows.length||rows.length>menuCopyMaxItems)throw Error('O menu precisa ter de 1 a 480 itens.');
  if(!Number.isInteger(c.tables)||c.tables<1||c.tables>200||typeof c.service!=='number'||c.service<0||c.service>30||!Number.isFinite(c.service))
    throw Error('O código tem uma configuração de mesas ou taxa inválida.');
  const seen=new Set();
  const items=rows.map(m=>{
    const id=m?.id,name=menuCopyText(m?.name,150),cat=menuCopyText(m?.cat,100)||'Outros';
    if(typeof id!=='string'||!id||id.length>128||seen.has(id)||!name||typeof m.price!=='number'||!Number.isFinite(m.price)||m.price<0||m.price>999999.99)
      throw Error('O código contém um item inválido.');
    seen.add(id);
    return {id,name,cat,price:r2(m.price),dest:Object.hasOwn(DEST,m.dest)?m.dest:'nada',on:m.on!==false,
      ...(Number.isSafeInteger(m.waiterioPosition)&&m.waiterioPosition>0?{waiterioPosition:m.waiterioPosition}:{})};
  });
  if(c.paymentLayout!=null&&c.paymentLayout!==compactPaymentLayout)throw Error('Atualize o sistema para ler o layout deste código.');
  const settings={name:menuCopyText(c.name,40)||'Restaurante',tables:c.tables,service:c.service,paymentLayout:compactPaymentLayout};
  if(c.floorLayout&&typeof c.floorLayout==='object')settings.floorLayout=readMap(c);
  const p=restaurantProfile(c);
  if(p)settings.waiterioSettings=JSON.stringify({
    categories:Array.isArray(p.categories)?[...new Set(p.categories.slice(0,480).map(x=>menuCopyText(x,100)).filter(Boolean))]:[],
    itemOrder:Array.isArray(p.itemOrder)?[...new Set(p.itemOrder.filter(id=>seen.has(id)))]:[],
    payments:normalizePayModes(p.payments),
    contact:Object.fromEntries(Object.keys(contactFields).map(k=>[k,menuCopyText(p.contact?.[k],100)]))
  });
  return {v:1,settings,items};
}
function menuCopyBase64(bytes){
  let text='';
  for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(text).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
async function menuCopyReadBytes(stream){
  const reader=stream.getReader(),chunks=[];let n=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      n+=value.length;if(n>menuCopyLimit){await reader.cancel();throw Error('Código grande demais.');}
      chunks.push(value);
    }
  }finally{reader.releaseLock()}
  const result=new Uint8Array(n);let at=0;
  for(const value of chunks){result.set(value,at);at+=value.length;}
  return result;
}
async function menuCopyEncode(data){
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  if(bytes.length>menuCopyLimit)throw Error('O menu é grande demais para um código.');
  if(typeof CompressionStream==='function'){
    const zip=await menuCopyReadBytes(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')));
    if(zip.length<bytes.length)return 'SBDJ-MENU1.G.'+menuCopyBase64(zip);
  }
  return 'SBDJ-MENU1.J.'+menuCopyBase64(bytes);
}
async function menuCopyDecode(raw){
  if(typeof raw!=='string'||raw.length>350000)throw Error('Código inválido ou grande demais.');
  const clean=raw.replace(/\s/g,''),m=/^SBDJ-MENU1\.([GJ])\.([A-Za-z0-9_-]+)$/.exec(clean);
  if(!m)throw Error('Cole um código completo gerado em Copiar menu.');
  if(m[1]==='G'&&typeof DecompressionStream!=='function')throw Error('Abra o sistema em um navegador atualizado para ler este código.');
  try{
    let bytes=Uint8Array.from(atob(m[2].replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
    if(bytes.length>menuCopyLimit)throw Error();
    if(m[1]==='G')bytes=await menuCopyReadBytes(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')));
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(data?.v!==1)throw Error();
    return menuCopyData(data.settings,data.items);
  }catch(_){throw Error('Código inválido ou incompleto. Gere o código novamente na conta de origem.')}
}
const shortMenuWords=('uva sol mar lago rosa flor lua lobo rena gato pato sapo rato urso foca onca peixe coral siri polvo lula areia pedra gelo fogo neve vela vila ilha rio campo mata vale morro serra praia nuvem raio vento brisa chuva ceu noite tarde dia festa bolo doce caldo mel sal pera maca kiwi manga figo jaca cana milho coco noz arroz alface couve salsa cafe mate cha suco folha ramo raiz flor fruta trigo trigo broto pinha cedro pino ferro cobre prata ouro bronze farol barcos canoa trem mapa ponte porto rua trilha sino harpa flauta tuba viola clave piano nota ritmo samba tango jazz blues rock corda tinta lousa livro letra papel selo cesta mala pano linha vidro mesa prato taça garfo colher forno tacho brasa monte torre castelo ciclope dragao brasil parana bahia acre goias recife mooca samba coral pixel astro cometa venus marte terra titan orbita balsa rampa pinel limao lima oliva melao abelha bugio panda zebra girafa tigre leao joia cristal prisma esfera palha capim jabuti veado quero pardal sabiá pena metro bonde trator mola roda tocha').normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(' ');
const shortMenuLexicon=[...new Set(shortMenuWords)];
const menuCopyEmail=v=>String(v||'').trim().toLowerCase();
const menuCopyGoodEmail=s=>s.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
function menuCopyRandom(n){
  const a=new Uint32Array(1),limit=Math.floor(4294967296/n)*n;
  do{crypto.getRandomValues(a)}while(a[0]>=limit);
  return a[0]%n;
}
function makeShortMenuCode(){
  const word=()=>shortMenuLexicon[menuCopyRandom(shortMenuLexicon.length)];
  return word()+' '+word()+' '+String(menuCopyRandom(10000)).padStart(4,'0');
}
function normalizeShortMenu(raw){
  return String(raw||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().split(/[\s-]+/).join(' ');
}
async function shortMenuId(email,code){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('SBDJ menu\n'+email+'\n'+code));
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
async function readMenuTransfer(raw,owner){
  const value=String(raw||'').trim();
  if(value.startsWith('SBDJ-MENU1.'))return menuCopyDecode(value);
  if(value.length>90)throw Error('Use as duas palavras e os quatro números do código.');
  const code=normalizeShortMenu(value);
  if(!/^[a-z]{2,16} [a-z]{2,16} [0-9]{4}$/.test(code))throw Error('Digite o código como aparece: duas palavras e quatro números.');
  const email=menuCopyEmail(user?.email);
  if(!menuCopyGoodEmail(email))throw Error('Entre na conta de destino para usar o código.');
  const id=await shortMenuId(email,code);
  if(!menuCopySame(owner)||dlgKind!=='menu-copy')throw Error('Abra Copiar menu novamente.');
  let snap;
  try{snap=await db.doc('menuTransfers/'+id).get({source:'server'});}
  catch(e){if(e?.code!=='permission-denied')throw e;}
  if(!snap?.exists)throw Error('Código não encontrado neste e-mail, já usado ou vencido.');
  const data=await menuCopyDecode(snap.data().payload);
  return {data,transferId:id};
}
async function fetchMenuTransferPayload(){
  const [settings,items]=await Promise.all([Dd('config/main').get({source:'server'}),C('menu').get({source:'server'})]);
  const data=menuCopyData(settings.data(),items.docs.filter(d=>d.data().waiterioArchived!==true).map(d=>({...d.data(),id:d.id})));
  return {data,token:await menuCopyEncode(data)};
}
function downloadMenuCopy(token){
  const blob=new Blob([token],{type:'text/plain;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='cardapio-sbdj.txt';document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function menuCopyDialog(){
  if(!menuCopyAllowed())return;
  menuCopyPreview=null;
  dOpen(`<h2>Copiar menu</h2><p class="mut">Leva itens, preços, mesas, layout e configurações do pagamento para outro restaurante no SBDJ. Não inclui pedidos, vendas, equipe ou chave Pix.</p>
    <label style="margin:10px 0">E-mail da conta de destino<input id="menu-copy-target" type="email" maxlength="254" autocomplete="off" placeholder="E-mail do gerente que vai importar"></label>
    <button type="button" class="btn p" data-a="menu-copy-export">Gerar código curto</button>
    <button type="button" class="btn l" data-a="menu-copy-file-export">Salvar arquivo</button>
    <label style="margin:10px 0">Código desta conta<input id="menu-copy-out" readonly placeholder="duas palavras e quatro números"><small id="menu-copy-expiry" class="mut"></small></label>
    <button type="button" class="btn l" data-a="menu-copy-clipboard">Copiar código</button>
    <label style="margin:14px 0 8px">Digite o código recebido<textarea id="menu-copy-in" rows="2" maxlength="350000" spellcheck="false" autocomplete="off" placeholder="Ex.: uva ciclope 2030"></textarea></label><label style="margin:8px 0">Ou abra o arquivo do cardápio<input id="menu-copy-file" type="file" accept=".txt,text/plain"></label>
    <div class="acts"><button type="button" class="btn l" data-a="close">Voltar</button><button type="button" class="btn p" data-a="menu-copy-review">Ver o que será copiado</button></div>`,'menu-copy');
}
async function menuCopyExport(asFile=false){
  if(!menuCopyAllowed()||menuCopyBusy)return;
  const owner=menuCopyOwner(),email=menuCopyEmail($('#menu-copy-target')?.value);
  if(!asFile&&!menuCopyGoodEmail(email))return toast('Informe o e-mail da conta que vai importar.');
  menuCopyBusy=true;
  try{
    const {data,token}=await fetchMenuTransferPayload();
    if(!menuCopySame(owner)||dlgKind!=='menu-copy')return;
    if(asFile){downloadMenuCopy(token);toast('Arquivo preparado: '+data.items.length+' itens.');return}
    const code=makeShortMenuCode(),id=await shortMenuId(email,code);
    if(!menuCopySame(owner)||dlgKind!=='menu-copy')return;
    try{
      await db.doc('menuTransfers/'+id).set({sourceRid:owner[0],toEmail:email,payload:token,issuedAt:firebase.firestore.FieldValue.serverTimestamp()});
    }catch(e){
      if(e?.code==='permission-denied')throw Error('Código curto indisponível. Tente novamente ou use Salvar arquivo.');
      throw e;
    }
    if(!menuCopySame(owner)||dlgKind!=='menu-copy')return;
    $('#menu-copy-out').value=code;
    $('#menu-copy-expiry').textContent='Válido por 30 minutos e somente para '+email+'.';
    toast('Código pronto: '+data.items.length+' itens.');
  }catch(e){if(menuCopySame(owner))toast(menuCopyMessage(e),5000)}finally{menuCopyBusy=false}
}
async function menuCopyReview(){
  if(!menuCopyAllowed()||menuCopyBusy)return;
  const owner=menuCopyOwner();menuCopyBusy=true;
  try{
    const file=$('#menu-copy-file')?.files?.[0],raw=$('#menu-copy-in')?.value?.trim();
    if(!raw&&file&&file.size>350000)throw Error('Arquivo de cardápio grande demais.');
    const found=await readMenuTransfer(raw||(file?await file.text():''),owner);
    const data=found.data||found;
    if(!menuCopySame(owner)||dlgKind!=='menu-copy')return;
    menuCopyPreview={owner,data,transferId:found.transferId};
    dOpen(`<h2>Importar menu?</h2><p><strong>${esc(data.settings.name)}</strong>: ${data.items.length} itens · ${data.settings.tables} mesas.</p>
      <p>Destino: <strong>${esc(user.email)}</strong>. O menu anterior ficará oculto. Serão copiados o layout do pagamento, os métodos, a taxa de serviço e as configurações do restaurante. O Pix, a equipe e o histórico ficam como estão.</p>
      <div class="acts"><button type="button" class="btn l" data-a="menu-copy-open">Voltar</button><button type="button" class="btn p" data-a="menu-copy-apply">Importar agora</button></div>`,'menu-copy-preview');
  }catch(e){if(menuCopySame(owner))toast(menuCopyMessage(e),5000)}finally{menuCopyBusy=false}
}
const menuCopyItemKey=m=>JSON.stringify([m.cat||'Outros',m.name,r2(m.price)]);
function menuCopyPlan(data,previous,newId){
  const buckets=new Map(),mapped=new Map(),used=new Set();
  for(const x of previous){
    const k=menuCopyItemKey(x);
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(x);
  }
  const updated=data.items.map(({id,...fields})=>{
    const matches=buckets.get(menuCopyItemKey(fields))||[];
    const dst=(matches.find(x=>x.id===id&&!used.has(x.id))||matches.find(x=>x.waiterioArchived!==true&&!used.has(x.id))||matches.find(x=>!used.has(x.id)))?.id||newId();
    used.add(dst);mapped.set(id,dst);
    return {id:dst,fields:{...fields,waiterioArchived:false}};
  });
  const hidden=previous.filter(x=>x.waiterioArchived!==true&&!used.has(x.id));
  if(updated.length+hidden.length+1>490)throw Error('Os dois cardápios são grandes demais para trocar com segurança em uma operação. Nada foi alterado.');
  const config={...data.settings};
  if(!config.floorLayout)config.floorLayout=null;
  if(config.waiterioSettings){
    const p=restaurantProfile(config);p.itemOrder=p.itemOrder.map(id=>mapped.get(id)).filter(Boolean);
    config.waiterioSettings=JSON.stringify(p);
  }else config.waiterioSettings=null;
  return {updated,hidden,config};
}
async function menuCopyApply(){
  const preview=menuCopyPreview;
  if(!preview||menuCopyBusy||!menuCopySame(preview.owner)||dlgKind!=='menu-copy-preview')return;
  if(!navigator.onLine)return toast('Conecte-se à internet para importar.');
  menuCopyBusy=true;
  const [target]=preview.owner,root='r/'+target+'/',col=db.collection(root+'menu'),conf=db.doc(root+'config/main');
  try{
    const [old,active,pending]=await Promise.all([
      col.get({source:'server'}),
      db.collection(root+'orders').limit(1).get({source:'server'}),
      db.doc(root+'config/menuImport').get({source:'server'})
    ]);
    if(!menuCopySame(preview.owner)||menuCopyPreview!==preview||dlgKind!=='menu-copy-preview')return;
    if(!active.empty)throw Error('Feche as comandas abertas no destino antes de trocar o menu.');
    if(pending.exists&&pending.data().status==='pending')throw Error('Aguarde a importação atual do cardápio terminar antes de aplicar este código.');
    const plan=menuCopyPlan(preview.data,old.docs.map(d=>({...d.data(),id:d.id})),()=>col.doc().id);
    const b=db.batch();
    for(const row of plan.updated)b.set(col.doc(row.id),row.fields);
    for(const row of plan.hidden)b.update(col.doc(row.id),{on:false,waiterioArchived:true});
    b.update(conf,plan.config);
    if(preview.transferId)b.delete(db.doc('menuTransfers/'+preview.transferId));
    await b.commit();
    if(!menuCopySame(preview.owner))return;
    menuCopyPreview=null;
    dClose();toast('Copiado: '+plan.updated.length+' itens e '+plan.config.tables+' mesas.',5000);
  }catch(e){if(menuCopySame(preview.owner))toast(menuCopyMessage(e),6500)}finally{menuCopyBusy=false}
}

/* O Windows abre a versão web do sistema. Nunca baixamos um executável para atualizar
   a janela instalada, nem limpamos o armazenamento que guarda login e rascunhos. */
let webUpdateBusy=false;
const webUpdateBlocked=()=>busy||mapBusy||menuCopyBusy||sendingTables.size>0||!!dlgKind||webUpdateFormDirty();
function webUpdateFormDirty(){
  const form=$('#accountOrderPrefsForm');
  return form&&Array.from(form.elements).some(el=>{
    if(el instanceof HTMLInputElement){
      if(el.type==='checkbox'||el.type==='radio')return el.checked!==el.defaultChecked;
      return !['button','submit','hidden'].includes(el.type)&&el.value!==el.defaultValue;
    }
    if(el instanceof HTMLSelectElement)return Array.from(el.options).some((o,i)=>o.selected!==(o.defaultSelected||(!el.multiple&&i===0&&!Array.from(el.options).some(v=>v.defaultSelected))));
    return el instanceof HTMLTextAreaElement&&el.value!==el.defaultValue;
  });
}
async function refreshWebAsset(url,kind,nonce,signal){
  const fresh=new URL(url);fresh.searchParams.set('_sndj_atualizar',nonce);
  const load=async target=>{
    const res=await fetch(target,{signal,cache:'reload',credentials:'same-origin',redirect:'error'});
    if(!res.ok)throw Error('download');
    const ct=res.headers.get('Content-Type')||'';
    if(kind==='html'?!/^text\/html\b/i.test(ct):!/^(?:text|application)\/(?:javascript|ecmascript)\b/i.test(ct))throw Error('unexpected asset');
    return res.text();
  };
  // A URL única não pode cair numa cópia offline antiga. A URL canônica
  // é recarregada no mesmo passo e comparada com ela antes de reabrir a janela.
  const [freshBody,canonicalBody]=await Promise.all([load(fresh),load(url)]);
  if(!freshBody||freshBody!==canonicalBody)throw Error('deployment changed');
}
async function updateInstalledWeb(){
  if(NATIVE||webUpdateBusy)return;
  if(!navigator.onLine)return toast('Sem internet. O sistema atual continua aberto.');
  if(webUpdateBlocked())return toast('Salve as alterações ou aguarde a operação terminar antes de atualizar.');
  const account=user?.uid,restaurant=rid;
  if(!account||!restaurant||view!=='conta')return;
  webUpdateBusy=true;
  const button=$('#web-update-btn');
  if(button){button.disabled=true;button.textContent='Buscando atualização…';button.setAttribute('aria-busy','true')}
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  let reloading=false;
  try{
    const page=new URL(location.href);page.hash='';
    const nonce=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
    const assets=[[page,'html'],[new URL('app.js',document.baseURI),'js'],[new URL('firebase-config.js',document.baseURI),'js']];
    if(!assets.every(([u])=>u.origin===location.origin))throw Error('unexpected origin');
    const pending=typeof db?.waitForPendingWrites==='function'?db.waitForPendingWrites():Promise.resolve();
    const done=Promise.all([pending,...assets.map(([u,type])=>refreshWebAsset(u,type,nonce,controller.signal))]);
    await new Promise((resolve,reject)=>{
      if(controller.signal.aborted)return reject(Error('timeout'));
      controller.signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true});
      done.then(resolve,reject);
    });
    if(user?.uid!==account||rid!==restaurant||view!=='conta')return;
    if(webUpdateBlocked())return toast('Salve as alterações ou aguarde a operação terminar antes de atualizar.');
    saveCarts();
    try{sessionStorage.setItem('sndj-web-refreshed',String(Date.now()))}catch(_){}
    reloading=true;location.reload();
  }catch(_){
    toast('Não consegui baixar a versão agora. Seu sistema continua aberto.',4500);
  }finally{
    clearTimeout(timer);
    if(!reloading){controller.abort();webUpdateBusy=false;const current=$('#web-update-btn');
      if(current){current.disabled=false;current.textContent='Atualizar';current.removeAttribute('aria-busy')}
    }
  }
}
function webUpdateNote(){
  try{const stamp=+sessionStorage.getItem('sndj-web-refreshed');
    if(stamp){sessionStorage.removeItem('sndj-web-refreshed');if(Math.abs(Date.now()-stamp)<120000)toast('Sistema recarregado com a versão do site.')}
  }catch(_){}
}

function vConta(){
  shell('conta','<div class="wrap"><div class="bar"><h1>Conta</h1></div><div id="ct"></div></div>');
  const oldOrderPrefsForm=$('#accountOrderPrefsForm');
  $('#ct').innerHTML=`<div class="pnl"><h3>${esc(me.name)} · ${ROLES[me.role]||''}</h3><p class="mut" style="margin-top:0">${esc(user.email)}</p><div class="bar" style="margin:0"><button class="btn l" data-a="minhasenha">Mudar minha senha</button><button class="btn r" data-a="logout">Sair</button></div></div>
  ${NATIVE?'':`<div class="pnl"><h3>Atualização do sistema</h3><p class="mut">Busca a versão do site sem reinstalar.</p><button type="button" class="btn l" id="web-update-btn" data-a="web-update" ${webUpdateBusy?'disabled aria-busy="true"':''}>${webUpdateBusy?'Buscando atualização…':'Atualizar'}</button></div>`}
  ${me?.role==='gerente'?'<div class="pnl"><h3>Copiar menu</h3><button type="button" class="btn l" data-a="menu-copy-open">Copiar menu</button></div>':''}
  ${CAN[me?.role]?.includes('pedidos')?accountOrderPreferencesHtml():''}
  <div class="pnl"><h3>Aviso sonoro</h3><p class="mut" style="margin-top:0">Toca quando um pedido chega na cozinha ou quando fica pronto. Precisa ser ligado em cada aparelho, toda vez que abrir.</p><button class="btn ${audio?'g':'l'}" data-a="som">${audio?'Som ligado':'Ligar som'}</button></div>
  <div class="pnl"><h3>Sobre o SBDJ</h3><p class="mut" style="margin:0">Sistema do Bar do João. Restaurante: ${esc(cfg.name||'Bar do João')}. Site e app ficam conectados em tempo real. Sem internet, os pedidos não enviados ficam no aparelho. Quando a conexão voltar, abra o rascunho e toque em Enviar novamente. Não emite nota fiscal (NFC-e).</p></div>`;
  const freshOrderPrefsForm=$('#accountOrderPrefsForm'),prefsKey=accountOrderKey();
  if(freshOrderPrefsForm){
    if(oldOrderPrefsForm?.dataset.prefsKey===prefsKey)freshOrderPrefsForm.replaceWith(oldOrderPrefsForm);
    else freshOrderPrefsForm.dataset.prefsKey=prefsKey;
  }
  if(!NATIVE)webUpdateNote();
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
function openTable(t){t=String(t||'').trim().replace(/^mesa\s+/i,'');if(!t||isNewOrder(t)||Object.hasOwn(Object.prototype,t))return;go('pedido',t)}
document.addEventListener('input',e=>{
  const newField=e.target.dataset?.newOrder;
  if(newField&&cur&&!lockedDraft(cur)&&(isNewOrder(cur)||(restaurantProfile()&&!ord(cur)&&serviceKind(cur)==='table'))){
    const data=draftHandoff(cur)||{openedAt:Date.now()};
    if(newField==='table')data.table=e.target.value.slice(0,30);
    if(newField==='people')data.people=e.target.value;
    saveHandoff(cur,data);return;
  }
  const id=e.target.dataset?.handoff;
  if(!id||!cur||ord(cur)||serviceKind(cur)==='table')return;
  const current=draftHandoff(cur);saveHandoff(cur,{...cleanHandoff(serviceKind(cur),{...current,[id]:e.target.value}),openedAt:current?.openedAt||Date.now()});
});

/* ---------- eventos ---------- */
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-a]');
  if(!b){if(e.target.id==='dlg')dClose();return}
  const d=b.dataset,a=d.a;if(!a)return;
  if(b.matches('button:not(:disabled), a[href]'))animateTap(b);
  switch(a){
  case'tab':{
    const t=cur,dest=d.v,returning=view==='pedido'&&restaurantProfile()&&carts[t]?.length;
    if(!returning){if(view==='pedido'&&isNewOrder(t))saveHandoff(t,null);go(dest);break}
    if(lockedDraft(t)){toast('Aguarde a confirmação do envio.');break}
    dOpen('<h2>Salvar alterações</h2><p>Deseja salvar as alterações feitas?</p><div class="acts"><button class="btn l" data-a="draft-no" data-v="'+esc(dest)+'">Não</button><button class="btn g" data-a="draft-yes" data-v="'+esc(dest)+'">Sim</button></div>');
    break;
  }
  case'draft-no':if(cur&&!lockedDraft(cur)){delete carts[cur];saveCarts();if(serviceKind(cur)!=='table'||isNewOrder(cur))saveHandoff(cur,null);go(d.v)}break;
  case'draft-yes':{const t=cur;dClose();if(await enviar()&&(cur===t||isNewOrder(t))&&!carts[t]?.length)go(d.v);break;}
  case'web-update':updateInstalledWeb();break;
  case'logout':dClose();authMode='login';auth.signOut();break;
  case'toggleloginpass':{const field=$('#l-p');if(!field)break;
    const visible=field.type==='password';field.type=visible?'text':'password';
    const control=$('[data-a="toggleloginpass"]'),label=visible?'Ocultar senha':'Mostrar senha';
    control.setAttribute('aria-label',label);control.setAttribute('aria-pressed',String(visible));control.title=label;
    $('#l-p-slash').style.display=visible?'':'none';break}
  case'amode':authMode=d.v;render();break;
  case'novorest':{if(busy)break;busy=true;try{await criarRestaurante(user,(user.email||'Dono').split('@')[0],($('#nr-r').value||'').trim());view='pedidos'}catch(err){fail(err)}finally{busy=false}break}
  case'esqueci':{const em=($('#l-e').value||'').trim();if(!em)return toast('Digite seu e-mail primeiro');try{await auth.sendPasswordResetEmail(em);toast('Se '+em+' tiver conta, chega um link em até 5 minutos. Olhe também o Spam / Lixo eletrônico. Não tem conta? Toque em Criar conta.',7000)}catch(err){if(err&&err.code==='auth/user-not-found')toast('Não existe conta com esse e-mail. Toque em Criar conta.',5000);else fail(err)}break}
  case'minhasenha':try{await auth.sendPasswordResetEmail(user.email);toast('Enviamos um link para '+user.email+' criar uma nova senha. Olhe também o Spam.',5000)}catch(err){fail(err)}break;
  case'som':som();break;
  case'novo':novoPedido();break;
  case'account-order-reveal':{const k=accountOrderKey();if(k&&view==='pedidos'){accountOrderRevealKey=accountOrderRevealKey===k?'':k;render()}break;}
  case'resume-draft':if(resumableDraft(d.t))go('pedido',d.t);break;
  case'avt':openTable(d.t);break;
  case'avok':openTable($('#av').value);break;
  case'abrir':openTable(d.t);break;
  case'pagar':openPay=true;openTable(d.t);break;
  case'dots':dlgDots(d.t);break;
  case'map-view-room':mapRoom=d.room;vMesas();break;
  case'map-open':openMap();break;
  case'map-open-table':openMap(mapRoom,d.t);break;
  case'map-add-room':mapRoomForm('add');break;
  case'map-add-table':mapAddTablePrompt();break;
  case'map-confirm-add-table':mapAddTable(d.room);break;
  case'map-rename-room':mapRoomForm('rename');break;
  case'map-remove-room':mapRoomForm('remove');break;
  case'map-confirm-remove':deleteMapRoom(d.room);break;
  case'dots-canceled':canceledAction(d.day,d.id);break;
  case'hide-canceled':await hideCanceled(d.day,d.id);break;
  case'order-close':prepararSininho();requestArchiveOrder(d.t,d.mode);break;
  case'transf2':cur=d.t;dlgTransf();break;
  case'cpy2':{const o=ord(d.t);if(o)copy(recibo(o),'Conta copiada');break}
  case'prt2':{const o=ord(d.t);dClose();if(o)printText(recibo(o));break}
  case'pane':pane=d.p;fillCom();scrollTo(0,0);break;
  case'cat':cat=d.c;fillMenu();break;
  case'add':addItem(d.id);break;
  case'mais':case'menos':{if(lockedDraft(cur))return toast('Aguarde a confirmação do envio.');const c=carts[cur],i=c&&c[+d.i];if(!i)return;i.qty+=a==='mais'?1:-1;if(i.qty<1){if(draftMenuKey===i.k)draftMenuKey=null;c.splice(+d.i,1);}saveCarts();fillCom();break}
  case'draft-item-menu':{const i=carts[cur]?.[+d.i];if(!i)break;draftMenuKey=draftMenuKey===i.k?null:i.k;fillCom();const next=$('.draft-line[data-i="'+Number(d.i)+'"]');next?.focus({preventScroll:true});break}
  case'draft-course':{if(lockedDraft(cur))break;const i=carts[cur]?.[+d.i],stage=+d.course;if(i&&[1,2,3].includes(stage)){i.course=i.course===stage?0:stage;saveCarts();fillCom();}break}
  case'draft-note':dlgDraftNote(+d.i);break;
  case'obs':dlgObs(+d.i);break;
  case'obsq':{const el=$('#o-n');el.value=el.value?el.value+', '+d.s:d.s;break}
  case'obsok':{if(lockedDraft(cur))return toast('Aguarde a confirmação do envio.');const i=carts[cur]&&carts[cur][+d.i];if(i){i.note=$('#o-n').value.trim();i.extra=r2($('#o-x').value)||0;saveCarts()}dClose();fillCom();break}
  case'rmv':{const o=ord(cur);if(o?.items?.length===1&&!o.payments?.length)prepararSininho();cancelItem(d.k);break}
  case'enviar':enviar();break;
  case'transf':dlgTransf();break;
  case'trok':transf();break;
  case'service-kind':selectOrderService(d.kind);break;
  case'order-search':{const open=document.body.classList.toggle('order-searching');const field=$('#busca');if(open){pane='menu';fillCom();field?.focus();}else if(field){field.value='';q='';fillMenu()}break}
  case'conta':dlgConta();break;
  case'pay-details':case'pay-advanced':paymentPageAdvanced(d.focus);break;
  case'pay-advanced-back':paymentBackFromAdvanced();break;
  case'pay-item':{const i=pay.sel.indexOf(d.k);if(i>=0)pay.sel.splice(i,1);else pay.sel.push(d.k);drawPayOverview();break}
  case'pay-select':{const o=ord(cur);if(o){const {available}=paySubset(o);pay.sel=pay.sel.length?[]:available.map(i=>i.k);drawPayOverview()}break}
  case'pay-back':drawPayOverview();break;
  case'pay-partial':pay.custom=undefined;drawPartial();break;
  case'pp-go':{const o=ord(cur);if(!o)break;const tt=totals(o);let v=r2($('#pp-v')?.value);if(!(v>0)){toast('Digite o valor do parcial');$('#pp-v')?.focus();break}if(v>tt.rest)v=tt.rest;pay.alter=true;pay.custom=v.toFixed(2);pay.sel=[];drawPayChoice();break}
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
  case'print-test':printText((cfg.name||'SBDJ')+'\nTeste de impressão SBDJ');break;
  case'print-order':{const o=orders.find(x=>x.id===d.id);if(o){if(NATIVE)copy(recibo(o),'Conta copiada');else printText(recibo(o));}break}
  case'menu-copy-open':menuCopyDialog();break;
  case'menu-copy-export':menuCopyExport();break;
  case'menu-copy-file-export':menuCopyExport(true);break;
  case'menu-copy-clipboard':{const code=$('#menu-copy-out');if(code?.value){code.select();copy(code.value,'Código copiado')}else toast('Gere o código primeiro.');break}
  case'menu-copy-review':menuCopyReview();break;
  case'menu-copy-apply':menuCopyApply();break;
  case'gen-pix':generatePaymentPix();break;
  case'cpix':{const o=ord(cur),code=$('#qr')?.dataset.code;if(!o||!code)break;try{
    if(pixCode(pixPaymentAmount(o))===code){copy(code,'Pix copia e cola copiado');break}
  }catch(_){}clearPixPreview();toast('A cobrança mudou. Gere o Pix novamente.');break}
  case'kf':kdsF=d.k;LS.set('sndj-kds',kdsF);vCozinha();break;
  case'tk':try{if(d.s==='done')await w(Dd('tickets/'+d.id).delete());else await w(Dd('tickets/'+d.id).update({status:d.s,[d.s+'At']:Date.now()}))}catch(err){fail(err)}break;
  case'tkprt':{const k=tickets.find(x=>x.id===d.id);if(k)printText([lbl(k.table).toUpperCase(),`${hhmm(k.at)} · ${k.waiter||''} · ${DEST[k.dest]||''}`,'------------------------',...(k.items||[]).slice().sort((a,b)=>(a.course||1)-(b.course||1)).map(i=>`${i.qty} ${i.course?(courses[i.course]||'')+' · ':''}${i.name}${i.note?'\n   > '+i.note:''}`)].join('\n'));break}
  case'csv':exportCSV();break;
  case'r-today':selectReportMode('today');break;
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
  else if(id==='c-v'||id==='c-r'){if(id==='c-r')pay.recv=e.target.value;else clearPixPreview();trocoUpd()}
  else if(id==='c-f'||id==='quick-f')pay.cli=e.target.value;
  else if(id==='quick-v'){pay.custom=e.target.value;clearPixPreview()}
  else if(id==='quick-r')pay.recv=e.target.value
  else if(id==='pp-p'){const o=ord(cur);if(o){const tt=totals(o),ppl=Math.max(1,Math.round(+e.target.value||1)),f=$('#pp-v');if(f&&ppl>1)f.value=r2(tt.rest/ppl).toFixed(2)}ppHint()}
  else if(id==='pp-v')ppHint()});
document.addEventListener('change',async e=>{const id=e.target.id,o=dlgKind==='conta'&&ord(cur);
  try{
    if(id==='c-s'&&o)await w(Dd('orders/'+o.id).update({service:e.target.checked}));
    else if(id==='c-d'&&o)await w(Dd('orders/'+o.id).update({discount:Math.min(totals({...o,discount:0}).total,Math.max(0,r2(e.target.value)))}));
    else if(id==='c-p'&&o)await w(Dd('orders/'+o.id).update({people:Math.max(1,Math.min(50,Math.round(+e.target.value||1)))}));
    else if(id==='r-d'&&e.target.value)selectReportMode('end',e.target.value);
    else if(id==='r-start'&&e.target.value)selectReportMode('start',e.target.value);
    else if(id==='r-period')selectReportMode(e.target.value);
    else if(e.target.dataset.role){await w(C('staff').doc(e.target.dataset.role).update({role:e.target.value}));toast('Função atualizada')}
  }catch(err){fail(err)}
});
document.addEventListener('submit',async e=>{e.preventDefault();const id=e.target.id;
  if(id==='lf')doAuth();
  else if(id==='cf')doCadastro();
  else if(id==='sf')doSetup();
  else if(id==='mf')mSave();
  else if(id==='menu-extra-choice'){
    const t=e.target.dataset.t,id=e.target.dataset.mid;
    if(t!==cur||view!=='pedido'||lockedDraft(t)){dClose();return}
    const extras=readMenuExtras(menu.find(m=>m.id===id)?.extras);
    const selected=[...e.target.querySelectorAll('input[name=extra]:checked')].map(x=>{const item=extras[Number(x.value)];return item?.name===x.dataset.name&&item.price===Number(x.dataset.price)?item:null;});
    if(selected.some(x=>x===null)){dClose();return toast('Os extras mudaram. Abra o prato novamente.');}
    dClose();addItem(id,selected);
  }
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
