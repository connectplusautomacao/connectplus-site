function enviarWhatsApp(e) {
  e.preventDefault();

  const form = document.getElementById('leadForm');
  if (!form.reportValidity()) return false;
  const nome = document.getElementById('nome').value.trim();
  const telefone = document.getElementById('telefone').value.trim();
  const email = document.getElementById('email').value.trim();
  const imovel = document.getElementById('imovel').value;
  const mensagem = document.getElementById('mensagem').value.trim();

  const texto = [`Olá! Meu nome é ${nome}.`, telefone && `WhatsApp: ${telefone}.`, email && `E-mail: ${email}.`, imovel && `Tipo de imóvel: ${imovel}.`, mensagem].filter(Boolean).join(' ');
  window.cpTrackAnalyticsEvent?.('lead_form_submit');

  // Abre o WhatsApp da Connect Plus
  window.open(
    'https://wa.me/5571993342920?text=' + encodeURIComponent(texto),
    '_blank',
    'noopener,noreferrer'
  );

  return false;
}


/* =========================================
   ASSISTENTE VIRTUAL CONNECT PLUS
   ========================================= */

(function () {
  const botao = document.getElementById('cp-chat-toggle');
  const janela = document.getElementById('cp-chat-window');
  const fechar = document.getElementById('cp-chat-close');
  const resposta = document.getElementById('cp-chat-response');

  if (!botao || !janela || !fechar || !resposta) return;

  const whatsapp = 'https://wa.me/5571993342920';

  const respostas = {
    servicos: {
      texto: '🏠 Trabalhamos com iluminação inteligente, sonorização residencial, cortinas automatizadas, fechaduras digitais, redes Wi-Fi e controle por voz com Alexa.',
      link: '#solucoes',
      botao: 'Conhecer soluções'
    },

    automacao: {
      texto: '💡 A automação residencial permite controlar iluminação, cortinas, som e outros dispositivos de forma prática, inclusive pelo celular ou por comandos de voz. As possibilidades dependem da infraestrutura do imóvel.',
      link: '#solucoes',
      botao: 'Ver nossos serviços'
    },

       orcamento: {
      texto: '💰 Vamos preparar sua solicitação! Primeiro, escolha o serviço de automação residencial que deseja contratar.',
      link: '#contato',
      botao: 'Preencher formulário de orçamento'
    },
    parcerias: {
      texto: '🤝 A Connect Plus desenvolve parcerias com arquitetos, designers de interiores e corretores de imóveis. Entre em contato para conhecer as possibilidades.',
      link: whatsapp + '?text=' + encodeURIComponent(
        'Olá! Gostaria de conhecer o programa de parcerias da Connect Plus.'
      ),
      botao: 'Conversar sobre parcerias'
    },

    especialista: {
      texto: '📲 Nossa equipe está pronta para ajudar você com seu projeto de automação residencial.',
      link: whatsapp + '?text=' + encodeURIComponent(
        'Olá! Gostaria de falar com um especialista da Connect Plus.'
      ),
      botao: 'Falar pelo WhatsApp'
    }
  };

  function abrirChat() {
    janela.hidden = false;
    botao.setAttribute('aria-expanded', 'true');
    fechar.focus();
  }

  function fecharChat() {
    janela.hidden = true;
    botao.setAttribute('aria-expanded', 'false');
    botao.focus();
  }

  botao.addEventListener('click', function () {
    if (janela.hidden) {
      abrirChat();
    } else {
      fecharChat();
    }
  });

  fechar.addEventListener('click', fecharChat);

  document.addEventListener('keydown', function (evento) {
    if (evento.key === 'Escape' && !janela.hidden) {
      fecharChat();
    }
  });

  document.querySelectorAll('[data-cp-topic]').forEach(function (opcao) {
    opcao.addEventListener('click', function () {
      const assunto = opcao.dataset.cpTopic;
      const dados = respostas[assunto];

if (!dados) return;
      
if (assunto === 'orcamento') {
  iniciarOrcamentoInterativo();
  return;
}
      resposta.replaceChildren();

      const mensagem = document.createElement('p');
      mensagem.className = 'cp-chat-message';
      mensagem.textContent = dados.texto;

      const link = document.createElement('a');
      link.href = dados.link;
      link.textContent = dados.botao;
      link.className = 'cp-chat-action';

      if (dados.link.startsWith('https://')) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      } else {
        link.addEventListener('click', fecharChat);
      }

resposta.append(mensagem, link);  
  });
});
  
  /* ORÇAMENTO INTERATIVO CONNECT PLUS */

  function iniciarOrcamentoInterativo() {
    resposta.replaceChildren();

    const titulo = document.createElement('p');
    titulo.className = 'cp-chat-message';
    titulo.textContent = '💰 Qual serviço você deseja contratar?';
    resposta.appendChild(titulo);

    const servicos = [
      'Iluminação inteligente',
      'Sonorização residencial',
      'Cortinas automatizadas',
      'Fechaduras digitais',
      'Rede Wi-Fi residencial',
      'Controle por voz com Alexa',
      'Automação residencial completa'
    ];

    servicos.forEach(function (servico) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'cp-chat-choice';
      botao.textContent = servico;

      botao.addEventListener('click', function () {
        escolherImovel(servico);
      });

      resposta.appendChild(botao);
    });
  }

  function escolherImovel(servico) {
    resposta.replaceChildren();

    const titulo = document.createElement('p');
    titulo.className = 'cp-chat-message';
    titulo.textContent = '🏠 Qual é o tipo de imóvel?';
    resposta.appendChild(titulo);

    const imoveis = [
      'Casa',
      'Apartamento',
      'Imóvel em construção ou reforma'
    ];

    imoveis.forEach(function (imovel) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'cp-chat-choice';
      botao.textContent = imovel;

      botao.addEventListener('click', function () {
escolherSituacaoImovel(servico, imovel);
      });

      resposta.appendChild(botao);
    });
  }
