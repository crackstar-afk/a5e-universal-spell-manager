export const MOD="a5e-universal-spell-manager";
export const items=actor=>Array.from(actor?.items??[]);
export const flags=doc=>doc?.flags?.[MOD]??{};
export const normalize=s=>String(s??"").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]/g,"");
export const clone=x=>JSON.parse(JSON.stringify(x));
export const uid=doc=>String(flags(doc).sourceUuid||doc?._stats?.compendiumSource||doc?.flags?.core?.sourceId||doc?.uuid||"").replace(/^Compendium\.([^.]+)\.([^.]+)\.([A-Za-z0-9]{16})$/,"Compendium.$1.$2.Item.$3");
export function actorClasses(actor){
  return items(actor).filter(i=>i.type==="class").map(i=>({
    id:i.id??i._id,slug:i.system?.slug||normalize(i.name),name:i.name,
    level:Number(i.system?.classLevels??0),caster:i.system?.spellcasting?.casterType??"",
    cast:i.system?.spellcasting??{},resources:i.system?.resources??[],doc:i
  })).filter(c=>c.level>0);
}
export function spellBooks(actor){
  const found=new Map();
  const sys=actor?.system??{};
  let raw;
  try{raw=typeof sys.toObject==="function"?sys.toObject():sys;}catch{raw=sys;}
  const roots=[actor?.spellBooks,actor?.spellbooks,sys.spellBooks,sys.spellbooks,sys.spellcasting?.spellBooks,sys.spellcasting?.spellbooks,sys.spellcasting?.books,raw?.spellBooks,raw?.spellbooks,raw?.spellcasting?.spellBooks,raw?.spellcasting?.spellbooks,raw?.spellcasting?.books];
  function findBooks(value,depth=0){
    if(!value||typeof value!=="object"||Array.isArray(value)||depth>3)return;
    for(const [key,child] of Object.entries(value)){
      if(normalize(key)==="spellbooks"&&child&&typeof child==="object")roots.push(child);
      else if(depth<3&&child&&typeof child==="object")findBooks(child,depth+1);
    }
  }
  findBooks(raw);
  function add(id,info={},verified=true) {
    if(typeof id!=="string"||!id.trim()||id==="none")return;
    const name=typeof info==="string"?info:info.name??info.label??info.title??id;
    const classId=typeof info==="object"&&(info.class??info.classId??info.classIdentifier??info.slug??info.classSlug);
    if(!found.has(id)||verified&&!found.get(id).verified)found.set(id,{id,name:String(name),classId:typeof classId==="string"?classId:"",verified});
  }
  for(const root of roots){
    if(!root||typeof root!=="object")continue;
    if(Array.isArray(root)){
      for(const x of root){if(typeof x==="string")add(x,x);else if(x&&typeof x==="object")add(x.id??x._id??x.key??x.slug,x);}
    }else if(typeof root.entries==="function"){
      for(const [id,x] of root.entries())add(id,x);
    }else{
      for(const [id,x] of Object.entries(root))if(x&&(typeof x==="object"||typeof x==="string"))add(id,x);
    }
  }
  for(const i of items(actor)){
    if(i.type==="spell")add(i.system?.spellBook,{},false);
    if(normalize(i.type)==="spellbook")add(i.id??i._id,i,true);
  }
  return [...found.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
export function resolveSpellBook(actor,requested=null,cls="pactweaver"){
  const books=spellBooks(actor);
  if(requested)return books.find(b=>b.id===requested)?.id??null;
  const c=actorClasses(actor).find(c=>c.slug===cls), classId=c?.id;
  const exact=books.filter(b=>normalize(b.name).replace(/spellbook$/,"")===normalize(cls)||normalize(b.classId)===normalize(cls)||(classId&&b.classId===classId));
  if(exact.length===1)return exact[0].id;
  const verified=books.filter(b=>b.verified);
  if(verified.length===1)return verified[0].id;
  if(books.length===1)return books[0].id;
  return null; // If multiple valid books exist, the player must choose.
}
export function classCeiling(c){
  if(!c||!c.level)return null;
  const l=c.level,t=normalize(c.caster);
  if(normalize(c.slug)==="herald")return Math.min(5,Math.ceil(l/4));
  if(t.includes("fullcaster")||t==="full")return Math.min(9,Math.ceil(l/2));
  if(t.includes("halfcaster")||t==="half")return l>=2?Math.min(5,Math.ceil(l/4)):0;
  if(t.includes("thirdcaster")||t==="third")return l>=3?Math.min(4,Math.ceil(l/6)):0;
  if(t.includes("pact")||t.includes("warlock")||normalize(c.slug)==="warlock")return Math.min(5,Math.ceil(l/2));
  return null; // unknown/custom progressions require a manual book-specific ceiling
}
function resource(c,regex){
  const r=Array.isArray(c?.resources)?c.resources:Object.values(c?.resources??{});
  for(const x of r){
    if(!regex.test(normalize(x.slug??x.name)))continue;
    const v=x.reference?.[String(c.level)]??x.max??x.value;
    if(v!==undefined&&v!==null&&v!=="")return v;
  }
  return null;
}
export function defaultMode(c){
  const s=normalize(c?.slug);
  if(["wizard"].includes(s))return "learned";
  if(["cleric","druid","herald","pactweaver"].includes(s))return "prepared";
  if(["bard","sorcerer","warlock"].includes(s))return "known";
  if(resource(c,/^(?:spells?known|knownspells)$/)!=null)return "known";
  if(c?.cast?.maxPreparedFormula)return "prepared";
  return "manual";
}
export function formulas(c){
  return {cantrip:resource(c,/^(?:cantrips?known|knowncantrips|cantrips?)$/)??c?.cast?.maxCantripsFormula??null,
    known:resource(c,/^(?:spells?known|knownspells)$/)??c?.cast?.maxKnownFormula??null,
    prepared:resource(c,/^(?:spells?prepared|preparedspells|maxpreparedspells)$/)??c?.cast?.maxPreparedFormula??null};
}
// A5E SRD class progressions. Native positive resource/formula values take
// precedence. Values here are advisory because archetypes, house rules and
// extra cantrips can alter them. Ordinary warlock spell point cap is level 5.
const steps=(l,a,b,c)=>l>=10?c:l>=4?b:a;
export function coreFallback(actor,c){
  const l=Math.min(20,Math.max(1,c.level)),s=normalize(c.slug);
  const ab=key=>{const a=actor.system?.abilities?.[key];return Number.isFinite(Number(a?.mod))&&a?.mod!=null?Number(a.mod):Number.isFinite(Number(a?.value))?Math.floor((Number(a.value)-10)/2):null;};
  const f={cantrip:null,known:null,prepared:null};
  if(s==="wizard"||s==="cleric")f.cantrip=steps(l,3,4,5)+1; // signature bonus cantrip
  if(s==="druid"||s==="bard"||s==="warlock")f.cantrip=steps(l,2,3,4);
  if(s==="sorcerer")f.cantrip=steps(l,4,5,6);
  if(s==="herald")f.cantrip=l>=9?4:l>=5?3:2;
  if(s==="bard")f.known=l+3;
  if(s==="sorcerer")f.known=[2,3,4,5,6,7,8,9,10,11,12,12,13,13,14,14,15,15,16,16][l-1];
  if(s==="warlock")f.known=[2,3,4,5,6,7,8,9,10,11,11,12,12,13,13,14,14,15,15,16][l-1];
  const k={wizard:"int",cleric:"wis",druid:"wis",herald:"cha"}[s];
  if(k&&ab(k)!==null)f.prepared=Math.max(1,ab(k)+(s==="herald"?Math.floor(l/2):l));
  return f;
}
export function stateOf(actor){
  const s=flags(actor).manager??{};
  return {version:1,contexts:clone(Array.isArray(s.contexts)?s.contexts:[]),archives:clone(Array.isArray(s.archives)?s.archives:[]),
    loadouts:clone(Array.isArray(s.loadouts)?s.loadouts:[]),lastClass:s.lastClass??null,lastBook:s.lastBook??null};
}
export function contextOf(actor,c,book){
  const ctx=stateOf(actor).contexts.find(x=>x.classId===c?.id&&x.bookId===book);
  return {classId:c?.id,bookId:book,mode:ctx?.mode??defaultMode(c),levelOverride:ctx?.levelOverride??null,
    cantripOverride:ctx?.cantripOverride??null,knownOverride:ctx?.knownOverride??null,preparedOverride:ctx?.preparedOverride??null,
    allowRare:ctx?.allowRare===true,allowOffList:ctx?.allowOffList===true,enforce:ctx?.enforce===true,allPacks:ctx?.allPacks===true};
}
export const actorBookSpells=(actor,book)=>items(actor).filter(i=>i.type==="spell"&&i.system?.spellBook===book);
export function recFromDoc(doc,packName="World",uuidOverride){
  const s=doc.system??{};
  const classes=Array.isArray(s.classes)?s.classes:typeof s.classes==="object"&&s.classes?Object.keys(s.classes).filter(k=>s.classes[k]):[];
  const schools=Array.isArray(s.schools)?s.schools:typeof s.schools==="string"?[s.schools]:s.school?[s.school]:[];
  const level=Number(s.level);
  if(doc.type!=="spell"||!Number.isInteger(level)||level<0||level>9)return null;
  return {uuid:uuidOverride??doc.uuid??uid(doc),name:doc.name,level,classes,schools,rare:s.rare===true,ritual:s.ritual===true,pack:packName,source:s.source??"",img:doc.img??"icons/svg/book.svg"};
}
export function hasClass(rec,cls){
  const key=normalize(cls);
  return rec.classes.some(c=>normalize(c)===key);
}
export function grantsFor(actor,c){
  // Optional interoperability: honor explicitly declared grants on embedded
  // class features/tomes. Do not mutate or remove other modules' grants.
  const out=new Map();
  for(const i of items(actor)){
    for(const f of Object.values(i.flags??{})){
      if(!f||!Array.isArray(f.spellGrants))continue;
      for(const g of f.spellGrants){
        if(!g?.uuid)continue;
        if(g.class&&normalize(g.class)!==normalize(c.slug))continue;
        if(g.mode==="tome"&&i.system?.attuned!==true)continue;
        if(g.mode==="archetype"&&c.level<Number(f.level??1))continue;
        if(!["tome","archetype","spirit"].includes(g.mode))continue;
        if(g.mode==="spirit"&&normalize(c.slug)!=="pactweaver")continue;
        const names=out.get(g.uuid)??[];if(!names.includes(i.name))names.push(i.name);out.set(g.uuid,names);
      }
    }
  }
  return out;
}
export function eligibility(rec,ctx,c,grants,maxLevel){
  const access=hasClass(rec,c.slug)||grants.has(rec.uuid);
  if(maxLevel===null||rec.level>maxLevel)return {ok:false,why:"Requires spell level "+rec.level};
  if(rec.rare&&!ctx.allowRare)return {ok:false,why:"Rare; requires explicit permission"};
  if(!access&&!ctx.allowOffList)return {ok:false,why:"Not on selected class list"};
  return {ok:true,why:grants.has(rec.uuid)?"Grant: "+grants.get(rec.uuid).join(", "):hasClass(rec,c.slug)?"Class list":"Off-list override"};
}
export function same(actorItem,rec){
  if(actorItem?.type!=="spell")return false;
  if(uid(actorItem)===rec.uuid)return true;
  return normalize(actorItem.name)===normalize(rec.name)&&Number(actorItem.system?.level)===rec.level&&Boolean(actorItem.system?.rare)===Boolean(rec.rare);
}
export const findInBook=(actor,book,rec)=>actorBookSpells(actor,book).filter(i=>same(i,rec));
export function isManaged(i){return flags(i).managed===true;}
export function externalSource(i){
  // Spells imported by the separate Secrets of the Tome module or other flagged
  // automated grants should not be archived as our own item.
  return Object.entries(i.flags??{}).some(([k,v])=>k!==MOD&&v&&(v.managedPactweaverSpell||v.importedSpellAccess||v.grantedFrom||v.grantSource));
}
export function countBook(spells,always=2){
  const out={cantrip:0,known:0,prepared:0,always:0,levelled:0};
  for(const i of spells){
    const s=i.system??i, state=Number(s.prepared??0), level=Number(s.level??0);
    if(level===0){if(!flags(i).exemptKnown)out.cantrip++;continue;}
    out.levelled++;
    // Known spells count regardless of preparation; explicit bonus access may
    // be exempted through the manager's per-spell exemption flag.
    if(!flags(i).exemptKnown&&!s.rare)out.known++;
    if(state===always)out.always++;
    else if(state===1)out.prepared++;
  }
  return out;
}
export function validateCounts(before,after,limits,ctx){
  const errors=[];
  if(!ctx.enforce)return errors;
  for(const k of ["cantrip","known","prepared"]){
    if(k==="known"&&ctx.mode!=="known")continue;
    if(k==="prepared"&&ctx.mode==="known")continue;
    const cap=limits[k];
    if(Number.isFinite(cap)&&after[k]>cap&&after[k]>before[k]) errors.push(k+" count "+after[k]+" exceeds "+cap+". Adjust selection or review the rules/override.");
  }
  return errors;
}
export function archiveKey(book,uuid){return book+"|"+uuid;}
export function archivePut(state,book,doc){
  const source=uid(doc);if(!source)throw Error("Could not determine spell source.");
  const key=archiveKey(book,source);
  state.archives=state.archives.filter(x=>x.key!==key);
  state.archives.push({key,book,uuid:source,name:doc.name,data:clone(doc.toObject())});
}
export function archiveGet(state,book,uuid){return state.archives.find(x=>x.key===archiveKey(book,uuid))??null;}
export function creationData(src,actor,ctx,rec,prepared,restore=false){
  const d=clone(typeof src.toObject==="function"?src.toObject():src);
  if(!restore||items(actor).some(i=>i.id===d._id))delete d._id;
  delete d._stats;delete d.folder;delete d.sort;delete d.ownership;
  d.system??={}; d.system.spellBook=ctx.bookId;
  d.system.prepared=prepared;d.system.classes=[...new Set([...(Array.isArray(d.system.classes)?d.system.classes:[]),rec.classSlug].filter(Boolean))];
  d.flags??={};d.flags[MOD]={...d.flags[MOD],managed:true,sourceUuid:rec.uuid};
  return d;
}
