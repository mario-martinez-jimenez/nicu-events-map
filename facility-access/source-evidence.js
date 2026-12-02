'use strict';
globalThis.NICUSourceEvidence=(()=>{
  const present=v=>v!==undefined && v!==null && v!=='';
  function attach(data,annual,sites,canonical){
    const sources=new Map((data.sources||[]).map(r=>[r.source_id,r.source_url]));
    function add(id,r,source,start,end,measure,value,definition='',basis='',urls=[]){
      const s=sites.get(canonical(id));if(!s||!present(value))return;
      s.observations.push({record:id,name:r.hospital_name||s.name,source,start:start||'Undated',end:end||start||'Undated',measure,value:String(value),definition,basis,urls:[...new Set(urls.filter(u=>/^https?:\/\//.test(u||'')))]});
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
    for(const hospital of annual?.hospitals||[]){
      const s=sites.get(hospital.campus||'annual-'+hospital.id);if(!s)continue;
      for(const [i,row] of hospital.years.entries()){
        const [loc,event,basis,direction,date,precision,signals,milestones,urls,note,nicu,neo,other,ahaBasis,audit]=row;
        const [name,state,address,zip,county,city]=annual.locations[loc];
        s.annualRows.push({year:annual.start+i,name,state,address,zip,county,city,event,basis,direction,date,precision,signals,milestones,urls,note,groups:[nicu,neo,other].map(n=>annual.measurements[n]||[]),ahaBasis,audit,record:hospital.id});
      }
    }
  }
  function section(detail,s,{node,link}){
    const section=node('section',undefined,'source-evidence');section.append(node('h3','Beds & care levels by source'));
    const observations=s.observations||[];
    if(!observations.length && !s.annualRows?.length)section.append(node('p','No source-linked bed count or care level is recorded for this hospital.','meta'));
    else section.append(node('p','Each source keeps its own date, definition and reporting basis. Values can differ; assumed or carried values are identified.','meta'));
    const bySource=new Map();
    for(const r of observations){if(!bySource.has(r.source))bySource.set(r.source,[]);bySource.get(r.source).push(r);}
    for(const [source,rows] of bySource){
      const group=node('details');group.open=['Directory snapshot','NICU Data','Neonatology Solutions'].includes(source);
      group.append(node('summary',source));
      // Compact repeated evidence without losing the dates to which it applies.
      const combined=new Map();
      for(const r of rows){const key=JSON.stringify([r.record,r.name,r.measure,r.value,r.definition,r.basis,r.urls]);if(!combined.has(key))combined.set(key,{...r,periods:new Set()});combined.get(key).periods.add(r.start===r.end?r.start:r.start+'–'+r.end);}
      for(const r of [...combined.values()].sort((a,b)=>b.start.localeCompare(a.start)||a.measure.localeCompare(b.measure))){
        const row=node('article',undefined,'source-observation');
        row.append(node('strong',r.measure+': '+r.value+(r.definition?' · '+r.definition:'')));
        const periods=[...r.periods].sort();
        const dates=node('details');dates.append(node('summary',periods.length===1?periods[0]:periods[0]+'–'+periods.at(-1)+' · '+periods.length+' source dates / periods'),node('p',periods.join(', '),'meta'));
        row.append(dates,node('small',r.name),node('p',r.basis,'meta'));
        for(const url of r.urls)link(row,{url,label:'Source · '+new URL(url).hostname.replace(/^www\./,'')});
        group.append(row);
      }
      section.append(group);
    }
    detail.append(section);
    if(s.annualRows?.length)NICUAnnual.section(section,s.annualRows,undefined,Math.max(...s.annualRows.map(r=>r.year)));
  }
  return {attach,section};
})();
