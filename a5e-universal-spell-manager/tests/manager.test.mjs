import test from 'node:test';
import assert from 'node:assert/strict';
import {MOD,actorClasses,spellBooks,contextOf,classCeiling,countBook,flags,uid,resolveSpellBook} from '../scripts/engine.mjs';
import {calculateLimits,getModel,applyChanges,saveLoadout,loadoutPlan,invalidate,openManager} from '../scripts/manager.mjs';
let id=0;
const cp=x=>JSON.parse(JSON.stringify(x));
const makeSpell=(name,level,classes,extra={})=>({_id:String(++id).padStart(16,"0"),name,type:"spell",system:{level,classes,schools:["evocation"],spellBook:"",prepared:0,...extra},flags:{}});
const spell1=makeSpell("Example bolt",1,["wizard","druid"]);
const spell2=makeSpell("Example cantrip",0,["wizard","warlock"]);
const spell3=makeSpell("Example exclusive",1,["cleric"]);
const spell4=makeSpell("Example rare",1,["wizard"],{rare:true});
const spell5=makeSpell("Example high-level",7,["wizard","warlock"]);
const spell6=makeSpell("Example pact spell",3,["warlock"]);
const documents=[spell1,spell2,spell3,spell4,spell5,spell6];
const ref=s=>"Compendium.mock.spells.Item."+s._id;
function embedded(data){
  const obj=cp(data);obj._id??=String(++id).padStart(16,"0");
  return {...obj,id:obj._id,uuid:"Actor.test.Item."+obj._id,toObject(){const {id,uuid,toObject,...d}=this;return cp(d);}};
}
function mockActor(name="Wizard",level=13,extra=[]){
  const caster=name==="Warlock"?"warlockA5e":"fullCaster";
  const cls=embedded({_id:"class-test",name,type:"class",system:{slug:"",classLevels:level,spellcasting:{casterType:caster,maxPreparedFormula:name==="Wizard"?"max(@int.mod + @classes.wizard.level,1)":"0"},resources:[]}});
  const actor={id:"actor"+ ++id,documentName:"Actor",isOwner:true,name:"Test "+name,flags:{},
    system:{abilities:{int:{value:16},wis:{value:20},cha:{value:18}},spellBooks:{bookkey:{_id:"different-inner-id",name:name+" Spell Book",default:true},second:{name:"Other Book",_id:"second"}}},
    items:[cls,...extra.map(embedded)],calls:[],async setFlag(m,k,v){this.flags[m]??={};this.flags[m][k]=cp(v);},
    getRollData(){return {}},
    async createEmbeddedDocuments(type,arr,opt){this.calls.push(["create",opt]);if(this.failCreate)return [];
      assert.equal(type,"Item");assert.equal(opt.spellBook,"bookkey");for(const d of arr){assert.equal(d.system.spellBook,"bookkey");assert.ok(d.flags[MOD].managed);}
      const added=arr.map(embedded);this.items.push(...added);return added;},
    async updateEmbeddedDocuments(type,arr){this.calls.push(["update",arr]);for(const d of arr){const item=this.items.find(i=>i.id===d._id);for(const [p,v] of Object.entries(d)){if(p==="_id")continue;const keys=p.split(".");let obj=item;for(const k of keys.slice(0,-1)){obj[k]??={};obj=obj[k];}obj[keys.at(-1)]=v;}}},
    async deleteEmbeddedDocuments(type,ids){this.calls.push(["delete",ids]);this.items=this.items.filter(i=>!ids.includes(i.id));}
  };
  return actor;
}
function ctx(a,opts={}){return {...contextOf(a,actorClasses(a)[0],"bookkey"),...opts};}
function setup(){
  globalThis.CONFIG={A5E:{}};
  globalThis.game={settings:{get:()=>2},i18n:{localize:s=>s},packs:[{collection:"mock.spells",documentName:"Item",metadata:{label:"Example Spells"},async getIndex(){return documents.map(cp);}}],items:[]};
  globalThis.fromUuid=async u=>documents.find(s=>ref(s)===u);
  globalThis.Roll=class{isDeterministic=true;async evaluate(){return {total:16};}};
  invalidate();
}
setup();
test("real A5E key, not the mismatching inner ID; caster formula and Druid fallback",async()=>{
  let a=mockActor("Druid");let c=actorClasses(a)[0];assert.equal(c.slug,"druid");assert.equal(resolveSpellBook(a,null,"druid"),"bookkey");assert.equal(spellBooks(a)[0].verified,true);
  assert.deepEqual(await calculateLimits(a,c,ctx(a)),{level:7,cantrip:4,known:null,prepared:18});
  a=mockActor("Wizard");c=actorClasses(a)[0];assert.deepEqual(await calculateLimits(a,c,ctx(a)),{level:7,cantrip:6,known:null,prepared:16});assert.equal(ctx(a).mode,"learned");
  a=mockActor("Warlock");c=actorClasses(a)[0];assert.equal(classCeiling(c),5);assert.equal(ctx(a).mode,"known");assert.deepEqual(await calculateLimits(a,c,ctx(a)),{level:5,cantrip:4,known:12,prepared:null});
});
test("source filters distinguish class list, rare, and above-ceiling spell",async()=>{
  const a=mockActor("Wizard",3);let m=await getModel(a,ctx(a));assert.equal(m.available.filter(r=>r.ok).length,2);
  m=await getModel(a,ctx(a,{allowRare:true,allowOffList:true}));assert.equal(m.available.filter(r=>r.ok).length,4);
  assert.equal(m.available.find(r=>r.uuid===ref(spell5)).ok,false);assert.equal(a.calls.length,0);
});
test("adds native copies to actual book, no duplicates, no removal of unrelated spells",async()=>{
  const a=mockActor("Wizard",13,[{...cp(spell1),system:{...spell1.system,spellBook:"second"}}]);
  const c=ctx(a);let r=await applyChanges(a,c,{add:[{uuid:ref(spell1),prepare:true}]});
  assert.deepEqual(r.errors,[]);assert.equal(r.created.length,1);assert.equal(a.items.filter(i=>i.type==="spell").length,2);
  let s=a.items.find(i=>i.type==="spell"&&i.system.spellBook==="bookkey");
  assert.equal(s.system.prepared,1);assert.equal(uid(s),ref(spell1));
  r=await applyChanges(a,c,{add:[{uuid:ref(spell1)}]});assert.equal(r.created.length,0);
  r=await applyChanges(a,c,{archive:[a.items.find(i=>i.system?.spellBook==="second").id]});assert.equal(r.errors.length,1);
});
test("archive only managed items and restore customized data",async()=>{
  const a=mockActor();const c=ctx(a);await applyChanges(a,c,{add:[{uuid:ref(spell1)}]});
  const s=a.items.find(i=>i.type==="spell");s.system.customNotes="Preserved";
  let r=await applyChanges(a,c,{archive:[s.id]});assert.equal(r.archived.length,1);assert.equal(a.items.filter(i=>i.type==="spell").length,0);
  r=await applyChanges(a,c,{add:[{uuid:ref(spell1)}]});assert.equal(r.created.length,1);assert.equal(a.items.find(i=>i.type==="spell").system.customNotes,"Preserved");
});
test("known spell creation is always prepared and cap can be enforced",async()=>{
  const a=mockActor("Warlock"),c=ctx(a,{enforce:true,knownOverride:0});
  let r=await applyChanges(a,c,{add:[{uuid:ref(spell6)}]});assert.equal(r.errors.length,1);assert.equal(a.calls.length,0);
  r=await applyChanges(a,{...c,enforce:false},{add:[{uuid:ref(spell6)}]});assert.equal(r.created.length,1);assert.equal(a.items.find(i=>i.type==="spell").system.prepared,2);
});
test("existing untracked preparation is explicit; loadouts preserve always-prepared and external spells",async()=>{
  const existing=(s,p,flags={})=>({...cp(s),system:{...s.system,spellBook:"bookkey",prepared:p},flags});
  const a=mockActor("Wizard",13,[existing(spell1,1),existing(spell5,0),existing(spell4,2),existing(spell6,1,{"sott-pactweaver":{managedPactweaverSpell:true}})]);
  const c=ctx(a),s=a.items.filter(i=>i.type==="spell");
  assert.equal(await saveLoadout(a,c,"Exploration"),1);
  let r=await applyChanges(a,c,{prepare:[{id:s[0].id,value:false},{id:s[1].id,value:true},{id:s[2].id,value:false},{id:s[3].id,value:false}]});
  assert.equal(r.updated.length,2);assert.equal(s[2].system.prepared,2);assert.equal(s[3].system.prepared,1);
  const p=await loadoutPlan(a,c,"Exploration");assert.equal(p.prepare.length,2);assert.equal(p.missing.length,0);
  r=await applyChanges(a,c,{prepare:p.prepare});assert.equal(s[0].system.prepared,1);assert.equal(s[1].system.prepared,0);
});
test("creation failure never deletes or alters existing spells",async()=>{
  const a=mockActor();const c=ctx(a);await applyChanges(a,c,{add:[{uuid:ref(spell1),prepare:true}]});
  const s=a.items.find(i=>i.type==="spell");a.failCreate=true;
  const r=await applyChanges(a,c,{add:[{uuid:ref(spell2)}],archive:[s.id]});assert.ok(r.errors.length);assert.ok(a.items.includes(s));assert.equal(s.system.prepared,1);
});
test("missing book fails before mutation",async()=>{
  const a=mockActor();await assert.rejects(applyChanges(a,ctx(a,{bookId:"different-inner-id"}),{add:[{uuid:ref(spell1)}]}),/existing A5E spellbook/);assert.equal(a.calls.length,0);
});
test("dialog opens with attribute-free wrapper; closing saves nothing",async()=>{
  const a=mockActor();const c=ctx(a);a.flags[MOD]={manager:{contexts:[c],lastClass:c.classId,lastBook:c.bookId}};
  const original=cp(a.flags);
  const blank=()=>({value:"",classList:{toggle(){}},insertAdjacentHTML(){},dataset:{},checked:false,addEventListener(){}});
  globalThis.document={createElement:()=>({children:[],innerHTML:"",className:"",appendChild(x){this.children.push(x);},querySelector(){return blank();},querySelectorAll(){return [];},addEventListener(){}})};
  globalThis.foundry={applications:{api:{DialogV2:{wait:async cfg=>{assert.equal(cfg.content.className,"");assert.equal(cfg.content.children[0].className,"usm-root");assert.match(cfg.content.children[0].innerHTML,/Example bolt/);return null;}}}}};
  await openManager(a);assert.deepEqual(a.flags,original);assert.equal(a.calls.length,0);
});
