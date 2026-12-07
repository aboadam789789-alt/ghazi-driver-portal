(() => {
'use strict';
const SUPABASE_URL='https://csogzlzqinczlxdotfmb.supabase.co';
const SUPABASE_KEY='sb_publishable_0xEG3oh5o_bPX3C42dBwcQ_Uk3-4SEt';
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
const $=id=>document.getElementById(id);
const allowedRoles=['owner','system_admin','equipment_manager'];
const PREVIEW_READ_ONLY=location.hostname.endsWith('.vercel.app')&&!['ghazi-driver-portal.vercel.app','ghazi-driver-portal-aboadam789789-7874.vercel.app','ghazi-driver-portal-git-main-aboadam789789-7874.vercel.app'].includes(location.hostname);
const state={user:null,profile:null,projects:[],phases:[],tasks:[],updates:[],actions:[]};
const projectStatus={active:'نشط',paused:'متوقف مؤقتًا',completed:'مكتمل'};
const taskStatus={pending:'لم تبدأ',in_progress:'قيد التنفيذ',blocked:'متعطلة',completed:'مكتملة'};
const phaseStatus={pending:'لم تبدأ',in_progress:'قيد التنفيذ',blocked:'متعطلة',completed:'مكتملة'};
const actionStatus={open:'مفتوح',in_progress:'قيد المعالجة',waiting:'بانتظار قرار',closed:'مغلق'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>v?new Date(v+'T00:00:00').toLocaleDateString('ar-EG'):'—';
const today=()=>new Date().toISOString().slice(0,10);
function notify(id,message,error=false){const el=$(id);el.textContent=message;el.classList.remove('hidden');el.classList.toggle('error',error)}
function assertWritable(){if(PREVIEW_READ_ONLY)throw new Error('نسخة المعاينة للعرض فقط؛ لا يمكن تعديل قاعدة بيانات النظام.')}
function options(rows,value,label,empty){return '<option value="">'+empty+'</option>'+rows.map(x=>'<option value="'+esc(x[value])+'">'+esc(label(x))+'</option>').join('')}
async function verifySession(){
 const {data:{session}}=await sb.auth.getSession();if(!session)return;
 state.user=session.user;
 const {data:profile,error}=await sb.from('profiles').select('full_name,role,is_active').eq('id',session.user.id).single();
 if(error)throw error;
 if(!profile?.is_active||!allowedRoles.includes(profile.role))throw new Error('الحساب الحالي غير مصرح له بإدارة المشروعات.');
 state.profile=profile;$('loginPanel').classList.add('hidden');$('projectApp').classList.remove('hidden');$('userName').textContent=profile.full_name||'مستخدم النظام';
 if(PREVIEW_READ_ONLY){notify('pageMsg','وضع المعاينة الآمن: عرض فقط. الإضافة والتعديل والاعتماد معطلة لحماية قاعدة النظام.',false);['projectSave','phaseSave','taskSave','progressSave','actionSave'].forEach(id=>$(id).disabled=true)}
 await refresh();
}
async function refresh(){
 $('refreshBtn').disabled=true;
 try{
  const [p,ph,t,u,a]=await Promise.all([
   sb.from('projects').select('*').order('created_at',{ascending:false}),
   sb.from('project_phases').select('*').order('phase_order'),
   sb.from('project_tasks').select('*').order('task_order'),
   sb.from('project_task_progress_updates').select('*').order('created_at',{ascending:false}).limit(500),
   sb.from('project_action_items').select('*').order('created_at',{ascending:false}).limit(500)
  ]);
  for(const r of [p,ph,t,u,a])if(r.error)throw r.error;
  Object.assign(state,{projects:p.data||[],phases:ph.data||[],tasks:t.data||[],updates:u.data||[],actions:a.data||[]});
  render();
 }catch(e){notify('pageMsg','تعذر تحميل بيانات المشروعات: '+e.message,true)}
 finally{$('refreshBtn').disabled=false}
}
function phaseProgress(phaseId){
 const rows=state.tasks.filter(t=>t.phase_id===phaseId);
 if(!rows.length)return 0;
 const total=rows.reduce((s,t)=>s+Number(t.weight_percent||0),0);
 const weighted=rows.reduce((s,t)=>s+Number(t.progress_percent||0)*Number(t.weight_percent||0),0);
 return Math.round((total>0?weighted/total:rows.reduce((s,t)=>s+Number(t.progress_percent||0),0)/rows.length)*10)/10;
}
function progress(projectId){
 const rows=state.tasks.filter(t=>t.project_id===projectId);
 if(!rows.length)return 0;
 const total=rows.reduce((s,t)=>s+Number(t.weight_percent||0),0);
 const weighted=rows.reduce((s,t)=>s+Number(t.progress_percent||0)*Number(t.weight_percent||0),0);
 return Math.round((total>0?weighted/total:rows.reduce((s,t)=>s+Number(t.progress_percent||0),0)/rows.length)*10)/10;
}
function render(){
 const projects=state.projects, phases=state.phases,tasks=state.tasks,updates=state.updates,actions=state.actions;
 const pm=Object.fromEntries(projects.map(x=>[x.id,x.name])),phm=Object.fromEntries(phases.map(x=>[x.id,x.title]));
 const active=projects.filter(p=>p.is_active&&p.status==='active');
 const avg=active.length?active.reduce((s,p)=>s+progress(p.id),0)/active.length:0;
 const overdue=tasks.filter(t=>t.planned_end_date&&t.planned_end_date<today()&&Number(t.progress_percent)<100&&t.status!=='completed').length;
 const pending=updates.filter(u=>u.status==='pending');
 $('kpiProjects').textContent=active.length;$('kpiProgress').textContent=avg.toFixed(1)+'%';$('kpiOverdue').textContent=overdue;$('kpiReviews').textContent=pending.length;
 const projectOptions=options(projects.filter(p=>p.is_active),'id',p=>p.project_code?p.project_code+' — '+p.name:p.name,'اختر المشروع');
 ['phaseProject','taskProject','progressProject','actionProject'].forEach(id=>$(id).innerHTML=projectOptions);
 $('overviewFilter').dispatchEvent(new Event('change'));
 $('projectsRows').innerHTML=projects.map(p=>'<tr><td>'+esc(p.project_code||'—')+'</td><td>'+esc(p.name)+'</td><td>'+esc(p.client_name||'—')+'</td><td>'+esc(p.manager_name||'—')+'</td><td>'+date(p.start_date)+'</td><td>'+date(p.end_date)+'</td><td><span class="status '+esc(p.status)+'">'+esc(projectStatus[p.status]||p.status)+'</span>'+(p.is_active?'':' · مؤرشف')+'</td><td><select data-project-status="'+esc(p.id)+'">'+['active','paused','completed'].map(v=>'<option value="'+v+'" '+(p.status===v?'selected':'')+'>'+esc(projectStatus[v])+'</option>').join('')+'</select></td></tr>').join('')||'<tr><td colspan="8" class="empty">لا توجد مشروعات مسجلة.</td></tr>';
 $('phasesRows').innerHTML=phases.map(ph=>{const pct=phaseProgress(ph.id);return '<tr><td>'+esc(pm[ph.project_id]||'—')+'</td><td>'+esc(ph.title)+'</td><td>'+Number(ph.weight_percent||0).toLocaleString('ar-EG')+'%</td><td>'+pct.toFixed(1)+'%</td><td><span class="status '+esc(ph.status)+'">'+esc(phaseStatus[ph.status]||ph.status)+'</span></td><td>'+date(ph.planned_end_date)+'</td></tr>'}).join('')||'<tr><td colspan="6" class="empty">لا توجد مراحل مسجلة.</td></tr>';
 $('tasksRows').innerHTML=tasks.map(t=>'<tr><td>'+esc(pm[t.project_id]||'—')+'</td><td>'+esc(phm[t.phase_id]||'—')+'</td><td>'+esc(t.title)+'</td><td>'+esc(t.responsible_name||'—')+'</td><td>'+Number(t.weight_percent||0).toLocaleString('ar-EG')+'%</td><td>'+Number(t.progress_percent||0).toLocaleString('ar-EG')+'%</td><td><span class="status '+esc(t.status)+'">'+esc(taskStatus[t.status]||t.status)+'</span></td><td>'+date(t.planned_end_date)+'</td></tr>').join('')||'<tr><td colspan="8" class="empty">لم تتم إضافة مهام بعد.</td></tr>';
 $('overviewTasks').innerHTML=tasks.slice(0,10).map(t=>'<tr><td>'+esc(pm[t.project_id]||'—')+'</td><td>'+esc(t.title)+'</td><td>'+esc(t.responsible_name||'—')+'</td><td>'+Number(t.progress_percent||0).toLocaleString('ar-EG')+'%</td><td>'+esc(taskStatus[t.status]||t.status)+'</td><td>'+date(t.planned_end_date)+'</td></tr>').join('')||'<tr><td colspan="6" class="empty">لا توجد مهام مسجلة.</td></tr>';
 $('reviewsRows').innerHTML=pending.map(u=>{const t=tasks.find(x=>x.id===u.task_id);return '<tr><td>'+esc(pm[u.project_id]||'—')+'</td><td>'+esc(t?.title||'—')+'</td><td>'+Number(u.progress_percent).toLocaleString('ar-EG')+'%</td><td>'+esc(u.notes)+'</td><td>'+date(u.created_at?.slice(0,10))+'</td><td><div class="row-actions"><button data-review="approve" data-id="'+esc(u.id)+'">اعتماد</button><button class="danger" data-review="reject" data-id="'+esc(u.id)+'">رفض</button></div></td></tr>'}).join('')||'<tr><td colspan="6" class="empty">لا توجد تحديثات معلقة.</td></tr>';
 $('actionsRows').innerHTML=actions.map(a=>'<tr><td>'+esc(pm[a.project_id]||'—')+'</td><td>'+ (a.item_type==='issue'?'معوق':'قرار')+'</td><td>'+esc(a.title)+(a.description?'<div class="hint">'+esc(a.description)+'</div>':'')+'</td><td><span class="status '+esc(a.priority)+'">'+({low:'منخفضة',medium:'متوسطة',high:'عالية',critical:'حرجة'}[a.priority]||a.priority)+'</span></td><td>—</td><td>'+date(a.due_date)+'</td><td><select data-action-status="'+esc(a.id)+'">'+['open','in_progress','waiting','closed'].map(v=>'<option value="'+v+'" '+(a.status===v?'selected':'')+'>'+esc(actionStatus[v])+'</option>').join('')+'</select></td></tr>').join('')||'<tr><td colspan="7" class="empty">لا توجد معوقات أو قرارات مسجلة.</td></tr>';
 updateTaskSelectors();
}
function renderCards(){
 const includeAll=$('overviewFilter').value==='all';
 const rows=state.projects.filter(p=>includeAll||p.is_active&&p.status==='active');
 $('projectCards').innerHTML=rows.map(p=>{const pct=progress(p.id);const count=state.tasks.filter(t=>t.project_id===p.id).length;const open=state.actions.filter(a=>a.project_id===p.id&&a.status!=='closed').length;return '<article class="project-card"><h4>'+esc(p.name)+'</h4><div class="project-meta">'+esc(p.project_code||'بدون كود')+' · '+esc(p.client_name||'العميل غير محدد')+'<br>مدير المشروع: '+esc(p.manager_name||'غير محدد')+'<br>المهام: '+count+' · معوقات/قرارات مفتوحة: '+open+'</div><div class="progress-track"><div class="progress-fill" style="width:'+Math.max(0,Math.min(100,pct))+'%"></div></div><div class="progress-caption"><span>الإنجاز الفعلي</span><b>'+pct.toFixed(1)+'%</b></div><div class="project-meta">التسليم المخطط: '+date(p.end_date)+'</div></article>'}).join('')||'<div class="empty">لا توجد مشروعات في هذا العرض.</div>';
}
function updateTaskSelectors(){
 const projectId=$('taskProject').value||$('progressProject').value;
 $('taskPhase').innerHTML=options(state.phases.filter(p=>p.project_id===$('taskProject').value),'id',p=>p.title,'بدون مرحلة');
 $('progressTask').innerHTML=options(state.tasks.filter(t=>t.project_id===$('progressProject').value),'id',t=>t.title,'اختر المهمة');
}
async function createProject(e){
 e.preventDefault();const btn=$('projectSave');btn.disabled=true;
 try{assertWritable();const payload={name:$('projectName').value.trim(),project_code:$('projectCode').value.trim()||null,client_name:$('projectClient').value.trim()||null,location:$('projectLocation').value.trim()||null,manager_name:$('projectManager').value.trim()||null,status:$('projectStatus').value,start_date:$('projectStart').value||null,end_date:$('projectEnd').value||null,is_active:true};
 if(payload.start_date&&payload.end_date&&payload.end_date<payload.start_date)throw new Error('تاريخ التسليم يجب أن يكون بعد تاريخ البداية.');
 const {error}=await sb.from('projects').insert(payload);if(error)throw error;notify('projectMsg','تم إنشاء المشروع.');$('projectForm').reset();await refresh();
 }catch(err){notify('projectMsg',err.message,true)}finally{btn.disabled=false}
}
async function createPhase(e){
 e.preventDefault();const btn=$('phaseSave');btn.disabled=true;
 try{assertWritable();const projectId=$('phaseProject').value;if(!projectId)throw new Error('اختر المشروع.');
 const order=state.phases.filter(p=>p.project_id===projectId).reduce((m,p)=>Math.max(m,Number(p.phase_order)||0),0)+1;
 const payload={project_id:projectId,title:$('phaseTitle').value.trim(),description:$('phaseDescription').value.trim()||null,phase_order:order,weight_percent:Number($('phaseWeight').value||0),planned_start_date:$('phaseStart').value||null,planned_end_date:$('phaseEnd').value||null,status:$('phaseStatus').value,created_by:state.user.id};
 if(payload.planned_start_date&&payload.planned_end_date&&payload.planned_end_date<payload.planned_start_date)throw new Error('تاريخ نهاية المرحلة غير صحيح.');
 const {error}=await sb.from('project_phases').insert(payload);if(error)throw error;notify('phaseMsg','تمت إضافة المرحلة.');$('phaseForm').reset();await refresh();
 }catch(err){notify('phaseMsg',err.message,true)}finally{btn.disabled=false}
}
async function createTask(e){
 e.preventDefault();const btn=$('taskSave');btn.disabled=true;
 try{assertWritable();const projectId=$('taskProject').value;if(!projectId)throw new Error('اختر المشروع.');
 const phaseId=$('taskPhase').value||null;if(phaseId&&!state.phases.some(p=>p.id===phaseId&&p.project_id===projectId))throw new Error('المرحلة لا تتبع المشروع المختار.');
 const order=state.tasks.filter(t=>t.project_id===projectId).reduce((m,t)=>Math.max(m,Number(t.task_order)||0),0)+1;
 const payload={project_id:projectId,phase_id:phaseId,title:$('taskTitle').value.trim(),description:$('taskDescription').value.trim()||null,responsible_name:$('taskResponsible').value.trim()||null,task_order:order,weight_percent:Number($('taskWeight').value||0),planned_start_date:$('taskStart').value||null,planned_end_date:$('taskEnd').value||null,created_by:state.user.id};
 if(payload.planned_start_date&&payload.planned_end_date&&payload.planned_end_date<payload.planned_start_date)throw new Error('تاريخ نهاية المهمة غير صحيح.');
 const {error}=await sb.from('project_tasks').insert(payload);if(error)throw error;notify('taskMsg','تمت إضافة المهمة.');$('taskForm').reset();await refresh();
 }catch(err){notify('taskMsg',err.message,true)}finally{btn.disabled=false}
}
async function submitProgress(e){
 e.preventDefault();const btn=$('progressSave');btn.disabled=true;
 try{assertWritable();const projectId=$('progressProject').value,taskId=$('progressTask').value,pct=Number($('progressPercent').value);
 const task=state.tasks.find(t=>t.id===taskId&&t.project_id===projectId);if(!task)throw new Error('اختر مهمة تابعة للمشروع.');
 if(!Number.isFinite(pct)||pct<0||pct>100)throw new Error('نسبة الإنجاز يجب أن تكون من 0 إلى 100.');
 if(pct<Number(task.progress_percent||0))throw new Error('التحديث الجديد أقل من آخر نسبة معتمدة. استخدم مراجعة إدارية لتصحيح النسبة بدل خفضها مباشرة.');
 const payload={project_id:projectId,task_id:taskId,progress_percent:pct,notes:$('progressNotes').value.trim(),status:'pending',submitted_by:state.user.id};
 const {error}=await sb.from('project_task_progress_updates').insert(payload);if(error)throw error;notify('progressMsg','تم إرسال التحديث للمراجعة. لم تتغير نسبة الإنجاز حتى الاعتماد.');$('progressForm').reset();await refresh();
 }catch(err){notify('progressMsg',err.message,true)}finally{btn.disabled=false}
}
async function reviewProgress(id,approve){
 try{assertWritable();const update=state.updates.find(u=>u.id===id&&u.status==='pending');if(!update)return;
 let reason=null;if(!approve){reason=prompt('اكتب سبب رفض تحديث الإنجاز:');if(reason===null)return;if(!reason.trim())throw new Error('سبب الرفض مطلوب.')}
 if(!confirm(approve?'تأكيد اعتماد نسبة الإنجاز؟':'تأكيد رفض تحديث الإنجاز؟'))return;
 const patch={status:approve?'approved':'rejected',reviewed_by:state.user.id,reviewed_at:new Date().toISOString(),rejection_reason:reason};
 const {error}=await sb.from('project_task_progress_updates').update(patch).eq('id',id).eq('status','pending');if(error)throw error;
 notify('pageMsg',approve?'تم اعتماد التحديث وتحديث إنجاز المهمة.':'تم رفض التحديث وحفظ السبب.');await refresh();
 }catch(err){notify('pageMsg',err.message,true)}
}
async function createAction(e){
 e.preventDefault();const btn=$('actionSave');btn.disabled=true;
 try{assertWritable();const payload={project_id:$('actionProject').value,item_type:$('actionType').value,title:$('actionTitle').value.trim(),description:$('actionDescription').value.trim()||null,priority:$('actionPriority').value,status:$('actionStatus').value,due_date:$('actionDue').value||null,created_by:state.user.id};
 if(!payload.project_id)throw new Error('اختر المشروع.');
 const {error}=await sb.from('project_action_items').insert(payload);if(error)throw error;notify('actionMsg','تم تسجيل المعوق / القرار.');$('actionForm').reset();await refresh();
 }catch(err){notify('actionMsg',err.message,true)}finally{btn.disabled=false}
}
async function updateProjectStatus(id,status){
 try{assertWritable();const {error}=await sb.from('projects').update({status}).eq('id',id);if(error)throw error;notify('pageMsg','تم تحديث حالة المشروع.');await refresh()}catch(err){notify('pageMsg',err.message,true);await refresh()}
}
async function updateActionStatus(id,status){
 try{assertWritable();const patch={status,updated_at:new Date().toISOString()};if(status==='closed')patch.closed_at=new Date().toISOString();else patch.closed_at=null;
 const {error}=await sb.from('project_action_items').update(patch).eq('id',id);if(error)throw error;notify('pageMsg','تم تحديث حالة المعوق / القرار.');await refresh()
 }catch(err){notify('pageMsg',err.message,true);await refresh()}
}
function switchTab(tab){document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));document.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==tab)}
$('loginBtn').addEventListener('click',async()=>{const b=$('loginBtn');b.disabled=true;try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await verifySession()}catch(err){notify('loginMsg',err.message,true)}finally{b.disabled=false}});
$('password').addEventListener('keydown',e=>{if(e.key==='Enter')$('loginBtn').click()});
$('logoutBtn').addEventListener('click',async()=>{await sb.auth.signOut();location.reload()});
$('refreshBtn').addEventListener('click',refresh);
$('projectForm').addEventListener('submit',createProject);$('phaseForm').addEventListener('submit',createPhase);$('taskForm').addEventListener('submit',createTask);$('progressForm').addEventListener('submit',submitProgress);$('actionForm').addEventListener('submit',createAction);
$('overviewFilter').addEventListener('change',renderCards);$('taskProject').addEventListener('change',updateTaskSelectors);$('progressProject').addEventListener('change',updateTaskSelectors);
$('projectsRows').addEventListener('change',e=>{const s=e.target.closest('select[data-project-status]');if(s)updateProjectStatus(s.dataset.projectStatus,s.value)});
$('actionsRows').addEventListener('change',e=>{const s=e.target.closest('select[data-action-status]');if(s)updateActionStatus(s.dataset.actionStatus,s.value)});
$('reviewsRows').addEventListener('click',e=>{const b=e.target.closest('button[data-review]');if(b)reviewProgress(b.dataset.id,b.dataset.review==='approve')});
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));
verifySession().catch(err=>{notify('loginMsg',err.message||'تعذر التحقق من الصلاحيات',true);sb.auth.signOut()});
})();