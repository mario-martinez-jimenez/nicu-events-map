'use strict';
globalThis.NICUHospitalIdentity=(()=>{
  const normal=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’']/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
  const abbreviations={avenue:'ave',boulevard:'blvd',road:'rd',street:'st',drive:'dr',lane:'ln',court:'ct',parkway:'pkwy',highway:'hwy',place:'pl',circle:'cir',terrace:'ter',north:'n',south:'s',east:'e',west:'w',expressway:'expy',freeway:'fwy',turnpike:'tpke',mount:'mt',saint:'st',first:'1',second:'2',third:'3',fourth:'4',fifth:'5',sixth:'6',seventh:'7',eighth:'8',ninth:'9',tenth:'10',eleventh:'11',twelfth:'12',thirteenth:'13',thirteen:'13',one:'1'};
  function address(value){
    let text=normal(String(value||'').split(',')[0].replace(/\b([NSEW])\.\s*([NSEW])\.?/gi,'$1$2'));
    text=text.replace(/\b\d+(?:st|nd|rd|th) floor\b.*$/,'').replace(/\b(?:suite|ste|floor|fl|room|rm|unit|dept|department|building|bldg|tower)\b.*$/,'').trim();
    const words=text.split(/\s+/).map(w=>abbreviations[w]||w.replace(/^(\d+)(?:st|nd|rd|th)$/,'$1'));
    if(/^[nsew]$/.test(words[0]) && /^\d+$/.test(words[1]))[words[0],words[1]]=[words[1],words[0]];
    // Postal suffix directions and prefix directions describe the same street.
    if(/^[nsew]{1,2}$/.test(words.at(-1)) && /^\d+[a-z]?$/.test(words[0]) && !/^[nsew]{1,2}$/.test(words[1]))words.splice(1,0,words.pop());
    return /^\d+[a-z]?\s/.test(words.join(' '))?words.join(' '):'';
  }
  const zip=s=>/^\d{5}/.exec(String(s||''))?.[0]||'';
  const distance=(a,b)=>{
    if(!a||!b)return Infinity;
    const lat=(a.latitude-b.latitude)*111195,lon=(a.longitude-b.longitude)*111195*Math.cos((a.latitude+b.latitude)*Math.PI/360);
    return Math.hypot(lat,lon);
  };
  const quality=s=>(s.identityPreferred?-1000:0)+({reported:0,address:1,street:2,zip:3}[s.location?.method]??4)*100+(s.id.startsWith('SITE_')?0:10);
  const weak=new Set('the at of and hospital hospitals medical center centre health system foundation permanente regional campus inc llc university care community children childrens women womens memorial general saint st county city north south east west'.split(' '));
  function nameTokens(s){
    const city=new Set(normal(s.city).split(' '));
    return [new Set(normal(s.name).split(' ').filter(t=>!weak.has(t)&&!city.has(t)&&t.length>1))];
  }
  function sameName(a,b){
    if(normal(a.name)===normal(b.name))return true;
    return nameTokens(a).some(x=>nameTokens(b).some(y=>{
      const common=[...x].filter(t=>y.has(t));return common.length>0 && common.length===x.size && common.length===y.size;
    }));
  }
  function eventKey(e){
    return JSON.stringify([e.kind,e.date,e.documented,e.title,e.note,e.capacity?.beds,e.capacity?.level,e.capacity?.note]);
  }
  class HospitalInventory extends Map{
    constructor(){super();this.sourceToHospital=new Map();this.sourceToHospitals=new Map();this.matches=[];}
    get(id){return super.get(this.sourceToHospital.get(id)||id);}
    has(id){return super.has(this.sourceToHospital.get(id)||id);}
  }
  function consolidate(input,reviews={}){
    const rows=[];
    // A composite source is attached to each real hospital it names, rather than
    // being displayed as an extra hospital at those same locations.
    for(const s of input.values()){
      const attachment=reviews.attach_to?.[s.id];
      const points=attachment?attachment.hospitals.map(id=>input.get(id)).filter(Boolean).map(target=>({...target.location,matched_name:target.name,matched_address:target.address,matched_city:target.city,matched_zip:target.zip})):s.location?[s.location,...(s.location.additional_locations||[])]:[];
      for(const [i,p] of (points.length?points:[null]).entries()){
        const composite=points.length>1;
        rows.push({...s,id:composite?s.id+'@'+i:s.id,sourceId:s.id,
          name:composite?p.matched_name:s.name,address:composite?p.matched_address:s.address,
          city:composite?p.matched_city:s.city,zip:composite?p.matched_zip:s.zip,
          location:p?{...p,additional_locations:undefined}:undefined,
          names:new Set([s.name,...(s.names||[]),...(composite?[p.matched_name]:[])]),
          sourceHistory:s.sourceHistory||[],sourceNotes:[...(s.identityNotes||[]),...(composite?[s.location.location_note]:[]),...(attachment?[attachment.note]:[])],
          aliases:new Set(s.aliases),records:new Set(s.records),levels:new Set(s.levels),beds:new Set(s.beds)});
      }
    }
    const parents=rows.map((_,i)=>i),edges=[];
    const root=i=>parents[i]===i?i:(parents[i]=root(parents[i]));
    const join=(a,b,basis)=>{const x=root(a),y=root(b);if(x!==y){parents[y]=x;edges.push({left:rows[a].sourceId,right:rows[b].sourceId,basis});}};
    const rowById=new Map(rows.map((s,i)=>[s.id,i]));
    const preferred=new Map();
    for(const review of reviews.merges||[]){
      const ids=review.source_ids.filter(id=>rowById.has(id));
      for(const id of ids.slice(1))join(rowById.get(ids[0]),rowById.get(id),'Reviewed identity: '+review.basis);
      if(review.preferred_source)for(const id of ids)preferred.set(id,review.preferred_source);
    }
    const byAddress=new Map(),byHospitalPoint=new Map(),byNamedCampus=new Map(),nearby=new Map();
    function keyed(index,key,map,basis){
      if(!key)return;if(map.has(key))join(index,map.get(key),basis);else map.set(key,index);
    }
    for(const [i,s] of rows.entries()){
      const st=normal(s.state),street=address(s.address),city=normal(s.city),postal=zip(s.zip)||zip(s.location?.matched_zip)||zip(s.id.split('|').at(-1));
      if(st && street){
        if(city)keyed(i,[st,city,street].join('|'),byAddress,'Same standardized hospital street address and city');
        if(postal)keyed(i,[st,postal,street].join('|'),byAddress,'Same standardized hospital street address and ZIP');
      }
      // A matching full hospital name supplies identity; a ZIP point alone does not.
      if(st && city && postal && normal(s.name))keyed(i,[st,city,postal,normal(s.name)].join('|'),byNamedCampus,'Same full hospital name, city, state and ZIP; source addresses retained in history');
      if(s.location?.method!=='zip'){
        const point=/^https:\/\/services2\.arcgis\.com\/[^/]+\/arcgis\/rest\/services\/US_Hospitals\/FeatureServer\/0\/\d+$/.test(s.location?.source||'')?s.location.source:'';
        keyed(i,point,byHospitalPoint,'Same identified hospital feature in the public hospital layer');
      }
      // Different entrances to one named hospital can have slightly different
      // coordinates. A shared ZIP centroid never establishes hospital identity.
      if(s.location && s.location.method!=='zip'){
        const lat=Math.floor(s.location.latitude/.01),lon=Math.floor(s.location.longitude/.01);
        for(let y=lat-1;y<=lat+1;y++)for(let x=lon-1;x<=lon+1;x++){
          for(const j of nearby.get([st,y,x].join('|'))||[]){
            const other=rows[j];
            if(city!==normal(other.city) || !city || distance(s.location,other.location)>250)continue;
            if(sameName(s,other))join(i,j,'Same hospital name tokens and city, with campus coordinates within 250 metres');
          }
        }
        const key=[st,lat,lon].join('|');if(!nearby.has(key))nearby.set(key,[]);nearby.get(key).push(i);
      }
    }
    const groups=new Map();
    for(const [i,s] of rows.entries()){const key=root(i);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s);}
    const result=new HospitalInventory();result.sourceCount=input.size;result.matches=edges;
    for(const members of groups.values()){
      const selected=members.map(m=>preferred.get(m.id)).find(id=>members.some(m=>m.id===id));
      members.sort((a,b)=>(Number(b.id===selected)-Number(a.id===selected))||quality(a)-quality(b)||a.id.localeCompare(b.id));
      const first=members[0];
      // Composite source IDs are aliases; each of their campuses gets its own ID
      // only when no ordinary hospital record exists at that campus.
      const ordinary=members.find(s=>s.id===s.sourceId);
      const canonical=ordinary?.id || first.id;
      const s={...first,id:canonical,aliases:new Set(),names:new Set(),records:new Set(),levels:new Set(),beds:new Set(),events:[],reviews:[],references:[],sourceHistory:[],sourceNotes:[],sourceIds:new Set(),observations:[],annualRows:[]};
      const events=new Map(),refs=new Map(),histories=new Map(),notes=new Set();
      for(const m of members){
        s.sourceIds.add(m.sourceId);
        for(const key of ['aliases','names','records','levels','beds'])for(const value of m[key]||[])s[key].add(value);
        s.aliases.add([m.name,m.address,m.city,m.state,m.zip].join(' '));
        for(const e of m.events){
          const key=eventKey(e);
          if(!events.has(key))events.set(key,{...e,sourceRecords:new Set()});
          const copy=events.get(key);copy.links=[...new Map([...copy.links,...e.links].map(l=>[l.url,l])).values()];copy.milestones=[...new Map([...copy.milestones,...e.milestones].map(m=>[JSON.stringify(m),m])).values()];if(copy.capacity)copy.capacity={...copy.capacity,sources:[...new Set([...(copy.capacity.sources||[]),...(e.capacity?.sources||[])])]};if(e.record)copy.sourceRecords.add(e.record);
          for(const record of e.sourceRecords||[])copy.sourceRecords.add(record);
        }
        s.reviews.push(...m.reviews);s.observations.push(...m.observations||[]);s.annualRows.push(...m.annualRows||[]);
        for(const r of m.references)if(!refs.has(r.url))refs.set(r.url,r);
        for(const h of m.sourceHistory)histories.set(JSON.stringify(h),h);
        for(const note of [...m.sourceNotes,m.location?.location_note,m.location?.correction_note].filter(Boolean))notes.add(note);
        if(m.location?.source && !refs.has(m.location.source))refs.set(m.location.source,{url:m.location.source,label:'Location source · '+m.name});
        for(const url of reviews.attach_to?.[m.sourceId]?.sources||[])if(!refs.has(url))refs.set(url,{url,label:'Reporting scope evidence'});
        if(m.location?.identity_source && !refs.has(m.location.identity_source))refs.set(m.location.identity_source,{url:m.location.identity_source,label:'Hospital / address evidence · '+m.name});
      }
      for(const review of reviews.merges||[]){
        if(!review.source_ids.some(id=>members.some(m=>m.id===id)))continue;
        notes.add(review.basis);
        for(const url of review.sources||[])if(!refs.has(url))refs.set(url,{url,label:'Hospital identity review'});
      }
      s.references=[...refs.values()];s.events=[...events.values()].sort((a,b)=>b.date.localeCompare(a.date)||Number(b.documented)-Number(a.documented));
      s.displayObservations=NICUSourceEvidence.deduplicate(s.observations);
      s.sourceHistory=[...histories.values()];s.sourceNotes=[...notes];
      s.primary=s.events.find(e=>e.documented)||s.events[0];s.kind=s.primary?.kind||'inventory';s.survey=Boolean(s.primary&&!s.primary.documented);
      s.search=normal([s.name,s.address,s.city,s.state,s.zip,s.county,...s.aliases,...s.names].join(' '));
      result.set(canonical,s);
      for(const m of members){
        if(!result.sourceToHospital.has(m.sourceId))result.sourceToHospital.set(m.sourceId,canonical);
        if(!result.sourceToHospitals.has(m.sourceId))result.sourceToHospitals.set(m.sourceId,[]);
        const aliases=result.sourceToHospitals.get(m.sourceId);if(!aliases.includes(canonical))aliases.push(canonical);
        result.sourceToHospital.set(m.id,canonical);
        for(const record of m.records){
          if(!result.sourceToHospital.has(record))result.sourceToHospital.set(record,canonical);
          if(!result.sourceToHospitals.has(record))result.sourceToHospitals.set(record,[]);
          if(!result.sourceToHospitals.get(record).includes(canonical))result.sourceToHospitals.get(record).push(canonical);
        }
      }
    }
    return result;
  }
  return {consolidate,address,normal,distance};
})();
