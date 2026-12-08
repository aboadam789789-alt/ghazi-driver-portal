(() => {
  'use strict';
  const SUPABASE_URL = 'https://csogzlzqinczlxdotfmb.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_0xEG3oh5o_bPX3C42dBwcQ_Uk3-4SEt';
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const $ = id => document.getElementById(id);
  const roleAllowed = ['owner', 'system_admin', 'equipment_manager'];
  const PREVIEW_READ_ONLY = location.hostname.endsWith('.vercel.app') && !['ghazi-driver-portal.vercel.app','ghazi-driver-portal-aboadam789789-7874.vercel.app','ghazi-driver-portal-git-main-aboadam789789-7874.vercel.app'].includes(location.hostname);
  function assertWritable() { if (PREVIEW_READ_ONLY) throw new Error('وضع المعاينة للعرض فقط؛ لا يمكن تعديل بيانات قاعدة النظام من رابط Preview.'); }
  const state = { user: null, profile: null, equipment: [], projects: [], orders: [], plans: [], parts: [], movements: [], stockRows: [], expenses: [], operations: [] };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = value => Number(value || 0).toLocaleString('ar-EG', {maximumFractionDigits:2}) + ' ج.م';
  const qty = value => Number(value || 0).toLocaleString('ar-EG', {maximumFractionDigits:3});
  const date = value => value ? new Date(value).toLocaleDateString('ar-EG') : '—';
  const statusLabel = {draft:'مسودة',open:'مفتوح',in_progress:'قيد التنفيذ',waiting_parts:'بانتظار قطع غيار',completed:'مكتمل',cancelled:'ملغي'};
  const typeLabel = {corrective:'إصلاح عطل',preventive:'وقائية',inspection:'فحص',emergency:'طارئة'};
  function notify(id, text, error=false) { const el=$(id); el.textContent=text; el.classList.remove('hidden'); el.classList.toggle('error',error); }
  function hide(id) { $(id).classList.add('hidden'); }
  function options(rows, value, label, first) { return (first ? '<option value="">'+first+'</option>' : '') + rows.map(x=>'<option value="'+esc(x[value])+'">'+esc(label(x))+'</option>').join(''); }
  async function requireSession() {
    const {data:{session}} = await sb.auth.getSession();
    if (!session) return;
    state.user=session.user;
    const {data:profile,error}=await sb.from('profiles').select('full_name,role,is_active').eq('id',session.user.id).single();
    if(error) throw error;
    if(!profile?.is_active || !roleAllowed.includes(profile.role)) throw new Error('الحساب الحالي غير مصرح له بإدارة الصيانة.');
    state.profile=profile;
    $('maintenanceActions').classList.remove('hidden');
    $('loginPanel').classList.add('hidden');
    $('maintenanceApp').classList.remove('hidden');
    $('userName').textContent=profile.full_name || 'مستخدم النظام';
    if (PREVIEW_READ_ONLY) {
      notify('pageMsg','وضع المعاينة الآمن: عرض البيانات فقط. تم تعطيل إنشاء وتعديل أوامر الصيانة والخطط وقطع الغيار وحركات المخزون.',false);
      ['orderSave','planSave','partSave','movementSave'].forEach(id => $(id).disabled = true);
    }
    await refresh();
  }
  async function refresh() {
    $('refreshBtn').disabled=true;
    try {
      const [eq,pr,wo,pl,parts,mov,stockRows,expenses,operations] = await Promise.all([
        sb.from('equipment').select('id,name,equipment_code,status,is_active').eq('is_active',true).order('equipment_code'),
        sb.from('projects').select('id,name').eq('is_active',true).order('name'),
        sb.from('maintenance_work_orders').select('*').order('reported_at',{ascending:false}).limit(500),
        sb.from('maintenance_plans').select('*').order('next_service_date'),
        sb.from('equipment_parts').select('*').eq('is_active',true).order('part_name'),
        sb.from('maintenance_part_transactions').select('*').order('transaction_date',{ascending:false}).limit(2000),
        sb.from('equipment_part_stock').select('part_id,quantity_on_hand'),
        sb.from('equipment_expenses').select('id,equipment_id,project_id,expense_date,expense_type,amount,notes,receipt_reference').order('expense_date',{ascending:false}).limit(5000),
        sb.from('operation_logs').select('id,equipment_id,project_id,operation_date,operating_hours,notes,status,meter_reading_start,meter_reading_end').order('operation_date',{ascending:false}).limit(5000)
      ]);
      for (const r of [eq,pr,wo,pl,parts,mov,stockRows,expenses,operations]) if(r.error) throw r.error;
      Object.assign(state,{equipment:eq.data||[],projects:pr.data||[],orders:wo.data||[],plans:pl.data||[],parts:parts.data||[],movements:mov.data||[],stockRows:stockRows.data||[],expenses:expenses.data||[],operations:operations.data||[]});
      render();
    } catch(e) { notify('pageMsg','تعذر تحميل بيانات الصيانة: '+e.message,true); }
    finally { $('refreshBtn').disabled=false; }
  }
  function stockByPart() { return Object.fromEntries(state.stockRows.map(x=>[x.part_id,Number(x.quantity_on_hand||0)])); }
  function render() {
    const eqMap=Object.fromEntries(state.equipment.map(x=>[x.id,x]));
    const projectMap=Object.fromEntries(state.projects.map(x=>[x.id,x.name]));
    const stock=stockByPart();
    const expenseMap=Object.fromEntries(state.expenses.map(x=>[x.id,Number(x.amount||0)]));
    const open=state.orders.filter(x=>['open','in_progress','waiting_parts','draft'].includes(x.status));
    const due=state.plans.filter(x=>x.is_active && x.next_service_date && x.next_service_date <= new Date(Date.now()+30*86400000).toISOString().slice(0,10));
    const stopped=state.equipment.filter(x=>x.status==='maintenance'||x.status==='stopped');
    $('kpiEquipment').textContent=state.equipment.length;
    $('kpiOpen').textContent=open.length;
    $('kpiDue').textContent=due.length;
    $('kpiStopped').textContent=stopped.length;
    $('equipmentSelect').innerHTML=options(state.equipment,'id',x=>x.equipment_code+' — '+x.name,'اختر المعدة');
    $('planEquipment').innerHTML=options(state.equipment,'id',x=>x.equipment_code+' — '+x.name,'اختر المعدة');
    $('orderProject').innerHTML=options(state.projects,'id',x=>x.name,'بدون مشروع');
    $('partSelect').innerHTML=options(state.parts,'id',x=>x.part_code+' — '+x.part_name,'اختر الصنف');
    $('movementOrder').innerHTML=options(state.orders.filter(x=>!['completed','cancelled'].includes(x.status)),'id',x=>x.work_order_no+' — '+x.title,'بدون أمر صيانة');
    $('ordersRows').innerHTML=state.orders.length?state.orders.map(x=>'<tr><td>'+esc(x.work_order_no)+'</td><td>'+esc(eqMap[x.equipment_id]?.name||'—')+'</td><td>'+esc(x.title)+'</td><td>'+esc(typeLabel[x.maintenance_type]||x.maintenance_type)+'</td><td><span class="status '+esc(x.status)+'">'+esc(statusLabel[x.status]||x.status)+'</span></td><td>'+esc(date(x.reported_at))+'</td><td>'+money(x.maintenance_expense_id&&expenseMap[x.maintenance_expense_id]!==undefined?expenseMap[x.maintenance_expense_id]:Number(x.labor_cost||0)+Number(x.other_cost||0))+'</td><td><select data-status="'+esc(x.id)+'">'+[x.status,...({draft:['open','cancelled'],open:['in_progress','cancelled'],in_progress:['waiting_parts','completed','cancelled'],waiting_parts:['in_progress','cancelled']}[x.status]||[])].map(v=>'<option value="'+v+'" '+(x.status===v?'selected':'')+'>'+esc(statusLabel[v]||v)+'</option>').join('')+'</select></td></tr>').join(''):'<tr><td colspan="8" class="empty">لا توجد أوامر صيانة.</td></tr>';
    $('plansRows').innerHTML=state.plans.length?state.plans.map(x=>'<tr><td>'+esc(x.plan_name)+'</td><td>'+esc(eqMap[x.equipment_id]?.name||'—')+'</td><td>'+esc(x.interval_days?x.interval_days+' يوم':'—')+'</td><td>'+esc(x.interval_hours?qty(x.interval_hours)+' ساعة':'—')+'</td><td>'+esc(date(x.next_service_date))+'</td><td>'+esc(x.next_service_meter?qty(x.next_service_meter):'—')+'</td><td>'+(x.is_active?'نشطة':'متوقفة')+'</td></tr>').join(''):'<tr><td colspan="7" class="empty">لا توجد خطط صيانة وقائية.</td></tr>';
    $('partsRows').innerHTML=state.parts.length?state.parts.map(x=>'<tr><td>'+esc(x.part_code)+'</td><td>'+esc(x.part_name)+'</td><td>'+esc(x.category||'—')+'</td><td>'+qty(stock[x.id]||0)+' '+esc(x.unit)+'</td><td>'+qty(x.minimum_stock)+'</td><td>'+money(x.unit_cost)+'</td><td>'+(Number(stock[x.id]||0)<=Number(x.minimum_stock||0)?'<span class="low-stock">مخزون منخفض</span>':'متاح')+'</td></tr>').join(''):'<tr><td colspan="7" class="empty">لا توجد أصناف قطع غيار.</td></tr>';
    $('movementsRows').innerHTML=state.movements.slice(0,100).map(x=>'<tr><td>'+esc(date(x.transaction_date))+'</td><td>'+esc(state.parts.find(p=>p.id===x.part_id)?.part_name||'—')+'</td><td>'+esc({receipt:'استلام',issue:'صرف',adjustment_in:'تسوية إضافة',adjustment_out:'تسوية خصم',return:'مرتجع'}[x.transaction_type]||x.transaction_type)+'</td><td>'+qty(x.quantity)+'</td><td>'+money(x.unit_cost)+'</td><td>'+esc(x.reference_no||'—')+'</td></tr>').join('')||'<tr><td colspan="6" class="empty">لا توجد حركات مخزون.</td></tr>';
    $('overviewRows').innerHTML=state.orders.slice(0,8).map(x=>'<tr><td>'+esc(x.work_order_no)+'</td><td>'+esc(eqMap[x.equipment_id]?.name||'—')+'</td><td>'+esc(x.title)+'</td><td>'+esc(statusLabel[x.status]||x.status)+'</td><td>'+money(x.maintenance_expense_id&&expenseMap[x.maintenance_expense_id]!==undefined?expenseMap[x.maintenance_expense_id]:Number(x.labor_cost||0)+Number(x.other_cost||0))+'</td></tr>').join('')||'<tr><td colspan="5" class="empty">ابدأ بإنشاء أول أمر صيانة.</td></tr>';
    $('overviewPartsRows').innerHTML=state.parts.slice(0,8).map(x=>'<tr><td>'+esc(x.part_code)+'</td><td>'+esc(x.part_name)+'</td><td>'+qty(stock[x.id]||0)+'</td><td>'+qty(x.minimum_stock)+'</td></tr>').join('')||'<tr><td colspan="4" class="empty">لا توجد أصناف مسجلة.</td></tr>';
    $('partsSummary').textContent=state.parts.length+' صنف · '+state.movements.length+' حركة مخزون';
    $('ordersSummary').textContent=state.orders.length+' أمر صيانة';
    const selectedEquipment=$('historyEquipment').value;
    $('historyEquipment').innerHTML=options(state.equipment,'id',x=>x.equipment_code+' — '+x.name,'اختر المعدة');
    $('historyEquipment').value=state.equipment.some(x=>x.id===selectedEquipment)?selectedEquipment:(state.equipment[0]?.id||'');
    renderEquipmentHistory();
    renderEfficiencyReport();
  }
  function renderEfficiencyReport(){
    const equipmentMap=Object.fromEntries(state.equipment.map(x=>[x.id,x]));
    const projectMap=Object.fromEntries(state.projects.map(x=>[x.id,x.name]));
    const groups=new Map();
    const getGroup=(equipmentId,projectId)=>{
      const key=equipmentId+'|'+(projectId||'');
      if(!groups.has(key))groups.set(key,{equipmentId,projectId,equipment:equipmentMap[equipmentId]?.equipment_code+' — '+(equipmentMap[equipmentId]?.name||'معدة غير نشطة'),project:projectMap[projectId]||'بدون مشروع',hours:0,costs:0,downtime:0,operations:0,expenses:0,orders:0,missingDowntime:0});
      return groups.get(key);
    };
    state.operations.filter(x=>x.status==='approved').forEach(x=>{const g=getGroup(x.equipment_id,x.project_id);g.hours+=Number(x.operating_hours||0);g.operations++});
    state.expenses.forEach(x=>{const g=getGroup(x.equipment_id,x.project_id);g.costs+=Number(x.amount||0);g.expenses++});
    state.orders.forEach(x=>{const g=getGroup(x.equipment_id,x.project_id);g.orders++;if(x.status==='completed'){if(x.downtime_hours===null||x.downtime_hours===undefined)g.missingDowntime++;else g.downtime+=Number(x.downtime_hours||0)}});
    const rows=[...groups.values()].sort((a,b)=>{
      const ar=a.hours>0?a.costs/a.hours:-1,br=b.hours>0?b.costs/b.hours:-1;
      return br-ar||b.costs-a.costs||a.equipment.localeCompare(b.equipment,'ar');
    });
    $('efficiencyRows').innerHTML=rows.length?rows.map(x=>'<tr><td>'+esc(x.equipment)+'</td><td>'+esc(x.project)+'</td><td>'+qty(x.hours)+'</td><td>'+x.operations+'</td><td>'+money(x.costs)+'</td><td>'+(x.hours>0?money(x.costs/x.hours):'—')+'</td><td>'+qty(x.downtime)+' ساعة'+(x.missingDowntime?' · '+x.missingDowntime+' مكتمل بلا مدة مسجلة':'')+'</td><td>'+x.orders+'</td></tr>').join(''):'<tr><td colspan="8" class="empty">لا توجد بيانات تشغيل أو مصروفات للمقارنة.</td></tr>';
  }
  function renderEquipmentHistory(){
    const equipmentId=$('historyEquipment').value;
    if(!equipmentId){$('historyHours').textContent='—';$('historyCosts').textContent='—';$('historyOrders').textContent='—';$('historyOpen').textContent='—';$('historyRows').innerHTML='<tr><td colspan="7" class="empty">اختر معدة لعرض سجلها.</td></tr>';return;}
    const projectMap=Object.fromEntries(state.projects.map(x=>[x.id,x.name]));
    const operations=state.operations.filter(x=>x.equipment_id===equipmentId);
    const orders=state.orders.filter(x=>x.equipment_id===equipmentId);
    const expenses=state.expenses.filter(x=>x.equipment_id===equipmentId);
    const approvedHours=operations.filter(x=>x.status==='approved').reduce((sum,x)=>sum+Number(x.operating_hours||0),0);
    const totalCosts=expenses.reduce((sum,x)=>sum+Number(x.amount||0),0);
    const actualDowntime=orders.reduce((sum,x)=>sum+(Number.isFinite(Number(x.downtime_hours))&&x.downtime_hours!==null?Number(x.downtime_hours):0),0);
    $('historyHours').textContent=qty(approvedHours)+' ساعة';
    $('historyCosts').textContent=money(totalCosts);
    $('historyCostPerHour').textContent=approvedHours>0?money(totalCosts/approvedHours):'—';
    $('historyDowntime').textContent=qty(actualDowntime)+' ساعة';
    $('historyOrders').textContent=orders.length;
    $('historyOpen').textContent=orders.filter(x=>['draft','open','in_progress','waiting_parts'].includes(x.status)).length;
    const events=[
      ...operations.map(x=>({date:x.operation_date,type:'تشغيل',ref:x.id.slice(0,8),project:projectMap[x.project_id]||'—',details:(x.notes||'تسجيل تشغيل')+' · '+(x.status==='approved'?'معتمد':x.status==='rejected'?'مرفوض':'قيد المراجعة'),reading:(x.meter_reading_start??'—')+' ← '+(x.meter_reading_end??'—'),value:qty(x.operating_hours)+' ساعة',sort:x.operation_date})),
      ...orders.map(x=>({date:x.reported_at,type:'أمر صيانة',ref:x.work_order_no,project:projectMap[x.project_id]||'—',details:x.title+' · '+(statusLabel[x.status]||x.status),reading:x.meter_reading??'—',value:x.downtime_hours===null||x.downtime_hours===undefined?'توقف غير مسجل':qty(x.downtime_hours)+' ساعة توقف',sort:x.reported_at})),
      ...expenses.map(x=>({date:x.expense_date,type:x.expense_type==='maintenance'?'مصروف صيانة':'مصروف تشغيل',ref:x.receipt_reference||x.id.slice(0,8),project:projectMap[x.project_id]||'—',details:x.notes||'مصروف مسجل',reading:'—',value:money(x.amount),sort:x.expense_date}))
    ].sort((a,b)=>new Date(b.sort||0)-new Date(a.sort||0));
    $('historyRows').innerHTML=events.map(x=>'<tr><td>'+esc(date(x.date))+'</td><td>'+esc(x.type)+'</td><td>'+esc(x.ref)+'</td><td>'+esc(x.project)+'</td><td>'+esc(x.details)+'</td><td>'+esc(x.reading)+'</td><td>'+esc(x.value)+'</td></tr>').join('')||'<tr><td colspan="7" class="empty">لا توجد سجلات لهذه المعدة.</td></tr>';
  }
  async function createOrder(e) {
    e.preventDefault(); const btn=$('orderSave'); btn.disabled=true;
    try {
      assertWritable();
      const payload={work_order_no:$('orderNo').value.trim(),equipment_id:$('equipmentSelect').value,project_id:$('orderProject').value||null,title:$('orderTitle').value.trim(),description:$('orderDescription').value.trim()||null,maintenance_type:$('orderType').value,priority:$('orderPriority').value,status:'open',meter_reading:$('orderMeter').value?Number($('orderMeter').value):null,labor_cost:Number($('orderLaborCost').value||0),other_cost:Number($('orderOtherCost').value||0),created_by:state.user.id};
      if(!payload.equipment_id) throw new Error('اختر المعدة.');
      const {error}=await sb.from('maintenance_work_orders').insert(payload); if(error) throw error;
      notify('orderMsg','تم إنشاء أمر الصيانة بنجاح.'); $('orderForm').reset(); $('orderNo').value=nextOrderNo(); await refresh();
    } catch(e2){notify('orderMsg',e2.message,true)} finally{btn.disabled=false}
  }
  function nextOrderNo(){return 'MNT-'+new Date().toISOString().slice(0,10).replaceAll('-','')+'-'+String(state.orders.length+1).padStart(3,'0');}
  async function createPlan(e){
    e.preventDefault(); const btn=$('planSave');btn.disabled=true;
    try{
      assertWritable();
      const payload={plan_name:$('planName').value.trim(),equipment_id:$('planEquipment').value,interval_days:$('planDays').value?Number($('planDays').value):null,interval_hours:$('planHours').value?Number($('planHours').value):null,last_service_date:$('planLastDate').value||null,next_service_date:$('planNextDate').value||null,last_service_meter:$('planLastMeter').value?Number($('planLastMeter').value):null,next_service_meter:$('planNextMeter').value?Number($('planNextMeter').value):null,notes:$('planNotes').value.trim()||null,created_by:state.user.id};
      if(!payload.equipment_id) throw new Error('اختر المعدة.');
      if(!payload.interval_days&&!payload.interval_hours) throw new Error('حدد فترة بالأيام أو ساعات التشغيل.');
      const {error}=await sb.from('maintenance_plans').insert(payload);if(error)throw error;
      notify('planMsg','تم حفظ خطة الصيانة.');$('planForm').reset();await refresh();
    }catch(e2){notify('planMsg',e2.message,true)}finally{btn.disabled=false}
  }
  async function createPart(e){
    e.preventDefault();const btn=$('partSave');btn.disabled=true;
    try{
      assertWritable();
      const payload={part_code:$('partCode').value.trim(),part_name:$('partName').value.trim(),category:$('partCategory').value.trim()||null,unit:$('partUnit').value.trim()||'قطعة',minimum_stock:Number($('partMinimum').value||0),unit_cost:Number($('partCost').value||0),notes:$('partNotes').value.trim()||null,created_by:state.user.id};
      const {error}=await sb.from('equipment_parts').insert(payload);if(error)throw error;
      notify('partMsg','تمت إضافة الصنف. سجّل رصيدًا افتتاحيًا من نموذج حركة المخزون.');$('partForm').reset();await refresh();
    }catch(e2){notify('partMsg',e2.message,true)}finally{btn.disabled=false}
  }
  async function createMovement(e){
    e.preventDefault();const btn=$('movementSave');btn.disabled=true;
    try{
      assertWritable();
      const {error}=await sb.rpc('record_maintenance_part_transaction',{p_part_id:$('partSelect').value,p_work_order_id:$('movementOrder').value||null,p_transaction_type:$('movementType').value,p_quantity:Number($('movementQty').value),p_unit_cost:Number($('movementCost').value||0),p_reference_no:$('movementRef').value.trim()||null,p_notes:$('movementNotes').value.trim()||null});
      if(error)throw error;
      notify('movementMsg','تم تسجيل حركة المخزون وتحديث الرصيد.');$('movementForm').reset();await refresh();
    }catch(e2){notify('movementMsg',e2.message,true)}finally{btn.disabled=false}
  }
  async function updateStatus(id,status){
    if (PREVIEW_READ_ONLY) { notify('pageMsg','وضع المعاينة للعرض فقط؛ تغيير الحالات متاح في بيئة الاختبار أو الإنتاج المصرح بها.',true); await refresh(); return; }
    const order=state.orders.find(x=>x.id===id);if(!order)return;
    if(status==='completed'&&!confirm('تأكيد إغلاق أمر الصيانة كمكتمل؟')){await refresh();return}
    if(status==='cancelled'&&!confirm('تأكيد إلغاء أمر الصيانة؟')){await refresh();return}
    const patch={status,updated_by:state.user.id,updated_at:new Date().toISOString()};
    if(status==='in_progress'&&!order.started_at)patch.started_at=new Date().toISOString();
    if(status==='completed'){
      const downtimeInput=window.prompt('أدخل ساعات التوقف الفعلية للمعدة قبل إغلاق الأمر (يمكن إدخال 0):');
      if(downtimeInput===null){await refresh();return}
      const downtimeHours=Number(downtimeInput.trim());
      if(downtimeInput.trim()===''||!Number.isFinite(downtimeHours)||downtimeHours<0){notify('pageMsg','أدخل مدة توقف فعلية صحيحة بالساعات، أو ألغِ الإغلاق.');await refresh();return}
      patch.downtime_hours=downtimeHours;
      patch.completed_at=new Date().toISOString();if(!order.started_at)patch.started_at=new Date().toISOString()
    }
    const {error}=await sb.from('maintenance_work_orders').update(patch).eq('id',id);
    if(error){notify('pageMsg','تعذر تغيير الحالة: '+error.message,true);await refresh();return}
    notify('pageMsg','تم تحديث حالة أمر الصيانة.');await refresh();
  }
  function switchTab(tab){
    document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
    document.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==tab);
  }
  $('loginBtn').addEventListener('click',async()=>{
    $('loginBtn').disabled=true;
    try{const {error}=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error)throw error;await requireSession()}
    catch(e){notify('loginMsg',e.message,true)}finally{$('loginBtn').disabled=false}
  });
  $('password').addEventListener('keydown',e=>{if(e.key==='Enter')$('loginBtn').click()});
  $('logoutBtn').addEventListener('click',async()=>{await sb.auth.signOut();location.reload()});
  $('refreshBtn').addEventListener('click',refresh);
  $('orderForm').addEventListener('submit',createOrder);
  $('planForm').addEventListener('submit',createPlan);
  $('partForm').addEventListener('submit',createPart);
  $('movementForm').addEventListener('submit',createMovement);
  $('ordersRows').addEventListener('change',e=>{const s=e.target.closest('select[data-status]');if(s)updateStatus(s.dataset.status,s.value)});
  $('historyEquipment').addEventListener('change',renderEquipmentHistory);
  document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>switchTab(b.dataset.tab)));
  $('orderNo').value=nextOrderNo();
  requireSession().catch(e=>{notify('loginMsg',e.message||'تعذر التحقق من الصلاحيات',true);sb.auth.signOut()});
})();