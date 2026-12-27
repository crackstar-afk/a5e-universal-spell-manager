import {MOD,actorClasses,spellBooks} from "./scripts/engine.mjs";
import {openManager,getModel,applyChanges,calculateLimits,loadCatalog,invalidate,saveLoadout,loadoutPlan,dumpActorConfig} from "./scripts/manager.mjs";

Hooks.once("init",()=>{
  game.settings.register(MOD,"alwaysPreparedValue",{
    name:"A5E always-prepared state",
    hint:"Fallback numerical state for always-prepared spells. Leave at 2 unless the installed A5E version uses another value.",
    scope:"world",config:true,type:Number,default:2
  });
});
Hooks.once("ready",()=>{
  game.modules.get(MOD).api={openManager,getModel,applyChanges,calculateLimits,loadCatalog,invalidate,saveLoadout,loadoutPlan,dumpActorConfig};
});
const error=e=>{console.error(MOD,e);ui.notifications.error("Spell Manager: "+String(e.message??e));};
const eligible=actor=>game.system.id==="a5e"&&actor?.documentName==="Actor"&&actor.isOwner&&actorClasses(actor).length>0&&(spellBooks(actor).length>0||actorClasses(actor).some(c=>c.caster&&!/^(none|noncaster)$/i.test(c.caster)));
Hooks.on("getHeaderControlsApplicationV2",(app,controls)=>{
  const actor=app.document??app.actor??app.object;
  if(!eligible(actor)||controls.some(c=>c.action==="universalSpellManager"))return;
  const callback=()=>openManager(actor).catch(error);
  controls.push({action:"universalSpellManager",icon:"fa-solid fa-book-open",label:"Spell Manager",onClick:callback,callback});
});
Hooks.on("getActorSheetHeaderButtons",(app,buttons)=>{
  const actor=app.actor??app.object;
  if(eligible(actor)&&!buttons.some(x=>x.class==="universal-spell-manager"))buttons.unshift({label:"Spell Manager",class:"universal-spell-manager",icon:"fas fa-book-open",onclick:()=>openManager(actor).catch(error)});
});
// World source edits invalidate only the in-memory catalog. No actor hooks mutate spells.
for(const hook of ["createItem","updateItem","deleteItem"]){
  Hooks.on(hook,item=>{if(!item.parent&&item.type==="spell")invalidate();});
}
