# Profissão Trader — Landing Page

Landing page de alta conversão para captação de leads (nome + WhatsApp) do curso gratuito ao vivo com Fabricio Gonçalvez.

## Stack

HTML + CSS + JavaScript puro. Zero dependências, zero build step. Carrega instantâneo.

## Estrutura

```
Profissão Trader/
├── index.html        # Página única com todas as seções
├── styles.css        # Sistema de design preto + verde (estética trading)
├── script.js         # Máscara, validação, countdown, A/B test, tracking
├── apps-script.gs    # Endpoint Google Apps Script — grava leads na planilha
└── README.md
```

## Seções implementadas

1. **Hero** — Headline + subheadline + formulário acima da dobra
2. **Dor** — 3 dores do público + ponte emocional
3. **Solução** — Aula ao vivo, método simples, aplicação prática
4. **Benefícios** — 4 cards com o que o aluno aprende
5. **Autoridade** — Sobre Fabricio + métricas placeholder
6. **Prova social** — 3 depoimentos + faixa de números
7. **Urgência** — Countdown ao vivo + data do evento
8. **CTA final** — Formulário repetido
9. **Footer** — Disclaimer CVM + copyright
10. **Sticky CTA mobile** — Botão fixo no rodapé (só mobile)

---

## Configuração antes do deploy

