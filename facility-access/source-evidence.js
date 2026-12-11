'use strict';
globalThis.NICUSourceEvidence=(()=>{
  const present=v=>v!==undefined && v!==null && v!=='';
  function attach(data,annual,sites,canonical,identityReviews={}){
    const sources=new Map((data.sources||[]).map(r=>[r.source_id,r.source_url]));
    const annualRecords=new Map((annual?.hospitals||[]).map(h=>[h.id,h]));
    function add(id,r,source,start,end,measure,value,definition='',basis='',urls=[]){
      const s=sites.get(canonical(id));if(!s||!present(value))return;
      const observation={record:id,scopeRecord:r.record,name:r.hospital_name||s.name,source,start:start||'Undated',end:end||start||'Undated',measure,value:String(value),definition,basis,urls:[...new Set(urls.filter(u=>/^https?:\/\//.test(u||'')))]};
      s.observations.push(observation);return observation;
    }
    for(const r of data.facility_directory||[]){
      const args=[r.site_id,r,'Directory snapshot',r.directory_observed_date,''];
      add(...args,'Care level',r.directory_level_snapshot,'','Snapshot; not a historical clinical observation',[r.directory_url]);
      add(...args,'Beds',r.directory_beds_snapshot,'Directory-reported beds','Snapshot; not a historical clinical observation',[r.directory_url]);
    }
    for(const r of data.site_snapshot_observations||[]){
      const source={NICUDATA:'NICU Data',NEOSOL:'Neonatology Solutions'}[r.source_id]||r.source_id;
      add(r.site_id,r,source,r.source_observed_date,'','Care level',r.reported_level_raw,'','Directory snapshot',[r.source_url,sources.get(r.source_id)]);
      add(r.site_id,r,source,r.source_observed_date,'','Beds',r.beds_count,'Directory-reported beds','Directory snapshot',[r.source_url,sources.get(r.source_id)]);
    }
    for(const r of data.directory_archive_observations||[]){
      add(r.site_id,r,'Archived directory',r.capture_date,'','Care level',r.listed_level,'',r.match_basis,[r.source_url,r.directory_profile_url]);
      add(r.site_id,r,'Archived directory',r.capture_date,'','Beds',r.listed_beds,'Directory-reported beds',r.match_basis,[r.source_url,r.directory_profile_url]);
    }
    for(const r of data.clinical_month_evidence||[]){
      add(r.site_id,r,r.source_type||'Dated clinical evidence',r.start,r.end,'Care level',r.level,'',[r.precision,r.status,r.note].filter(Boolean).join(' · '),[r.source_url,r.corroborating_url]);
      add(r.site_id,r,r.source_type||'Dated clinical evidence',r.start,r.end,'Beds',r.beds,r.beds_definition,[r.precision,r.status,r.note].filter(Boolean).join(' · '),[r.source_url,r.corroborating_url]);
    }
    for(const r of data.pa_neonatal_units||[]){
      const base=[r.site_id,r,'Pennsylvania hospital report',r.start,r.end];
      add(...base,'Care level',r.unit_level,'State-reported unit level','Reporting period',[r.source_url]);
      add(...base,'Beds',r.licensed_beds,'Licensed beds; Level '+r.unit_level,'Reporting period',[r.source_url]);
      add(...base,'Beds',r.set_up_beds,'Set-up beds; Level '+r.unit_level,'Reporting period',[r.source_url]);
      add(...base,'Admissions',r.admissions,'Level '+r.unit_level,'Reporting period',[r.source_url]);
    }
    for(const r of data.state_roster_observations||[]){
      const id=r.site_id||[r.state,r.roster_key].join('|');
      add(id,r,'State roster',r.date,'','Care level',r.level,r.level_system,[r.date_basis,r.source_quality].filter(Boolean).join(' · '),[r.source_url]);
    }
    for(const r of [...data.ca_tx_facility_month_evidence||[],...data.additional_states_facility_month_evidence||[]]){
      const id=r.site_id||[r.state,r.roster_key||r.hospital_name].join('|');
      add(id,r,'State designation / monthly evidence',r.month,'','Care level',r.level,r.level_system,r.basis,[r.source_url,r.second_source_url]);
      add(id,r,'Clinical / monthly evidence',r.month,'','Care level',r.clinical_level_in_month,'',[r.operating_status_in_month,r.clinical_note].filter(Boolean).join(' · '),[r.clinical_url,r.corroborating_url]);
      add(id,r,'Clinical / monthly evidence',r.month,'','Beds',r.reported_beds,r.beds_definition,r.clinical_note,[r.beds_url,r.clinical_url,r.source_url]);
    }
    for(const r of data.texas_current_designations||[])add(r.candidate_site_id,r,'Texas designation',r.roster_as_of,'','Care level',r.designation_level,'Texas designation','Current roster; candidate campus match',[sources.get(r.source_id)]);
    for(const r of data.california_financial_neonatal_pilot||[]){
      add(r.candidate_site_id,r,'California hospital financial report',r.report_period_end,'','Care level',r.ccs_category_reported,'Reported CCS category',r.link_status,[sources.get(r.source_id)]);
      add(r.candidate_site_id,r,'California hospital financial report',r.report_period_end,'','Beds',r.licensed_neonatal_beds_period_end,'Licensed neonatal beds at period end',r.link_status,[sources.get(r.source_id)]);
    }
    for(const r of [...data.reviewed_level_observations||[],...data.level_followup_observations||[]]){
      const hospital=annualRecords.get(r.record);
      if(!hospital&&!r.site_id)throw new Error('Reviewed level has no matching hospital-year record: '+r.record);
      const id=r.site_id||identityReviews.annual_assignments?.[hospital.id]||(hospital.campus?canonical(hospital.campus):'annual-'+hospital.id);
      const numeric=['supported','affiliated_service','conflicting','duplicate_alias','reported_secondary','historical_primary','provider_classification','historical_manual','supported_category','basic_nursery','authorization_only'].includes(r.review_status)&&r.level;
      const value=numeric?r.level+(r.scope_label?' ('+r.scope_label+')':''):r.finding;
      const measure=r.review_status==='basic_nursery'?'Newborn nursery level':r.review_status==='authorization_only'?'Authorized care level':numeric?'Care level':r.review_status==='provisional'?'Provisional level':'Level review';
      const observation=add(id,r,r.source,r.date,r.end,measure,value,r.definition,
        'Evidence review · '+r.review_status+' · '+r.note,[1,2,3,4].map(i=>r['source_url_'+i]));
      if(observation&&r.summary_replaces_value)observation.summaryReplacesValue=r.summary_replaces_value;
      const urls=[1,2,3,4].map(i=>r['source_url_'+i]);
      if(r.source_review==='external_web_review'&&r.beds)add(id,r,r.source,r.date,r.end,'Beds',r.beds,r.beds_definition,r.note,[1,2,3,4].map(i=>r['source_url_'+i]));
      if(r.authorized_beds)add(id,r,r.source,r.date,r.end,'Authorized beds',r.authorized_beds,'Authorized Level III NICU beds; not observed operating beds',r.note,urls);
      if(r.intensive_beds)add(id,r,r.source,r.date,r.end,'Beds',r.intensive_beds,'Historical Level III intensive nursery beds; undated clinical manual',r.note,urls);
      if(r.intermediate_beds)add(id,r,r.source,r.date,r.end,'Beds',r.intermediate_beds,'Historical Level II intermediate nursery beds; undated clinical manual',r.note,urls);
    }
    for(const r of data.hospital_year_source_review||[]){
      const h=annualRecords.get(r.record);if(!h&&!r.site_id)continue;
      const id=r.site_id||identityReviews.annual_assignments?.[h.id]||(h.campus?canonical(h.campus):'annual-'+h.id);
      const hospitalName=h?annual.locations[h.years.at(-1)[0]][0]:'';
      const urls=Object.entries(r).filter(([k,v])=>k.startsWith('source_url_')&&v).map(([,v])=>v);
      const args=[id,{...r,hospital_name:hospitalName},r.source,r.date,r.end];
      // Qualifiers describe utilization, affiliated sites, or administrative designations.
      // Only the enumerated campus tier types may enter the operating-level summary.
      if(r.level){
        const basic=/^I(?:$| \(perinatal care\))/.test(r.level);
        const own=/^(?:I|II|III|IV|3S|II-?E|II\+)$/.test(r.level)||basic||/\(state perinatal\)$/.test(r.level);
        add(...args,basic?'Newborn nursery level':own?'Care level':'Source classification',r.level,'',r.note,urls);
      }
      if(r.beds)add(...args,r.site_id&&/\b(?:certified|authorized)\b/i.test(r.beds)?'Authorized beds':'Beds',r.beds,'',r.note,urls);
      if(!r.level&&!r.beds)add(...args,'Campus evidence',r.note,'',r.source,urls);
    }
    for(const r of data.reviewed_timeline_observations||[]){
      const hospital=annualRecords.get(r.record);
      if(!hospital)throw new Error('Timeline review has no matching hospital-year record: '+r.record);
      const id=identityReviews.annual_assignments?.[hospital.id]||(hospital.campus?canonical(hospital.campus):'annual-'+hospital.id);
      add(id,r,r.source,r.date,'','Service timeline review',r.note,r.date_basis||'Hospital-specific service scope; review date, not clinical event date',r.assessment,[1,2,3,4].map(i=>r['source_url_'+i]));
    }
    for(const hospital of annual?.hospitals||[]){
      const s=sites.get(identityReviews.annual_assignments?.[hospital.id]||(hospital.campus?canonical(hospital.campus):'annual-'+hospital.id));if(!s)continue;
      for(const [i,row] of hospital.years.entries()){
        const [loc,event,basis,direction,date,precision,signals,milestones,urls,note,nicu,neo,other,ahaBasis,audit,panelSummary]=row;
        const [name,state,address,zip,county,city]=annual.locations[loc];
        s.annualRows.push({year:annual.start+i,name,state,address,zip,county,city,event,basis,direction,date,precision,signals,milestones,urls,note,groups:[nicu,neo,other].map(n=>annual.measurements[n]||[]),ahaBasis,audit,panelSummary,record:hospital.id});
      }
    }
  }
  const normal=v=>String(v||'').trim().toLowerCase().replace(/\s+/g,' ');
  function measureValue(r){
    if(r.measure==='Care level'){
      const value=normal(r.value).replace(/^level\s+/,''),levels={'2':'II','3':'III','4':'IV','ii':'II','iii':'III','iv':'IV'};
      return levels[value]||r.value.trim();
    }
    return r.value.trim();
  }
  function observationKey(r){return JSON.stringify([r.start,r.end,r.measure,normal(measureValue(r)),normal(r.definition),r.periodBasis||'']);}
  function historyObservations(s){
    const rows=[...(s.observations||[])];
    for(const year of s.annualRows||[])for(const [i,group] of year.groups.entries()){
      for(const [field,value,basis,urls] of group){
        if(!['beds','level'].includes(field)||!present(value))continue;
        rows.push({record:year.record,name:year.name,source:['NICU Data','Neonatology Solutions','Other public sources'][i],
          start:String(year.year),end:String(year.year),measure:field==='beds'?'Beds':'Care level',value:String(value),
          definition:'',basis,urls,periodBasis:'Panel year'});
      }
    }
    return deduplicate(rows);
  }
  function deduplicate(observations){
    const groups=new Map();
    for(const r of observations){
      const key=observationKey(r);
      if(!groups.has(key))groups.set(key,{...r,value:measureValue(r),contributors:[],urls:[]});
      const row=groups.get(key);
      if(!row.contributors.some(x=>JSON.stringify(x)===JSON.stringify(r)))row.contributors.push(r);
      row.urls=[...new Set([...row.urls,...r.urls])];
    }
    return [...groups.values()];
  }
  function section(detail,s,{node,link}){
    const section=node('section',undefined,'source-evidence');section.append(node('h3','Beds & care levels by source'));
    if(s.texasRosterEvidence?.length){
      const review=node('details');review.open=true;
      review.append(node('summary','Texas neonatal designation evidence'),node('p','Each dated entry describes its source. The original listings and clinical reports retain their separate dates.','meta'));
      for(const item of s.texasRosterEvidence){
        const row=node('article',undefined,'source-observation');
        row.append(node('strong',item.date+' · '+item.label),node('small',item.source),node('p',item.note,'meta'));
        link(row,{url:item.url,label:item.label+' source'});review.append(row);
      }
      if(s.texasTimelineReview){
        const reviewed=s.texasTimelineReview,row=node('article',undefined,'source-observation');
        row.append(node('strong',reviewed.label),node('p',reviewed.note,'meta'));
        for(const source of reviewed.links)link(row,source);
        review.append(row);
      }
      section.append(review);
    }
    if(s.nurseryTimelineReview){
      const review=node('details');review.open=true;
      review.append(node('summary',s.nurseryTimelineReview.label),node('p',s.nurseryTimelineReview.note,'meta'));
      for(const item of s.nurseryTimelineReview.evidence){
        const row=node('article',undefined,'source-observation');
        row.append(node('strong',[item.date,item.source,item.level?'Level '+item.level:'',item.beds].filter(Boolean).join(' · ')),node('p',item.note,'meta'));
        link(row,{url:item.url,label:item.source+' reference'});review.append(row);
      }
      section.append(review);
    }
    const observations=historyObservations(s);
    section.append(node('p','All available source years are included below. Matching values share their references; distinct dates, bed definitions and conflicting values remain separate. Panel years retain their original observed, assumed, carried or backfilled basis; an assigned year is not a clinical observation date.','meta'));
    for(const measure of ['Beds','Care level'])if(!observations.some(r=>r.measure===measure))section.append(node('p',measure+': Not reported in the linked public records for this hospital.','meta'));
    const byMeasure=new Map();
    for(const r of observations){if(!byMeasure.has(r.measure))byMeasure.set(r.measure,[]);byMeasure.get(r.measure).push(r);}
    for(const [measure,rows] of [...byMeasure].sort(([a],[b])=>['Beds','Care level','Admissions'].indexOf(a)-['Beds','Care level','Admissions'].indexOf(b))){
      const group=node('details');group.open=['Beds','Care level','Newborn nursery level'].includes(measure);group.append(node('summary',measure));
      // Repeated monthly copies of the same evidence form one dated history row.
      // Keep every actual period and each source's original fields in the details.
      const combined=new Map();
      for(const r of rows){
        const key=JSON.stringify([r.measure,r.value,normal(r.definition),r.periodBasis||'',[...new Set(r.contributors.map(c=>c.basis))].sort(),r.urls.slice().sort()]);
        if(!combined.has(key))combined.set(key,{...r,contributors:[],periods:new Set()});
        const row=combined.get(key);row.periods.add((r.periodBasis?r.periodBasis+' ':'')+(r.start===r.end?r.start:r.start+'–'+r.end));row.contributors.push(...r.contributors);
      }
      for(const r of [...combined.values()].sort((a,b)=>b.start.localeCompare(a.start)||a.value.localeCompare(b.value))){
        const row=node('article',undefined,'source-observation');
        row.append(node('strong',r.measure+': '+r.value+(r.definition?' · '+r.definition:'')));
        const periods=[...r.periods].sort(),dates=node('details');dates.append(node('summary',periods.length===1?periods[0]:periods[0]+'–'+periods.at(-1)+' · '+periods.length+' source dates / periods'),node('p',periods.join(', '),'meta'));row.append(dates);
        row.append(node('small',[...new Set(r.contributors.map(c=>c.source))].join(' · ')));
        for(const basis of new Set(r.contributors.map(c=>c.basis).filter(Boolean)))row.append(node('p',basis,'meta'));
        for(const url of r.urls)link(row,{url,label:'Source · '+new URL(url).hostname.replace(/^www\./,'')});
        const original=node('details');original.append(node('summary','Original source observations'));
        for(const c of r.contributors)original.append(node('p',[c.source,c.name,(c.periodBasis?c.periodBasis+' ':'')+(c.start===c.end?c.start:c.start+'–'+c.end),c.measure+': '+c.value,c.definition,c.basis].filter(Boolean).join(' · '),'meta'));
        row.append(original);group.append(row);
      }
      section.append(group);
    }
    detail.append(section);
    if(s.annualRows?.length)NICUAnnual.section(section,s.annualRows,undefined,Math.max(...s.annualRows.map(r=>r.year)),s);
  }
  return {attach,section,deduplicate,observationKey,historyObservations};
})();
