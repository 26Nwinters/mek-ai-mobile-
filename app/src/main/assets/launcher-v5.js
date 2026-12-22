/* MEK-AI v0.5 main controller. The WebView contains a launcher, not a web site. */
'use strict';
(function(){
const Core=window.MekCore;
const KEY='mek_launcher_v5';
const PINNED_ICON_KEY='mek_home_icons_v1';
const PINNED_ICON_MAX_AGE=36*60*60*1000;
// Only Home/dock icons are persisted. The full app library stays in the
// native process LRU so a 150-app phone never bloats WebView localStorage.
const $=id=>document.getElementById(id);
function read(key,def){
  try {const raw=localStorage.getItem(key);return raw==null?def:JSON.parse(raw);}
  catch(e){return def;}
}
function store(key,value){
  try{localStorage.setItem(key,JSON.stringify(value));return true;}catch(e){return false;}
}
function loadPinnedIconCache(){
  const record=read(PINNED_ICON_KEY,null);
  const icons=new Map(),times=new Map(),now=Date.now();
  if(record?.v!==1||!Array.isArray(record.icons))return {icons,times};
  for(const entry of record.icons.slice(0,48)){
    if(!Array.isArray(entry)||entry.length!==3)continue;
    const [pkg,data,stamp]=entry;
    if(!Core.packageOk(pkg)||typeof data!=='string'||data.length>50000||
       !/^data:image\/(?:webp|png);base64,[A-Za-z0-9+/=]+$/.test(data)||
       !Number.isFinite(stamp)||stamp>now||now-stamp>PINNED_ICON_MAX_AGE)continue;
    icons.set(pkg,data);times.set(pkg,stamp);
  }
  return {icons,times};
}
const cachedHomeIcons=loadPinnedIconCache();
const saved=read(KEY,null);
let initial=saved&&saved.version===5 ? Core.normalize(saved) :
  Core.migrateLegacy(key=>localStorage.getItem(key));
// v0.5.3 adds the missing fifth hotseat position once without deleting
// the four shortcuts chosen by users of the earlier v0.5 APK.
if(!read('mek_mobile_dock_five_v053',false)){
  if(initial.settings.dockSlots===4){
    initial.settings.dockSlots=5;
    initial.dock.push(null);
  }
  // Mark upgraded even when already at five slots, so a later intentional
  // choice of four slots remains four on the next app launch.
  store('mek_mobile_dock_five_v053',true);
}
const Mek={
  Core,$,KEY,model:initial,
  view:'home',edit:false,drawerPage:0,folderPage:0,
  activeFolder:null,drawerQuery:'',picking:null,sheet:null,
  apps:[],appsLoaded:false,appsLoading:false,lastAppsRequest:0,
  iconCache:cachedHomeIcons.icons,homeIconTimestamps:cachedHomeIcons.times,
  homeIconSaveTimer:null,iconQueue:[],iconPending:new Map(),iconBusy:null,
  iconInflight:new Set(),iconCooldown:new Map(),iconDrainTimer:null,iconBatchTimer:null,
  iconBatchCount:0,iconFailures:new Map(),
  iconObserver:null,history:[],lastToastTimer:null,
  drag:null,gesture:null,gestureSuppressUntil:0,
  selectedWidget:null,drawerIconMenu:null,pendingWidgetRebindId:null,
  systemCatalog:[
    {id:'system-mek',type:'system',kind:'mek',label:'MEK-AI'},
    {id:'system-house',type:'system',kind:'house',label:'House Controls'},
    {id:'system-settings',type:'system',kind:'settings',label:'Home Settings'}
  ],
  systemGlyphs:{
    phone:'☎',messages:'▤',browser:'◉',camera:'◎',settings:'⚙',
    mek:'◧',house:'⌂',music:'♫',weather:'☀',calendar:'▦',files:'▣',drawer:'▦'
  },
  systemIcon(name){
    const paths={"phone":"M6 3h4l2 5-3 2c1 3 3 5 6 6l2-3 4 2v4c0 1-1 2-2 2C10 20 4 14 3 6c0-2 1-3 3-3Z","messages":"M4 4h16v12H9l-5 4V4ZM8 8h8M8 12h5","browser":"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18","camera":"M3 7h5l2-3h4l2 3h5v13H3V7ZM12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z","settings":"M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z","mek":"M5 6h14v13H5V6Zm7-4v4M2 10h3m14 0h3M8 11h2m4 0h2M9 16h6","house":"M3 11 12 3l9 8M5 10v11h14V10M10 21v-7h4v7","music":"M9 18V5l11-2v13M9 18a3 2 0 1 1-6 0 3 2 0 0 1 6 0ZM20 16a3 2 0 1 1-6 0 3 2 0 0 1 6 0Z","weather":"M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z","calendar":"M3 5h18v16H3V5Zm5-3v6m8-6v6M3 10h18M7 14h3m4 0h3M7 17h3","files":"M3 5h7l2 3h9v12H3V5Z","drawer":"M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z","wifi":"M2 8q10-8 20 0M5 12q7-6 14 0M8 16q4-4 8 0M12 20h.01","bluetooth":"M12 2v20l6-5-12-10m0 10L18 7l-6-5","flashlight":"M8 3h8v4l-2 4v10h-4V11L8 7V3Zm0 4h8","airplane":"M12 3v18M3 14l9-6 9 6M8 20l4-3 4 3","display":"M3 4h18v13H3zM12 17v4m-5 0h10","battery":"M3 7h17v10H3zM20 10h2v4h-2M6 10h8v4H6z","lock":"M6 10h12v11H6zM9 10V6a3 3 0 0 1 6 0v4M12 14v3","dnd":"M16 3a9 9 0 1 0 5 14A9 9 0 0 1 16 3Z","notifications":"M5 17h14l-2-3V8a5 5 0 0 0-10 0v6l-2 3ZM10 20h4","privacy":"M12 3l8 3v6c0 5-5 8-8 10-3-2-8-5-8-10V6l8-3Zm-3 9 2 2 4-4","storage":"M4 4h16v16H4zM4 14h16M7 17h.01m4 0h.01","about":"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 8v6m0-10h.01","wallpaper":"M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M16 8h.01","gesture":"M3 12h18M7 8l-4 4 4 4m10-8 4 4-4 4","sound":"M3 9h4l5-4v14l-5-4H3V9Zm13-1q5 4 0 8m3-11q8 7 0 14","device":"M6 2h12v20H6zM10 19h4","clock":"M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 3v6l4 2","tasks":"M5 3h14v18H5zM8 8l1 1 3-3m-4 9 1 1 3-3m2-5h2m-2 7h2","notes":"M4 3h16v18H4zM8 7h8m-8 5h8m-8 5h5"};
    const aliases={home:'house',assistant:'mek',apps:'drawer',volume:'sound',network:'wifi',security:'privacy'};
    const path=paths[aliases[name]||name]||paths.about;
    return '<svg class="mek-line-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
  },
  now(){return new Date()},
  native(){return window.MEK||null},
  mutate(action){
    const before=JSON.stringify(this.model);
    let result;
    try{result=action(this.model);}
    catch(e){
      console.warn('Layout action failed',e);
      // A failed operation must never persist partial desktop changes.
      this.model=Core.normalize(JSON.parse(before));
      this.toast('COULD NOT CHANGE LAYOUT');return false;
    }
    const after=JSON.stringify(this.model);
    if(before!==after){
      this.history.push(before);
      if(this.history.length>20)this.history.shift();
      this.persist(after);
      this.render();
    }
    return result;
  },
  persist(serialized=null,syncInventory=true){
    // mutate() already serialized the validated model for change detection.
    // Reuse it instead of producing a third full JSON snapshot on each move.
    let ok=false;
    try{
      localStorage.setItem(KEY,serialized===null?JSON.stringify(this.model):serialized);
      ok=true;
    }catch(e){ok=false;}
    if(!ok)this.toast('PHONE STORAGE IS UNAVAILABLE');
    // The native widget host needs the complete inventory of allocated IDs.
    // Current-page visibility is not an inventory and must not be used for
    // deletion, or widgets on another Home page would be removed.
    if(ok&&syncInventory)this.scheduleWidgetInventorySync();
  },
  collectNativeWidgetIds(){
    const ids=new Set();
    for(const page of this.model.pages||[]){
      for(const item of page.items||[]){
        if(item.type==='android-widget'&&Number.isInteger(item.nativeId)&&item.nativeId>0)
          ids.add(item.nativeId);
      }
    }
    return [...ids].sort((a,b)=>a-b);
  },
  scheduleWidgetInventorySync(){
    clearTimeout(this.widgetInventoryTimer);
    this.widgetInventoryTimer=setTimeout(()=>this.syncWidgetInventory(),70);
  },
  syncWidgetInventory(){
    const native=this.native();
    if(!native||typeof native.syncWidgetInventory!=='function')return;
    try{native.syncWidgetInventory(JSON.stringify(this.collectNativeWidgetIds()));}
    catch(e){console.warn('Could not sync native widget inventory',e);}
  },
  undo(){
    if(!this.history.length){this.toast('NOTHING TO UNDO');return;}
    this.model=Core.normalize(JSON.parse(this.history.pop()));
    this.persist();this.render();this.toast('LAYOUT RESTORED');
  },
  toast(message){
    const node=$('toast');if(!node)return;
    node.textContent=String(message).slice(0,100);
    node.classList.remove('hidden');
    clearTimeout(this.lastToastTimer);
    this.lastToastTimer=setTimeout(()=>node.classList.add('hidden'),2450);
  },
  setView(route,options={}){
    if(!['home','drawer','assistant','house','settings'].includes(route))route='home';
    // Navigating away cancels any pending home-page widget restoration.
    // Returning Home issues its own authoritative snapshot instead.
    clearTimeout(this.nativePageTransitionTimer);
    this.nativePageTransitionTimer=null;
    this.nativePageTransitionActive=false;
    if(this.sheet)this.closeSheet();
    if(this.activeFolder)this.closeFolder();
    if(route!=='drawer'&&this.selectMode)this.disableLibrarySelection();
    if(route!=='home'&&this.edit&&!options.keepEdit)this.exitEdit();
    this.view=route;
    this.updateNativeWidgetLayer();
    document.body.dataset.view=route;
    document.querySelectorAll('.screen').forEach(n=>n.classList.toggle('active',n.id==='screen-'+route));
    if(route==='drawer'){
      this.refreshApps();
      this.renderDrawer();
    }
    if(route==='home'){
      this.renderHome();
      this.renderDock();
      this.renderPageDots();
    }
    $('editToolbar').classList.toggle('hidden',!this.edit||route!=='home');
    if(route==='settings')this.renderSettings();
    if(route==='assistant')this.refreshGreeting();
    this.scheduleWidgetSync();
  },
  goBack(){
    if(this.drag){this.endDrag(true);return;}
    if(this.activeFolder){this.closeFolder();return;}
    if(this.sheet){this.closeSheet();return;}
    if(this.view!=='home'){this.setView('home');return;}
    if(this.edit){this.exitEdit();return;}
    if(this.model.current!==this.model.settings.homeDefault){
      this.goPage(this.model.settings.homeDefault);return;
    }
  },
  enterEdit(){
    if(this.model.settings.layoutLocked){
      this.toast('HOME LOCKED · UNLOCK IN SETTINGS');return;
    }
    if(this.view!=='home')this.setView('home');
    this.edit=true;
    this.updateNativeWidgetLayer(false);
    document.body.classList.add('editing');
    $('editToolbar').classList.remove('hidden');
    this.renderHome();this.renderDock();
    this.scheduleWidgetSync();
  },
  exitEdit(){
    this.edit=false;this.selectedWidget=null;
    document.body.classList.remove('editing');
    $('editToolbar').classList.add('hidden');
    this.persist();this.renderHome();this.renderDock();
    this.scheduleWidgetSync();
  },
  goPage(id){
    const index=this.model.pages.findIndex(p=>p.id===id);
    if(index<0)return;
    const oldIndex=this.model.pages.findIndex(p=>p.id===this.model.current);
    if(oldIndex===index){
      this.renderPageDots();
      this.scheduleWidgetSync();
      return;
    }
    // A v0.6.3 regression animated actual Android RemoteViews off-screen.
    // Some providers kept their click surface but stopped drawing content.
    // Keep native widgets at real on-screen rectangles; hide during the
    // WebView slide and restore the destination in one versioned snapshot.
    clearTimeout(this.nativePageTransitionTimer);
    this.nativePageTransitionTimer=null;
    const touchingWidgets=[oldIndex,index].some(i=>
      this.model.pages[i]?.items.some(item=>item.type==='android-widget'));
    const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true;
    const deferNative=this.view==='home'&&this.model.settings.motion&&!reducedMotion&&
      Math.abs(index-oldIndex)===1&&touchingWidgets;
    this.nativePageTransitionActive=deferNative;
    if(deferNative){
      // Block touch surfaces as well as drawing, preventing invisible widgets
      // from intercepting taps while the WebView finishes its own animation.
      this.updateNativeWidgetLayer(false);
      clearTimeout(this.nativeWidgetTimer);
      clearTimeout(this.nativeWidgetFollowup);
      clearTimeout(this.nativeWidgetRecoveryTimer);
      clearTimeout(this.nativeWidgetStatusTimer);
    }
    this.model.current=id;
    this.hydrateHomePages?.();
    const track=$('homeTrack');
    if(track)track.style.transform='translate3d(-'+(index*100)+'%,0,0)';
    this.renderPageDots();
    // Changing desktop pages does not add or remove Android widgets.
    // Avoid scheduling a full native widget ID inventory scan on every swipe.
    this.persist(null,false);
    if(deferNative){
      this.nativePageTransitionTimer=setTimeout(()=>{
        this.nativePageTransitionTimer=null;
        this.nativePageTransitionActive=false;
        this.scheduleWidgetSync();
      },260);
    }else{
      this.scheduleWidgetSync();
    }
  },
  stepPage(delta){
    const i=this.model.pages.findIndex(p=>p.id===this.model.current);
    const index=i+delta;
    if(index<0||index>=this.model.pages.length)return;
    this.goPage(this.model.pages[index].id);
  },
  navigateHorizontal(direction){
    if(this.view==='home')this.stepPage(direction);
    if(this.view==='drawer')this.changeDrawerPage(direction);
  },
  launchApp(pkg){
    try{if(this.native()&&Core.packageOk(pkg))this.native().launchApp(pkg);
    else this.toast('APP UNAVAILABLE OUTSIDE ANDROID');}
    catch(e){this.toast('COULD NOT OPEN APPLICATION');}
  },
  openSystem(kind){
    if(kind==='mek'){this.setView('assistant');return;}
    if(kind==='house'){this.setView('house');return;}
    if(kind==='settings'){this.setView('settings');return;}
    if(kind==='drawer'){this.setView('drawer');return;}
    try{
      if(this.native()&&typeof this.native().openDefault==='function')this.native().openDefault(kind);
      else this.toast('OPEN '+kind.toUpperCase()+' ON YOUR PHONE');
    }catch(e){this.toast('COULD NOT OPEN '+kind.toUpperCase());}
  },
  openItem(item){
    if(!item)return;
    if(item.type==='folder'){this.openFolder(item.id);return;}
    if(item.type==='app'){this.launchApp(item.pkg);return;}
    if(item.type==='system'){this.openSystem(item.kind);return;}
    if(item.type==='widget'){
      if(item.kind==='mek')this.setView('assistant');
      else if(item.kind==='house')this.setView('house');
      else if(item.kind==='notes')this.openSheet('notes-edit');
      else if(item.kind==='tasks')this.openSheet('tasks-edit');
      else if(item.kind==='clock')this.openSystem('calendar');
      else if(item.kind==='battery')this.openSystem('battery');
      else if(item.kind==='weather')this.openSystem('weather');
      else if(item.kind==='music')this.openSystem('music');
      else if(item.kind==='calendar')this.openSystem('calendar');
    }
  },
  refreshApps(force=false){
    if(this.appsLoading)return;
    if(this.appsLoaded&&!force)return;
    this.appsLoading=true;this.lastAppsRequest=Date.now();
    const native=this.native();
    try{
      if(native&&typeof native.requestApps==='function'){native.requestApps();return;}
      this.appsLoading=false;this.appsLoaded=true;this.renderDrawer();this.renderDock();
    }catch(e){this.appsLoading=false;this.toast('APP DISCOVERY FAILED');}
  },
  appsReady(json){
    try{
      const arr=typeof json==='string'?JSON.parse(json):json;
      if(!Array.isArray(arr))throw Error('Expected app array');
      const seen=new Set();
      this.apps=arr.filter(a=>a&&typeof a.name==='string'&&Core.packageOk(a.pkg)&&!seen.has(a.pkg)&&seen.add(a.pkg))
        .map(a=>({pkg:a.pkg,label:a.name.slice(0,60),type:'app'}));
      this.apps.sort((a,b)=>a.label.localeCompare(b.label,undefined,{sensitivity:'base'}));
      this.appsLoaded=true;this.appsLoading=false;
      if(this.view==='drawer')this.renderDrawer();
      if(this.view==='home')this.renderHome();
      if(this.sheet==='apps-picker')this.renderSheet();
      this.scheduleIconDrain();
    }catch(e){this.appsLoading=false;this.toast('COULD NOT READ INSTALLED APPS');}
  },
  allDrawerItems(){
    const assigned=new Set(this.model.drawerFolders.flatMap(f=>f.apps.map(a=>a.pkg)));
    const apps=this.apps.filter(a=>!assigned.has(a.pkg));
    const items=[...this.systemCatalog,...apps,...this.model.drawerFolders];
    if(this.model.settings.appSort==='custom'){
      const positions=new Map(this.model.drawerOrder.map((key,index)=>[key,index]));
      items.sort((a,b)=>{
        const ka=a.type==='app'?a.pkg:a.id,kb=b.type==='app'?b.pkg:b.id;
        const ia=positions.get(ka)??-1,ib=positions.get(kb)??-1;
        if(ia>=0&&ib>=0)return ia-ib;
        if(ia>=0)return -1;if(ib>=0)return 1;
        return a.label?.localeCompare(b.label||b.name||'')||0;
      });
    }else{
      items.sort((a,b)=>(a.label||a.name||'').localeCompare(b.label||b.name||'',undefined,{sensitivity:'base'}));
    }
    if(!this.drawerQuery)return items;
    const needle=this.drawerQuery.toLowerCase();
    return items.filter(a=>(a.label||a.name||'').toLowerCase().includes(needle));
  },
  render(){
    this.renderHome();this.renderDock();this.renderPageDots();
    if(this.view==='settings')this.renderSettings();
    if(this.view==='drawer')this.renderDrawer();
    if(this.activeFolder)this.renderFolder();
    this.scheduleWidgetSync();
  },
  refreshClock(){
    const now=this.now();
    $('systemTime').textContent=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
    document.querySelectorAll('.clock-canvas').forEach(n=>this.drawClock(n,now));
    document.querySelectorAll('.date-text').forEach(n=>n.textContent=now.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}).toUpperCase().replace(',',' ·'));
    document.querySelectorAll('.calendar-date').forEach(n=>n.textContent=now.toLocaleDateString('en-US',{month:'short',day:'numeric'}).toUpperCase());
  },
  drawClock(canvas,now){
    const glyphs={
      '0':['11111','10001','10011','10101','11001','10001','11111'],
      '1':['00100','01100','00100','00100','00100','00100','01110'],
      '2':['11111','00001','00001','11111','10000','10000','11111'],
      '3':['11111','00001','00001','01111','00001','00001','11111'],
      '4':['10001','10001','10001','11111','00001','00001','00001'],
      '5':['11111','10000','10000','11111','00001','00001','11111'],
      '6':['11111','10000','10000','11111','10001','10001','11111'],
      '7':['11111','00001','00010','00100','00100','00100','00100'],
      '8':['11111','10001','10001','11111','10001','10001','11111'],
      '9':['11111','10001','10001','11111','00001','00001','11111'],
      ':':['0','0','1','0','1','0','0']
    };
    const ctx=canvas.getContext('2d');if(!ctx)return;
    const value=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
    canvas.setAttribute('aria-label','Current time '+value);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    const pitch=7.2, gap=10, width=(4*5+1)*pitch+4*gap;
    let x=(canvas.width-width)/2,y=12;
    for(const ch of value){
      glyphs[ch].forEach((line,iy)=>[...line].forEach((on,ix)=>{
        if(on==='1'){ctx.beginPath();ctx.arc(x+ix*pitch+2,y+iy*pitch+2,2.7,0,2*Math.PI);ctx.fillStyle='#e9bc82';ctx.fill();}
      }));
      x+=(ch===':'?1:5)*pitch+gap;
    }
  },
  refreshBattery(){
    try{
      const native=this.native();if(!native||typeof native.battery!=='function')return;
      const data=JSON.parse(native.battery());
      const value=Math.max(0,Math.min(100,Math.round(Number(data.percent))));
      if(!Number.isFinite(value))return;
      $('systemBattery').textContent=value+'%';
      document.querySelectorAll('.battery-percent').forEach(el=>el.textContent=value+'%');
      document.querySelectorAll('.battery-fill').forEach(el=>el.style.width=value+'%');
      document.querySelectorAll('.battery-status').forEach(el=>el.textContent=data.charging?'CHARGING':'ON BATTERY');
    }catch(e){}
  },
  canShowNativeWidgets(){
    return this.view==='home'&&!document.body.classList.contains('system-experience-open')&&!this.nativePageTransitionActive&&
      !this.edit&&!this.sheet&&!this.activeFolder&&!this.drag&&
      ['folderOverlay','sheetOverlay','homeSetup'].every(id=>{
        const overlay=$(id);
        return !overlay||overlay.classList.contains('hidden');
      });
  },
  nextNativeWidgetRevision(){
    // A revision ties together Android's visibility gate and geometry
    // updates. Asynchronous runOnUiThread callbacks can otherwise allow an
    // old "hide" operation to arrive AFTER the new "show" geometry packet.
    this.nativeWidgetRevision=(this.nativeWidgetRevision||0)+1;
    return this.nativeWidgetRevision;
  },
  updateNativeWidgetLayer(allowed=this.canShowNativeWidgets()){
    if(this.lastNativeLayerAllowed===allowed)return;
    this.lastNativeLayerAllowed=allowed;
    if(!allowed)this.nativeWidgetStatuses?.clear();
    // Explicitly invalidate cached placement on every modal/edit transition:
    // Home must always send a fresh SHOW + geometry packet on restoration.
    this.lastWidgetPayload=null;
    const native=this.native();
    if(native&&typeof native.setWidgetLayerActive==='function'){
      try{native.setWidgetLayerActive(allowed,this.nextNativeWidgetRevision());}
      catch(e){this.lastNativeLayerAllowed=null;}
    }
  },
  scheduleWidgetSync(){
    // Native AppWidgetHostViews live above the WebView, so a folder or sheet
    // must first hide them. Restoring Home sends a complete atomic snapshot.
    const show=this.canShowNativeWidgets();
    this.updateNativeWidgetLayer(show);
    clearTimeout(this.nativeWidgetTimer);
    clearTimeout(this.nativeWidgetFollowup);
    clearTimeout(this.nativeWidgetRecoveryTimer);
    clearTimeout(this.nativeWidgetStatusTimer);
    this.nativeWidgetTimer=setTimeout(()=>this.syncNativeWidgets(true),40);
    const activePage=show?Core.pageById(this.model,this.model.current):null;
    const hasNativeWidgets=!!activePage?.items.some(item=>item.type==='android-widget'&&!item.needsRebind&&item.nativeId>0);
    if(hasNativeWidgets){
      this.nativeWidgetStatusTimer=setTimeout(()=>{
        if(!this.canShowNativeWidgets())return;
        const active=Core.pageById(this.model,this.model.current);
        for(const item of (active?.items||[])){
          if(item.type!=='android-widget'||item.needsRebind||item.nativeId<=0)continue;
          if(this.nativeWidgetStatuses?.get(item.nativeId)!=='attached')
            this.nativeWidgetHostStatus(item.nativeId,'error');
        }
      },3400);
      // WebView layout or Android provider updates may settle a few frames
      // later. Retrying is deliberate, even if rects look unchanged.
      this.nativeWidgetFollowup=setTimeout(()=>this.syncNativeWidgets(true),320);
      this.nativeWidgetRecoveryTimer=setTimeout(()=>this.syncNativeWidgets(true),1400);
    }
  },
  syncNativeWidgets(force=false){
    const native=this.native();
    if(!native||typeof native.syncWidgetRects!=='function')return;
    const allow=this.canShowNativeWidgets();
    this.updateNativeWidgetLayer(allow);
    const widgets=[];
    if(allow){
      const page=Core.pageById(this.model,this.model.current);
      const cells=Array.from(document.querySelectorAll('.home-page'))
        .filter(n=>n.dataset.page===page?.id)
        .flatMap(n=>Array.from(n.querySelectorAll('.grid-cell')));
      for(const item of (page?.items||[])){
        if(item.type!=='android-widget'||item.needsRebind||item.nativeId<=0)continue;
        const node=cells.find(n=>n.dataset.uid===item.id);
        if(!node)continue;
        const rect=node.getBoundingClientRect();
        if(!Number.isFinite(rect.width)||!Number.isFinite(rect.height)||
           rect.width<1||rect.height<1)continue;
        widgets.push({id:item.nativeId,x:rect.left,y:rect.top,
          w:rect.width,h:rect.height,visible:true});
      }
    }
    const snapshot={viewportWidth:window.innerWidth,allow,widgets};
    const signature=JSON.stringify(snapshot);
    if(!force&&signature===this.lastWidgetPayload)return;
    this.lastWidgetPayload=signature;
    // The payload owns visibility as well as positioning. Android processes
    // both atomically and rejects older revisions, eliminating the split-
    // bridge invisible-widget race observed after leaving Home edit mode.
    snapshot.revision=this.nextNativeWidgetRevision();
    try{native.syncWidgetRects(JSON.stringify(snapshot));}
    catch(e){this.lastWidgetPayload=null;}
  },
  nativeWidgetHostStatus(id,status){
    id=Number(id);
    if(!Number.isInteger(id)||id<1)return;
    if(!this.nativeWidgetStatuses)this.nativeWidgetStatuses=new Map();
    if(status==='attached')this.nativeWidgetStatuses.set(id,'attached');
    else if(status==='missing'||status==='error')
      this.nativeWidgetStatuses.set(id,'error');
    const state=this.nativeWidgetStatuses.get(id);
    for(const node of document.querySelectorAll('.grid-cell[data-type="android-widget"]')){
      const item=Core.locate(this.model,node.dataset.uid)?.item;
      if(item?.nativeId!==id)continue;
      const panel=node.querySelector('.native-widget-placeholder');
      if(!panel)continue;
      panel.classList.toggle('native-widget-error',state==='error');
      panel.dataset.hostStatus=state||'pending';
      if(state==='error'){
        const title=panel.querySelector('.widget-title-text');
        const hint=panel.querySelector('.widget-foot');
        if(title)title.textContent='Widget unavailable';
        if(hint)hint.textContent='TAP TO RETRY ANDROID WIDGET';
        panel.onclick=e=>{
          e.stopPropagation();
          this.retryNativeWidget(id);
        };
      }else panel.onclick=null;
    }
  },
  retryNativeWidget(id){
    const widget=this.model.pages.flatMap(page=>page.items).find(item=>
      item.type==='android-widget'&&item.nativeId===id&&!item.needsRebind);
    if(!widget)return;
    const native=this.native();
    if(native&&typeof native.refreshWidgetSurface==='function'){
      try{native.refreshWidgetSurface(id);return;}
      catch(e){console.warn('Could not recreate Android widget view',e);}
    }
    this.lastWidgetPayload=null;
    this.syncNativeWidgets(true);
  },
  beginWidgetRebind(id){
    const found=Core.locate(this.model,id);
    if(!found||found.kind!=='home'||found.item.type!=='android-widget'||!found.item.needsRebind)return false;
    const bridge=this.native();
    if(!bridge){this.toast('ANDROID WIDGET REPAIR REQUIRES THE APK');return false;}
    this.pendingWidgetRebindId=id;
    this.closeSheet?.();
    this.setView('home');
    this.goPage(found.page.id);
    // Android allocates a fresh host ID and asks the user for binding consent.
    // A provider that has been uninstalled falls back to the system picker.
    if(found.item.provider&&typeof bridge.selectWidgetProvider==='function'){
      try{bridge.selectWidgetProvider(found.item.provider);return true;}
      catch(e){console.warn('Provider rebind unavailable',e);}
    }
    if(typeof bridge.pickAndroidWidget==='function'){
      try{bridge.pickAndroidWidget();return true;}
      catch(e){console.warn('Widget picker unavailable',e);}
    }
    this.pendingWidgetRebindId=null;
    this.toast('ANDROID WIDGET PICKER UNAVAILABLE');
    return false;
  },
  chooseNativeWidget(){
    const native=this.native();
    if(!native||typeof native.pickAndroidWidget!=='function'){
      this.toast('ANDROID WIDGET PICKER REQUIRES THE APK');return;
    }
    this.closeSheet();this.setView('home');
    try{native.pickAndroidWidget();}catch(e){this.toast('ANDROID WIDGET PICKER UNAVAILABLE');}
  },
  nativeWidgetChosen(nativeId,label,minWidth,minHeight){
    if(!Number.isInteger(nativeId)||nativeId<=0)return;
    const cols=this.model.settings.homeCols,rows=this.model.settings.homeRows;
    const cw=Math.max(240,$('homeViewport').clientWidth)/cols;
    const ch=Math.max(360,$('homeViewport').clientHeight)/rows;
    const w=Core.clamp(Math.ceil(minWidth/cw),2,cols,2);
    const h=Core.clamp(Math.ceil(minHeight/ch),1,rows,2);
    const item={id:Core.uid('android-widget'),type:'android-widget',
      nativeId,label:String(label||'Android Widget').slice(0,60),x:0,y:0,w,h};
    const added=this.mutate(model=>Core.addHome(model,item,model.current));
    if(added){this.goPage(this.model.current);this.enterEdit();this.toast('ANDROID WIDGET ADDED · PRESS DONE');}
    else this.toast('NO SPACE FOR ANDROID WIDGET');
  },
  nativeWidgetRefreshReady(id){
    if(!this.model.pages.some(page=>page.items.some(item=>item.nativeId===id)))return;
    this.lastWidgetPayload=null;
    this.syncNativeWidgets(true);
    this.toast('WIDGET VIEW REFRESHED');
  },
  nativeWidgetError(){
    this.pendingWidgetRebindId=null;
    this.toast('WIDGET PICKER CANCELLED · ORIGINAL SPACE PRESERVED');
  },
  nativeHome(){
    if(this.drag)this.endDrag(true);
    if(this.edit)this.exitEdit();
    this.setView('home');
    this.goPage(this.model.settings.homeDefault);
  },
  appsChanged(){
    this.appsLoaded=false;this.iconCache.clear();
    this.homeIconTimestamps.clear();
    clearTimeout(this.homeIconSaveTimer);
    this.homeIconSaveTimer=null;
    try{localStorage.removeItem(PINNED_ICON_KEY);}catch(e){}
    this.iconPending.clear();this.iconQueue.length=0;
    this.iconCooldown.clear();this.iconFailures.clear();
    for(const node of document.querySelectorAll('.app-symbol[data-pkg],.folder-mini[data-pkg]'))this.loadIcon(node,node.dataset.pkg);
    this.refreshApps(true);
  },
  refreshGreeting(){
    const el=$('assistantGreeting');if(!el)return;
    const hour=new Date().getHours();
    el.textContent=hour<6?'...You are still awake?':hour<12?'Good morning. The workshop is quiet. For now.':hour<18?'Oh! You caught me checking the instruments.':'I was absolutely not taking a nap.';
  },
  showHomeSetup(){
    const native=this.native();
    if(!native||typeof native.isDefaultHome!=='function')return;
    try{
      const selected=!!native.isDefaultHome();
      const dismissed=read('mek_v5_home_prompt_dismissed',false);
      if(!selected&&!dismissed)$('homeSetup').classList.remove('hidden');
      else $('homeSetup').classList.add('hidden');
    }catch(e){}
  },
  refreshNative(){
    this.refreshClock();this.refreshBattery();this.showHomeSetup();
    this.scheduleWidgetInventorySync();
    // Returning from provider configuration or another Android Activity
    // must reattach and remeasure any active AppWidgetHostViews.
    this.scheduleWidgetSync();
    if(Date.now()-this.lastAppsRequest>300000)this.refreshApps(true);
  },
  // App icon tiles are created before they're inserted into the DOM.
  // Queue them, then request only attached icons on the next frame.
  pinnedIconPackages(){
    const packages=new Set(),collect=item=>{
      if(item?.type==='app'&&Core.packageOk(item.pkg))packages.add(item.pkg);
      else if(item?.type==='folder')for(const app of item.apps||[])
        if(Core.packageOk(app.pkg))packages.add(app.pkg);
    };
    for(const page of this.model.pages||[])for(const item of page.items||[])collect(item);
    for(const item of this.model.dock||[])collect(item);
    return packages;
  },
  schedulePinnedIconSave(){
    clearTimeout(this.homeIconSaveTimer);
    this.homeIconSaveTimer=setTimeout(()=>{
      this.homeIconSaveTimer=null;
      const pins=this.pinnedIconPackages(),icons=[];
      for(const pkg of pins){
        const data=this.iconCache.get(pkg),stamp=this.homeIconTimestamps.get(pkg);
        if(typeof data==='string'&&data.length<50000&&Number.isFinite(stamp)){
          icons.push([pkg,data,stamp]);
          if(icons.length>=48)break;
        }
      }
      try{localStorage.setItem(PINNED_ICON_KEY,JSON.stringify({v:1,icons}));}
      catch(e){/* Low-storage devices simply fall back to native decoding. */}
    },350);
  },
  loadIcon(node,pkg){
    if(!node||!Core.packageOk(pkg))return;
    node.dataset.pkg=pkg;
    const cached=this.iconCache.get(pkg);
    if(cached){this.putIcon(node,cached);return;}
    if((this.iconFailures.get(pkg)||0)>=3)return;
    const group=this.iconPending.get(pkg)||new Set();
    group.add(node);this.iconPending.set(pkg,group);
    if(!this.iconQueue.includes(pkg)&&!this.iconInflight.has(pkg))this.iconQueue.push(pkg);
    this.scheduleIconDrain();
  },
  iconIsActive(node){
    if(!node||!node.isConnected)return false;
    const screen=node.closest('.screen');
    if(screen&&!screen.classList.contains('active'))return false;
    const page=node.closest('.home-page');
    if(page&&page.dataset.page!==this.model.current)return false;
    const appPage=node.closest('.app-page');
    if(appPage&&Math.abs(Number(appPage.dataset.page)-this.drawerPage)>1)return false;
    const popup=node.closest('.folder-overlay,.sheet-overlay');
    if(popup&&popup.classList.contains('hidden'))return false;
    return true;
  },
  scheduleIconDrain(delay=24){
    if(this.iconDrainTimer&&delay!==24)return;
    // Keep the first near-term drain rather than restarting it for every tile.
    if(this.iconDrainTimer&&this.iconDrainDelay===24)return;
    if(this.iconDrainTimer)clearTimeout(this.iconDrainTimer);
    this.iconDrainDelay=delay;
    this.iconDrainTimer=setTimeout(()=>{
      this.iconDrainTimer=null;this.processIcons();
    },delay);
  },
  processIcons(){
    if(this.iconInflight.size>0)return;
    const batch=[],delayed=[];let retryAt=Infinity;
    while(this.iconQueue.length&&batch.length<12){
      const pkg=this.iconQueue.shift();
      if(this.iconCache.has(pkg)||this.iconInflight.has(pkg))continue;
      const set=this.iconPending.get(pkg);
      if(!set||!set.size)continue;
      const live=[...set].filter(node=>node.isConnected);
      if(!live.length){this.iconPending.delete(pkg);continue;}
      this.iconPending.set(pkg,new Set(live));
      if(!live.some(node=>this.iconIsActive(node))){delayed.push(pkg);continue;}
      const ready=this.iconCooldown.get(pkg)||0;
      if(Date.now()<ready){retryAt=Math.min(retryAt,ready);delayed.push(pkg);continue;}
      batch.push(pkg);
    }
    this.iconQueue.push(...delayed);
    if(!batch.length){if(Number.isFinite(retryAt))this.scheduleIconDrain(Math.max(24,retryAt-Date.now()));return;}
    batch.forEach(pkg=>this.iconInflight.add(pkg));
    this.iconBatchCount++;
    const count=this.iconBatchCount;
    this.iconBatchTimer=setTimeout(()=>{
      if(count!==this.iconBatchCount)return;
      for(const pkg of [...this.iconInflight])this.iconReady(pkg,'');
    },5500);
    try{
      const native=this.native();
      if(native&&typeof native.requestAppIcons==='function'){
        native.requestAppIcons(JSON.stringify(batch));
      }else if(native&&typeof native.requestAppIcon==='function'){
        for(const pkg of batch)native.requestAppIcon(pkg);
      }else batch.forEach(pkg=>this.iconReady(pkg,''));
    }catch(e){batch.forEach(pkg=>this.iconReady(pkg,''));}
  },
  iconsReady(payload){
    try {
      const values=typeof payload==='string'?JSON.parse(payload):payload;
      if(!Array.isArray(values))return;
      for(const entry of values)if(entry&&Core.packageOk(entry.pkg)){
        this.iconReady(entry.pkg,entry.icon||'');
      }
    }catch(e){console.warn('Native icon response was invalid',e);}
    this.scheduleIconDrain();
  },
  iconReady(pkg,data){
    if(!Core.packageOk(pkg))return;
    // A late callback must never overwrite a newer successful icon.
    const good=typeof data==='string'&&data.length<200000&&/^data:image\/(?:webp|png);base64,[A-Za-z0-9+/=]+$/.test(data);
    if(good){
      if(this.iconCache.size>260){
        const oldest=this.iconCache.keys().next().value;
        this.iconCache.delete(oldest);
      }
      this.iconCache.set(pkg,data);
      this.iconCooldown.delete(pkg);
      if(this.pinnedIconPackages().has(pkg)){
        this.homeIconTimestamps.set(pkg,Date.now());
        this.schedulePinnedIconSave();
      }
      const nodes=this.iconPending.get(pkg)||new Set();
      for(const node of nodes)this.putIcon(node,data);
      this.iconPending.delete(pkg);
    }else{
      // Keep mounted targets across transient failures; retry with a bounded backoff.
      if(!this.iconCache.has(pkg))this.retryIcon(pkg);

    }
    this.iconInflight.delete(pkg);
    if(!this.iconInflight.size){
      clearTimeout(this.iconBatchTimer);
      this.iconBatchTimer=null;
      this.scheduleIconDrain();
    }
  },
  retryIcon(pkg,node){
    const group=this.iconPending.get(pkg)||new Set();
    if(node)group.add(node);
    const live=new Set([...group].filter(n=>n.isConnected));
    if(!live.size){this.iconPending.delete(pkg);return;}
    // Multiple tiles may report the same failed decode; count it only once.
    if(Date.now()<(this.iconCooldown.get(pkg)||0)){this.iconPending.set(pkg,live);return;}
    const failures=(this.iconFailures.get(pkg)||0)+1;
    this.iconFailures.set(pkg,failures);
    if(failures>=3){this.iconPending.delete(pkg);return;}
    this.iconPending.set(pkg,live);
    this.iconCooldown.set(pkg,Date.now()+500*failures);
    if(!this.iconQueue.includes(pkg))this.iconQueue.push(pkg);
    this.scheduleIconDrain();
  },
  putIcon(node,data){
    if(!node||!data)return;
    const previous=node.querySelector('img');
    if(previous?.getAttribute('src')===data)return;
    if(previous)previous.remove();
    const fallback=node.querySelector('.icon-fallback')||document.createElement('span');
    if(!fallback.parentNode){
      fallback.className='icon-fallback';fallback.textContent=node.textContent||'?';
      node.replaceChildren(fallback);
    }
    fallback.hidden=false;
    const img=document.createElement('img');img.alt='';img.decoding='async';img.hidden=true;
    img.addEventListener('load',()=>{
      if(img.parentNode!==node)return;
      fallback.hidden=true;img.hidden=false;
      this.iconFailures.delete(node.dataset.pkg);
    },{once:true});
    img.addEventListener('error',()=>{
      if(img.parentNode!==node)return;
      img.remove();fallback.hidden=false;
      const pkg=node.dataset.pkg;
      if(this.iconCache.get(pkg)===data){
        this.iconCache.delete(pkg);this.homeIconTimestamps.delete(pkg);this.schedulePinnedIconSave();
        try{this.native()?.invalidateAppIcon?.(pkg);}catch(e){}
      }
      this.retryIcon(pkg,node);
    },{once:true});
    node.append(img);img.src=data;
  },
  validateBackup(json){
    if(typeof json!=='string'||json.length>1500000)throw Error('Invalid backup size');
    const raw=JSON.parse(json);
    if(!raw||raw.version!==5||!Array.isArray(raw.pages))throw Error('This file is not a MEK-AI v0.5 backup');
    // Widget host IDs belong to the old Android installation, not to the
    // backup. Never import them as live IDs: they can target unrelated hosts.
    for(const page of raw.pages){
      for(const item of (Array.isArray(page?.items)?page.items:[])){
        if(item?.type==='android-widget'){
          item.nativeId=0;
          item.needsRebind=true;
        }
      }
    }
    return Core.normalize(raw);
  },
  exportBackup(){
    const json=JSON.stringify(this.model,null,2);
    try{
      if(this.native()&&typeof this.native().exportLayout==='function'){
        this.native().exportLayout(json);return;
      }
      this.toast('FILE EXPORT AVAILABLE ON ANDROID');
    }catch(e){this.toast('EXPORT FAILED');}
  },
  importBackup(){
    try{
      if(this.native()&&typeof this.native().importLayout==='function'){
        this.native().importLayout();return;
      }
      this.toast('CHOOSE FILE FROM ANDROID');
    }catch(e){this.toast('IMPORT FAILED');}
  },
  backupImported(json){
    try{
      const restored=this.validateBackup(json);
      this.mutate(model=>{Object.keys(model).forEach(k=>delete model[k]);Object.assign(model,restored);});
      this.goPage(this.model.settings.homeDefault);
      this.pendingWidgetRebindId=null;
      this.closeSheet();
      const pending=this.model.pages.flatMap(page=>page.items).filter(item=>item.needsRebind).length;
      this.toast(pending?'BACKUP RESTORED · RECONNECT '+pending+' ANDROID WIDGET'+(pending===1?'':'S'):'BACKUP RESTORED');
    }catch(e){this.toast('INVALID BACKUP FILE');}
  },
  backupResult(message){this.toast(message==='saved'?'BACKUP FILE SAVED':'BACKUP CANCELLED OR FAILED');},
  install(){
    // New Home launches start on the user's chosen default desktop, not
    // whichever page was last saved before Android destroyed the Activity.
    if(Core.pageById(this.model,this.model.settings.homeDefault)){
      this.model.current=this.model.settings.homeDefault;
    }
    this.render();
    this.setupControls();
    this.setupLibraryOrganizer();
    this.installGestures();
    this.refreshClock();this.refreshBattery();
    this.refreshApps();this.showHomeSetup();this.refreshGreeting();
    this.scheduleWidgetInventorySync();
    this.scheduleWidgetSync();
    setInterval(()=>{this.refreshClock();this.refreshBattery();},30000);
    window.addEventListener('resize',()=>{this.renderHome();this.renderDock();if(this.view==='drawer')this.renderDrawer();});
  },
  setupControls(){
    document.addEventListener('click',event=>{
      const target=event.target;
      if(Date.now()<this.gestureSuppressUntil && !target.closest('.sheet-panel,.folder-window,.edit-toolbar')){
        event.preventDefault();event.stopImmediatePropagation();return;
      }
      const action=target.closest('[data-action]');
      if(action){this.openSystem(action.dataset.action);return;}
      const screen=target.closest('[data-screen]');
      if(screen){this.setView(screen.dataset.screen);return;}
      const sheet=target.closest('[data-sheet]');
      if(sheet){this.openSheet(sheet.dataset.sheet);return;}
      if(target.closest('[data-close-sub]')){this.setView('home');return;}
    },true);
    $('openEdit').onclick=()=>this.enterEdit();
    $('finishEdit').onclick=()=>this.exitEdit();
    const top=$('.edit-top');
    if(top){
      const undo=document.createElement('button');undo.textContent='↶ UNDO';undo.className='edit-undo';
      undo.style.cssText='font:10px Consolas,monospace;color:var(--amber);margin-left:auto;margin-right:10px';
      undo.onclick=()=>this.undo();
      top.insertBefore(undo,$('finishEdit'));
    }
    $('closeDrawer').onclick=()=>this.setView('home');
    $('appSearch').addEventListener('input',e=>{this.drawerQuery=e.target.value.trim();this.drawerPage=0;this.renderDrawer();});
    $('closeSheet').onclick=()=>this.closeSheet();
    $('closeSheetBackdrop').onclick=()=>this.closeSheet();
    $('closeFolder').onclick=()=>this.closeFolder();
    $('closeFolderBackdrop').onclick=()=>this.closeFolder();
    $('folderTitle').addEventListener('change',e=>{
      if(!this.activeFolder)return;
      const folder=this.findFolder(this.activeFolder);
      if(!folder)return;
      this.mutate(()=>{folder.name=e.target.value.trim().slice(0,35)||'Folder';});
    });
    $('folderAppearance').onclick=()=>this.openSheet('folder-color');
    $('folderAddApp').onclick=()=>{
      if(!this.activeFolder)return;
      this.picking={type:'folder',folderId:this.activeFolder};
      this.openSheet('apps-picker');
    };
    $('makeDefaultHome').onclick=()=>{try{this.native()?.requestHomeRole();}catch(e){}};
    $('dismissSetup').onclick=()=>{$('homeSetup').classList.add('hidden');store('mek_v5_home_prompt_dismissed',true);};
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape'||event.key==='Backspace'&&!event.target.matches('input,textarea'))this.goBack();
    });
  }
};
window.Mek=Mek;
window.mekAppsReady=payload=>Mek.appsReady(payload);
window.mekIconReady=(pkg,data)=>Mek.iconReady(pkg,data);
window.mekIconsReady=payload=>Mek.iconsReady(payload);
window.refreshNative=()=>Mek.refreshNative();
window.goBackInLauncher=()=>Mek.goBack();
window.mekBackupImported=json=>Mek.backupImported(json);
window.mekBackupResult=message=>Mek.backupResult(message);
window.mekNativeWidgetChosen=(...args)=>Mek.nativeWidgetChosen(...args);
window.mekNativeWidgetStatus=(id,status)=>Mek.nativeWidgetHostStatus(id,status);
window.mekNativeWidgetError=()=>Mek.nativeWidgetError();
window.mekNativeWidgetRefreshReady=id=>Mek.nativeWidgetRefreshReady(id);
window.mekAppsChanged=()=>Mek.appsChanged();
window.mekNativeHome=()=>Mek.nativeHome();
window.addEventListener('DOMContentLoaded',()=>Mek.install());
})();
