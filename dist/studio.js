'use strict';
const $=id=>document.getElementById(id), art=$('art'), crop=$('crop'), clamp=(n,a,b)=>Math.min(b,Math.max(a,n)), pad=n=>String(n).padStart(2,'0');
const blank=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const ctx=c=>c.getContext('2d',{willReadFrequently:true});
const imgFrom=url=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});
const readFile=file=>new Promise((ok,no)=>{let r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(file)});
const dialog=id=>$(id).showModal(), msg=(t)=>{clearTimeout(msg.timer);$('toast').textContent=t;msg.timer=setTimeout(()=>$('toast').textContent='',3300)};
let project={title:'Untitled chapter',index:0,pages:[]}, tool='pen', viewOriginal=false, mask=null, gesture=null, panelDrag=null, textDrag=null, activeText=null, lasso=null, lassoDraft=null, lassoDrag=null, cropData=null, cameraStream=null, timer=null, lastFrame=0, optionFrame=0, gestureFrame=0, undoSteps=[], redoSteps=[];
const caches=new WeakMap(), getPage=()=>project.pages[project.index];
const narrow=matchMedia('(max-width:680px)');
let mode='draw',inspectorOpen=false,mobilePanel='context',desktopLayersOpen=true,desktopContextOpen=true,scanOptionsOpen=true,chapterFrame=0;
let deskFocus=false,deskStripOpen=false;
let pageCopy=null,copyJob=false,placement=null;
const thumbnails=new WeakMap(), cutoutBitmaps=new WeakMap(), cutoutLoads=new WeakMap();
const letteringFonts={comic:'700 SIZEpx "Comic Neue", sans-serif',action:'400 SIZEpx Bangers, sans-serif',hand:'700 SIZEpx Kalam, sans-serif',marker:'400 SIZEpx "Permanent Marker", sans-serif',classic:'700 SIZEpx system-ui, sans-serif'};
const fontReady=Promise.all(Object.values(letteringFonts).slice(0,4).map(font=>document.fonts.load(font.replace('SIZE','32')).catch(()=>[])));

