import {MOD,items,flags,normalize,clone,uid,actorClasses,spellBooks,resolveSpellBook,classCeiling,defaultMode,formulas,coreFallback,stateOf,contextOf,actorBookSpells,recFromDoc,grantsFor,eligibility,findInBook,isManaged,externalSource,countBook,validateCounts,archivePut,archiveGet,creationData} from "./engine.mjs";
const OPT={universalSpellManager:true,keepEmbeddedIds:true};
const queue=new Map();
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const check=b=>b?" checked":"";
const sel=b=>b?" selected":"";
const label={prepared:"Prepared from class list",learned:"Learned spellbook + preparation",known:"Limited known spells",manual:"Custom/manual"};
const capText=n=>n===null?"—":String(n);
const nameOf=x=>String(x??"").replace(/([a-z])([A-Z])/g,"$1 $2");
let catalogCache=new Map();
function own(actor){if(!actor?.isOwner||actor.documentName!=="Actor")throw Error("Choose a character you own.");}
function serial(actor,fn){own(actor);const k=actor.uuid??actor.id,old=queue.get(k)??Promise.resolve();const p=old.catch(()=>{}).then(fn);queue.set(k,p);return p.finally(()=>{if(queue.get(k)===p)queue.delete(k);});}
function contextClass(actor,ctx){const c=actorClasses(actor).find(x=>x.id===ctx.classId);if(!c)throw Error("The selected class no longer exists.");return c;}
function validBook(actor,id){if(!id||!spellBooks(actor).some(b=>b.id===id&&b.verified))throw Error("Select an existing A5E spellbook on this character.");}
async function save(actor,s){await actor.setFlag(MOD,"manager",s);}
function putContext(s,ctx){s.contexts=s.contexts.filter(c=>c.classId!==ctx.classId||c.bookId!==ctx.bookId);s.contexts.push(ctx);s.lastClass=ctx.classId;s.lastBook=ctx.bookId;}
export function nativeAlways(){
  for(const [k,v] of Object.entries(CONFIG.A5E??{})){
    if(!/prepar/i.test(k)||!v||typeof v!=="object")continue;
    for(const [n,raw] of Object.entries(v)){
      if(!/^\d+$/.test(n))continue;
      const l=typeof raw==="string"?raw:raw?.label;
      if(typeof l==="string"&&/always.?prepared|always.?prepare/i.test(l+" "+game.i18n.localize(l)))return Number(n);
    }
  }
  return Number(game.settings.get(MOD,"alwaysPreparedValue")??2);
}
async function evaluate(actor,formula){
  if(formula===null||formula===undefined||formula==="")return null;
  if(Number.isFinite(Number(formula)))return Math.max(0,Math.floor(Number(formula)));
  try{
    // Never roll dice to derive a resource limit.
    const r=new Roll(String(formula),actor.getRollData());
    if(r.isDeterministic===false)return null;
    const result=await r.evaluate();
    return Number.isFinite(result.total)?Math.max(0,Math.floor(result.total)):null;
  }catch(e){console.debug(MOD,"Unable to evaluate class formula",formula,e);return null;}
}
export async function calculateLimits(actor,c,ctx){
  const fs=formulas(c),fallback=coreFallback(actor,c),out={level:ctx.levelOverride??classCeiling(c)};
  for(const k of ["cantrip","known","prepared"]){
    if(ctx[k+"Override"]!==null&&ctx[k+"Override"]!==undefined){out[k]=ctx[k+"Override"];continue;}
    const n=await evaluate(actor,fs[k]);
    // 0 maxPrepared is an A5E placeholder on some real prepared-caster classes.
    out[k]=n!==null&&(n>0||(k!=="prepared"&&fallback[k]===null))?n:fallback[k];
  }
  if(ctx.mode!=="known")out.known=null;
  if(ctx.mode==="known"||ctx.mode==="manual")out.prepared=ctx.preparedOverride??null;
  if(ctx.mode==="manual"){out.known=ctx.knownOverride??null;out.cantrip=ctx.cantripOverride??null;}
  return out;
}
const INDEX_FIELDS=["name","type","img","system.level","system.classes","system.rare","system.schools","system.ritual","system.source"];
export async function loadCatalog(allPacks=false,{refresh=false}={}){
  const key=allPacks?"all":"spells";
  if(!refresh&&catalogCache.has(key))return catalogCache.get(key);
  const result={records:[],errors:[],packs:[]};
  const packs=Array.from(game.packs??[]).filter(p=>(p.documentName??p.metadata?.type)==="Item"&&p.visible!==false&&
    (allPacks||/spell/i.test(p.collection+" "+(p.metadata?.label??p.title??""))));
  for(const p of packs){
    try{
      const ix=await p.getIndex({fields:INDEX_FIELDS});
      let count=0;
      for(const row of ix){
        const rid=row._id??row.id;if(!rid)continue;
        const r=recFromDoc(row,p.metadata?.label??p.collection,"Compendium."+p.collection+".Item."+rid);
        if(r){result.records.push(r);count++;}
      }
      if(count)result.packs.push({id:p.collection,count});
    }catch(e){result.errors.push((p.metadata?.label??p.collection)+": "+String(e.message??e));}
  }
  // World spell items (homebrew or personal templates) are live editable source documents.
  for(const i of Array.from(game.items??[])){
    if(i.type!=="spell"||i.visible===false||i.isOwner===false)continue;
    // Avoid automatically preferring another actor's private Spirit Manager templates.
    if(i.flags?.["sott-pactweaver"]?.templateForActor)continue;
    const r=recFromDoc(i,"World Items",i.uuid);if(r)result.records.push(r);
  }
  result.records.sort((a,b)=>a.level-b.level||a.name.localeCompare(b.name)||a.pack.localeCompare(b.pack));
  catalogCache.set(key,result);return result;
}
export const invalidate=()=>catalogCache.clear();
export async function getModel(actor,ctx){
  own(actor);const c=contextClass(actor,ctx);validBook(actor,ctx.bookId);
  const limits=await calculateLimits(actor,c,ctx),grants=grantsFor(actor,c),state=stateOf(actor);
  const catalog=await loadCatalog(ctx.allPacks);const records=[...catalog.records];
  for(const a of state.archives.filter(x=>x.book===ctx.bookId)){
    if(!records.some(r=>r.uuid===a.uuid)){
      const r=recFromDoc(a.data,"Archived",a.uuid);if(r)records.push(r);
    }
  }
  const current=actorBookSpells(actor,ctx.bookId);
  const available=records.map(r=>({...r,classSlug:c.slug,...eligibility(r,ctx,c,grants,limits.level),existing:findInBook(actor,ctx.bookId,r).length>0,archived:!!archiveGet(state,ctx.bookId,r.uuid)}));
  return {c,ctx,limits,grants,state,catalog,current,available,counts:countBook(current,nativeAlways())};
}
function resultError(message){return{created:[],updated:[],archived:[],errors:[message],warnings:[]};}
export async function applyChanges(actor,ctx,request={}){
  return serial(actor,async()=>{
    const model=await getModel(actor,ctx),{c,limits,state,current}=model,always=nativeAlways(),result={created:[],updated:[],archived:[],errors:[],warnings:[]};
    const byid=new Map(current.map(i=>[i.id,i])),archiveIds=new Set(request.archive??[]);
    const changes=new Map();
    for(const id of archiveIds){const d=byid.get(id);if(!d||!isManaged(d)||externalSource(d))return resultError("Only spells created by this module can be archived with it.");}
    // Only explicit changes are applied to existing spells. Never alter always-prepared
    // spells, another module's managed preparation, or cantrip preparation.
    for(const p of request.prepare??[]){
      const d=byid.get(p.id);if(!d||archiveIds.has(p.id))continue;
      if(Number(d.system.level)===0||Number(d.system.prepared)===always||externalSource(d))continue;
      changes.set(d.id,{...changes.get(d.id),_id:d.id,"system.prepared":p.value?1:0});
    }
    for(const p of request.exempt??[]){
      const d=byid.get(p.id);if(!d||archiveIds.has(p.id))continue;
      changes.set(d.id,{...changes.get(d.id),_id:d.id,["flags."+MOD+".exemptKnown"]:Boolean(p.value)});
    }
    const pending=[],seen=new Set(),requested=new Set();
    const modelRefs=new Map(model.available.map(r=>[r.uuid,r]));
    for(const a of request.add??[]){
      if(requested.has(a.uuid))continue;requested.add(a.uuid);
      const rec=modelRefs.get(a.uuid);if(!rec||!rec.ok)return resultError("Spell is not eligible or no longer available: "+(rec?.name??a.uuid));
      if(findInBook(actor,ctx.bookId,rec).length)continue;
      const group=normalize(rec.name)+"|"+rec.level+"|"+rec.rare;
      if(seen.has(group))return resultError("Two selected copies of "+rec.name+". Select only one source.");
      seen.add(group);
      const archived=archiveGet(state,ctx.bookId,rec.uuid);
      const source=archived?.data??await fromUuid(rec.uuid);
      if(!source||source.type!=="spell")return resultError("Cannot resolve "+rec.name+". No existing spells changed.");
      const full=recFromDoc(source,rec.pack,rec.uuid);
      if(!full||!eligibility(full,ctx,c,model.grants,limits.level).ok)return resultError("Full spell data does not match eligibility: "+rec.name);
      const prepared=rec.level===0||ctx.mode==="known"?always:a.prepare?1:0;
      const data=creationData(source,actor,ctx,rec,prepared,!!archived);
      pending.push({rec,data});
    }
    const before=countBook(current,always);
    const after=countBook([...current.filter(i=>!archiveIds.has(i.id)).map(i=>{
      const d=i.toObject(),p=changes.get(i.id);if(p?.["system.prepared"]!==undefined)d.system.prepared=p["system.prepared"];
      if(p?.["flags."+MOD+".exemptKnown"]!==undefined){d.flags??={};d.flags[MOD]={...d.flags[MOD],exemptKnown:p["flags."+MOD+".exemptKnown"]};}return d;
    }),...pending.map(x=>x.data)],always);
    const errs=validateCounts(before,after,limits,ctx);
    if(errs.length)return resultError(errs.join(" "));
    // Prepare snapshots before any deletion; fail safe if source or archive write fails.
    for(const id of archiveIds)archivePut(state,ctx.bookId,byid.get(id));
    putContext(state,ctx);
    try{await save(actor,state);}catch(e){return resultError("Cannot save manager settings/archive: "+String(e.message??e));}
    for(const {rec,data} of pending){
      try{
        const [added]=await actor.createEmbeddedDocuments("Item",[data],{...OPT,keepId:!!data._id,spellBook:ctx.bookId});
        if(!added)throw Error("System rejected spell creation.");
        result.created.push(added.name);
      }catch(e){result.errors.push(rec.name+": "+String(e.message??e));return result;}
    }
    if(changes.size){
      try{await actor.updateEmbeddedDocuments("Item",[...changes.values()],OPT);result.updated.push(...[...changes.keys()].map(id=>byid.get(id).name));}
      catch(e){result.errors.push("Preparation/exemption update failed: "+String(e.message??e));return result;}
    }
    if(archiveIds.size){
      try{await actor.deleteEmbeddedDocuments("Item",[...archiveIds],OPT);result.archived.push(...[...archiveIds].map(id=>byid.get(id).name));}
      catch(e){result.errors.push("Archive snapshots saved, but item removal failed: "+String(e.message??e));}
    }
    return result;
  });
}
export async function saveLoadout(actor,ctx,name){
  return serial(actor,async()=>{
    own(actor);validBook(actor,ctx.bookId);const s=stateOf(actor);
    name=String(name??"").trim();if(!name||name.length>60)throw Error("Choose a loadout name up to 60 characters.");
    const records=actorBookSpells(actor,ctx.bookId).filter(i=>Number(i.system.level)>0&&Number(i.system.prepared)===1&&!externalSource(i)).map(i=>({id:i.id,uuid:uid(i),name:i.name,level:i.system.level}));
    s.loadouts=s.loadouts.filter(x=>!(x.book===ctx.bookId&&x.name===name));
    s.loadouts.push({name,book:ctx.bookId,classId:ctx.classId,records});await save(actor,s);return records.length;
  });
}
export async function loadoutPlan(actor,ctx,name){
  const s=stateOf(actor),l=s.loadouts.find(x=>x.book===ctx.bookId&&x.classId===ctx.classId&&x.name===name);
  if(!l)throw Error("Loadout not found.");
  const spells=actorBookSpells(actor,ctx.bookId),selected=new Set(),missing=[];
  for(const x of l.records){
    const found=spells.find(i=>i.id===x.id||uid(i)===x.uuid)??spells.find(i=>i.name===x.name&&i.system.level===x.level);
    if(found)selected.add(found.id);else missing.push(x.name);
  }
  return {missing,prepare:spells.filter(i=>Number(i.system.level)>0&&Number(i.system.prepared)!==nativeAlways()&&!externalSource(i)).filter(i=>(Number(i.system.prepared)===1)!==selected.has(i.id)).map(i=>({id:i.id,value:selected.has(i.id)}))};
}
function report(r){
  if(r.errors?.length){console.warn(MOD,r);ui.notifications.warn("Spell Manager: "+r.errors.join(" ").slice(0,450));}
  else ui.notifications.info("Spell Manager: "+r.created.length+" added, "+r.updated.length+" updated, "+r.archived.length+" archived.");
}
function dialogNode(html){
  // Foundry V14 rejects attributes on the container passed as DialogV2.content.
  const outer=document.createElement("div"),inner=document.createElement("div");
  inner.className="usm-root";inner.innerHTML=html;outer.appendChild(inner);return {outer,inner};
}
const live=(fallback,app)=>app?.element?.querySelector?.(".usm-root")??fallback;
const wait=cfg=>foundry.applications.api.DialogV2.wait({rejectClose:false,modal:false,position:{width:880},...cfg});
const btn=(action,text,callback,def=false)=>({action,label:text,callback,default:def});
const opt=(v,t,selected=false)=>'<option value="'+esc(v)+'"'+sel(selected)+'>'+esc(t)+'</option>';
function intValue(el,name,max=100){const s=el.querySelector('[name="'+name+'"]')?.value;if(s==null||s==="")return null;const v=Number(s);if(!Number.isInteger(v)||v<0||v>max)throw Error("Invalid "+name+" override.");return v;}
export async function chooseContext(actor,prior=null){
  const classes=actorClasses(actor),books=spellBooks(actor).filter(b=>b.verified),state=stateOf(actor);
  if(!classes.length)throw Error("This character has no class levels. Add a class to its sheet first.");
  if(!books.length)throw Error("No A5E spellbooks found. Create a spellbook from the actor's Spells tab first.");
  const c=classes.find(c=>c.id===(prior?.classId??state.lastClass))??classes.find(c=>classCeiling(c)>0)??classes[0];
  const book=books.find(b=>b.id===(prior?.bookId??state.lastBook))?.id??resolveSpellBook(actor,null,c.slug)??books[0].id;
  const initial=prior??contextOf(actor,c,book);
  const {outer,inner}=dialogNode('<h3>Class and spellbook</h3><div class="usm-fields"><label>Class<select name="class">'+classes.map(x=>opt(x.id,x.name+" · Level "+x.level,x.id===c.id)).join("")+'</select></label><label>Spellbook<select name="book">'+books.map(x=>opt(x.id,x.name,x.id===book)).join("")+'</select></label><label>Spellcasting mode<select name="mode">'+Object.entries(label).map(([v,n])=>opt(v,n,v===initial.mode)).join("")+'</select></label></div>'+
    '<p class="notes">Known casters select a limited list; prepared casters can add class-list spells and prepare a subset; learned casters add only learned spells to their personal book. No existing spell is removed when you change context.</p>'+
    '<h3>Optional overrides</h3><div class="usm-fields">'+[["levelOverride","Maximum spell level",9],["cantripOverride","Cantrips known",100],["knownOverride","Leveled spells known",100],["preparedOverride","Spells prepared",100]].map(([k,t,m])=>'<label>'+t+'<input type="number" name="'+k+'" min="0" max="'+m+'" placeholder="Automatic" value="'+esc(initial[k]??"")+'"></label>').join("")+'</div>'+
    '<div class="usm-options"><label><input name="enforce" type="checkbox"'+check(initial.enforce)+'> Enforce calculated limits (off by default; custom/bonus spells can exceed base class counts)</label><label><input name="allowRare" type="checkbox"'+check(initial.allowRare)+'> Include rare spells (GM-approved research/discovery)</label><label><input name="allowOffList" type="checkbox"'+check(initial.allowOffList)+'> Include off-list spells for custom grants (manual authorization)</label><label><input name="allPacks" type="checkbox"'+check(initial.allPacks)+'> Search all Item compendia, not only spell-named packs</label></div>');
  function refreshSettings(){
    const cc=classes.find(x=>x.id===inner.querySelector('[name="class"]').value);
    if(!cc)return;
    const auto=resolveSpellBook(actor,null,cc.slug);
    if(books.some(b=>b.id===auto))inner.querySelector('[name="book"]').value=auto;
    const cfg=contextOf(actor,cc,inner.querySelector('[name="book"]').value);
    inner.querySelector('[name="mode"]').value=cfg.mode;
    for(const k of ["levelOverride","cantripOverride","knownOverride","preparedOverride"])inner.querySelector('[name="'+k+'"]').value=cfg[k]??"";
    for(const k of ["enforce","allowRare","allowOffList","allPacks"])inner.querySelector('[name="'+k+'"]').checked=cfg[k];
  }
  inner.querySelector('[name="class"]').addEventListener("change",refreshSettings);
  inner.querySelector('[name="book"]').addEventListener("change",()=>{
    const cc=classes.find(x=>x.id===inner.querySelector('[name="class"]').value),cfg=contextOf(actor,cc,inner.querySelector('[name="book"]').value);
    inner.querySelector('[name="mode"]').value=cfg.mode;
    for(const k of ["levelOverride","cantripOverride","knownOverride","preparedOverride"])inner.querySelector('[name="'+k+'"]').value=cfg[k]??"";
    for(const k of ["enforce","allowRare","allowOffList","allPacks"])inner.querySelector('[name="'+k+'"]').checked=cfg[k];
  });
  return wait({window:{title:"Universal Spell Manager — Choose context"},content:outer,buttons:[
    btn("select","Open spellbook",(e,b,app)=>{
      const root=live(inner,app),value=n=>root.querySelector('[name="'+n+'"]').value,checked=n=>root.querySelector('[name="'+n+'"]').checked;
      return {classId:value("class"),bookId:value("book"),mode:value("mode"),levelOverride:intValue(root,"levelOverride",9),cantripOverride:intValue(root,"cantripOverride"),knownOverride:intValue(root,"knownOverride"),preparedOverride:intValue(root,"preparedOverride"),enforce:checked("enforce"),allowRare:checked("allowRare"),allowOffList:checked("allowOffList"),allPacks:checked("allPacks")};
    },true),btn("cancel","Cancel",()=>null)
  ]});
}
function capCard(text,current,cap,key){return '<div class="usm-stat"><span>'+esc(text)+'</span><strong data-stat="'+key+'">'+current+(cap!==null?" / "+cap:"")+'</strong></div>';}
function renderModel(model){
  const {c,ctx,limits,current,counts,available,catalog,state}=model,always=nativeAlways();
  const knownMode=ctx.mode==="known";
  const seenPacks=[...new Set(available.map(r=>r.pack))].sort();
  const schools=[...new Set(available.flatMap(r=>r.schools))].sort();
  const availableRows=available.filter(r=>r.ok&&!r.existing).map(r=>{
    const id=esc(r.uuid),kind=r.archived?"Archived":"Available";
    return '<div class="usm-row" data-view="'+(r.archived?"archived":"available")+'" data-level="'+r.level+'" data-pack="'+esc(r.pack)+'" data-school="'+esc(r.schools.join("|"))+'" data-search="'+esc(normalize(r.name+" "+r.why+" "+r.pack))+'" data-uuid="'+id+'">'+
      '<div class="usm-primary"><input type="checkbox" aria-label="Add spell" name="add" value="'+id+'"><span><button class="usm-preview" type="button" data-preview="'+id+'">'+esc(r.name)+'</button><small>'+esc(r.level===0?"Cantrip":"Level "+r.level)+' · '+esc(r.schools.map(nameOf).join(", ")||"No school")+(r.ritual?" · Ritual":"")+(r.rare?" · Rare":"")+'</small></span></div>'+
      '<span class="usm-meta"><small>'+esc(r.pack)+'</small><small>'+esc(r.why)+(r.archived?" · Restore archive":"")+'</small></span>'+
      '<label class="usm-choice"><input name="newPrep" type="checkbox" value="'+id+'"'+(r.level===0||knownMode?" checked disabled":"")+'>'+((r.level===0||knownMode)?"Known":"Prepare")+'</label></div>';
  }).join("");
  const currentRows=current.map(i=>{
    const s=i.system??{},p=Number(s.prepared??0),level=Number(s.level??0),foreign=externalSource(i),owned=isManaged(i)&&!foreign,readonly=level===0||p===always||foreign||knownMode;
    const school=Array.isArray(s.schools)?s.schools:[s.school??""];
    const bookFlags=flags(i);
    return '<div class="usm-row" data-view="current" data-level="'+level+'" data-pack="My spellbook" data-school="'+esc(school.join("|"))+'" data-search="'+esc(normalize(i.name+" "+school.join(" ")))+'" data-id="'+esc(i.id)+'">'+
      '<span class="usm-primary"><span><button class="usm-preview" type="button" data-preview-current="'+esc(i.id)+'">'+esc(i.name)+'</button><small>'+esc(level===0?"Cantrip":"Level "+level)+' · '+esc(school.map(nameOf).join(", "))+(s.rare?" · Rare":"")+'</small></span></span>'+
      '<span class="usm-meta"><small>'+ (foreign?"Other module":owned?"Manager-added":"Existing copy")+'</small><label><input type="checkbox" name="exempt" value="'+esc(i.id)+'" data-initial="'+(bookFlags.exemptKnown?"1":"0")+'"'+check(bookFlags.exemptKnown)+'> Bonus / exempt from known count</label></span>'+
      '<div class="usm-row-actions"><label class="usm-choice"><input type="checkbox" name="prep" value="'+esc(i.id)+'" data-initial="'+(p===1||p===always?"1":"0")+'"'+check(p===1||p===always)+(readonly?" disabled":"")+'>'+ (p===always?"Always":level===0?"Cantrip":knownMode?"Known":foreign?"External":"Prepared")+'</label>'+
      (owned?'<label class="usm-choice"><input type="checkbox" name="archive" value="'+esc(i.id)+'"> Archive</label>':'')+'</div></div>';
  }).join("");
  return '<div class="usm-head"><p class="usm-title">'+esc(c.name)+' <span>Level '+c.level+' · '+esc(label[ctx.mode])+'</span></p><p class="notes">'+(ctx.enforce?"Limit checks enabled":"Advisory limits (customization allowed)")+' · Class spell ceiling: '+capText(limits.level)+'</p></div>'+
    '<div class="usm-stats">'+capCard("Cantrips",counts.cantrip,limits.cantrip,"cantrip")+capCard("Known leveled",counts.known,limits.known,"known")+capCard("Prepared",counts.prepared,limits.prepared,"prepared")+capCard("Always prepared",counts.always,null,"always")+'</div>'+
    (limits.level===null?'<p class="usm-warning">Unknown casting progression. Set a maximum spell level in Class & book before adding new spells.</p>':'')+
    (catalog.errors.length?'<p class="usm-warning">'+catalog.errors.length+' compendium(s) could not be indexed; see console.</p>':'')+
    '<div class="usm-filters"><input type="search" name="search" placeholder="Search spell names, schools, or source…" aria-label="Search spells"><select name="view">'+opt("available","Available & archived",true)+opt("current","My spellbook")+opt("archived","Archived (available)")+opt("all","All")+'</select><select name="level">'+opt("","All levels",true)+Array.from({length:10},(_,n)=>opt(n,n===0?"Cantrips":"Level "+n)).join("")+'</select><select name="school">'+opt("","All schools",true)+schools.map(x=>opt(x,nameOf(x))).join("")+'</select><select name="pack">'+opt("","All sources",true)+opt("My spellbook","My spellbook")+seenPacks.map(x=>opt(x,x)).join("")+'</select></div>'+
    '<div class="usm-bulk"><button type="button" data-bulk="select">Select visible spells</button><button type="button" data-bulk="clear">Clear visible additions</button><span data-pending>0 selected</span><span data-visible></span></div>'+
    '<div class="usm-list">'+availableRows+currentRows+'</div>'+
    '<p class="notes">Existing spells are never auto-removed. Archive is available only for spells added by this manager. Rare or off-list acquisition is your GM’s decision. Apply makes the selected changes; closing makes none.</p>';
}
function requestFrom(root){
  const all=s=>[...root.querySelectorAll(s)];
  const checkedIds=new Set(all('input[name="newPrep"]:checked').map(x=>x.value));
  return {add:all('input[name="add"]:checked').map(x=>({uuid:x.value,prepare:checkedIds.has(x.value)})),
    prepare:all('input[name="prep"]:not(:disabled)').filter(x=>x.checked!==(x.dataset.initial==="1")).map(x=>({id:x.value,value:x.checked})),
    exempt:all('input[name="exempt"]').filter(x=>x.checked!==(x.dataset.initial==="1")).map(x=>({id:x.value,value:x.checked})),
    archive:all('input[name="archive"]:checked').map(x=>x.value)};
}
function attachUI(inner,model){
  function update(){
    const v=n=>inner.querySelector('[name="'+n+'"]')?.value??"";
    const q=normalize(v("search")),view=v("view"),level=v("level"),school=v("school"),pack=v("pack");
    const rows=[...inner.querySelectorAll(".usm-row")];
    for(const row of rows){
      const d=row.dataset;
      row.hidden=!!((q&&!d.search.includes(q))||(level!==""&&d.level!==level)||(school&&!d.school.split("|").includes(school))||(pack&&pack!==d.pack)||
        (view==="available"&&d.view==="current")||(view==="current"&&d.view!=="current")||(view==="archived"&&d.view!=="archived"));
    }
    const req=requestFrom(inner);
    inner.querySelector("[data-visible]").textContent=rows.filter(r=>!r.hidden).length+" shown";
    inner.querySelector("[data-pending]").textContent=req.add.length+" selected · "+req.prepare.length+" preparation changes · "+req.archive.length+" archives";
    // Project counts using a small representation; final validation is repeated
    // from live data before creating, updating, or archiving documents.
    const prep=new Map(req.prepare.map(x=>[x.id,x.value])),ex=new Map(req.exempt.map(x=>[x.id,x.value])),arch=new Set(req.archive);
    const projected=model.current.filter(i=>!arch.has(i.id)).map(i=>({system:{level:i.system.level,rare:i.system.rare,prepared:prep.has(i.id)?(prep.get(i.id)?1:0):i.system.prepared},flags:{[MOD]:{exemptKnown:ex.has(i.id)?ex.get(i.id):flags(i).exemptKnown}}}));
    for(const x of req.add){const r=model.available.find(r=>r.uuid===x.uuid);if(r)projected.push({system:{level:r.level,rare:r.rare,prepared:r.level===0||model.ctx.mode==="known"?nativeAlways():x.prepare?1:0},flags:{}});}
    const after=countBook(projected,nativeAlways());
    for(const k of ["cantrip","known","prepared","always"]){const el=inner.querySelector('[data-stat="'+k+'"]'),cap=model.limits[k];el.textContent=after[k]+(cap!==null&&cap!==undefined?" / "+cap:"");el.classList.toggle("usm-over",Number.isFinite(cap)&&after[k]>cap);}
  }
  inner.addEventListener("input",update);inner.addEventListener("change",update);
  inner.addEventListener("click",e=>{
    const preview=e.target.closest?.("[data-preview],[data-preview-current]");
    if(preview){
      e.preventDefault();
      const id=preview.dataset.previewCurrent, uuid=preview.dataset.preview;
      Promise.resolve(id?model.current.find(i=>i.id===id):fromUuid(uuid)).then(d=>{
        if(!d?.sheet)throw Error("The source sheet is unavailable. Archived copies can still be restored.");
        return d.sheet.render(true);
      }).catch(e=>ui.notifications.warn("Spell Manager: "+String(e.message??e)));
      return;
    }
    const mode=e.target.closest?.("[data-bulk]")?.dataset.bulk;if(!mode)return;
    e.preventDefault();
    for(const row of inner.querySelectorAll(".usm-row:not([hidden])")){const box=row.querySelector('input[name="add"]');if(box)box.checked=mode==="select";}
    update();
  });
  update();
}
async function loadoutsDialog(actor,ctx){
  const rows=stateOf(actor).loadouts.filter(x=>x.book===ctx.bookId&&x.classId===ctx.classId);
  const {outer,inner}=dialogNode('<p>Save or apply a list of currently prepared spells in this specific spellbook. Always-prepared and externally managed spells are left alone.</p><label>New loadout name <input name="name" maxlength="60" placeholder="Exploration, combat, downtime…"></label><label>Existing loadout <select name="loadout">'+opt("","Select…",true)+rows.map(x=>opt(x.name,x.name+" ("+x.records.length+" spells)")).join("")+'</select></label>');
  const action=await wait({window:{title:"Prepared spell loadouts"},content:outer,buttons:[
    btn("save","Save current preparation",(e,b,a)=>({action:"save",name:live(inner,a).querySelector('[name="name"]').value})),
    btn("apply","Apply selected loadout",(e,b,a)=>({action:"apply",name:live(inner,a).querySelector('[name="loadout"]').value})),btn("cancel","Cancel",()=>null)]});
  if(!action)return;
  if(action.action==="save"){const n=await saveLoadout(actor,ctx,action.name);ui.notifications.info("Saved "+n+" prepared spells.");}
  else{
    const p=await loadoutPlan(actor,ctx,action.name);
    const confirm=await wait({window:{title:"Apply preparation loadout?"},content:"<p>"+p.prepare.length+" explicit preparation changes in this spellbook.</p>"+(p.missing.length?"<p>Missing spells (not recreated): "+esc(p.missing.join(", "))+"</p>":""),buttons:[btn("apply","Confirm",()=>true,true),btn("cancel","Cancel",()=>false)]});
    if(confirm===true)report(await applyChanges(actor,ctx,{prepare:p.prepare}));
  }
}
export async function openManager(actor=canvas.tokens.controlled[0]?.actor??game.user.character){
  own(actor);
  const s=stateOf(actor),last=s.contexts.find(x=>x.classId===s.lastClass&&x.bookId===s.lastBook);
  let ctx=last&&actorClasses(actor).some(c=>c.id===last.classId)&&spellBooks(actor).some(b=>b.id===last.bookId&&b.verified)?last:await chooseContext(actor);
  while(ctx){
    const model=await getModel(actor,ctx);
    if(model.catalog.errors.length)console.warn(MOD,model.catalog.errors);
    const {outer,inner}=dialogNode(renderModel(model));
    // Show actual book name from actor-owned records, not compendium metadata.
    const title=inner.querySelector(".usm-title");
    if(title){const b=spellBooks(actor).find(b=>b.id===ctx.bookId);title.insertAdjacentHTML("beforeend"," <small>"+esc(b?.name??ctx.bookId)+"</small>");}
    attachUI(inner,model);
    const action=await wait({position:{width:1000},window:{title:"Universal Spell Manager — "+actor.name},content:outer,buttons:[
      btn("apply","Apply changes",(e,b,a)=>({action:"apply",request:requestFrom(live(inner,a))}),true),
      btn("context","Class & book",()=>({action:"context"})),
      ...(ctx.mode!=="known"?[btn("loadout","Loadouts",()=>({action:"loadout"}))]:[]),
      btn("refresh","Refresh sources",()=>({action:"refresh"})),
      btn("close","Close",()=>null)
    ]});
    if(!action)return;
    try{
      if(action.action==="apply"){const result=await applyChanges(actor,ctx,action.request);report(result);}
      if(action.action==="context"){const next=await chooseContext(actor,ctx);if(next)ctx=next;}
      if(action.action==="loadout")await loadoutsDialog(actor,ctx);
      if(action.action==="refresh")invalidate();
    }catch(e){console.error(MOD,e);ui.notifications.error("Spell Manager: "+String(e.message??e));}
  }
}
export function dumpActorConfig(actor){
  return {classes:actorClasses(actor).map(({doc,...rest})=>rest),spellBooks:spellBooks(actor),spells:items(actor).filter(i=>i.type==="spell").map(i=>({name:i.name,level:i.system.level,book:i.system.spellBook,prepared:i.system.prepared}))};
}
