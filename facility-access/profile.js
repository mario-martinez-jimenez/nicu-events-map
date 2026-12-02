'use strict';
(() => {
  const collections = {
    texas_closure_quarters:'Texas quarterly newborn room charges', campus_history_searches:'Hospital history searches', service_history_events:'Reviewed service changes', campus_map_reviews:'Campus service reviews', hospital_source_links:'Hospital and government links', clinical_month_evidence:'Dated clinical records',
    pa_neonatal_units:'Pennsylvania annual neonatal unit reports', state_roster_observations:'State roster observations',
    directory_archive_observations:'Archived directory listings', site_snapshot_observations:'Directory snapshots',
    event_assertions:'Event register', reviewed_source_facts:'Reviewed source facts', validated_service_episodes:'Reviewed service intervals',
    cms_pos_nicu_service_observations:'CMS service reports', california_annual_neonatal:'California annual utilization',
    california_financial_neonatal_pilot:'California financial reports', texas_current_designations:'Texas designation snapshot',
    candidate_sites:'Campus identity and aliases', facility_directory:'Hospital address and directory metadata',
    identifier_crosswalk:'Provider identifiers and linkage quality', directory_programs:'Directory program and staffing fields',
    review_queue:'Outstanding review questions'
  };
  const valid=v=>v!==null && v!==undefined && v!=='';
  const words=v=>String(v||'').replaceAll('_',' ');
  const period=(a,b)=>a===b||!b?a:a+' – '+b;
  function siteKey(r,table){
    if(r.site_id||r.candidate_site_id)return r.site_id||r.candidate_site_id;
    if(r.roster_key && r.state)return r.state+'|'+r.roster_key;
    if(table==='texas_current_designations')return 'TX roster|'+r.source_record_id;
    if(table==='directory_archive_observations')return 'Archived listing|'+r.state+'|'+(r.directory_profile_url||r.hospital_name);
    if(table==='cms_pos_nicu_service_observations')return ['CMS',r.ccn,r.address,r.state,r.zip_code].join('|');
    if(table==='reviewed_source_facts')return 'Reviewed fact|'+r.state+'|'+r.hospital_name;
    if(table==='california_financial_neonatal_pilot')return 'CA financial|'+r.state_facility_id;
    return '';
  }
  function index(data) {
    const sites=new Map(), urls=new Map(data.sources.map(s=>[s.source_id,s.source_url]));
    const supporting=new Map(data.event_evidence.map(r=>[r.event_id,r]));
    for(const table of Object.keys(collections)){
      for(const r of data[table]||[]){
        const key=siteKey(r,table);
        if(!key)continue;
        if(!sites.has(key))sites.set(key,{});
        const tables=sites.get(key);
        (tables[table]??=[]).push(r);
      }
    }
    return {sites,urls,supporting};
  }
  function directoryLabel(r) {
    return (r.directory_profile_url||'').includes('nicudata.com/entry/') ? 'NICU Data archived profile' : 'Neonatology Solutions archived roster';
  }
  function history(t, sources) {
    const records=[],events=[];
    function add(a,b,scheme,level,source,note,bed){
      if(valid(a)&&valid(level))records.push({a,b,scheme,level,source,note,bed});
    }
    for(const r of t.clinical_month_evidence||[]){
      add(r.start,r.end,r.source_type||'Clinical or institutional report',r.level,r.source_url,[words(r.status),words(r.precision),r.note].filter(Boolean).join(' · '),r.beds);
      if(['closure_effective','designation_effective'].includes(r.status))events.push({date:r.start,title:words(r.status),detail:r.note,urls:[r.source_url,r.corroborating_url]});
    }
    for(const r of t.state_roster_observations||[])if(r.source_quality==='transcribed')
      add(r.date,'',r.level_system,r.level,r.source_url,words(r.date_basis),'');
    for(const r of t.pa_neonatal_units||[])
      add(r.start,r.end,'Pennsylvania inpatient unit',r.unit_level,r.source_url,[r.licensed_beds+' licensed beds',r.set_up_beds+' set up beds',r.admissions+' admissions in reporting year'].join(' · '),r.licensed_beds);
    for(const r of t.california_financial_neonatal_pilot||[])
      add(r.report_period_end,'','California CCS financial report',r.ccs_category_reported,sources.urls.get(r.source_id),r.link_status,r.licensed_neonatal_beds_period_end);
    for(const r of t.directory_archive_observations||[])
      add(r.capture_date,'',directoryLabel(r),r.listed_level,r.source_url,r.match_basis,r.listed_beds);
    for(const r of t.validated_service_episodes||[])
      add(r.valid_from,r.valid_to,r.level_standard,r.normalized_level,sources.urls.get(r.level_evidence_id),r.operating_status,'');
    for(const r of t.reviewed_source_facts||[]){
      if(r.variable==='hospital_reported_state_designation')add(r.reference_date,'','Hospital-reported state designation',r.value,sources.urls.get(r.source_id),r.interpretation,'');
      if(/opening|designation|closure|interruption/.test(r.variable))events.push({date:r.reference_date,title:words(r.variable),detail:[r.value,r.interpretation,r.date_basis,'Primary source reviewed; second review pending.'].join(' · '),urls:[sources.urls.get(r.source_id)]});
    }
    for(const r of t.service_history_events||[]){
      if(r.kind!=='Service documented')events.push({date:r.date,title:r.kind,detail:r.statement,urls:[r.source_url_1,r.source_url_2,r.source_url_3]});
    }
    for(const r of t.event_assertions||[]){
      if((t.service_history_events||[]).some(e=>e.register_event_id===r.event_id))continue;
      const e=sources.supporting.get(r.event_id)||{},bounds=r.date_lower&&r.date_upper?period(r.date_lower,r.date_upper):r.event_year;
      const detail=['Inherited register · independent review pending',r.analysis_keep==='0'?'Excluded from event scenario':'',r.date_precision,
        r.event_end_or_reopen_date?'Reported end or reopening '+r.event_end_or_reopen_date:'',
        valid(r.level_before)||valid(r.level_after)?'Claimed level '+(r.level_before||'unknown')+' → '+(r.level_after||'unknown'):'',
        valid(r.beds_before)||valid(r.beds_after)?'Claimed beds '+(r.beds_before||'unknown')+' → '+(r.beds_after||'unknown'):'',
        e.notes].filter(Boolean).join(' · ');
      events.push({date:bounds,title:(r.event_class===r.event_type?r.event_class:r.event_class+' · '+r.event_type)+' · register entry, review pending',detail,urls:[e.source_url_1,e.source_url_2,e.source_url_3,e.news_report_url]});
    }
    records.sort((x,y)=>x.a.localeCompare(y.a)||x.level.localeCompare(y.level));
    events.sort((x,y)=>x.date.localeCompare(y.date));
    return {records,events};
  }
  // Compare observations only within the same source series and bed definition.
  function changes(t) {
    const series=new Map(), result=[];
    function observe(key,date,end,value,url){
      if(!series.has(key))series.set(key,new Map());
      const byDate=series.get(key);
      if(!byDate.has(date))byDate.set(date,{values:new Set(),urls:new Set(),label:period(date,end)});
      const o=byDate.get(date);o.values.add(value);if(url)o.urls.add(url);
    }
    for(const r of t.state_roster_observations||[])if(r.source_quality==='transcribed')
      observe(r.level_system+' roster level',r.date,'',r.level,r.source_url);
    for(const r of t.directory_archive_observations||[])if(r.listed_level)
      observe(directoryLabel(r)+' level',r.capture_date,'',r.listed_level,r.source_url);
    for(const r of t.pa_neonatal_units||[])
      observe('PA Level '+r.unit_level+' licensed beds',r.start,r.end,r.licensed_beds,r.source_url);
    for(const r of t.clinical_month_evidence||[]){
      if(r.level)observe(r.source_type||'Level in clinical reports',r.start,r.end,r.level,r.source_url);
      if(valid(r.beds)&&r.beds_definition)observe('Beds · '+words(r.beds_definition),r.start,r.end,r.beds,r.source_url);
    }
    for(const [key,dates] of series){
      let prev;
      for(const [,entry] of [...dates].sort(([a],[b])=>a.localeCompare(b))){
        if(entry.values.size!==1){prev=undefined;continue;}
        const value=[...entry.values][0];
        if(prev && value!==prev.value)result.push({key,previous:prev.entry,next:entry,from:prev.value,to:value});
        prev={value,entry};
      }
    }
    return result.sort((a,b)=>a.next.label.localeCompare(b.next.label));
  }
  const el=(tag,text)=>{const n=document.createElement(tag);if(valid(text))n.textContent=text;return n;};
  function link(parent,url,label){
    if(!/^https?:\/\//i.test(url||''))return;
    const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);return a;
  }
  function more(parent,label,fill){
    const d=el('details');d.append(el('summary',label));parent.append(d);
    d.addEventListener('toggle',()=>{if(d.open && d.childElementCount===1)fill(d);});return d;
  }
  function raw(parent,row){
    const dl=el('dl');dl.className='hp-values';
    for(const [k,v] of Object.entries(row))if(valid(v)){
      const dd=el('dd');if(/^https?:\/\//i.test(v))link(dd,v,'Open '+words(k));else dd.textContent=v;
      dl.append(el('dt',words(k)),dd);
    }
    parent.append(dl);
  }
  function briefDate(value){
    if(!/^\d{4}-\d{2}(-\d{2})?$/.test(value))return value;
    const day=value.length===10, date=new Date((day?value:value+'-01')+'T12:00:00Z');
    if(!Number.isFinite(date.getTime()))return value;
    return date.toLocaleDateString('en-US',{month:'short',...(day?{day:'numeric'}:{}),year:'numeric',timeZone:'UTC'});
  }
  function sourceLinks(pairs){
    const links=new Map();
    for(const [label,url] of pairs)if(/^https?:\/\//i.test(url||'')&&!links.has(url))links.set(url,{label,url});
    return [...links.values()];
  }
  function serviceBrief(t,ix){
    const evidence=[],changes=[],covered=new Set();
    function line(list,date,kind,text,pairs,label=briefDate(date)){
      const links=sourceLinks(pairs);
      if(links.length)list.push({date,label,kind,text,links});
    }
    for(const r of t.service_history_events||[]){
      line(r.kind==='Service documented'?evidence:changes,r.date,r.kind,r.statement,[1,2,3].map(i=>[r['source_label_'+i],r['source_url_'+i]]));
      if(r.register_event_id)covered.add(r.register_event_id);
    }
    for(const r of t.reviewed_source_facts||[]){
      const facts={
        first_nicu_opening_year:['Opening','The hospital dates its first NICU to '+r.value+'.'],
        expanded_unit_opening:['Expansion','An existing NICU opened its expanded unit.'],
        hospital_reported_state_designation:['Designation reported','The hospital reported achieving Level '+r.value+' by this date.']
      };
      const fact=facts[r.variable];
      if(fact){
        line(changes,r.reference_date,...fact,[['Hospital source',ix.urls.get(r.source_id)]]);
        if(r.event_id)covered.add(r.event_id);
      }
    }
    for(const r of t.clinical_month_evidence||[]){
      const links=[['Clinical source',r.source_url],['Corroborating source',r.corroborating_url]];
      if(r.status==='closure_effective' && !(t.service_history_events||[]).some(e=>e.date===r.start&&e.kind==='Closure'))line(changes,r.start,'Closure','The hospital gave this effective date for closure of its NICU service.',links);
      if(r.status==='designation_effective')line(changes,r.start,'Designation','Level '+r.level+' designation took effect.',links);
      if(r.status==='open'||r.status==='service_reported'){
        line(evidence,r.start,'Service documented','A dated source describes the NICU in operation'+(r.level?' at Level '+r.level:'')+'.',links,
          r.start!==r.end?period(briefDate(r.start),briefDate(r.end)):briefDate(r.start));
      }
    }
    for(const r of t.california_annual_neonatal||[]){
      if(Number(r.nicu_patient_days)>0||Number(r.nicu_discharges)>0){
        const measures=[];
        if(valid(r.licensed_nicu_beds)&&Number(r.licensed_nicu_beds)>0)measures.push(r.licensed_nicu_beds+' licensed NICU beds');
        if(Number(r.nicu_patient_days)>0)measures.push(Number(r.nicu_patient_days).toLocaleString('en-US')+' NICU patient-days');
        else measures.push(r.nicu_discharges+' NICU discharges');
        line(evidence,r.reference_year,'Service documented','The hospital reported '+measures.join(' and ')+' for the year.',[['California utilization report',r.source_url]]);
      }
    }
    for(const r of t.pa_neonatal_units||[])if(Number(r.admissions)>0||Number(r.patient_days)>0)
      line(evidence,r.start,'Service documented','The annual report records patients in the Level '+r.unit_level+' neonatal unit.',[['Pennsylvania unit report',r.source_url]],period(briefDate(r.start),briefDate(r.end)));
    for(const r of t.cms_pos_nicu_service_observations||[])if(['1','3'].includes(r.service_code))
      line(evidence,r.edition_end,'Service reported','The hospital reported staff-provided neonatal intensive care in this CMS edition.',[['CMS provider file',r.source_url]]);
    for(const r of t.event_assertions||[]){
      if(covered.has(r.event_id))continue;
      const e=ix.supporting.get(r.event_id)||{};
      const pairs=[e.source_url_1,e.source_url_2,e.source_url_3,e.news_report_url].filter(Boolean).map(u=>[u.split('/')[2]?.replace(/^www\./,'')||'Register source',u]);
      let date=r.date_lower||r.event_year,label=briefDate(date);
      if(/^year/.test(r.date_precision)){date=r.event_year;label=date;}
      else if(/^month\b/.test(r.date_precision)){date=(r.date_lower||r.event_start_date).slice(0,7);label=briefDate(date);}
      else if(r.date_upper && r.date_upper!==date)label=period(label,briefDate(r.date_upper));
      if(/estimat|infer/i.test(r.date_precision))label+=' (estimated)';
      let statement='Register entry awaiting independent review.';
      if(r.event_class==='Interruption'&&r.event_end_or_reopen_date){
        let end=r.event_end_or_reopen_date;
        if(/reopening: month only/i.test(r.date_precision))end=end.slice(0,7);
        statement+=' Reported end or reopening: '+briefDate(end)+'.';
      }
      if(r.analysis_keep==='0')statement+=' Excluded from the event scenario.';
      line(changes,date,r.event_type||r.event_class,statement,pairs,label);
    }
    const earliest=items=>items.sort((a,b)=>a.date.localeCompare(b.date))[0];
    let baseline=earliest(evidence);
    if(!baseline){
      for(const r of t.state_roster_observations||[])if(r.source_quality==='transcribed'&&!['I','1'].includes(r.level))
        line(evidence,r.date,'Roster listing','The state listed this campus as '+r.level+' ('+r.level_system+').',[['State roster',r.source_url]]);
      for(const r of t.clinical_month_evidence||[])if(r.level && r.status==='level_history_reported')
        line(evidence,r.start,'Reported level history','The source describes a Level '+r.level+' NICU in this interval.',[['Historical source',r.source_url]],period(briefDate(r.start),briefDate(r.end)));
      for(const r of t.directory_archive_observations||[])if(r.listed_level)
        line(evidence,r.capture_date,'Directory listing','The archived directory listed Level '+r.listed_level+'.',[[directoryLabel(r),r.source_url],['Common Crawl index',r.crawl_index]]);
      baseline=earliest(evidence);
    }
    const unique=items=>[...new Map(items.map(x=>[[x.date,x.kind,x.text,x.links[0].url].join('|'),x])).values()];
    const result=unique(changes);
    if(baseline)result.push(baseline);
    if(!result.length){
      const snapshot=(t.site_snapshot_observations||[]).filter(r=>r.source_url&&r.reported_level_raw).sort((a,b)=>(a.source_observed_date||'9999').localeCompare(b.source_observed_date||'9999'))[0];
      if(snapshot)line(result,snapshot.source_observed_date||'','Directory listing','The directory reports '+snapshot.reported_level_raw+'.',[['Directory record',snapshot.source_url]],snapshot.source_observed_date?briefDate(snapshot.source_observed_date)+' snapshot':'Undated snapshot');
    }
    if(!result.length){
      const tx=(t.texas_current_designations||[])[0];
      if(tx)line(result,tx.roster_as_of,'Designation snapshot','Texas listed Level '+tx.designation_level+' on its roster.',[['Texas DSHS roster',ix.urls.get(tx.source_id)]]);
      const ca=(t.california_annual_neonatal||[]).slice().sort((a,b)=>a.reference_year.localeCompare(b.reference_year))[0];
      if(!result.length && ca)line(result,ca.reference_year,'Hospital report','The state report covers this facility. Its reporting year alone cannot date a NICU opening.',[['California utilization report',ca.source_url]]);
      if(!result.length){
        const clinical=(t.clinical_month_evidence||[]).find(r=>r.source_url);
        if(clinical)line(result,clinical.start,'Dated observation',clinical.note,[['Clinical source',clinical.source_url]]);
      }
      if(!result.length){
        const source=(t.hospital_source_links||[]).find(r=>r.url);
        if(source)line(result,'','Facility record','A campus source is available. The NICU service dates remain unknown.',[[source.label,source.url]],'Date unknown');
      }
    }
    return {rows:result.sort((a,b)=>a.date.localeCompare(b.date)),hasChanges:changes.length>0};
  }
  function renderBrief(t,ix){
    const box=el('section');box.className='service-history-brief';box.append(el('h4','NICU service history'));
    const summary=serviceBrief(t,ix);
    function appendRows(parent,rows){
      const ul=el('ul');
      for(const r of rows){
        const li=el('li');li.append(el('strong',r.label+' · '+r.kind),el('p',r.text));
        for(const s of r.links)link(li,s.url,s.label);ul.append(li);
      }
      parent.append(ul);
    }
    if(summary.rows.length)appendRows(box,summary.rows.slice(0,4));
    if(summary.rows.length>4)more(box,'Show '+(summary.rows.length-4)+' more dated entries',d=>appendRows(d,summary.rows.slice(4)));
    if(!summary.hasChanges)box.append(el('small','Opening, interruption and closure dates are unverified in the linked records.'));
    return box;
  }
  let cached, campusMembers;
  function render(id, memberIds){
    cached??=index(globalThis.NICUExplorer.data);
    if(!memberIds){
      const crosswalk=globalThis.NICUExplorer.data.map_campuses;
      if(!campusMembers){
        campusMembers=new Map();
        for(const [site,row] of Object.entries(crosswalk)){
          if(!campusMembers.has(row.campus_id))campusMembers.set(row.campus_id,[]);
          campusMembers.get(row.campus_id).push(site);
        }
      }
      memberIds=campusMembers.get(crosswalk[id]?.campus_id)||[id];
    }
    const t={};
    for(const member of memberIds){
      for(const [table,rows] of Object.entries(cached.sites.get(member)||{})){
        (t[table]??=[]).push(...rows);
      }
    }
    const root=el('section');root.className='hospital-profile';
    root.append(renderBrief(t,cached));
    if(t.texas_closure_quarters?.length){
      more(root,'Texas hospital discharge filings by quarter',section=>{
        section.append(el('p','Codes 0172–0174 describe Level II–IV newborn room charges. Licensed NICU levels and staffed beds require separate evidence.'));
        for(const r of t.texas_closure_quarters){
          const evidence=r.discharges_identified!=='True'?'No discharges linked to this provider ID':r.positive_newborn_room_charge_codes||'Other inpatient discharges reported, no positive 0172–0174 charges';
          const p=el('p',r.quarter+' · '+r.provider+' · '+evidence+' ');
          link(p,r.archive_url,'State discharge file');section.append(p);
        }
      });
    }
    if(t.campus_history_searches?.length){
      more(root,'Searches for this hospital’s history',section=>{
        const searches=t.campus_history_searches;
        for(const row of searches){
          section.append(el('p',row.search_date+' · '+row.outcome));
          if(row.scope_note)section.append(el('p',row.scope_note));
          if(row.provider_attempt)link(section,row.provider_attempt,'Provider website checked');
          for(const url of row.leads||[])link(section,url,'Search result · '+new URL(url).hostname);
          section.append(el('p',row.query));
          for(const url of row.attempted_urls.split(' | ').filter(Boolean))link(section,url,'Page checked · '+new URL(url).hostname);
        }
      });
    }
    const {records,events}=history(t,cached), links=[...(t.hospital_source_links||[])];
    if(!links.some(r=>r.kind==='Government')){
      const record=t.texas_current_designations?.[0]||t.cms_pos_nicu_service_observations?.[0]||t.california_financial_neonatal_pilot?.[0];
      if(record)links.push({kind:'Government',url:record.source_url||cached.urls.get(record.source_id),label:'Government reporting record',match_basis:record.hospital_name||record.state_facility_id});
    }
    if(!links.some(r=>r.kind==='Provider')){
      for(const fact of t.reviewed_source_facts||[]){
        if(['HEB_2025','WOODLANDS_2025','HUNT_HISTORY','CHOC_2017'].includes(fact.source_id)){
          links.push({kind:'Provider',url:cached.urls.get(fact.source_id),label:'Hospital publication',match_basis:fact.hospital_name});break;
        }
      }
    }
    for(const r of new Map((t.campus_map_reviews||[]).map(r=>[r.note,r])).values()){
      root.append(el('h4',r.finding),el('p',r.note));link(root,r.provider_url,'Hospital');link(root,r.government_url,'State record');
    }
    const directory=(t.site_snapshot_observations||[]).filter(r=>r.reported_level_raw);
    const current=t.texas_current_designations||[];
    root.append(el('h4','First recorded NICU level'));
    if(records.length){
      const first=records[0], same=records.filter(r=>r.a===first.a);
      for(const r of same) {
        const p=el('p',period(r.a,r.b)+' · '+r.level+' · '+r.scheme+' ');link(p,r.source,'Source');root.append(p);
      }
      root.append(el('small',first.scheme==='Pennsylvania inpatient unit'?'The dates bound an annual reporting period. The opening date and the month of any bed change require separate evidence.':'This is the earliest dated level in the linked historical records. Gaps between observations have unknown status.'));
    }else{
      root.append(el('p','No dated level evidence linked for 2009–2025.'));
      const latest=[...directory.filter(r=>r.source_observed_date).map(r=>({date:r.source_observed_date,label:r.reported_level_raw,source:r.source_url})),...current.map(r=>({date:r.roster_as_of,label:'Level '+r.designation_level,source:cached.urls.get(r.source_id)}))].sort((a,b)=>a.date.localeCompare(b.date));
      if(latest.length){const r=latest[0];const p=el('p','Earliest dated supplemental snapshot · '+r.date+' · '+r.label+' ');link(p,r.source,'Source');root.append(p);}
      else if(directory.length)root.append(el('p','An undated directory snapshot reports '+directory[0].reported_level_raw+'.'));
    }
    root.append(el('h4','Hospital and government sources'));
    for(const kind of ['Provider','Government']){
      const group=[...new Map(links.filter(x=>x.kind===kind).map(r=>[r.url,r])).values()];
      if(!group.length){root.append(el('p',kind==='Provider'?'Hospital website has no campus match on file.':'No campus-linked government source on file.'));continue;}
      const describe=(parent,r)=>{
        const p=el('p');link(p,r.url,r.label);parent.append(p);
        const s=el('small',r.match_basis+' ');if(r.source_url && r.source_url!==r.url)link(s,r.source_url,'Catalog record');parent.append(s);
      };
      describe(root,group[0]);
      if(group.length>1)more(root,'Other '+(kind==='Provider'?'hospital':'government')+' links ('+(group.length-1)+')',d=>group.slice(1).forEach(r=>describe(d,r)));
    }
    root.append(el('h4','Level and capacity history'));
    const differences=changes(t);
    if(differences.length){
      root.append(el('small','Successive sources reported different values on these dates. The effective change date can be earlier than the later observation.'));
      for(const c of differences){
        const p=el('p',c.key+' · '+c.from+' → '+c.to+' ');
        link(p,[...c.previous.urls][0],c.previous.label);link(p,[...c.next.urls][0],c.next.label);root.append(p);
      }
    }
    if(records.length){
      const series=new Map();
      for(const r of records){if(!series.has(r.scheme))series.set(r.scheme,[]);series.get(r.scheme).push(r);}
      for(const [scheme,rows] of series){
        const levels=[...new Set(rows.map(r=>r.level))];
        more(root,scheme+' · '+levels.join(', ')+' · '+rows.length+' record'+(rows.length===1?'':'s'),d=>{
          for(const r of rows){const p=el('p',period(r.a,r.b)+' · '+r.level+(valid(r.bed)?' · '+r.bed+' beds':'')+' ');link(p,r.source,'Source');d.append(p,el('small',words(r.note)));}
        });
      }
    }else root.append(el('p','No historical level series linked.'));
    const beds=(t.clinical_month_evidence||[]).filter(r=>valid(r.beds));
    if(beds.length)more(root,'Clinical bed counts ('+beds.length+')',d=>{for(const r of beds){const p=el('p',period(r.start,r.end)+' · '+r.beds+' beds · '+words(r.beds_definition)+' ');link(p,r.source_url,'Source');d.append(p);}});
    if(directory.length||current.length)more(root,'Supplemental directory and designation snapshots',d=>{
      for(const r of directory){const p=el('p',(r.source_observed_date||'Date unknown')+' · '+r.source_id+' · '+r.reported_level_raw+(valid(r.beds_count)?' · '+r.beds_count+' beds':'')+' ');link(p,r.source_url,'Source');d.append(p);}
      for(const r of current){const p=el('p',r.roster_as_of+' · Texas DSHS · Level '+r.designation_level+' ');link(p,cached.urls.get(r.source_id),'Source');d.append(p);}
    });
    root.append(el('h4','Openings, closures and service changes'));
    if(!events.length)root.append(el('p','No dated change event linked. Service between observations remains uncertain.'));
    for(const e of events)more(root,e.date+' · '+e.title,d=>{d.append(el('p',e.detail));for(const u of new Set(e.urls.filter(Boolean)))link(d,u,/^https?:\/\//i.test(u)?u.split('/')[2]:'Source');});
    if(globalThis.NICUExplorer.monthlyRows && t.facility_directory?.length)more(root,'Look up a panel month · 2009–2025',d=>{
      const label=el('label','Month '), months=el('select'), output=el('div');
      for(let y=2009;y<=2025;y++)for(let m=1;m<=12;m++){const v=y+'-'+String(m).padStart(2,'0');months.add(new Option(v,v));}
      months.value='2025-12';label.append(months);d.append(label,output);
      function update(){
        const [year,month]=months.value.split('-');
        const api=globalThis.NICUExplorer;
        output.replaceChildren();
        for(const row of api.monthlyRows({year,month},{...api.data,facility_directory:t.facility_directory})){
          if(t.facility_directory.length>1)output.append(el('h5',row.hospital_name+' · '+row.street_address));
          output.append(el('p','Status on the 15th · '+row.operating_status_15th+' · Level '+(row.nicu_level_15th||'unknown')+' · '+(row.monthly_beds_count??'unknown')+' beds'));
          raw(output,row);
        }
      }
      months.onchange=update;update();
    });
    root.append(el('h4','All linked records'));
    for(const [table,title] of Object.entries(collections)){
      if(table==='campus_history_searches')continue;
      const rows=t[table]||[];
      if(rows.length)more(root,title+' ('+rows.length+')',d=>{
        rows.forEach((r,i)=>more(d,[r.date||r.reference_date||r.start||r.edition_end||r.reference_year||r.report_period_end||r.capture_date||r.source_observed_date||r.event_year||'',r.hospital_name||r.source_id||r.event_type||title,String(i+1)].filter(Boolean).join(' · '),entry=>{
          raw(entry,r);const url=cached.urls.get(r.source_id);if(url)link(entry,url,'Source publication');
          if(table==='event_assertions' && cached.supporting.has(r.event_id))raw(entry,cached.supporting.get(r.event_id));
        }));
      });
    }
    return root;
  }
  globalThis.NICUHospitalProfile={index,history,changes,serviceBrief,siteKey,render};
})();
