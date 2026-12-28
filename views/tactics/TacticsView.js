import {TacticsRepository} from '../../services/tactics/TacticsRepository.js';
import {mountTacticsStudio} from './TacticsStudio.js';
import {tacticsV1} from '../../locales/tacticsV1.js';
import '../../styles/tactics-studio.css';
export class TacticsView{
 constructor(client,auth){this.auth=auth;this.repository=new TacticsRepository(client,auth);this.generation=0;this.studio=null;}
 destroy(){this.generation++;this.studio?.destroy();this.studio=null;if(this.dirty)window.hasUnsavedChanges=false;this.dirty=false;}
 async render(host,scope,snapshotAccess){
  this.destroy();const generation=this.generation,userId=this.auth.getCurrentUser?.()?.id,alive=()=>generation===this.generation&&host.isConnected&&userId===this.auth.getCurrentUser?.()?.id;
  const lang=document.documentElement.lang?.split('-')[0],t=tacticsV1[lang]||tacticsV1.es;
  host.textContent=t.load;
  if(snapshotAccess?.view!==true){host.textContent=t.denied;return;}
  try{
   const access=await this.repository.access(scope);if(!alive())return;
   if(!access.view){host.textContent=t.denied;return;}
   let {revision,workspace}=await this.repository.load(scope);if(!alive())return;
   host.replaceChildren();const bar=document.createElement('div'),save=document.createElement('button'),status=document.createElement('span'),editor=document.createElement('div');
   save.textContent=t.save;save.className='iqt-primary';save.disabled=true;status.setAttribute('role','status');status.textContent=t.rev+' '+revision;
   bar.className='iqt-actions iqt-persistence';bar.append(save,status);host.append(bar,editor);
   let imported=false,changeVersion=0,busy=false;
   this.studio=mountTacticsStudio(editor,{initialWorkspace:workspace,access,labels:t,
     authorize:async action=>{if(!alive())throw Error("TACTICS_SESSION_CHANGED");await this.repository.require(scope,action);if(!alive())throw Error("TACTICS_SESSION_CHANGED");},
     onDirty:({isImport=false}={})=>{imported||=isImport;changeVersion++;this.dirty=true;window.hasUnsavedChanges=true;status.textContent=t.dirty;save.disabled=busy;}
   });
   save.onclick=async()=>{
    if(!alive()||busy)return;busy=true;save.disabled=true;status.textContent=t.saving;
    const captured=changeVersion,studio=this.studio;
    try{
     const result=await this.repository.save(scope,studio.getWorkspace(),revision,{imported});
     if(!alive())return;revision=result.revision;
     if(captured===changeVersion){studio.markSaved();this.dirty=false;window.hasUnsavedChanges=false;imported=false;status.textContent=t.saved+' · '+t.rev+' '+revision;}
     else status.textContent=t.dirty;
    }catch(error){if(alive())status.textContent=error.message==='TACTICS_REVISION_CONFLICT'?t.conflict:t.failed;}
    finally{busy=false;if(alive())save.disabled=!this.dirty;}
   };
  }catch{if(alive())host.textContent=t.denied;}
 }
}