function escolherSituacaoImovel(servico, imovel) {
  resposta.replaceChildren();

  const titulo = document.createElement('p');
  titulo.className = 'cp-chat-message';
  titulo.textContent = '🏗️ Em qual situação o imóvel se encontra?';
  resposta.appendChild(titulo);

  const situacoes = [
    'Imóvel pronto',
    'Em construção',
    'Em reforma',
    'Ainda estou planejando'
  ];

  situacoes.forEach(function(situacao) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'cp-chat-choice';
    botao.textContent = situacao;

    botao.addEventListener('click', function() {
  finalizarOrcamento(servico, imovel, situacao);
});
    resposta.appendChild(botao);
  });
}
function finalizarOrcamento(servico, imovel, situacao) {
  resposta.replaceChildren();

    const resumo = document.createElement('p');
    resumo.className = 'cp-chat-message';
    resumo.textContent =
      '✅ Solicitação preparada!\n' +
      'Serviço: ' + servico + '\n' +
      'Imóvel: ' + imovel + '\n' +
'Situação do imóvel: ' + situacao;
    resumo.style.whiteSpace = 'pre-line';

    resposta.appendChild(resumo);

    const texto =
      'Olá! Gostaria de solicitar um orçamento da Connect Plus.\n\n' +
      'Serviço: ' + servico + '\n' +
'Tipo de imóvel: ' + imovel + '\n' +
'Situação do imóvel: ' + situacao;
    const link = document.createElement('a');
    link.className = 'cp-chat-action';
    link.href =
      'https://wa.me/5571993342920?text=' +
      encodeURIComponent(texto);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = '📲 Enviar solicitação pelo WhatsApp';

    resposta.appendChild(link);
  }

})();


