'use strict';
(() => {
  const methods = {reported:'Reported facility coordinates', address:'Unique hospital street-address match', street:'Census street address (interpolated)', zip:'Approximate ZIP-area location'};
  const keyFor = r => r.site_id || [r.state, r.roster_key || r.hospital_name].join('|');
  const nicuLevel = level => String(level||'').split('/').some(x=>/^(?:[234]|II[A-C]?|III[A-C]?|IV|Intermediate|Community|Regional)$/i.test(x.trim()));
  function matchesLevel(observed, requested){
    if(observed===requested)return true;
    const tiers={II:'2',III:'3',IV:'4'};
    const match=/^(II[I]?|IV)[ABC]?$/.exec(observed||'');
    return Boolean(match && (requested===match[1] || requested===tiers[match[1]]));
  }
  const rosterSeen = r => /^listed_|^multiple_levels_in_month$/.test(r.basis) && Boolean(r.source_url);
  const observedLevels = r => [rosterSeen(r)?r.level:'',r.clinical_url?r.clinical_level_in_month:''].filter(nicuLevel);
  const qualified = r => r.operating_status_in_month!=='closure_effective' && (observedLevels(r).length>0 ||
    (!r.clinical_level_in_month && !r.level && ((r.clinical_url && ['open','service_reported','service_history_reported'].includes(r.operating_status_in_month)) || (r.beds_url && Number(r.reported_beds)>0))));
  const normalize = s => (s || '').toString().toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'');
  function closureIndex(data,canonical){
    const byCampus=new Map(), reviewed=new Set();
    const assertions=new Map(data.event_assertions.map(e=>[e.event_id,e]));
    const reviews=new Map((data.closure_reviews||[]).map(r=>[r.register_event_id,r]));
    const cases=new Map((data.closure_cases_2020_2023||[]).map(r=>[[r.site_id,r.date].join('|'),r]));
    const references=new Map(data.event_evidence.map(e=>[e.event_id,e]));
    function add(site,entry){
      const year=Number(entry.date.slice(0,4));
      if(!site || !(year>=2011 && year<=2023) || !entry.url)return;
      const id=canonical(site);
      if(!byCampus.has(id))byCampus.set(id,[]);
      byCampus.get(id).push(entry);
    }
    for(const r of data.dated_service_events){
      const bound=r.kind==='Closure documented by';
      if(!bound && r.kind!=='Closure')continue;
      if(r.register_event_id)reviewed.add(r.register_event_id);
      add(r.site_id,{status:'documented',date:r.date,bound,name:assertions.get(r.register_event_id)?.hospital_name_at_event||r.hospital_name,priorLevel:cases.get([r.site_id,r.date].join('|'))?.documented_prior_level??reviews.get(r.register_event_id)?.documented_prior_level??assertions.get(r.register_event_id)?.level_before??'',note:r.statement,url:r.source_url_1});
    }
    for(const r of data.event_assertions){
      if(r.event_type!=='Closure' || r.permanence!=='Permanent' || r.analysis_keep!=='1' || reviewed.has(r.event_id))continue;
      const ref=references.get(r.event_id), review=reviews.get(r.event_id);
      add(r.site_id,{status:'reported',date:r.event_year,name:r.hospital_name_at_event,priorLevel:review?.documented_prior_level || r.level_before || '',
        note:review?.statement || 'The event register lists a permanent NICU closure. Independent confirmation of the service end is pending.',
        url:review?.source_url_1||ref?.source_url_1||ref?.news_report_url});
    }
    return byCampus;
  }
  function visibleClosures(model,id,month,closureView,fromYear=''){
    return (model.closures.get(id)||[]).filter(e=>(!fromYear || e.date.slice(0,4)>=fromYear) && (closureView || e.status==='documented') && (!month || (!e.bound && e.date.slice(0,7)===month)));
  }
  function prepare(data) {
    const history = new Map(), months = new Map(), sites = new Map();
    const members=new Map(), overview=data.map_overview_evidence, locations={},names={};
    const canonical=id=>data.map_campuses[id]?.campus_id||id;
    for(const row of data.facility_directory){
      sites.set(row.site_id,row);
      const id=canonical(row.site_id);
      if(!members.has(id))members.set(id,[]);
      members.get(id).push(row.site_id);
    }
    for(const id of members.keys()){
      names[id]=data.map_campuses[id].campus_name;
      const anchor=data.map_campuses[id].point_site_id;
      if(data.map_geography.locations[anchor])locations[id]=data.map_geography.locations[anchor];
    }
    const archived = (data.directory_archive_observations||[]).filter(r=>r.site_id && r.listed_level).map(r=>({
      site_id:r.site_id,month:r.capture_date.slice(0,7),state:r.state,hospital_name:r.hospital_name,
      basis:'listed_directory_snapshot',level:r.listed_level,level_system:'Archived directory',source_url:r.source_url,
      evidence_date:r.capture_date,reported_beds:r.listed_beds,beds_definition:'Directory-reported beds'
    }));
    for (const r of [...data.ca_tx_facility_month_evidence,...data.additional_states_facility_month_evidence,...archived]) {
      if (!qualified(r)) continue;
      const key = canonical(keyFor(r));
      if (!history.has(key)) history.set(key,[]);
      history.get(key).push(r);
      if (!months.has(r.month)) months.set(r.month,new Set());
      months.get(r.month).add(key);
      if (!sites.has(key)) sites.set(key,{site_id:key,hospital_name:r.hospital_name,city:r.city,state:r.state});
    }
    for (const rows of history.values()) rows.sort((a,b)=>b.month.localeCompare(a.month));
    const closures=closureIndex(data,canonical), directory=new Set(Object.keys(overview));
    for(const [id,entries] of closures){
      for(const e of entries){
        if(e.status!=='documented')continue;
        directory.add(id);
        if(e.bound || e.date.length<7)continue;
        const m=e.date.slice(0,7);
        if(!months.has(m))months.set(m,new Set());
        months.get(m).add(id);
      }
    }
    const reviewedSites=new Set(data.dated_service_events.filter(r=>r.site_id && sites.has(r.site_id) && r.date>='2009' && r.date<'2026').map(r=>canonical(r.site_id)));
    for(const id of history.keys())reviewedSites.add(id);
    return {reviewedSites,history,months,sites,members,names,overview,directory:[...directory],locations,closures};
  }
  function filtered(model, filters) {
    const {month,state,level,query}=filters;
    const ids=filters.histories ? model.reviewedSites : filters.closureView ? model.closures.keys() : month ? model.months.get(month) || [] : model.directory;
    const terms=normalize(query).trim().split(/\s+/).filter(Boolean);
    const result=[];
    for (const id of ids) {
      const site=model.sites.get(id), st=site.state || model.locations[id]?.state;
      if (state && state!==st) continue;
      if(filters.closureView && !visibleClosures(model,id,month,true,filters.fromYear).length)continue;
      if (terms.length) {
        const searchable=normalize([model.names[id]||'',...visibleClosures(model,id,month,filters.closureView,filters.fromYear).map(e=>e.name),...(model.members.get(id)||[id]).map(i=>model.sites.get(i)).flatMap(s=>[s.hospital_name,s.street_address,s.city,st,s.zip_code,s.county])].join(' '));
        if (!terms.every(t=>searchable.includes(t))) continue;
      }
      const matchingClosureLevel=level && visibleClosures(model,id,month,false).some(e=>matchesLevel(e.priorLevel,level));
      if(level && filters.closureView && !visibleClosures(model,id,month,true,filters.fromYear).some(e=>matchesLevel(e.priorLevel,level)))continue;
      if (level && !filters.closureView && !matchingClosureLevel) {
        if (filters.histories && !model.history.get(id)?.some(r=>observedLevels(r).some(v=>matchesLevel(v,level)))) continue;
        if (!filters.histories && !month && !matchesLevel(model.overview[id]?.level,level)) continue;
        if (month && !model.history.get(id)?.some(r=>r.month===month && observedLevels(r).some(observed=>matchesLevel(observed,level)))) continue;
      }
      result.push(id);
    }
    return result.sort((a,b)=>model.sites.get(a).hospital_name.localeCompare(model.sites.get(b).hospital_name)||a.localeCompare(b));
  }
  globalThis.NICUMap={prepare,filtered,visibleClosures};
  if (typeof document==='undefined') return;
  const data=globalThis.NICUExplorer.data, geo=data.map_geography, model=prepare(data);
  const el=id=>document.getElementById(id);
  const make=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n;};
  const addOption=(node,value,label)=>node.add(new Option(label,value));
  const list=el('geo-list'),detail=el('geo-detail');
  const annualGroups=data.annual?NICUAnnual.prepare(data.annual,model):new Map();
  // Use the panel's clinical precision when the older closure register describes the same event.
  for(const [id,events] of model.closures){
    const rows=annualGroups.get(id);
    if(!rows)continue;
    for(const e of events){
      const dates=rows.filter(r=>r.event==='Closure' && r.basis.startsWith('Documented') && r.date && r.year===Number(e.date.slice(0,4)));
      if(e.status!=='documented' || new Set(dates.map(r=>r.date)).size!==1)continue;
      const r=dates[0],oldMonth=e.date.slice(0,7);
      if(e.date===r.date && !e.bound)continue;
      const oldDate=e.date,wasBound=e.bound;
      e.date=r.date;e.bound=false;
      e.note=r.precision+'. '+(r.milestones.find(m=>m[0]===r.date)?.[2]||r.milestones[0]?.[2]||e.note)+
        (oldDate===r.date?'':' Earlier register '+(wasBound?'upper bound':'source date')+' · '+oldDate+'.');
      e.url=r.urls[0]||e.url;
      if(!wasBound && oldMonth.length===7 && !events.some(x=>!x.bound && x.date.slice(0,7)===oldMonth) && !model.history.get(id)?.some(x=>x.month===oldMonth))
        model.months.get(oldMonth)?.delete(id);
      if(r.date.length>=7){
        const m=r.date.slice(0,7);
        if(!model.months.has(m))model.months.set(m,new Set());
        model.months.get(m).add(id);
      }
    }
  }
  const annual=()=>el('geo-mode').value==='annual';
  let annualMatches=new Map();
  const pageSize=12;
  let matches=[], group=null, active='', page=0;
  const month=()=>el('geo-mode').value==='monthly'?el('geo-month').value:'';
  const closureView=()=>['closures','closures2020'].includes(el('geo-mode').value);
  const fromYear=()=>el('geo-mode').value==='closures2020'?'2020':'';
  const eventsFor=id=>annual()?NICUAnnual.closures(annualMatches.get(id)||[]):visibleClosures(model,id,month(),closureView(),fromYear());
  const displayName=id=>annual()?annualMatches.get(id)[0].name:eventsFor(id)[0]?.name||model.names[id]||model.sites.get(id).hospital_name;
  const closureLabel=e=>(e.bound?'NICU closed by ':e.status==='documented'?'NICU closed ':'Closure awaiting confirmation · ')+e.date;
  const readable=n=>n.toLocaleString('en-US');
  function levels(){
    const m=month();
    if(el('geo-mode').value==='histories')return [...new Set([...model.history.values()].flatMap(rows=>rows.flatMap(observedLevels)))];
    if(closureView())return [...new Set([...model.closures.keys()].flatMap(id=>eventsFor(id)).map(e=>e.priorLevel).filter(Boolean))];
    const values=m ? [...(model.months.get(m)||[])].flatMap(id=>(model.history.get(id)||[]).filter(r=>r.month===m).flatMap(observedLevels)) :
      Object.values(model.overview).map(s=>s.level);
    for(const [id] of model.closures){
      for(const e of visibleClosures(model,id,m,false)){
        if(e.priorLevel)values.push(m?e.priorLevel:({II:'2',III:'3',IV:'4'}[e.priorLevel]||e.priorLevel));
      }
    }
    return [...new Set(values.filter(Boolean))];
  }
  function updateLevels(){
    const select=el('geo-level'),old=select.value;select.replaceChildren();addOption(select,'','All levels');
    for(const l of levels().sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})))addOption(select,l,l);
    if([...select.options].some(o=>o.value===old))select.value=old;
  }
  const positions=ids=>ids.map(id=>model.locations[id]).filter(Boolean).map(p=>[p.latitude,p.longitude]);
  const map=L.map('geo-canvas',{minZoom:2,maxZoom:19,zoomControl:false,zoomSnap:.25,preferCanvas:true});
  const usBounds=[[24.4,-125.2],[49.7,-66.6]];
  map.fitBounds(usBounds,{padding:[12,12],animate:false});
  const fallback=map.createPane('localGeography');fallback.style.zIndex=150;fallback.style.pointerEvents='none';
  const boundaryLayer=L.layerGroup().addTo(map);
  for(const state of Object.values(geo.states)){
    L.geoJSON(state.geometry,{pane:'localGeography',interactive:false,style:{color:'#91aaa2',weight:1,fillColor:'#e5ece7',fillOpacity:1}}).addTo(boundaryLayer);
  }
  const streetZoom=15;
  const tiles=L.tileLayer('https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/{z}/{y}/{x}',{
    minZoom:streetZoom,maxNativeZoom:16,maxZoom:19,attribution:'<a href="https://www.usgs.gov/programs/national-geospatial-program/national-map">USGS The National Map</a>'
  });
  map.attributionControl.setPrefix(false);
  map.attributionControl.addAttribution('<a href="https://www.census.gov/geographies/mapping-files.html">U.S. Census Bureau</a>');
  L.control.scale({imperial:true,metric:true,position:'bottomleft'}).addTo(map);
  const markers=L.layerGroup().addTo(map), roads=L.layerGroup().addTo(map);
  const failedTiles=new Set();
  function tileKey(e){return [e.coords.z,e.coords.x,e.coords.y].join('/');}
  function tileStatus(){el('geo-offline').hidden=map.getZoom()<streetZoom || (!failedTiles.size && navigator.onLine!==false);}
  tiles.on('tileerror',e=>{e.tile.style.visibility='hidden';failedTiles.add(tileKey(e));tileStatus();});
  tiles.on('tileunload tileload',e=>{failedTiles.delete(tileKey(e));tileStatus();});
  window.addEventListener('offline',tileStatus);window.addEventListener('online',()=>{tiles.redraw();tileStatus();});
  function updateStreetLayer(){
    if(map.getZoom()>=streetZoom){
      if(!map.hasLayer(tiles))tiles.addTo(map);
    }else if(map.hasLayer(tiles)){
      tiles.remove();
      failedTiles.clear();
    }
    tileStatus();
  }
  map.on('zoomend',updateStreetLayer);
  updateStreetLayer();
  let roadIndex, loadingRoads;
  function drawLocalRoads(){
    roads.clearLayers();
    if(map.getZoom()<streetZoom)return;
    if(!data.map_roads){
      loadingRoads ??= fetch('streets.json').then(response=>{
        if(!response.ok)throw Error(response.status);
        return response.json();
      }).then(value=>{data.map_roads=value;drawLocalRoads();}).catch(()=>{loadingRoads=null;});
      return;
    }
    if(!roadIndex){
      roadIndex=[];
      for(const [kind,name,paths] of data.map_roads.roads){
        for(const path of paths){
          let west=180,east=-180,south=90,north=-90;
          for(const [lon,lat] of path){west=Math.min(west,lon);east=Math.max(east,lon);south=Math.min(south,lat);north=Math.max(north,lat);}
          roadIndex.push({kind,name,path,west,east,south,north});
        }
      }
    }
    const b=map.getBounds(),labels=new Set(),cells=new Set();
    for(const r of roadIndex){
      if(r.east<b.getWest()||r.west>b.getEast()||r.north<b.getSouth()||r.south>b.getNorth())continue;
      L.polyline(r.path.map(([lon,lat])=>[lat,lon]),{pane:'localGeography',interactive:false,color:r.kind===2?'#b4b8ac':'#b69b6f',weight:r.kind===2?1.8:3}).addTo(roads);
      if(!r.name||labels.has(r.name))continue;
      const [lon,lat]=r.path[Math.floor(r.path.length/2)],point=L.latLng(lat,lon);
      if(!b.contains(point))continue;
      const xy=map.latLngToContainerPoint(point),cell=[Math.floor(xy.x/115),Math.floor(xy.y/32)].join('/');
      if(cells.has(cell))continue;
      cells.add(cell);labels.add(r.name);
      const text=make('span',r.name,'local-road-name');
      L.marker(point,{pane:'localGeography',interactive:false,keyboard:false,icon:L.divIcon({className:'road-label',html:text,iconSize:[1,1]})}).addTo(roads);
    }
  }
  function fit(){
    const st=el('geo-state').value;
    const pts=positions(matches);
    if(pts.length && (st || closureView() || month() || el('geo-search').value.trim() || el('geo-level').value)){
      map.fitBounds(L.latLngBounds(pts),{padding:[30,30],maxZoom:11,animate:false});
    } else if(st && geo.states[st]){
      const outline=L.geoJSON(geo.states[st].geometry);
      map.fitBounds(outline.getBounds(),{padding:[12,12],animate:false});
    } else map.fitBounds(usBounds,{padding:[12,12],animate:false});
  }
  function focus(p){
    if(p)map.setView([p.latitude,p.longitude],p.method==='zip'?11:Math.max(map.getZoom(),16),{animate:false});
  }
  function paint(){
    markers.clearLayers();
    const z=map.getZoom(),b=map.getBounds().pad(.12),groups=new Map();
    for(const id of matches){
      const p=model.locations[id];if(!p||!b.contains([p.latitude,p.longitude]))continue;
      const xy=map.project([p.latitude,p.longitude],z);
      const k=z<13?[Math.floor(xy.x/43),Math.floor(xy.y/43)].join('/'):[p.latitude,p.longitude].join('/');
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(id);
    }
    for(const ids of groups.values()){
      const pts=positions(ids),first=pts[0],same=pts.every(p=>p[0]===first[0]&&p[1]===first[1]);
      const location=same?first:L.latLngBounds(pts).getCenter();
      const multiple=ids.length>1,p=model.locations[ids[0]];
      const events=ids.map(eventsFor);
      const documented=events.filter(rows=>rows.some(r=>r.status==='documented')).length;
      const reported=events.filter(rows=>rows.length && rows.every(r=>r.status==='reported')).length;
      const label=multiple ? [documented&&documented+' documented',reported&&reported+' awaiting confirmation'].filter(Boolean).join(' · ') :
        events[0].map(closureLabel).join(' · ');
      const locationName=multiple?ids.length+(same?' listings at this map point':' campus listings'):displayName(ids[0]);
      const name=[locationName,label].filter(Boolean).join(' · ');
      const face=make('span',multiple?String(ids.length):'',multiple?'cluster-face':'pin-face '+p.method);
      if(documented===ids.length)face.classList.add('closure-documented');
      else if(reported===ids.length)face.classList.add('closure-reported');
      else if(documented||reported){
        face.classList.add('closure-mixed');
        face.append(make('sup',String(documented||reported),documented?'closure-badge':'closure-badge reported-badge'));
      }
      if(ids.includes(active))face.classList.add('selected');
      const size=multiple?32:20;
      const marker=L.marker(location,{title:name,alt:name,keyboard:true,zIndexOffset:ids.includes(active)?1500:multiple?100:0,
        icon:L.divIcon({className:'hospital-pin',html:face,iconSize:[size,size],iconAnchor:[size/2,size/2]})}).addTo(markers);
      marker.bindTooltip(make('span',multiple?name:name+' · '+methods[p.method]),{direction:'top',offset:[0,-8]});
      marker.on('click',()=>{
        if(!multiple){show(ids[0]);return;}
        if(!same){map.fitBounds(L.latLngBounds(pts),{padding:[40,40],maxZoom:17,animate:false});return;}
        focus(p);group=ids.slice();active='';page=0;showList();paint();
      });
    }
  }
  map.on('moveend',()=>{drawLocalRoads();paint();});
  function showList(){
    detail.hidden=true;el('geo-browse').hidden=false;list.replaceChildren();
    const ids=group || matches;const mapped=ids.filter(id=>model.locations[id]).length;
    el('geo-list-title').textContent=group?'At this location':annual()?'Hospitals in the annual panel':'Hospital campuses';
    el('geo-count').textContent=readable(ids.length)+(annual()?' hospital listings · ':' campus listings · ')+readable(mapped)+' mapped · '+readable(ids.length-mapped)+' without a map point';
    if(annual()){
      const total=ids.reduce((n,id)=>n+annualMatches.get(id).length,0);
      el('geo-count').textContent+=' · '+readable(total)+' hospital-years';
    }
    if(group){const back=make('button','Show all results','geo-back');back.onclick=()=>{group=null;page=0;showList();};list.append(back);}
    for(const id of ids.slice(page*pageSize,(page+1)*pageSize)){
      const s=model.sites.get(id);const b=make('button',displayName(id));
      if(annual()){
        const rows=annualMatches.get(id),r=rows[0];
        b.append(make('small',r.year+' · '+NICUAnnual.change(r.event,r.direction)+(rows.length>1?' · '+rows.length+' matching hospital-years':'')));
      }
      if(!annual())for(const e of eventsFor(id))b.append(make('small',closureLabel(e),'closure-label'));
      b.append(make('small',[group?s.street_address:'',s.city,s.state,s.zip_code].filter(Boolean).join(' · ')+(model.locations[id]?'':' · No map point')));b.onclick=()=>show(id);list.append(b);
    }
    if(!ids.length)list.append(make('p','No records match these filters.'));
    const pages=Math.max(1,Math.ceil(ids.length/pageSize));el('geo-page').textContent=(page+1)+' / '+pages;
    el('geo-prev').disabled=page===0;el('geo-next').disabled=page+1>=pages;
  }
  function link(parent,url,label){
    if(!/^https?:\/\//i.test(url || ''))return;
    const a=make('a',label);a.href=url;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);
  }
  function show(id){
    const s=model.sites.get(id),p=model.locations[id],m=month();
    active=id;focus(p);detail.hidden=false;el('geo-browse').hidden=true;detail.replaceChildren();
    const back=make('button','← Hospital results','geo-back');back.onclick=()=>{active='';showList();paint();};detail.append(back,make('h3',displayName(id)));
    if(annualGroups.has(id)){
      const monthlyYear=m?Number(m.slice(0,4)):0;
      const selectedYear=annual()?el('annual-year').value:monthlyYear>=2011 && monthlyYear<=2024?monthlyYear:null;
      NICUAnnual.section(detail,annualGroups.get(id),annual()?annualMatches.get(id):null,selectedYear);
    }
    if(annual() && !model.members.has(id)){
      if(p){
        detail.append(make('p',methods[p.method]+' · '+p.latitude.toFixed(5)+', '+p.longitude.toFixed(5),'geo-card-meta'));
        link(detail,p.source,p.detail);
      }else detail.append(make('p','No single mapped campus could be linked to this reporting record.','geo-card-meta'));
      detail.parentNode.scrollTop=0;paint();return;
    }
    detail.append(make('p',[s.street_address,s.city,s.state,s.zip_code].filter(Boolean).join(', ') || 'Address unavailable','geo-card-meta'));
    if(!annual())for(const e of eventsFor(id)){
      const box=make('div',undefined,'closure-details');
      box.append(make('strong',closureLabel(e)),make('p',e.note));
      link(box,e.url,'Closure source');detail.append(box);
    }
    const memberIds=model.members.get(id)||[id];
    const profile=NICUHospitalProfile.render(id,memberIds);
    detail.append(profile.querySelector('.service-history-brief'));
    if(s.county)detail.append(make('p','County: '+s.county,'geo-card-meta'));
    detail.append(make('p',p ? methods[p.method]+(p.method==='zip'?' · ZIP '+s.zip_code:'') : 'Location unavailable','geo-card-meta'));
    if(p)detail.append(make('p','Latitude '+p.latitude.toFixed(5)+' · Longitude '+p.longitude.toFixed(5),'geo-card-meta'),make('p',p.detail,'geo-card-meta'));
    const links=make('div',undefined,'geo-card-links');link(links,s.directory_url,'Directory source');if(p)link(links,p.source,'Location source');detail.append(links);
    if(!m && model.overview[id]){
      const e=model.overview[id];
      const basis=make('p','Level '+e.level+' · '+e.basis+' ','geo-card-meta');
      for(const u of new Set(e.sources.map(x=>x.url)))link(basis,u,'Evidence');
      detail.append(basis);
      if(s.directory_level_snapshot || s.directory_beds_snapshot){
        detail.append(make('h4','Directory snapshot'),make('p','Level: '+(s.directory_level_snapshot||'unknown')+' · Beds: '+(s.directory_beds_snapshot||'unknown'),'geo-card-meta'));
        if(s.directory_observed_date)detail.append(make('p','Directory observation: '+s.directory_observed_date,'geo-card-meta'));
      }
    }
    if(memberIds.length>1){
      const group=make('details',undefined,'geo-history');group.append(make('summary',memberIds.length+' source records for this campus'));
      for(const member of memberIds){
        const record=model.sites.get(member),point=geo.locations[member];
        group.append(make('p',record.hospital_name+' · '+record.street_address));
        if(point){group.append(make('small',methods[point.method]+' · '+point.latitude.toFixed(5)+', '+point.longitude.toFixed(5)+' '));link(group,point.source,'Coordinate source');}
        link(group,record.directory_url,'Directory record');
        const rule=data.map_campuses[member].match;
        if(rule && rule.startsWith('https:'))link(group,rule,'Campus identity source');
      }
      detail.append(group);
    }
    detail.append(profile);
    const rows=m?(model.history.get(id)||[]).filter(r=>r.month===m):[];
    if(m)detail.append(make('h4','Selected month · '+m));
    if(m&&!rows.length&&!eventsFor(id).length)detail.append(make('p','No dated state-roster or clinical record linked here.','geo-card-meta'));
    for(const r of rows){
      const line=make('details',undefined,'geo-history');
      const lv=r.clinical_level_in_month||r.level;
      line.append(make('summary',[r.month,lv?'Level '+lv:'Level unknown',r.reported_beds!==''?r.reported_beds+' beds':''].filter(Boolean).join(' · ')));
      if(rows.length===1||m)line.open=true;
      for(const text of [r.operating_status_in_month?.replaceAll('_',' '),r.level?'Roster classification: '+r.level+' · '+r.level_system:'',r.beds_definition,r.clinical_note])if(text)line.append(make('p',text));
      const seen=new Set();for(const [u,l] of [[r.clinical_url,'Clinical source'],[r.beds_url,'Bed source'],[r.source_url,'Roster source'],[r.second_source_url,'Second roster source'],[r.corroborating_url,'Corroborating source']])if(u&&!seen.has(u)){link(line,u,l);seen.add(u);}
      detail.append(line);
    }
    detail.parentNode.scrollTop=0;paint();
  }
  function refresh(resetMap=true){
    if(annual()){
      annualMatches=NICUAnnual.filter(annualGroups,el('geo-state').value,el('geo-search').value,el('annual-year').value,el('annual-event').value,el('annual-basis').value);
      matches=[...annualMatches.keys()].sort((a,b)=>displayName(a).localeCompare(displayName(b))||a.localeCompare(b));
    }else matches=filtered(model,{histories:el('geo-mode').value==='histories',closureView:closureView(),fromYear:fromYear(),month:month(),state:el('geo-state').value,level:el('geo-level').value,query:el('geo-search').value});
    active='';group=null;page=0;if(resetMap)fit();showList();paint();
    el('geo-level').parentElement.hidden=annual();
    if(el('annual-controls'))el('annual-controls').hidden=!annual();
    el('geo-pending-key').hidden=!closureView();
    el('geo-view-help').textContent=el('geo-mode').value==='histories'?'Select a campus for its dated history. The level filter uses dated observations across the study period.':closureView()?'Filled red marks a documented NICU closure. A red outline marks a register entry awaiting confirmation. Select a campus for its date and source.':month()?'Choose a month to see campuses with dated state, hospital or directory evidence. A missing pin means this view has no qualifying observation to display.':'The directory includes listed NICUs and documented closures from 2011–2023. Choose the closures view to isolate those campuses and see reports awaiting confirmation. Search by hospital, city or ZIP in either view.';
    el('geo-foot').textContent=el('geo-mode').value==='histories'?'A point identifies a campus with historical evidence. Each profile distinguishes clinical events, dated observations and state certificate entries.':closureView()?(fromYear()||'2011')+'–2023 inclusive. The map counts each campus once. Temporary interruptions and relocations have their own entries in the service histories.':month()?'State, hospital and archived directory observations for the selected month. A directory capture dates the listing only. Red marks a documented closure in that month. The map uses available directory locations. Other source series are in the tables below.':'This overview includes Level II–IV listings and documented closures. Green marks other listings. Dates and sources appear in each profile. ZIP markers show an approximate location.';
    annualHelp();
  }
  function annualHelp(){
    if(!annual())return;
    el('geo-view-help').textContent='Select a hospital to compare its AHA survey year with the independently documented date. Choose All evidence to search every reporting hospital. Each linked hospital has one point across years and sources. Unresolved locations stay in the results list.';
    el('geo-foot').textContent='Filled red marks a documented interruption, closure or transfer out of a campus classified as Closure in the selected years. A hospital may later have reopened. Other markers show location precision.';
  }
  if(annualGroups.size){
    for(let y=2024;y>=2011;y--)addOption(el('annual-year'),y,y);
    for(const id of ['annual-year','annual-event','annual-basis'])el(id).onchange=()=>{refresh();};
    const extra=new Set([...annualGroups.values()].flat().map(r=>r.state).filter(st=>st&&!geo.states[st]));
    for(const st of [...extra].sort())addOption(el('geo-state'),st,st==='PR'?'Puerto Rico':st);
  }
  for(const [st,state] of Object.entries(geo.states).sort((a,b)=>a[1].name.localeCompare(b[1].name)))addOption(el('geo-state'),st,state.name);
  for(let y=2009;y<=2025;y++)for(let i=1;i<=12;i++){const v=y+'-'+String(i).padStart(2,'0');addOption(el('geo-month'),v,v);}
  el('geo-month').value='2025-12';updateLevels();
  for(const id of ['geo-state','geo-level'])el(id).onchange=()=>refresh();
  for(const id of ['geo-mode','geo-month'])el(id).onchange=()=>{el('geo-month-wrap').hidden=!month();updateLevels();refresh();};
  el('geo-search').oninput=()=>refresh();
  el('geo-prev').onclick=()=>{page--;showList();};el('geo-next').onclick=()=>{page++;showList();};
  el('geo-fit').onclick=fit;el('geo-in').onclick=()=>map.zoomIn();el('geo-out').onclick=()=>map.zoomOut();
  for(const st of ['AK','HI'])el('geo-'+st).onclick=()=>{el('geo-state').value=st;refresh();};
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>map.invalidateSize()).observe(el('geo-canvas'));
  refresh();
})();
