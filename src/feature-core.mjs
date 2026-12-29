// Pure contract. The host resolves evidence identifiers against its own verified artifacts.
// A recommendation cannot grant permissions or publish anything.
const text=x=>typeof x==='string'&&x.trim().length>0
export function assessFeature(candidate={},existing=[],verified=new Set()){
 const errors=[],rights=[]
 const check=(ok,key)=>{if(!ok)errors.push(key)}
 const has=key=>text(key)&&verified.has(key)
 for(const k of ['id','need','owner','entry','rollback','maintenance'])check(text(candidate[k]),k)
 const matches=existing.filter(x=>x.id!==candidate.id&&text(x.need)&&text(candidate.need)&&x.need.trim().toLowerCase()===candidate.need.trim().toLowerCase())
 for(const key of ['visible','shared'])check(typeof candidate[key]==='boolean',key)
 check(!existing.some(x=>x.id===candidate.id)||candidate.update===true,'duplicate-id')
 check(['extend','replace','new'].includes(candidate.strategy),'strategy')
 if(matches.length||candidate.strategy!=='new'){
  check(candidate.strategy!=='new'||text(candidate.gap),'reuse-first')
  if(candidate.strategy!=='new')check(existing.some(x=>x.id===candidate.target&&x.id!==candidate.id),'unknown-target')
  check(text(candidate.gap),'gap')
 }
 const m=candidate.measure
 check(!!m&&text(m.unit)&&Number.isFinite(m.before)&&Number.isFinite(m.after)&&
  (m.direction==='lower'?m.after<m.before:m.direction==='higher'&&m.after>m.before),'measured-benefit')
 for(const k of ['test','proof','compatibility'])check(has(candidate[k]),k)
 if(candidate.shared===true)check(has(candidate.secondCase)&&candidate.secondCase!==candidate.proof&&
   (!candidate.evidence||candidate.evidence[candidate.secondCase]?.sha256!==candidate.evidence[candidate.proof]?.sha256),'second-case')
 if(candidate.strategy==='replace')check(has(candidate.migration),'migration')
 if(candidate.visible===true)check(has(candidate.editorChoice),'editor-choice')
 if(candidate.retire===true){
  check(Array.isArray(candidate.consumers)&&candidate.consumers.length===0,'consumers')
  check(has(candidate.dependencyAudit)&&has(candidate.restoreTest),'restore')
 }
 for(const key of ['software','weights','assets','output']){
  const c=candidate.rights?.[key]
  if(!c||!['permitted','not-applicable'].includes(c.status)||!text(c.scope)||!has(c.evidence))rights.push(key)
 }
 const technical=!errors.length
 return {technical,errors,rights,matches:matches.map(x=>x.id),
  decision:!technical?'pilot':candidate.retire?'archive-review':rights.length?'local-only':'acceptance-review',
  releaseApproved:false}
}
