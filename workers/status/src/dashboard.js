// Page « Fréquentation » (/app/frequentation), réservée à Selim : la coquille HTML et ses styles.
// Les données arrivent de /app/api/stats et sont affichées par /app/stats.js ; les noms des projets
// viennent de js/data.js du portfolio. Vue « Musique » : le site miles.selim.ovh, morceau par morceau.
const CSS = `
@font-face{font-family:"Inter";src:url(/inter.woff2) format("woff2");font-weight:100 900;font-style:normal;font-display:swap}
:root{
  --ink:#0C1A45;--navy:#1E3A8A;--signal:#7DD3FC;
  --paper:#F4F6FB;--surface:#FFFFFF;--line:#E3E8F1;--text:#0F172A;--muted:#5B667A;--faint:#D8DFEA;
  --ok:#16A34A;--bad:#E11D48;--bar:#1E3A8A;--bar-soft:rgba(30,58,138,.1);
  --radius:18px;color-scheme:light;
}
@media (prefers-color-scheme:dark){
  :root{--paper:#091231;--surface:#0E1940;--line:rgba(148,163,184,.16);--text:#E7EBF6;--muted:#98A4C0;--faint:#26335E;
    --ok:#22C55E;--bad:#FB7185;--bar:#7DD3FC;--bar-soft:rgba(125,211,252,.13);color-scheme:dark}
}
*{box-sizing:border-box;margin:0}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{font-family:"Inter",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--paper);color:var(--text);font-size:15px;line-height:1.5;
  -webkit-font-smoothing:antialiased;font-feature-settings:"cv11","ss01"}
.kpis dd,.meter b,.num,.c-time,.share b,.rank li span:last-child,.mini li span:last-child,.legend span:last-child,.big,.tip,.axis{font-variant-numeric:tabular-nums}
.nw{white-space:nowrap}
a{color:inherit}
button{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--signal);outline-offset:3px;border-radius:6px}
.wrap{width:min(1120px,100% - 40px);margin-inline:auto}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* Bandeau : le même écran de moniteur que la page de statut */
.band{color:#fff;padding:22px 0 26px;background:radial-gradient(900px 480px at 88% -18%,rgba(56,120,255,.38),transparent 62%),
  radial-gradient(700px 360px at -8% 118%,rgba(45,212,191,.13),transparent 60%),var(--ink)}
.top{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px 16px}
.brand{display:inline-flex;align-items:center;gap:12px;text-decoration:none;font-weight:600;font-size:15px}
.mono{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.16);font-weight:700;font-size:14px}
.links{display:flex;gap:6px;align-items:center}
.links a,.links button{all:unset;cursor:pointer;color:rgba(255,255,255,.78);font-size:14.5px;font-weight:500;padding:8px 12px;border-radius:999px;transition:background .2s,color .2s}
.links a:hover,.links button:hover{color:#fff;background:rgba(255,255,255,.09)}
.links [aria-current=page]{color:#fff;background:rgba(255,255,255,.12)}
.links a:focus-visible,.links button:focus-visible{outline:2px solid var(--signal)}
.intro{display:flex;align-items:flex-end;justify-content:space-between;gap:18px 28px;flex-wrap:wrap;margin-top:clamp(30px,5vw,52px)}
h1{font-size:clamp(2rem,4.6vw,3.1rem);line-height:1.04;font-weight:650;letter-spacing:-.036em}
.lede{margin-top:10px;color:rgba(255,255,255,.72);max-width:62ch}
.tabs{display:inline-flex;padding:4px;border-radius:999px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14)}
.tabs button{all:unset;cursor:pointer;padding:8px 14px;border-radius:999px;font-size:14px;font-weight:550;color:rgba(255,255,255,.76);transition:background .2s,color .2s}
.tabs button[aria-pressed=true]{background:#fff;color:var(--ink)}
.tabs button:focus-visible{outline:2px solid var(--signal)}
.ctrl{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.live{display:inline-flex;align-items:center;gap:9px;margin-top:12px;font-size:13.5px;color:rgba(255,255,255,.82)}
.live[hidden]{display:none}
.live i{width:8px;height:8px;border-radius:50%;background:#4ADE80;animation:pouls 2s ease-out infinite}
.live.idle i{background:rgba(255,255,255,.42);animation:none}
@keyframes pouls{0%{box-shadow:0 0 0 0 rgba(74,222,128,.55)}70%{box-shadow:0 0 0 8px rgba(74,222,128,0)}100%{box-shadow:0 0 0 0 rgba(74,222,128,0)}}
.kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));margin-top:28px;border-top:1px solid rgba(255,255,255,.13)}
.kpis>div{padding:18px 16px 2px 0;display:flex;flex-direction:column-reverse;justify-content:flex-end;gap:6px}
.kpis dd{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;font-size:clamp(1.9rem,3.3vw,2.6rem);font-weight:650;letter-spacing:-.03em;line-height:1}
.kpis dt{font-size:13.5px;color:rgba(255,255,255,.7)}
.delta{font-size:12.5px;font-weight:600;letter-spacing:0;padding:3px 7px;border-radius:999px;background:rgba(255,255,255,.08)}
.delta.up{color:#86EFAC}.delta.down{color:#FDA4AF}.delta.flat{color:rgba(255,255,255,.6)}
.chart-wrap{position:relative;margin-top:24px}
.chart{display:flex;align-items:flex-end;gap:3px;height:132px}
.chart span{flex:1;height:100%;display:flex;align-items:flex-end;border-radius:4px;background:rgba(255,255,255,.055)}
.chart i{display:block;width:100%;border-radius:4px;background:var(--signal);transition:background .15s}
.chart span.on i,.chart span:hover i{background:#fff}
.tip{position:absolute;bottom:calc(100% - 4px);transform:translateX(-50%);padding:7px 11px;border-radius:9px;background:#fff;color:var(--ink);
  font-size:13px;line-height:1.35;white-space:nowrap;pointer-events:none;box-shadow:0 10px 30px rgba(3,8,30,.35)}
.tip b{font-weight:650}
.axis{display:flex;justify-content:space-between;margin-top:8px;font-size:12px;color:rgba(255,255,255,.6)}
body.locked .tabs,body.locked .kpis,body.locked .chart-wrap,body.locked .axis,body:not(.in) #logout{display:none}

/* Contenu */
main{padding:6px 0 8px}
.block{margin-top:34px}
.block>header{display:flex;align-items:baseline;justify-content:space-between;gap:6px 16px;flex-wrap:wrap;margin-bottom:12px;padding-inline:4px}
.block h2{font-size:18px;font-weight:620;letter-spacing:-.012em}
.block>header p{font-size:13.5px;color:var(--muted)}
.panel{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);overflow:hidden}
.empty{padding:20px 22px;color:var(--muted)}

/* Projets */
.prow{display:grid;grid-template-columns:minmax(0,2.4fr) minmax(0,1.7fr) 70px 92px 48px 48px 104px 18px;align-items:center;gap:16px;padding:14px 20px}
.phead{padding-block:11px;font-size:12.5px;font-weight:550;color:var(--muted);border-bottom:1px solid var(--line)}
.pitem+.pitem{border-top:1px solid var(--line)}
button.prow{width:100%;margin:0;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;transition:background .15s}
button.prow:hover,button.prow[aria-expanded=true]{background:color-mix(in srgb,var(--surface) 93%,var(--navy))}
button.prow:focus-visible{outline:2px solid var(--signal);outline-offset:-2px}
.pname{min-width:0}
.pname strong{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;font-weight:600;font-size:15px;line-height:1.35}
.pname span{display:block;font-size:12.5px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.meter{display:flex;align-items:center;gap:10px;min-width:0}
.meter b{font-weight:650;min-width:3ch;text-align:right}
.meter i{flex:1;height:7px;border-radius:99px;background:var(--bar-soft);overflow:hidden}
.meter i span{display:block;height:100%;border-radius:inherit;background:var(--bar)}
.num{font-weight:600}
.dim{color:var(--muted)}
.spark{display:block;width:104px;height:28px;overflow:visible}
.spark path{fill:none;stroke:var(--bar);stroke-width:1.7;stroke-linejoin:round;stroke-linecap:round}
.spark circle{fill:var(--bar)}
.chev{width:18px;height:18px;color:var(--muted);transition:transform .2s}
[aria-expanded=true] .chev{transform:rotate(180deg)}
.pdetail{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:22px;padding:6px 20px 20px;background:color-mix(in srgb,var(--surface) 93%,var(--navy))}
.pdetail[hidden]{display:none}
.pdetail .note{grid-column:1/-1;font-size:13px;color:var(--muted)}
.mini h3{font-size:12.5px;font-weight:550;color:var(--muted);margin-bottom:6px}
.mini ol{list-style:none;padding:0;display:grid;gap:5px}
.mini li{display:flex;justify-content:space-between;gap:12px;font-size:14px}
.mini li span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mini li span:last-child{font-weight:600}
.s-only,.mini li.xs{display:none}
.cold{border-top:1px solid var(--line)}
.cold summary{cursor:pointer;list-style:none;padding:13px 20px;font-size:14px;color:var(--muted)}
.cold summary::-webkit-details-marker{display:none}
.cold summary::before{content:"";display:inline-block;width:7px;height:7px;margin:0 10px 2px 2px;border-right:1.6px solid currentColor;border-bottom:1.6px solid currentColor;transform:rotate(-45deg);transition:transform .2s}
.cold[open] summary::before{transform:rotate(45deg)}
.cold ul{list-style:none;padding:0 20px 16px;display:flex;flex-wrap:wrap;gap:6px}
.cold li{font-size:13.5px;padding:5px 10px;border-radius:999px;background:var(--bar-soft)}

/* Morceaux (vue Musique) */
.mrow{display:grid;grid-template-columns:minmax(0,2.3fr) minmax(0,1.6fr) 76px 128px 92px 104px 18px;align-items:center;gap:16px;padding:14px 20px}
.mitem+.mitem{border-top:1px solid var(--line)}
button.mrow{width:100%;margin:0;border:0;background:none;font:inherit;color:inherit;text-align:left;cursor:pointer;transition:background .15s}
button.mrow:hover,button.mrow[aria-expanded=true]{background:color-mix(in srgb,var(--surface) 93%,var(--navy))}
button.mrow:focus-visible{outline:2px solid var(--signal);outline-offset:-2px}
.mrow.phead{padding-block:11px}
.tname{display:flex;align-items:center;gap:12px;min-width:0}
.tname img,.tname .ph{width:42px;height:42px;border-radius:8px;object-fit:cover;flex:none;background:var(--bar-soft)}
.tname .pname{flex:1}
.avg b{font-weight:600}
.avg span{display:block;font-size:12.5px;color:var(--muted)}
.hours{display:flex;align-items:flex-end;gap:3px;height:84px;margin-top:6px}
.hours span{flex:1;height:100%;display:flex;align-items:flex-end;border-radius:3px;background:var(--bar-soft)}
.hours i{display:block;width:100%;border-radius:3px;background:var(--bar)}
.haxis{display:flex;justify-content:space-between;margin-top:6px;font-size:12px;color:var(--muted)}

/* Rubriques */
.srow{display:grid;grid-template-columns:150px minmax(0,1fr) 70px 90px;align-items:center;gap:18px;padding:13px 20px}
.srow+.srow{border-top:1px solid var(--line)}
.srow.shead{padding-block:11px;font-size:12.5px;font-weight:550;color:var(--muted);border-bottom:1px solid var(--line)}
.srow.shead+.srow{border-top:0}
.sname{font-weight:600}
.share{display:flex;align-items:center;gap:12px}
.share i{flex:1;height:9px;border-radius:99px;background:var(--bar-soft);overflow:hidden}
.share i span{display:block;height:100%;border-radius:inherit;background:var(--bar)}
.share b{font-weight:650;min-width:4.5ch;text-align:right}

/* Listes classées */
.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}
.grid.two{grid-template-columns:repeat(2,minmax(0,1fr))}
.card{padding:18px 20px}
.card h3{font-size:14px;font-weight:620;margin-bottom:10px}
.card h4{font-size:12.5px;font-weight:550;color:var(--muted);margin:16px 0 6px}
.rank{list-style:none;padding:0;display:grid;gap:3px}
.rank li{position:relative;display:flex;justify-content:space-between;gap:12px;padding:6px 10px;font-size:14px;isolation:isolate}
.rank li i{position:absolute;inset:0 auto 0 0;z-index:-1;border-radius:5px;background:var(--bar-soft)}
.rank li span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rank li span:last-child{font-weight:600}
.split{display:flex;height:12px;border-radius:99px;overflow:hidden;background:var(--bar-soft);gap:2px}
.split span{display:block;height:100%}
.legend{display:grid;gap:6px;margin-top:12px;font-size:14px}
.legend div{display:flex;justify-content:space-between;gap:10px}
.legend i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:8px}
.big{font-size:30px;font-weight:650;letter-spacing:-.03em;line-height:1.1}
.big+p{font-size:13.5px;color:var(--muted);margin-top:2px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:6px}

/* Connexion */
.login{padding:24px 26px;display:grid;gap:14px;justify-items:start}
.login p{max-width:60ch;color:var(--muted)}
.btn{all:unset;cursor:pointer;font-size:14.5px;font-weight:600;padding:10px 18px;border-radius:999px;background:var(--ink);color:#fff}
.btn[disabled]{opacity:.6;cursor:default}
@media (prefers-color-scheme:dark){.btn{background:var(--signal);color:var(--ink)}}
.btn:focus-visible{outline:2px solid var(--signal);outline-offset:2px}
.code{display:flex;gap:10px;flex-wrap:wrap}
.code input{font:inherit;font-size:20px;font-weight:600;letter-spacing:.32em;width:9.5ch;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--text)}
.code input:focus{outline:2px solid var(--signal);outline-offset:1px}
.link{all:unset;cursor:pointer;font-size:13.5px;color:var(--muted);text-decoration:underline;text-underline-offset:3px}
.err{color:var(--bad);font-size:14px}

.foot{padding:30px 0 40px;font-size:13px;color:var(--muted)}
.foot p+p{margin-top:6px}

@media (max-width:980px){
  .kpis{grid-template-columns:repeat(3,minmax(0,1fr))}
  .mrow{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 64px 18px}
  .mrow .c-avg,.mrow .c-done,.mrow .c-trend{display:none}
  .prow{grid-template-columns:minmax(0,1fr) minmax(0,1fr) 60px 18px}
  .prow .c-time,.prow .c-demo,.prow .c-code,.prow .c-trend{display:none}
  .pdetail .s-only{display:block}
  .grid{grid-template-columns:1fr}
  .pdetail{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px 28px}
}
@media (max-width:640px){
  .wrap{width:min(1120px,100% - 28px)}
  .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
  .links .hide-s,.brand .who{display:none}
  .links a,.links button{padding:8px 10px}
  .prow{grid-template-columns:minmax(0,1fr) 92px 18px;gap:12px;padding-inline:16px}
  .mrow{grid-template-columns:minmax(0,1fr) 92px 18px;gap:12px;padding-inline:16px}
  .mrow .c-lis{display:none}
  .ctrl{justify-content:flex-start}
  .prow .c-vis{display:none}
  .meter i{display:none}
  .srow{grid-template-columns:110px minmax(0,1fr) 64px;gap:12px;padding-inline:16px}
  .srow .c-views{display:none}
  .grid.two{grid-template-columns:1fr}
  .pdetail{grid-template-columns:1fr;gap:14px}
  .mini li.xs{display:flex}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important}.live i{animation:none}}
`;

