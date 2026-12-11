'use strict';
(() => {
  const colors = {inventory:'#a7cdb5',nursery:'#ffffff',opening:'#087b42',closure:'#c72f3d',capacity:'#e58b1c'};
  const labels = {inventory:'No recorded event',nursery:'Level I nursery only',opening:'Opening',closure:'Closure',capacity:'Capacity change'};
  const surveyURL = 'https://www.ahadata.com/aha-annual-survey-database';
  const normal = s => NICUHospitalIdentity.normal(s);
  const urlOK = s => {try{return ['https:','http:'].includes(new URL(s).protocol);}catch{return false;}};
  const levelOK = s => /^(2|3|4|II(?:-?[ABCE]|\+)?|III[A-C]?|IV|3S|Intermediate|Community|Regional)$/i.test(String(s||'').trim());
  const category = s => /closure|interruption|admissions suspended|transfer out/i.test(s) ? 'closure' :
    /capacity|expansion|expanded|replacement unit|level change|level [iv0-9]+ (?:suspension|designation)|state recognition of level/i.test(s) ? 'capacity' :
    /opening|opened|resumption|reopening|transfer into|patient return/i.test(s) ? 'opening' : '';
  // These are proposals, unrelated service changes or unreviewed claims, not NICU events.
  const excluded = /announcement|under review|proposed|scheduled|obstetric|hospital reopening|campus opening|announced effective/i;
  const asOf='2026-12-11';
  function period(date){
    const value=String(date||'');if(!/^\d{4}(?:-\d{2})?(?:-\d{2})?$/.test(value))return null;
    const start=value.length===4?value+'-01-01':value.length===7?value+'-01':value;
    const end=value.length===4?value+'-12-31':value.length===7?new Date(Date.UTC(Number(value.slice(0,4)),Number(value.slice(5,7)),0)).toISOString().slice(0,10):value;
    return {start,end};
  }
  function studyAccessAt(site,when){
    const day=period(when)?.end;
    const month=site.monthPrecisionTransition;
    if(month && day?.startsWith(month.month) && day < period(month.month).end){
      return {date:month.month,end:month.month,note:month.note,citation:month.citation,uncertain:true};
    }
    const cutoff=site.yearPrecisionClosure || site.yearPrecisionOpening;
    if(cutoff && day?.slice(0,4)===cutoff.year){
      const atYearEnd=day===cutoff.year+'-12-31';
      return {date:cutoff.year+'-12-31',end:cutoff.year+'-12-31',note:cutoff.note,citation:cutoff.citation,excluded:atYearEnd && !cutoff.level,level:atYearEnd ? cutoff.level : undefined,uncertain:!atYearEnd};
    }
    return (site.studyAccess||[]).find(r=>(r.reviewedInterval||r.date.length!==4||String(when).length===4)&&period(r.date)?.start<=day&&day<=period(r.end)?.end);
  }
  function statusAt(site,when=asOf){
    const until=period(when)?.end||asOf;
    const last=(site.studyAccess||[]).at(-1);
    const access=studyAccessAt(site,when) || (last?.uncertain && until>last.end && !(site.events||[]).some(e=>e.documented && period(e.date)?.end>last.end && period(e.date)?.end<=until) ? last : null);
    if(access?.nurseryReference || (site.markerKind==='nursery' && access && !access.excluded && !access.uncertain))return {state:'nursery',label:'Level I nursery',note:access.note};
    if(access?.excluded && site.markerKind==='nursery')return {state:'unavailable',label:'No eligible nursery in this interval',note:access.note};
    if(access?.uncertain)return {state:'unknown',label:'Operating status unresolved',note:access.note};
    const events=[...(site.events||[]),...(site.operatingEvents||[])].filter(e=>e.documented&&['opening','closure'].includes(e.kind)&&period(e.date)?.end<=until&&e.links?.some(l=>urlOK(l.url)));
    const openings=events.filter(e=>e.kind==='opening');
    // A survey opening, directory listing, capacity change or silent year cannot
    // end a closure. A partial date must establish that reopening came later.
    const transfer=e=>/transfer|relocation/i.test([e.title,e.note,...(e.milestones||[]).flatMap(m=>[m[1],m[2]])].join(' '));
    const reopened=(closed,open)=>period(open.date).start>period(closed.date).end ||
      (open.date===closed.date && ((open.date.length===10&&open.links.some(a=>closed.links.some(b=>a.url===b.url)))||/reopen|resumption/i.test(open.title))) ||
      (transfer(closed)&&transfer(open)&&period(open.date).start<=period(closed.date).end&&period(open.date).end>=period(closed.date).start&&open.links.some(a=>closed.links.some(b=>a.url===b.url)));
    const pending=events.filter(e=>e.kind==='closure'&&!openings.some(o=>reopened(e,o))).sort((a,b)=>b.date.localeCompare(a.date));
    if(pending.length){
      const event=pending[0],admissions=/admissions suspended/i.test(event.title);
      return {state:admissions?'admissions_suspended':'closed',label:admissions?'Admissions suspended':'Closed',event,
        note:admissions?'New admissions remain suspended in the documented record; care for existing patients may continue.':'Closure carried forward; no subsequent NICU reopening is documented in the linked event record.'};
    }
    const event=openings.sort((a,b)=>b.date.localeCompare(a.date))[0];
    return event?{state:'open',label:events.some(e=>e.kind==='closure')?'Reopened / service resumed':'Opening documented',event,note:'Based on the documented NICU opening, resumption or receiving-campus transfer; this does not independently verify operation on every later day.'}:
      {state:'unknown',label:'Operating status unverified',note:'No documented NICU opening or closure establishes operating status for this date.'};
  }
  function levelAt(site,when=asOf){
    const until=period(when)?.end||asOf;
    const eligiblePanelLevel=m=>m[0]==='level'&&!/utilization|children’s hospital|replacement campus|affiliated|authorization|listed perinatal designation/i.test(m[1]);
    let rows=(site.observations||[]).filter(r=>['Care level','Newborn nursery level'].includes(r.measure)&&(r.start==='Undated'||period(r.start)?.start<=until));
    for(const year of site.annualRows||[])for(const [i,group] of year.groups.entries())for(const [field,value,basis,urls] of group){
      const date=/observed\s+(\d{4}(?:-\d{2})?(?:-\d{2})?)/i.exec(basis)?.[1];
      if(field==='level'&&date&&period(date)?.start<=until)rows.push({value,start:date,source:['NICU Data','Neonatology Solutions','Other public sources'][i],basis,urls});
    }
    const dated=rows.filter(r=>period(r.start));
    if(dated.length){const last=dated.map(r=>r.start).sort().at(-1);rows=dated.filter(r=>r.start===last);}
    // A documented numeric confirmation can replace an earlier category-only
    // summary from that same source; both observations remain in source history.
    const confirmations=rows.filter(r=>r.summaryReplacesValue);
    rows=rows.filter(r=>!confirmations.some(c=>c!==r&&c.source===r.source&&c.summaryReplacesValue===r.value));
    if(!rows.length){
      const years=(site.annualRows||[]).filter(r=>r.year<=Number(until.slice(0,4))).sort((a,b)=>b.year-a.year);
      const year=years.find(r=>r.groups.some(g=>g.some(eligiblePanelLevel)))?.year;
      rows=years.filter(r=>r.year===year).flatMap(r=>r.groups.flatMap((g,i)=>g.filter(eligiblePanelLevel).map(([,value,basis,urls])=>({value,start:String(r.year),source:['NICU Data','Neonatology Solutions','Other public sources'][i],basis,urls,panel:true}))));
    }
    if(!rows.length && until==='2024-12-31'){
      rows=(site.aha2024||[]).filter(r=>r.attributable&&r.level).map(r=>({value:r.level,start:'2024',source:'AHA FY2024 reporting hospital',urls:[surveyURL]}));
    }
    const values=[...new Set(rows.map(r=>{
      const v=String(r.value).replace(/^level\s*/i,'').trim(),romans={'2':'II','3':'III','4':'IV'};
      return /^(?:[IVX]+-?[ABCE]?|II\+|[1-4])$/i.test(v)?'Level '+(romans[v]||v.toUpperCase()):v;
    }))];
    const date=rows[0]?.start||'',qualifier=rows.some(r=>r.panel)?'panel estimate; see source basis':rows.some(r=>r.source==='Campus evidence review')?'dated campus evidence':/snapshot|directory/i.test(rows.map(r=>r.basis+' '+r.source).join(' '))?'source snapshot':'source-reported';
    return {known:values.length>0,nurseryOnly:rows.length>0&&rows.every(r=>r.measure==='Newborn nursery level'),values,date,qualifier,rows,urls:[...new Set(rows.flatMap(r=>r.urls||[]))],
      text:values.length?values.join(' / ')+(values.length>1?' (sources differ)':'')+' · '+date+' · '+qualifier:'Unknown · no linked public level measurement'};
  }
  function unpack(payload){
    const data = {...payload.map};
    for(const [name,[columns,values,rows]] of Object.entries(payload.tables))
      data[name] = rows.map(row => Object.fromEntries(columns.map((key,i) => [key,values[i][row[i]]])));
    return data;
  }
  function prepare(data,annual,extraLocations={},capacityDetails={},combine=true,identityReviews=globalThis.NICUHospitalReviews||{}){
    const sites = new Map(), catalogue = data.map_campuses;
    const canonical = id => identityReviews.site_assignments?.[id] || catalogue[id]?.campus_id || id;
    const directory = new Map(data.facility_directory.map(r=>[r.site_id,r]));
    const eligible = new Set(Object.keys(data.map_overview_evidence).map(canonical));
    for(const r of [...data.ca_tx_facility_month_evidence,...data.additional_states_facility_month_evidence]){
      if([r.level,r.clinical_level_in_month].some(levelOK) && (r.source_url || r.clinical_url))eligible.add(canonical(r.site_id || [r.state,r.roster_key || r.hospital_name].join('|')));
    }
    // A verified closure keeps a historical directory campus eligible even when
    // its dated state filing is administrative and its clinical date is year-only.
    for(const review of data.closure_reviews || []){
      if(review.decision==='Verified' && review.site_id && urlOK(review.source_url_1))eligible.add(canonical(review.site_id));
    }
    for(const r of data.dated_service_events){
      if(r.site_id && category(r.kind) && !excluded.test(r.kind) && urlOK(r.source_url_1))eligible.add(canonical(r.site_id));
    }
    function createSite(id,r){
      const c = catalogue[id], anchor = c?.point_site_id || id;
      const base = directory.get(id) || r;
      const name = c?.campus_name || base.hospital_name || r.name || id;
      return {id,name,state:base.state || r.state || '',
        address:base.street_address || r.address || '',city:base.city || r.city || '',zip:base.zip_code || r.zip || '',
        county:base.county || r.county || '',location:data.map_geography.locations[anchor] || annual?.points[id],
        names:new Set([name]),sourceHistory:[],observations:[],annualRows:[],aliases:new Set(),events:[],reviews:[],references:[],levels:new Set(),beds:new Set(),records:new Set()};
    }
    function ensure(id,r={}){
      if(!sites.has(id))sites.set(id,createSite(id,r));
      return sites.get(id);
    }
    const reference = (site,url,label) => {if(urlOK(url) && !site.references.some(r=>r.url===url))site.references.push({url,label});};
    for(const r of data.facility_directory){
      const id=canonical(r.site_id);if(!eligible.has(id))continue;
      const s=ensure(id,r);s.names.add(r.hospital_name);s.sourceHistory.push({name:r.hospital_name,address:r.street_address,city:r.city,state:r.state,zip:r.zip_code,date:r.directory_observed_date,source:'Directory',record:r.site_id});s.records.add(r.site_id);s.aliases.add([r.hospital_name,r.street_address,r.city,r.zip_code].join(' '));
      reference(s,r.directory_url,'Directory record');
      if(r.directory_level_snapshot)s.levels.add('Level '+r.directory_level_snapshot+(r.directory_observed_date?' · '+r.directory_observed_date:' · directory snapshot'));
      if(r.directory_beds_snapshot)s.beds.add(r.directory_beds_snapshot+' beds'+(r.directory_observed_date?' · '+r.directory_observed_date:' · directory snapshot'));
    }
    // Historical NICUs outside the current directory retain their source identity.
    for(const r of [...data.ca_tx_facility_month_evidence,...data.additional_states_facility_month_evidence]){
      const id=canonical(r.site_id || [r.state,r.roster_key || r.hospital_name].join('|'));
      if(eligible.has(id)){
        const s=ensure(id,r);
        reference(s,r.clinical_url,'Dated hospital evidence');reference(s,r.source_url,'Historical roster');
        reference(s,r.beds_url,'Capacity source');
      }
    }
    for(const h of annual?.hospitals || []){
      const latest=h.years.at(-1),[name,state,address,zip,county,city]=annual.locations[latest[0]];
      const id=identityReviews.annual_assignments?.[h.id] || (h.campus?canonical(h.campus):'annual-'+h.id),reported=identityReviews.npi_address_corrections?.[id],s=ensure(id,{name,state,address:reported?.reporting_street||address,zip:reported?.reporting_zip||zip,county,city});
      s.records.add(h.id);
      for(const [i,row] of h.years.entries()){
        const [loc,event,basis,direction,date,precision,signals,milestones,urls,note]=row;
        s.aliases.add(annual.locations[loc].join(' '));s.names.add(annual.locations[loc][0]);
        const [name,state,address,zip,county,city]=annual.locations[loc];
        s.sourceHistory.push({name,state,address,zip,city,year:annual.start+i,source:'Hospital-year panel',record:h.id});
        const review=row[14];
        if(review || basis==='Reviewed AHA signal')s.reviews.push({year:annual.start+i,name:annual.locations[loc][0],review,note,urls,record:h.id});
        for(const [when,title,explanation,sources,group] of milestones){
          if(group!=='Closure observed by date' || !sources.some(urlOK))continue;
          s.events.push({kind:'closure',title,date:when,bound:true,documented:true,precision:'Last known open and first known closed records bound the closure date',
            note:explanation,links:sources.filter(urlOK).map(url=>({url,label:new URL(url).hostname})),milestones:[],record:h.id,origin:'annual',year:annual.start+i});
        }
        const kind=category(event),documented=basis.startsWith('Documented');
        if(!kind || (!documented && basis!=='AHA inference'))continue;
        s.events.push({kind,title:event+(direction?' · '+direction:''),date:date || String(annual.start+i),
          documented,bound:documented&&kind==='capacity'&&/^Documented by /i.test(precision),precision:precision || 'Survey year only',note:note || '',
          links:[...new Set([...urls,...milestones.flatMap(m=>m[3])])].filter(urlOK).map(url=>({url,label:new URL(url).hostname.replace(/^www\./,'')})),
          milestones:milestones.map(m=>m.map(value=>Array.isArray(value)?[...value]:value)),record:h.id,origin:'annual',year:annual.start+i});
        if(documented && kind==='closure'){
          for(const [when,title,explanation,sources,group] of milestones){
            if(!(group==='Opening' || (when>date && /^(resumption|reopening)/i.test(title))) || !sources.some(urlOK))continue;
            s.events.push({kind:'opening',title,date:when,documented:true,precision:when.length===7?'Documented month':when.length===4?'Documented year':'Documented day',
              note:explanation,links:sources.filter(urlOK).map(url=>({url,label:new URL(url).hostname})),milestones:[],record:h.id,origin:'annual',year:annual.start+i});
          }
        }
        if(!documented)s.events.at(-1).links=[{url:surveyURL,label:'AHA survey'}];
      }
      if(!(identityReviews.non_aha_annual_records||[]).includes(h.id))reference(s,surveyURL,'AHA survey');
    }
    const seen=new Set();
    for(const r of [...data.dated_service_events,...data.service_history_events]){
      const kind=category(r.kind);if(!kind || excluded.test(r.kind) || !r.site_id || !urlOK(r.source_url_1))continue;
      const id=canonical(r.site_id),s=ensure(id,r),key=[id,r.date,r.kind,r.statement].join('|');
      if(seen.has(key))continue;seen.add(key);
      const links=[1,2,3].filter(i=>urlOK(r['source_url_'+i])).map(i=>({url:r['source_url_'+i],label:r['source_label_'+i] || 'Source '+i}));
      // Annual reviews refine older dates. Attach the older source to that review.
      const reviewed=s.events.find(e=>e.documented && e.kind===kind && (e.year===Number(r.date.slice(0,4)) || links.some(l=>e.links.some(x=>x.url===l.url))));
      if(reviewed){
        for(const l of links)if(!reviewed.links.some(x=>x.url===l.url))reviewed.links.push(l);
        const milestone=[r.date,r.kind,r.statement,links.map(l=>l.url)];
        if(!reviewed.milestones.some(m=>m[0]===r.date && m[2]===r.statement))reviewed.milestones.push(milestone);
      }else s.events.push({kind,title:r.kind,date:r.date,documented:true,
        precision:/documented by/i.test(r.kind)?'Documented by this date; effective date unresolved':r.date.length===4?'Year precision':r.date.length===7?'Month precision':'Source date',
        note:r.statement,links,milestones:[],origin:'ledger',sourceSite:r.site_id});
    }
    for(const r of data.hospital_source_links){
      const s=sites.get(canonical(r.site_id));if(s)reference(s,r.url,r.label || r.kind || 'Hospital source');
    }
    for(const [id,s] of sites){
      for(const event of s.events){
        if(event.kind!=='capacity')continue;
        event.capacity=capacityDetails.annual?.[event.record+'|'+event.year] || capacityDetails.ledger?.[[event.sourceSite,event.date,event.title].join('|')] || {
          beds:event.documented?'Before/after bed counts not reported in the linked event evidence.':'Before/after bed counts are not provided with this public survey signal.',
          level:event.documented?'A care-level change is not established by the linked event summary.':'A care-level change is not established by this survey signal.'
        };
      }
      s.location ||= extraLocations[id];
      if(extraLocations[id]?.reviewed_on){
        const p=extraLocations[id];
        s.originalLocation=[s.address,s.city,s.state,s.zip].filter(Boolean).join(', ');
        s.state=p.state || s.state;s.city=p.matched_city || s.city;
        s.address=p.matched_address || s.address;s.zip=p.matched_zip || s.zip;
      }
      if(!s.state && s.location?.state)s.state=s.location.state;
      for(const r of data.map_overview_evidence[id]?.sources || [])reference(s,r.url,r.basis);
      s.events.sort((a,b)=>b.date.localeCompare(a.date) || Number(b.documented)-Number(a.documented));
      const primary=s.events.find(e=>e.documented) || s.events[0];
      s.kind=primary?.kind || 'inventory';s.survey=Boolean(primary && !primary.documented);s.primary=primary;
      s.search=normal([s.name,s.address,s.city,s.state,s.zip,s.county,...s.aliases,...(s.location?.additional_locations || []).flatMap(p=>[p.matched_name,p.matched_city,p.matched_address,p.matched_zip])].join(' '));
      if(s.location && (!Number.isFinite(s.location.latitude) || !Number.isFinite(s.location.longitude)))s.location=undefined;
    }
    NICUSourceEvidence.attach(data,annual,sites,canonical,identityReviews);
    for(const [id,profile] of Object.entries(identityReviews.profiles||{})){
      const s=sites.get(id);if(!s)continue;
      reference(s,s.location?.source,'Original location reference');reference(s,s.location?.identity_source,'Original hospital / address evidence');
      s.names.add(s.name);s.aliases.add([s.name,s.address,s.city,s.state,s.zip].join(' '));
      s.originalLocation||=[s.address,s.city,s.state,s.zip].filter(Boolean).join(', ');
      for(const field of ['name','state','city','address','zip','location'])if(profile[field])s[field]=profile[field];
      s.identityNotes=profile.note?[profile.note]:[];s.identityPreferred=true;
      for(const url of profile.sources||[])reference(s,url,'Reviewed hospital identity');
      s.search=normal([s.name,s.address,s.city,s.state,s.zip,...s.aliases].join(' '));
    }
    if(!combine)return sites;
    // Apply reviewed eligibility before identity consolidation so excluded source IDs
    // cannot reappear as dots through aliases. Original payloads remain archived.
    const excludedIds=new Set(identityReviews.eligibility_exclusions||[]);
    for(const id of excludedIds)sites.delete(id);
    const result=NICUHospitalIdentity.consolidate(sites,identityReviews);
    for(const r of data.reviewed_service_closures||[]){
      const s=result.get(r.hospital_id);if(!s)throw new Error('Reviewed closure has no existing hospital: '+r.hospital_id);
      const links=[1,2,3,4].map(i=>r['source_url_'+i]).filter(urlOK).map(url=>({url,label:'Hospital-specific closure evidence'}));
      if(!period(r.date)||!links.length)throw new Error('Reviewed closure lacks date or sources');
      const existing = s.events.find(e => e.documented && e.kind === 'closure' && e.date === r.date &&
        links.some(link => e.links.some(source => source.url === link.url)));
      if (existing) {
        for (const link of links) {
          if (!existing.links.some(source => source.url === link.url)) existing.links.push(link);
        }
        continue;
      }
      s.events.push({kind:'closure',date:r.date,title:r.title,precision:r.precision,note:r.note,documented:true,links,milestones:[],origin:'timeline_review',year:Number(r.date.slice(0,4))});
      s.events.sort((a,b)=>b.date.localeCompare(a.date)||Number(b.documented)-Number(a.documented));
    }
    // Apply the evidence review to canonical profiles so aliases cannot reappear as markers.
    for(const id of identityReviews.nicu_evidence_exclusions || []) result.delete(id);
    const archivedNurseries=data.archived_nursery_campuses || {};
    for(const [id,review] of Object.entries(archivedNurseries)){
      // Excluded locations return only when the review supports a Level I nursery.
      if(review.levelConflict){result.delete(id);continue;}
      if(result.has(id))continue;
      // Restore a public nursery profile while leaving all excluded annual records archived.
      const s=createSite(id,review);
      s.location ||= extraLocations[id];
      s.search=normal([s.name,s.address,s.city,s.state,s.zip].join(' '));
      for(const item of review.evidence)reference(s,item.url,item.source);
      result.set(id,s);
    }
    const recordOwners=new Map();
    for(const site of result.values())for(const record of site.records)recordOwners.set(record,(recordOwners.get(record)||0)+1);
    const nurseryOnly = new Set(data.nursery_only_campuses || []);
    for(const s of result.values()){
      const archive=archivedNurseries[s.id];
      s.monthPrecisionTransition=data.month_precision_transitions?.[s.id];
      s.yearPrecisionOpening=data.year_precision_openings?.[s.id];
      s.yearPrecisionClosure=data.year_precision_closures?.[s.id];
      const scoped = data.campus_only_other_evidence || {};
      const belongs = id => !scoped[id] || scoped[id]===s.id;
      s.annualRows = s.annualRows.map(row => belongs(row.record) ? row : {...row,groups:[row.groups[0],row.groups[1],[]],panelSummary:null});
      s.observations = s.observations.filter(o=>belongs(o.scopeRecord)||o.source!=='Campus source observation');
      s.aha2024=[];
      for(const row of s.annualRows){
        if(row.year!==2024)continue;
        const response=annual?.private_aha_2024?.[row.record];
        if(!response)continue;
        const [level,staffing]=response;
        const attributable=belongs(row.record)&&recordOwners.get(row.record)===1&&!s.sourceNotes?.some(n=>/system-level values|not allocated to either campus/i.test(n));
        const label=['','I','II','III','IV'][level]||'';
        row.aha2024={level:label,staffing,name:row.name,attributable};
        s.aha2024.push(row.aha2024);
      }
      s.displayObservations=NICUSourceEvidence.deduplicate(s.observations);
      s.studyAccess=[...new Map([...s.records].filter(belongs).flatMap(id=>data.study_access_periods?.[id]||[]).map(row=>[JSON.stringify(row),row])).values()].sort((a,b)=>a.date.localeCompare(b.date));
      if(archive?.periodRecord)s.studyAccess=data.study_access_periods?.[archive.periodRecord]||[];
      else if(archive)s.studyAccess=[{date:'2011',end:'2024',nurseryReference:true,excluded:false,note:archive.note,citation:[...new Set(archive.evidence.map(e=>e.url))].join(' | ')}];
      s.levelReview=data.campus_level_queue?.[s.id];
      s.operatingEvents=(identityReviews.operating_events?.[s.id]||[]).map(e=>({...e,documented:true,links:e.sources.map(url=>({url,label:'Operating-status evidence'}))}));
      s.texasRosterEvidence=data.texas_roster_evidence?.[s.id]||[];
      s.nurseryTimelineReview=archive || data.nursery_timeline_reviews?.[s.id];
      for(const evidence of s.nurseryTimelineReview?.evidence||[]){
        for(const [measure,value] of [[evidence.measure,evidence.level],['Beds',evidence.beds]]){
          if(!measure||!value||s.observations.some(r=>r.start===evidence.date&&r.measure===measure&&r.value===value&&r.urls.includes(evidence.url)))continue;
          s.observations.push({record:s.id,name:s.name,source:evidence.source,start:evidence.date,end:evidence.date,measure,value,definition:'',basis:evidence.note,urls:[evidence.url]});
        }
      }
      s.texasTimelineReview=data.texas_timeline_reviews?.[s.id];
      const designationEvents=data.texas_designation_events?.[s.id]||[];
      if(designationEvents.length){
        for(const entry of designationEvents){
          const duplicate=s.events.findIndex(e=>e.documented&&e.kind===entry.kind&&e.date===entry.date&&e.precision===entry.precision);
          const event={kind:entry.kind,date:entry.date,bound:entry.bound,title:entry.title,precision:entry.precision,documented:true,note:entry.note,links:entry.links,milestones:[],year:Number(entry.date.slice(0,4)),origin:'texas_timeline',capacity:entry.capacity};
          if(duplicate>=0)s.events.splice(duplicate,1,event);
          else s.events.push(event);
        }
        s.events.sort((a,b)=>b.date.localeCompare(a.date)||Number(b.documented)-Number(a.documented));
        s.primary=s.events.find(e=>e.documented)||s.events[0];
      }
      s.operating=statusAt(s);s.reportedLevel=levelAt(s);
      if(s.operating.state==='closed'||s.operating.state==='admissions_suspended')s.primary=s.operating.event;
      else if(s.operating.state==='open'&&s.primary?.kind==='closure')s.primary=s.operating.event;
      s.kind=s.primary?.kind||'inventory';s.survey=Boolean(s.primary&&!s.primary.documented);
      s.markerKind=s.survey?'inventory':s.kind;
      if(archive||nurseryOnly.has(s.id)){
        s.markerKind='nursery';
        s.levelReview=undefined;
        s.operating={state:'nursery',label:'Level I nursery reference',note:'Shown for Level I care during the intervals documented in this profile. The profile retains the dates and scope of the nursery evidence.'};
      }
    }
    for(const h of annual?.hospitals||[]){
      const target=identityReviews.annual_assignments?.[h.id]||(h.campus?canonical(h.campus):'annual-'+h.id),hospital=result.get(target);
      if(hospital){result.sourceToHospital.set('annual-'+h.id,hospital.id);result.sourceToHospitals.set('annual-'+h.id,[...new Set([...(result.sourceToHospitals.get('annual-'+h.id)||[]),hospital.id])]);}
    }
    // The linkage review is keyed to physical campuses after address consolidation.
    for(const [id, review] of Object.entries(identityReviews.duplicate_location_review || {})){
      const site=result.get(id);
      if(!site)continue;
      site.identityNotes=[...new Set([...(site.identityNotes||[]), ...review.notes])];
      for(const url of review.sources)reference(site,url,'Campus identity evidence');
    }
    for (const [siteId, link] of Object.entries(identityReviews.npi_campus_links || {})) {
      const site=result.get(siteId);
      if (!site) continue;
      site.npiLink=link;
      const position=identityReviews.npi_address_corrections?.[siteId];
      if(position){
        site.location={...site.location,...position,matched_city:position.matched_city||site.city};
        site.address=position.matched_address;site.zip=position.matched_zip;site.city=position.matched_city||site.city;
        site.search+=' '+normal([site.address,site.zip].join(' '));
      }
      site.search+=' '+normal([link.campus_id,link.npi_hospital_id].join(' '));
    }
    for (const [id, review] of Object.entries(identityReviews.verified_campus_locations || {})) {
      const site=result.get(id);
      if(!site)continue;
      if(review.note)site.sourceNotes=[...new Set([...(site.sourceNotes||[]),review.note])];
      for(const url of review.sources)reference(site,url,'Campus coordinate evidence');
      if(!review.location){
        site.location=undefined;
        continue;
      }
      site.originalLocation||=[site.address,site.city,site.state,site.zip].filter(Boolean).join(', ');
      reference(site,site.location?.source,'Previous location reference');
      site.location=review.location;
      site.name=review.name||site.name;
      site.address=site.location.matched_address;
      site.city=site.location.matched_city;
      site.zip=site.location.matched_zip;
      site.search+=' '+normal([site.name,site.address,site.city,site.zip].join(' '));
    }
    return result;
  }
  function matchesLevel(site,levels){
    if(site.markerKind==='nursery')return levels.includes(1);
    const history=(site.observations||[]).filter(r=>['Care level','Newborn nursery level'].includes(r.measure)).map(r=>r.value);
    const values=[...(site.reportedLevel?.values||[]),...history,...(site.aha2024||[]).filter(r=>r.attributable).map(r=>r.level),...(site.studyAccess||[]).filter(row=>!row.excluded&&!row.uncertain).map(row=>row.level)];
    return values.some(value=>String(value).split('/').some(part=>{
      if (/^3S$/i.test(part.trim())) return levels.includes(3);
      const match=/^(?:Level\s+)?(IV|III|II|I|[1-4])(?:-?[ABCE]|\+)?(?:\s*\([^)]*\))?$/i.exec(part.trim());
      return match && levels.includes({I:1,II:2,III:3,IV:4}[match[1].toUpperCase()] || Number(match[1]));
    }));
  }
  function filter(sites,state='',query='',levels=[]){
    const npiReview=query.trim().toLowerCase()==='npi review';
    const batch=query.trim().toLowerCase()==='campus review 207';
    const pending=query.trim().toLowerCase()==='pending campus candidates';
    const terms=normal(npiReview||batch||pending?'':query).trim().split(/\s+/).filter(Boolean);
    return [...sites.values()].filter(s=>(!pending || ['Address unresolved','Dated evidence unresolved','Competing locations'].includes(s.npiLink?.link_review)) && (!batch || s.npiLink?.link_review) && (!npiReview || s.npiLink?.decision==='Review') && (!state || s.state===state) &&
      terms.every(t=>s.search.split(/\s+/).some(word=>word.startsWith(t))) &&
      (!levels.length || matchesLevel(s,levels)))
      .sort((a,b)=>a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  }
  globalThis.NICUInventory={prepare,unpack,filter,colors,labels,statusAt,levelAt,studyAccessAt,period,asOf};
  if(typeof document==='undefined')return;
  const el=id=>document.getElementById(id);
  if(new URLSearchParams(location.search).get('npi')==='review')el('search').value='NPI review';
  if(new URLSearchParams(location.search).get('npi')==='207')el('search').value='Campus review 207';
  if(new URLSearchParams(location.search).get('npi')==='207pending')el('search').value='Pending campus candidates';
  const release=document.currentScript?.src?new URL(document.currentScript.src).searchParams.get('v'):'';
  const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
  const link=(parent,r)=>{if(!urlOK(r.url))return;const a=node('a',r.label);a.href=r.url;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);};
  const dot=kind=>node('i',undefined,'dot '+kind);
  const number=n=>n.toLocaleString('en-US');
  async function read(url){if(globalThis.NICUOfflineRead)return globalThis.NICUOfflineRead(url);const response=await fetch(url+(release?'?v='+encodeURIComponent(release):''));if(!response.ok)throw Error(url+' · '+response.status);return response.json();}
  async function start(){
    // Do not quietly present a partial inventory if an input fails.
    const [payload,annual,extraLocations,capacityDetails,identityReviews]=await Promise.all([read('campuses.json'),read('annual.json'),read('inventory-locations.json'),read('capacity-details.json'),read('hospital-identities.json')]);
    globalThis.NICUHospitalReviews=identityReviews;
    const data=unpack(payload),sites=prepare(data,annual,extraLocations,capacityDetails);
    globalThis.NICUInventory.sites=sites;
    const states=new Map(Object.entries(data.map_geography.states).map(([key,value])=>[key,value.name]));
    const territories={PR:'Puerto Rico',AS:'American Samoa',MP:'Northern Mariana Islands',VI:'U.S. Virgin Islands',GU:'Guam'};
    for(const s of sites.values())if(s.state && !states.has(s.state))states.set(s.state,territories[s.state] || s.state);
    for(const [value,label] of [...states].sort((a,b)=>a[1].localeCompare(b[1])))el('state').add(new Option(label,value));
    const map=L.map('map',{minZoom:2,maxZoom:19,zoomSnap:.25,preferCanvas:true,scrollWheelZoom:true,touchZoom:true,zoomAnimation:false,fadeAnimation:false});
    globalThis.NICUInventory.map=map;
    const usBounds=[[24.4,-125.2],[49.7,-66.6]],markers=L.layerGroup().addTo(map);
    map.fitBounds(usBounds,{animate:false});
    // Keep the offline state fills below the street-map tiles at every zoom.
    map.createPane('stateBackground').style.zIndex=150;
    map.getPane('stateBackground').style.pointerEvents='none';
    for(const state of Object.values(data.map_geography.states))L.geoJSON(state.geometry,{pane:'stateBackground',interactive:false,style:{color:'#9eb6a9',weight:1,fillColor:'#e4ede7',fillOpacity:1}}).addTo(map);
    const streetZoom=12,tiles=L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}',{minZoom:0,maxNativeZoom:19,maxZoom:19,attribution:'<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS</a>'});
    const localRoads=L.layerGroup().addTo(map);let roadData,roadRequest,tilesUnavailable=false;
    function drawFallbackRoads(){
      localRoads.clearLayers();if(!tilesUnavailable || map.getZoom()<14)return;
      if(!roadData){
        roadRequest ||= read('streets.json').then(value=>{roadData=value;drawFallbackRoads();}).catch(()=>{roadRequest=null;});return;
      }
      const b=map.getBounds();
      for(const [kind,name,paths] of roadData.roads){
        for(const path of paths){
          if(!path.some(([lon,lat])=>b.contains([lat,lon])))continue;
          const line=L.polyline(path.map(([lon,lat])=>[lat,lon]),{interactive:false,color:kind===2?'#a3afa9':'#c49a61',weight:kind===2?2:3}).addTo(localRoads);
          if(name)line.bindTooltip(node('span',name));
        }
      }
    }
    tiles.on('tileerror',()=>{if(map.getZoom()<streetZoom)return;tilesUnavailable=true;el('map-help').hidden=false;drawFallbackRoads();});
    tiles.on('tileload',()=>{tilesUnavailable=false;el('map-help').hidden=true;localRoads.clearLayers();});
    function syncBasemap(){
      if(map.getZoom()>=streetZoom){if(!map.hasLayer(tiles))tiles.addTo(map);}
      else{if(map.hasLayer(tiles))map.removeLayer(tiles);tilesUnavailable=false;localRoads.clearLayers();el('map-help').hidden=true;}
    }
    map.on('zoomend',syncBasemap);syncBasemap();
    map.on('moveend',drawFallbackRoads);
    map.attributionControl.setPrefix(false);map.attributionControl.addAttribution('<a href="https://www.census.gov/geographies/mapping-files.html">U.S. Census Bureau</a>');
    L.control.scale({imperial:true,metric:true}).addTo(map);
    let matches=[],page=0,active='',atPoint=null;
    const placements=rows=>rows.flatMap(s=>s.location?[s.location,...(s.location.additional_locations || [])].map(p=>({...s,location:{...p,additional_locations:undefined}})):[]);
    const pageSize=12,positions=rows=>placements(rows).map(s=>[s.location.latitude,s.location.longitude]);
    function fit(){
      const points=positions(matches),state=el('state').value;
      if(points.length && (state || el('search').value.trim()))map.fitBounds(points,{padding:[35,35],maxZoom:11,animate:false});
      else if(state && data.map_geography.states[state])map.fitBounds(L.geoJSON(data.map_geography.states[state].geometry).getBounds(),{animate:false});
      else map.fitBounds(usBounds,{animate:false});
    }
    function eventDescription(s){
      const last=s.studyAccess?.at(-1);
      if(last?.uncertain)return 'Latest study access unresolved';
      if(last?.excluded)return 'Excluded from study NICU access from '+last.date;
      return s.primary?.documented?labels[s.kind]+' · '+(s.primary.bound?'by ':'')+s.primary.date+' · documented'+(s.primary.capacity?.brief?' · '+s.primary.capacity.brief:''):labels.inventory;}
    function description(s){
      if(s.markerKind==='nursery')return 'Level I nursery · white marker';
      return eventDescription(s)+(s.reportedLevel.nurseryOnly?' · Newborn nursery level: ':' · Reported NICU level: ')+s.reportedLevel.text;
    }
    function paint(){
      markers.clearLayers();const groups=new Map(),zoom=map.getZoom(),bounds=map.getBounds().pad(.12);
      for(const s of placements(matches)){
        const p=s.location;if(!p || !bounds.contains([p.latitude,p.longitude]))continue;
        const xy=map.project([p.latitude,p.longitude],zoom),key=zoom<13?[Math.floor(xy.x/44),Math.floor(xy.y/44)].join('/'):[p.latitude,p.longitude].join('/');
        if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s);
      }
      for(const rows of groups.values()){
        const points=positions(rows),same=points.every(p=>p[0]===points[0][0] && p[1]===points[0][1]),multiple=rows.length>1;
        const face=node('span',undefined,'marker-face');
        const counts=Object.keys(colors).map(kind=>[kind,rows.filter(s=>s.markerKind===kind).length]).filter(x=>x[1]);
        if(multiple){
          let offset=0;const stops=counts.map(([kind,count])=>{const from=offset;offset+=count/rows.length*100;return colors[kind]+' '+from+'% '+offset+'%';});
          face.style.background=stops.length===1?colors[counts[0][0]]:'conic-gradient('+stops.join(',')+')';
          face.append(node('span',number(rows.length),'cluster-center'));
        }else face.style.background=colors[rows[0].markerKind];
        if(counts.length===1&&counts[0][0]==='nursery')face.classList.add('nursery');
        if(rows.some(s=>s.id===active))face.classList.add('selected');
        const title=multiple?number(rows.length)+' hospital locations · '+counts.map(([kind,count])=>labels[kind]+': '+count).join(' · '):rows[0].name+' · '+description(rows[0]);
        const size=multiple?36:18,point=same?points[0]:L.latLngBounds(points).getCenter();
        const marker=L.marker(point,{title,alt:title,keyboard:true,icon:L.divIcon({html:face,className:'nicu-marker',iconSize:[size,size],iconAnchor:[size/2,size/2]})}).addTo(markers);
        marker.bindTooltip(node('span',title));
        marker.on('click',()=>{
          if(!multiple)show(sites.get(rows[0].id),rows[0].location);
          else if(!same){
            const before=map.getZoom();map.fitBounds(points,{padding:[40,40],maxZoom:19,animate:false});
            if(map.getZoom()<=before && before<19)map.setView(point,Math.min(19,before+2),{animate:false});
          }
          else{
            map.setView(point,Math.max(map.getZoom(),rows.every(s=>s.location.method==='zip')?11:16),{animate:false});
            atPoint=rows;page=0;showList();
          }
        });
      }
    }
    function showList(){
      el('detail').hidden=true;el('browse').hidden=false;el('list').replaceChildren();
      const rows=atPoint || matches;
      if(atPoint){const back=node('button','← All results','back');back.onclick=()=>{atPoint=null;page=0;showList();};el('list').append(back);}
      for(const s of rows.slice(page*pageSize,(page+1)*pageSize)){
        const button=node('button',s.name);button.type='button';
        button.append(node('small',[s.city,s.state,s.zip].filter(Boolean).join(' · ')));
        const label=node('span',undefined,'event-label');
        label.append(dot(s.markerKind),document.createTextNode(s.markerKind==='nursery'?labels.nursery:eventDescription(s)));
        button.append(label);
        const reported=s.reportedLevel,values=reported.known?reported.values.map(v=>v.replace(/^Level\s+/i,'')).join(' / '):'Unknown';
        const levelText=s.markerKind==='nursery' && s.nurseryTimelineReview?.levelConflict?'Level I · study classification':
          (reported.nurseryOnly?'Newborn nursery level: ':'NICU level: ')+values+(reported.values.length>1?' (sources differ)':'')+(reported.known&&s.operating.state==='closed'?' · historical':'');
        const level=node('span',levelText,'inventory-level');
        level.title=reported.text;button.append(level);
        if(!s.location)button.append(node('small','Location unresolved · available in inventory'));
        button.onclick=()=>show(sites.get(s.id),s.location);el('list').append(button);
      }
      if(!rows.length)el('list').append(node('p','No matching hospitals. Clear the search or reset the map.'));
      const pages=Math.max(1,Math.ceil(rows.length/pageSize));el('page').textContent=(page+1)+' / '+pages;
      el('prev').disabled=page===0;el('next').disabled=page+1>=pages;
    }
    function show(s,selectedPoint=s.location){
      active=s.id;el('browse').hidden=true;const detail=el('detail');detail.hidden=false;detail.replaceChildren();
      const back=node('button','← Hospital inventory','back');back.onclick=()=>{active='';showList();paint();};
      const p=selectedPoint;
      detail.append(back,node('h2',s.name),node('p',[p?.matched_address || s.address,p?.matched_city || s.city,p?.state || s.state,p?.matched_zip || s.zip].filter(Boolean).join(', '),'meta'));
      if(p){
        map.setView([p.latitude,p.longitude],p.method==='zip'?11:16,{animate:false});
        detail.append(node('p',p.method==='zip'?'Approximate ZIP-area location':p.method==='street'?'Estimated street location':'Facility location','meta'));
        link(detail,{url:p.source,label:'Location reference'});
        if(s.location.identity_source)link(detail,{url:s.location.identity_source,label:'Hospital / address evidence'});
        detail.append(node('p',p.detail,'meta'));
        detail.append(node('p','Latitude '+p.latitude.toFixed(6)+' · Longitude '+p.longitude.toFixed(6),'meta'));
        if(s.location.correction_note)detail.append(node('p',s.location.correction_note,'meta'));
        if(s.location.location_note)detail.append(node('p',s.location.location_note,'meta'));
        if(s.location.additional_locations?.length){
          const campuses=node('div');campuses.append(node('h3','Campuses named by this record'));
          for(const point of [s.location,...s.location.additional_locations]){
            const button=node('button',point.matched_name+' · '+point.matched_city);button.type='button';
            button.onclick=()=>show(s,point);campuses.append(button);
          }
          detail.append(campuses);
        }
        if(s.originalLocation){
          const review=node('details');review.append(node('summary','Location matching and original fields'),node('p',s.location.match_basis,'meta'),node('p','Original inventory location: '+s.originalLocation,'meta'));detail.append(review);
        }
      }else detail.append(node('p','A reliable campus location has not yet been linked. This hospital remains in the inventory.','meta'));
      if(s.sourceIds?.size>1)detail.append(node('p',s.sourceIds.size+' source entries combined in this hospital profile.','meta'));
      if(s.sourceHistory?.length){
        const history=node('details');history.append(node('summary','Hospital names and reporting addresses'));
        const groups=new Map();
        for(const h of s.sourceHistory){const key=JSON.stringify([h.name,h.address,h.city,h.state,h.zip,h.source]);if(!groups.has(key))groups.set(key,{...h,dates:new Set()});const g=groups.get(key);if(h.year||h.date)g.dates.add(String(h.year||h.date));}
        for(const h of groups.values()){const dates=[...h.dates].sort();history.append(node('p',[h.name,h.address,h.city,h.state,h.zip,h.source,dates.length>1?dates[0]+'–'+dates.at(-1):dates[0]].filter(Boolean).join(' · '),'meta'));}
        history.append(node('p','Reporting addresses retain their source dates; an address change alone does not establish a clinical relocation date.','meta'));detail.append(history);
      }
      if(s.npiLink){
        const n=s.npiLink, group=node('details');
        group.append(node('summary','NPI campus linkage · '+n.decision),node('p','Study campus ID '+n.campus_id));
        if(n.npi_campus_id) group.append(node('p','NPI campus '+n.npi_campus_id+(n.npi_hospital_id?' · building '+n.npi_hospital_id:'')));
        if(n.reference_years) group.append(node('p','Address corroborated in '+n.reference_years));
        if(n.candidate_ids) group.append(node('p','Candidate campus IDs for review: '+n.candidate_ids));
        if(n.link_review) group.append(node('p','Campus review · '+n.link_review));
        if(n.reference_address) group.append(node('p','NPI reference address: '+n.reference_address));
        group.append(node('p',n.reason));
        if(n.federal_npi_years) group.append(node('p','Federal billing organization NPI by year: '+n.federal_npi_years.replaceAll('=', ' · ').replaceAll(' | ', ', ')));
        for(const url of (n.federal_source||'').split(/\s+/).filter(Boolean)) link(group,{url,label:url.includes('texas.gov')?'Texas inpatient records':url.includes('npiregistry')?'CMS organization registry':url.toLowerCase().includes('additional_address')?'CMS additional practice addresses':'CMS dated hospital enrollment'});
        if(n.link_source) link(group,{url:n.link_source,label:'Address evidence'});
        if(n.additional_source) link(group,{url:n.additional_source,label:'Additional campus evidence'});
        detail.append(group);
      }
      if(s.sourceNotes?.length){const identity=node('details');identity.append(node('summary','Hospital identity and source matching'));for(const note of s.sourceNotes){identity.append(node('p',note,'meta'));if(/system-level values|not allocated to either campus/i.test(note))detail.append(node('p',note,'meta'));}detail.append(identity);}
      if(s.studyAccess.length){
        const box=node('section');box.append(node('h3','NICU access in the study'));
        for(const row of s.studyAccess){
          box.append(node('strong',row.date+' to '+row.end+' · '+(row.nurseryReference || (s.markerKind==='nursery' && !row.excluded) ?'Nursery reference':row.uncertain?'Unresolved':row.excluded?'Excluded':'Included')+(row.level?' · Level '+row.level:'')+(row.beds?' · '+row.beds+' NICU beds':'')),node('p',row.note));
          for(const url of row.citation.split(' | '))link(box,{url,label:new URL(url).hostname});
        }
        detail.append(box);
      }
      const operating=node('section',undefined,'operating-summary');
      if(s.markerKind==='nursery')operating.append(node('strong','Level I nursery'),node('p','This white marker identifies Level I care during the recorded nursery intervals.','meta'));
      else operating.append(node('strong','NICU status: '+s.operating.label),node('p',s.operating.note,'meta'));
      if(s.markerKind==='nursery' && s.nurseryTimelineReview?.levelConflict){
        operating.append(node('strong','Study classification: Level I well-baby nursery'),node('p',s.nurseryTimelineReview.note));
        for(const evidence of s.nurseryTimelineReview.evidence)link(operating,{url:evidence.url,label:evidence.source+' · '+evidence.date});
      }else operating.append(node('strong',(s.reportedLevel.nurseryOnly?'Newborn nursery level: ':'Reported NICU level: ')+s.reportedLevel.text));
      if(s.operating.event){operating.append(node('p','Status evidence: '+s.operating.event.date+' · '+s.operating.event.title+' · '+(s.operating.event.precision||'Source date'),'meta'));for(const r of s.operating.event.links)link(operating,r);}
      if(s.operating.state==='closed'||s.operating.state==='admissions_suspended')operating.append(node('p','Level listings are retained as source history. A later listing does not establish reopening or resumed admissions.','meta'));
      if(s.reportedLevel.urls.length){const refs=node('p');for(const url of s.reportedLevel.urls)link(refs,{url,label:s.reportedLevel.nurseryOnly?'Newborn nursery level source':'NICU level source'});operating.append(refs);}detail.append(operating);
      if(s.aha2024?.length){
        const box=node('section');box.append(node('h3','AHA reporting hospital · FY2024'));
        for(const r of s.aha2024){
          box.append(node('p',r.name+' · '+(r.level?'Highest reported neonatal level '+r.level:'Level unreported')+'.'));
          if(r.staffing===1)box.append(node('p','Closed staffing model: only intensivists were authorized to care for NICU patients.'));
          if(!r.attributable)box.append(node('p','The reporting record covers multiple or differently attributed locations. Campus-level attribution remains unresolved.'));
        }
        link(box,{url:'https://www.ahadata.com/system/files/media/file/2025/11/FY2024AnnualSurveyInstrument.pdf',label:'AHA questionnaire, neonatal care and intensivist staffing'});
        detail.append(box);
      }
      if(s.levelReview){
        const item=s.levelReview,box=node('section');
        box.append(node('h3','Level review '+item.position),node('p','Evidence sources: '+item.sources.join(', ')));
        if(item.other)box.append(node('p',item.other));
        for(const url of item.urls)link(box,{url,label:'Other source evidence'});
        detail.append(box);
      }
      NICUSourceEvidence.section(detail,s,{node,link});
      if(s.reviews.length){
        const reviews=node('details');reviews.append(node('summary','AHA survey opening and closure reviews ('+s.reviews.length+')'));
        for(const r of s.reviews.sort((a,b)=>a.year-b.year)){
          if(!r.review){
            reviews.append(node('p',r.year+' · '+r.note,'meta'));
            for(const url of r.urls)link(reviews,{url,label:'Date review source'});
            continue;
          }
          const [signal,finding,date,difference,note,links,comparison,admin,records,leads=[],archive,archiveLinks=[]]=r.review;
          const row=node('article',undefined,'event');
          row.append(node('strong',r.year+' AHA survey '+signal.toLowerCase()+' signal'),node('small',r.name),node('p',finding));
          if(date){
            const gap=Number(difference);
            const timing=difference===''?'':gap===0?' · same year as AHA':' · '+Math.abs(gap)+' '+(Math.abs(gap)===1?'year':'years')+(gap<0?' before AHA':' after AHA');
            row.append(node('p','Documented or related date · '+date+timing));
          }
          row.append(node('p',note));
          for(const url of links.filter(urlOK))link(row,{url,label:new URL(url).hostname});
          if(admin){
            const more=node('details');more.append(node('summary','Administrative records'));
            if(comparison)more.append(node('p',comparison));
            more.append(node('p',admin));
            for(const url of records.filter(urlOK))link(more,{url,label:new URL(url).hostname});
            row.append(more);
          }
          if(leads.length){
            const sources=node('details');sources.append(node('summary','Search leads'),node('p','These links record where the search led. A lead may cover another campus or service.'));
            for(const [category,url] of leads)if(urlOK(url))link(sources,{url,label:category+' · '+new URL(url).hostname});
            row.append(sources);
          }
          if(archive){
            const check=node('details');check.append(node('summary','Historical archive check'),node('p',archive));
            for(const url of archiveLinks.filter(urlOK))link(check,{url,label:'Archive lead · '+new URL(url).hostname});
            row.append(check);
          }
          reviews.append(row);
        }
        detail.append(reviews);
      }
      detail.append(node('h3','Openings, closures & capacity changes'));
      if(!s.events.some(e=>e.documented))detail.append(node('p','No documented NICU opening, closure or capacity change is recorded for this hospital.','meta'));
      const surveyHistory=node('details',undefined,'references');
      surveyHistory.append(node('summary','AHA survey event history'));
      for(const e of s.events){
        const box=node('article',undefined,'event');box.style.setProperty('--event-color',e.documented?colors[e.kind]:'var(--line)');
        box.append(node('strong',(e.bound?'By ':'')+e.date+' · '+e.title),node('small',e.documented?'Documented source · '+e.precision:'Survey signal only · clinical date unverified'));
        if(e.kind==='capacity'){
          const summary=node('section',undefined,'capacity-summary');
          for(const [label,value] of [['Beds',e.capacity.beds],['Care level',e.capacity.level]]){
            const line=node('p');line.append(node('strong',label+': '),document.createTextNode(value));summary.append(line);
          }
          if(e.capacity.note)summary.append(node('p',e.capacity.note,'meta'));
          for(const url of e.capacity.sources || [])if(!e.links.some(l=>l.url===url))link(summary,{url,label:'Capacity / level evidence'});
          box.append(summary);
        }
        if(e.note)box.append(node('p',e.note));
        if(!e.documented)box.append(node('p','This is an annual survey classification. It does not establish that the clinical event occurred in this year.'));
        for(const r of e.links)link(box,r);
        if(e.milestones.length){const notes=node('details');notes.append(node('summary','Source details and date qualifications'));
          for(const [date,title,note,urls] of e.milestones){const item=node('div');item.append(node('p',[date,title].filter(Boolean).join(' · ')),node('p',note));
            for(const url of urls)link(item,{url,label:urlOK(url)?new URL(url).hostname:'Reference'});notes.append(item);}
          box.append(notes);}
        (e.documented?detail:surveyHistory).append(box);
      }
      if(surveyHistory.childElementCount>1)detail.append(surveyHistory);
      const refs=node('details',undefined,'references');refs.append(node('summary','Inventory references ('+s.references.length+')'));
      for(const r of s.references){const line=node('div');link(line,r);refs.append(line);}detail.append(refs);
      el('sidebar').scrollTop=0;paint();
    }
    const levelInputs=[...el('levels').querySelectorAll('input')];
    function refresh(refit=true){
      const levels=levelInputs.filter(input=>input.checked).map(input=>Number(input.value));
      matches=filter(sites,el('state').value,el('search').value,levels);page=0;active='';atPoint=null;
      const mapped=matches.filter(s=>s.location).length,without=matches.filter(s=>!s.primary?.documented).length;
      el('status').textContent=number(matches.length)+' hospital locations · '+number(mapped)+' mapped · '+number(matches.length-mapped)+' locations unresolved · '+number(without)+' without a recorded event';
      showList();if(refit)fit();paint();
    }
    el('search').oninput=()=>refresh();el('state').onchange=()=>refresh();el('levels').onchange=()=>refresh(false);
    el('reset').onclick=()=>{el('search').value='';el('state').value='';for(const input of levelInputs)input.checked=false;refresh();};el('fit').onclick=fit;
    el('prev').onclick=()=>{page--;showList();};el('next').onclick=()=>{page++;showList();};
    for(const [id,state] of [['alaska','AK'],['hawaii','HI']])el(id).onclick=()=>{el('search').value='';el('state').value=state;refresh();};
    map.on('moveend',paint);
    if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>map.invalidateSize()).observe(el('map'));
    refresh();
  }
  start().catch(error=>{console.error(error);el('status').textContent='The complete inventory could not load. Refresh the page to try again.';el('status').id='error';});
})();
