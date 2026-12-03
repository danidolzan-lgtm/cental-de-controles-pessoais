/* 03/12/2026: Agenda de notícias online para os Checklists (OB, B3 e Forex).
   Botão "Atualizar notícias": busca o calendário econômico da semana (Forex Factory),
   pega só as de ALTO impacto dos EUA, Zona do Euro e Inglaterra, passa para o horário de Brasília
   e grava neste aparelho e na sua conta (vale para os 3 checklists, no PC e no celular).
   Também atualiza sozinho ao abrir, se a última busca tiver mais de 6 horas.
   Uso nas páginas: AGN.dia("2026-12-04") -> [{t:"10:30",n:"Payroll (emprego dos EUA)"}] ou null se a semana ainda não foi buscada. */
(function () {
  var LSK = "mc.agendaOnline", FONTE = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
  /* 03/12/2026: 1º o intermediário próprio (Google Apps Script "Agenda Notícias", guarda 30 min); os gratuitos ficam só de reserva */
  var APPS = "https://script.google.com/macros/s/AKfycbwNfFqVpFO60rlvLw0YmJQSu1br9lty7gyyH--peUFzp8BBhDzs1O4UuJ66aei4ILJ9vQ/exec";
  var PROXIES = [
    function () { return { url: APPS, tipo: "raw" }; },
    function (u) { return { url: "https://api.cors.lol/?url=" + encodeURIComponent(u), tipo: "raw" }; },
    function (u) { return { url: "https://api.allorigins.win/get?url=" + encodeURIComponent(u), tipo: "allorigins" }; },
    function (u) { return { url: u, tipo: "raw" }; }
  ];
  var PAIS = { USD: "EUA", EUR: "Zona do Euro", GBP: "Inglaterra" };
  /* nomes em português (o que não estiver aqui aparece como "País: nome original") */
  var NOMES = [
    [/^Non-Farm Employment Change$/i, "Payroll (emprego dos EUA)", "USD"],
    [/^ADP Non-Farm Employment Change$/i, "ADP (emprego privado dos EUA)", "USD"],
    [/^Unemployment Rate$/i, "Taxa de desemprego dos EUA", "USD"],
    [/^Average Hourly Earnings/i, "Salário por hora dos EUA", "USD"],
    [/^Unemployment Claims$/i, "Pedidos de seguro-desemprego dos EUA", "USD"],
    [/^(Core )?CPI/i, "CPI (inflação dos EUA)", "USD"],
    [/^(Core )?PPI/i, "PPI (inflação do produtor dos EUA)", "USD"],
    [/^(Core )?PCE/i, "PCE (inflação dos EUA)", "USD"],
    [/^(Core )?Retail Sales/i, "Vendas no varejo dos EUA", "USD"],
    [/GDP/i, "PIB dos EUA", "USD"],
    [/^ISM Manufacturing/i, "ISM industrial dos EUA", "USD"],
    [/^ISM Services/i, "ISM de serviços dos EUA", "USD"],
    [/^JOLTS/i, "JOLTS (vagas de emprego dos EUA)", "USD"],
    [/^Federal Funds Rate$/i, "FOMC: juros dos EUA", "USD"],
    [/^FOMC Statement$/i, "FOMC: comunicado", "USD"],
    [/^FOMC Press Conference$/i, "FOMC: coletiva", "USD"],
    [/^FOMC (Meeting )?Minutes$/i, "Ata do FOMC", "USD"],
    [/^FOMC Economic Projections$/i, "FOMC: projeções", "USD"],
    [/^Fed Chair .* (Speaks|Testifies)$/i, "Fala do presidente do Fed", "USD"],
    [/Beige Book/i, "Livro Bege do Fed", "USD"],
    [/^CB Consumer Confidence$/i, "Confiança do consumidor dos EUA", "USD"],
    [/UoM Consumer Sentiment/i, "Sentimento do consumidor dos EUA (Michigan)", "USD"],
    [/^Main Refinancing Rate$/i, "BCE: juros da Zona do Euro", "EUR"],
    [/^Monetary Policy Statement$/i, "BCE: comunicado", "EUR"],
    [/^ECB Press Conference$/i, "BCE: coletiva", "EUR"],
    [/^ECB President .* Speaks$/i, "Fala da presidente do BCE", "EUR"],
    [/CPI/i, "Inflação da Zona do Euro", "EUR"],
    [/GDP/i, "PIB da Zona do Euro", "EUR"],
    [/^Official Bank Rate$/i, "BoE: juros da Inglaterra", "GBP"],
    [/^(BOE )?Monetary Policy Summary$/i, "BoE: comunicado", "GBP"],
    [/^MPC Official Bank Rate Votes$/i, "BoE: votos dos juros", "GBP"],
    [/^BOE Gov .* Speaks$/i, "Fala do presidente do BoE", "GBP"],
    [/CPI/i, "CPI (inflação da Inglaterra)", "GBP"],
    [/GDP/i, "PIB da Inglaterra", "GBP"],
    [/Claimant Count|Unemployment/i, "Emprego da Inglaterra", "GBP"]
  ];
  function nomePt(ev) {
    for (var i = 0; i < NOMES.length; i++) { var r = NOMES[i]; if (r[2] === ev.country && r[0].test(ev.title)) return r[1]; }
    return PAIS[ev.country] + ": " + ev.title;
  }
  var fmtD = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });
  var fmtH = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hour12: false });

  var st = { dias: {}, cob: {}, em: 0 };
  try { var s = JSON.parse(localStorage.getItem(LSK) || "null"); if (s && s.dias) st = s; } catch (e) {}
  var ouvintes = [];
  function avisa() { ouvintes.forEach(function (f) { try { f(); } catch (e) {} }); }
  function grava(nuvem) {
    try { localStorage.setItem(LSK, JSON.stringify(st)); } catch (e) {}
    if (nuvem && window.claude) window.claude.use("db").then(function (d) { if (d && d.app) d.app("geral").doc("config/agenda").set(st).catch(function () {}); }).catch(function () {});
  }
  /* lê a versão da conta (pode ter sido atualizada no outro aparelho) */
  setTimeout(function () {
    if (!window.claude) return;
    window.claude.use("db").then(function (d) {
      if (!d || !d.app) return;
      d.app("geral").doc("config/agenda").get().then(function (x) {
        var c = x.exists ? x.data() : null;
        if (c && c.dias && (+c.em || 0) > (+st.em || 0)) { st = c; grava(false); avisa(); }
        if (Date.now() - (+st.em || 0) > 6 * 3600 * 1000) atualizar(true);
      }).catch(function () { if (Date.now() - (+st.em || 0) > 6 * 3600 * 1000) atualizar(true); });
    }).catch(function () {});
  }, 1200);

  async function baixar() {
    var erro = "";
    for (var i = 0; i < PROXIES.length; i++) {
      var p = PROXIES[i](FONTE + "?t=" + Math.floor(Date.now() / 600000));
      try {
        var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 15000);
        var r = await fetch(p.url, { cache: "no-store", signal: ctl.signal }); clearTimeout(to);
        if (!r.ok) { erro = "HTTP " + r.status; continue; }
        var txt = await r.text(), j;
        if (p.tipo === "allorigins") { txt = (JSON.parse(txt) || {}).contents || ""; }
        try { j = JSON.parse(txt); } catch (e) { erro = "resposta inválida"; continue; }
        if (Array.isArray(j) && j.length) return j;
        erro = "lista vazia";
      } catch (e) { erro = e.message || String(e); }
    }
    throw new Error(erro || "sem resposta");
  }
  var rodando = null;
  function atualizar(silencioso) {
    if (rodando) return rodando;
    rodando = (async function () {
      try {
        var lista = await baixar();
        var dias = {}, cob = {};
        /* a semana inteira (dom a sáb) fica "coberta", mesmo nos dias sem notícia forte */
        lista.forEach(function (ev) { var dt = new Date(ev.date); if (!isNaN(dt)) cob[fmtD.format(dt)] = 1; });
        var ks = Object.keys(cob).sort();
        if (ks.length) { var a = new Date(ks[0] + "T12:00:00"), b = new Date(ks[ks.length - 1] + "T12:00:00"); for (var d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) cob[fmtD.format(d)] = 1; }
        lista.forEach(function (ev) {
          if (ev.impact !== "High" || !PAIS[ev.country]) return;
          var dt = new Date(ev.date); if (isNaN(dt)) return;
          var ds = fmtD.format(dt), t = fmtH.format(dt), n = nomePt(ev);
          var L = dias[ds] = dias[ds] || [], g = L.find(function (x) { return x.t === t; });
          if (!g) L.push({ t: t, n: n }); else if (g.n.split(" + ").indexOf(n) < 0) g.n += " + " + n;
        });
        Object.keys(dias).forEach(function (k) { dias[k].sort(function (x, y) { return x.t < y.t ? -1 : 1; }); });
        /* junta com o que já tinha (semanas anteriores) e guarda só os últimos ~70 dias */
        var lim = fmtD.format(new Date(Date.now() - 70 * 864e5));
        Object.keys(cob).forEach(function (k) { delete st.dias[k]; st.cob[k] = 1; });
        Object.keys(dias).forEach(function (k) { st.dias[k] = dias[k]; });
        Object.keys(st.cob).forEach(function (k) { if (k < lim) { delete st.cob[k]; delete st.dias[k]; } });
        st.em = Date.now(); grava(true); avisa();
        if (!silencioso && window.ui && ui.toast) ui.toast("✓ Notícias atualizadas");
        return true;
      } catch (e) {
        if (!silencioso && window.ui && ui.toast) ui.toast("Não consegui buscar as notícias agora (" + (e.message || e) + "). Tente de novo em alguns minutos.", 1);
        return false;
      } finally { rodando = null; avisa(); }
    })();
    avisa();
    return rodando;
  }
  function quando() {
    if (!st.em) return "ainda não buscou";
    var d = new Date(st.em), hj = fmtD.format(new Date()) === fmtD.format(d);
    return "atualizado " + (hj ? "hoje" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })) + " às " + fmtH.format(d);
  }
  /* HTML do botão + "atualizado às…", para colocar no quadro das sessões */
  function barra() {
    return "<div class='agn-bar'><button type='button' class='agn-btn' data-agn='1'" + (rodando ? " disabled" : "") + ">" + (rodando ? "<span class='ui-spin'></span>Buscando…" : "↻ Atualizar notícias") + "</button><small>" + quando() + " · Forex Factory (alto impacto EUA, Euro e Inglaterra)</small></div>";
  }
  document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-agn]"); if (b) { e.preventDefault(); atualizar(false); } });
  var css = document.createElement("style");
  css.textContent = ".agn-bar{flex-basis:100%;display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:4px}" +
    ".agn-btn{appearance:none;font:inherit;font-size:.82rem;font-weight:600;border:1px solid var(--accent,#2563EB);color:var(--accent,#2563EB);background:var(--surface,#fff);border-radius:8px;padding:6px 12px;cursor:pointer;white-space:nowrap}" +
    ".agn-btn:hover{background:var(--accent,#2563EB);color:#fff}.agn-btn[disabled]{opacity:.7;cursor:default}" +
    ".agn-bar small{color:var(--muted,#58668A);font-size:.76rem}";
  (document.head || document.documentElement).appendChild(css);

  window.AGN = {
    dia: function (ds) { return st.cob[ds] ? (st.dias[ds] || []).map(function (x) { return { t: x.t, n: x.n }; }) : null; },
    atualizar: atualizar, barra: barra, quando: quando,
    aoMudar: function (f) { ouvintes.push(f); }
  };
})();