export const DASHBOARD_HTML = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fréquentation · Selim Jabnoun</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#0C1A45">
<link rel="icon" href="/app/icon.svg" type="image/svg+xml">
<link rel="manifest" href="/app/manifest.webmanifest">
<link rel="preload" href="/inter.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}</style>
</head>
<body class="locked">
<header class="band">
  <div class="wrap">
    <nav class="top" aria-label="Navigation">
      <a class="brand" href="https://selim.ovh" aria-label="Portfolio de Selim Jabnoun"><span class="mono" aria-hidden="true">SJ</span><span class="who">Selim Jabnoun</span></a>
      <span class="links"><a href="/">État des services</a><a href="/app/frequentation" aria-current="page" class="hide-s">Fréquentation</a><button id="logout" type="button">Se déconnecter</button></span>
    </nav>
    <div class="intro">
      <div><h1 id="titre">Fréquentation</h1><p class="lede" id="lede">Chargement…</p><p class="live" id="live" role="status" hidden><i aria-hidden="true"></i><span></span></p></div>
      <div class="ctrl"><div class="tabs" id="vues" role="group" aria-label="Sites"></div><div class="tabs" id="tabs" role="group" aria-label="Période"></div></div>
    </div>
    <dl class="kpis" id="kpis"></dl>
    <div class="chart-wrap"><div class="chart" id="chart" role="img"></div></div>
    <div class="axis" id="axis" aria-hidden="true"></div>
  </div>
</header>
<main class="wrap" id="main"></main>
<footer class="wrap foot" id="foot">
  <p>Mesure sans cookie ni outil tiers : la page ne garde que des totaux anonymes par jour, pendant 13 mois. Tes visites ne comptent pas tant que tu es connecté.</p>
</footer>
<script src="https://www.selim.ovh/js/data.js" defer></script>
<script src="/app/stats.js" defer></script>
</body>
</html>`;

export const DASHBOARD_CSP =
  "default-src 'none'; script-src 'self' https://www.selim.ovh; style-src 'unsafe-inline'; img-src 'self' data: https://miles.selim.ovh; font-src 'self'; connect-src 'self' wss://status.selim.ovh; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