// Aura | Connect Plus
;(() => {
 const old=document.getElementById('cp-chat-toggle');
 if(!old || document.getElementById('aura-connect')) return;
 const host=document.createElement('div'); host.id='aura-connect';
 const root=host.attachShadow({mode:'open'});
 const photo='data:image/jpeg;base64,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';
 root.innerHTML=`<style>
 :host{position:fixed;right:16px;bottom:calc(18px + env(safe-area-inset-bottom));z-index:9999;font:16px/1.45 system-ui,sans-serif;color:#101c33;text-align:left}
 *{box-sizing:border-box}button,a{font:600 15px/1.3 system-ui;cursor:pointer;color:inherit;background:white;border:1px solid #cda563;border-radius:24px;display:block;text-align:center;text-decoration:none;padding:12px;width:100%}button:hover,a:hover{background:#ffe9c4}button:focus-visible,a:focus-visible{outline:3px solid #2193dd}
 #launch{width:66px;height:66px;border:2px solid #edc683;margin-left:auto;padding:0;overflow:hidden;border-radius:50%;box-shadow:0 4px 23px #00163455}img{width:100%;display:block}
 section{position:absolute;right:0;bottom:76px;width:min(355px,100vw - 32px);max-height:calc(100dvh - 124px - env(safe-area-inset-bottom));overflow:auto;background:#faf6ef;border:1px solid #e2bc79;border-radius:23px;box-shadow:0 12px 45px #00142c55}
 header{background:#051127;color:#f6ca85;display:flex;align-items:center;padding-left:22px;justify-content:space-between}header img{width:106px;margin-right:36px}strong{font:38px Georgia;color:white;display:block}#close{position:absolute;right:0;top:0;background:none;border:none;width:43px;color:white;font-size:22px;padding:8px}
 main{padding:19px;display:grid;gap:9px}p{margin:0 0 6px;font-weight:500}#hello{position:absolute;right:75px;bottom:10px;width:max-content;max-width:calc(100vw - 120px);box-shadow:0 4px 20px #00163433}[hidden]{display:none}
 </style><button id="launch" aria-label="Atendimento com Aura" aria-expanded="false" aria-controls="panel"><img alt=""></button><button id="hello" hidden>Olá! Sou a Aura.</button><section hidden id="panel" aria-label="Atendimento virtual"><header><div><strong>Aura</strong>Assistente virtual</div><img alt=""><button id="close" aria-label="Fechar atendimento">×</button></header><main aria-live="polite"></main></section>`;
 root.querySelectorAll('img').forEach(i=>i.src=photo);
 const $=s=>root.querySelector(s), panel=$('section'), main=$('main'), toggle=$('#launch'), hello=$('#hello');
 function show(open){hello.hidden=true;panel.hidden=!open;toggle.setAttribute('aria-expanded',String(open));if(open)main.querySelector('p').focus();else toggle.focus()}
 function page(text){const p=document.createElement('p');p.tabIndex=-1;p.textContent=text;main.replaceChildren(p);panel.scrollTop=0;if(!panel.hidden)p.focus()}
 function option(label,action){const b=document.createElement('button');b.textContent=label;b.onclick=action;main.append(b)}
 function jump(id,label){const el=document.getElementById(id);if(el)option(label,()=>{show(false);el.scrollIntoView({block:'start'})})}
 function contact(text){const a=document.createElement('a');a.href='https://wa.me/5571993342920?text='+encodeURIComponent('Olá, Connect Plus! '+text);a.target='_blank';a.rel='noopener noreferrer';a.textContent='Falar pelo WhatsApp';main.append(a)}
 const phases=['Estou construindo','Estou reformando','Já moro no imóvel'];
 const tips=['Antes de fechar o forro, planeje os pontos de rede, som e iluminação.','Aproveite a reforma para revisar a infraestrutura e prever os pontos de automação.','Podemos começar por um ambiente e avaliar quais equipamentos podem ser aproveitados.'];
 function start(){page('Olá! Sou a Aura, assistente virtual da Connect Plus. Em que fase está seu imóvel?');phases.forEach((s,i)=>option(s,()=>menu(i)));contact('Gostaria de conversar com a equipe.')}
 function menu(i){page(tips[i]+' Como posso ajudar?');option('Conhecer serviços',()=>services(i));jump('simulador','Simular orçamento');jump('guia-gratuito','Acessar o Guia 2027');contact(phases[i]+'. Gostaria de orientação.');option('Voltar',start)}
 function services(i){page('O que você quer automatizar ou melhorar?');for(const s of ['Iluminação e cortinas','Wi-Fi e rede cabeada','Sonorização','Segurança e fechaduras','Climatização e Alexa','Automação completa'])option(s,()=>{page(phases[i]+' • '+s+'. Você pode simular um orçamento ou conversar com nossa equipe.');contact(phases[i]+'. Tenho interesse em '+s+'. Podemos conversar?');jump('simulador','Simular orçamento');option('Trocar serviço',()=>services(i));option('Início',start)});option('Voltar',()=>menu(i))}
 start();toggle.onclick=()=>show(panel.hidden);hello.onclick=()=>show(true);$('#close').onclick=()=>show(false);root.addEventListener('keydown',e=>{if(e.key==='Escape')show(false)});
 document.body.append(host);old.style.setProperty('display','none','important');document.getElementById('cp-chat-window')?.style.setProperty('display','none','important');
 setTimeout(()=>{if(panel.hidden && !toggle.matches(':focus') && window.innerWidth>480){hello.hidden=false;setTimeout(()=>hello.hidden=true,5500)}},3500);
})();
