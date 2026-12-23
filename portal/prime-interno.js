(()=>{
const get=id=>document.getElementById(id),dash=get('dashboard'),list=get('projectList'),tabs=['Visão geral','Meus projetos','Diário da obra','Documentos','Proposta comercial','Suporte']
const el=(tag,cls,t)=>{let n=document.createElement(tag);n.className=cls;if(t)n.textContent=t;return n},btn=(txt,f)=>{let b=el('button','pbtn',txt);b.type='button';b.onclick=f;return b}
let bar=el('div','pbar'),nav=el('nav','pnav'),hero=el('div','phero'),pick=el('div','ppick'),sel=el('select','psel'),cards=el('div','pcards'),assistant=el('div','passistant'),pop=el('section','ppop'),launch=btn('',()=>toggle(pop.hidden)),msg=el('p',''),choice=el('div','pchoices'),id='',page=0
const projects=()=>Array.from(list.querySelectorAll('.project')),active=()=>projects().find(n=>n.dataset.projectId===id),field=(n,k)=>n?.querySelector('[data-field="'+k+'"]')?.textContent||''
const photo=()=>{let img=el('img','');img.src='./aura-prime.jpg';img.alt='';return img}
bar.innerHTML='<div><img src="../ConnectPlus_Logo_Horizontal_Site.png" alt="Connect Plus Automação Residencial"><a href="../app/">Início do app</a></div>'
bar.firstChild.append(get('logoutButton'));bar.append(nav)
hero.innerHTML='<small>PORTAL DO CLIENTE</small><h1></h1><p></p>'
hero.append(btn('Ver proposta  →',()=>show(4)))
sel.setAttribute('aria-label','Selecionar projeto');sel.onchange=()=>{id=sel.value;show(page)}
pick.append(el('h2','','Seu projeto'),sel)
;[0,4,1,2,3,5].forEach(i=>nav.append(btn(tabs[i],()=>show(i))))
nav.setAttribute('aria-label','Áreas do portal')
dash.prepend(bar,hero);list.before(pick,cards)
let heading=el('div','pheading');heading.append(photo(),el('strong','','Aura · Connect Plus'),btn('Fechar',()=>toggle(false)))
msg.setAttribute('aria-live','polite');pop.append(heading,msg,choice);pop.hidden=true
launch.append(photo());launch.setAttribute('aria-label','Abrir assistente Aura');launch.setAttribute('aria-expanded','false')
assistant.append(pop,launch);dash.append(assistant)
function name(n){let s=field(n,'title').split('·')[1]?.trim().split(/\s+/)[0];return s&&/^\p{L}+$/u.test(s)?', '+s[0].toUpperCase()+s.slice(1).toLowerCase():''}
function toggle(open){
 if(open)news.hidden=true;
 pop.hidden=!open;launch.setAttribute('aria-expanded',String(open));choice.replaceChildren();msg.textContent=''
 if(!open)return
 let n=active(),code=field(n,'code'),status=field(n,'status'),next=field(n,'nextStep'),total=n?.querySelector('.proposal-total')?.textContent
 msg.textContent='Olá'+name(n)+'! Sou a Aura. '+(n?code+' · '+status+'. Como posso ajudar?':'Como posso ajudar?')
 const add=(label,f)=>choice.append(btn(label,f))
 if(unread().length)add('Ver novidades ('+unread().length+')',openNews)
 if(n){
 add('Andamento',()=>msg.textContent=code+' · '+status+' · '+field(n,'progress')+'. '+next)
 add('Minha proposta',()=>msg.textContent=total||'Consulte as condições disponíveis em Proposta comercial.')
 add('Abrir proposta',()=>show(4));add('Documentos',()=>show(3))
 add('Suporte técnico',()=>show(5));add('Falar com a equipe',()=>{show(5);n.querySelector('select')?.focus()})
 }
 add('Como trocar de projeto?',()=>msg.textContent='Abra Meus projetos e escolha o código desejado.')
 add('Como abrir um chamado?',()=>msg.textContent='Em Suporte, escolha o assunto, descreva o problema e pressione Enviar solicitação. Nunca informe senhas.')
 add('Dispositivo offline?',()=>msg.textContent='Confira se o Wi-Fi está funcionando e se o aparelho está ligado. Se continuar offline, abra um chamado em Suporte.')
}
assistant.onkeydown=e=>{if(e.key==='Escape'){toggle(false);launch.focus()}}
function show(i,move=true){
 page=i;toggle(false);let rows=projects(),n=active()||rows[0];id=n?.dataset.projectId||''
 dash.dataset.view=i
 Array.from(nav.children).forEach((b,j)=>b.setAttribute('aria-pressed',String([0,4,1,2,3,5][j]===i)))
 hero.hidden=i!==0||!n;cards.hidden=i!==1;pick.hidden=i===1||!n
 pick.firstChild.textContent=i?tabs[i]:'Seu projeto'
 sel.replaceChildren();cards.replaceChildren()
 rows.forEach(r=>{
 let code=field(r,'code'),status=field(r,'status')
 sel.add(new Option(code+' · '+status,r.dataset.projectId))
 r.hidden=r!==n||i===1
 let c=el('article','');c.append(el('small','',code),el('h2','',field(r,'title')),el('p','',status+' · '+field(r,'progress')),btn('Abrir projeto →',()=>{id=r.dataset.projectId;show(0)}));cards.append(c)
 })
 sel.value=id
 if(n){
 hero.querySelector('h1').textContent='Olá'+name(n)+'!'
 hero.querySelector('p').textContent=field(n,'nextStep')
 hero.querySelector('button').hidden=n.querySelector('.client-proposal').hidden
 if([0,2,3].includes(i)){
 let filter=i===2?'project':i===3?'documents':'all'
 n.querySelector('[data-filter="'+filter+'"]')?.click()
 let center=n.querySelector('.client-notification-center')
 if(center){
 let empty=center.querySelector('.pempty')||el('p','pempty')
 empty.textContent=i===3?'Nenhum documento liberado neste projeto.':'Nenhuma atualização registrada no diário.'
 empty.hidden=!i||!!center.querySelector('.notification-event:not([hidden])');center.append(empty)
 }}
 if(!n.querySelector('.pnone')&&n.querySelector('.client-proposal').hidden)n.append(el('p','pnone','Nenhuma proposta disponível para este projeto.'))
 }
 if(move){window.scrollTo(0,0);nav.children[i].scrollIntoView({block:'nearest',inline:'nearest'})}
}
new MutationObserver(()=>show(page,false)).observe(list,{childList:true})
new MutationObserver(()=>{if(dash.classList.contains('hidden')){id='';page=0;news.hidden=true;toggle(false);cards.replaceChildren();sel.replaceChildren();hero.hidden=true}}).observe(dash,{attributes:true,attributeFilter:['class']})
get('updateNoticeView').addEventListener('click',()=>{id=String(pendingNotificationNotices[0]?.projectId||id);show(0,false)},true)
const badge=el('span','aura-count'),news=el('aside','aura-news'),textNews=el('p',''),goNews=btn('Ver novidade →',openNews),closeNews=btn('×',()=>news.hidden=true)
closeNews.setAttribute('aria-label','Fechar aviso sem marcar como lido')
news.setAttribute('aria-live','polite')
news.append(el('strong','','Aura · Connect Plus'),closeNews,textNews,goNews)
assistant.prepend(news);launch.append(badge)
function unread(){return projects().flatMap(node=>Array.from(node.querySelectorAll('.notification-event-new'),event=>({node,event})))}
function syncNews(auto=false){
 const items=unread(),first=items[0],count=items.length
 badge.hidden=!count;badge.textContent=count>99?'99+':String(count)
 launch.setAttribute('aria-label','Assistente Aura'+(count?', '+count+' novidades':''))
 news.hidden=!count||!auto||!pop.hidden
 if(!first){textNews.textContent='';return}
 const {node,event}=first
 const title=event.auraTitle||'Nova atualização'
 textNews.textContent='Olá'+name(node)+'! '+title+' · Projeto '+field(node,'code')
 goNews.textContent=({documents:'Ver documento',support:'Ver atendimento',project:'Ver atualização'}[event.dataset.kind]||'Ver novidade')+' →'
}
function openNews(){
 const first=unread()[0];if(!first)return
 const {node,event}=first
 id=node.dataset.projectId
 const kind=event.dataset.kind
 show(kind==='documents'?3:kind==='project'?2:0)
 if(kind==='support')node.querySelector('[data-filter="support"]')?.click()
 event.tabIndex=-1;event.focus({preventScroll:true});event.scrollIntoView({block:'center'})
 const item=pendingNotificationNotices.find(x=>String(x.projectId)===id&&x.kind===kind)
 const fp=event.auraFingerprint
 if(!currentUser||!item?.fingerprints.includes(fp))return
 const key=notificationSeenKey(currentUser.id,item.projectId,kind)
 try{
 const seen=new Set(JSON.parse(localStorage.getItem(key)||'[]'));seen.add(fp)
 localStorage.setItem(key,JSON.stringify([...seen].slice(-100)))
 }catch{}
 item.fingerprints=item.fingerprints.filter(x=>x!==fp)
 pendingNotificationNotices=pendingNotificationNotices.filter(x=>x.fingerprints.length)
 event.classList.remove('notification-event-new');event.querySelector('.notification-new-badge')?.remove()
 const left=node.querySelectorAll('.notification-event-new').length
 const sum=node.querySelector('.notification-summary')
 sum.querySelector('strong').textContent=left?'Novidades restantes: '+left:'Acompanhe tudo por aqui'
 sum.querySelector('p').textContent=left?'Consulte os avisos marcados como novos.':'Veja o andamento, os documentos e o histórico de suporte.'
 syncNews()
}
window.addEventListener('aura-ready',()=>syncNews(true))
new MutationObserver(()=>{if(!projects().length)syncNews()}).observe(list,{childList:true})

syncNews();show(0,false);dash.classList.add('prime')
})();