Toda a configuração está no topo do [script.js](script.js#L11) no objeto `CONFIG`.

### 1. WhatsApp do Fabricio

```js
WHATSAPP_NUMBER: '5511999999999',
```

Formato: `55` (Brasil) + DDD + número, sem espaços, sem `+`, sem traços.

### 2. Mensagem padrão pré-preenchida

```js
WHATSAPP_MESSAGE: 'Olá, quero participar do curso Profissão Trader',
```

O nome do lead é concatenado automaticamente — fica: `"Olá, quero participar do curso Profissão Trader (Meu nome é João)"`.

### 3. Data do próximo evento

```js
EVENT_DATE: '2026-05-08T20:00:00-03:00',
```

ISO 8601 com timezone `-03:00` (Brasília). O countdown e a frase "Data e horário" usam essa variável. Atualize antes de cada nova turma.

> Por padrão, se você não definir nada, o script calcula automaticamente a próxima quinta-feira às 20h.

### 4. Link do grupo do WhatsApp

```js
WHATSAPP_GROUP_LINK: 'https://chat.whatsapp.com/AbCdEf...',
```

Como pegar o link: abra o grupo no WhatsApp → toque no nome do grupo → "Convidar via link" → "Copiar link". Cole em `WHATSAPP_GROUP_LINK`.

Após o submit, o lead é redirecionado direto pro grupo oficial. Se você deixar a string `COLE_O_LINK_DO_GRUPO_AQUI` (default), o script cai no fallback `WHATSAPP_NUMBER` (chat individual com mensagem qualificada).

### 5. Google Sheets (gravação automática dos leads)

Setup completo, sem servidor, em ~5 minutos.

**1. Crie uma planilha**
- [sheets.new](https://sheets.new) → renomeie para "Profissão Trader · Leads".

**2. Cole o Apps Script**
- Na planilha, menu **Extensões → Apps Script**.
- Apague o `function myFunction() {}` que vem por padrão.
- Cole o conteúdo de [apps-script.gs](apps-script.gs).
- Salve (💾 ou `Ctrl+S`).

**3. Publique como Web App**
- Botão azul **Implantar → Nova implantação**.
- Engrenagem ⚙ ao lado de "Selecionar tipo" → **Web app**.
- Em "Executar como": **Eu (seu email)**.
- Em "Quem tem acesso": **Qualquer pessoa**.
- **Implantar** → conceda as permissões solicitadas (a primeira vez pede confirmação por ser script seu).
- Copie a **URL do Web App** — termina em `/exec`.

**4. Cole no script.js**
```js
LEAD_WEBHOOK: 'https://script.google.com/macros/s/AKfy.../exec',
```

**5. Teste**
- Abra a landing local, preencha o formulário, envie.
- Volte na planilha → deve aparecer uma nova linha com nome, WhatsApp, "já opera?", corretora, origem, variante A/B etc.

> Se mudar o `apps-script.gs` depois, é preciso **Implantar → Gerenciar implantações → editar (lápis) → Nova versão → Implantar**. Só salvar não atualiza o endpoint público.

**Payload enviado** (caso queira plugar em n8n/Make/CRM no lugar do Sheets):

```json
{
  "name": "João",
  "phone": "(11) 99999-9999",
  "phoneDigits": "11999999999",
  "trades": "comecando",
  "tradesLabel": "Estou começando agora",
  "broker": "xp",
  "brokerLabel": "XP",
  "source": "hero",
  "variant": "0",
  "referrer": "https://www.instagram.com/...",
  "url": "https://profissaotrader.com.br/",
  "userAgent": "...",
  "submittedAt": "2026-04-27T19:00:00.000Z"
}
```

> **Nota técnica**: o POST é enviado como `FormData` (multipart). Apps Script entrega os campos parseados em `e.parameter` — sem preflight CORS, sem `JSON.parse`. O endpoint também aceita `Content-Type: application/json` no body (fallback) caso você queira plugar n8n/Make sem usar a landing como cliente.

---

## Integração Salesforce Marketing Cloud (opcional)

Além de gravar na planilha, o `apps-script.gs` também envia o lead pra uma Data Extension do SFMC. Útil pra disparar e-mail/SMS automatizado pelo Journey Builder.

**Setup** (uma vez):

1. No editor Apps Script → ⚙️ **Project Settings → Script Properties**
2. Adicione:

| Property | Valor |
|---|---|
| `SFMC_CLIENT_ID` | Client ID do Installed Package |
| `SFMC_CLIENT_SECRET` | Client Secret (NUNCA commitar no código) |
| `SFMC_AUTH_URL` | `https://<TENANT>.auth.marketingcloudapis.com` |
| `SFMC_REST_URL` | `https://<TENANT>.rest.marketingcloudapis.com` |
| `SFMC_DE_KEY` | Key da Data Extension de destino |
| `SFMC_ENABLED` | `true` (apague pra desligar sem mexer no código) |

3. Mapeamento das colunas (Nome / Telefone / Experiência / Corretora) está em `buildSfmcRow_()` no `apps-script.gs`. Ajuste se a sua DE tiver outros nomes.
4. Pra testar isolado, no editor escolha a função `testSFMC` no dropdown e clique ▶ Executar. Confira `Resultado: {"ok":true}` em **Execuções**.

**Como funciona**: token cacheado por 18min via `CacheService`, reauth automático em HTTP 401, falha no SFMC não bloqueia o submit (planilha é fonte primária).

**Rate limit**: o endpoint tem dois limites:
- **30 submits/minuto globais** (anti-flood)
- **1 submit por (telefone + primeiro nome) a cada 60s** (anti-dedupe)

---

## Tracking (Pixel + Google Analytics)

Os snippets estão prontos no `<head>` do [index.html](index.html#L25), apenas comentados. Para ativar:

### Google Analytics 4

1. Pegue seu Measurement ID (`G-XXXXXXXXXX`) no GA.
2. Descomente o bloco `<!-- GA -->` no `index.html`.
3. Substitua `G-XXXXXXXXXX` pelo seu ID nos dois lugares.

### Meta (Facebook) Pixel

1. Pegue seu Pixel ID no Gerenciador de Eventos do Meta.
2. Descomente o bloco `<!-- Meta Pixel -->` no `index.html`.
3. Substitua `PIXEL_ID` pelo seu ID.

### Eventos disparados automaticamente

| Evento | Quando dispara | Dados |
|---|---|---|
| `ViewContent` | Page load | `content_name: 'landing_profissao_trader'` |
| `Experiment` | Variação A/B sorteada | `experiment, variant` |
| `Lead` | Form submit válido | `source: 'hero' \| 'final'` |
| `CompleteRegistration` | Form submit válido | `source: 'hero' \| 'final'` |
| `CTA_Click` | Clique no sticky CTA mobile | `location: 'sticky'` |

Use o evento `Lead` como conversão principal nas campanhas (Meta Ads e Google Ads).

---

## Teste A/B de headline

O script rotaciona automaticamente entre 4 variações de headline e armazena a variação no `localStorage` (estável por usuário). Editáveis em [script.js:38](script.js#L38):

```js
HEADLINE_VARIANTS: [
  { headline: '...', sub: '...' },
  ...
]
```

A variação ativa fica em `document.documentElement.dataset.abVariant` e é enviada junto com o lead — você consegue medir conversão por variante no CRM ou GA.

Para fixar uma variante (ex.: rodar só a vencedora):

```js
HEADLINE_VARIANTS: [
  { headline: '<sua headline vencedora>', sub: '...' },
],
```

---

## Otimizar foto do Fabricio

A landing serve `<picture>` com **6 variantes** da foto (3 webp + 3 jpg em larguras 600/900/1200). O browser escolhe a melhor pro tamanho da tela. Reduz o LCP em mobile em ~200ms.

**Como gerar as variantes a partir do `fabricio.jpeg`:**

Online (mais fácil — sem instalar nada):

1. Abra https://squoosh.app
2. Arraste `fabricio.jpeg`
3. No painel direito: WebP, qualidade ~80, "Resize → 600px de largura". Baixe como `fabricio-600.webp`
4. Repita pra **900** e **1200** de largura
5. Repita os 3 também em formato **MozJPEG** qualidade 80 (`fabricio-600.jpg`, `-900.jpg`, `-1200.jpg`)

Local (se tiver `cwebp`/`magick` instalado):

```bash
# webp
cwebp -q 80 -resize 600 0 fabricio.jpeg -o fabricio-600.webp
cwebp -q 80 -resize 900 0 fabricio.jpeg -o fabricio-900.webp
cwebp -q 80 -resize 1200 0 fabricio.jpeg -o fabricio-1200.webp

# jpeg fallback (mozjpeg encoder dá ~20% menor)
magick fabricio.jpeg -resize 600x  -quality 80 fabricio-600.jpg
magick fabricio.jpeg -resize 900x  -quality 80 fabricio-900.jpg
magick fabricio.jpeg -resize 1200x -quality 80 fabricio-1200.jpg
```

Os arquivos vão pra raiz da pasta. O HTML já está apontando pra eles — assim que existirem, o browser passa a usar.

---

## Personalização rápida

| Quero alterar... | Onde mexer |
|---|---|
| Foto do Fabricio | [index.html](index.html) — buscar `photo-placeholder` e substituir por `<img src="fabricio.jpg" />` |
| Depoimentos | [index.html](index.html) — buscar `<article class="testimonial">` |
| Métricas (alunos, anos) | [index.html](index.html) — buscar `class="metric"` |
| Cor de destaque (verde) | [styles.css:62](styles.css#L62) — variáveis `--green`, `--green-bright` |
| Datas do evento | `CONFIG.EVENT_DATE` em [script.js](script.js) |

---

## Deploy

Por ser estático (HTML/CSS/JS puro), funciona em qualquer host:

- **Vercel** — `vercel deploy` na pasta
- **Netlify** — drag & drop da pasta no painel
- **Cloudflare Pages** — conectar no GitHub
- **GitHub Pages** — push do repo + ativar Pages
- **Hostinger / KingHost** — FTP da pasta

Recomendado: **Vercel** ou **Cloudflare Pages** (CDN global, HTTPS automático, cache otimizado).

---

## Performance

- **0 dependências de JS** (sem React, sem jQuery)
- **Fontes via Google Fonts** com `preconnect` para reduzir latência
- **SVG inline** em todos os ícones (zero requests extras)
- **CSS único** (~13kb minificado estimado)
- **JS único** (~6kb minificado estimado)
- **Imagens**: nenhuma por padrão — quando adicionar foto do Fabricio, use WebP e `loading="lazy"`

Lighthouse esperado: **95+** em mobile e desktop sem otimizações adicionais.

---

## Compliance (CVM)

Já incluído no footer:

> Operações no mercado financeiro envolvem riscos. Resultados passados não garantem resultados futuros. Este conteúdo é educacional e não constitui recomendação de investimento.

**Antes de rodar tráfego pago**, verifique:
- Não use palavras como "garantido", "lucro certo", "renda garantida" no copy
- Não publique resultados específicos sem print/comprovação real
- Mantenha o disclaimer visível em todas as páginas

---

## Próximos passos sugeridos

1. **Subir foto real do Fabricio** na seção de autoridade
2. **Coletar 5–10 depoimentos reais em vídeo** e substituir os placeholders
3. **Plugar o webhook** com seu CRM (n8n para automatizar Whatsapp)
4. **Rodar tráfego pago** com a variante A/B mais forte
5. **Configurar pixel** e gerar lookalike a partir dos leads convertidos

---

## Funil completo

```
Tráfego (Instagram Ads / Influencers / Comunidades)
        ↓
Landing Page (esta)
        ↓
WhatsApp (mensagem pré-preenchida)
        ↓
Aula ao vivo (2h)
        ↓
Oferta do curso pago
```

A landing é o ponto mais sensível — toda otimização aqui multiplica todos os passos seguintes.
