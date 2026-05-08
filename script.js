/* =============================================================
   PROFISSÃO TRADER — Script de conversão
   Responsabilidades:
     1. Configuração central (WhatsApp, data do evento, A/B test)
     2. Máscara e validação do campo de WhatsApp
     3. Submit do formulário → grava lead → redireciona p/ wa.me
     4. Countdown ao vivo até a aula
     5. Reveal on scroll (animação de entrada)
     6. Sticky CTA aparecer/desaparecer conforme scroll
     7. Hooks de tracking (Pixel + GA) prontos para uso
     8. A/B test de headline (rotação por hash da sessão)
   ============================================================= */

(() => {
  'use strict';

  /* -----------------------------------------------------------
     1. CONFIGURAÇÃO — Edite aqui ao subir para produção
     ----------------------------------------------------------- */
  const CONFIG = {
    // Link do grupo OFICIAL do WhatsApp — destino principal após o submit
    // Pegue em: WhatsApp → Grupo → Convidar via link → Copiar link
    // Exemplo: 'https://chat.whatsapp.com/AbCdEfGhIjKlMnOpQrStUv'
    WHATSAPP_GROUP_LINK: 'https://chat.whatsapp.com/LXYzyVXxyZn5BzrlYts1Nr',

    // Fallback: número direto caso o grupo esteja indisponível.
    // Formato internacional (55 + DDD + número), sem + e sem espaços.
    WHATSAPP_NUMBER: '5511999999999',
    WHATSAPP_MESSAGE: 'Oi! Quero participar da aula gratuita do Profissão Trader.',

    // Data e horário do próximo evento ao vivo (ISO 8601)
    EVENT_DATE: '2026-05-18T19:30:00-03:00',

    // Endpoint serverless da Vercel — recebe o lead e envia à Data Extension
    // do Salesforce Marketing Cloud. Server-side; segredos ficam em env vars.
    LEAD_API: '/api/lead',

    // (Opcional) Endpoint do Apps Script — backup no Google Sheets.
    // Disparado em paralelo (fire-and-forget). Esvaziar pra desativar.
    LEAD_WEBHOOK: 'https://script.google.com/macros/s/AKfycbziVFGcq9rYUqVE3KrunkMszljNuApGit2KH4UXwXe15QZnQYrGGQlGwqCep_obqkSF/exec',

    // Variações de headline para teste A/B
    // O usuário recebe uma das opções de forma aleatória e estável (cookie/localStorage)
    HEADLINE_VARIANTS: [
      {
        headline: 'Aprenda em <span class="highlight">2 horas</span> o que a maioria leva <span class="strike">dias</span> pra entender no mercado',
        sub: 'Aula ao vivo e gratuita com <strong>Fabricio Gonçalvez</strong>. Você acompanha o método sendo aplicado no mini índice em tempo real.',
      },
      {
        headline: 'Em <span class="highlight">2 horas</span> você muda sua forma de operar',
        sub: 'Aula ao vivo e gratuita com <strong>Fabricio Gonçalvez</strong>. Método simples pra mini índice.',
      },
      {
        headline: 'Pare de <span class="strike text-red">perder dinheiro</span> no mercado. Aprenda <span class="highlight">ao vivo</span>.',
        sub: 'Aula gratuita com <strong>Fabricio Gonçalvez</strong>, aplicada no mini índice na hora.',
      },
      {
        headline: 'O <span class="highlight">jeito simples</span> de operar mini índice em 2 horas',
        sub: 'Aula ao vivo e gratuita com <strong>Fabricio Gonçalvez</strong>. Direto ao ponto, sem enrolação.',
      },
    ],
  };

  /* Próxima quinta-feira às 19h30 — usado como fallback quando
     CONFIG.EVENT_DATE estiver vazio ou já tiver passado. */
  function getNextEventDate() {
    const now = new Date();
    const target = new Date(now);
    const daysUntilThursday = (4 - now.getDay() + 7) % 7 || 7;
    target.setDate(now.getDate() + daysUntilThursday);
    target.setHours(19, 30, 0, 0);
    return target.toISOString();
  }

  /* Resolve a data real do evento. Se EVENT_DATE estiver no passado
     (turma já aconteceu) ou for inválida, joga pra próxima quinta. */
  function resolveEventDate() {
    const configured = CONFIG.EVENT_DATE && new Date(CONFIG.EVENT_DATE);
    if (configured && !isNaN(configured) && configured.getTime() > Date.now()) {
      return CONFIG.EVENT_DATE;
    }
    return getNextEventDate();
  }

  /* -----------------------------------------------------------
     2. TRACKING — Helpers para Pixel + GA
     Chame trackEvent('Lead', { ... }) em pontos-chave.
     ----------------------------------------------------------- */
  // Eventos padrão do Pixel — qualquer outro vai por trackCustom.
  // https://developers.facebook.com/docs/meta-pixel/reference#standard-events
  const PIXEL_STANDARD_EVENTS = new Set([
    'PageView', 'ViewContent', 'Search', 'AddToCart', 'AddToWishlist',
    'InitiateCheckout', 'AddPaymentInfo', 'Purchase', 'Lead',
    'CompleteRegistration', 'Contact', 'Subscribe', 'Schedule',
  ]);

  function trackEvent(eventName, data = {}) {
    // Meta (Facebook) Pixel
    if (typeof fbq === 'function') {
      try {
        const method = PIXEL_STANDARD_EVENTS.has(eventName) ? 'track' : 'trackCustom';
        fbq(method, eventName, data);
      } catch (_) {}
    }
    // Google Analytics 4
    if (typeof gtag === 'function') {
      try { gtag('event', eventName, data); } catch (_) {}
    }
    // Console em dev — útil enquanto o pixel não estiver ativo
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      console.log('[track]', eventName, data);
    }
  }

  /* -----------------------------------------------------------
     3. A/B TEST — Sorteia uma variação por sessão (estável)
     ----------------------------------------------------------- */
  function applyHeadlineVariant() {
    const KEY = 'pt_ab_variant';
    let idx = parseInt(localStorage.getItem(KEY), 10);

    if (Number.isNaN(idx) || idx < 0 || idx >= CONFIG.HEADLINE_VARIANTS.length) {
      idx = Math.floor(Math.random() * CONFIG.HEADLINE_VARIANTS.length);
      localStorage.setItem(KEY, String(idx));
    }

    const variant = CONFIG.HEADLINE_VARIANTS[idx];
    const headlineEl = document.getElementById('hero-headline');
    const subEl = document.getElementById('hero-subheadline');

    if (headlineEl) headlineEl.innerHTML = variant.headline;
    if (subEl) subEl.innerHTML = variant.sub;

    // Marca o experimento para ler em GA/Pixel — útil para correlacionar conversão x variação
    document.documentElement.dataset.abVariant = String(idx);
    trackEvent('Experiment', { experiment: 'hero_headline', variant: idx });
  }

  /* -----------------------------------------------------------
     4. MÁSCARA DE TELEFONE BR — (XX) XXXXX-XXXX
     ----------------------------------------------------------- */
  function maskPhone(value) {
    // Remove tudo que não for número
    const digits = value.replace(/\D/g, '').slice(0, 11);
    if (digits.length === 0) return '';
    if (digits.length <= 2) return `(${digits}`;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }

  function bindPhoneMasks() {
    document.querySelectorAll('input[data-mask="phone"]').forEach((input) => {
      input.addEventListener('input', (e) => {
        e.target.value = maskPhone(e.target.value);
      });
      // Aceita colar com formato qualquer
      input.addEventListener('paste', () => {
        setTimeout(() => { input.value = maskPhone(input.value); }, 0);
      });
    });
  }

  /* -----------------------------------------------------------
     4.1 MÁSCARA E VALIDAÇÃO DE CPF — 000.000.000-00
     ----------------------------------------------------------- */
  function maskCPF(value) {
    const d = value.replace(/\D/g, '').slice(0, 11);
    if (d.length <= 3) return d;
    if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
    if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  }

  // Algoritmo oficial dos dois dígitos verificadores.
  // Rejeita também sequências repetidas (000.000.000-00, 111..., etc),
  // que passam no cálculo mas são CPFs inválidos por convenção da Receita.
  function isValidCPF(value) {
    const d = (value || '').replace(/\D/g, '');
    if (d.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(d)) return false;
    const calc = (slice, factor) => {
      let sum = 0;
      for (let i = 0; i < slice.length; i++) sum += parseInt(slice[i], 10) * (factor - i);
      const r = (sum * 10) % 11;
      return r === 10 ? 0 : r;
    };
    const dv1 = calc(d.slice(0, 9), 10);
    if (dv1 !== parseInt(d[9], 10)) return false;
    const dv2 = calc(d.slice(0, 10), 11);
    return dv2 === parseInt(d[10], 10);
  }

  function bindCpfMasks() {
    document.querySelectorAll('input[data-mask="cpf"]').forEach((input) => {
      input.addEventListener('input', (e) => {
        e.target.value = maskCPF(e.target.value);
      });
      input.addEventListener('paste', () => {
        setTimeout(() => { input.value = maskCPF(input.value); }, 0);
      });
    });
  }

  /* -----------------------------------------------------------
     5. VALIDAÇÃO DO FORMULÁRIO
     ----------------------------------------------------------- */
  // Mensagens de erro humanas por campo + caso de erro
  function errorMessage(field, type) {
    const map = {
      name:   { required: 'Diz como podemos te chamar', short: 'Nome muito curto' },
      phone:  { required: 'Coloca seu WhatsApp', short: 'Número incompleto' },
      cpf:    { required: 'Coloca seu CPF', short: 'CPF incompleto', invalid: 'CPF inválido' },
      email:  { required: 'Coloca seu e-mail', invalid: 'E-mail inválido' },
      trades: { required: 'Selecione uma opção' },
      broker: { required: 'Selecione sua corretora' },
    };
    return (map[field.name] && map[field.name][type]) || 'Campo inválido';
  }

  // RFC 5322 simplificada — pega 99% dos casos reais sem complicar
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  // Mostra/esconde a mensagem de erro inline abaixo do campo
  function showError(field, message) {
    field.classList.add('has-error');
    const wrapper = field.closest('.field') || field.parentElement;
    let errEl = wrapper.querySelector('.field__error');
    if (!errEl) {
      errEl = document.createElement('span');
      errEl.className = 'field__error';
      wrapper.appendChild(errEl);
    }
    errEl.textContent = message;
  }

  function clearError(field) {
    field.classList.remove('has-error');
    const wrapper = field.closest('.field') || field.parentElement;
    const errEl = wrapper && wrapper.querySelector('.field__error');
    if (errEl) errEl.remove();
  }

  function validateForm(form) {
    let valid = true;
    let firstInvalid = null;
    form.querySelectorAll('input, select').forEach((field) => {
      if (field.classList.contains('honeypot')) return;
      clearError(field);
      const value = (field.value || '').trim();

      if (field.required && !value) {
        showError(field, errorMessage(field, 'required'));
        valid = false;
        if (!firstInvalid) firstInvalid = field;
        return;
      }
      if (field.name === 'phone') {
        const digits = value.replace(/\D/g, '');
        if (digits.length < 10) {
          showError(field, errorMessage(field, 'short'));
          valid = false;
          if (!firstInvalid) firstInvalid = field;
        }
      }
      if (field.name === 'cpf') {
        const digits = value.replace(/\D/g, '');
        if (digits.length < 11) {
          showError(field, errorMessage(field, 'short'));
          valid = false;
          if (!firstInvalid) firstInvalid = field;
        } else if (!isValidCPF(digits)) {
          showError(field, errorMessage(field, 'invalid'));
          valid = false;
          if (!firstInvalid) firstInvalid = field;
        }
      }
      if (field.name === 'email' && !EMAIL_RE.test(value)) {
        showError(field, errorMessage(field, 'invalid'));
        valid = false;
        if (!firstInvalid) firstInvalid = field;
      }
      if (field.name === 'name' && value.length < 2) {
        showError(field, errorMessage(field, 'short'));
        valid = false;
        if (!firstInvalid) firstInvalid = field;
      }
    });
    if (firstInvalid) firstInvalid.focus();
    return valid;
  }

  /* -----------------------------------------------------------
     6. ENVIO DO FORMULÁRIO
        - Valida campos
        - Dispara evento de tracking (Lead)
        - POST opcional para webhook/CRM
        - Mostra modal de sucesso e redireciona para wa.me
     ----------------------------------------------------------- */
  // Labels legíveis para enviar na mensagem do WhatsApp (lead já qualificado)
  const TRADES_LABEL = {
    sim: 'Sim, já opero',
    comecando: 'Estou começando agora',
    ja_operei: 'Já operei e parei',
    nao: 'Ainda não opero',
  };
  const BROKER_LABEL = {
    genial: 'Genial', xp: 'XP', btg: 'BTG', toro: 'Toro', outra: 'Outra',
  };

  // Destino do redirect após submit:
  //   1) Link de grupo configurado → joga o lead direto no grupo oficial
  //   2) Fallback wa.me com mensagem qualificada (caso o grupo não esteja setado)
  function buildWhatsAppLink({ name, trades, broker }) {
    const groupLink = CONFIG.WHATSAPP_GROUP_LINK;
    const groupConfigured = groupLink && !groupLink.includes('COLE_O_LINK');
    if (groupConfigured) return groupLink;

    const lines = [CONFIG.WHATSAPP_MESSAGE];
    if (name) lines.push(`Meu nome é ${name}.`);
    if (trades) lines.push(`Já opera? ${TRADES_LABEL[trades] || trades}`);
    if (broker) lines.push(`Corretora: ${BROKER_LABEL[broker] || broker}`);
    const encoded = encodeURIComponent(lines.join('\n'));
    return `https://wa.me/${CONFIG.WHATSAPP_NUMBER}?text=${encoded}`;
  }

  // Destino primário: serverless da Vercel → SFMC Data Extension.
  // Bloqueia o redirect: só consideramos "lead salvo" se a API confirmar.
  async function postLeadToApi({ name, cpfDigits, phoneDigits, email }) {
    const res = await fetch(CONFIG.LEAD_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        cpf: cpfDigits,
        phone: phoneDigits,
        email,
      }),
    });
    let json = {};
    try { json = await res.json(); } catch (_) {}
    if (!res.ok || !json.ok) {
      const err = new Error('lead_api_failed');
      err.status = res.status;
      err.code = json.error || ('http_' + res.status);
      throw err;
    }
    return json;
  }

  // Backup secundário: Apps Script → Google Sheets.
  // Fire-and-forget — não atrasa a UX e não bloqueia se falhar.
  function persistLeadToSheets(payload) {
    if (!CONFIG.LEAD_WEBHOOK) return Promise.resolve();
    const fd = new FormData();
    Object.entries(payload).forEach(([k, v]) => {
      if (v !== null && v !== undefined) fd.append(k, String(v));
    });
    return fetch(CONFIG.LEAD_WEBHOOK, {
      method: 'POST',
      body: fd,
      redirect: 'follow',
      keepalive: true,
    }).catch((err) => console.warn('[sheets] backup falhou:', err && err.message));
  }

  // Mensagem humana pra erro vindo da API. Códigos espelham o /api/lead.js.
  function serverErrorMessage(err) {
    const code = (err && err.code) || '';
    if (code === 'name')      return 'Nome inválido. Confere e tenta de novo.';
    if (code === 'cpf')       return 'CPF inválido. Confere e tenta de novo.';
    if (code === 'phone')     return 'Número de WhatsApp inválido.';
    if (code === 'email')     return 'E-mail inválido. Confere e tenta de novo.';
    if (code === 'sfmc_auth' || code === 'sfmc_de' || code === 'sfmc_send') {
      return 'Não conseguimos registrar agora. Tenta de novo em alguns segundos.';
    }
    return 'Ops, algo deu errado. Tenta de novo em instantes.';
  }

  function showFormServerError(form, message) {
    let box = form.querySelector('.form__server-error');
    if (!box) {
      box = document.createElement('p');
      box.className = 'form__server-error';
      box.setAttribute('role', 'alert');
      // Estilo inline pra não exigir mudança no styles.css
      box.style.cssText = 'margin:8px 0 0;padding:10px 12px;border-radius:8px;'
        + 'background:rgba(255,82,82,0.12);color:#ff5252;'
        + 'border:1px solid rgba(255,82,82,0.4);font-size:0.9em;';
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) form.insertBefore(box, submitBtn);
      else form.appendChild(box);
    }
    box.textContent = message;
  }

  function clearFormServerError(form) {
    const box = form.querySelector('.form__server-error');
    if (box) box.remove();
  }

  function showSuccessModal() {
    const modal = document.getElementById('success-modal');
    if (!modal) return;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    // Move o foco para dentro do modal — leitor de tela anuncia o conteúdo
    const inner = modal.querySelector('.success-modal__inner');
    if (inner) inner.focus();
  }

  function bindForms() {
    document.querySelectorAll('form.lead-form').forEach((form) => {
      // Limpa o erro do campo assim que o usuário começa a corrigir
      form.querySelectorAll('input, select').forEach((field) => {
        if (field.classList.contains('honeypot')) return;
        const handler = () => { if (field.classList.contains('has-error')) clearError(field); };
        field.addEventListener('input', handler);
        field.addEventListener('change', handler);
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearFormServerError(form);

        // Honeypot — bot preencheu o campo invisível? descarta silenciosamente.
        const honeypot = form.querySelector('.honeypot');
        if (honeypot && honeypot.value) {
          trackEvent('SpamBlocked', { source: form.dataset.form || 'unknown' });
          return;
        }

        if (!validateForm(form)) return;

        const formData = new FormData(form);
        const name = (formData.get('name') || '').toString().trim();
        const phone = (formData.get('phone') || '').toString().trim();
        const phoneDigits = phone.replace(/\D/g, '');
        const cpfRaw = (formData.get('cpf') || '').toString().trim();
        const cpfDigits = cpfRaw.replace(/\D/g, '');
        const cpf = maskCPF(cpfDigits);
        const email = (formData.get('email') || '').toString().trim().toLowerCase();
        const trades = (formData.get('trades') || '').toString();
        const broker = (formData.get('broker') || '').toString();

        const payload = {
          name,
          phone,
          phoneDigits,
          cpf,                                             // 000.000.000-00
          cpfDigits,                                       // 11 dígitos
          email,
          trades,                                          // sim | comecando | ja_operei | nao
          tradesLabel: TRADES_LABEL[trades] || trades,
          broker,                                          // xp | rico | clear | ...
          brokerLabel: BROKER_LABEL[broker] || broker,
          source: form.dataset.form || 'unknown',          // hero | final
          variant: document.documentElement.dataset.abVariant,
          referrer: document.referrer || null,
          url: window.location.href,
          userAgent: navigator.userAgent,
          submittedAt: new Date().toISOString(),
        };

        // Estado de loading: desabilita o botão e mostra spinner inline
        const btn = form.querySelector('button[type="submit"]');
        if (btn) {
          btn.disabled = true;
          btn.classList.add('is-loading');
        }

        // Envio primário → /api/lead → SFMC Data Extension.
        // Aguarda confirmação antes de declarar sucesso.
        try {
          await postLeadToApi({ name, cpfDigits, phoneDigits, email });
        } catch (err) {
          console.error('[lead] api falhou:', err && (err.code || err.message));
          showFormServerError(form, serverErrorMessage(err));
          if (btn) {
            btn.disabled = false;
            btn.classList.remove('is-loading');
          }
          trackEvent('LeadError', { source: payload.source, code: err && err.code });
          return; // não mostra modal, não limpa form, não redireciona
        }

        // Tracking de conversão (só dispara em sucesso real)
        trackEvent('Lead', { source: payload.source });
        trackEvent('CompleteRegistration', { source: payload.source });

        // Backup paralelo no Google Sheets (não bloqueia)
        persistLeadToSheets(payload);

        // Sucesso visual — modal cobre o form, depois redireciona pro WhatsApp
        showSuccessModal();
        try { form.reset(); } catch (_) {}

        await new Promise((r) => setTimeout(r, 1200));
        window.location.href = buildWhatsAppLink({ name, trades, broker });
      });
    });
  }

  /* -----------------------------------------------------------
     7. COUNTDOWN — Tempo restante até o evento
     ----------------------------------------------------------- */
  function pad(n) { return String(n).padStart(2, '0'); }

  /* Flip-clock: substitui textContent por estrutura "current/next"
     e anima a transição quando o dígito muda.
     Inicializa lazy na primeira chamada por elemento. */
  function setFlipNumber(id, value) {
    const host = document.getElementById(id);
    if (!host) return;
    const padded = pad(value);

    // Primeira chamada: monta a estrutura interna (uma vez por elemento)
    if (!host.querySelector('.flip-digit')) {
      host.innerHTML = padded
        .split('')
        .map(d => `<span class="flip-digit">`
                + `<span class="flip-digit__face flip-digit__face--current">${d}</span>`
                + `<span class="flip-digit__face flip-digit__face--next">${d}</span>`
                + `</span>`)
        .join('');
      return;
    }

    const digits = host.querySelectorAll('.flip-digit');
    padded.split('').forEach((d, i) => flipDigitTo(digits[i], d));
  }

  function flipDigitTo(digit, value) {
    const current = digit.querySelector('.flip-digit__face--current');
    const next    = digit.querySelector('.flip-digit__face--next');
    if (current.textContent === value) return;

    next.textContent = value;
    digit.classList.remove('is-flipping');
    void digit.offsetWidth; // força reflow pra reanimar
    digit.classList.add('is-flipping');

    // Após a animação terminar, sincroniza o estado
    setTimeout(() => {
      current.textContent = value;
      digit.classList.remove('is-flipping');
    }, 500);
  }

  function updateCountdown() {
    const target = new Date(resolveEventDate()).getTime();
    const now = Date.now();
    let diff = Math.max(0, target - now);

    const days = Math.floor(diff / (1000 * 60 * 60 * 24)); diff -= days * 86400000;
    const hours = Math.floor(diff / (1000 * 60 * 60));     diff -= hours * 3600000;
    const mins = Math.floor(diff / (1000 * 60));           diff -= mins * 60000;
    const secs = Math.floor(diff / 1000);

    setFlipNumber('cd-days',  days);
    setFlipNumber('cd-hours', hours);
    setFlipNumber('cd-mins',  mins);
    setFlipNumber('cd-secs',  secs);

    // Mini-countdown no nav — versão compacta, atualiza a cada minuto
    const navEl = document.getElementById('nav-cd-value');
    if (navEl) {
      const compact = days > 0
        ? `${days}d ${pad(hours)}h ${pad(mins)}m`
        : (hours > 0 ? `${pad(hours)}h ${pad(mins)}m` : `${pad(mins)}m ${pad(secs)}s`);
      navEl.textContent = compact;
    }
  }

  function renderEventDate() {
    const el = document.getElementById('event-date');
    if (!el) return;
    const date = new Date(resolveEventDate());
    const formatter = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      hour: '2-digit',
      minute: '2-digit',
    });
    const formatted = formatter.format(date);
    // Mantém o ícone svg original e troca apenas o texto
    el.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
      <span>${formatted.charAt(0).toUpperCase() + formatted.slice(1)}</span>
    `;
  }

  /* -----------------------------------------------------------
     8. REVEAL ON SCROLL — Anima entrada das seções
     ----------------------------------------------------------- */
  function bindReveal() {
    const targets = document.querySelectorAll(
      '.section, .pain-card, .solution-card, .benefit, .testimonial, .metric, .countdown__cell'
    );
    targets.forEach((el) => el.classList.add('reveal'));

    if (!('IntersectionObserver' in window)) {
      // Fallback — mostra tudo
      targets.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    targets.forEach((el) => observer.observe(el));
  }

  /* -----------------------------------------------------------
     9. STICKY CTA — Aparece após sair da hero
     ----------------------------------------------------------- */
  function bindStickyCta() {
    const sticky = document.getElementById('sticky-cta');
    const hero = document.querySelector('.hero');
    if (!sticky || !hero) return;

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          sticky.classList.remove('is-visible');
        } else {
          sticky.classList.add('is-visible');
        }
      });
    }, { threshold: 0 });

    observer.observe(hero);

    // Tracking — clicou no sticky CTA
    sticky.addEventListener('click', () => {
      trackEvent('CTA_Click', { location: 'sticky' });
    });
  }

  /* -----------------------------------------------------------
     10. UI DETALHES MENORES
     ----------------------------------------------------------- */
  function setYear() {
    const el = document.getElementById('year');
    if (el) el.textContent = new Date().getFullYear();
  }

  // Anima números das métricas quando entram em viewport.
  // Lê o valor final do data-count e conta de 0 até ele em ~1.2s.
  function bindCounters() {
    const els = document.querySelectorAll('[data-count]');
    if (!els.length) return;

    const animate = (el) => {
      const target = parseInt(el.dataset.count, 10);
      if (Number.isNaN(target)) return;
      const original = el.textContent;
      const suffix = original.replace(/[\d.]/g, ''); // mantém "+", "k", etc
      const duration = 1200;
      const start = performance.now();

      const tick = (now) => {
        const elapsed = now - start;
        const progress = Math.min(elapsed / duration, 1);
        // Easing out (rápido no início, desacelera no fim)
        const eased = 1 - Math.pow(1 - progress, 3);
        const value = Math.floor(target * eased);
        el.textContent = value.toLocaleString('pt-BR') + suffix;
        if (progress < 1) requestAnimationFrame(tick);
        else el.textContent = original; // garante o valor final exato
      };
      requestAnimationFrame(tick);
    };

    if (!('IntersectionObserver' in window)) {
      els.forEach(animate);
      return;
    }
    const obs = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animate(entry.target);
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.4 });
    els.forEach((el) => obs.observe(el));
  }

  // Brand → scroll suave para o topo, sem alterar a URL nem disparar warning
  // de "Unsafe attempt to load URL" no contexto file://
  function bindScrollTop() {
    document.querySelectorAll('[data-scroll-top]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  /* -----------------------------------------------------------
     INIT
     ----------------------------------------------------------- */
  function init() {
    applyHeadlineVariant();
    bindPhoneMasks();
    bindCpfMasks();
    bindForms();
    renderEventDate();
    updateCountdown();
    setInterval(updateCountdown, 1000);
    bindReveal();
    bindStickyCta();
    bindCounters();
    bindScrollTop();
    setYear();

    // Tracking — visualização da página
    trackEvent('ViewContent', { content_name: 'landing_profissao_trader' });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