const modeCopy={scan:['Scan desk','Capture and clean one page at a time.'],draw:['Drawing desk','Your page, front and center.']};
let selectedPanel=null,panelEdit=null,panelClip=null,scanCompare=false,scanQueue=[],scanSerial=0,batchState=null,batchBusy=false,cropClosing=0, onboarding=false,sampleReturn=null;
const contexts={pen:'Pen settings',erase:'Eraser settings',fill:'Fill settings',select:'Selection',text:'Text settings',panel:'Panel settings'};
function attachToolSlots(){
 const phone=narrow.matches,toolSlot=$(phone?'mobileToolSlot':'desktopToolSlot');
 toolSlot.append($('toolbelt'),$('scanActions'));
 $(phone?'mobileActionSlot':'desktopPageSlot').append($('stageActions'));
 $(phone?'mobileInspectorSlot':'desktopInspectorSlot').append($('controls'));
 $(phone?'mobileViewSlot':'desktopViewSlot').append($('viewbar'));
}
function updateToolPanels(){
 const phone=narrow.matches,scan=mode==='scan',chapter=mode==='chapter';
 const layers=!scan&&(phone?mobilePanel==='layers':desktopLayersOpen);
 const properties=!scan&&(phone?mobilePanel==='context':desktopContextOpen);
 const inspector=!chapter&&!onboarding&&!deskFocus&&(phone?inspectorOpen:scan?scanOptionsOpen:layers||properties);
 $('desktopDock').hidden=phone||chapter||deskFocus;
 $('mobileDeskDock').hidden=!phone||chapter||deskFocus;
 $('deskRailLabel').textContent=scan?'CAPTURE':'TOOLS';
 $('stage').dataset.inspector=String(inspector);
 $('stage').dataset.panes=!scan&&properties&&layers?'both':'single';
 document.body.dataset.deskFocus=String(deskFocus);
 $('controls').hidden=!inspector;
 $('inspectorTitle').textContent=scan?'Scan cleanup':layers&&properties?'Drawing inspector':layers?'Layers':contexts[tool];
 $('settingsToggle').hidden=scan||chapter;
 $('settingsToggle').setAttribute('aria-expanded',String(inspector&&properties));
 $('settingsToggle').setAttribute('aria-controls','contextTools');
 $('settingsToggle').textContent='Tool settings';
 $('scanPanel').hidden=!scan;syncBatchUI();$('drawPanel').hidden=scan;
 $('inspectToggle').textContent=scan?'Cleanup':'Layers';
 $('inspectToggle').setAttribute('aria-controls',scan?'scanPanel':'layersPanel');
 $('inspectToggle').setAttribute('aria-expanded',String(inspector&&(scan||layers)));
 $('contextTools').hidden=!properties;
 $('layersPanel').hidden=!layers;
 $('showLayers').setAttribute('aria-pressed',String(layers));
 $('showContext').setAttribute('aria-pressed',String(properties));
 $('showContext').textContent='Tool settings';
 $('toolContextName').textContent=contexts[tool];
 $('brushPanel').hidden=tool!=='pen';
 $('eraserPanel').hidden=tool!=='erase';
 $('fillPanel').hidden=tool!=='fill';
 $('selectPanel').hidden=tool!=='select';
 $('textPanel').hidden=tool!=='text';
 $('panelSettings').hidden=tool!=='panel';
 $('deskFocus').setAttribute('aria-pressed',String(deskFocus));
 $('deskFocus').title=deskFocus?'Restore the workspace':'Focus on the canvas';
 $('deskFocus').querySelector('span').textContent=deskFocus?'Restore':'Focus';
 $('deskPages').hidden=deskFocus||chapter||onboarding||!project.pages.length;
 if(tool==='panel')syncPanelSettings();
 if(tool==='text')syncTextPanel();
}
function setInspector(open,jump=false){
 inspectorOpen=open;updateToolPanels();
 if(open&&narrow.matches)requestAnimationFrame(mobileCanvasFocus);
}
function chooseTool(next){
 if(hand||spaceHand){hand=false;spaceHand=false;handState()}
 if(tool!==next){clearLasso(false);hideStrokeCursor();panelDrag=null;newFrameArmed=false}tool=next;document.body.dataset.tool=tool;
 for(const b of $('tools').children)b.setAttribute('aria-pressed',String(b.dataset.tool===tool));
 updateToolPanels();editHint();render();
}
function setMode(next){
 $('chapterMore').open=false;
 if(onboarding){showWelcome();return}
 document.body.dataset.home='false';$('export').hidden=false;
 if(mode!==next){inspectorOpen=false;deskFocus=false}
 if(mode!==next){scanCompare=false;$('compareScan').setAttribute('aria-pressed','false');clearLasso(false);hideStrokeCursor();panelDrag=null}mode=next;document.body.dataset.mode=next;
 for(const b of document.querySelectorAll('.modebar button'))b.setAttribute('aria-pressed',String(b.dataset.mode===next));
 const chapter=next==='chapter',scan=next==='scan';$('chapter').hidden=!chapter;$('stage').hidden=chapter;
 $('toolbelt').hidden=scan;$('scanActions').hidden=!scan;$('source').hidden=!scan;$('fit').hidden=!scan;
 if(!chapter){const [title,sub]=modeCopy[next];$('workTitle').textContent=title;$('workSubtitle').textContent=sub;
  if(next==='draw'&&viewOriginal){viewOriginal=false;$('source').setAttribute('aria-pressed','false');render()}
  editHint();render();
 }else{pageUI()}
 if(!chapter)chapterFrame++;
 updateToolPanels();syncDeskPages();
}
attachToolSlots();updateToolPanels();narrow.addEventListener('change',()=>{attachToolSlots();updateToolPanels()});
document.querySelectorAll('.modebar button').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));
function openMobilePane(pane){
 const open=!inspectorOpen||mobilePanel!==pane;
 mobilePanel=pane;setInspector(open,true);
}
$('inspectToggle').onclick=()=>{
 if(narrow.matches){openMobilePane(mode==='scan'?'cleanup':'layers');return}
 if(mode==='scan')scanOptionsOpen=!scanOptionsOpen;else desktopLayersOpen=!desktopLayersOpen;
 updateToolPanels();
};
$('settingsToggle').onclick=()=>{
 if(narrow.matches){openMobilePane('context');return}
 desktopContextOpen=!desktopContextOpen;updateToolPanels();
};
$('closeInspector').onclick=()=>{
 if(narrow.matches){setInspector(false);if(document.activeElement?.tagName==='TEXTAREA')document.activeElement.blur();return}
 if(mode==='scan')scanOptionsOpen=false;
 else desktopLayersOpen=desktopContextOpen=false;
 updateToolPanels();
};
$('showLayers').onclick=()=>{mobilePanel='layers';updateToolPanels()};
$('showContext').onclick=()=>{mobilePanel='context';updateToolPanels()};
$('deskFocus').onclick=()=>{
 deskFocus=!deskFocus;inspectorOpen=false;updateToolPanels();
 requestAnimationFrame(()=>{syncCanvasView();render()});
};
function deskPage(index,focus=false){
 if(batchBusy){msg('Let the batch finish before switching pages.');return}
 if(index<0||index>=project.pages.length||index===project.index)return;
 selectPage(index);save();
 if(focus)$('deskPageStrip').querySelector('[aria-current="page"]')?.focus({preventScroll:true});
}
function syncDeskPages(){
 const strip=$('deskPageStrip'),n=project.pages.length,i=project.index;
 $('deskPages').hidden=deskFocus||mode==='chapter'||onboarding||!n;
 $('deskPrevPage').disabled=i<=0;$('deskNextPage').disabled=i>=n-1;
 $('deskPagePicker').textContent='Page '+pad(i+1)+' / '+pad(n);
 $('deskPagePicker').setAttribute('aria-expanded',String(deskStripOpen));
 $('deskPagePicker').setAttribute('aria-label',(deskStripOpen?'Hide':'Show')+' chapter pages, page '+(i+1)+' of '+n);
 strip.hidden=!deskStripOpen;
 if(!deskStripOpen||!n)return;
 const pageNames=JSON.stringify(project.pages.map(q=>q.name));
 if(strip.dataset.names!==pageNames){
  strip.dataset.names=pageNames;
  strip.replaceChildren(...project.pages.map((p,index)=>{
   const b=button(pad(index+1),()=>deskPage(index,true),'Open page '+(index+1)+' · '+p.name);
   b.setAttribute('aria-label',b.title);return b;
  }));
 }
 for(let j=0;j<strip.children.length;j++){
  const b=strip.children[j];if(j===i)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 }
 const active=strip.children[i];
 if(active&&strip.clientWidth){if(active.offsetLeft<strip.scrollLeft)strip.scrollLeft=active.offsetLeft;else if(active.offsetLeft+active.offsetWidth>strip.scrollLeft+strip.clientWidth)strip.scrollLeft=active.offsetLeft+active.offsetWidth-strip.clientWidth}
}
$('deskPrevPage').onclick=()=>deskPage(project.index-1);
$('deskNextPage').onclick=()=>deskPage(project.index+1);
$('deskPagePicker').onclick=()=>{deskStripOpen=!deskStripOpen;syncDeskPages()};
$('deskChapter').onclick=()=>setMode('chapter');
const page=(image=null,w=960,h=1320,name='Blank page')=>({image,original:image,w,h,name,removeRules:false,threshold:157,weight:0,tone:65,light:true,ink:true,pencil:true,layers:[{name:'Background',show:true,ops:[]}],layer:0,stackVersion:2});
const db=new Promise(resolve=>{try{const r=indexedDB.open('inkfold-local',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null)}catch{resolve(null)}});
const storageId=p=>p.id??=(crypto.randomUUID?.()??(Date.now()+'-'+Math.random().toString(36).slice(2)));
const chapterKey=id=>'chapter:'+id,historyKey=id=>'history:'+id;
const lastAutoCheckpoint=new Map();
async function readProject(){
 const id=await recoveryRead('activeChapterId');
 if(typeof id==='string'){
  const p=await recoveryRead(chapterKey(id));if(validProject(p))return p;
 }
 return recoveryRead('chapter');
}
function saveStatus(text,error=false){$('save').textContent='● '+text;$('save').dataset.error=String(error)}
function save(){
 if(onboarding||sampleReturn)return;
 if(getPage()&&mode!=='chapter')thumbnails.delete(getPage());
 clearTimeout(timer);saveStatus('SAVING LOCALLY');timer=setTimeout(writeProject,300);
}
function appendRecovery(store,p){
 const id=storageId(p),q=store.get(historyKey(id));
 q.onsuccess=()=>{
  const now=Date.now(), prior=(q.result||[]).filter(x=>Number.isFinite(x.time));
  const key='recovery-'+id+'-'+now+'-'+Math.random().toString(36).slice(2);
  const meta={key,time:now,title:p.title,count:p.pages.length,chapterId:id};
  store.put(p,key);
  for(const old of prior.slice(2))store.delete(old.key);
  store.put([meta,...prior.slice(0,2)],historyKey(id));
 };
}
async function writeProject(){
 const p=project;
 if(!validProject(p)||onboarding||sampleReturn)return true;
 const d=await db;if(!d){saveStatus('BACKUP NEEDED',true);return false}
 try{
  const id=storageId(p);
  await new Promise((yes,no)=>{
   const t=d.transaction('state','readwrite'),s=t.objectStore('state'),q=s.get('chaptersIndex');
   s.put(p,chapterKey(id));
   if(project===p&&!onboarding&&!sampleReturn)s.put(id,'activeChapterId');
   q.onsuccess=()=>{
    const meta={id,title:p.title,count:p.pages.length,time:Date.now()};
    s.put([meta,...(q.result||[]).filter(x=>x.id!==id)],'chaptersIndex');
   };
   t.oncomplete=yes;t.onabort=t.onerror=no;
  });
  if(project===p&&!onboarding&&!sampleReturn)saveStatus('SAVED ON THIS DEVICE');
  if(Date.now()-(lastAutoCheckpoint.get(id)||0)>300000){lastAutoCheckpoint.set(id,Date.now());checkpointProject(p).catch(()=>{})}
  return true;
 }catch{if(project===p)saveStatus('SAVE FAILED · BACK UP',true);return false}
}
async function checkpointProject(p){
 if(!validProject(p))return;
 const d=await db;if(!d)throw Error();
 return new Promise((ok,no)=>{
  const t=d.transaction('state','readwrite');appendRecovery(t.objectStore('state'),p);
  t.oncomplete=ok;t.onabort=t.onerror=()=>no(Error('Could not save recovery point.'));
 });
}
async function recoveryRead(key){
 const d=await db;if(!d)return null;
 return new Promise(resolve=>{
  const r=d.transaction('state').objectStore('state').get(key);
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null);
 });
}
function openChapter(p){
 if(scanQueue.length&&!confirm('Opening another chapter will discard the photos still waiting to import. Continue?'))return;
 if(!batchBusy)clearBatch();
 if(sampleReturn){sampleReturn=null;$('exitSample').hidden=true}
 clearTimeout(timer);storageId(p);project=upgradeProject(p);undoSteps=[];redoSteps=[];onboarding=false;$('welcome').hidden=true;
 panelClip=null;selectedPanel=null;activeText=null;
 setMode('draw');chooseTool('pen');selectPage(project.index);save();
}
async function keepCurrent(makeCheckpoint=false){
 if(batchBusy){msg('Let the batch finish before switching chapters.');return false}
 if(!validProject(project)||sampleReturn||onboarding)return true;
 clearTimeout(timer);
 if(!await writeProject()){msg('Could not save this chapter. Download a backup before switching.');return false}
 if(makeCheckpoint)try{await checkpointProject(project)}catch{msg('Could not make a recovery point. Download a backup first.');return false}
 return true;
}
function backupProject(p){return new Blob([JSON.stringify({version:1,project:p})],{type:'application/json'})}
function downloadChapter(p){const n=p.title.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').slice(0,48)||'inkfold-chapter';download(backupProject(p),n+'.inkfold.json')}
async function showRecovery(id=null){
 if(typeof id!=='string')id=!onboarding&&!sampleReturn&&project.id?project.id:null;
 const items=await recoveryRead(id&&id!=='legacy'?historyKey(id):'recoveryIndex')||[],list=$('recoveryList');list.replaceChildren();
 for(const item of items){
  const row=box('recoveryEntry'),label=document.createElement('span');
  label.textContent=item.title+' · '+item.count+' pages · '+new Date(item.time).toLocaleString();
  const restore=button('Restore',async()=>{
   const p=await recoveryRead(item.key);if(!validProject(p)){msg('This recovery point is no longer available.');return}
   if(!confirm('Restore this saved version? The current version will be kept as a recovery point.'))return;
   if(!await keepCurrent(true))return;
   // Opening a recovery from another chapter must not silently replace its latest saved copy.
   if((p.id&&!sampleReturn&&!onboarding&&p.id!==project.id)||(p.id&&onboarding)){
    delete p.id;p.title=(p.title+' (recovered copy)').slice(0,55);
   }
   $('recoveryDialog').close();openChapter(p);msg('Recovery point restored.');
  });
  const backup=button('Download backup',async()=>{const p=await recoveryRead(item.key);if(validProject(p))downloadChapter(p)});
  row.append(label,restore,backup);list.append(row);
 }
 if(!items.length)list.textContent='No recovery points for '+(id&&id!=='legacy'?'this chapter.':'the earlier workspace.');
 if($('exportDialog').open)$('exportDialog').close();
 if($('libraryDialog').open)$('libraryDialog').close();
 if(!$('recoveryDialog').open)dialog('recoveryDialog');
}
async function showLibrary(){
 if(!onboarding&&!sampleReturn&&!await keepCurrent())return;
 const entries=await recoveryRead('chaptersIndex')||[],list=$('chapterLibraryList');list.replaceChildren();
 for(const e of entries){
  const row=box('libraryEntry'),caption=box('label'),name=document.createElement('strong'),meta=box('meta'),actions=box('rowActions');
  name.textContent=e.title||'Untitled chapter';
  meta.textContent=e.count+' '+(e.count===1?'page':'pages')+(!sampleReturn&&!onboarding&&project.id===e.id?' · Open now':'')+' · '+new Date(e.time).toLocaleDateString();
  caption.append(name,meta);
  const open=button('Open',async()=>{const p=await recoveryRead(chapterKey(e.id));if(!validProject(p)){msg('This chapter isn’t available.');return}if(!await keepCurrent())return;$('libraryDialog').close();openChapter(p)},'Open '+name.textContent);
  const back=button('Backup',async()=>{const p=await recoveryRead(chapterKey(e.id));if(validProject(p))downloadChapter(p)},'Download backup for '+name.textContent);
  const rec=button('History',()=>showRecovery(e.id),'Recovery history for '+name.textContent);
  open.setAttribute('aria-label',open.title);back.setAttribute('aria-label',back.title);rec.setAttribute('aria-label',rec.title);
  actions.append(open,back,rec);row.append(caption,actions);list.append(row);
 }
 if(!entries.length)list.textContent='No saved chapters yet.';
 if(!$('libraryDialog').open)dialog('libraryDialog');
}
$('projects').onclick=$('chapterLibrary').onclick=showLibrary;
$('libraryOpenBackup').onclick=()=>{$('libraryDialog').close();$('projectFile').click()};
$('welcomeRecovery').onclick=()=>showRecovery('legacy');
$('recovery').onclick=()=>showRecovery(project.id??'legacy');
$('moveChapter').onclick=()=>{downloadChapter(project);msg('On your other device, choose Chapters → Open backup.')};
$('checkpoint').onclick=async()=>{
 if(sampleReturn){msg('This practice chapter isn’t saved to your projects.');return}
 try{await checkpointProject(project);msg('Recovery point saved for this chapter.')}catch{msg('Could not save a recovery point. Download a backup instead.')}
};
$('newChapter').onclick=$('libraryNew').onclick=async()=>{
 if(!await keepCurrent())return;
 if($('libraryDialog').open)$('libraryDialog').close();
 if(sampleReturn){sampleReturn=null;$('exitSample').hidden=true}
 if(scanQueue.length&&!confirm('Discard the photos still waiting to import?'))return;
 if(!batchBusy)clearBatch();clearTimeout(timer);showWelcome();saveStatus('LOCAL WORKSPACE');
};
function storeStep(stack,p){stack.push({p,state:structuredClone(p)});if(stack.length>25)stack.shift()}
function updateHistory(){const p=getPage();$('undo').disabled=!undoSteps.some(e=>e.p===p);$('redo').disabled=!redoSteps.some(e=>e.p===p)}
function remember(p=getPage()){if(!p)return;storeStep(undoSteps,p);redoSteps=redoSteps.filter(e=>e.p!==p);updateHistory()}
function stepHistory(from,to){
 const p=getPage(),i=from.findLastIndex(e=>e.p===p);if(i===-1)return;
 const state=from.splice(i,1)[0].state;storeStep(to,p);
 for(const k of Object.keys(p))if(!Object.hasOwn(state,k))delete p[k];
 Object.assign(p,state);thumbnails.delete(p);panelEdit=null;panelDrag=null;newFrameArmed=false;caches.delete(p);mask=null;viewOriginal=false;textDrag=null;clearLasso(false);revealLayer=null;refresh();save();
}
function undo(){stepHistory(undoSteps,redoSteps)}
function redo(){stepHistory(redoSteps,undoSteps)}
function upgradeProject(p){
 for(const q of p.pages){
  if(q.stackVersion===2)continue;
  q.layers[0].name='Background';
  if(q.layer===-2)q.layer=0;
  q.stackVersion=2;
 }
 return p;
}
function add(p){if(project.pages.length>=100){msg('This prototype supports up to 100 pages.');return}project.pages.push(p);selectPage(project.pages.length-1);save()}
function selectPage(i){resetCanvasView();hideStrokeCursor();scanCompare=false;$('compareScan').setAttribute('aria-pressed','false');panelEdit=null;panelDrag=null;newFrameArmed=false;project.index=i;viewOriginal=false;mask=null;textDrag=null;clearLasso(false);revealLayer=null;if(activeText?.p!==getPage())activeText=null;refresh()}
function button(label,fn,title=label){const b=document.createElement('button');b.type='button';b.textContent=label;b.title=title;b.addEventListener('click',fn);return b}
function box(cls){const d=document.createElement('div');d.className=cls;return d}
function pageUI(){const target=$('pages');$('count').textContent=project.pages.length===1?'· 1 PAGE':'· '+project.pages.length+' PAGES';if(mode!=='chapter')return;
 const frame=++chapterFrame;target.replaceChildren();const jobs=[];
 project.pages.forEach((p,i)=>{
  const row=box('pageRow'), thumb=box('thumb'), name=document.createElement('span'), current=getPage();
  thumb.textContent=pad(i+1);thumb.setAttribute('aria-hidden','true');name.className='sheetCaption';
  const folio=document.createElement('span'),sheetName=document.createElement('span');
  folio.className='sheetFolio';folio.textContent=pad(i+1);sheetName.className='sheetName';sheetName.textContent=p.name;name.append(folio,sheetName);
  const pick=button('',()=>{selectPage(i);setMode(p.needsCrop?'scan':'draw');save()},'Open page '+pad(i+1));
  if(p.needsCrop){const badge=document.createElement('span');badge.className='cropBadge';badge.textContent='Check crop';name.append(badge)}
  pick.className='pick'+(project.index===i?' active':'');pick.append(thumb,name);row.append(pick);
  const moves=box('pageMoves');const move=step=>{const j=i+step;if(j<0||j>=project.pages.length)return;[project.pages[i],project.pages[j]]=[project.pages[j],project.pages[i]];selectPage(project.pages.indexOf(current));save()};
  const prev=button('↑',()=>move(-1),'Move page '+pad(i+1)+' earlier'),next=button('↓',()=>move(1),'Move page '+pad(i+1)+' later');prev.disabled=i===0;next.disabled=i===project.pages.length-1;
  const del=button('×',async()=>{if(project.pages.length===1||!confirm('Remove page '+pad(i+1)+' from this chapter?'))return;if(!await keepCurrent(true))return;project.pages.splice(i,1);selectPage(project.pages.includes(current)?project.pages.indexOf(current):Math.min(i,project.pages.length-1));save()},'Remove page '+pad(i+1));del.disabled=project.pages.length===1;
  if(p.needsCrop){const cropButton=button('Crop',()=>{selectPage(i);setMode('scan');$('fit').click()},'Check crop on page '+pad(i+1));moves.append(cropButton)}
  for(const [b,i] of [[prev,'up'],[next,'down'],[del,'close']]){
   const ns='http://www.w3.org/2000/svg',icon=document.createElementNS(ns,'svg'),use=document.createElementNS(ns,'use');
   icon.setAttribute('class','uiIcon');icon.setAttribute('aria-hidden','true');use.setAttribute('href','#i-'+i);icon.append(use);
   b.replaceChildren(icon);b.setAttribute('aria-label',b.title);
  }
  moves.append(prev,next,del);row.append(moves);target.append(row);
  if(p.image||p.layers.some(l=>l.ops.length))jobs.push({p,thumb});
 });
 (async()=>{for(const {p,thumb} of jobs){if(frame!==chapterFrame)return;
  try{let url=thumbnails.get(p);if(!url){const image=await compose(p),scale=Math.min(1,430/Math.max(p.w,p.h)),small=blank(Math.round(p.w*scale),Math.round(p.h*scale));ctx(small).drawImage(image,0,0,small.width,small.height);url=small.toDataURL('image/jpeg',.87);thumbnails.set(p,url)}
   if(frame!==chapterFrame)return;const img=document.createElement('img');img.alt='';img.src=url;thumb.replaceChildren(img);
  }catch{}
 }})();
}
const scanLayer=(p,i)=>i===-1?'ink':'pencil';
function layerInfo(p,i=p.layer){return i>=0?p.layers[i]:(p.scanEdits??={})[scanLayer(p,i)]??=(( {ops:[],opacity:100} ));}
function layerExists(p,i){return i>=0?!!p.layers[i]&&!p.layers[i].deleted:!!p.image&&(i===-1?!p.scanDeleted:(i===-2&&!p.layers[0].deleted))}
function layerVisible(p,i=p.layer){return layerExists(p,i)&&(i>=0?p.layers[i].show:p[scanLayer(p,i)])}
function layerName(p,i=p.layer){return i>=0?p.layers[i]?.name??'Layer':(i===-1?'Drawn Ink':'Background')}
function paintOrder(p){
 const ids=[...p.layers.keys()].slice(1);
 const initial=[0,...ids.filter(i=>p.layers[i].underInk),-1,...ids.filter(i=>!p.layers[i].underInk)];
 if(!Array.isArray(p.layerOrder))return initial;
 const allowed=new Set(initial), order=[];
 for(const i of p.layerOrder){if(allowed.delete(i))order.push(i)}
 for(const i of initial){
  if(!allowed.has(i))continue;
  const ink=order.indexOf(-1);
  if(p.layers[i]?.underInk&&ink>=0)order.splice(ink,0,i);
  else order.push(i);
 }
 return order;
}
function layerOrderWithMove(p,i,anchor,above){
 const order=paintOrder(p).filter(id=>id!==i);
 order.splice(order.indexOf(anchor)+(above?1:0),0,i);
 return order;
}
function moveLayer(p,i,anchor,above,focus=false){
 if(p!==getPage()||i===anchor||!layerExists(p,i)||!layerExists(p,anchor))return;
 const visible=stackIds(p),from=visible.indexOf(i),to=visible.indexOf(anchor);
 if(above?from===to-1:from===to+1)return;
 remember(p);p.layerOrder=layerOrderWithMove(p,i,anchor,above);revealLayer=null;layerUI();render();save();
 if(focus)$('layers').querySelector('[data-layer="'+i+'"] .layerGrip')?.focus();
 msg(layerName(p,i)+' moved '+(above?'above ':'below ')+layerName(p,anchor)+'.');
}
function stackIds(p){return paintOrder(p).reverse().filter(i=>layerExists(p,i))}
function colorUnderInk(){
 const p=getPage();let i=p.layers.findIndex(l=>l.underInk);
 if(i<0){if(p.layers.length>=16){msg('Free a layer slot to add a color layer.');return}
  remember(p);i=p.layers.length;p.layers.push({name:'Color under ink',underInk:true,show:true,opacity:100,ops:[]});
 }else{
  const order=paintOrder(p),layer=p.layers[i];
  const restore=!layer.show||layer.opacity===0;
  const reposition=layerExists(p,-1)&&order.indexOf(i)>order.indexOf(-1);
  if(restore||reposition)remember(p);
  if(restore){layer.show=true;layer.opacity=100}
  if(reposition)p.layerOrder=layerOrderWithMove(p,i,-1,false);
 }
 p.layer=i;layerUI();editHint();render();save();
}
$('underInk').onclick=colorUnderInk;
let revealLayer=null;
function deleteLayer(p,i){
 if(p!==getPage()||!layerExists(p,i))return;
 const name=layerName(p,i);remember(p);clearLasso(false);
 if(i===-1)p.scanDeleted=true;
 else if(i===0)p.layers[0].deleted=true;
 else{
  if(Array.isArray(p.layerOrder))p.layerOrder=paintOrder(p).filter(id=>id!==i).map(id=>id>i?id-1:id);
  p.layers.splice(i,1);if(p.layer>i)p.layer--;else if(p.layer===i)p.layer=-3;
 }
 if(!stackIds(p).length)p.layers.push({name:'Drawing 01',show:true,ops:[]});
 if(!layerExists(p,p.layer))p.layer=stackIds(p)[0];
 revealLayer=null;refresh();save();msg(name+' deleted. Undo can restore it.');
}
function layerSwipe(row,face,i,onReveal){
 let swipe=null,swallow=false;
 face.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||e.target.closest('.visibility,.layerMore,.layerGrip'))return;
  swallow=false;swipe={id:e.pointerId,x:e.clientX,y:e.clientY,active:false,shift:revealLayer===i?-76:0};
 });
 face.addEventListener('pointermove',e=>{
  if(swipe?.id!==e.pointerId)return;
  const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
  if(!swipe.active&&Math.abs(dy)>9&&Math.abs(dy)>Math.abs(dx)){swipe=null;return}
  if(!swipe.active&&Math.abs(dx)>9&&Math.abs(dx)>Math.abs(dy)*1.15){swipe.active=true;face.setPointerCapture(e.pointerId);row.classList.add('swiping');swallow=true}
  if(swipe.active)row.style.setProperty('--swipe-x',clamp(swipe.shift+dx,-90,0)+'px');
 });
 function finish(e,cancel=false){
  if(swipe?.id!==e.pointerId)return;
  const dx=e.clientX-swipe.x,opened=swipe.shift<0,active=swipe.active;swipe=null;row.style.removeProperty('--swipe-x');row.classList.remove('swiping');
  if(active&&!cancel)onReveal(opened?dx<33:dx< -32);
 }
 face.addEventListener('pointerup',e=>finish(e));face.addEventListener('pointercancel',e=>finish(e,true));
 face.addEventListener('pointerleave',()=>{if(swipe&&!swipe.active)swipe=null});
 face.addEventListener('click',e=>{if(swallow){swallow=false;e.stopImmediatePropagation();e.preventDefault()}},true);
}
function layerReorder(p,row,grip,list,i){
 let drag=null;
 const clearMark=()=>{if(drag?.target)delete drag.target.dataset.drop};
 function position(){
  clearMark();drag.target=null;
  const bounds=list.getBoundingClientRect();
  if(drag.x<bounds.left-32||drag.x>bounds.right+32)return;
  const y=clamp(drag.y,bounds.top,bounds.bottom);
  const peers=[...list.children].filter(el=>el!==row).map(el=>({el,r:el.getBoundingClientRect()}));
  const next=peers.find(({r})=>y<r.top+r.height/2);
  drag.target=(next??peers.at(-1))?.el;
  drag.above=!!next;
  if(drag.target)drag.target.dataset.drop=drag.above?'above':'below';
 }
 function scroll(){
  if(!drag?.active)return;
  if(!row.isConnected){finish(null,true);return}
  const b=list.getBoundingClientRect();
  if(drag.x>=b.left-32&&drag.x<=b.right+32){
   const step=drag.y<b.top+20?-9:drag.y>b.bottom-20?9:0;
   if(step){const before=list.scrollTop;list.scrollTop+=step;if(list.scrollTop!==before)position()}
  }
  drag.frame=requestAnimationFrame(scroll);
 }
 grip.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||list.children.length<2)return;
  drag={id:e.pointerId,startY:e.clientY,x:e.clientX,y:e.clientY,active:false};
  grip.setPointerCapture(e.pointerId);
 });
 grip.addEventListener('pointermove',e=>{
  if(drag?.id!==e.pointerId)return;
  drag.x=e.clientX;drag.y=e.clientY;
  if(!drag.active){
   if(Math.abs(drag.y-drag.startY)<5)return;
   drag.active=true;row.classList.add('layerDragging');drag.frame=requestAnimationFrame(scroll);
  }
  position();
 });
 function finish(e,cancel=false){
  if(!drag||(e&&drag.id!==e.pointerId))return;
  if(drag.active&&e&&!cancel){drag.x=e.clientX;drag.y=e.clientY;position()}
  const done=drag;clearMark();drag=null;row.classList.remove('layerDragging');cancelAnimationFrame(done.frame);
  if(!cancel&&done.active&&done.target)moveLayer(p,i,Number(done.target.dataset.layer),done.above);
 }
 grip.addEventListener('pointerup',e=>finish(e));
 grip.addEventListener('pointercancel',e=>finish(e,true));
 grip.addEventListener('lostpointercapture',e=>finish(e,true));
 grip.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&drag){e.stopPropagation();finish(null,true);return}
  if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
  e.preventDefault();const ids=stackIds(p),above=e.key==='ArrowUp',neighbor=ids[ids.indexOf(i)+(above?-1:1)];
  if(neighbor!==undefined)moveLayer(p,i,neighbor,above,true);
 });
}
function layerUI(){
 const p=getPage(),target=$('layers'),scrollTop=target.scrollTop;target.replaceChildren();
 const ids=stackIds(p);
 const syncReveal=()=>{for(const row of target.children){const open=Number(row.dataset.layer)===revealLayer;row.dataset.reveal=String(open);const del=row.querySelector('.layerDelete');del.tabIndex=open?0:-1;del.setAttribute('aria-hidden',String(!open));row.querySelector('.layerMore').setAttribute('aria-expanded',String(open))}};
 for(const i of ids){
  const label=layerName(p,i),row=box('layer'),face=box('layerFace');row.dataset.layer=i;
  const visible=layerVisible(p,i),toggle=button(visible?'◉':'○',()=>{remember(p);if(i>=0)p.layers[i].show=!p.layers[i].show;else{const k=scanLayer(p,i);p[k]=!p[k]}if(lasso?.i===i)clearLasso(false);layerUI();render();save()},visible?'Hide '+label:'Show '+label);toggle.className='visibility';
  const b=button(label,()=>{if(p.layer!==i)clearLasso(false);p.layer=i;revealLayer=null;layerUI();editHint();render();save()});
  b.className='layerName'+(p.layer===i?' selected':'');b.setAttribute('aria-pressed',String(p.layer===i));
  const more=button('⋯',()=>{revealLayer=revealLayer===i?null:i;syncReveal()},'Actions for '+label);more.className='layerMore';
  const del=button('Delete',()=>deleteLayer(p,i),'Delete '+label);del.className='layerDelete';del.setAttribute('aria-label','Delete '+label);
  const grip=button('≡',()=>{},'Reorder '+label+' (drag or use ↑ and ↓)');
  grip.className='layerGrip';grip.disabled=ids.length<2;
  grip.setAttribute('aria-label','Reorder '+label);grip.setAttribute('aria-describedby','layerOrderTip');
  grip.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown');
  face.append(toggle,b,grip,more);row.append(del,face);target.append(row);
  layerSwipe(row,face,i,open=>{revealLayer=open?i:null;syncReveal()});layerReorder(p,row,grip,target,i);
 }
 target.scrollTop=scrollTop;syncReveal();
 const l=layerInfo(p);$('layerOpacity').value=l.opacity??100;$('layerOpacityVal').value=(l.opacity??100)+'%';
 $('resetLayer').disabled=!l.ops.length&&!(p.layer===0&&p.scanEdits?.pencil?.ops?.length);
 syncLayerTransfer(p);
 if(tool==='panel')syncPanelSettings();
 if(tool==='text')$('textTargetLayer').textContent='New text goes on: '+layerName(p);
}
// Copy a render, not the source project or its private original scan.
const pageImageOp=(p,i=p.layer)=>p.layers[i]?.ops.find(o=>o.kind==='pageImage');
function validPageImage(o){
 return typeof o.url==='string'&&o.url.length<70000000&&/^data:image\/png;base64,/.test(o.url)&&
  [o.x,o.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=50000)&&
  [o.w,o.h].every(n=>Number.isFinite(n)&&n>0&&n<=40000);
}
function transferPanels(p,i){
 return listPanels(p).map(({op,i:layer},index)=>({op,layer,index})).filter(x=>x.layer!==i);
}
function applyLayerClip(c,p,i,framePreview=null){
 const id=p.layers[i]?.clipPanelId;if(!id||i<=0)return;
 const target=listPanels(p).find(x=>x.op.id===id&&x.i!==i)?.op;
 if(!target){c.beginPath();c.rect(0,0,0,0)}else polygon(c,frameInner(target===framePreview?.from?framePreview.to:target));
 c.clip();
}
function syncLayerTransfer(p){
 const i=p.layer,l=p.layers[i],clipId=l?.clipPanelId,select=$('layerClip'),field=$('layerClipField');
 $('pastePage').disabled=!pageCopy||p.layers.length>=16;
 $('copyStatus').hidden=!pageCopy;
 $('copyStatus').textContent=pageCopy?(p.layers.length>=16?'Free a layer slot to paste.':'Ready to paste: '+pageCopy.name):'';
 $('positionImage').hidden=!pageImageOp(p);
 const targets=i>0?transferPanels(p,i):[];
 field.hidden=i<=0||(!targets.length&&!clipId&&!pageImageOp(p));
 select.replaceChildren(new Option('No clipping',''));
 let found=false;
 for(const {op,layer,index} of targets){
  const on=!!clipId&&op.id===clipId;found||=on;
  select.add(new Option('Panel '+pad(index+1)+' · '+frameNames[frameShape(op)]+' · '+layerName(p,layer),String(index),false,on));
 }
 if(clipId&&!found&&i>0)select.add(new Option('Missing panel · layer hidden','missing',false,true));
 if(!clipId)select.value='';
 select.disabled=!targets.length&&!clipId;
 $('layerClipNote').textContent=select.disabled?'Draw a panel on a different layer first.':clipId&&!found?'Choose another panel or No clipping to show the layer.':'Only the part of this layer inside the chosen frame is visible.';
}
$('layerClip').onchange=()=>{
 const p=getPage(),i=p.layer,l=p.layers[i],value=$('layerClip').value;
 if(i<=0||!l||value==='missing')return;
 const target=value===''?null:transferPanels(p,i).find(x=>x.index===+value)?.op;
 if(value!==''&&!target)return;
 if(target?.id&&l.clipPanelId===target.id)return;
 remember(p);clearLasso(false);
 if(target)l.clipPanelId=target.id??=(textID());else delete l.clipPanelId;
 thumbnails.delete(p);layerUI();render();save();
};
function openPageCopy(){
 const p=getPage();if(!p)return;
 $('chapterMore').open=false;
 $('copyScanInk').hidden=!layerExists(p,-1);
 $('pageCopyError').hidden=true;
 dialog('pageCopyDialog');
}
$('copyPage').onclick=$('copyChapterPage').onclick=openPageCopy;
async function copyPage(inkOnly){
 if(copyJob)return;
 const p=getPage();if(!p)return;
 copyJob=true;$('copyScanInk').disabled=$('copyFullPage').disabled=true;
 $('pageCopyError').hidden=true;
 try{
  let f;
  if(inkOnly){
   if(!layerExists(p,-1))throw Error();
   const b=await base(p);await warmCutouts(p);
   f=blank(p.w,p.h);drawLayer(ctx(f),editedScan(p,b,-1,null,null,true),layerInfo(p,-1).opacity);
   if(!liftable(f)){
    $('pageCopyError').textContent='No scan ink to copy. Check the scan cleanup or choose Whole page.';
    $('pageCopyError').hidden=false;return;
   }
  }else f=await compose(p);
  const url=f.toDataURL('image/png');
  if(!$('pageCopyDialog').open||p!==getPage())return;
  const name=(inkOnly?'Ink · ':'')+((p.name==='Blank page'?project.title:p.name)||'Copied page').slice(0,48);
  const op={kind:'pageImage',x:0,y:0,w:f.width,h:f.height,url};
  if(!validPageImage(op))throw Error();
  pageCopy={name,op};
  $('pageCopyDialog').close();syncLayerTransfer(p);msg('Page copied. Switch projects, then choose Layers → Paste as layer.');
 }catch{
  $('pageCopyError').textContent='Could not copy this page.';$('pageCopyError').hidden=false;
 }finally{copyJob=false;$('copyScanInk').disabled=$('copyFullPage').disabled=false}
}
$('copyScanInk').onclick=()=>copyPage(true);
$('copyFullPage').onclick=()=>copyPage(false);
$('pastePage').onclick=()=>{
 const p=getPage(),anchor=p.layer;if(!pageCopy||p.layers.length>=16||!layerExists(p,anchor))return;
 const {name,op:source}=pageCopy;
 const s=Math.min(p.w/source.w,p.h/source.h,1);
 const w=source.w*s,h=source.h*s;
 const op={...source,x:Math.round((p.w-w)/2),y:Math.round((p.h-h)/2),w,h,fitW:w,fitH:h};
 remember(p);clearLasso(false);
 p.layer=p.layers.push({name,show:true,ops:[op]})-1;
 p.layerOrder=layerOrderWithMove(p,p.layer,anchor,true);
 thumbnails.delete(p);layerUI();editHint();render();save();
 msg('Pasted as a new layer. Reorder it or choose a panel to clip it.');
};
const imagePlacementCanvas=$('placementArt');
function positionShape(d){
 const op=d.from,scale=d.scale/100;
 return {...op,x:d.x,y:d.y,w:d.fitW*scale,h:d.fitH*scale};
}
function syncImageFields(d){
 $('imageX').value=d.x;$('imageY').value=d.y;$('imageScale').value=d.scale;
}
async function showImagePlacement(){
 const d=placement;if(!d)return;
 if(d.busy){d.rerun=true;return}
 d.busy=true;d.rerun=false;const op=positionShape(d);
 try{
  await warmCutouts(d.p);
  const texture=cutoutBitmaps.get(d.from);if(!texture)throw Error();
  cutoutBitmaps.set(op,texture);
  const f=await compose(d.p,false,null,d.i,null,null,{from:d.from,to:op});
  if(d!==placement)return;
  const c=ctx(imagePlacementCanvas),w=imagePlacementCanvas.width,h=imagePlacementCanvas.height;
  c.clearRect(0,0,w,h);c.drawImage(f,0,0,w,h);
 }catch{if(d===placement){$('imagePositionDialog').close();msg('Could not open the image preview.')}}
 finally{d.busy=false;if(d===placement&&d.rerun)queueImagePlacement()}
}
let positionFrame=0;
function queueImagePlacement(){cancelAnimationFrame(positionFrame);positionFrame=requestAnimationFrame(showImagePlacement)}
$('positionImage').onclick=()=>{
 const p=getPage(),i=p.layer,from=pageImageOp(p,i);if(!from)return;
 // Older or restored copies without reference dimensions can still be repositioned.
 const fitW=Number.isFinite(from.fitW)&&from.fitW>0&&from.fitW<=5000?from.fitW:from.w;
 const fitH=Number.isFinite(from.fitH)&&from.fitH>0&&from.fitH<=5000?from.fitH:from.h;
 const scale=clamp(Math.round(from.w/fitW*100),5,800);
 placement={p,i,from,fitW,fitH,x:Math.round(from.x),y:Math.round(from.y),scale,drag:null};
 const s=Math.min(1,440/p.w,310/p.h,Math.max(120,innerHeight*.39)/p.h);
 imagePlacementCanvas.width=Math.max(1,Math.round(p.w*s));imagePlacementCanvas.height=Math.max(1,Math.round(p.h*s));
 syncImageFields(placement);dialog('imagePositionDialog');queueImagePlacement();
};
function imageField(d,id,field,lo,hi){
 const v=$(id).valueAsNumber;if(Number.isFinite(v))d[field]=clamp(Math.round(v),lo,hi);
}
function updateImageFields(d){
 imageField(d,'imageX','x',-40000,40000);imageField(d,'imageY','y',-40000,40000);imageField(d,'imageScale','scale',5,800);
}
for(const id of ['imageX','imageY','imageScale']){
 $(id).oninput=()=>{if(placement){updateImageFields(placement);queueImagePlacement()}};
 $(id).onchange=()=>{if(placement)syncImageFields(placement)};
}
$('centerImage').onclick=()=>{
 const d=placement;if(!d)return;
 const target=listPanels(d.p).find(e=>e.op.id===d.p.layers[d.i].clipPanelId)?.op;
 const r=target??{x:0,y:0,w:d.p.w,h:d.p.h},o=positionShape(d);
 d.x=Math.round(r.x+(r.w-o.w)/2);d.y=Math.round(r.y+(r.h-o.h)/2);
 syncImageFields(d);queueImagePlacement();
};
imagePlacementCanvas.onpointerdown=e=>{
 const d=placement;if(!d||e.button!==0||!e.isPrimary)return;
 d.drag={id:e.pointerId,x:e.clientX,y:e.clientY,ox:d.x,oy:d.y};
 imagePlacementCanvas.setPointerCapture(e.pointerId);
};
imagePlacementCanvas.onpointermove=e=>{
 const d=placement,g=d?.drag;if(g?.id!==e.pointerId)return;
 const r=imagePlacementCanvas.getBoundingClientRect();
 d.x=clamp(Math.round(g.ox+(e.clientX-g.x)*d.p.w/r.width),-40000,40000);
 d.y=clamp(Math.round(g.oy+(e.clientY-g.y)*d.p.h/r.height),-40000,40000);
 syncImageFields(d);queueImagePlacement();
};
imagePlacementCanvas.onpointerup=imagePlacementCanvas.onpointercancel=imagePlacementCanvas.onlostpointercapture=e=>{
 if(placement?.drag?.id===e.pointerId)placement.drag=null;
};
$('applyImagePosition').onclick=()=>{
 const d=placement;if(!d)return;
 updateImageFields(d);const o=positionShape(d);
 if(d.p===getPage()&&pageImageOp(d.p,d.i)===d.from&&['x','y','w','h'].some(k=>o[k]!==d.from[k])){
  remember(d.p);clearLasso(false);Object.assign(d.from,o);thumbnails.delete(d.p);render();save();
 }
 $('imagePositionDialog').close();
};
$('imagePositionDialog').addEventListener('close',()=>{if(!$('imagePositionDialog').open){placement=null;cancelAnimationFrame(positionFrame)}});
function refresh(){const p=getPage();syncBatchUI();syncDeskPages();$('title').value=project.title;$('pageLabel').textContent='PAGE '+pad(project.index+1);$('dim').textContent=p.w+' × '+p.h;for(const key of ['threshold','weight','tone']){$(key).value=p[key];$(key+'Val').value=p[key]+(key==='tone'?'%':'')} $('light').checked=p.light;$('removeRules').checked=!!p.removeRules;$('compareScan').disabled=!p.image;$('applyBatchCleanup').hidden=!p.batchId||project.pages.filter(q=>q.batchId===p.batchId).length<2;$('source').disabled=$('fit').disabled=!p.image; $('source').setAttribute('aria-pressed',viewOriginal);pageUI();layerUI();updateHistory();if(tool==='text')syncTextPanel();editHint();render()}
function luma(data,i){return (data[i]*54+data[i+1]*183+data[i+2]*19)/256}
function grayFrom(c){const d=ctx(c).getImageData(0,0,c.width,c.height).data,g=new Uint8Array(c.width*c.height);for(let i=0;i<g.length;i++){let j=i*4;g[i]=255-(255-luma(d,j))*d[j+3]/255}return g}
function normalize(g,w,h){
 const side=72,nx=Math.ceil(w/side),ny=Math.ceil(h/side),ts=new Float32Array(nx*ny);
 for(let y=0;y<ny;y++)for(let x=0;x<nx;x++){let hist=new Uint16Array(256),n=0;for(let yy=y*side;yy<Math.min(h,(y+1)*side);yy+=3)for(let xx=x*side;xx<Math.min(w,(x+1)*side);xx+=3){hist[g[yy*w+xx]]++;n++}let k=255, s=0;while(k>133&&(s+=hist[k])<n*.24)k--;ts[y*nx+x]=Math.max(160,k);}
 const out=new Uint8Array(g.length);
 for(let y=0;y<h;y++){const b=clamp((y+.5)/side-.5,0,ny-1),j=Math.floor(b),v=b-j,j1=Math.min(j+1,ny-1);for(let x=0;x<w;x++){const a=clamp((x+.5)/side-.5,0,nx-1),i=Math.floor(a),u=a-i,i1=Math.min(i+1,nx-1);const paper=(ts[j*nx+i]*(1-u)+ts[j*nx+i1]*u)*(1-v)+(ts[j1*nx+i]*(1-u)+ts[j1*nx+i1]*u)*v;const d=g[y*w+x];out[y*w+x]=clamp(d+(255-paper)*Math.min(1,d/180),0,255)}}
 return out;
}
function morph(orig,w,h,steps){let a=orig;for(let k=0;k<Math.abs(steps);k++){const b=new Uint8Array(a.length), op=steps>0?Math.max:Math.min;for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;b[i]=op(a[i],x?a[i-1]:0,x<w-1?a[i+1]:0,y?a[i-w]:0,y<h-1?a[i+w]:0)}a=b}return a}
function extract(c,p,cache){
 const w=p.w,h=p.h;
 cache.gray??=grayFrom(c);if(p.light)cache.norm??=normalize(cache.gray,w,h);
 let g=p.light?cache.norm:cache.gray;
 if(p.removeRules){
  const key=p.light?'normNoRule':'grayNoRule';
  if(!cache[key]){
   const rgba=ctx(c).getImageData(0,0,w,h).data,out=new Uint8Array(g);
   for(let i=0,j=0;i<out.length;i++,j+=4){
    const r=rgba[j],b=rgba[j+2],chroma=b-r;
    if(chroma>12&&b>100&&b>rgba[j+1]+5)out[i]=Math.min(255,g[i]+Math.max(0,chroma-8)*2.6);
   }
   cache[key]=out;
  }
  g=cache[key];
 }
 const inkKey=p.threshold+'/'+p.weight+'/'+p.light+'/'+!!p.removeRules;
 if(cache.inkKey!==inkKey){let binary=new Uint8Array(g.length);for(let i=0;i<g.length;i++)binary[i]=g[i]<p.threshold?1:0;binary=morph(binary,w,h,p.weight);const f=blank(w,h),fc=ctx(f),d=fc.createImageData(w,h);for(let i=0;i<g.length;i++)d.data[4*i+3]=binary[i]?255:0;fc.putImageData(d,0,0);cache.ink=f;cache.mask=binary;cache.inkKey=inkKey;}
 const key=inkKey+'/'+p.tone;
 if(cache.toneKey!==key){const f=blank(w,h),fc=ctx(f),d=fc.createImageData(w,h);for(let i=0;i<g.length;i++)if(g[i]>=p.threshold)d.data[4*i+3]=clamp((242-g[i])*1.22*p.tone/100,0,255);fc.putImageData(d,0,0);cache.shade=f;cache.toneKey=key;}
 return cache;
}
async function base(p){if(!p.image)return null;let c=caches.get(p);if(!c||c.url!==p.image){c={url:p.image};c.loading=imgFrom(p.image).then(i=>{c.original=blank(p.w,p.h);ctx(c.original).drawImage(i,0,0,p.w,p.h);return c});caches.set(p,c)}await c.loading;return extract(c.original,p,c)}
function clip(c,m){
 if(Array.isArray(m)&&m.length===4&&m.every(Number.isFinite)){c.beginPath();c.rect(...m);c.clip();return}
 if(frameMaskOK(m)){c.beginPath();c.rect(...m.bounds);c.clip();polygon(c,m.points);c.clip()}
}
const letterStyle=o=>['bubble','speechBox','caption','plain'].includes(o.style)?o.style:(o.bubble?'bubble':'plain');
const hasTail=style=>style==='bubble'||style==='speechBox';
const borderWeight=o=>Number.isFinite(o.border)?clamp(o.border,0,24):Math.round(Math.max(2,(Number(o.size)||32)*.055));
const tailLength=o=>Number.isFinite(o.tail)?clamp(o.tail,12,145):clamp(Math.round((Number(o.size)||32)*.92),30,70);
function glyphLayout(c,o){
 let size=clamp(Number(o.size)||32,8,180);
 const family=Object.hasOwn(letteringFonts,o.font)?letteringFonts[o.font]:letteringFonts.classic;
 const style=letterStyle(o),oval=style==='bubble',W=c.canvas.width,H=c.canvas.height;
 const border=style==='plain'?0:borderWeight(o),margin=Math.min(border/2+2,W/4,H/4);
 const tail=hasTail(style)?Math.min(tailLength(o),H*.22):0;
 let lines,w,h,padY,lh;
 for(let fit=0;fit<15;fit++){
  c.font=family.replace('SIZE',size);
  const padX=Math.max(8,size*.44)+border*.20, yPad=Math.max(5,size*.32)+border*.16;
  const max=Math.max(1,Math.min(W*.61,(W-2*margin)/(oval?1.28:1)-2*padX));
  lh=size*1.2;lines=[];
  for(const paragraph of (o.text||'').split('\n')){
   let line='';
   for(const word of paragraph.split(/\s+/)){
    if(c.measureText(word).width>max){
     if(line){lines.push(line);line=''}
     for(const ch of word){if(line&&c.measureText(line+ch).width>max){lines.push(line);line=ch}else line+=ch}
     continue;
    }
    const trial=line?line+' '+word:word;
    if(line&&c.measureText(trial).width>max){lines.push(line);line=word}else line=trial;
   }
   lines.push(line);
  }
  const contentH=lines.length*lh;
  w=(Math.max(size*2,...lines.map(l=>c.measureText(l).width))+padX*2)*(oval?1.28:1);
  h=(contentH+yPad*2)*(oval?1.6:1);
  padY=(h-contentH)/2;
  if((h+tail+2*margin<=H&&w+2*margin<=W)||size<=8||fit===14)break;
  size=Math.max(8,Math.floor(size*.80));
 }
 const x=clamp(Number(o.x)||0,margin,Math.max(margin,W-w-margin));
 const y=clamp(Number(o.y)||0,margin,Math.max(margin,H-h-tail-margin));
 return {x,y,w,h,lines,lh,padY,style,size,border,tail,margin};
}
function letterFrame(c,g){
 const {x,y,w,h,style,tail}=g;
 c.beginPath();
 if(style==='bubble'){
  const rx=w/2,ry=h/2,mx=x+rx,my=y+ry,start=1.32,end=.77;
  c.ellipse(mx,my,rx,ry,0,start,2*Math.PI+end);
  c.quadraticCurveTo(x+w*.83,y+h+tail*.28,x+w*.92,y+h+tail);
  c.quadraticCurveTo(x+w*.69,y+h+tail*.65,mx+rx*Math.cos(start),my+ry*Math.sin(start));
  c.closePath();
 }else if(style==='speechBox'){
  const r=Math.min(6,w*.08,h*.12),right=x+w,bottom=y+h;
  c.moveTo(x+r,y);c.arcTo(right,y,right,bottom,r);c.arcTo(right,bottom,x,bottom,r);
  c.lineTo(x+w*.77,bottom);c.lineTo(x+w*.87,bottom+tail);c.lineTo(x+w*.54,bottom);
  c.arcTo(x,bottom,x,y,r);c.arcTo(x,y,right,y,r);c.closePath();
 }else c.roundRect(x,y,w,h,2);
}
function polygon(c,points,close=true){
 c.beginPath();if(!points.length)return;c.moveTo(...points[0]);for(let i=1;i<points.length;i++)c.lineTo(...points[i]);if(close)c.closePath();
}
function eraseStroke(c,o){
 const path=new Path2D(),[[x,y]]=o.points;
 path.moveTo(x,y);
 if(o.points.length===1)path.lineTo(x+.001,y);
 else for(let i=1;i<o.points.length;i++)path.lineTo(...o.points[i]);
 const size=clamp(o.size,1,512),hard=clamp(o.hardness,0,100)/100;
 c.lineCap=c.lineJoin='round';c.globalCompositeOperation='destination-out';c.strokeStyle='#000';
 if(hard===1||size<3){c.lineWidth=size;c.stroke(path);return}
 // Stroke each concentric edge once so a slow drag does not erase more
 // than a fast one. Convert target coverage to incremental alpha.
 const core=Math.max(.14,hard), steps=clamp(Math.ceil(size*(1-core)/4),4,22);
 let prev=0;
 for(let i=0;i<=steps;i++){
  const t=(i+.5)/(steps+.5), coverage=t*t*(3-2*t);
  c.globalAlpha=clamp((coverage-prev)/(1-prev),0,1);
  c.lineWidth=Math.max(1,size*(1-(1-core)*i/steps));c.stroke(path);
  prev=coverage;
 }
}
function panelRect(a,b){
 const x=Math.round(Math.min(a[0],b[0])),y=Math.round(Math.min(a[1],b[1]));
 return {kind:'panel',x,y,w:Math.round(Math.max(a[0],b[0]))-x,h:Math.round(Math.max(a[1],b[1]))-y,weight:8,color:'#17171b',opacity:100};
}
// Manga frames remain panel ops; their drag bounds are stored in the same page pixels as v15.
const frameNames={rect:'Rectangle',wide:'Wide strip',tall:'Tall frame',diagonalDown:'Diagonal ↘',diagonalUp:'Diagonal ↗',trapezoid:'Trapezoid',inset:'Inset frame',custom:'Custom frame'};
let newFrameArmed=false,frameMode='draw',frameListPick=null;
const frameShape=o=>Object.hasOwn(frameNames,o.shape)?o.shape:'rect';
const angledFrame=o=>['diagonalDown','diagonalUp','trapezoid'].includes(frameShape(o));
const customFrame=o=>frameShape(o)==='custom'&&validFrameCorners(o.corners)&&o.corners.every(pt=>pt.every(v=>v>=0&&v<=1));
const polygonFrame=o=>angledFrame(o)||customFrame(o);
const frameSlope=o=>Number.isFinite(o.slope)?clamp(o.slope,0,45):23;
const frameCorners=o=>[[o.x,o.y],[o.x+o.w,o.y],[o.x+o.w,o.y+o.h],[o.x,o.y+o.h]];
function frameMoveHandles(p,o){
 const r=art.getBoundingClientRect(),u=p.w/Math.max(1,r.width),v=p.h/Math.max(1,r.height);
 // Padding is in display pixels. Keep edge handles inside the canvas so they remain clickable.
 const pad=(narrow.matches?16:13),minX=Math.min(p.w/4,6*u),minY=Math.min(p.h/4,6*v);
 const l=clamp(o.x-pad*u,minX,p.w-minX),rgt=clamp(o.x+o.w+pad*u,minX,p.w-minX);
 const t=clamp(o.y-pad*v,minY,p.h-minY),b=clamp(o.y+o.h+pad*v,minY,p.h-minY);
 return [[l,t],[rgt,t],[rgt,b],[l,b]];
}
function frameVertices(o){
 if(customFrame(o))return o.corners.map(([x,y])=>[o.x+x*o.w,o.y+y*o.h]);
 const pts=frameCorners(o),s=frameSlope(o)/100;
 switch(frameShape(o)){
 case 'diagonalDown':pts[1][1]+=o.h*s;pts[3][1]-=o.h*s;break;
 case 'diagonalUp':pts[0][1]+=o.h*s;pts[2][1]-=o.h*s;break;
 case 'trapezoid':pts[0][0]+=o.w*s;pts[1][0]-=o.w*s;break;
 }
 return pts;
}
function frameLine(o){
 if(!polygonFrame(o))return Math.min(o.weight,o.w/2,o.h/2);
 const pts=frameVertices(o),[x,y]=pts.reduce(([x,y],[a,b])=>[x+a/4,y+b/4],[0,0]);
 const room=Math.min(...pts.map(([a,b],i)=>{const [u,v]=pts[(i+1)%4],dx=u-a,dy=v-b;return (dx*(y-b)-dy*(x-a))/Math.hypot(dx,dy)}));
 return Math.min(o.weight,o.w/12,o.h/12,room*.8);
}
function frameInner(o){
 const pts=frameVertices(o),width=frameLine(o);
 // Intersect inward half-planes. Steep trapezoids can lose an edge entirely.
 return pts.reduce((ring,[x,y],i)=>{
  const next=pts[(i+1)%4],dx=next[0]-x,dy=next[1]-y,n=Math.hypot(dx,dy);
  const distance=([u,v])=>(dx*(v-y)-dy*(u-x))/n-width;
  return ring.flatMap((q,j)=>{
   const p=ring[(j+ring.length-1)%ring.length],a=distance(p),b=distance(q),out=[];
   if((a>=0)!==(b>=0)){const t=a/(a-b);out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t])}
   if(b>=0)out.push(q);return out;
  });
 },pts);
}
function frameInside(pts,x,y){
 return pts.every(([a,b],i)=>{const [u,v]=pts[(i+1)%pts.length];return (u-a)*(y-b)-(v-b)*(x-a)>=-0.00001});
}
function segmentDistance(x,y,[a,b],[u,v]){
 const dx=u-a,dy=v-b,t=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1),0,1);
 return Math.hypot(x-a-t*dx,y-b-t*dy);
}
function frameEdgeDistance(pts,x,y){return Math.min(...pts.map((a,i)=>segmentDistance(x,y,a,pts[(i+1)%pts.length])))}
function validFrameCorners(pts,minEdge=0,minTurn=1e-9){
 if(!Array.isArray(pts)||pts.length!==4||!pts.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite)))return false;
 return pts.every(([x,y],i)=>{
  const [a,b]=pts[(i+1)%4],[u,v]=pts[(i+2)%4],dx=a-x,dy=b-y;
  return Math.hypot(dx,dy)>=minEdge&&dx*(v-b)-dy*(u-a)>minTurn;
 });
}
function frameFromCorner(o,idx,target){
 const old=frameVertices(o),pts=old.map(pt=>[...pt]);
 pts[idx]=target;
 if(!validFrameCorners(pts,4,8)){
  // Stop just short of a crossed or flattened corner instead of jumping back.
  const origin=old[idx];let lo=0,hi=1;
  if(!validFrameCorners(old,4,8))return o;
  for(let i=0;i<20;i++){
   const t=(lo+hi)/2;pts[idx]=origin.map((n,k)=>n+(target[k]-n)*t);
   if(validFrameCorners(pts,4,8))lo=t;else hi=t;
  }
  pts[idx]=origin.map((n,k)=>n+(target[k]-n)*lo);
 }
 if(Math.hypot(pts[idx][0]-old[idx][0],pts[idx][1]-old[idx][1])<.25)return o;
 const xs=pts.map(v=>v[0]),ys=pts.map(v=>v[1]),x=Math.floor(Math.min(...xs)),y=Math.floor(Math.min(...ys));
 const w=Math.ceil(Math.max(...xs))-x,h=Math.ceil(Math.max(...ys))-y;
 if(w<4||h<4)return o;
 return {...o,shape:'custom',x,y,w,h,corners:pts.map(([u,v])=>[(u-x)/w,(v-y)/h])};
}
function rescaleFrame(o,idx,delta,p){
 const pts=frameCorners(o),[ax,ay]=pts[(idx+2)%4],[x,y]=pts[idx],dx=x-ax,dy=y-ay;
 const requested=1+(delta[0]*dx+delta[1]*dy)/(dx*dx+dy*dy);
 // A fixed opposite handle is the anchor; limit scale before reaching any page edge.
 const caps=[[o.x-ax,ax,p.w],[o.x+o.w-ax,ax,p.w],[o.y-ay,ay,p.h],[o.y+o.h-ay,ay,p.h]]
  .map(([d,a,max])=>d>0?(max-a)/d:d<0?-a/d:Infinity);
 const max=Math.max(0,Math.min(...caps)),min=Math.min(max,Math.max(4/o.w,4/o.h)),k=clamp(requested,min,max);
 if(!Number.isFinite(k)||Math.abs(k-1)<1e-8)return o;
 const left=Math.round(ax+(o.x-ax)*k),top=Math.round(ay+(o.y-ay)*k);
 return {...o,x:left,y:top,w:Math.round(ax+(o.x+o.w-ax)*k)-left,h:Math.round(ay+(o.y+o.h-ay)*k)-top};
}
function frameChanged(a,b){return a!==b&&['x','y','w','h','shape','corners'].some(k=>a[k]!==b[k])}

