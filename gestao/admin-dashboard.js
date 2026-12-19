const adminDashboardCurrency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function adminDashboardValue(id, value) {
  const element = document.getElementById(id);
  if (element) element.textContent = value;
}

function adminDashboardDate(value) {
  if (!value) return 'Data não informada';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('pt-BR');
}

function adminDashboardAddAlert(parent, title, detail, count, tone = '') {
  const row = document.createElement('div');
  row.className = 'admin-dashboard-alert';
  const copy = document.createElement('div');
  copy.className = 'admin-dashboard-alert-copy';
  const heading = document.createElement('strong');
  heading.textContent = title;
  const description = document.createElement('small');
  description.textContent = detail;
  const badge = document.createElement('span');
  badge.className = `admin-dashboard-count ${tone}`.trim();
  badge.textContent = String(count);
  copy.append(heading, description);
  row.append(copy, badge);
  parent.append(row);
}

function renderAdminDashboard() {
  const root = document.getElementById('adminDashboard');
  if (!root || typeof db !== 'object') return;

  const monthInput = document.getElementById('adminDashboardMonth');
  const currentMonth = String(isoToday || new Date().toISOString().slice(0, 10)).slice(0, 7);
  if (monthInput && !monthInput.value) monthInput.value = currentMonth;
  const month = monthInput?.value || currentMonth;
  const monthDate = new Date(`${month}-01T12:00:00`);
  const monthLabel = monthDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  const receipts = Array.isArray(db.receipts) ? db.receipts : [];
  const monthReceipts = receipts.filter((item) => String(item.date || '').slice(0, 7) === month);
  const confirmed = receipts.filter((item) => item.status === 'Confirmado');
  const confirmedThisMonth = monthReceipts.filter((item) => item.status === 'Confirmado');
  const receivedThisMonth = confirmedThisMonth
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const awaiting = monthReceipts.filter((item) => item.status === 'Aguardando conferência');
  const reviewTotal = awaiting.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

  const plans = Array.isArray(db.receipt?.paymentSchedule) ? db.receipt.paymentSchedule : [];
  const receivable = plans.reduce((sum, plan) => {
    const paid = confirmed.filter((item) => item.planId === plan.id)
      .reduce((total, item) => total + (Number(item.amount) || 0), 0);
    return sum + Math.max(0, (Number(plan.amount) || 0) - paid);
  }, 0);
  const openPlans = plans.filter((plan) => {
    const paid = confirmed.filter((item) => item.planId === plan.id)
      .reduce((total, item) => total + (Number(item.amount) || 0), 0);
    return paid < (Number(plan.amount) || 0);
  }).length;

  const fixedCosts = db.fixedCosts?.[month] || {};
  const fixedCostKeys = ['das', 'internet', 'maintenance', 'marketing', 'other'];
  const fixedCostTotal = fixedCostKeys.reduce((sum, key) => sum + (Number(fixedCosts[key]) || 0), 0);

  const monthProjects = (Array.isArray(db.savedQuotes) ? db.savedQuotes : [])
    .filter((saved) => db.financeRecords?.[saved.id]?.month === month)
    .map((saved) => financeCalc(saved))
    .filter((result) => result.complete && result.status !== 'Perdido');
  const estimatedProfit = monthProjects.reduce((sum, result) => sum + (Number(result.net) || 0), 0);

  adminDashboardValue('dashboardReceived', adminDashboardCurrency.format(receivedThisMonth));
  adminDashboardValue('dashboardReceivedNote', `${confirmedThisMonth.length} pagamento(s) confirmado(s) em ${monthLabel}`);
  adminDashboardValue('dashboardReceivable', adminDashboardCurrency.format(receivable));
  adminDashboardValue('dashboardReceivableNote', `${openPlans} parcela(s) em aberto no cronograma · todos os períodos`);
  adminDashboardValue('dashboardFixedCosts', adminDashboardCurrency.format(fixedCostTotal));
  adminDashboardValue('dashboardFixedCostsNote', 'Lançamentos fixos do mês selecionado');
  adminDashboardValue('dashboardEstimatedProfit', monthProjects.length ? adminDashboardCurrency.format(estimatedProfit) : 'Pendente');
  adminDashboardValue('dashboardEstimatedProfitNote', monthProjects.length
    ? `Baseado em ${monthProjects.length} projeto(s) com custos completos neste mês`
    : 'Complete os dados financeiros dos projetos para calcular');

  const openExecutions = (Array.isArray(db.savedExecutions) ? db.savedExecutions : [])
    .filter((item) => !['Concluída', 'Concluída com pendências'].includes(item.status)).length;
  const badge = document.getElementById('supportOpenBadge');
  const openSupport = Number.parseInt(badge?.textContent || '0', 10) || 0;
  const alerts = document.getElementById('adminDashboardAlerts');
  if (alerts) {
    alerts.replaceChildren();
    adminDashboardAddAlert(alerts, 'Comprovantes para conferir', `${adminDashboardCurrency.format(reviewTotal)} aguardando validação em ${monthLabel}`, awaiting.length, 'warning');
    adminDashboardAddAlert(alerts, 'Solicitações de suporte em aberto', 'Chamados aguardando atendimento da equipe', openSupport, 'blue');
    adminDashboardAddAlert(alerts, 'Ordens de serviço em andamento', 'Execuções que ainda não foram concluídas', openExecutions, 'green');
  }

  const movementHost = document.getElementById('adminDashboardMovements');
  if (movementHost) {
    movementHost.replaceChildren();
    const rows = monthReceipts.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 5);
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.className = 'admin-dashboard-empty';
      empty.textContent = `Nenhum pagamento registrado em ${monthLabel}.`;
      movementHost.append(empty);
    } else {
      const table = document.createElement('table');
      table.className = 'admin-dashboard-table';
      table.innerHTML = '<thead><tr><th>Data</th><th>Cliente / recibo</th><th>Status</th><th>Valor</th></tr></thead>';
      const body = document.createElement('tbody');
      rows.forEach((item) => {
        const row = document.createElement('tr');
        const date = document.createElement('td');
        date.textContent = adminDashboardDate(item.date);
        const description = document.createElement('td');
        const name = document.createElement('strong');
        name.textContent = item.client || 'Cliente';
        const reference = document.createElement('small');
        reference.textContent = item.number || item.quoteId || 'Pagamento';
        description.append(name, reference);
        const status = document.createElement('td');
        status.textContent = item.status || 'Aguardando conferência';
        status.className = item.status === 'Confirmado' ? 'admin-dashboard-status confirmed' : 'admin-dashboard-status pending';
        const amount = document.createElement('td');
        amount.className = 'admin-dashboard-amount';
        amount.textContent = adminDashboardCurrency.format(Number(item.amount) || 0);
        row.append(date, description, status, amount);
        body.append(row);
      });
      table.append(body);
      movementHost.append(table);
    }
  }
}

