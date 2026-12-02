'use strict';
async function loadMap(){
  const response=await fetch('campuses.json');
  if(!response.ok)throw Error(response.status);
  const {map,tables}=await response.json();
  if(globalThis.NICUAnnual){
    try{
      const annualResponse=await fetch('annual.json');
      if(!annualResponse.ok)throw Error(annualResponse.status);
      map.annual=await annualResponse.json();
    }catch{
      const option=document.querySelector('#geo-mode option[value="annual"]');
      option.disabled=true;option.textContent='Hospital years unavailable · reload to retry';
      document.getElementById('geo-mode').value='directory';
    }
  }
  for(const [table,[columns,values,rows]] of Object.entries(tables)){
    map[table]=rows.map(row=>Object.fromEntries(columns.map((key,i)=>[key,values[i][row[i]]])));
  }
  globalThis.NICUExplorer={data:map};
  const script=document.createElement('script');
  script.src='map.js';
  script.onerror=showError;
  document.body.append(script);
}
function showError(){
  document.getElementById('geo-view-help').textContent='The hospital map could not load. Refresh the page to try again.';
}
loadMap().catch(showError);