function frameMaskOK(m){
 return m?.kind==='framePolygon'&&Array.isArray(m.points)&&m.points.length<=8&&m.points.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(n=>Number.isFinite(n)&&Math.abs(n)<=10000))&&
  Array.isArray(m.bounds)&&m.bounds.length===4&&m.bounds.every(n=>Number.isFinite(n)&&Math.abs(n)<=10000);
}
function drawFrameRect(a,b,shape){
 let [x,y]=b;
 if(shape==='wide'||shape==='tall'){
  const w=Math.abs(x-a[0]),h=Math.abs(y-a[1]),ratio=shape==='wide'?2.6:0.42;
  const large=Math.min(w,h*ratio);
  const width=h<1? w : w<1? h*ratio : large;
  const height=width/ratio;
  x=a[0]+(x<a[0]?-1:1)*width;y=a[1]+(y<a[1]?-1:1)*height;
  const p=getPage(),scale=Math.min(1,(x<a[0]?a[0]:p.w-a[0])/(width||1),(y<a[1]?a[1]:p.h-a[1])/(height||1));
  x=a[0]+(x-a[0])*scale;y=a[1]+(y-a[1])*scale;
 }
 const o=panelRect(a,[x,y]);
 if(shape!=='rect')o.shape=shape;
 if(shape==='inset')o.weight=5;
 return o;
}
function syncFrameChoice(){
 const v=$('panelShape').value,svg=$('panelShapeIcon'),move=frameMode==='move';
 document.body.dataset.panelMode=frameMode;
 $('panelModeDraw').setAttribute('aria-pressed',String(!move));$('panelModeMove').setAttribute('aria-pressed',String(move));
 $('panelShapeTools').hidden=move;
 $('panelModeHelp').textContent=move?'Drag inside the frame to move it. Pull a square handle outside the frame to scale it.':'Drag the page to draw. Select a frame and drag one corner to reshape it.';
 const w=v==='tall'?13:31,h=v==='wide'?11:23;
 svg.querySelector('polygon').setAttribute('points',frameVertices({shape:v,x:(37-w)/2,y:(29-h)/2,w,h}).map(a=>a.join(',')).join(' '));
 $('panelDrawNew').setAttribute('aria-pressed',String(newFrameArmed));
 $('panelDrawNew').textContent=newFrameArmed?'Cancel new frame':'Draw new frame';
 $('panelShapeNote').textContent=newFrameArmed?'Drag on the page to place it, even inside another frame.':'';
 $('panelShapeNote').hidden=!newFrameArmed;
}
function setFrameMode(next){
 if(next===frameMode)return;
 frameMode=next;newFrameArmed=false;panelDrag=null;panelEdit=null;syncPanelSettings();editHint();render();
}
$('panelModeDraw').onclick=()=>setFrameMode('draw');
$('panelModeMove').onclick=()=>setFrameMode('move');
$('panelShape').onchange=()=>{newFrameArmed=true;syncFrameChoice();editHint();render()};
$('panelDrawNew').onclick=()=>{newFrameArmed=!newFrameArmed;syncFrameChoice();editHint();render()};

