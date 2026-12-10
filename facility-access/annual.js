'use strict';
globalThis.NICUAnnual = (() => {
  const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
  const selectOption=(select,value,text)=>select.add(new Option(text,value));
  const clean=s=>String(s||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const documented=r=>r.basis.startsWith('Documented');
  const labels={'AHA inference':'Survey inference','Documented':'Independent documentation','Documented + AHA':'Independent documentation and AHA signal','Reviewed AHA signal':'Survey signal reviewed','Study access cutoff':'Study access cutoff at the change of reporting facility'};
  const change=(event,direction)=>event==='Capacity change' && direction?'Capacity '+direction.toLowerCase():event;
  const citations=(parent,urls)=>{
    for(const url of new Set(urls)){
      let u;try{u=new URL(url);}catch{continue;}
      if(!['https:','http:'].includes(u.protocol))continue;
      const a=node('a',u.hostname.replace(/^www\./,''));
      a.href=url;a.target='_blank';a.rel='noopener noreferrer';
      parent.append(a,document.createTextNode(' '));
    }
  };
  const surveyLink='https://www.ahadata.com/aha-annual-survey-database';
  function prepare(payload,model){
    const groups=new Map();
    Object.assign(model.locations,payload.points);
    for(const hospital of payload.hospitals){
      const id=hospital.campus||'annual-'+hospital.id;
      const rows=hospital.years.map(([loc,event,basis,direction,date,precision,signals,milestones,urls,note,nicu,neo,other,ahaBasis,audit,panelSummary],i)=>{
        const [name,state,address,zip,county,city]=payload.locations[loc];
        return {year:payload.start+i,name,state,address,zip,county,city,event,basis,direction,date,precision,signals,milestones,urls,note,
          groups:[nicu,neo,other].map(n=>payload.measurements[n]),ahaBasis,audit,panelSummary,record:hospital.id};
      });
      if(!groups.has(id))groups.set(id,[]);
      groups.get(id).push(...rows);
      if(!model.sites.has(id)){
        const r=rows.at(-1);
        model.sites.set(id,{site_id:id,hospital_name:r.name,state:r.state,city:r.city,county:r.county,street_address:r.address,zip_code:r.zip});
      }
    }
    return groups;
  }
  function filter(groups,state,query,year,event,basis){
    const matches=new Map(),terms=clean(query).trim().split(/\s+/).filter(Boolean);
    for(const [id,rows] of groups){
      if(terms.length && !rows.some(r=>terms.every(t=>clean([r.name,r.address,r.zip,r.county,r.city,r.state].join(' ')).includes(t))))continue;
      const selected=rows.filter(r=>(!state||r.state===state)&&(!year||r.year===Number(year))&&(!event||(basis==='audit'?r.audit?.[0]:r.event)===event)&&
        (!basis||(basis==='audit'?Boolean(r.audit):basis==='documented'?documented(r):basis==='survey'?r.basis==='AHA inference':r.basis==='Reviewed AHA signal')));
      if(selected.length)matches.set(id,selected.sort((a,b)=>b.year-a.year));
    }
    return matches;
  }
  function closures(rows){
    return rows.filter(r=>documented(r)&&r.event==='Closure').map(r=>({date:r.date,status:'documented',name:r.name,
      note:r.milestones[0]?.[2]||r.precision,url:r.urls[0]}));
  }
  function section(detail,rows,selectedRows,initialYear,profile){
    if(!rows?.length)return;
    const box=node('section',null,'annual-profile');detail.append(box);
    const byRecord=new Map();for(const r of rows){if(!byRecord.has(r.record))byRecord.set(r.record,[]);byRecord.get(r.record).push(r);}
    const first=selectedRows?.[0]||[...rows].filter(r=>r.note||documented(r)).sort((a,b)=>b.year-a.year)[0]||rows.at(-1);
    const record=node('select'),year=node('select'),body=node('div');
    box.append(node('h4','Hospital-year evidence'));
    if(byRecord.size>1){
      const label=node('label','Reporting record ');
      for(const [id,rs] of byRecord)selectOption(record,id,rs.at(-1).name+' · '+(rs.at(-1).address||rs.at(-1).city));
      label.append(record);box.append(label);
    }
    const yl=node('label','Year ');yl.append(year);box.append(yl,body);
    let selected=first.record;
    const status=y=>profile&&globalThis.NICUInventory?NICUInventory.statusAt(profile,String(y)):null;
    const yearLabel=r=>{
      const access=profile&&globalThis.NICUInventory?.studyAccessAt(profile,String(r.year));
      if(access?.nurseryReference || (profile?.markerKind==='nursery' && !access?.excluded && !access?.uncertain))return 'Level I nursery';
      if(access)return (access.uncertain?'NICU access unresolved':access.excluded?'Excluded from NICU access':'Included in NICU access')+ (access.date.length===4?' during the year':' at year end');
      const state=status(r.year);return state&&state.state!=='unknown'?state.label:change(r.event==='Established'?'No new event':r.event,r.direction);};
    function syncYears(prefer){
      const available=byRecord.get(selected).map(r=>r.year).sort((a,b)=>b-a);
      year.replaceChildren();
      for(const y of [...new Set(available)])selectOption(year,y,y+' · '+yearLabel(byRecord.get(selected).find(r=>r.year===y)));
      year.value=String(available.includes(Number(prefer))?prefer:available[0]);draw();
    }
    function draw(){
      const series=byRecord.get(selected);
      const r=series.find(r=>r.year===Number(year.value));body.replaceChildren();
      const summary=node('div',null,'annual-summary');body.append(summary);
      const operating=status(r.year);
      summary.append(node('strong',r.year+' · '+yearLabel(r)));
      const access=profile&&globalThis.NICUInventory?.studyAccessAt(profile,String(r.year));
      if(access)summary.append(node('p',(access.date.length===4?'Study access during the year: ':'Study access on December 31: ')+(access.nurseryReference?'Level I nursery':access.uncertain?'unresolved':access.excluded?'excluded':'included')+(access.level?' · Level '+access.level:'')+(access.beds?' · '+access.beds+' NICU beds':'')+'.'));
      if(operating){
        summary.append(node('p','NICU operating status at year end: '+operating.label));
        summary.append(node('p',operating.note));
        if(operating.event){summary.append(node('p','Status evidence: '+operating.event.date+' · '+operating.event.title+' · '+(operating.event.precision||'Source date')));citations(summary,operating.event.links.map(l=>l.url));}
        const level=NICUInventory.levelAt(profile,String(r.year));summary.append(node('p','Reported NICU level: '+level.text));citations(summary,level.urls);
        if(operating.state==='closed'||operating.state==='admissions_suspended')summary.append(node('p','Source measurements remain below as history; they do not establish reopening.'));
      }
      if(r.year===2024 && r.aha2024){
        summary.append(node('p','AHA highest neonatal level: '+(r.aha2024.level||'unreported')+'. '+(r.aha2024.staffing===1?'Only intensivists authorized to care for NICU patients.':'Closed staffing model unchecked or unavailable.')));
      }
      if(r.panelSummary){
        const [status,basis,privateFields]=r.panelSummary;
        if(status)summary.append(node('p','Workbook year-end assessment: '+status+(basis?' · '+basis:'')));
        if(privateFields.length)summary.append(node('p','The private workbook also contains undated inventory estimates for '+privateFields.join(', ')+'.','meta'));
      }
      summary.append(node('p','Hospital-year event: '+(r.event==='Established'?'No new qualifying event':change(r.event,r.direction))));
      if(r.event!=='Established')summary.append(node('p',labels[r.basis]));
      if(r.signals.length)summary.append(node('p','AHA survey year '+r.year+' · '+r.signals.map(s=>change(...s)).join(', ')));
      if(documented(r))summary.append(node('p','Independently supported date '+r.date+' · '+r.precision));
      else if(r.signals.length||r.basis==='AHA inference')summary.append(node('p','A clinical event date for this survey year has not been established.'));
      if(r.audit){
        const [signal,finding,date,difference,note,links,comparison,admin,adminLinks]=r.audit;
        const review=node('div',null,'annual-milestone');
        review.append(node('strong','Review of the '+r.year+' AHA survey '+signal.toLowerCase()+' signal'),node('p',finding));
        if(date){
          const gap=Number(difference);
          const timing=difference===''?'':gap===0?' · same calendar year':' · '+Math.abs(gap)+' '+(Math.abs(gap)===1?'year':'years')+(gap<0?' before':' after')+' AHA';
          review.append(node('p','Documented or related event · '+date+timing));
        }
        if(note)review.append(node('p',note));
        citations(review,links);
        if(admin){
          const panel=node('details');panel.append(node('summary','Administrative checks'),node('p',comparison),node('p',admin));citations(panel,adminLinks);review.append(panel);
        }
        summary.append(review);
      }
      if(r.note && (!r.audit || !r.note.startsWith(r.audit[4])))summary.append(node('p',r.note));
      for(const [date,title,note,links] of r.milestones){
        const line=node('div',null,'annual-milestone');
        line.append(node('strong',title||'Source record'),node('p',note));
        if(date && date!==r.date)line.append(node('small','Date attached to this source record · '+date));
        citations(line,links);summary.append(line);
      }
      if(r.urls.length)citations(summary,r.urls.filter(url=>!r.milestones.some(m=>m[3].includes(url))));
      const timeline=(profile?series:series.filter(x=>documented(x)||x.note||x.milestones.length||x.basis==='Reviewed AHA signal')).sort((a,b)=>a.year-b.year);
      if(timeline.length){
        const history=node('details');history.append(node('summary',profile?'Operating status by year and source reviews':'Documented changes and survey-date reviews ('+timeline.length+')'));
        for(const x of timeline){
          const b=node('button',x.year+' · '+yearLabel(x)+(x.basis==='Reviewed AHA signal'?' · reviewed survey year':''));
          b.type='button';b.onclick=()=>{year.value=String(x.year);draw();};history.append(b);
        }
        body.append(history);
      }
      body.append(node('p',[r.name,r.address,r.city,r.state,r.zip,r.county?'County '+r.county:''].filter(Boolean).join(' · '),'geo-card-meta'));
      const sources=node('details');sources.open=true;sources.append(node('summary','Sources for '+r.year));
      const aha=node('div');aha.append(node('strong','AHA survey'),node('p',r.signals.length?'Annual survey classification · '+r.signals.map(s=>change(...s)).join(', '):'No separate survey change recorded for this year.'),node('small',r.ahaBasis||'No survey basis recorded.'),node('br'));aha.append(node('p','The published AHA survey record contains reporting basis and change signals. Numeric survey bed counts and NICU levels are not included in this public export.'));citations(aha,[surveyLink]);sources.append(aha);
      ['NICU Data','Neonatology Solutions','Other public sources'].forEach((label,i)=>{
        const block=node('div');block.append(node('strong',label));
        if(!r.groups[i].length)block.append(node('p','No publicly linked level, beds or staffing value for this year.'));
        for(const [field,value,basis,urls] of r.groups[i]){
          const p=node('p');p.append(node('span',field[0].toUpperCase()+field.slice(1)+' · '+value),node('small',basis));
          p.append(node('small',basis.includes('assumed')?'Directory snapshot used for this estimate':basis.includes('carried')?'Value carried forward from the stated observation year':basis.includes('backfilled')?'Value backfilled from the stated later observation year':'Public observation in the stated source year'));
          citations(p,urls);block.append(p);
        }
        sources.append(block);
      });
      body.append(sources);
    }
    if(byRecord.size>1)record.value=selected;
    record.onchange=()=>{selected=record.value;syncYears(Number(year.value));};
    year.onchange=draw;syncYears(initialYear||first.year);
  }
  return {prepare,filter,closures,section,change};
})();