document.getElementById('refreshAdminDashboard')?.addEventListener('click', renderAdminDashboard);
document.getElementById('adminDashboardMonth')?.addEventListener('change', renderAdminDashboard);
document.getElementById('adminDashboardManageAccess')?.addEventListener('click', () => {
  document.getElementById('companyMemberForm')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  document.getElementById('companyMemberEmail')?.focus({ preventScroll: true });
});
document.getElementById('navAdmin')?.addEventListener('click', renderAdminDashboard);
document.getElementById('navAdminHome')?.addEventListener('click', renderAdminDashboard);
document.getElementById('adminDashboard')?.addEventListener('click', (event) => {
  if (event.target.closest('[data-admin-tab]')) setTimeout(renderAdminDashboard, 0);
});
document.getElementById('supportOpenBadge') && new MutationObserver(renderAdminDashboard).observe(
  document.getElementById('supportOpenBadge'), { childList: true, subtree: true, attributes: true },
);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderAdminDashboard, { once: true });
else renderAdminDashboard();

window.renderAdminDashboard = renderAdminDashboard;


// Planejamento gerencial independente das propostas e do rateio original
;(() => {
 const by=id=>document.getElementById(id), anchor=by('financeSummary');
 if(!anchor || by('cpPlan'))return;
 const host=document.createElement('div');host.id='cpPlan';anchor.before(host);
 const root=host.attachShadow({mode:'open'}), $=s=>root.querySelector(s);
 const names=['DAS','Celular e internet','Anúncios','Ferramentas','Pró-labore','Demais fixos','Meta de projetos','Meta de vendas','Reserva atual','Limite MEI aplicável','Pontos por projeto','Compra por ponto','Venda por ponto','Instalação por ponto','Viagens','Custo por viagem','Frete cobrado total','Diárias de ajudante','Custo da diária','Refeições','Custo da refeição','Brinde por projeto','Outros variáveis','Taxa de cartão (%)'];
 const key='cp.finance.plan.v1.';
 const money=n=>n==null?'Pendente':adminDashboardCurrency.format(n),sum=a=>a.reduce((v,x)=>v+(Number(x)||0),0),safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 root.innerHTML=`<style>:host{display:block;color:#122e48;font:14px/1.5 system-ui;margin:18px 0 28px;min-width:0}*{box-sizing:border-box}article{border:1px solid #d4e4ed;border-radius:16px;overflow:hidden}header{background:#09213d;color:white;padding:16px 20px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}b{font-size:18px}small{color:#597387;display:block}header small{color:#77dded;letter-spacing:2px}main,details{padding:15px}details{border-top:1px solid #d4e4ed}summary{cursor:pointer;font-weight:700;color:#075486}section,form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(172px,100%),1fr));gap:10px;margin:12px 0}aside{background:#eef6fa;border-radius:12px;padding:12px}aside:first-child{background:#daf6ef}label{font-size:13px}input,button{font:inherit;padding:9px;border:1px solid #bbd1de;border-radius:8px;background:white;color:#123;width:100%}button{cursor:pointer;width:auto;background:#08679a;color:white;font-weight:bold}progress{width:100%;accent-color:#008c89}table{width:100%;border-collapse:collapse;font-size:13px;white-space:nowrap}td,th{text-align:right;padding:8px;border-bottom:1px solid #dce7ec}td:first-child,th:first-child{text-align:left}div{overflow:auto}p{margin:9px 0}h3{font-size:16px;margin:14px 0 6px}em{color:#a33127;font-style:normal}</style>
 <article><header><span><small>CONNECT PLUS · GESTÃO</small><b>Planejamento e resultado</b></span><label>Mês da análise<input type=month id=period></label></header><main id=report></main>
 <details id=settings><summary>Metas, despesas e simulador</summary><p>Valores de planejamento deste mês neste navegador. Não geram lançamentos nem alteram propostas. Informe zero quando não houver despesa. Para o brinde, informe o custo somente se aplicável.</p><form></form><button id=save>Salvar planejamento</button> <button id=copy>Copiar mês anterior</button><p id=msg role=status></p><details><summary>Transferir parâmetros</summary><label>Valores na ordem do formulário, separados por ponto e vírgula<input id=batch></label><button id=load>Preencher campos</button></details></details>
 <details open><summary>Simulação de rentabilidade</summary><main id=sim></main></details><details><summary>Histórico anual e acompanhamento MEI</summary><main id=year></main></details></article><h3>Análise original dos orçamentos</h3><small>O consolidado abaixo segue os filtros e o rateio originais. Não some os dois painéis.</small>`;
 const period=$('#period');period.value=isoToday.slice(0,7);
 $('form').innerHTML=names.map((n,i)=>'<label>'+n+'<input required type=number min=0 step="'+([6,10,14,17,19].includes(i)?1:0.01)+'" '+(i===23?'max=100':'')+'></label>').join('');
 const fields=[...root.querySelectorAll('form input')],get=m=>JSON.parse(localStorage.getItem(key+m)||'null'),fill=a=>fields.forEach((f,i)=>f.value=a?.[i]??0),values=()=>fields.map(f=>+f.value);
 const cards=a=>'<section>'+a.map(([k,v])=>'<aside><small>'+k+'</small><b>'+v+'</b></aside>').join('')+'</section>',table=(h,rows)=>'<div><table><thead><tr>'+h.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>',ratio=(v,t)=>t>0?(100*v/t).toFixed(1).replace('.',',')+'%':'—';
 function scenario(){const a=values(),fixed=sum(a.slice(0,6)),sale=a[10]*(a[12]+a[13])+a[16],cost=a[10]*a[11]+a[14]*a[15]+a[17]*a[18]+a[19]*a[20]+a[21]+a[22]+sale*a[23]/100,unit=sale-cost;
 $('#sim').innerHTML=cards([['Venda por projeto',money(sale)],['Custos variáveis',money(cost)],['Contribuição',money(unit)],['Equilíbrio em projetos',unit>0?Math.ceil(fixed/unit):'—']])+table(['Projetos','Vendas','Após fixos e pró-labore'],[...new Set([1,2,3,4,5,6,8,a[6]])].filter(Boolean).sort((x,y)=>x-y).map(n=>[n,money(sale*n),money(unit*n-fixed)]))+'<p>Reserva necessária para 1, 3 e 6 meses</p>'+[1,3,6].map(n=>money(n*fixed)).join(' · ')+'<p>Falta para 3 meses no cenário atual · '+money(Math.max(0,3*fixed-a[8]))+'</p><small>Simulação com projetos iguais. Não entra nos resultados dos contratos.</small>'}
 function refresh(){if(typeof db!=='object'||!db||!period.value)return;
 const m=period.value,y=m.slice(0,4),a=get(m),receipts=db.receipts||[],confirmed=receipts.filter(r=>r.status==='Confirmado'),paid=k=>sum(confirmed.filter(r=>String(r.date).startsWith(k)).map(r=>r.amount)),due=sum((db.receipt?.paymentSchedule||[]).map(p=>Math.max(0,Number(p.amount)-sum(confirmed.filter(r=>r.planId===p.id).map(r=>r.amount)))));
 const active=['Aprovado','Em execução','Concluído'];
 function month(k){const f=db.fixedCosts?.[k]||{},fixed=['das','internet','maintenance','marketing','other'].map(b=>f[b]),base=sum(fixed),plan=get(k),projects=(db.savedQuotes||[]).filter(s=>{const r=db.financeRecords?.[s.id];return r?.month===k&&active.includes(r.status)}).map(s=>({name:s.q?.client||s.id,id:s.id,...financeCalc(s)}));
 const sale=projects.every(r=>r.sale!=null)?sum(projects.map(r=>r.sale)):null,cv=r=>r.directCost+r.travel+r.other+r.tax+r.commission,ready=projects.every(r=>r.complete),variable=ready?sum(projects.map(cv)):null,net=ready&&fixed.every(v=>v!==''&&v!=null)?sale-variable-base:null;
 return {k,projects,fixed,base,sale,variable,net,cv,planned:plan?sum(plan.slice(0,6)):null}}
 const months=Array.from({length:12},(_,i)=>month(y+'-'+String(i+1).padStart(2,'0'))),r=months[+m.slice(5)-1],p=r.projects,n=p.length,t=a?.[7],projected=r.variable!=null&&r.planned!=null?r.sale-r.variable-r.planned:null;
 $('#report').innerHTML=cards([['Contratado · '+n+' projeto(s)',money(r.sale)],['Recebido no mês',money(paid(m))],['A receber · plano geral',money(due)],['Variáveis dos contratos',money(r.variable)],['Fixos lançados',money(r.base)],['Fixos planejados',money(r.planned)],['Resultado com lançamentos',money(r.net)],['Resultado com fixos previstos',money(projected)]])+
 '<small>Aprovados, em execução e concluídos pelo mês financeiro. Recebimentos pela data de confirmação registrada no comprovante. Os dois resultados são alternativos. O primeiro usa apenas fixos cadastrados, o segundo substitui esses fixos pelo plano.</small>'+
 (!n?'<p>Sem contratos registrados neste mês.</p>':'')+(p.some(x=>!x.complete)?'<p><em>Há custos pendentes. Complete os campos na análise original.</em></p>':'')+
 (a?'<h3>Meta de vendas · '+ratio(r.sale??0,t)+'</h3><progress max="'+(t||1)+'" value="'+(r.sale||0)+'"></progress><p>'+money(t)+' de meta · '+(r.sale==null?'Vendas pendentes':money(Math.max(0,t-r.sale))+' a contratar')+' · '+Math.max(0,a[6]-n)+' projeto(s) para atingir '+a[6]+'</p>':'<p>Defina o plano mensal ou copie os parâmetros de outro mês.</p>')+
 '<h3>Despesas da empresa</h3>'+table(['Categoria','Planejado','Lançado'],['DAS','Celular e internet','Manutenção e assinaturas','Anúncios','Outros fixos'].map((v,i)=>[v,a?money([a[0],a[1],0,a[2],sum([a[3],a[4],a[5]])][i]):'—',money(r.fixed[i]==null||r.fixed[i]===''?null:+r.fixed[i])]))+
 '<small>Outros fixos previstos incluem ferramentas, pró-labore e demais fixos. Registre os valores efetivos uma única vez nos campos originais do mesmo mês.</small>'+
 '<h3>Contratos · margem antes dos fixos</h3>'+table(['Projeto','Venda','Itens','Viagem','Outros','Impostos','Comissão','Contribuição','Margem'],p.map(x=>[safe(x.name)+' · '+safe(x.id),...[x.sale,x.directCost,x.travel,x.other,x.tax,x.commission,x.complete?x.sale-r.cv(x):null].map(money),x.complete?ratio(x.sale-r.cv(x),x.sale):'—']))+
 '<small>Inclua em outros custos do projeto apenas ajudante, alimentação, brinde e demais gastos ainda ausentes dos itens. A contribuição não desconta o rateio original.</small>';
 const total=months.every(x=>x.sale!=null)?sum(months.map(x=>x.sale)):null;
 $('#year').innerHTML=cards([['Contratos no ano',money(total)],['Recebido no ano',money(paid(y))],['Fixos lançados no ano',money(sum(months.map(x=>x.base)))],['Resultado dos meses apurados',months.some(x=>x.net!=null)?money(sum(months.map(x=>x.net))):'—']])+table(['Mês','Contratos','Recebido','Fixos','Resultado'],months.map(x=>[x.k,money(x.sale),money(paid(x.k)),money(x.base),money(x.net)]))+'<p>'+months.filter(x=>x.net!=null).length+' meses apurados. Meses pendentes ficam fora do resultado.</p><p>MEI · '+(a?.[9]&&total!=null?ratio(total,a[9])+' do limite informado em contratos':'Informe o limite aplicável ao ano nos parâmetros.')+'</p><small>Indicador gerencial. Confira o faturamento fiscal separadamente. Valores contratados e recebidos não são somados.</small>';
 }
 function init(){if(!period.value)return;fill(get(period.value));$('#msg').textContent='';scenario();refresh()}
 period.onchange=init;$('form').oninput=scenario;$('form').onsubmit=e=>e.preventDefault();
 $('#save').onclick=()=>{if(!period.value||!$('form').reportValidity())return;localStorage.setItem(key+period.value,JSON.stringify(values()));$('#msg').textContent='Plano salvo neste navegador · '+period.value;$('#batch').value='';refresh();scenario()};
 $('#copy').onclick=()=>{const d=new Date(period.value+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);const a=get(d.toISOString().slice(0,7));if(a){fill(a);scenario()}$('#msg').textContent=a?'Confira os valores e salve.':'Sem plano no mês anterior.'};
 $('#load').onclick=()=>{const a=$('#batch').value.split(';').map(x=>Number(x.replace(',','.')));if(a.length!==fields.length||!a.every(Number.isFinite))return;fill(a);scenario();$('#msg').textContent='Confira os valores e salve.'};
 new MutationObserver(()=>refresh()).observe(anchor,{childList:true,subtree:true,characterData:true});
 by('navFinance')?.addEventListener('click',()=>setTimeout(refresh,100));by('financeRefresh')?.addEventListener('click',()=>setTimeout(refresh,100));
 by('financeMonth')?.addEventListener('change',e=>{period.value=e.target.value;init()});
 init();
})();