function listPanels(p){
 if(!p)return [];
 const ids=[...p.layers.keys(),-2,-1].filter(i=>layerExists(p,i));
 return ids.flatMap(i=>(i>=0?p.layers[i]:p.scanEdits?.[scanLayer(p,i)])?.ops.filter(op=>op.kind==='panel').map(op=>({op,i}))??[]);

}
function currentPanel(p=getPage()){
 return selectedPanel?.p===p&&p?listPanels(p).find(ent=>ent.op.id===selectedPanel.id):null;
}
function syncPanelSettings(){
 const p=getPage(),list=listPanels(p),selected=currentPanel(p),select=$('panelItems');
 syncFrameChoice();
 $('panelTargetLayer').textContent=p?'New frames go on: '+layerName(p):'';
 select.replaceChildren(new Option('Choose a panel…',''));
 list.forEach(({op,i},k)=>{
  select.add(new Option('Panel '+pad(k+1)+' · '+frameNames[frameShape(op)]+' · '+layerName(p,i)+(layerVisible(p,i)?'':' (hidden)'),String(k),false,op===selected?.op));
 });
 if(!selected)select.value='';
 $('panelListLabel').hidden=!list.length;$('panelEditor').hidden=!selected;$('panelHelp').hidden=!!selected;
 if(selected){
  const o=selected.op;
  $('panelSlopeField').hidden=frameMode!=='draw'||!angledFrame(o);$('panelSlope').value=frameSlope(o);$('panelSlopeVal').value=frameSlope(o)+'%';
  $('panelWeight').value=o.weight;$('panelWeightVal').value=o.weight+' px';
  $('clipPanel').setAttribute('aria-pressed',String(panelClip?.p===p&&panelClip.id===o.id));
  $('panelOpacity').value=o.opacity??100;$('panelOpacityVal').value=(o.opacity??100)+'%';$('panelColor').value=o.color;
 }
}
function pickPanel(p,op,fromList=false){
 if(op&&!op.id)op.id=textID();
 selectedPanel=op?{p,id:op.id}:null;syncLayerTransfer(p);frameListPick=op&&fromList?selectedPanel:null;panelEdit=null;if(op)newFrameArmed=false;
 syncPanelSettings();editHint();render();
}
function drawMask(p){
 if(panelClip?.p!==p)return mask;
 const q=listPanels(p).find(e=>e.op.id===panelClip.id)?.op;
 if(!q)return mask;
 const a=frameLine(q),r=polygonFrame(q)?[q.x,q.y,q.w,q.h]:[q.x+a,q.y+a,Math.max(0,q.w-a*2),Math.max(0,q.h-a*2)];
 const wrap=bounds=>polygonFrame(q)?{kind:'framePolygon',points:frameInner(q),bounds}:bounds;
 if(!mask)return wrap(r);
 const l=Math.max(r[0],mask[0]),t=Math.max(r[1],mask[1]);
 return wrap([l,t,Math.max(0,Math.min(r[0]+r[2],mask[0]+mask[2])-l),Math.max(0,Math.min(r[1]+r[3],mask[1]+mask[3])-t)]);
}
$('clipPanel').onclick=()=>{
 const p=getPage(),chosen=currentPanel(p);if(!chosen)return;
 panelClip=panelClip?.p===p&&panelClip.id===chosen.op.id?null:{p,id:chosen.op.id};
 syncPanelSettings();syncWorkState();msg(panelClip?'New drawing and fills are clipped to this panel.':'Panel clipping off.');
};
function hitFrameCorner(p,[x,y]){
 const ent=currentPanel(p);if(!ent||!layerVisible(p,ent.i))return null;
 const pts=frameMode==='move'?frameMoveHandles(p,ent.op):frameVertices(ent.op),t=(narrow.matches?16:11)*p.w/Math.max(1,art.clientWidth);
 const d=pts.map(([u,v])=>Math.hypot(u-x,v-y)),near=Math.min(...d);
 return near<=t?{...ent,corner:d.indexOf(near)}:null;
}
let framePointer=null;
function syncPanelPointer(){
 const p=getPage(),isDraw=p&&tool==='panel'&&mode==='draw'&&frameMode==='draw'&&!newFrameArmed&&!hand&&!spaceHand&&!viewOriginal;
 let over=false;
 if(isDraw&&framePointer){
  const r=art.getBoundingClientRect(),{clientX:x,clientY:y}=framePointer;
  if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom)
   over=panelDrag?.p===p&&panelDrag.edit?.corner>=0||!!hitFrameCorner(p,pos(art,framePointer,r));
 }
 art.classList.toggle('panel-point-cursor',over);
}
function trackPanelPointer(e){
 if(e.pointerType==='touch')return;
 framePointer={clientX:e.clientX,clientY:e.clientY};syncPanelPointer();
}
function clearPanelPointer(){framePointer=null;syncPanelPointer()}
art.addEventListener('pointerenter',trackPanelPointer);
art.addEventListener('pointermove',trackPanelPointer);
art.addEventListener('pointerleave',clearPanelPointer);
art.addEventListener('pointercancel',clearPanelPointer);
window.addEventListener('blur',clearPanelPointer);
window.addEventListener('scroll',syncPanelPointer,{passive:true,capture:true});
function framesTopFirst(p){
 const order=new Map(paintOrder(p).map((i,k)=>[i,k]));
 return listPanels(p).reverse().filter(e=>layerVisible(p,e.i)).sort((a,b)=>(order.get(b.i)??-1)-(order.get(a.i)??-1));
}
function frameForMove(p,[x,y]){
 const hit=({op})=>{const pts=frameVertices(op);return frameInside(pts,x,y)||frameEdgeDistance(pts,x,y)<=5*p.w/Math.max(1,art.clientWidth)};
 const ent=currentPanel(p);
 if(ent&&frameListPick?.p===p&&frameListPick.id===ent.op.id&&layerVisible(p,ent.i)&&hit(ent))return ent;
 return framesTopFirst(p).find(hit);
}
function snapPanelPoint(p,[x,y],skip=null){
 if(!$('snapPanel').checked)return [x,y];
 const candidates=listPanels(p).filter(e=>e.op.id!==skip).map(e=>e.op),t=Math.min(28,7*p.w/Math.max(1,art.clientWidth));
 const nearest=(v,nums)=>{let r=v,d=t;for(const n of nums)if(Math.abs(v-n)<d){d=Math.abs(v-n);r=n}return r};
 return [nearest(x,[0,p.w-1,...candidates.flatMap(o=>[o.x,o.x+o.w])]),nearest(y,[0,p.h-1,...candidates.flatMap(o=>[o.y,o.y+o.h])])];
}
function panelGesture(d,point){
 const p=d.p,m=d.edit;
 if(!m)return d.mode==='move'||!d.origin?null:drawFrameRect(snapPanelPoint(p,d.start),snapPanelPoint(p,point),d.shape);
 const o=m.op,delta=[point[0]-d.start[0],point[1]-d.start[1]];
 if(d.mode==='move'){
  if(m.corner>=0)return rescaleFrame(o,m.corner,delta,p);
  const [x,y]=snapPanelPoint(p,[o.x+delta[0],o.y+delta[1]],o.id);
  return {...o,x:Math.round(clamp(x,0,Math.max(0,p.w-o.w))),y:Math.round(clamp(y,0,Math.max(0,p.h-o.h)))};
 }
 const [x,y]=frameVertices(o)[m.corner];
 const target=snapPanelPoint(p,[x+delta[0],y+delta[1]],o.id);
 return frameFromCorner(o,m.corner,[clamp(target[0],0,p.w),clamp(target[1],0,p.h)]);
}
function panelAtBorder(p,[x,y]){
 const r=art.getBoundingClientRect(),tx=9*p.w/Math.max(1,r.width),ty=9*p.h/Math.max(1,r.height);
 return framesTopFirst(p).find(({op:o})=>{
  const pts=frameVertices(o),w=frameLine(o),t=Math.max(tx,ty);
  return frameEdgeDistance(pts,x,y)<=t+(frameInside(pts,x,y)?w:0);
 })?.op;
}
$('panelItems').onchange=e=>{const p=getPage(),v=e.target.value;pickPanel(p,v===''?null:listPanels(p)[Number(v)]?.op,true)};
for(const [id,field,unit] of [['panelWeight','weight',' px'],['panelOpacity','opacity','%'],['panelColor','color',''],['panelSlope','slope','%']]){
 const end=()=>{panelEdit=null};
 $(id).oninput=e=>{
  const p=getPage(),selected=currentPanel(p);if(!selected)return;
  const o=selected.op,value=unit?Number(e.target.value):e.target.value;
  if(value===(field==='opacity'?(o.opacity??100):field==='slope'?frameSlope(o):o[field]))return;
  if(panelEdit?.p!==p||panelEdit.id!==o.id||panelEdit.field!==field){remember(p);panelEdit={p,id:o.id,field}}
  o[field]=value;if(unit)$(id+'Val').value=value+unit;render();save();
 };
 $(id).onchange=end;$(id).onblur=end;
}
function paintPanel(c,o){
 if(o.w<2||o.h<2)return;
 const line=frameLine(o),inset=line/2;
 c.globalAlpha*=(o.opacity??100)/100;c.strokeStyle=o.color;c.lineWidth=line;c.lineJoin='miter';
 if(polygonFrame(o)){const pts=frameVertices(o);polygon(c,pts);c.clip();c.lineWidth=2*line;c.stroke()}
 else c.strokeRect(o.x+inset,o.y+inset,o.w-line,o.h-line);
}
function savePanel(p,o,i,origin){
 if(o.w<4||o.h<4){render();return}
 if(!layerVisible(p,i)||layerInfo(p,i)!==origin){msg('Select a visible layer before drawing a panel.');render();return}
 remember(p);
 o.id=textID();origin.ops.push(o);selectedPanel={p,id:o.id};frameListPick=null;panelEdit=null;newFrameArmed=false;layerUI();editHint();render();save();
}
function paint(c,o){
 c.save();clip(c,o.mask);
 if(o.kind==='panel'){paintPanel(c,o);c.restore();return}
 if(o.kind==='lassoCut'){c.globalCompositeOperation='destination-out';polygon(c,o.points);c.fill('evenodd');c.restore();return}
 if(o.kind==='cutout'||o.kind==='pageImage'){
  const texture=cutoutBitmaps.get(o);
  if(texture){if(o.kind==='pageImage')c.drawImage(texture,o.x,o.y,o.w,o.h);else c.drawImage(texture,o.x,o.y)}
  c.restore();return;
 }

 if(o.kind==='letter'){
  if(!(o.text||'').trim()){c.restore();return}
  const g=glyphLayout(c,o),{x,y,w,lines,lh,padY,style,border}=g;
  if(style!=='plain'){
   c.fillStyle='#fff';c.strokeStyle='#211f1e';c.lineJoin='round';
   letterFrame(c,g);c.fill();if(border>0){c.lineWidth=border;c.stroke()}
  }
  c.fillStyle=o.color||'#17171b';c.textBaseline='middle';c.textAlign='center';lines.forEach((line,i)=>c.fillText(line,x+w/2,y+padY+lh*(i+.52)));c.restore();return;
 }
 if(o.kind==='fill'){c.fillStyle=o.color;c.globalAlpha=o.opacity;for(const [x,y,l] of o.runs)c.fillRect(x,y,l,1);c.restore();return}
 if(!o.points?.length){c.restore();return}
 if(o.kind==='erase'&&Number.isFinite(o.hardness)){eraseStroke(c,o);c.restore();return}
 c.lineCap=c.lineJoin='round';c.lineWidth=o.size;c.strokeStyle=c.fillStyle=o.color;c.globalAlpha=o.opacity;c.globalCompositeOperation=o.kind==='erase'?'destination-out':'source-over';if(o.tip==='fade'){c.filter='blur('+Math.max(1,o.size*.23)+'px)';c.globalAlpha*=.66}
 const [x,y]=o.points[0];c.beginPath();c.moveTo(x,y);if(o.points.length===1)c.lineTo(x+.1,y);else for(const [a,b] of o.points.slice(1))c.lineTo(a,b);c.stroke();c.restore();
}
function editedScan(p,b,i,preview=null,framePreview=null,inkOnly=false){
 const src=i===-1?b.ink:b.shade,l=layerInfo(p,i);
 if(!l.ops.length&&!preview&&!framePreview?.append)return src;
 const f=blank(p.w,p.h),c=ctx(f);c.drawImage(src,0,0);
 for(const o of l.ops)if(!inkOnly||!['panel','letter'].includes(o.kind))paint(c,o===framePreview?.from?framePreview.to:o);
 if(preview)paint(c,preview);
 if(framePreview?.append)paint(c,framePreview.to);
 return f;
}
function drawLayer(c,can,opacity=100){c.save();c.globalAlpha=opacity/100;c.drawImage(can,0,0);c.restore()}
function warmCutouts(p){
 const jobs=[];for(const l of [...p.layers,...Object.values(p.scanEdits||{})])for(const o of l.ops||[]){
  if(!['cutout','pageImage'].includes(o.kind)||cutoutBitmaps.has(o))continue;
  let job=cutoutLoads.get(o);if(!job){job=imgFrom(o.url).then(i=>cutoutBitmaps.set(o,i)).catch(()=>{});cutoutLoads.set(o,job)}jobs.push(job);
 }return Promise.all(jobs);
}
function renderLayer(p,b,i,preview=null,drag=null,reuse=null,framePreview=null,pencilPreview=null,position=null){
 const f=reuse??blank(p.w,p.h),c=ctx(f),l=layerInfo(p,i);
 if(reuse)c.clearRect(0,0,p.w,p.h);
 if(i===0){c.fillStyle='#fff';c.fillRect(0,0,p.w,p.h);if(b&&p.pencil)drawLayer(c,editedScan(p,b,-2,null,pencilPreview),layerInfo(p,-2).opacity)}
 if(i===-1&&b)c.drawImage(b.ink,0,0);
 for(const o of l.ops){if(i===0&&o.kind==='letter'&&!o.onActiveLayer)continue;if(drag?.s.cutId&&o.id===drag.s.cutId)continue;paint(c,o===framePreview?.from?framePreview.to:o===position?.from?position.to:o)}
 if(preview)paint(c,preview);
 if(framePreview?.append)paint(c,framePreview.to);
 if(drag&&!drag.s.cutId)paint(c,{kind:'lassoCut',points:drag.s.points});
 return f;
}
function legacyLettering(p,preview,drag){
 const bg=p.layers[0];if(!bg.ops.some(o=>o.kind==='letter'&&!o.onActiveLayer))return null;
 const f=blank(p.w,p.h),c=ctx(f);for(const o of bg.ops)if(o.kind==='letter'?!o.onActiveLayer:['erase','lassoCut'].includes(o.kind))paint(c,o);
 if(preview?.kind==='erase')paint(c,preview);
 if(drag&&!drag.s.cutId)paint(c,{kind:'lassoCut',points:drag.s.points});
 return f;
}
async function compose(p,orig=false,preview=null,previewLayer=p.layer,floating=null,framePreview=null,position=null){
 const f=blank(p.w,p.h),c=ctx(f),b=await base(p);
 if(orig&&b){c.fillStyle='#fff';c.fillRect(0,0,p.w,p.h);c.drawImage(b.original,0,0);return f}
 await warmCutouts(p);if(letterEntries(p).length)await fontReady;
 const d=floating?.s.p===p&&(floating.dx||floating.dy)?floating:null;
 const onLayer=i=>d?.s.i===i?d:null, stroke=i=>previewLayer===i?preview:null;
 let scratch=null;
 for(const i of paintOrder(p)){
  if(layerVisible(p,i)){
   const l=layerInfo(p,i);
   if(i<1||l.ops.length||stroke(i)||framePreview?.layer===i){
    scratch??=blank(p.w,p.h);
    c.save();applyLayerClip(c,p,i,framePreview);
    drawLayer(c,renderLayer(p,b,i,stroke(i),onLayer(i),scratch,framePreview?.layer===i?framePreview:null,framePreview?.layer===-2?framePreview:null,position),l.opacity);
    c.restore();
   }
  }
  if(i===-1&&layerVisible(p,0)){const legacy=legacyLettering(p,stroke(0),onLayer(0));if(legacy)drawLayer(c,legacy,p.layers[0].opacity)}
 }
 if(d?.s.piece){const {left,top}=d.s.bounds;c.save();c.globalAlpha=d.s.opacity/100;c.drawImage(d.s.piece,left+d.dx,top+d.dy);c.restore()}
 return f;
}
async function render(){const id=++lastFrame,p=getPage();if(!p)return;
 try{
  const drag=panelDrag?.p===p&&panelDrag.op?panelDrag:null;
  const swap=drag?.edit?{from:drag.edit.op,to:drag.op,layer:drag.edit.i}:
   drag&&drag.op.w>=4&&drag.op.h>=4?{to:drag.op,append:true,layer:drag.layer}:null;
  const f=await compose(p,viewOriginal,gesture?.op,gesture?.layer,lassoDrag,swap);if(id!==lastFrame)return;
  if(art.width!==p.w||art.height!==p.h){art.width=p.w;art.height=p.h;syncStrokeCursor()}
  syncCanvasView();
  const c=ctx(art);c.clearRect(0,0,p.w,p.h);c.drawImage(f,0,0);
  if(scanCompare&&mode==='scan'&&p.image&&!viewOriginal){
   const b=await base(p);if(id!==lastFrame)return;
   c.save();c.beginPath();c.rect(0,0,p.w/2,p.h);c.clip();c.drawImage(b.original,0,0);c.restore();
   c.save();c.strokeStyle='#ff936d';c.lineWidth=Math.max(2,p.w/350);c.beginPath();c.moveTo(p.w/2,0);c.lineTo(p.w/2,p.h);c.stroke();c.restore();
  }
  if(!viewOriginal&&mode==='draw'&&tool==='panel'){
   syncPanelPointer();
   c.save();
   const active=currentPanel(p);
   if(drag&&!drag.edit){
    // Outline the new shape when the destination is below existing ink.
    c.setLineDash([4,3]);c.strokeStyle='#fc6d35';c.lineWidth=1.4*p.w/Math.max(1,art.clientWidth);
    polygon(c,frameVertices(drag.op));c.stroke();
   }else if(active&&!newFrameArmed&&layerVisible(p,active.i)){
    const o=drag?.op??active.op,u=p.w/Math.max(1,art.clientWidth),move=frameMode==='move';
    const pts=move?frameMoveHandles(p,o):frameVertices(o),color=move?'#1681bc':'#fc6d35';
    c.lineWidth=1.4*u;c.setLineDash(move?[]:[5*u,4*u]);c.strokeStyle=color;
    if(move||polygonFrame(o)){polygon(c,pts);c.stroke()}else c.strokeRect(o.x-3*u,o.y-3*u,o.w+6*u,o.h+6*u);
    c.setLineDash([]);c.fillStyle=color;
    for(const [x,y] of pts){
     c.beginPath();if(move)c.rect(x-4.7*u,y-4.7*u,9.4*u,9.4*u);else c.arc(x,y,4*u,0,2*Math.PI);
     c.fill();c.strokeStyle='white';c.lineWidth=u;c.stroke();
    }
   }
   c.restore();
  }
  if(!viewOriginal&&mode==='draw'&&tool==='select'){
   const ring=lassoDraft?.points??lasso?.points;if(ring?.length>1){
    const dx=lassoDrag?.dx??0,dy=lassoDrag?.dy??0;c.save();c.translate(dx,dy);polygon(c,ring,!lassoDraft);c.strokeStyle='#fff';c.lineWidth=4;c.stroke();c.strokeStyle='#f36638';c.lineWidth=2.5;c.setLineDash([8,6]);c.stroke();c.restore();
   }
  }
  if(!viewOriginal&&mode==='draw'&&tool==='text'){const chosen=currentText(p);if(narrow.matches&&chosen)drawLetterPreview(f,c,chosen);if(chosen&&layerVisible(p,chosen.i)){c.save();const q=glyphLayout(c,chosen.op);c.strokeStyle='#fc6d35';c.lineWidth=2.5;c.setLineDash([8,5]);c.strokeRect(q.x-q.margin,q.y-q.margin,q.w+q.margin*2,q.h+q.tail+q.margin*2);c.restore()}}
 }catch(e){msg('Could not display this page.');console.error(e)}
}
function drawLetterPreview(composed,canvasContext,entry){
 const f=$('letterPreview'),o=entry.op;
 canvasContext.save();const g=glyphLayout(canvasContext,o);canvasContext.restore();
 const w=Math.min(composed.width,g.w+Math.max(28,g.size)),h=Math.min(composed.height,g.h+g.tail+Math.max(24,g.size*.75));
 const x=clamp(g.x+g.w/2-w/2,0,composed.width-w),y=clamp(g.y+(g.h+g.tail)/2-h/2,0,composed.height-h);
 const scale=Math.min(2,285/w,108/h);
 f.width=Math.max(1,Math.round(w*scale));f.height=Math.max(1,Math.round(h*scale));
 ctx(f).drawImage(composed,x,y,w,h,0,0,f.width,f.height);
}
function lassoUI(){
 $('clearMask').disabled=!lasso&&!lassoDraft;
 $('lassoStatus').textContent=lasso?(lasso.piece?'Drag the outlined area to move it.':'Preparing the cutout…'):'Circle part of the active layer, then drag it.';
 art.classList.toggle('has-lasso',!!lasso?.piece);
}
function clearLasso(redraw=true){lasso=null;lassoDraft=null;lassoDrag=null;mask=null;lassoUI();if(redraw)render()}
function ringBounds(points,w,h){
 let left=w,top=h,right=0,bottom=0;
 for(const [x,y] of points){left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)}
 left=Math.max(0,Math.floor(left));top=Math.max(0,Math.floor(top));right=Math.min(w,Math.ceil(right)+1);bottom=Math.min(h,Math.ceil(bottom)+1);
 return {left,top,w:right-left,h:bottom-top};
}
function liftable(canvas){
 const bytes=ctx(canvas).getImageData(0,0,canvas.width,canvas.height).data;for(let i=3;i<bytes.length;i+=4)if(bytes[i]>12)return true;return false;
}
async function prepareLasso(d){
 const {p,i,points}=d;if(points.length<3)return;
 const bounds=ringBounds(points,p.w,p.h);if(bounds.w<4||bounds.h<4)return;
 const s={p,i,points,bounds,opacity:layerInfo(p,i).opacity??100,piece:null};lasso=s;lassoUI();render();
 try{
  const b=await base(p);await warmCutouts(p);if(letterEntries(p).length)await fontReady;if(lasso!==s)return;
  const full=renderLayer(p,b,i),fc=ctx(full);if(i===0){const legacy=legacyLettering(p);if(legacy)fc.drawImage(legacy,0,0)}
  const f=blank(bounds.w,bounds.h),c=ctx(f);c.translate(-bounds.left,-bounds.top);polygon(c,points);c.clip('evenodd');applyLayerClip(c,p,i);c.drawImage(full,0,0);
  if(!liftable(f)){clearLasso();msg('No artwork inside that outline on the selected layer.');return}
  s.piece=f;lassoUI();render();
 }catch{if(lasso===s)clearLasso();msg('Could not prepare that selection.')}
}
function endLassoMove(d){
 if(d.s.p!==getPage()||(!d.dx&&!d.dy)){render();return}
 const s=d.s,p=s.p;remember(p);
 const x=s.bounds.left+d.dx,y=s.bounds.top+d.dy, layer=layerInfo(p,s.i);
 if(s.cutId){
  const o=layer.ops.find(o=>o.kind==='cutout'&&o.id===s.cutId);if(o){o.x=x;o.y=y}
 }else{
  layer.ops.push({kind:'lassoCut',points:s.points});
  const o={kind:'cutout',id:textID(),x,y,url:s.piece.toDataURL('image/png')};cutoutBitmaps.set(o,s.piece);
  if(p.layers.length<16){const n=p.layers.filter(l=>l.name.startsWith('Cutout ')).length+1;
   p.layers.push({name:'Cutout '+pad(n),show:true,opacity:s.opacity,ops:[o]});s.i=p.layers.length-1;
  }else{layer.ops.push(o);msg('Layer limit reached. The cutout moved within this layer.')}
  s.cutId=o.id;p.layer=s.i;
 }
 s.points=s.points.map(([a,b])=>[a+d.dx,b+d.dy]);s.bounds={...s.bounds,left:x,top:y};lassoUI();layerUI();render();save();
}
function pos(c,e,r=c.getBoundingClientRect()){return [clamp((e.clientX-r.left)*c.width/r.width,0,c.width-1),clamp((e.clientY-r.top)*c.height/r.height,0,c.height-1)]}
const viewport=$('viewport');
let zoomFactor=1, viewFit=1, hand=false, spaceHand=false, pan=null, pinch=null;
const panPointers=new Map();
function syncCanvasView(){
 const w=art.width,h=art.height;if(!w||!h||!viewport.clientWidth||!viewport.clientHeight)return;
 const pad=narrow.matches?12:24;
 viewFit=Math.max(.02,Math.min((viewport.clientWidth-pad-16)/w,(viewport.clientHeight-pad-16)/h,1));
 const scale=clamp(viewFit*zoomFactor,.02,Math.max(1,Math.min(8,12000/Math.max(w,h))));
 art.style.width=(w*scale)+'px';art.style.height=(h*scale)+'px';
 $('zoomRead').value=Math.round(scale*100)+'%';
 syncStrokeCursor();
}
function sizePhoneDesk(){
 if(!narrow.matches||$('stage').hidden||onboarding)return;
 const board=document.querySelector('#stage .board'),box=board.getBoundingClientRect(),style=getComputedStyle(board);
 const dock=$('mobileDeskDock').getBoundingClientRect().height,pages=$('deskPages').getBoundingClientRect().height;
 // Keep page navigation above the dock on phones without covering the bottom of the paper.
 const available=innerHeight-(box.top+scrollY)-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)-dock-pages-14;
 const value=Math.max(218,Math.floor(available))+'px';
 if($('stage').style.getPropertyValue('--desk-phone-height')!==value)$('stage').style.setProperty('--desk-phone-height',value);
}
const deskLayoutObserver=new ResizeObserver(sizePhoneDesk);
for(const node of [document.querySelector('.topbar'),document.querySelector('#stage .stageHead'),$('workState'),$('mobileViewSlot'),$('mobileDeskDock'),$('deskPages')])deskLayoutObserver.observe(node);
window.addEventListener('resize',sizePhoneDesk);
function resetCanvasView(){zoomFactor=1;viewport.scrollLeft=viewport.scrollTop=0}
function changeZoom(factor,x,y){
 const r=art.getBoundingClientRect(),vr=viewport.getBoundingClientRect();
 x??=vr.left+vr.width/2;y??=vr.top+vr.height/2;
 const ax=clamp((x-r.left)/Math.max(1,r.width),0,1),ay=clamp((y-r.top)/Math.max(1,r.height),0,1);
 const upper=Math.max(1,Math.min(8,12000/Math.max(art.width,art.height)))/viewFit;
 zoomFactor=clamp(factor,.35,upper);syncCanvasView();
 const after=art.getBoundingClientRect();
 viewport.scrollLeft+=after.left+ax*after.width-x;viewport.scrollTop+=after.top+ay*after.height-y;
}
function handState(){
 viewport.classList.toggle('hand',hand||spaceHand);$('panView').setAttribute('aria-pressed',String(hand));
 if(hand||spaceHand)hideStrokeCursor();
 syncWorkState();
}
$('fitView').onclick=()=>{resetCanvasView();syncCanvasView()};
$('zoomOut').onclick=()=>changeZoom(zoomFactor/1.25);
$('zoomIn').onclick=()=>changeZoom(zoomFactor*1.25);
$('actualSize').onclick=()=>changeZoom(1/viewFit);
$('panView').onclick=()=>{hand=!hand;handState()};
viewport.addEventListener('wheel',e=>{
 if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();
 changeZoom(zoomFactor*Math.exp(-clamp(e.deltaY,-160,160)*.003),e.clientX,e.clientY);
},{passive:false});
window.addEventListener('keydown',e=>{
 if(e.code!=='Space'||e.repeat||!['BODY','CANVAS','DIV'].includes(e.target.tagName)||mode==='chapter'||document.querySelector('dialog[open]'))return;
 e.preventDefault();spaceHand=true;handState();
});
window.addEventListener('keyup',e=>{if(e.code==='Space'){spaceHand=false;handState()}});
window.addEventListener('blur',()=>{spaceHand=false;pan=null;pinch=null;panPointers.clear();viewport.classList.remove('panning');handState()});
const pointerDist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
viewport.addEventListener('pointerdown',e=>{
 if(!(hand||spaceHand||e.button===1)||e.button>1)return;
 e.preventDefault();e.stopPropagation();hideStrokeCursor();
 panPointers.set(e.pointerId,[e.clientX,e.clientY]);viewport.setPointerCapture(e.pointerId);
 if(panPointers.size===2){const [a,b]=[...panPointers.values()];pinch={d:pointerDist(a,b),f:zoomFactor}}
 if(panPointers.size===1)pan={pid:e.pointerId,x:e.clientX,y:e.clientY,l:viewport.scrollLeft,t:viewport.scrollTop};
 viewport.classList.add('panning');
},true);
viewport.addEventListener('pointermove',e=>{
 if(!panPointers.has(e.pointerId))return;e.stopPropagation();panPointers.set(e.pointerId,[e.clientX,e.clientY]);
 if(pinch&&panPointers.size===2){const [a,b]=[...panPointers.values()];if(pinch.d>5)changeZoom(pinch.f*pointerDist(a,b)/pinch.d,(a[0]+b[0])/2,(a[1]+b[1])/2)}
 else if(pan?.pid===e.pointerId){viewport.scrollLeft=pan.l+pan.x-e.clientX;viewport.scrollTop=pan.t+pan.y-e.clientY}
},true);
function endPan(e){
 if(!panPointers.delete(e.pointerId))return;
 e.stopPropagation();pinch=null;pan=null;
 if(panPointers.size===1){const [[pid,[x,y]]]=[...panPointers];pan={pid,x,y,l:viewport.scrollLeft,t:viewport.scrollTop}}
 if(!panPointers.size)viewport.classList.remove('panning');
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(type,endPan,true);
new ResizeObserver(syncCanvasView).observe(viewport);
const strokeCursor=$('strokeCursor'), strokeRings=[...strokeCursor.children];
let strokePointer=null, eraserTouch=null;
function hideStrokeCursor(){
 strokePointer=null;eraserTouch=null;
 strokeCursor.setAttribute('hidden','');art.classList.remove('stroke-cursor-active');
}
function syncStrokeCursor(){
 if(!strokePointer)return;
 if(mode!=='draw'||!['pen','erase'].includes(tool)||hand||spaceHand||viewOriginal){hideStrokeCursor();return}
 const r=art.getBoundingClientRect(),point=strokePointer;
 const stroke=gesture?.pid===point.pointerId&&gesture.op.kind===tool?gesture.op:null;
 const inside=point.clientX>=r.left&&point.clientX<r.right&&point.clientY>=r.top&&point.clientY<r.bottom;
 if(!r.width||!r.height||(!inside&&!stroke)){hideStrokeCursor();return}
 const board=art.parentElement, box=board.getBoundingClientRect();
 const sx=r.width/art.width,sy=r.height/art.height;
 const [x,y]=pos(art,point,r),diameter=stroke?.size??(tool==='pen'?penDiameter():Number($('eraserSize').value));
 strokeCursor.dataset.kind=tool;
 Object.assign(strokeCursor.style,{left:(r.left-box.left-board.clientLeft)+'px',top:(r.top-box.top-board.clientTop)+'px',width:r.width+'px',height:r.height+'px'});
 for(const ring of strokeRings){
  ring.setAttribute('cx',x*sx);ring.setAttribute('cy',y*sy);
  ring.setAttribute('rx',diameter*sx/2);ring.setAttribute('ry',diameter*sy/2);
 }
 strokeCursor.removeAttribute('hidden');art.classList.add('stroke-cursor-active');
}
function trackStrokeCursor(e){
 if(mode!=='draw'||!['pen','erase'].includes(tool)||hand||spaceHand||!e.isPrimary)return;
 if(e.pointerType==='touch'&&(tool!=='erase'||eraserTouch!==e.pointerId))return;
 strokePointer={clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId};syncStrokeCursor();
}
art.addEventListener('pointerenter',trackStrokeCursor);
art.addEventListener('pointermove',trackStrokeCursor);
art.addEventListener('pointerdown',e=>{
 if(mode!=='draw'||!['pen','erase'].includes(tool)||!e.isPrimary||e.button!==0)return;
 if(e.pointerType==='touch'&&tool==='erase')eraserTouch=e.pointerId;
 trackStrokeCursor(e);
});
art.addEventListener('pointerup',e=>{if(e.pointerType==='touch')hideStrokeCursor();else queueMicrotask(()=>trackStrokeCursor(e))});
art.addEventListener('pointerleave',hideStrokeCursor);
art.addEventListener('pointercancel',hideStrokeCursor);
window.addEventListener('blur',hideStrokeCursor);
window.addEventListener('scroll',syncStrokeCursor,{passive:true,capture:true});
new ResizeObserver(syncStrokeCursor).observe(art);
function penDiameter(){return Number($('size').value)*($('brush').value==='fine'?.55:1)}
function settings(){if(tool==='erase')return {size:+$('eraserSize').value,hardness:+$('hardness').value};return {size:penDiameter(),tip:$('brush').value,opacity:+$('opacity').value/100,color:$('color').value}}
function syncWorkState(){
 const p=getPage();if(!p)return;
 const q=panelClip?.p===p?listPanels(p).findIndex(e=>e.op.id===panelClip.id):-1;
 const tag=hand||spaceHand?'Hand':mode==='scan'?'Scan':({pen:'Pen',erase:'Eraser',fill:'Fill',select:'Select',text:'Text',panel:'Panel'})[tool];
 $('workState').textContent=tag+' · '+(mode==='scan'?(p.needsCrop?'Check crop · ':'')+p.name:layerName(p)+(q>=0?' · Clipped to Panel '+pad(q+1):''));
 $('workState').dataset.critical=String(hand||spaceHand||q>=0||(mode==='scan'&&p.needsCrop));
}
function mobileCanvasFocus(){
 if(!narrow.matches||!inspectorOpen||mode!=='draw'||tool!=='text'||mobilePanel!=='context')return;
 const p=getPage(),v=currentText(p);if(!v)return;
 const c=ctx(art);c.save();const g=glyphLayout(c,v.op);c.restore();
 const a=art.getBoundingClientRect(),vr=viewport.getBoundingClientRect(),sheet=$('controls').getBoundingClientRect();
 const target=Math.max(30,(vr.top+Math.min(vr.bottom,sheet.top))/2);
 let push=a.top+(g.y+g.h/2)*a.height/p.h-target;
 const before=viewport.scrollTop;viewport.scrollTop+=push;
 push-=viewport.scrollTop-before;
 if(Math.abs(push)>10)window.scrollBy({top:push,behavior:'instant'});
}
window.visualViewport?.addEventListener('resize',()=>{
 const v=window.visualViewport;
 document.body.style.setProperty('--keyboard-inset',Math.max(0,innerHeight-v.height-v.offsetTop)+'px');
 requestAnimationFrame(mobileCanvasFocus);
});
function editHint(){syncWorkState();if(tool==='panel'&&mode==='draw'){$('hint').textContent=newFrameArmed?'Drag to draw the new '+frameNames[$('panelShape').value].toLowerCase()+', even inside another frame.':frameMode==='move'?'Drag a frame to move it, or drag its corner to scale it.':currentPanel()?'Drag a corner to reshape it. Use Move to reposition or scale.':'Drag to draw a panel, or click a border to edit it.';return}const hints={pen:'Draw on',erase:'Erase from',fill:'Fill an enclosed area on',select:'Circle the artwork you want to move on',text:'Use the Text panel to add lettering.'};const p=getPage();$('hint').textContent=mode==='scan'?'Straighten, then compare your scan with Original.':(tool==='text'?(currentText(p)?'Drag the highlighted box to move it.':hints.text):(p?hints[tool]+' '+layerName(p)+'.':''))}
$('tools').addEventListener('click',e=>{
 const t=e.target.closest('[data-tool]');if(!t)return;
 const next=t.dataset.tool,phone=narrow.matches;
 if(!phone)desktopContextOpen=true;
 const openProperties=!phone?false:next==='panel'||next==='text';
 if(phone&&(openProperties||inspectorOpen))mobilePanel='context';
 chooseTool(next);
 if(openProperties)setInspector(true,next==='text');

});
const fillSwatches=[...document.querySelectorAll('[data-fill-color]')];
function syncFill(){
 $('fillGapVal').value=$('fillGap').value+' px';$('fillToleranceVal').value=$('fillTolerance').value;
 const v=$('fillColor').value;
 for(const b of fillSwatches)b.setAttribute('aria-pressed',String(b.dataset.fillColor===v));
 $('fillOpacityVal').value=$('fillOpacity').value+'%';
}
for(const b of fillSwatches)b.onclick=()=>{$('fillColor').value=b.dataset.fillColor;syncFill()};
$('fillColor').oninput=syncFill;$('fillOpacity').oninput=syncFill;$('fillGap').oninput=$('fillTolerance').oninput=syncFill;syncFill();
function letterEntries(p,visibleOnly=false){
 const scan=p.image?[-2,-1]:[], ordered=paintOrder(p);
 const ids=(visibleOnly?(p.image?[-2,...ordered]:ordered):[...scan,...p.layers.keys()]).filter(i=>layerExists(p,i)),out=[];
 for(const i of ids){
  if(visibleOnly&&(!layerVisible(p,i)||(layerInfo(p,i).opacity??100)===0))continue;
  const l=layerInfo(p,i);for(let j=0;j<l.ops.length;j++){const op=l.ops[j];if(op.kind==='letter')out.push({p,i,j,op})}
 }
 return out;
}
function currentText(p=getPage()){
 if(!p||activeText?.p!==p)return null;
 return letterEntries(p).find(x=>x.op.id===activeText.id)||null;
}
function textID(){return crypto.randomUUID?.()??('letter-'+Date.now()+'-'+Math.random().toString(36).slice(2))}
function pickText(entry){
 if(!entry.op.id)entry.op.id=textID();activeText={p:entry.p,id:entry.op.id};entry.p.layer=entry.i===-2?0:entry.i;
 syncTextPanel();layerUI();editHint();render();save();
}
function textLabel(op){return (op.text||'').trim().replace(/\s+/g,' ').slice(0,28)||'Empty text box'}
function syncLetterFrame(op){
 const style=letterStyle(op);
 $('borderField').hidden=style==='plain';$('tailField').hidden=!hasTail(style);
 $('textBorder').value=borderWeight(op);$('textBorderVal').value=$('textBorder').value+' px';
 $('textTail').value=tailLength(op);$('textTailVal').value=$('textTail').value+' px';
}
function syncTextPanel(){
 const p=getPage(), entries=p?letterEntries(p):[],sel=$('textItems'),chosen=currentText(p);
 $('textTargetLayer').textContent=p?'New text goes on: '+layerName(p):'';
 sel.replaceChildren();$('textListLabel').hidden=!entries.length;$('textEditor').hidden=!chosen;
 if(!chosen&&entries.length){const lead=document.createElement('option');lead.value='';lead.textContent='Choose a text box…';sel.append(lead)}
 entries.forEach(({op},i)=>{const opt=document.createElement('option');opt.value=String(i);opt.textContent=textLabel(op);opt.selected=op===chosen?.op;sel.append(opt)});
 if(chosen){const {op}=chosen;$('letter').value=op.text;$('textFont').value=Object.hasOwn(letteringFonts,op.font)?op.font:'classic';$('textStyle').value=letterStyle(op);syncLetterFrame(op);$('textSize').value=op.size;$('textSizeVal').value=op.size+' px';$('textColor').value=/^#[a-f0-9]{6}$/i.test(op.color)?op.color:'#17171b'}
}
$('textItems').onchange=e=>{const value=e.target.value;if(value==='')return;const it=letterEntries(getPage())[+value];if(it)pickText(it)};
$('addText').onclick=()=>{
 const p=getPage(),i=p.layer;if(!layerVisible(p,i)){msg('Select a visible layer before adding text.');return}
 remember(p);
 const size=clamp(Math.round(p.w*.05),28,65),offset=letterEntries(p).length%4;
 const op={kind:'letter',onActiveLayer:true,id:textID(),x:Math.round(p.w*(.14+offset*.07)),y:Math.round(p.h*(.22+offset*.055)),text:'Your text here',size,font:'comic',style:'bubble',color:'#17171b'};
 layerInfo(p,i).ops.push(op);chooseTool('text');pickText({p,i,op});$('letter').focus({preventScroll:true});$('letter').select();if(narrow.matches)requestAnimationFrame(mobileCanvasFocus);
};
let textTransaction=null;
for(const [id,field] of [['letter','text'],['textFont','font'],['textStyle','style'],['textSize','size'],['textColor','color'],['textBorder','border'],['textTail','tail']]){
 $(id).oninput=e=>{
  const v=currentText();if(!v)return;if(textTransaction?.id!==v.op.id||textTransaction?.field!==field){remember(v.p);textTransaction={id:v.op.id,field}}
  v.op[field]=['size','border','tail'].includes(field)?+e.target.value:e.target.value;
  if(['style','size','border','tail'].includes(field))syncLetterFrame(v.op);
  if(field==='size')$('textSizeVal').value=e.target.value+' px';
  if(field==='text'&&$('textItems').selectedOptions[0])$('textItems').selectedOptions[0].textContent=textLabel(v.op);
  render();save();
 };
 $(id).onblur=()=>{textTransaction=null};
 if(id==='textFont'||id==='textStyle'||id==='textBorder'||id==='textTail')$(id).onchange=()=>{textTransaction=null};
}
$('removeText').onclick=()=>{const v=currentText();if(!v)return;remember(v.p);layerInfo(v.p,v.i).ops.splice(v.j,1);activeText=null;syncTextPanel();layerUI();editHint();render();save()};
$('showOnPage').onclick=()=>{if(narrow.matches)setInspector(false);art.scrollIntoView({block:'center',behavior:'smooth'})};
function textAt(p,xy){
 const c=ctx(art);for(const entry of letterEntries(p,true).reverse()){
  c.save();const g=glyphLayout(c,entry.op);c.restore();
  if(xy[0]>=g.x-g.margin-5&&xy[0]<=g.x+g.w+g.margin+5&&xy[1]>=g.y-g.margin-5&&xy[1]<=g.y+g.h+g.tail+g.margin+5)return {entry,g};
 }return null;
}
function pushOp(o,i=getPage().layer){const p=getPage();remember(p);layerInfo(p,i).ops.push(o);layerUI();render();save()}
function flood(x,y,c,m,tol=42,gap=0){const w=c.width,h=c.height,pts=frameMaskOK(m)?m.points:null,bounds=pts?m.bounds:m;
 const minX=Math.max(0,Math.ceil(bounds?.[0]??0)),minY=Math.max(0,Math.ceil(bounds?.[1]??0)),maxX=Math.min(w-1,Math.floor(bounds?bounds[0]+bounds[2]:w-1)),maxY=Math.min(h-1,Math.floor(bounds?bounds[1]+bounds[3]:h-1));
 if(x<minX||x>maxX||y<minY||y>maxY||pts&&(pts.length<3||!frameInside(pts,x+.5,y+.5)))return [];
 const rows=pts?new Float64Array((maxY-minY+1)*2):null;
 if(pts)for(let yy=minY;yy<=maxY;yy++){
  const py=yy+.5,i=(yy-minY)*2,edges=[];
  for(let j=0;j<pts.length;j++){
   const [a,b]=pts[j],[u,v]=pts[(j+1)%pts.length];
   if(py>=Math.min(b,v)&&py<Math.max(b,v))edges.push(a+(u-a)*(py-b)/(v-b));
  }
  rows[i]=edges.length?Math.ceil(Math.min(...edges)-.5):Infinity;rows[i+1]=edges.length?Math.floor(Math.max(...edges)-.5):-Infinity;
 }
 const data=ctx(c).getImageData(0,0,w,h).data, t=(y*w+x)*4, seen=new Uint8Array(w*h), queue=new Int32Array(w*h);let a=0,b=0;
 const blocked=new Uint8Array(gap?w*h:0);
 if(gap){
  const ink=i=>{const j=i*4;return data[j+3]>90&&luma(data,j)<130&&Math.max(Math.abs(data[j]-data[t]),Math.abs(data[j+1]-data[t+1]),Math.abs(data[j+2]-data[t+2]))>tol};
  for(let yy=minY;yy<=maxY;yy++)for(let xx=minX,last=-1000;xx<=maxX;xx++)if(ink(yy*w+xx)){
   if(xx-last-1<=gap)for(let k=last+1;k<xx;k++)blocked[yy*w+k]=1;last=xx;
  }
  for(let xx=minX;xx<=maxX;xx++)for(let yy=minY,last=-1000;yy<=maxY;yy++)if(ink(yy*w+xx)){
   if(yy-last-1<=gap)for(let k=last+1;k<yy;k++)blocked[k*w+xx]=1;last=yy;
  }
 }
 function push(i){if(seen[i]||blocked[i])return;seen[i]=1;if(rows){const j=(Math.floor(i/w)-minY)*2,xx=i%w;if(xx<rows[j]||xx>rows[j+1])return}const j=i*4;if(Math.max(Math.abs(data[j]-data[t]),Math.abs(data[j+1]-data[t+1]),Math.abs(data[j+2]-data[t+2]),Math.abs(data[j+3]-data[t+3]))>tol)return;seen[i]=2;queue[b++]=i}
 push(y*w+x);while(a<b){const i=queue[a++],xx=i%w,yy=(i-xx)/w;if(xx>minX)push(i-1);if(xx<maxX)push(i+1);if(yy>minY)push(i-w);if(yy<maxY)push(i+w)}
 const runs=[];for(let yy=minY;yy<=maxY;yy++)for(let xx=minX;xx<=maxX;xx++){if(seen[yy*w+xx]!==2)continue;let s=xx;while(xx<maxX&&seen[yy*w+xx+1]===2)xx++;runs.push([s,yy,xx-s+1])}return runs;
}
art.addEventListener('pointerdown',async e=>{if(mode!=='draw'||e.button!==0||!e.isPrimary)return;const p=getPage(),i=p.layer,xy=pos(art,e);
 if(viewOriginal){msg('Switch off Original to edit the page.');return}
 if(tool==='text'){
  const hit=textAt(p,xy);if(!hit)return;
  const {entry,g}=hit;pickText(entry);art.setPointerCapture(e.pointerId);
  textDrag={p,op:entry.op,origin:[entry.op.x,entry.op.y],xy,box:g,pid:e.pointerId,moved:false};
  return;
 }
 if(tool==='panel'){
  art.setPointerCapture(e.pointerId);
  let edit=newFrameArmed?null:hitFrameCorner(p,xy);
  if(frameMode==='move'&&!edit){
   const hit=frameForMove(p,xy);
   if(hit){if(currentPanel(p)?.op!==hit.op)pickPanel(p,hit.op);edit={...hit,corner:-1}}
  }
    const writable=layerVisible(p,i);
  if(frameMode==='draw'&&!edit&&!writable&&!panelAtBorder(p,xy)){msg('Select a visible layer before drawing a panel.');return}
  panelDrag={p,pid:e.pointerId,start:xy,screen:[e.clientX,e.clientY],op:null,mode:frameMode,shape:$('panelShape').value,edit,layer:i,origin:writable?layerInfo(p,i):null};
  return;
 }
 if(!layerVisible(p,i)){msg('Show the selected layer to edit it.');return}
 if(tool==='fill'){const color=$('fillColor').value,opacity=+$('fillOpacity').value/100,selection=drawMask(p);const f=await compose(p);if(p!==getPage())return;const runs=flood(...xy.map(Math.floor),f,selection,+$('fillTolerance').value,+$('fillGap').value);if(runs.length)pushOp({kind:'fill',runs,color,opacity},i);return}
 art.setPointerCapture(e.pointerId);
 if(tool==='select'){
  const s=lasso,c=ctx(art);let inside=false;if(s?.p===p&&s.i===i){polygon(c,s.points);inside=c.isPointInPath(xy[0],xy[1],'evenodd')}
  if(inside&&!s.piece)return;
  if(inside){lassoDrag={s,pid:e.pointerId,xy,dx:0,dy:0};return}
  clearLasso(false);lassoDraft={p,i,pid:e.pointerId,points:[xy]};lassoUI();render();return;
 }
 gesture={p,layer:i,pid:e.pointerId,start:xy,op:{kind:tool,points:[xy],...settings(),mask:drawMask(p)}};render()});

art.addEventListener('pointermove',e=>{
 if(panelDrag?.pid===e.pointerId){
  const d=panelDrag;if(Math.hypot(e.clientX-d.screen[0],e.clientY-d.screen[1])<5&&!d.op)return;
  d.op=panelGesture(d,pos(art,e));
  cancelAnimationFrame(gestureFrame);gestureFrame=requestAnimationFrame(render);return;
 }
 if(lassoDrag?.pid===e.pointerId){
  const d=lassoDrag,[x,y]=pos(art,e),b=d.s.bounds;
  d.dx=Math.round(clamp(x-d.xy[0],-b.left,d.s.p.w-b.w-b.left));d.dy=Math.round(clamp(y-d.xy[1],-b.top,d.s.p.h-b.h-b.top));cancelAnimationFrame(gestureFrame);gestureFrame=requestAnimationFrame(render);return;
 }
 if(lassoDraft?.pid===e.pointerId){
  const arr=lassoDraft.points,pt=pos(art,e),prev=arr[arr.length-1];
  if(arr.length<4096&&Math.hypot(pt[0]-prev[0],pt[1]-prev[1])>2){arr.push(pt);cancelAnimationFrame(gestureFrame);gestureFrame=requestAnimationFrame(render)}
  return;
 }

 if(textDrag?.pid===e.pointerId){const d=textDrag,[x,y]=pos(art,e),dx=x-d.xy[0],dy=y-d.xy[1];if(!d.moved){if(Math.hypot(dx,dy)<4)return;remember(d.p);d.moved=true}d.op.x=Math.round(clamp(d.box.x+dx,d.box.margin,Math.max(d.box.margin,d.p.w-d.box.w-d.box.margin)));d.op.y=Math.round(clamp(d.box.y+dy,d.box.margin,Math.max(d.box.margin,d.p.h-d.box.h-d.box.tail-d.box.margin)));cancelAnimationFrame(gestureFrame);gestureFrame=requestAnimationFrame(render);return}
 if(gesture?.pid!==e.pointerId)return;const [x,y]=pos(art,e),[a,b]=gesture.start;if(gesture.selection)gesture.selection=[Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)];else gesture.op.points.push([x,y]);cancelAnimationFrame(gestureFrame);gestureFrame=requestAnimationFrame(render)});
art.addEventListener('pointerup',e=>{
 if(panelDrag?.pid===e.pointerId){
  const d=panelDrag;panelDrag=null;
  if(d.p===getPage()){
   if(Math.hypot(e.clientX-d.screen[0],e.clientY-d.screen[1])<5){
    if(d.mode==='draw'&&!d.edit)pickPanel(d.p,panelAtBorder(d.p,d.start));else render();
   }else{
    const o=panelGesture(d,pos(art,e));
    if(d.edit){
     if(o&&o.w>=4&&o.h>=4&&frameChanged(d.edit.op,o)){
      remember(d.p);Object.assign(d.edit.op,o);syncPanelSettings();syncLayerTransfer(d.p);editHint();save();
     }
     render();
    }else if(o)savePanel(d.p,o,d.layer,d.origin);else render();
   }
  }
  return;
 }
 if(lassoDrag?.pid===e.pointerId){const d=lassoDrag;lassoDrag=null;endLassoMove(d);return}
 if(lassoDraft?.pid===e.pointerId){const d=lassoDraft;lassoDraft=null;lassoUI();prepareLasso(d);return}
 if(textDrag?.pid===e.pointerId){if(textDrag.moved)save();textDrag=null;return}
 if(gesture?.pid!==e.pointerId)return;const g=gesture;gesture=null;if(g.p!==getPage())return;if(g.selection){mask=g.selection[2]>2&&g.selection[3]>2?g.selection:null;render()}else pushOp(g.op,g.layer)});
art.addEventListener('lostpointercapture',e=>{if(panelDrag?.pid===e.pointerId){panelDrag=null;render()}});
art.addEventListener('pointercancel',()=>{panelDrag=null;if(textDrag?.moved)save();textDrag=null;gesture=null;lassoDrag=null;lassoDraft=null;lassoUI();render()});
function initCorners(w,h){return [[0,0],[w-1,0],[w-1,h-1],[0,h-1]]}
function workingScale(w,h){return Math.min(1,5000/Math.max(w,h),Math.sqrt(12000000/(w*h)))}
async function openCrop(url,p=null,name='Imported scan',batch=null){
 const i=await imgFrom(url),scale=workingScale(i.naturalWidth,i.naturalHeight);
 const f=blank(Math.max(1,Math.floor(i.naturalWidth*scale)),Math.max(1,Math.floor(i.naturalHeight*scale)));
 const c=ctx(f);c.fillStyle='#fff';c.fillRect(0,0,f.width,f.height);c.drawImage(i,0,0,f.width,f.height);
 crop.width=f.width;crop.height=f.height;
 cropData={source:f,p,url,name,points:initCorners(f.width,f.height),batch,curve:p?.curve??0};
 $('bindingCurve').value=cropData.curve;$('curveRead').value=cropData.curve;
 $('cropProgress').textContent=batch?('Photo '+batch.position+' of '+batch.total+' · '+name):name;
 $('applyCrop').textContent=p?'Apply crop':batch&&scanQueue.length?(batchState?.phase==='first'?'Clean first page':'Add & next'):'Add page';
 $('skipCrop').hidden=!(batch&&scanQueue.length);
 if(!$('cropDialog').open)dialog('cropDialog');paintCrop();
}
function paintCrop(){const {source,points}=cropData,c=ctx(crop);c.clearRect(0,0,crop.width,crop.height);c.drawImage(source,0,0);c.beginPath();c.moveTo(...points[0]);for(const p of points.slice(1))c.lineTo(...p);c.closePath();c.strokeStyle='#ff7545';const radius=Math.max(10,crop.width*.028);c.lineWidth=Math.max(2,radius*.24);c.stroke();
 points.forEach(([x,y])=>{c.beginPath();c.arc(x,y,radius,0,6.29);c.fillStyle='#ff7545';c.fill();c.lineWidth=Math.max(1,radius*.14);c.strokeStyle='#242024';c.stroke()})}
crop.onpointerdown=e=>{if(!cropData)return;const [x,y]=pos(crop,e),ds=cropData.points.map(([a,b])=>Math.hypot(a-x,b-y));cropData.drag=ds.indexOf(Math.min(...ds));crop.setPointerCapture(e.pointerId);cropData.points[cropData.drag]=[x,y];paintCrop()};
crop.onpointermove=e=>{if(cropData?.drag>=0){cropData.points[cropData.drag]=pos(crop,e);paintCrop()}};
crop.onpointerup=crop.onpointercancel=()=>{if(cropData)cropData.drag=-1};
$('resetCorners').onclick=()=>{cropData.points=initCorners(crop.width,crop.height);paintCrop()};
function flatten(src,points,size=null,curve=0){const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(!points.every((a,i)=>cross(a,points[(i+1)%4],points[(i+2)%4])>100))throw Error('Keep the four points in order, around the edges of the page.');
 const [p0,p1,p2,p3]=points;let w=Math.max(dist(p0,p1),dist(p2,p3)),h=Math.max(dist(p0,p3),dist(p1,p2)),scale=workingScale(w,h);w=size?.[0]??Math.max(1,Math.floor(w*scale));h=size?.[1]??Math.max(1,Math.floor(h*scale));
 const dx1=p1[0]-p2[0],dy1=p1[1]-p2[1],dx2=p3[0]-p2[0],dy2=p3[1]-p2[1],dx3=p0[0]-p1[0]+p2[0]-p3[0],dy3=p0[1]-p1[1]+p2[1]-p3[1],det=dx1*dy2-dx2*dy1;
 const g=(dx3*dy2-dx2*dy3)/det,j=(dx1*dy3-dx3*dy1)/det;if(!Number.isFinite(g+j))throw Error('Move the corners out to the edges of the page.');
 const a=p1[0]-p0[0]+g*p1[0],b=p3[0]-p0[0]+j*p3[0],d=p1[1]-p0[1]+g*p1[1],e=p3[1]-p0[1]+j*p3[1];
 const f=blank(w,h), fc=ctx(f), out=fc.createImageData(w,h),raw=ctx(src).getImageData(0,0,src.width,src.height).data;
 for(let y=0;y<h;y++){let v=y/Math.max(1,h-1);for(let x=0;x<w;x++){const u=x/Math.max(1,w-1),q=v+curve*.006*Math.sin(Math.PI*u)*Math.sin(Math.PI*v),n=1+g*u+j*q,sx=clamp((a*u+b*q+p0[0])/n,0,src.width-1),sy=clamp((d*u+e*q+p0[1])/n,0,src.height-1),xx=Math.floor(sx),yy=Math.floor(sy),u2=sx-xx,v2=sy-yy,xx1=Math.min(xx+1,src.width-1),yy1=Math.min(yy+1,src.height-1),i=4*(y*w+x),k=4*(yy*src.width+xx),l=4*(yy*src.width+xx1),m=4*(yy1*src.width+xx),o=4*(yy1*src.width+xx1);for(let c=0;c<4;c++)out.data[i+c]=((raw[k+c]*(1-u2)+raw[l+c]*u2)*(1-v2)+(raw[m+c]*(1-u2)+raw[o+c]*u2)*v2);}}
 fc.putImageData(out,0,0);return f;
}
const cleanupFields=['threshold','weight','tone','light','removeRules'];
const profile=p=>Object.fromEntries(cleanupFields.map(k=>[k,p[k]]));
function changeCleanup(p,settings){
 remember(p);Object.assign(p,settings);p.pencil=true;scanCompare=false;$('compareScan').setAttribute('aria-pressed','false');refresh();save();
}
$('keepPencil').onclick=()=>changeCleanup(getPage(),{threshold:143,weight:0,tone:100,light:true});
$('cleanInk').onclick=()=>changeCleanup(getPage(),{threshold:158,weight:0,tone:0,light:true});
$('removeRules').onchange=e=>changeCleanup(getPage(),{removeRules:e.target.checked});
$('compareScan').onclick=()=>{
 if(!getPage()?.image)return;
 viewOriginal=false;$('source').setAttribute('aria-pressed','false');
 scanCompare=!scanCompare;$('compareScan').setAttribute('aria-pressed',String(scanCompare));
 $('hint').textContent=scanCompare?'Left: aligned photo. Right: cleaned page.':'Straighten, then compare your scan with Original.';
 render();
};
$('finishScan').onclick=()=>setMode('draw');
$('applyBatchCleanup').onclick=()=>{
 const p=getPage(),peers=project.pages.filter(q=>q!==p&&q.batchId===p.batchId);if(!peers.length)return;
 if(!confirm('Copy these cleanup settings to the other '+peers.length+' pages in this import? Your art and edits stay intact.'))return;
 for(const q of peers){remember(q);Object.assign(q,profile(p));thumbnails.delete(q)}
 save();msg('Cleanup copied to '+peers.length+' pages.');
};
$('bindingCurve').oninput=e=>{if(!cropData)return;cropData.curve=+e.target.value;$('curveRead').value=e.target.value;paintCrop()};
function syncBatchUI(){
 const p=getPage(),pending=!!p&&batchState?.phase==='review'&&p===batchState.first&&scanQueue.length>0;
 $('batchReview').hidden=!pending;
 $('batchCount').textContent=pending?scanQueue.length+' remaining. Adjust this scan, then reuse its cleanup. Review the other crops in Chapter.':'';
 $('approveBatch').disabled=batchBusy;$('batchOneByOne').disabled=batchBusy;$('discardBatch').disabled=batchBusy;
}
function closeCropKeepingQueue(){
 if($('cropDialog').open){cropClosing++;$('cropDialog').close()}
}
function clearBatch(){
 scanQueue=[];batchState=null;syncBatchUI();
}
async function prepareScan(job){
 let url=await readFile(job.file),i=await imgFrom(url);
 if(!/^data:image\/(png|jpeg);base64,/.test(url)){
  const f=blank(i.naturalWidth,i.naturalHeight),c=ctx(f);c.fillStyle='#fff';c.fillRect(0,0,f.width,f.height);c.drawImage(i,0,0);
  url=f.toDataURL('image/png');
 }
 return {url,image:i,name:job.file.name.replace(/\.[^.]+$/,'').slice(0,50)||'Imported scan'};
}
$('applyCrop').onclick=async()=>{
 if(!cropData)return;
 const {source,points,p,url,name,batch,curve}=cropData;
 $('applyCrop').disabled=true;
 try{
  const f=flatten(source,points,p?[p.w,p.h]:null,curve),image=f.toDataURL('image/png');
  if(p){
   remember(p);Object.assign(p,{image,corners:points,curve,needsCrop:false});viewOriginal=false;refresh();save();
   closeCropKeepingQueue();msg('Crop updated.');return;
  }
  if(sampleReturn)$('exitSample').click();
  if(onboarding)startChapter();
  const q=page(image,f.width,f.height,name);
  Object.assign(q,{original:url,corners:points,curve,batchId:batch?.id,layer:-1});
  if(batchState?.settings)Object.assign(q,batchState.settings);
  else if($('sameCleanup').checked&&getPage()?.image)Object.assign(q,profile(getPage()));
  add(q);setMode('scan');cropData=null;
  if(scanQueue.length&&batchState?.phase==='first'){
   batchState.first=q;batchState.phase='review';closeCropKeepingQueue();setInspector(true);scanOptionsOpen=true;updateToolPanels();
   msg('Set the cleanup for page 1, then approve the batch.');
  }else if(scanQueue.length)await nextScan();
  else{clearBatch();closeCropKeepingQueue();msg('Page added. Adjust cleanup, or edit this page.')}
 }catch(e){msg(e.message)}
 finally{$('applyCrop').disabled=false}
};
$('fit').onclick=async()=>{
 const p=getPage();try{await openCrop(p.original||p.image,p,p.name);if(p.corners){cropData.points=structuredClone(p.corners);paintCrop()}}
 catch{msg('Could not open the original scan.')}
};
async function nextScan(){
 while(scanQueue.length){
  const job=scanQueue.shift();
  try{const {url,name}=await prepareScan(job);await openCrop(url,null,name,job);return}
  catch{msg('Could not read '+job.file.name+'. Try a JPG or PNG.')}
 }
 clearBatch();closeCropKeepingQueue();
}
$('batchOneByOne').onclick=async()=>{
 if(!batchState?.first||batchBusy)return;
 batchState.settings=profile(batchState.first);batchState.phase='manual';syncBatchUI();await nextScan();
};
$('approveBatch').onclick=async()=>{
 if(!batchState?.first||batchBusy)return;
 const settings=profile(batchState.first),id=batchState.id,p=project,jobs=scanQueue.splice(0);
 batchBusy=true;$('approveBatch').disabled=true;$('batchOneByOne').disabled=true;$('discardBatch').disabled=true;
 let ready=0,failed=0;
 try{
  for(const job of jobs){
   if(p!==project||p.pages.length>=100){failed+=jobs.length-ready-failed;break}
   $('batchCount').textContent='Preparing photo '+job.position+' of '+job.total+'…';
   await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
   try{
    const {url,image,name}=await prepareScan(job),ratio=workingScale(image.naturalWidth,image.naturalHeight);
    if(p!==project)break;
    const f=blank(Math.max(1,Math.floor(image.naturalWidth*ratio)),Math.max(1,Math.floor(image.naturalHeight*ratio)));
    const c=ctx(f);c.fillStyle='#fff';c.fillRect(0,0,f.width,f.height);c.drawImage(image,0,0,f.width,f.height);
    const q=page(f.toDataURL('image/png'),f.width,f.height,name);Object.assign(q,settings,{original:url,needsCrop:true,batchId:id,layer:-1});
    p.pages.push(q);ready++;save();
   }catch{failed++}
  }
 }finally{batchBusy=false;clearBatch()}
 if(p===project){setMode('chapter');msg(ready+' photos added'+(failed?' · '+failed+' not added':'')+'. Check the flagged crops.')}
};
$('discardBatch').onclick=()=>{if(!batchBusy&&confirm('Stop after the pages already added?'))clearBatch()};
$('skipCrop').onclick=()=>nextScan();
$('cancelCrop').onclick=()=>{$('cropDialog').close()};
$('cropDialog').addEventListener('close',()=>{if(cropClosing){cropClosing--;return}cropData=null;clearBatch()});
$('chapterImport').onclick=$('upload').onclick=()=>$('file').click();
for(const id of ['file','captureFile'])$(id).onchange=e=>{
 const files=Array.from(e.target.files).slice(0,100);e.target.value='';if(!files.length||batchBusy)return;
 const batchId=String(Date.now())+'-'+(++scanSerial);
 batchState=files.length>1?{id:batchId,phase:'first',first:null,settings:null}:null;
 scanQueue=files.map((file,i)=>({file,position:i+1,total:files.length,id:batchId}));nextScan();
};
function stopCamera() {cameraStream?.getTracks().forEach(t=>t.stop());cameraStream=null;$('video').srcObject=null}
$('cameraDialog').addEventListener('close',stopCamera);
$('camera').onclick=async()=>{dialog('cameraDialog');$('cameraState').textContent='Waiting for camera permission…';$('snap').disabled=true;
 try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Unavailable');const st=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920}}});if(!$('cameraDialog').open){st.getTracks().forEach(t=>t.stop());return}cameraStream=st;$('video').srcObject=st;await $('video').play();$('snap').disabled=false;$('cameraState').textContent='Ready. Keep the whole page inside the frame.';}
 catch{$('cameraState').textContent='This browser could not open a live camera. Use your device camera or choose a photo.';}};
$('nativeCapture').onclick=()=>{$('cameraDialog').close();$('captureFile').click()};
$('snap').onclick=async()=>{const v=$('video');if(!v.videoWidth)return;const f=blank(v.videoWidth,v.videoHeight);ctx(f).drawImage(v,0,0);$('cameraDialog').close();try{await openCrop(f.toDataURL('image/jpeg',.95),null,'Camera scan')}catch{msg('Could not capture the frame.')}};
document.querySelectorAll('[data-close]').forEach(el=>el.onclick=()=>$(el.dataset.close).close());
$('title').oninput=e=>{project.title=e.target.value;save()};
function dimensionsAt(w,h,longEdge){
 const scale=longEdge/Math.max(w,h);
 return [Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale))];
}
// Ratios define geometry only. Print trim and bleed are separate from pixel size.
const blankRatios={inkfold:[8,11],paper:[1,Math.SQRT2],manga:[2,3],comic:[53,82],tall:[5,8]};
function newDims(){
 const key=$('newRatio').value;
 if(key==='custom')return [$('pageW').valueAsNumber,$('pageH').valueAsNumber];
 const [w,h]=blankRatios[key]??blankRatios.inkfold;
 return dimensionsAt(w,h,Number($('newResolution').value));
}
function showNewDims(){
 const [w,h]=newDims(),good=[w,h].every(n=>Number.isInteger(n)&&n>=128&&n<=5000)&&w*h<=12000000;
 const custom=$('newRatio').value==='custom';
 $('customPage').hidden=!custom;$('newResolutionField').hidden=custom;$('createPage').disabled=!good;
 $('newDimensions').value=good?w.toLocaleString()+' × '+h.toLocaleString()+' px':'Use 128–5,000 px per side, up to 12 megapixels.';
}
$('newRatio').onchange=$('newResolution').onchange=showNewDims;$('pageW').oninput=$('pageH').oninput=showNewDims;
$('add').onclick=()=>{showNewDims();dialog('newPageDialog')};
$('createPage').onclick=()=>{if($('createPage').disabled)return;const [w,h]=newDims();$('newPageDialog').close();if(onboarding){startChapter();chooseTool('pen')}add(page(null,w,h));setMode('draw')};
$('brush').addEventListener('change',syncStrokeCursor);
let opacityEdit=null;
$('layerOpacity').oninput=e=>{const p=getPage();if(opacityEdit?.p!==p||opacityEdit?.i!==p.layer){remember(p);opacityEdit={p,i:p.layer}}layerInfo(p).opacity=+e.target.value;$('layerOpacityVal').value=e.target.value+'%';render();save()};
$('layerOpacity').onchange=()=>{opacityEdit=null};
$('resetLayer').onclick=()=>{const p=getPage();remember(p);layerInfo(p).ops=[];if(p.layer===0&&p.scanEdits?.pencil)p.scanEdits.pencil.ops=[];layerUI();render();save();msg(layerName(p)+' edits reset. Undo is available.')};
$('clearMask').onclick=()=>clearLasso();
$('layerAdd').onclick=()=>{const p=getPage();if(p.layers.length>=16){msg('This prototype supports up to 16 layers per page.');return}remember();p.layers.push({name:'Drawing '+pad(p.layers.length),show:true,ops:[]});p.layer=p.layers.length-1;layerUI();editHint();render();save()};
for(const key of ['threshold','weight','tone']){let dirty=false;$(key).oninput=e=>{if(!dirty){remember();dirty=true}getPage()[key]=+e.target.value;if(key==='tone')getPage().pencil=true;$(key+'Val').value=e.target.value+(key==='tone'?'%':'');viewOriginal=false;$('source').setAttribute('aria-pressed','false');cancelAnimationFrame(optionFrame);optionFrame=requestAnimationFrame(render);save()};$(key).onchange=()=>{dirty=false}}
for(const key of ['size','opacity','eraserSize','hardness']){const update=()=>{$(key+'Val').value=$(key).value+(key==='opacity'||key==='hardness'?'%':' px');if(key==='eraserSize'||key==='size')syncStrokeCursor()};$(key).oninput=update;update()}
$('light').onchange=e=>{remember();getPage().light=e.target.checked;render();save()};
$('source').onclick=()=>{scanCompare=false;$('compareScan').setAttribute('aria-pressed','false');viewOriginal=!viewOriginal;$('source').setAttribute('aria-pressed',viewOriginal);render()};
$('undo').onclick=undo;$('redo').onclick=redo;
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&deskFocus&&!document.querySelector('dialog[open]')){$('deskFocus').click();return}
 if(e.key==='Escape'&&mode==='draw'&&tool==='panel'&&(panelDrag||newFrameArmed)&&!document.querySelector('dialog[open]')){panelDrag=null;newFrameArmed=false;syncPanelSettings();editHint();render();return}
 if(e.key==='Escape'&&mode==='draw'&&tool==='select'&&!document.querySelector('dialog[open]')){clearLasso();return}
 if(!(e.ctrlKey||e.metaKey)||e.altKey||mode==='chapter'||e.target.isContentEditable||['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||document.querySelector('dialog[open]'))return;
 const key=e.key.toLowerCase();if(key==='z'){e.preventDefault();e.shiftKey?redo():undo()}else if(key==='y'&&!e.shiftKey){e.preventDefault();redo()}
});
function download(blob,name){const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(href),60000)}
function stem(){return project.title.trim().replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').slice(0,48)||'inkfold-chapter'}
// Trace connected pixel boundaries into closed, lightly smoothed ink contours.
function traceInk(binary,w,h){
 const pitch=w+1,edges=new Uint8Array(pitch*(h+1)),step=[1,pitch,-1,-pitch];
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x;if(!binary[i])continue;const v=y*pitch+x;
  if(!y||!binary[i-w])edges[v]|=1;
  if(x===w-1||!binary[i+1])edges[v+1]|=2;
  if(y===h-1||!binary[i+w])edges[v+pitch+1]|=4;
  if(!x||!binary[i-1])edges[v+pitch]|=8;
 }
 const result=[];
 const xy=v=>[v%pitch,Math.floor(v/pitch)];
 for(let start=0;start<edges.length;start++)while(edges[start]){
  let at=start,d=Math.log2(edges[at]&-edges[at]),last=d,limit=edges.length*2;
  const pts=[xy(start)];
  do{
   edges[at]&=~(1<<d);at+=step[d];
   if(at===start)break;
   const mask=edges[at];let nd=-1;
   for(const next of [(d+1)&3,d,(d+3)&3,(d+2)&3])if(mask&(1<<next)){nd=next;break}
   if(nd<0)break;
   if(nd!==last){pts.push(xy(at));last=nd}
   d=nd;
  }while(--limit>0);
  if(at!==start||pts.length<4)continue;
  const entry=pts[0],end=pts.at(-1);
  if(pts.length===4||pts.length<=6&&pts.some((pt,i)=>{const n=pts[(i+1)%pts.length];return Math.abs(n[0]-pt[0])+Math.abs(n[1]-pt[1])<=1})){
   result.push('M'+pts.map(z=>z.join(' ')).join('L')+'Z');continue;
  }
  // Curve only the immediate corner, not whole edges; preserve narrow marks.
  const approach=(a,b)=>{const n=Math.hypot(a[0]-b[0],a[1]-b[1]),t=Math.min(.38,n*.4)/(n||1);return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t].map(v=>Math.round(v*100)/100).join(' ')};
  let path='M'+approach(entry,end);
  for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];path+='Q'+a.join(' ')+' '+approach(a,b)+'L'+approach(b,a)}
  result.push(path+'Z');
 }
 return result.join('');
}
const crcTable=Uint32Array.from({length:256},(_,k)=>{let n=k;for(let i=0;i<8;i++)n=n&1?(0xedb88320^(n>>>1)):(n>>>1);return n>>>0});
function crc32(bytes){let crc=0xffffffff;for(const b of bytes)crc=(crc>>>8)^crcTable[(crc^b)&255];return (crc^0xffffffff)>>>0}
async function zipPages(pages){
 const pieces=[],central=[];let offset=0,centralSize=0;
 for(const {name,blob} of pages){
  const bytes=new Uint8Array(await blob.arrayBuffer()),file=new TextEncoder().encode(name),crc=crc32(bytes);
  if(offset+bytes.length>220000000)throw Error('This export is too large. Choose a smaller PNG resolution.');
  const loc=new Uint8Array(30+file.length),ld=new DataView(loc.buffer);
  ld.setUint32(0,0x04034b50,true);ld.setUint16(4,20,true);ld.setUint32(14,crc,true);ld.setUint32(18,bytes.length,true);ld.setUint32(22,bytes.length,true);ld.setUint16(26,file.length,true);loc.set(file,30);
  const cd=new Uint8Array(46+file.length),v=new DataView(cd.buffer);
  v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint32(16,crc,true);v.setUint32(20,bytes.length,true);v.setUint32(24,bytes.length,true);v.setUint16(28,file.length,true);v.setUint32(42,offset,true);cd.set(file,46);
  pieces.push(loc,blob);central.push(cd);offset+=loc.length+bytes.length;centralSize+=cd.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);
 e.setUint32(0,0x06054b50,true);e.setUint16(8,pages.length,true);e.setUint16(10,pages.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 return new Blob([...pieces,...central,end],{type:'application/zip'});
}
async function renderPng(p){
 let f=await compose(p);const [w,h]=pngDims(p);
 if(w!==f.width||h!==f.height){
  const out=blank(w,h),c=out.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(f,0,0,w,h);f=out;
 }
 const blob=await new Promise(resolve=>f.toBlob(resolve,'image/png'));if(!blob)throw Error('Could not render PNG');
 return blob;
}
$('batchPng').onclick=async()=>{
 const btn=$('batchPng'),pages=project.pages.slice(),name=stem(),files=[];let total=0;
 btn.disabled=true;$('pngResolution').disabled=true;
 try{
  for(let i=0;i<pages.length;i++){
   btn.textContent='Preparing '+(i+1)+' of '+pages.length;
   const blob=await renderPng(pages[i]);total+=blob.size;
   if(total>220000000)throw Error('This export is too large. Choose a smaller PNG resolution.');
   files.push({name:'page-'+String(i+1).padStart(3,'0')+'.png',blob});
  }
  download(await zipPages(files),name+'-pages.zip');$('exportDialog').close();
 }catch(e){msg(e.message||'Could not export this chapter.')}
 finally{btn.textContent='Whole chapter • PNG ZIP';btn.disabled=false;$('pngResolution').disabled=false}
};
$('saveOriginal').onclick=()=>{
 const p=getPage(),src=p?.original;if(!src)return;
 const a=document.createElement('a');a.href=src;a.download=stem()+'-original-'+pad(project.index+1)+(src.startsWith('data:image/png')?'.png':'.jpg');a.click();
};
function pngDims(p){
 const val=$('pngResolution').value;
 return val==='native'?[p.w,p.h]:dimensionsAt(p.w,p.h,Number(val));
}
function showPngDims(){
 const p=getPage(),[w,h]=pngDims(p),upscaled=Math.max(w,h)>Math.max(p.w,p.h);
 $('pngDimensions').value=w+' × '+h+' px'+(upscaled?' · Enlarged from the canvas; no new detail.':'');
 const n=project.pages.length,d=String(n).padStart(3,'0'),sizes=new Set(project.pages.map(page=>pngDims(page).join(' × ')));
 $('chapterExportSummary').textContent='Chapter ZIP: '+n+(n===1?' page · ':' pages · ')+(n===1?'page-001.png':'page-001.png to page-'+d+'.png')+' in reading order. '+(sizes.size===1?[...sizes][0]+' px each.':'Each page keeps its own proportions.');

}
$('pngResolution').onchange=showPngDims;
$('export').onclick=()=>{if(onboarding)return;showPngDims();$('saveOriginal').disabled=!getPage()?.original;dialog('exportDialog')};
$('png').onclick=async()=>{
 const p=getPage(),i=project.index+1,name=stem();$('png').disabled=true;
 try{download(await renderPng(p),name+'-page-'+pad(i)+'.png');$('exportDialog').close()}
 catch{msg('Could not export at that size. Try a smaller PNG.')}
 finally{$('png').disabled=false}
};
$('svg').onclick=async()=>{const p=getPage(),cache=layerExists(p,-1)?await base(p):null;if(cache)await warmCutouts(p);if(!cache){msg('Import a drawing to export its scanned ink.');return}let binary=cache.mask;const state=layerInfo(p,-1);if(state.ops.length){const drawn=editedScan(p,cache,-1,null,null,true),rgba=ctx(drawn).getImageData(0,0,p.w,p.h).data;binary=new Uint8Array(p.w*p.h);for(let j=0;j<binary.length;j++)binary[j]=rgba[j*4+3]>=128?1:0}const path=traceInk(binary,p.w,p.h);download(new Blob(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+p.w+' '+p.h+'"><path fill="#111" fill-rule="evenodd" d="'+path+'"/></svg>'],{type:'image/svg+xml'}),stem()+'-ink-'+pad(project.index+1)+'.svg');$('exportDialog').close()};
$('backup').onclick=()=>{download(backupProject(project),stem()+'.inkfold.json');$('exportDialog').close()};
$('restore').onclick=()=>$('projectFile').click();
function validOp(o){
 if(!o)return false;
 if(o.kind==='panel')return [o.x,o.y,o.w,o.h].every(n=>Number.isInteger(n)&&n>=0&&n<=5000)&&o.w>=4&&o.h>=4&&Number.isInteger(o.weight)&&o.weight>=1&&o.weight<=40&&(o.opacity===undefined||(Number.isInteger(o.opacity)&&o.opacity>=0&&o.opacity<=100))&&(o.id===undefined||(typeof o.id==='string'&&o.id.length<=100))&&typeof o.color==='string'&&/^#[a-f0-9]{6}$/i.test(o.color);
 if(o.kind==='lassoCut')return Array.isArray(o.points)&&o.points.length>=3&&o.points.length<=4096&&o.points.every(pt=>Array.isArray(pt)&&pt.length===2&&pt.every(Number.isFinite));
 if(o.kind==='pageImage')return validPageImage(o);
 if(o.kind==='cutout')return typeof o.id==='string'&&Number.isFinite(o.x)&&Number.isFinite(o.y)&&typeof o.url==='string'&&o.url.length<24000000&&/^data:image\/png;base64,/.test(o.url);
 return ['pen','erase','fill','letter'].includes(o.kind);
}
function validProject(p){return p&&typeof p.title==='string'&&Number.isInteger(p.index)&&p.index>=0&&Array.isArray(p.pages)&&p.pages.length<=100&&p.index<p.pages.length&&p.pages.every(q=>q&&typeof q.name==='string'&&Number.isInteger(q.w)&&q.w>=1&&q.w<=5000&&Number.isInteger(q.h)&&q.h>=1&&q.h<=5000&&q.w*q.h<=12000000&&[q.image,q.original].every(u=>u===null||typeof u==='string'&&/^data:image\/(png|jpeg);base64,/.test(u))&&[q.threshold,q.weight,q.tone].every(Number.isFinite)&&Math.abs(q.weight)<=3&&Array.isArray(q.layers)&&q.layers.length>0&&q.layers.length<=16&&Number.isInteger(q.layer)&&q.layer>=(q.image?-2:0)&&q.layer<q.layers.length&&(!q.scanEdits||Object.values(q.scanEdits).every(l=>l&&Array.isArray(l.ops)&&l.ops.every(validOp)))&&q.layers.every(l=>l&&typeof l.name==='string'&&(l.clipPanelId===undefined||(typeof l.clipPanelId==='string'&&l.clipPanelId.length<=100))&&Array.isArray(l.ops)&&l.ops.every(validOp)))}
$('projectFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const {version,project:p}=JSON.parse(await f.text());if(version!==1||!validProject(p))throw Error();if(!await keepCurrent())return;if($('exportDialog').open)$('exportDialog').close();delete p.id;openChapter(p);msg('Backup opened as a separate chapter.')}catch{msg('This is not a readable InkFold project backup.')}};
$('print').onclick=async()=>{const target=$('printPages');target.replaceChildren();$('print').disabled=true;try{for(const p of project.pages){const f=await compose(p),i=await imgFrom(f.toDataURL('image/png'));target.append(i)}$('exportDialog').close();window.print()}catch{msg('Could not prepare the chapter for printing.')}finally{$('print').disabled=false}};
function demoSource(){const f=blank(720,990),c=ctx(f),paper=c.createLinearGradient(0,0,720,990);paper.addColorStop(0,'#d6cec1');paper.addColorStop(.58,'#fff8e9');paper.addColorStop(1,'#e6d8c3');c.fillStyle=paper;c.fillRect(0,0,720,990);
 const path=(svg,fill=null,stroke='#221e20',width=4)=>{const p=new Path2D(svg);c.lineWidth=width;c.lineJoin='round';c.lineCap='round';if(fill){c.fillStyle=fill;c.fill(p)}if(stroke){c.strokeStyle=stroke;c.stroke(p)}};
 c.fillStyle='#30282c';c.font='900 22px system-ui';c.fillText('NIGHT BUS',35,49);c.font='12px monospace';c.fillText('PRACTICE PAGE / 01',520,48);
 path('M32 72H689V529H32Z',null,'#252027',5);
 c.save();c.beginPath();c.rect(36,76,649,449);c.clip();
 c.fillStyle='#bcafa1';c.beginPath();c.arc(531,218,76,0,7);c.fill();
 path('M33 424L128 357L215 405L318 307L425 381L509 343L690 422V530H32Z','#aba099','#635660',3);path('M33 449Q195 410 320 458T689 433V530H33Z','#423a46','#302c33',4);
 for(let k=0;k<32;k++){const x=39+k*22;path('M'+x+' 425l14 -12',null,'#898086',1.3)}
 path('M385 356L515 343L574 353L619 390V465L405 485L374 458V379Z','#e2d5c3','#2a2128',5);path('M394 377L514 363L568 372L594 395L396 419Z','#514956','#2a2128',3);path('M425 480a19 19 0 1 0 36 -4M554 469a17 17 0 1 0 33 -4',null,'#24212a',11);
 path('M91 515Q97 412 165 369L199 351L201 330Q175 311 182 274Q184 228 228 213Q277 195 305 234Q333 262 309 307L290 321L289 357Q357 390 371 525Z','#ddcab9','#2a2029',6);
 path('M174 282Q163 253 179 218L191 232Q205 190 253 192L244 207Q290 189 324 227L307 230Q334 247 319 277L307 245L294 285L278 249L258 278L252 251L225 271L212 308L200 290L197 323Z','#2c242b','#2a2029',4);
 path('M188 367L221 400L278 377L290 354Q360 389 370 526H87Q98 429 160 372Z','#79707a','#2a2029',5);
 path('M120 487L175 425L186 525M316 416L285 521M225 405L253 516',null,'#29232c',4);
 for(let k=0;k<24;k++){const x=113+k*9;path('M'+x+' '+(486+k%4*7)+'l-14 25',null,'#afa0a1',1.5)}
 path('M271 291q10 -8 24 -3M278 297l10 -3M280 320l13 -4',null,'#35232a',3);
 c.restore();
 path('M32 553H430V918H32ZM449 553H689V918H449Z',null,'#292329',5);
 c.save();c.beginPath();c.rect(34,556,394,360);c.clip();
 for(let k=0;k<22;k++){let y=573+15*k;path('M36 '+y+'L'+(111+k%6*16)+' '+(y-32),null,'#a39a9f',1.3)}
 path('M70 892Q79 793 146 763Q153 745 167 741Q182 642 234 631Q263 629 265 655L253 739Q273 738 294 757Q306 745 328 758Q349 744 367 766L379 891Z','#b4a3aa','#2c2227',5);
 path('M139 895L162 837L186 821M247 739L224 795M293 756L286 804M328 760L319 802M363 772L350 812',null,'#40343d',3);
 path('M231 658Q234 645 248 647L245 697L222 695Z','#d8c9c2','#6b5b65',2);path('M154 836Q240 811 379 851V927H130Z','#564957','#2b242b',5);c.restore();
 for(let y=573;y<900;y+=11)for(let x=470;x<675;x+=11){c.fillStyle='#8e8289';c.beginPath();c.arc(x,y,(x-460)/125+.55,0,7);c.fill()}
 path('M478 630Q540 595 652 627V758L606 791L557 758Q507 760 478 729Z','#faf0e3','#332731',4);
 c.fillStyle='#322730';c.font='900 30px system-ui';c.fillText('WAIT!',505,698);c.font='12px monospace';c.fillText('ORIGINAL SAMPLE ART • INKFOLD STUDIO',33,955);c.fillText('01',656,955);return f;
}
function practice(){const f=demoSource(),url=f.toDataURL('image/jpeg',.9);return page(url,f.width,f.height,'Night Bus · sample')}
let welcomeProofDone=false;
async function paintWelcomeProof(){
 if(welcomeProofDone)return;
 try{
  const sample=practice(),b=await base(sample),cleaned=await compose(sample);
  const crop=[25,98,670,430];
  for(const [id,source] of [['proofBefore',b.original],['proofAfter',cleaned]]){
   const f=$(id);f.width=480;f.height=345;
   const c=f.getContext('2d'),rw=crop[3]*f.width/f.height,rx=crop[0]+(crop[2]-rw)*.35;
   c.imageSmoothingQuality='high';c.drawImage(source,rx,crop[1],rw,crop[3],0,0,f.width,f.height);
  }
  welcomeProofDone=true;
 }catch(e){console.error('Could not prepare sample comparison.',e)}
}
function showWelcome(){
 paintWelcomeProof();
 onboarding=true;document.body.dataset.home='true';$('export').hidden=true;$('welcome').hidden=false;$('stage').hidden=true;$('chapter').hidden=true;
 for(const b of document.querySelectorAll('.modebar button'))b.setAttribute('aria-pressed','false');
}
function startChapter(){
 project={title:'My first manga',index:0,pages:[]};onboarding=false;$('welcome').hidden=true;
}
function showSample(){
 if(!sampleReturn)sampleReturn={onboarding,project,tool,mode};
 project={title:'Night Bus · practice only',index:0,pages:[practice()]};
 onboarding=false;$('welcome').hidden=true;setMode('draw');selectPage(0);
 $('exitSample').hidden=false;
}
$('exitSample').onclick=()=>{
 const prior=sampleReturn;if(!prior)return;
 sampleReturn=null;project=prior.project;$('exitSample').hidden=true;tool=prior.tool||'pen';
 if(prior.onboarding){showWelcome();return}
 setMode(prior.mode||'chapter');chooseTool(tool);refresh();
};
$('trySample').onclick=$('demo').onclick=showSample;
$('startBlank').onclick=()=>{showNewDims();dialog('newPageDialog')};
$('startRestore').onclick=()=>$('projectFile').click();
$('firstPage').onclick=()=>dialog('acquire');
$('startScan').onclick=()=>{$('acquire').close();$('file').click()};
$('startCamera').onclick=()=>{$('acquire').close();$('camera').click()};
(async()=>{const p=await readProject();if(validProject(p)){const migrate=!p.id;project=upgradeProject(p);storageId(project);refresh();setMode('draw');if(migrate)save()}else showWelcome()})();
