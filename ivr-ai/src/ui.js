// The admin page: one self-contained HTML document (no build, no external files).
// It talks to ./api/ relative to its own address, so it works under any prefix.
// Login by link: <page>?code=<password> logs in and removes the code from the address bar.
// String.raw: backslashes in the page's script stay as written. The page must not contain backticks or "${".
export const PAGE = String.raw`<!doctype html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark">
<title>שיחה עם AI</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='9' fill='%230f7a8a'/%3E%3Cpath d='M16 6l2.4 7 7 2.4-7 2.4L16 25l-2.4-7.2-7-2.4 7-2.4z' fill='%23ffd166'/%3E%3C/svg%3E">
<style>
:root{
  --bg:#f3f4f8;--panel:#fff;--panel-2:#f8f9fc;--ink:#171b2c;--ink-2:#3b4258;--muted:#6b7389;--line:#e4e7ef;--line-2:#eef0f5;
  --accent:#0f7a8a;--accent-2:#1795a8;--accent-ink:#fff;--accent-soft:#e2f4f6;--gold:#c98a0c;--gold-soft:#fff5dc;
  --ok:#14825a;--ok-soft:#e3f6ee;--danger:#c4343d;--danger-soft:#fdecee;--warn:#a96500;--warn-soft:#fff3e0;
  --shadow:0 1px 2px rgba(23,27,44,.05),0 4px 16px rgba(23,27,44,.05);--shadow-lg:0 12px 40px rgba(23,27,44,.18);
  --radius:14px;
}
@media (prefers-color-scheme:dark){:root:not([data-theme=light]){
  --bg:#0f1220;--panel:#171b2e;--panel-2:#1c2136;--ink:#e8eaf3;--ink-2:#c3c8da;--muted:#8f97b0;--line:#2a3048;--line-2:#222840;
  --accent:#4fd1e0;--accent-2:#7fe0eb;--accent-ink:#0d1020;--accent-soft:#153238;--gold:#ffc94d;--gold-soft:#3a3018;
  --ok:#4fd6a0;--ok-soft:#173a2f;--danger:#ff7c84;--danger-soft:#3d1d24;--warn:#ffb649;--warn-soft:#3b2c14;
  --shadow:none;--shadow-lg:0 12px 40px rgba(0,0,0,.5);
}}
:root[data-theme=dark]{
  --bg:#0f1220;--panel:#171b2e;--panel-2:#1c2136;--ink:#e8eaf3;--ink-2:#c3c8da;--muted:#8f97b0;--line:#2a3048;--line-2:#222840;
  --accent:#4fd1e0;--accent-2:#7fe0eb;--accent-ink:#0d1020;--accent-soft:#153238;--gold:#ffc94d;--gold-soft:#3a3018;
  --ok:#4fd6a0;--ok-soft:#173a2f;--danger:#ff7c84;--danger-soft:#3d1d24;--warn:#ffb649;--warn-soft:#3b2c14;
  --shadow:none;--shadow-lg:0 12px 40px rgba(0,0,0,.5);
}
*{box-sizing:border-box}
html,body{margin:0}
body{background:var(--bg);color:var(--ink);font:15px/1.55 system-ui,-apple-system,"Segoe UI","Noto Sans Hebrew",Arial,sans-serif;-webkit-font-smoothing:antialiased}
svg.i{width:18px;height:18px;flex:none;stroke:currentColor;fill:none;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
button{font:inherit;color:inherit}
input,select,textarea{font:inherit;color:var(--ink);background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:9px 12px;min-width:0;transition:border-color .15s,box-shadow .15s}
input:focus,select:focus,textarea:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px var(--accent-soft)}
input[type=checkbox]{width:18px;height:18px;accent-color:var(--accent);padding:0}
a{color:var(--accent)}

/* layout */
.top{position:sticky;top:0;z-index:5;background:color-mix(in srgb,var(--panel) 88%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.top-in{max-width:1180px;margin:0 auto;padding:10px 16px;display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:10px;margin-inline-end:auto;font-weight:700;font-size:18px}
.brand-mark{width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,var(--accent),var(--accent-2));display:grid;place-items:center;color:#ffd166;box-shadow:0 4px 12px color-mix(in srgb,var(--accent) 35%,transparent)}
.brand small{display:block;font-weight:500;font-size:12px;color:var(--muted);margin-top:-2px}
.role{display:inline-flex;align-items:center;gap:6px;font-size:13px;padding:4px 10px;border-radius:999px;background:var(--accent-soft);color:var(--accent);font-weight:600}
.role.manager{background:var(--gold-soft);color:var(--gold)}
.listpick{display:flex;align-items:center;gap:6px}
.listpick select{padding:6px 10px;border-radius:999px;font-size:14px}
.nav{max-width:1180px;margin:0 auto;padding:0 12px;display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}
.nav::-webkit-scrollbar{display:none}
.nav button{display:flex;align-items:center;gap:7px;background:none;border:0;padding:10px 14px;border-radius:10px 10px 0 0;color:var(--muted);cursor:pointer;white-space:nowrap;border-bottom:2.5px solid transparent;font-weight:500}
.nav button:hover{color:var(--ink)}
.nav button.on{color:var(--accent);border-bottom-color:var(--accent);font-weight:650}
.nav .count{font-size:11.5px;background:var(--line-2);color:var(--muted);border-radius:999px;padding:0 7px;line-height:18px}
main{max-width:1180px;margin:0 auto;padding:18px 16px 60px}
.shell{display:grid;grid-template-columns:248px minmax(0,1fr);min-height:100vh}
.side{position:sticky;top:0;height:100vh;overflow-y:auto;background:var(--panel);border-inline-end:1px solid var(--line);display:flex;flex-direction:column;padding:14px 10px;gap:2px;z-index:20}
.side .brand{margin:0 6px 12px;font-size:16.5px}
.side-g{font-size:11.5px;font-weight:700;color:var(--muted);letter-spacing:.3px;padding:12px 12px 4px}
.side-b{display:flex;align-items:center;gap:10px;width:100%;background:none;border:0;padding:9px 12px;border-radius:10px;color:var(--ink-2);cursor:pointer;font-weight:550;font-size:14.5px;text-align:start}
.side-b:hover{background:var(--panel-2);color:var(--ink)}
.side-b.on{background:var(--accent-soft);color:var(--accent);font-weight:700}
.side-b .badge{margin-inline-start:auto;font-size:11.5px;font-weight:700;min-width:20px;height:20px;line-height:20px;text-align:center;border-radius:999px;padding:0 6px;background:var(--danger);color:#fff}
.side-b .badge.soft{background:var(--line-2);color:var(--muted)}
.side-foot{margin-top:auto;padding-top:10px;border-top:1px solid var(--line-2);display:flex;flex-direction:column;gap:2px}
.content{min-width:0}
.bar{position:sticky;top:0;z-index:10;background:color-mix(in srgb,var(--bg) 85%,transparent);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.bar-in{max-width:1180px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;gap:10px}
.bar h1{margin:0;font-size:19px;display:flex;align-items:center;gap:9px}
.bar h1 svg{color:var(--accent)}
.bar .menu-btn{display:none}
.scrim{display:none}
@media (max-width:900px){
  .shell{grid-template-columns:1fr}
  .side{position:fixed;inset-block:0;inset-inline-start:0;width:min(280px,84vw);transform:translateX(105%);transition:transform .2s ease;box-shadow:var(--shadow-lg)}
  .shell.open .side{transform:none}
  .shell.open .scrim{display:block;position:fixed;inset:0;background:rgba(12,15,30,.4);z-index:15}
  .bar .menu-btn{display:inline-flex}
  .bar-in{padding:10px 12px}
  .bar h1{font-size:17px}
}

/* cards & stats */
.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);margin-bottom:16px}
.card-h{display:flex;align-items:center;gap:10px;padding:14px 18px;border-bottom:1px solid var(--line-2);flex-wrap:wrap}
.card-h h3{margin:0;font-size:16px;margin-inline-end:auto;display:flex;align-items:center;gap:8px}
.card-b{padding:16px 18px}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;margin-bottom:18px}
.stat{background:var(--panel);border:1px solid var(--line);border-radius:var(--radius);padding:14px 16px;display:flex;gap:12px;align-items:center;box-shadow:var(--shadow)}
.stat .ico{width:42px;height:42px;border-radius:12px;display:grid;place-items:center;flex:none}
.stat .ico svg{width:21px;height:21px}
.stat b{display:block;font-size:24px;line-height:1.15;font-variant-numeric:tabular-nums;letter-spacing:-.3px}
.stat span{color:var(--muted);font-size:13px}
.t-accent{background:var(--accent-soft);color:var(--accent)}.t-gold{background:var(--gold-soft);color:var(--gold)}.t-ok{background:var(--ok-soft);color:var(--ok)}.t-danger{background:var(--danger-soft);color:var(--danger)}
.stat.hero{background:linear-gradient(135deg,var(--accent),var(--accent-2));border-color:transparent;color:#fff}
.stat.hero span{color:rgba(255,255,255,.82)}
.stat.hero .ico{background:rgba(255,255,255,.16);color:#ffd166}


/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;border:1px solid var(--line);background:var(--panel);color:var(--ink);border-radius:10px;padding:8px 13px;cursor:pointer;font-weight:550;white-space:nowrap;transition:background .15s,border-color .15s,transform .05s;text-decoration:none;font-size:14.5px}
.btn:hover{background:var(--panel-2);border-color:color-mix(in srgb,var(--line) 60%,var(--muted))}
.btn:active{transform:translateY(1px)}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.btn.primary:hover{background:var(--accent-2);border-color:var(--accent-2)}
.btn.danger{color:var(--danger)}
.btn.danger.solid{background:var(--danger);border-color:var(--danger);color:#fff}
.btn.ghost{background:transparent;border-color:transparent}
.btn.ghost:hover{background:var(--line-2)}
.btn.sm{padding:5px 9px;font-size:13.5px;border-radius:8px}
.btn.icon{padding:7px}
.btn:disabled{opacity:.5;cursor:default}
.link{background:none;border:0;color:var(--accent);cursor:pointer;padding:0;font-weight:550}
.row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.grow{flex:1}
.muted{color:var(--muted)}.small{font-size:13px}
.pos{color:var(--ok)}.neg{color:var(--danger)}
.err{color:var(--danger);min-height:1.4em;font-size:14px}
.hint{font-size:13px;color:var(--muted);margin:6px 0 0}
.chip{display:inline-flex;align-items:center;gap:4px;font-size:12px;border-radius:999px;padding:1px 9px;background:var(--line-2);color:var(--ink-2);font-weight:550;white-space:nowrap}
.chip.danger{background:var(--danger-soft);color:var(--danger)}.chip.ok{background:var(--ok-soft);color:var(--ok)}.chip.gold{background:var(--gold-soft);color:var(--gold)}.chip.accent{background:var(--accent-soft);color:var(--accent)}.chip.warn{background:var(--warn-soft);color:var(--warn)}
.seg{display:inline-flex;background:var(--line-2);border-radius:10px;padding:3px;gap:2px;flex-wrap:wrap}
.seg button{border:0;background:none;padding:5px 11px;border-radius:8px;cursor:pointer;color:var(--muted);font-weight:550;font-size:13.5px}
.seg button.on{background:var(--panel);color:var(--ink);box-shadow:var(--shadow)}
.search{position:relative;flex:1;min-width:200px}
.search svg{position:absolute;inset-inline-start:11px;top:50%;transform:translateY(-50%);color:var(--muted)}
.search input{width:100%;padding-inline-start:36px}

/* tables */
.table-wrap{overflow-x:auto}
table{width:100%;border-collapse:collapse}
th,td{text-align:start;padding:10px 14px;border-bottom:1px solid var(--line-2);white-space:nowrap}
th{color:var(--muted);font-weight:600;font-size:12.5px;background:var(--panel-2);position:sticky;top:0}
tbody tr:last-child td{border-bottom:0}
td.num{font-variant-numeric:tabular-nums}
tr.click{cursor:pointer}
tr.click:hover td{background:var(--panel-2)}
.phone{direction:ltr;text-align:right;font-variant-numeric:tabular-nums;font-weight:550}
.empty{color:var(--muted);text-align:center;padding:38px 16px}
.empty svg{width:34px;height:34px;opacity:.5;display:block;margin:0 auto 8px}
.pager{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;border-top:1px solid var(--line-2);font-size:13.5px;color:var(--muted)}

/* forms */
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px}
label.f{display:flex;flex-direction:column;gap:5px;font-size:13px;color:var(--muted);font-weight:550}
label.f input,label.f select,label.f textarea{color:var(--ink);font-size:15px;font-weight:400}
label.chk{display:flex;gap:9px;align-items:center;cursor:pointer}
pre{background:var(--panel-2);border:1px solid var(--line-2);border-radius:10px;padding:12px 14px;direction:ltr;text-align:left;overflow-x:auto;margin:8px 0;font-size:13px;line-height:1.6;white-space:pre-wrap;word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
code{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--line-2);padding:2px 7px;border-radius:6px;font-size:13.5px}

/* dialogs */
dialog{border:0;border-radius:18px;background:var(--panel);color:var(--ink);padding:0;width:min(720px,calc(100vw - 24px));max-height:88vh;box-shadow:var(--shadow-lg)}
dialog.narrow{width:min(440px,calc(100vw - 24px))}
dialog::backdrop{background:rgba(12,15,30,.45);backdrop-filter:blur(2px)}
dialog[open]{animation:pop .16s ease-out}
@keyframes pop{from{opacity:0;transform:translateY(8px) scale(.98)}to{opacity:1;transform:none}}
.dlg-head{display:flex;align-items:center;gap:10px;padding:16px 20px;border-bottom:1px solid var(--line-2)}
.dlg-head h2{margin:0;font-size:17px;margin-inline-end:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.dlg-body{padding:18px 20px;overflow:auto;max-height:calc(88vh - 64px)}
.dlg-foot{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-start;padding:14px 20px;border-top:1px solid var(--line-2);background:var(--panel-2)}
.note-box{display:flex;gap:10px;align-items:flex-start;padding:11px 13px;border-radius:12px;font-size:14px;margin-bottom:14px}
.note-box.danger{background:var(--danger-soft);color:var(--danger)}
.note-box.info{background:var(--accent-soft);color:var(--ink-2)}
.note-box.gold{background:var(--gold-soft);color:var(--ink-2)}


/* login */
.login{min-height:100vh;display:grid;place-items:center;padding:16px;background:radial-gradient(1200px 500px at 50% -10%,var(--accent-soft),transparent)}
.login-card{width:min(400px,100%);background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow-lg);padding:28px}
.login-card .brand-mark{width:52px;height:52px;border-radius:15px;margin-bottom:14px}
.login-card .brand-mark svg{width:26px;height:26px}
.login-card h1{margin:0 0 4px;font-size:22px}
.login-card input{width:100%;font-size:16px;padding:12px 14px;margin:18px 0 10px;text-align:center;letter-spacing:3px}
.login-card .btn{width:100%;padding:12px}

/* toast */
#toast{position:fixed;bottom:22px;left:50%;transform:translate(-50%,12px);background:var(--ink);color:var(--bg);padding:10px 18px;border-radius:12px;opacity:0;transition:opacity .2s,transform .2s;pointer-events:none;z-index:50;display:flex;gap:8px;align-items:center;box-shadow:var(--shadow-lg);font-weight:550}
#toast.on{opacity:1;transform:translate(-50%,0)}
#toast.bad{background:var(--danger);color:#fff}
.skel{height:14px;border-radius:7px;background:linear-gradient(90deg,var(--line-2),var(--line),var(--line-2));background-size:200% 100%;animation:sk 1.2s infinite linear;margin:12px 0}
@keyframes sk{to{background-position:-200% 0}}
@media (max-width:700px){
  main{padding:12px 10px 50px}.top-in{padding:8px 12px}
  th,td{padding:9px 10px}.hide-sm{display:none}
  .brand small{display:none}
  .stats{grid-template-columns:1fr 1fr;gap:8px}.stats .hero,.stats .stat:last-child{grid-column:1/-1}
  .stat{padding:11px 12px;gap:10px}.stat .ico{width:34px;height:34px;border-radius:10px}.stat .ico svg{width:18px;height:18px}.stat span{font-size:12px}
  .card-h .btn{flex:1}
}
/* this page */
[hidden]{display:none!important}
.chat{display:flex;flex-direction:column;gap:10px;margin-bottom:12px}
.bubble{max-width:85%;padding:10px 14px;border-radius:14px;white-space:pre-wrap;word-wrap:break-word;line-height:1.6}
.bubble.q{align-self:flex-start;background:var(--accent);color:var(--accent-ink);border-end-start-radius:4px}
.bubble.a{align-self:flex-end;background:var(--panel-2);border:1px solid var(--line);border-end-end-radius:4px}
.bubble.e{align-self:flex-end;background:var(--danger-soft);color:var(--danger)}
.bubble .meta{display:block;font-size:11.5px;opacity:.7;margin-top:4px}
.msg{padding:12px 18px;border-bottom:1px solid var(--line-2)}
.msg:last-child{border-bottom:0}
.msg-h{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--muted);margin-bottom:6px}
.msg-q{font-weight:600;white-space:pre-wrap}
.msg-a{color:var(--ink-2);white-space:pre-wrap;margin-top:4px}
.msg-a.err{color:var(--danger)}
.player{position:fixed;bottom:14px;left:50%;transform:translateX(-50%);width:min(760px,calc(100vw - 20px));background:var(--panel);border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow-lg);padding:10px 14px;z-index:40;display:flex;flex-direction:column;gap:6px}
.player-top{display:flex;align-items:center;gap:8px;min-width:0}
.player-t{flex:1;min-width:0;font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.player-t small{display:block;font-weight:400;color:var(--muted);font-size:12px}
.player .pp{width:40px;height:40px;border-radius:50%;background:var(--accent);border:0;color:var(--accent-ink);display:grid;place-items:center;cursor:pointer;flex:none}
.player .pp svg{width:18px;height:18px;fill:currentColor;stroke:none}
.player-seek{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;direction:ltr}
.player-seek input{flex:1;accent-color:var(--accent);padding:0;border:0;height:18px;background:none}
.player .spd{min-width:44px;font-variant-numeric:tabular-nums}
body.has-player main{padding-bottom:130px}
.answer-box{margin-top:8px;padding:9px 12px;border-inline-start:3px solid var(--ok);background:var(--ok-soft);border-radius:8px;white-space:pre-wrap;font-size:14px}
.answer-box b{display:flex;gap:6px;align-items:center;font-size:12.5px;color:var(--ok);margin-bottom:3px}
.reply-row{margin-top:8px}
textarea{width:100%;resize:vertical;line-height:1.6}
.section-t{font-weight:700;font-size:14px;margin:18px 0 10px;color:var(--ink-2);display:flex;gap:8px;align-items:center}
.section-t:first-child{margin-top:0}
.switch{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border:1px solid var(--line);border-radius:12px;cursor:pointer}
.switch input{margin-top:3px}
.switch b{display:block;font-size:14.5px}
.switch span{font-size:13px;color:var(--muted)}
.save-bar{position:sticky;bottom:0;background:color-mix(in srgb,var(--panel) 92%,transparent);backdrop-filter:blur(8px);border-top:1px solid var(--line);padding:12px 18px;display:flex;gap:10px;align-items:center;border-radius:0 0 var(--radius) var(--radius)}
.dot{width:9px;height:9px;border-radius:50%;display:inline-block;background:var(--muted)}
.dot.ok{background:var(--ok)}.dot.bad{background:var(--danger)}
@media (max-width:700px){.msg{padding-inline:14px}.bubble{max-width:95%}}
.filters{display:flex;gap:10px;flex-wrap:wrap;align-items:center;width:100%}
.filters select{max-width:100%}
.conv{display:flex;gap:12px;padding:13px 18px;border-bottom:1px solid var(--line-2);cursor:pointer;align-items:flex-start;transition:background .12s}
.conv:hover{background:var(--panel-2)}
.conv:last-child{border-bottom:0}
.av{width:40px;height:40px;border-radius:12px;display:grid;place-items:center;flex:none}
.conv-b{flex:1;min-width:0}
.conv-m{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:13px;color:var(--muted);margin-bottom:3px}
.conv-t{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.conv-l{color:var(--muted);font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px}
.conv-side{font-size:12.5px;color:var(--muted);white-space:nowrap;display:flex;flex-direction:column;gap:5px;align-items:flex-end}
.thread{padding:16px 18px}
.turn-tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;color:var(--muted)}
.bubble.q .turn-tools{color:inherit;opacity:.85}
.bubble.q .btn{background:rgba(255,255,255,.16);border-color:transparent;color:inherit}
.sys-line{align-self:center;font-size:12.5px;color:var(--muted);background:var(--line-2);border-radius:999px;padding:3px 12px;display:flex;gap:6px;align-items:center}
@media (max-width:700px){.conv{padding-inline:14px}.conv-side{display:none}.thread{padding-inline:12px}}
</style>
</head>
<body>
<div id="app"></div>
<dialog id="dlg"></dialog>
<dialog id="ask" class="narrow"></dialog>
<div id="toast"></div>
<script>
'use strict';
const BASE = location.pathname.replace(/[^/]*$/, '');
const API = BASE + 'api/';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} } };
const num = (n) => Number(n || 0).toLocaleString('he-IL');
const fmtDate = (s) => s ? new Date(s * 1000).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
function ago(s) {
  if (!s) return '';
  const d = Math.floor(Date.now() / 1000) - s;
  if (d < 60) return 'עכשיו';
  if (d < 3600) return 'לפני ' + Math.floor(d / 60) + ' דק׳';
  if (d < 86400) return 'לפני ' + Math.floor(d / 3600) + ' שע׳';
  if (d < 86400 * 7) { const n = Math.floor(d / 86400); return n === 1 ? 'אתמול' : 'לפני ' + n + ' ימים'; }
  return fmtDate(s).split(',')[0];
}

const PATHS = {
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  home: 'M4 11l8-7 8 7v9H4zM10 20v-6h4v6',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.7 5.7l12.6 12.6',
  sliders: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  plus: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 8l-4 4 4 4M6 12h10',
  trash: 'M4 7h16M10 11v6M14 11v6M9 7V4h6v3M6 7l1 13h10l1-13',
  edit: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  week: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h2M14 14h2',
  today: 'M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  check: 'M5 12l5 5 9-10', x: 'M6 6l12 12M18 6L6 18', send: 'M4 12l16-8-6 16-2-7z',
  key: 'M14.5 9.5a4.5 4.5 0 1 1-1.3 3.2M13.2 12.7L4 22M7 19l2 2M9 17l2 2',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4', info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  phone: 'M6.5 3h3l1.5 4.5-2 1.5a11 11 0 0 0 6 6l1.5-2 4.5 1.5v3a2 2 0 0 1-2 2A16 16 0 0 1 4.5 5a2 2 0 0 1 2-2z',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
  alert: 'M12 3l9.5 17h-19zM12 10v4M12 17.5v.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v6M12 7.5v.01',
  send: 'M8 5v14l11-7z',
  x: 'M6 6l12 12M18 6L6 18',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 20a2 2 0 0 0 4 0',
  back: 'M9 6l6 6-6 6',
  menu: 'M4 7h16M4 12h16M4 17h16',
  pause: 'M8 5h3v14H8zM13 5h3v14h-3z',
  back10: 'M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4',
  fwd10: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v4h-4',
  down: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  reset: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5', alert: 'M12 4l9 16H3zM12 10v4M12 17h.01',
};
const ic = (n, extra = '') => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"' + extra + '><path d="' + PATHS[n] + '"/></svg>';

let token = store.get('ai_token');
const state = { tab: store.get('ai_tab') || 'home', q: '', status: 'all', phone: '', offset: 0, via: 'all', conv: '', pq: '', pfilter: 'all' };
const PER_OPTS = [['day', 'ביום'], ['week', 'בשבוע (מיום ראשון)'], ['month', 'בחודש'], ['ever', 'בכל הזמן'], ['rolling', 'בפרק זמן מתגלגל']];
const STATUS = { default: ['רגיל', ''], allowed: ['מורשה', 'ok'], blocked: ['חסום', 'danger'] };

function perText(per) {
  if (!per) return '';
  const m = /^(\d+)([mhd])$/.exec(per);
  if (m) return 'ב-' + m[1] + ' ' + ({ m: 'דקות', h: 'שעות', d: 'ימים' })[m[2]] + ' אחרונים';
  return ({ day: 'ליום', week: 'לשבוע', month: 'לחודש', ever: 'בסך הכל' })[per] || per;
}
function perPicker(id, value, allowEmpty) {
  const m = /^(\d+)([mhd])$/.exec(value || '');
  const kind = !value ? '' : m ? 'rolling' : value;
  return '<div class="row" data-per="' + id + '"><select data-k>' + (allowEmpty ? '<option value=""' + (kind === '' ? ' selected' : '') + '>כמו בהגדרה הכללית</option>' : '') +
    PER_OPTS.map(([v, t]) => '<option value="' + v + '"' + (v === kind ? ' selected' : '') + '>' + t + '</option>').join('') + '</select>' +
    '<span data-roll class="row"' + (kind === 'rolling' ? '' : ' hidden') + '><input data-n type="number" min="1" max="9999" style="width:90px" value="' + (m ? m[1] : 24) + '">' +
    '<select data-u>' + [['m', 'דקות'], ['h', 'שעות'], ['d', 'ימים']].map(([v, t]) => '<option value="' + v + '"' + ((m ? m[2] : 'h') === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></span></div>';
}
function wirePer(root) {
  $$('[data-per]', root).forEach((el) => { const k = $('[data-k]', el); k.onchange = () => { $('[data-roll]', el).hidden = k.value !== 'rolling'; }; });
}
function readPer(root, id) {
  const el = $('[data-per="' + id + '"]', root);
  const k = $('[data-k]', el).value;
  return k === 'rolling' ? Math.max(1, Math.min(9999, parseInt($('[data-n]', el).value, 10) || 1)) + $('[data-u]', el).value : k;
}

function toast(msg, bad) {
  const t = $('#toast');
  t.className = bad ? 'bad' : '';
  t.innerHTML = ic(bad ? 'x' : 'check') + '<span>' + esc(msg) + '</span>';
  requestAnimationFrame(() => t.classList.add('on'));
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2800);
}
const fail = (err) => toast(err.message || String(err), true);

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(API + path, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = (res.headers.get('Content-Type') || '').includes('json') ? await res.json() : await res.text();
  if (res.status === 401 && path !== 'login' && path !== 'password') { logout(); throw new Error(data.error || 'יש להתחבר מחדש'); }
  if (!res.ok) throw new Error(data.error || 'שגיאה');
  return data;
}

function ask({ title, text = '', ok = 'אישור', danger = false }) {
  return new Promise((resolve) => {
    const d = $('#ask');
    d.innerHTML = '<form method="dialog"><div class="dlg-head"><h2>' + esc(title) + '</h2></div><div class="dlg-body">' + (text ? '<p style="margin-top:0">' + text + '</p>' : '') + '</div>' +
      '<div class="dlg-foot"><button class="btn ' + (danger ? 'danger solid' : 'primary') + '" value="ok">' + esc(ok) + '</button><button class="btn" value="cancel">ביטול</button></div></form>';
    d.onclose = () => resolve(d.returnValue === 'ok');
    d.returnValue = '';
    d.showModal();
  });
}

function dialog(title, body, foot = '') {
  const d = $('#dlg');
  d.innerHTML = '<div class="dlg-head"><h2>' + title + '</h2><button class="btn ghost icon" data-close title="סגירה">' + ic('x') + '</button></div><div class="dlg-body">' + body + '</div>' + (foot ? '<div class="dlg-foot">' + foot + '</div>' : '');
  d.querySelector('[data-close]').onclick = () => d.close();
  if (!d.open) d.showModal();
  return d;
}

function logout() { token = null; store.set('ai_token', null); render(); }

// ------------------------------------------------------------------ login
function renderLogin(msg = '') {
  $('#app').innerHTML = '<div class="login"><div class="login-card"><div class="brand-mark">' + ic('spark') + '</div>' +
    '<h1>שיחה עם AI</h1><div class="muted">ממשק הניהול של השלוחה</div>' +
    '<form id="lf"><input id="pw" type="password" placeholder="סיסמה" autocomplete="current-password" required autofocus inputmode="numeric">' +
    '<button class="btn primary">' + ic('lock') + ' כניסה</button><p class="err" id="le">' + esc(msg) + '</p></form></div></div>';
  const f = $('#lf');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const btn = f.querySelector('button'); btn.disabled = true;
    try { token = (await api('login', { method: 'POST', body: { password: $('#pw').value } })).token; store.set('ai_token', token); render(); }
    catch (err) { $('#le').textContent = err.message; btn.disabled = false; }
  };
}

// ------------------------------------------------------------------ shell
const TABS = [
  ['home', 'סקירה', 'home', 'פעילות'],
  ['messages', 'שיחות', 'chat', 'פעילות'],
  ['reports', 'פניות', 'alert', 'פעילות'],
  ['tzintuk', 'צינתוקים', 'bell', 'פעילות'],
  ['phones', 'לקוחות', 'users', 'לקוחות'],
  ['groups', 'קבוצות', 'users', 'לקוחות'],
  ['systems', 'מערכות וטיוטות', 'phone', 'לקוחות'],
  ['rules', 'הגבלות והנחיות', 'shield', 'הגדרות'],
  ['setup', 'חיבור והגדרות', 'sliders', 'הגדרות'],
  ['test', 'בדיקה מהדפדפן', 'spark', 'כלים'],
  ['audio', 'יצירת אודיו', 'send', 'כלים'],
];

function render() {
  const code = new URLSearchParams(location.search).get('code');
  if (code) {
    history.replaceState(null, '', location.pathname);
    api('login', { method: 'POST', body: { password: code } }).then((r) => { token = r.token; store.set('ai_token', token); render(); }).catch((e) => renderLogin(e.message));
    return;
  }
  if (!token) return renderLogin();
  let group = '';
  const nav = TABS.map(([k, t, i, g]) => {
    const head = g !== group ? '<div class="side-g">' + g + '</div>' : '';
    group = g;
    return head + '<button class="side-b" data-tab="' + k + '">' + ic(i) + '<span>' + t + '</span><span class="badge" data-count="' + k + '" hidden></span></button>';
  }).join('');
  $('#app').innerHTML = '<div class="shell" id="shell"><aside class="side"><div class="brand"><div class="brand-mark">' + ic('spark') + '</div><div>שיחה עם AI<small>שלוחת Gemini בטלפון</small></div></div>' +
    '<nav>' + nav + '</nav><div class="side-foot"><button class="side-b" id="out">' + ic('logout') + '<span>יציאה</span></button></div></aside>' +
    '<div class="scrim" id="scrim"></div><div class="content"><div class="bar"><div class="bar-in"><button class="btn ghost icon menu-btn" id="menu" aria-label="תפריט">' + ic('menu') + '</button><h1 id="ptitle"></h1><span class="grow"></span><span id="pactions"></span></div></div>' +
    '<main id="main"></main></div></div>';
  $('#out').onclick = logout;
  $('#menu').onclick = () => $('#shell').classList.toggle('open');
  $('#scrim').onclick = () => $('#shell').classList.remove('open');
  $$('[data-tab]').forEach((b) => { b.onclick = () => { if (b.dataset.tab === 'messages' && state.tab === 'messages') state.conv = ''; showTab(b.dataset.tab); }; });
  showTab(state.tab);
  refreshCounts();
  clearInterval(render.timer);
  render.timer = setInterval(refreshCounts, 60000);
}

/** The counters in the menu: open reports, failed tzintukim, blocked addresses. */
async function refreshCounts() {
  try {
    const c = await api('counts');
    const set = (k, n, soft) => { const el = $('[data-count="' + k + '"]'); if (!el) return; el.hidden = !n; el.textContent = n > 99 ? '99+' : n; el.classList.toggle('soft', !!soft); };
    set('reports', c.reports_open);
    set('tzintuk', c.tz_failed);
    set('rules', c.mail_blocks, true);
    set('messages', c.errors_today);
  } catch (e) { /* the counters are only a help */ }
}

function showTab(tab) {
  if (!TABS.some((t) => t[0] === tab)) tab = 'home';
  state.tab = tab; store.set('ai_tab', tab);
  $$('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  const t = TABS.find((x) => x[0] === tab);
  $('#ptitle').innerHTML = ic(t[2]) + esc(t[1]);
  $('#pactions').innerHTML = '';
  $('#shell').classList.remove('open');
  window.scrollTo(0, 0);
  $('#main').innerHTML = '<div class="card"><div class="card-b"><div class="skel"></div><div class="skel" style="width:70%"></div></div></div>';
  ({ home: viewHome, messages: viewMessages, reports: viewReports, tzintuk: viewTzintuk, phones: viewPhones, groups: viewGroups, rules: viewRules, test: viewTest, audio: viewAudio, systems: viewSystems, setup: viewSetup })[tab]().catch(fail);
}

const phoneLabel = (phone, name) => '<span class="phone">' + esc(phone) + '</span>' + (name ? ' <span class="muted small">' + esc(name) + '</span>' : '');
function msgItem(m, { del = false } = {}) {
  return '<div class="msg"><div class="msg-h">' + ic('phone', ' style="width:14px;height:14px"') + '<button class="link" data-phone="' + esc(m.phone) + '">' + phoneLabel(m.phone, m.name) + '</button>' +
    '<span>' + fmtDate(m.at) + '</span>' + (m.ms ? '<span class="chip">' + (m.ms / 1000).toFixed(1) + ' שנ׳</span>' : '') +
    (m.status === 'error' ? '<span class="chip danger">תקלה</span>' : '') + (String(m.call_id || '').startsWith('mail:') ? '<span class="chip">מייל</span>' : '') + (m.hidden ? '<span class="chip warn" title="המתקשר ביקש למחוק את השיחה: ה-AI לא ניגש אליה יותר">נמחקה מהזיכרון</span>' : '') + '<span class="grow"></span>' +
    (m.speaker ? '<span class="chip">' + esc(m.speaker) + '</span>' : '') +
    (m.rec ? '<button class="btn ghost sm" data-play="' + m.id + '" title="השמעת ההקלטה">' + ic('send') + ' הקלטה</button>' : '') +
    (del ? '<button class="btn ghost icon sm" data-del="' + m.id + '" title="מחיקה">' + ic('trash') + '</button>' : '') + '</div>' +
    '<div class="msg-q">' + esc(m.question) + '</div>' +
    (m.status === 'error' ? '<div class="msg-a err">' + esc(m.error) + '</div>' : '<div class="msg-a">' + esc(m.answer) + '</div>') + '</div>';
}
// ------------------------------------------------------------------ the audio player (one, at the bottom)
const player = { a: null, url: '', name: '' };
const mmss = (t) => { t = Math.max(0, Math.floor(t || 0)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
function playerBar() {
  let el = $('#player');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'player'; el.className = 'player'; el.hidden = true;
  el.innerHTML = '<div class="player-top"><button class="pp" id="plPP" title="ניגון / השהיה">' + ic('send') + '</button>' +
    '<button class="btn ghost icon sm" id="plB" title="10 שניות אחורה">' + ic('back10') + '</button><button class="btn ghost icon sm" id="plF" title="10 שניות קדימה">' + ic('fwd10') + '</button>' +
    '<div class="player-t" id="plT"></div>' +
    '<button class="btn ghost sm spd" id="plS" title="מהירות">1×</button>' +
    '<a class="btn ghost icon sm" id="plD" title="הורדה">' + ic('down') + '</a>' +
    '<button class="btn ghost icon sm" id="plX" title="סגירה">' + ic('x') + '</button></div>' +
    '<div class="player-seek"><span id="plC">0:00</span><input type="range" id="plR" min="0" max="1000" value="0"><span id="plL">0:00</span></div>';
  document.body.appendChild(el);
  const a = new Audio();
  player.a = a;
  const icon = () => { $('#plPP').innerHTML = ic(a.paused ? 'send' : 'pause'); };
  let dragging = false;
  a.onplay = icon; a.onpause = icon; a.onended = icon;
  a.ontimeupdate = () => { $('#plC').textContent = mmss(a.currentTime); if (!dragging && a.duration) $('#plR').value = Math.round(a.currentTime / a.duration * 1000); };
  a.onloadedmetadata = () => { $('#plL').textContent = isFinite(a.duration) ? mmss(a.duration) : ''; };
  $('#plPP').onclick = () => { a.paused ? a.play().catch(fail) : a.pause(); };
  $('#plB').onclick = () => { a.currentTime = Math.max(0, a.currentTime - 10); };
  $('#plF').onclick = () => { a.currentTime = Math.min(a.duration || 0, a.currentTime + 10); };
  const R = $('#plR');
  R.oninput = () => { dragging = true; if (a.duration) $('#plC').textContent = mmss(R.value / 1000 * a.duration); };
  R.onchange = () => { if (a.duration) a.currentTime = R.value / 1000 * a.duration; dragging = false; };
  const speeds = [1, 1.25, 1.5, 2, 0.75];
  $('#plS').onclick = () => { const i = (speeds.indexOf(a.playbackRate) + 1) % speeds.length; a.playbackRate = speeds[i]; $('#plS').textContent = speeds[i] + '×'; };
  $('#plX').onclick = () => { a.pause(); el.hidden = true; document.body.classList.remove('has-player'); };
  document.addEventListener('keydown', (e) => { if (e.code === 'Space' && !el.hidden && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); $('#plPP').click(); } });
  return el;
}
/** Plays a blob in the player: title, a line under it, and the file name for the download. */
function playBlob(blob, title, sub, name) {
  const el = playerBar();
  const a = player.a;
  a.pause();
  if (player.url) URL.revokeObjectURL(player.url);
  player.url = URL.createObjectURL(blob);
  a.src = player.url;
  a.playbackRate = Number(($('#plS').textContent || '1').replace('×', '')) || 1;
  $('#plT').innerHTML = esc(title || 'שמע') + (sub ? '<small>' + esc(sub) + '</small>' : '');
  $('#plD').href = player.url; $('#plD').download = name || 'audio.wav';
  $('#plR').value = 0; $('#plC').textContent = '0:00'; $('#plL').textContent = '';
  el.hidden = false; document.body.classList.add('has-player');
  a.play().catch(() => {});
}
/** Fetches an audio file from the API (a recording, music, a draft) and plays it in the player. */
async function playUrl(btn, path, title, sub) {
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(API + path, { headers: { Authorization: 'Bearer ' + token } });
    if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) || 'שגיאה');
    playBlob(await res.blob(), title, sub, path.replace(/\/audio$/, '').replace(/\//g, '-') + '.wav');
  } catch (e) { fail(e); }
  if (btn) btn.disabled = false;
}
function wireMsgs(root, reload) {
  $$('[data-play]', root).forEach((b) => {
    b.onclick = () => playUrl(b, 'messages/' + b.dataset.play + '/audio', 'הקלטת השאלה', b.dataset.ptitle || '');
  });
  $$('[data-phone]', root).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  $$('[data-del]', root).forEach((b) => {
    b.onclick = async () => {
      if (!(await ask({ title: 'מחיקת שאלה', text: 'למחוק את השאלה והתשובה? שאלה שנמחקה לא נספרת יותר במכסה.', ok: 'מחיקה', danger: true }))) return;
      try { await api('messages/' + b.dataset.del, { method: 'DELETE' }); toast('נמחק'); reload(); } catch (e) { fail(e); }
    };
  });
}

// ------------------------------------------------------------------ home
async function viewHome() {
  const s = await api('summary');
  const warn = [];
  if (!s.has_key) warn.push('<div class="note-box danger">' + ic('alert') + '<div>עדיין לא הוגדר מפתח Gemini, ולכן השלוחה לא יכולה לענות. מגדירים אותו בלשונית <button class="link" data-go="setup">חיבור והגדרות</button>.</div></div>');
  if (!s.enabled) warn.push('<div class="note-box gold">' + ic('info') + '<div>השלוחה סגורה כעת. מתקשרים שומעים "השירות סגור כעת". פותחים אותה בלשונית <button class="link" data-go="rules">הגבלות והנחיות</button>.</div></div>');
  $('#main').innerHTML = warn.join('') +
    '<div class="stats">' +
    '<div class="stat hero"><div class="ico">' + ic('chat') + '</div><div><b>' + num(s.today) + '</b><span>שאלות היום</span></div></div>' +
    '<div class="stat"><div class="ico t-accent">' + ic('week') + '</div><div><b>' + num(s.week) + '</b><span>שאלות השבוע</span></div></div>' +
    '<div class="stat"><div class="ico t-ok">' + ic('users') + '</div><div><b>' + num(s.phones_today) + '</b><span>טלפונים היום (' + num(s.phones_total) + ' בסך הכל)</span></div></div>' +
    '<div class="stat"><div class="ico t-gold">' + ic('today') + '</div><div><b>' + (s.avg_ms ? (s.avg_ms / 1000).toFixed(1) + ' שנ׳' : '–') + '</b><span>זמן תשובה ממוצע היום</span></div></div>' +
    '<div class="stat"><div class="ico t-danger">' + ic('alert') + '</div><div><b>' + num(s.errors_today) + '</b><span>תקלות היום</span></div></div>' +
    '</div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('info') + ' מצב השלוחה</h3></div><div class="card-b row" style="gap:18px">' +
    '<span><span class="dot ' + (s.enabled ? 'ok' : 'bad') + '"></span> ' + (s.enabled ? 'פתוחה' : 'סגורה') + '</span>' +
    '<span><span class="dot ' + (s.has_key ? 'ok' : 'bad') + '"></span> ' + (s.has_key ? 'מחובר ל-Gemini' : 'אין מפתח Gemini') + '</span>' +
    '<span>מודל: <code>' + esc(s.model) + '</code></span>' +
    '<span>הרשאה: ' + (s.access === 'all' ? 'כל מספר מזוהה (חוץ מחסומים)' : 'רק מספרים מורשים') + '</span>' +
    '<span>' + num(s.total) + ' שאלות ב-' + num(s.calls) + ' שיחות מאז ההתחלה</span></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('chat') + ' שאלות אחרונות</h3><button class="btn sm" data-go="messages">לכל השיחות</button></div>' +
    (s.recent.length ? s.recent.map((m) => msgItem(m)).join('') : '<div class="empty">' + ic('chat') + 'עדיין לא נשאלו שאלות</div>') + '</div>';
  const media = await api('media').catch(() => []);
  if (media.length) {
    $('#main').insertAdjacentHTML('beforeend', '<div class="card"><div class="card-h"><h3>' + ic('today') + ' מוזיקה שנוצרה</h3></div>' + media.slice(0, 15).map((m) =>
      '<div class="msg"><div class="msg-h">' + phoneLabel(m.phone, m.name) + '<span>' + fmtDate(m.at) + '</span>' +
      ({ pending: '<span class="chip warn">בהכנה</span>', ready: '<span class="chip ok">מוכן</span>', error: '<span class="chip danger">נכשל</span>' }[m.status] || '') + '<span class="grow"></span>' +
      (m.status === 'ready' ? '<button class="btn ghost sm" data-mplay="' + m.id + '">' + ic('send') + ' השמעה</button>' : '') + '</div>' +
      '<div class="msg-q">' + esc(m.prompt) + '</div>' + (m.error ? '<div class="msg-a err">' + esc(m.error) + '</div>' : '') + '</div>').join('') + '</div>');
    $$('[data-mplay]').forEach((b) => { b.onclick = () => playUrl(b, 'media/' + b.dataset.mplay + '/audio', 'מוזיקה #' + b.dataset.mplay); });
  }
  $$('[data-go]').forEach((b) => { b.onclick = () => showTab(b.dataset.go); });
  wireMsgs($('#main'), viewHome);
}

// ------------------------------------------------------------------ conversations
const VIA = { phone: ['טלפון', 'phone', 't-accent'], email: ['מייל', 'mail', 't-gold'] };
const span = (a, b) => { const d = Math.max(0, b - a); return d < 60 ? '' : d < 3600 ? Math.round(d / 60) + ' דק׳' : (d / 3600).toFixed(1) + ' שע׳'; };
async function viewMessages() {
  if (state.conv) return viewThread(state.conv);
  const qs = new URLSearchParams({ offset: state.offset });
  if (state.q) qs.set('q', state.q);
  if (state.phone) qs.set('phone', state.phone);
  if (state.via !== 'all') qs.set('via', state.via);
  if (state.status === 'error') qs.set('status', 'error');
  const [r, clients] = await Promise.all([api('conversations?' + qs), api('conversations/clients').catch(() => [])]);
  const main = $('#main');
  const cur = clients.find((c) => c.phone === state.phone);
  main.innerHTML = '<div class="card"><div class="card-h"><div class="filters">' +
    '<div class="search">' + ic('search') + '<input id="mq" placeholder="חיפוש בשיחות: מילה, שם או מספר" value="' + esc(state.q) + '"></div>' +
    '<select id="mcl"><option value="">כל הלקוחות</option>' + clients.map((c) => '<option value="' + esc(c.phone) + '"' + (c.phone === state.phone ? ' selected' : '') + '>' +
      esc((c.name ? c.name + ' · ' : '') + c.phone) + ' (' + c.convs + ')</option>').join('') + (state.phone && !cur ? '<option selected value="' + esc(state.phone) + '">' + esc(state.phone) + '</option>' : '') + '</select>' +
    '<div class="seg">' + [['all', 'הכל'], ['phone', 'טלפון'], ['email', 'מייל']].map(([k, t]) => '<button data-via="' + k + '"' + (state.via === k ? ' class="on"' : '') + '>' + t + '</button>').join('') + '</div>' +
    '<div class="seg">' + [['all', 'כל השיחות'], ['error', 'עם תקלות']].map(([k, t]) => '<button data-st="' + k + '"' + ((state.status === 'error' ? 'error' : 'all') === k ? ' class="on"' : '') + '>' + t + '</button>').join('') + '</div>' +
    '</div></div>' +
    (cur ? '<div class="msg"><div class="msg-h">' + ic('users') + ' <b style="color:var(--ink)">' + esc(cur.name || cur.phone) + '</b> ' + phoneLabel(cur.phone) + '<span>' + num(cur.convs) + ' שיחות' + (cur.mails ? ', מהן ' + num(cur.mails) + ' שאלות במייל' : '') + '</span><span>אחרונה ' + ago(cur.last) + '</span><span class="grow"></span>' +
      '<button class="btn sm" data-phone="' + esc(cur.phone) + '">' + ic('edit') + ' כרטיס הלקוח</button></div></div>' : '') +
    (r.rows.length ? r.rows.map((c) => {
      const v = VIA[c.via];
      return '<div class="conv" data-conv="' + esc(c.k) + '"><div class="av ' + v[2] + '">' + ic(v[1]) + '</div><div class="conv-b">' +
        '<div class="conv-m"><b style="color:var(--ink)">' + esc(c.name || c.phone) + '</b>' + (c.name ? phoneLabel(c.phone) : '') + '<span>·</span><span>' + v[0] + '</span>' +
        (c.errors ? '<span class="chip danger">' + c.errors + ' תקלות</span>' : '') + (c.hidden ? '<span class="chip warn">נמחקה מהזיכרון</span>' : '') + (c.recs ? '<span class="chip">' + ic('send', ' style="width:11px;height:11px"') + ' הקלטות</span>' : '') + '</div>' +
        '<div class="conv-t">' + esc(c.title || '(ללא תוכן)') + '</div><div class="conv-l">' + esc(c.last) + '</div></div>' +
        '<div class="conv-side"><span>' + ago(c.last_at) + '</span><span class="chip accent">' + c.n + ' שאלות</span>' + (span(c.first_at, c.last_at) ? '<span>' + span(c.first_at, c.last_at) + '</span>' : '') + '</div></div>';
    }).join('') : '<div class="empty">' + ic('chat') + 'לא נמצאו שיחות</div>') +
    (r.total > 30 ? '<div class="pager"><span>' + num(state.offset + 1) + '–' + num(Math.min(state.offset + 30, r.total)) + ' מתוך ' + num(r.total) + ' שיחות</span><span class="row">' +
      '<button class="btn sm" id="prev"' + (state.offset ? '' : ' disabled') + '>הקודם</button><button class="btn sm" id="next"' + (state.offset + 30 < r.total ? '' : ' disabled') + '>הבא</button></span></div>' : '') + '</div>';
  let t;
  $('#mq').oninput = (e) => { clearTimeout(t); t = setTimeout(() => { state.q = e.target.value.trim(); state.offset = 0; viewMessages().then(() => { const i = $('#mq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }).catch(fail); }, 350); };
  $('#mcl').onchange = (e) => { state.phone = e.target.value; state.offset = 0; viewMessages().catch(fail); };
  $$('[data-via]').forEach((b) => { b.onclick = () => { state.via = b.dataset.via; state.offset = 0; viewMessages().catch(fail); }; });
  $$('[data-st]').forEach((b) => { b.onclick = () => { state.status = b.dataset.st; state.offset = 0; viewMessages().catch(fail); }; });
  $$('[data-conv]').forEach((el) => { el.onclick = () => { state.conv = el.dataset.conv; viewMessages().catch(fail); window.scrollTo(0, 0); }; });
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  if ($('#prev')) { $('#prev').onclick = () => { state.offset = Math.max(0, state.offset - 30); viewMessages().catch(fail); }; $('#next').onclick = () => { state.offset += 30; viewMessages().catch(fail); }; }
}

const RING = { register: ['ממתין להרשמה', 'warn'], waiting: ['ממתין לסיום', 'gold'], sent: ['נשלח', 'ok'], failed: ['נכשל', 'danger'] };
async function viewThread(k) {
  const r = await api('conversations/thread?k=' + encodeURIComponent(k)).catch((e) => { state.conv = ''; throw e; });
  const m0 = r.rows[0], last = r.rows[r.rows.length - 1], v = VIA[r.via];
  const main = $('#main');
  let day = '';
  const turns = r.rows.map((m) => {
    const d = fmtDate(m.at).split(',')[0];
    const sep = d !== day ? '<div class="sys-line">' + esc(d) + '</div>' : '';
    day = d;
    return sep + '<div class="bubble q">' + esc(m.question) + '<div class="turn-tools meta"><span>' + fmtDate(m.at).split(',')[1] + '</span>' +
      (m.speaker ? '<span>· ' + esc(m.speaker) + '</span>' : '') + (m.hidden ? '<span>· נמחקה מהזיכרון</span>' : '') + '<span class="grow"></span>' +
      (m.rec ? '<button class="btn ghost sm" data-play="' + m.id + '" data-ptitle="' + esc(String(m.question).slice(0, 80)) + '">' + ic('send') + ' הקלטה</button>' : '') +
      '<button class="btn ghost icon sm" data-del="' + m.id + '" title="מחיקה">' + ic('trash') + '</button></div></div>' +
      (m.status === 'error' ? '<div class="bubble e">' + esc(m.error || 'תקלה') + '</div>'
        : '<div class="bubble a">' + esc(m.answer) + '<span class="meta">' + (m.ms ? (m.ms / 1000).toFixed(1) + ' שנ׳ · ' : '') + (m.tokens ? num(m.tokens) + ' טוקנים' : '') + '</span></div>');
  }).join('');
  const rings = (r.rings || []).map((x) => '<div class="sys-line">' + ic('bell', ' style="width:13px;height:13px"') + ' צינתוק: ' + (RING[x.status] || [x.status])[0] + (x.what ? ' · ' + esc(x.what) : '') + (x.summary ? ' · ' + esc(x.summary) : '') + '</div>').join('');
  main.innerHTML = '<div class="card"><div class="card-h"><button class="btn ghost sm" id="back">' + ic('back') + ' לכל השיחות</button>' +
    '<div class="av ' + v[2] + '" style="width:34px;height:34px">' + ic(v[1]) + '</div><div><b>' + esc(m0.name || m0.phone) + '</b> ' + (m0.name ? phoneLabel(m0.phone) : '') +
    '<div class="muted small">' + v[0] + ' · ' + fmtDate(m0.at) + (last.at - m0.at >= 60 ? ' · ' + span(m0.at, last.at) : '') + ' · ' + r.rows.length + ' שאלות</div></div><span class="grow"></span>' +
    '<button class="btn sm" data-phone="' + esc(m0.phone) + '">' + ic('users') + ' כרטיס הלקוח</button>' +
    '<button class="btn sm" id="allc">' + ic('chat') + ' כל השיחות שלו</button></div>' +
    (r.resumed_from ? '<div class="msg"><div class="msg-h">' + ic('reset') + ' השיחה הזו ממשיכה שיחה קודמת. <button class="link" id="prevc">לשיחה הקודמת</button></div></div>' : '') +
    '<div class="thread"><div class="chat">' + turns + rings + '</div></div></div>';
  $('#back').onclick = () => { state.conv = ''; viewMessages().catch(fail); };
  $('#allc').onclick = () => { state.conv = ''; state.phone = m0.phone; state.offset = 0; viewMessages().catch(fail); };
  if ($('#prevc')) $('#prevc').onclick = () => { state.conv = r.resumed_from; viewMessages().catch(fail); };
  wireMsgs(main, () => viewMessages().catch(fail));
}

// ------------------------------------------------------------------ tzintukim
// the settings: the AI extension (as learned from calls, checked against its ext.ini in Yemot) and the caller ID
async function drawTzSettings() {
  const box = $('#tzs');
  if (!box) return;
  const t = await api('tzintuk/settings');
  const a = t.approved;
  const opts = a ? [[a.main, 'המספר הראשי של המערכת']].concat(a.secondary.map((n) => [n, 'מספר משני']), a.callerIds.map((n) => [n, 'זיהוי מאושר'])).filter((o) => o[0]) : [];
  const extState = !t.ai_ext ? '<span class="chip warn">לא ידוע עדיין</span>'
    : t.ext == null ? '<span class="chip danger">לא נמצא ext.ini בנתיב הזה</span>'
    : t.ext.is_ai ? '<span class="chip ok">' + ic('check', ' style="width:12px;height:12px"') + ' זו שלוחת ה-AI</span>' + (t.ext.title ? ' <span class="muted small">' + esc(t.ext.title) + '</span>' : '')
    : '<span class="chip danger">השלוחה מסוג ' + esc(t.ext.type || 'לא ידוע') + ', לא שלוחת ה-AI</span>';
  box.innerHTML = '<div class="card-h"><h3>' + ic('sliders') + ' הגדרות צינתוק</h3>' + (t.system ? '<span class="muted small">מערכת ' + esc(t.system) + '</span>' : '') + '</div><div class="card-b">' +
    (t.error ? '<div class="note-box danger">' + ic('alert') + '<div>' + esc(t.error) + '</div></div>' : '') +
    '<div class="grid2"><label class="f">שלוחת ה-AI במערכת<input id="tzExt" dir="ltr" value="' + esc(t.ai_ext) + '" placeholder="למשל 5"></label>' +
    '<label class="f">הזיהוי שממנו יוצא הצינתוק<select id="tzCaller"><option value="">ברירת המחדל של המערכת</option>' +
      opts.map((o) => '<option value="' + esc(o[0]) + '"' + (o[0] === t.caller_id ? ' selected' : '') + '>' + esc(o[0]) + ' · ' + o[1] + '</option>').join('') +
      (t.caller_id && !opts.some((o) => o[0] === t.caller_id) ? '<option value="' + esc(t.caller_id) + '" selected>' + esc(t.caller_id) + ' (לא נמצא ברשימה המאושרת)</option>' : '') + '</select></label></div>' +
    '<div class="row" style="gap:10px;margin-top:10px;align-items:center">' + extState + '</div>' +
    '<p class="hint">השלוחה נלמדת אוטומטית מכל שיחה שנכנסת, ואפשר לתקן אותה כאן. הבדיקה קוראת את ה-ext.ini שלה בימות המשיח. הזיהויים ברשימה הם אלה שמאושרים במערכת להוצאת שיחות' + (a ? ' (' + opts.length + ')' : '') + '. צינתוק שיוצא מהמספר של קו ה-AI מאפשר לחזור אליו בלחיצה.</p>' +
    '<div class="row" style="gap:8px;margin-top:8px"><button class="btn primary sm" id="tzSave">' + ic('check') + ' שמירה</button></div></div>';
  $('#tzSave').onclick = async () => {
    try { await api('tzintuk/settings', { method: 'PUT', body: { ai_ext: $('#tzExt').value.trim(), caller_id: $('#tzCaller').value } }); toast('נשמר'); drawTzSettings().catch(fail); } catch (e) { fail(e); }
  };
}

async function viewTzintuk() {
  const r = await api('tzintuk');
  const main = $('#main');
  const sent = r.rows.filter((x) => x.status === 'sent').length, failed = r.rows.filter((x) => x.status === 'failed').length;
  const warn = [];
  if (!r.has_token) warn.push('<div class="note-box danger">' + ic('alert') + '<div>לשלוחת ה-AI לא הוגדר טוקן של ימות המשיח, ולכן אי אפשר לשלוח צינתוקים. מגדירים אותו בלשונית "חיבור והגדרות".</div></div>');
  if (!r.ai_ext) warn.push('<div class="note-box gold">' + ic('info') + '<div>עדיין לא ידוע איפה שלוחת ה-AI במערכת. זה נלמד אוטומטית מהשיחה הראשונה שנכנסת לשלוחה.</div></div>');
  main.innerHTML = warn.join('') + '<div class="note-box info">' + ic('info') + '<div>מתקשר שאומר "תצנתק לי כשזה מוכן" מקבל צינתוק חינמי כשמוזיקה או עבודה ברקע מסתיימת. לכל טלפון יש רשימת צינתוקים משלו בשם הטלפון. מי שלא רשום עובר פעם אחת לשלוחת הרשמה (' + esc(r.ai_ext ? r.ai_ext + '/99/' : '99/') + 'הטלפון), מקיש 1 וחוזר לשלוחת ה-AI.</div></div>' +
    '<div class="stats">' +
    '<div class="stat"><div class="ico t-accent">' + ic('bell') + '</div><div><b>' + num(r.rows.length) + '</b><span>בקשות לצינתוק</span></div></div>' +
    '<div class="stat"><div class="ico t-ok">' + ic('check') + '</div><div><b>' + num(sent) + '</b><span>נשלחו</span></div></div>' +
    '<div class="stat"><div class="ico t-danger">' + ic('alert') + '</div><div><b>' + num(failed) + '</b><span>תקלות</span></div></div>' +
    '<div class="stat"><div class="ico t-gold">' + ic('users') + '</div><div><b>' + num(r.phones.length) + '</b><span>טלפונים שביקשו</span></div></div></div>' +
    '<div class="card" id="tzs"><div class="card-b"><div class="skel"></div></div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('users') + ' מי ביקש ומי רשום</h3><span class="grow"></span><button class="btn sm" id="chk">' + ic('reset') + ' בדיקת הרשמה בימות המשיח</button></div>' +
    (r.phones.length ? '<div class="table-wrap"><table><thead><tr><th>לקוח</th><th>רשום לרשימה</th><th>בקשות</th><th>נשלחו</th><th>תקלות</th><th class="hide-sm">שלוחת הרשמה</th><th>אחרון</th><th></th></tr></thead><tbody>' + r.phones.map((p) =>
      '<tr><td><button class="link" data-phone="' + esc(p.phone) + '">' + phoneLabel(p.phone, p.name) + '</button></td><td data-reg="' + esc(p.phone) + '"><span class="muted small">לא נבדק</span></td>' +
      '<td>' + num(p.asked) + '</td><td>' + num(p.sent) + '</td><td>' + (p.failed ? '<span class="chip danger">' + num(p.failed) + '</span>' : '0') + '</td>' +
      '<td class="hide-sm" dir="ltr">' + esc(p.register_path) + '</td><td>' + ago(p.last) + '</td>' +
      '<td><button class="btn ghost sm" data-test="' + esc(p.phone) + '" title="שליחת צינתוק לבדיקה">' + ic('bell') + ' צינתוק בדיקה</button></td></tr>').join('') + '</tbody></table></div>'
      : '<div class="empty">' + ic('bell') + 'עדיין אף אחד לא ביקש צינתוק</div>') + '</div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('week') + ' יומן צינתוקים</h3></div>' +
    (r.rows.length ? r.rows.map((x) => '<div class="msg"><div class="msg-h"><span class="chip ' + (RING[x.status] || ['', ''])[1] + '">' + (RING[x.status] || [x.status])[0] + '</span>' +
      '<button class="link" data-phone="' + esc(x.phone) + '">' + phoneLabel(x.phone, x.name) + '</button><span>ביקש ' + fmtDate(x.at) + '</span>' + (x.sent_at ? '<span>· נשלח ' + fmtDate(x.sent_at) + '</span>' : '') +
      (x.status === 'sent' ? (x.told ? '<span class="chip">נאמר לו בשיחה הבאה</span>' : '<span class="chip gold">עוד לא חזר</span>') : '') + '<span class="grow"></span>' +
      (x.call_id ? '<button class="btn ghost sm" data-cv="' + esc(x.call_id) + '">' + ic('chat') + ' השיחה</button>' : '') +
      '<button class="btn ghost icon sm" data-tdel="' + x.id + '" title="מחיקה">' + ic('trash') + '</button></div>' +
      (x.what ? '<div class="msg-q">' + esc(x.what) + '</div>' : '') + (x.summary ? '<div class="msg-a' + (x.status === 'failed' ? ' err' : '') + '">' + esc(x.summary) + '</div>' : '') + '</div>').join('')
      : '<div class="empty">' + ic('week') + 'אין רשומות</div>') + '</div>';
  drawTzSettings().catch(fail);
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
  $$('[data-cv]', main).forEach((b) => { b.onclick = () => { state.conv = b.dataset.cv; showTab('messages'); }; });
  $$('[data-tdel]', main).forEach((b) => { b.onclick = async () => { try { await api('tzintuk/' + b.dataset.tdel, { method: 'DELETE' }); toast('נמחק'); viewTzintuk().catch(fail); } catch (e) { fail(e); } }; });
  $$('[data-test]', main).forEach((b) => { b.onclick = async () => {
    b.disabled = true;
    try { await api('tzintuk/test', { method: 'POST', body: { phone: b.dataset.test } }); toast('הצינתוק נשלח'); } catch (e) { fail(e); }
    b.disabled = false;
  }; });
  if ($('#chk')) $('#chk').onclick = async () => {
    $('#chk').disabled = true;
    try {
      const reg = await api('tzintuk/registered');
      $$('[data-reg]', main).forEach((td) => {
        const v = reg[td.dataset.reg];
        td.innerHTML = v === true ? '<span class="chip ok">רשום</span>' : v === false ? '<span class="chip warn">לא רשום</span>' : '<span class="chip danger">לא נבדק</span>';
      });
    } catch (e) { fail(e); }
    $('#chk').disabled = false;
  };
}

// ------------------------------------------------------------------ phones
let phonesCache = [];
async function viewPhones() {
  phonesCache = await api('phones');
  const cfg = (await api('config')).config;
  const main = $('#main');
  const draw = () => {
    const q = state.pq.replace(/\D/g, '') || state.pq;
    const rows = phonesCache.filter((p) => (state.pfilter === 'all' || p.status === state.pfilter || (state.pfilter === 'custom' && p.has_rules && (p.max_q != null || p.per || p.per_call != null || p.instructions))) &&
      (!state.pq || p.phone.includes(q) || p.name.includes(state.pq)));
    const count = (k) => phonesCache.filter((p) => p.status === k).length;
    $('#plist').innerHTML = rows.length ? '<div class="table-wrap"><table><thead><tr><th>טלפון</th><th>מצב</th><th>שימוש בתקופה</th><th class="hide-sm">הגבלות</th><th class="hide-sm">שאלות בסך הכל</th><th class="hide-sm">אחרון</th></tr></thead><tbody>' +
      rows.map((p) => {
        const [st, c] = STATUS[p.status];
        const own = [p.max_q != null || p.per ? 'מכסה' : '', p.per_call != null ? 'לשיחה' : '', p.instructions ? (p.instr_mode === 'replace' ? 'הנחיות במקום' : 'הנחיות') : '', (p.system_ids || []).length ? 'מערכות: ' + p.system_ids.length : '', p.emails ? 'מייל' : ''].filter(Boolean);
        return '<tr class="click" data-open="' + esc(p.phone) + '"><td>' + phoneLabel(p.phone, p.name) + (p.group_name ? ' <span class="chip gold">' + esc(p.group_name) + (p.shared ? ' · משותף' : '') + '</span>' : '') + '</td>' +
          '<td><span class="chip ' + c + '">' + st + '</span>' + (!p.allowed && p.status !== 'blocked' ? ' <span class="chip warn">לא מורשה</span>' : '') + '</td>' +
          '<td class="num">' + (p.limit > 0 ? num(p.used) + ' / ' + num(p.limit) + ' <span class="muted small">' + perText(p.eff_per) + '</span>' : num(p.used) + ' <span class="muted small">ללא הגבלה</span>') + '</td>' +
          '<td class="hide-sm">' + (own.length ? own.map((o) => '<span class="chip accent">' + o + '</span>').join(' ') : '<span class="muted small">כלליות</span>') + '</td>' +
          '<td class="hide-sm num">' + num(p.total) + '</td><td class="hide-sm muted small">' + ago(p.last_at) + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty">' + ic('users') + 'אין טלפונים להצגה</div>';
    $$('[data-open]', main).forEach((tr) => { tr.onclick = () => openPhone(tr.dataset.open); });
    $$('[data-pf]', main).forEach((b) => b.classList.toggle('on', b.dataset.pf === state.pfilter));
    $('#cnt-allowed').textContent = count('allowed'); $('#cnt-blocked').textContent = count('blocked');
  };
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>' + (cfg.access === 'all'
    ? 'כרגע <b>כל מספר מזוהה</b> יכול להשתמש בשלוחה, חוץ ממספרים חסומים.'
    : 'כרגע רק מספרים שסומנו <b>מורשה</b> יכולים להשתמש בשלוחה.') +
    ' המכסה הכללית: ' + (cfg.maxQ > 0 ? num(cfg.maxQ) + ' שאלות ' + perText(cfg.per) : 'ללא הגבלה') + ', ועד ' + num(cfg.perCall) + ' שאלות בשיחה. ' +
    '<button class="link" id="gorules">שינוי</button></div></div>' +
    '<div class="card"><div class="card-h"><div class="search">' + ic('search') + '<input id="pq" placeholder="חיפוש לפי מספר או שם" value="' + esc(state.pq) + '"></div>' +
    '<div class="seg"><button data-pf="all">הכל</button><button data-pf="allowed">מורשים <span class="count" id="cnt-allowed"></span></button><button data-pf="blocked">חסומים <span class="count" id="cnt-blocked"></span></button><button data-pf="custom">עם הגדרות אישיות</button></div>' +
    '<button class="btn primary" id="addp">' + ic('plus') + ' לקוח חדש</button></div><div id="plist"></div></div>';
  $('#gorules').onclick = () => showTab('rules');
  $('#pq').oninput = (e) => { state.pq = e.target.value.trim(); draw(); };
  $$('[data-pf]').forEach((b) => { b.onclick = () => { state.pfilter = b.dataset.pf; draw(); }; });
  $('#addp').onclick = () => openPhone('');
  draw();
}

async function openPhone(phone) {
  const p = phone ? await api('phones/' + encodeURIComponent(phone)) : { phone: '', name: '', status: 'default', max_q: null, per: null, per_call: null, instructions: '', instr_mode: 'add', has_rules: false, used: 0, total: 0, limit: 0 };
  const cfg = (await api('config')).config;
  const groups = await api('groups');
  const systems = await api('systems');
  const host = location.hostname.replace(/^www\./, '');
  const recent = phone ? (await api('messages?phone=' + encodeURIComponent(phone))).rows.slice(0, 5) : [];
  const d = dialog(phone ? ic('phone') + ' ' + phoneLabel(p.phone, p.name) : ic('plus') + ' לקוח חדש',
    (phone ? '<div class="row" style="margin-bottom:14px;gap:14px"><span class="chip ' + STATUS[p.status][1] + '">' + STATUS[p.status][0] + '</span>' +
      '<span>שימוש בתקופה הנוכחית: <b>' + num(p.used) + '</b>' + (p.limit > 0 ? ' מתוך ' + num(p.limit) + ' ' + perText(p.eff_per) : ' (ללא הגבלה)') + '</span>' +
      '<span class="muted">' + num(p.total) + ' שאלות בסך הכל</span></div>' : '') +
    '<form id="pf"><div class="grid2">' +
    (phone ? '' : '<label class="f">מספר טלפון<input name="phone" required inputmode="tel" dir="ltr" placeholder="05XXXXXXXX"></label>') +
    '<label class="f">שם לזיהוי (לא חובה)<input name="name" maxlength="80" value="' + esc(p.name) + '"></label>' +
    '<label class="f">מצב<select name="status">' + Object.entries(STATUS).map(([k, [t]]) => '<option value="' + k + '"' + (p.status === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label class="f">קבוצה<select name="group_id"><option value="">בלי קבוצה</option>' + groups.map((g) => '<option value="' + g.id + '"' + (p.group_id === g.id ? ' selected' : '') + '>' + esc(g.name) + (g.shared ? ' (מכסה משותפת)' : '') + '</option>').join('') + '</select></label>' +
    '</div><p class="hint">' + (cfg.access === 'all' ? '"רגיל" ו"מורשה" יכולים להשתמש כרגע (כל מספר מזוהה מורשה). "חסום" לא יכול.' : 'כרגע רק "מורשה" יכול להשתמש. "רגיל" ו"חסום" שומעים שאין להם הרשאה.') + '</p>' +
    '<div class="section-t">' + ic('shield') + ' הגבלות אישיות <span class="muted small" style="font-weight:400">ריק = כמו בהגדרה הכללית</span></div><div class="grid2">' +
    '<label class="f">כמה שאלות (0 = ללא הגבלה)<input name="max_q" type="number" min="0" max="99999" value="' + (p.max_q ?? '') + '" placeholder="כללי: ' + cfg.maxQ + '"></label>' +
    '<label class="f">בכל<span>' + perPicker('pper', p.per, true) + '</span></label>' +
    '<label class="f">כמה שאלות בשיחה אחת<input name="per_call" type="number" min="1" max="100" value="' + (p.per_call ?? '') + '" placeholder="כללי: ' + cfg.perCall + '"></label>' +
    '<label class="f">קטעי מוזיקה ביום (0 = אסור)<input name="music_per_day" type="number" min="0" max="1000" value="' + (p.music_per_day ?? '') + '" placeholder="' + (p.group_name ? 'מהקבוצה' : 'כללי') + ': ' + (p.eff_music ?? cfg.musicPerDay) + '"></label></div>' +
    '<p class="hint">שדה ריק לוקח את ההגדרה מהקבוצה, ואם אין קבוצה, מההגדרה הכללית. הגבלה אישית לא נספרת במכסה המשותפת של הקבוצה.</p>' +
    '<div class="section-t">' + ic('send') + ' מיילים ומערכות</div>' +
    '<label class="f">מיילים של הלקוח (מופרדים בפסיק)<input name="emails" dir="ltr" value="' + esc(p.emails || '') + '" placeholder="name@example.com"></label>' +
    (systems.length ? '<div class="grid2" style="margin-top:10px">' + systems.map((sy) => '<label class="switch"><input type="checkbox" name="sys" value="' + sy.id + '"' + ((p.system_ids || []).includes(sy.id) ? ' checked' : '') + '><div><b>' + esc(sy.name) + '</b></div></label>').join('') + '</div>'
      : '<p class="hint">עדיין לא חוברו מערכות (בלשונית "מערכות וטיוטות").</p>') +
    '<p class="hint">מייל ל-<b dir="ltr">ai@' + esc(host) + '</b> מהכתובות האלה, או שיחה מהטלפון הזה, עובדים על המערכות שסומנו (קודם טיוטה, ורק אחרי אישור עולה לשלוחה). עם יותר ממערכת אחת, ה-AI שואל באיזו לטפל. המיילים מקבלים את אותן הגדרות של הלקוח (הנחיות, נושאים). כל מייל שייך ללקוח אחד בלבד.</p>' +
    '<div class="section-t">' + ic('chat') + ' בשיחה</div><div class="grid2">' +
    '<label class="f">בתחילת שיחה, להשמיע כמה שאלות נותרו<select name="say_remaining">' + [['', 'כמו בהגדרה הכללית (' + (p.eff_say_remaining === false && p.say_remaining == null ? 'לא' : 'כן') + ')'], ['1', 'כן, להשמיע'], ['0', 'לא להשמיע']].map(([k, t]) => '<option value="' + k + '"' + (String(p.say_remaining ?? '') === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label class="f">שאלות על השירות (כמה נותרו, המכסה) כשהנושאים מוגבלים<select name="allow_service">' + [['', 'כמו בהגדרה הכללית'], ['1', 'מותרות'], ['0', 'חסומות']].map(([k, t]) => '<option value="' + k + '"' + (String(p.allow_service ?? '') === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '</div>' +
    '<div class="section-t">' + ic('shield') + ' נושאים מותרים בלבד</div>' +
    '<textarea name="topics" rows="2" maxlength="1000" placeholder="' + esc(p.eff_topics && !p.topics ? 'מהקבוצה או מההגדרה הכללית: ' + p.eff_topics : 'למשל: מערכות טלפוניות בימות המשיח') + '">' + esc(p.topics || '') + '</textarea>' +
    '<p class="hint">הגבלה טכנית: אחרי כל תשובה, מודל נפרד בודק שהשאלה והתשובה בנושאים האלה. אם לא, המתקשר שומע רק שאפשר לשאול על הנושאים האלה. גם חיפוש באינטרנט, גלישה ומוזיקה לא זמינים לו. ריק = בלי הגבלה (או מהקבוצה ומההגדרה הכללית).</p>' +
    '<div class="section-t">' + ic('spark') + ' הנחיות אישיות ל-AI</div>' +
    '<textarea name="instructions" rows="4" maxlength="8000" placeholder="למשל: ענה תמיד באנגלית. או: המתקשר הוא תלמיד, הסבר בפשטות">' + esc(p.instructions) + '</textarea>' +
    '<div class="seg" style="margin-top:8px"><label class="row" style="padding:5px 10px;cursor:pointer"><input type="radio" name="instr_mode" value="add"' + (p.instr_mode !== 'replace' ? ' checked' : '') + '> בנוסף להנחיות הכלליות</label>' +
    '<label class="row" style="padding:5px 10px;cursor:pointer"><input type="radio" name="instr_mode" value="replace"' + (p.instr_mode === 'replace' ? ' checked' : '') + '> במקום ההנחיות הכלליות</label></div>' +
    '<p class="hint">הכללים הקבועים (תשובה קצרה, טקסט רגיל להקראה) נשלחים תמיד.</p>' +
    '<p class="err" id="perr"></p></form>' +
    (recent.length ? '<div class="section-t">' + ic('chat') + ' שאלות אחרונות</div><div class="card" style="margin:0">' + recent.map((m) => msgItem(m)).join('') + '</div>' : ''),
    '<button class="btn primary" id="psave">' + ic('check') + ' שמירה</button>' +
    (phone ? '<button class="btn" id="pmsgs">' + ic('chat') + ' כל השאלות</button><button class="btn" id="preset">' + ic('reset') + ' איפוס המונה</button>' +
      (p.has_rules ? '<button class="btn danger" id="pdel">' + ic('trash') + ' הסרת ההגדרות</button>' : '') : ''));
  wirePer(d);
  $$('[data-phone]', d).forEach((b) => { b.onclick = () => {}; });
  $('#psave').onclick = async () => {
    const f = new FormData($('#pf'));
    const target = phone || String(f.get('phone') || '').trim();
    try {
      if (!target) throw new Error('הקלידו מספר טלפון');
      await api('phones/' + encodeURIComponent(target), { method: 'PUT', body: {
        name: f.get('name'), status: f.get('status'), max_q: f.get('max_q'), per: readPer(d, 'pper') || null, per_call: f.get('per_call'),
        group_id: f.get('group_id') || null, music_per_day: f.get('music_per_day'),
        instructions: f.get('instructions'), instr_mode: f.get('instr_mode'), topics: f.get('topics') || '',
        emails: f.get('emails') || '', system_ids: f.getAll('sys').map(Number),
        say_remaining: f.get('say_remaining') === '' ? null : f.get('say_remaining') === '1', allow_service: f.get('allow_service') === '' ? null : f.get('allow_service') === '1',
      } });
      d.close(); toast('נשמר'); if (state.tab === 'phones') viewPhones().catch(fail);
    } catch (e) { $('#perr').textContent = e.message; }
  };
  if (!phone) return;
  $('#pmsgs').onclick = () => { d.close(); state.phone = phone; state.offset = 0; state.q = ''; state.conv = ''; showTab('messages'); };
  $('#preset').onclick = async () => {
    if (!(await ask({ title: 'איפוס המונה', text: 'מעכשיו המספר יכול לשאול שוב את כל המכסה. השאלות הקודמות נשארות בהיסטוריה.', ok: 'איפוס' }))) return;
    try { await api('phones/' + encodeURIComponent(phone) + '/reset', { method: 'POST' }); toast('המונה אופס'); openPhone(phone); if (state.tab === 'phones') viewPhones().catch(fail); } catch (e) { fail(e); }
  };
  if ($('#pdel')) $('#pdel').onclick = async () => {
    if (!(await ask({ title: 'הסרת ההגדרות', text: 'השם, המצב, ההגבלות וההנחיות האישיות יימחקו, והמספר יחזור להגדרות הכלליות. השאלות נשארות.', ok: 'הסרה', danger: true }))) return;
    try { await api('phones/' + encodeURIComponent(phone), { method: 'DELETE' }); d.close(); toast('ההגדרות הוסרו'); if (state.tab === 'phones') viewPhones().catch(fail); } catch (e) { fail(e); }
  };
}

// ------------------------------------------------------------------ groups
const KIND = { request: ['בקשה', 'accent'], missing: ['יכולת חסרה', 'gold'], bug: ['תקלה', 'danger'] };
async function viewReports() {
  const filter = state.rfilter || 'open';
  const rows = await api('reports?status=' + filter);
  const main = $('#main');
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>כאן מה שמשתמשים ביקשו להעביר אליך ("תגיד לשימי…"), ומה שה-AI מצא שחסר או נכשל. כל פנייה נשלחת גם למייל של טלפון המנהל (בלשונית לקוחות). אפשר לשאול גם בטלפון: "השאירו לי משהו?".</div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('alert') + ' פניות</h3><div class="seg">' + [['open', 'פתוחות'], ['done', 'טופלו'], ['all', 'הכל']].map(([k, t]) => '<button class="' + (filter === k ? 'on' : '') + '" data-rf="' + k + '">' + t + '</button>').join('') + '</div></div>' +
    (rows.length ? rows.map((r) => '<div class="msg"><div class="msg-h"><span class="chip ' + (KIND[r.kind] || ['', ''])[1] + '">' + (KIND[r.kind] || [r.kind])[0] + '</span>' +
      (r.phone ? '<button class="link" data-phone="' + esc(r.phone) + '">' + phoneLabel(r.phone, r.name) + '</button>' : '') + '<span>' + fmtDate(r.at) + '</span><span class="chip">' + (r.via === 'email' ? 'מייל' : 'טלפון') + '</span>' +
      (r.status === 'done' ? '<span class="chip ok">טופל</span>' : '') + '<span class="grow"></span>' +
      '<button class="btn sm" data-ranswer="' + r.id + '">' + ic('chat') + (r.answer ? ' תשובה חדשה' : ' מענה למשתמש') + '</button>' +
      (r.status === 'open' ? '<button class="btn sm" data-rdone="' + r.id + '">' + ic('check') + ' טופל</button>' : '') +
      '<button class="btn ghost icon sm" data-rdel="' + r.id + '" title="מחיקה">' + ic('trash') + '</button></div>' +
      '<div class="msg-q">' + esc(r.subject) + '</div><div class="msg-a" style="white-space:pre-wrap">' + esc(r.details) + '</div>' +
      (r.context ? '<details style="margin-top:6px"><summary class="muted small">מהשיחה</summary><div class="small" style="white-space:pre-wrap">' + esc(r.context) + '</div></details>' : '') +
      (r.note ? '<div class="muted small">הערה: ' + esc(r.note) + '</div>' : '') +
      (r.answer ? '<div class="answer-box"><b>' + ic('send', ' style="width:13px;height:13px"') + ' התשובה שנשלחה ' + ago(r.answer_at) + (r.told ? ' · המשתמש קיבל אותה' : ' · ישמע בשיחה הבאה') + '</b>' + esc(r.answer) + '</div>' : '') +
      '<div class="reply-row" data-rbox="' + r.id + '" hidden><textarea rows="3" maxlength="4000" placeholder="התשובה למשתמש. תישלח אליו במייל, ואם פנה בטלפון ישמע אותה בפתיחת השיחה הבאה">' + esc(r.answer || '') + '</textarea>' +
      '<div class="row" style="gap:8px;margin-top:6px"><button class="btn primary sm" data-rsend="' + r.id + '">' + ic('send') + ' שליחה וסימון כטופל</button><button class="btn ghost sm" data-rcancel="' + r.id + '">ביטול</button></div></div>' +
      '</div>').join('')
      : '<div class="empty">' + ic('alert') + (filter === 'open' ? 'אין פניות פתוחות' : 'אין פניות') + '</div>') + '</div>';
  $$('[data-rf]', main).forEach((b) => { b.onclick = () => { state.rfilter = b.dataset.rf; viewReports().catch(fail); }; });
  $$('[data-ranswer]', main).forEach((b) => { b.onclick = () => { const box = $('[data-rbox="' + b.dataset.ranswer + '"]', main); box.hidden = !box.hidden; if (!box.hidden) $('textarea', box).focus(); }; });
  $$('[data-rcancel]', main).forEach((b) => { b.onclick = () => { $('[data-rbox="' + b.dataset.rcancel + '"]', main).hidden = true; }; });
  $$('[data-rsend]', main).forEach((b) => { b.onclick = async () => {
    const answer = $('textarea', $('[data-rbox="' + b.dataset.rsend + '"]', main)).value.trim();
    if (!answer) return toast('כתבו תשובה');
    b.disabled = true;
    try {
      const r = await api('reports/' + b.dataset.rsend + '/answer', { method: 'POST', body: { answer: answer } });
      toast(r.mailed_to.length ? 'נשלח במייל' + (r.will_hear_next_call ? ', וישמע גם בשיחה הבאה' : '') : 'נשמר. ישמע בשיחה הבאה');
      viewReports().catch(fail); refreshCounts();
    } catch (e) { fail(e); b.disabled = false; }
  }; });
  $$('[data-rdone]', main).forEach((b) => { b.onclick = async () => { try { await api('reports/' + b.dataset.rdone + '/done', { method: 'POST', body: {} }); toast('סומן כטופל'); viewReports().catch(fail); } catch (e) { fail(e); } }; });
  $$('[data-rdel]', main).forEach((b) => { b.onclick = async () => {
    if (!(await ask({ title: 'מחיקת הפנייה', text: 'הפנייה תימחק לגמרי.', ok: 'מחיקה', danger: true }))) return;
    try { await api('reports/' + b.dataset.rdel, { method: 'DELETE' }); toast('נמחק'); viewReports().catch(fail); } catch (e) { fail(e); }
  }; });
  $$('[data-phone]', main).forEach((b) => { b.onclick = () => openPhone(b.dataset.phone); });
}

async function viewGroups() {
  const [groups, { config: cfg }] = await Promise.all([api('groups'), api('config')]);
  const main = $('#main');
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>בקבוצה קובעים הגדרות לכמה טלפונים יחד: הרשאה, מכסת שאלות, מכסת מוזיקה והנחיות ל-AI. הגדרה אישית של טלפון גוברת על הקבוצה. ב<b>מכסה משותפת</b> כל חברי הקבוצה נספרים יחד.</div></div>' +
    '<div class="card"><div class="card-h"><h3>' + ic('shield') + ' קבוצות</h3><button class="btn primary" id="addg">' + ic('plus') + ' קבוצה חדשה</button></div>' +
    (groups.length ? '<div class="table-wrap"><table><thead><tr><th>קבוצה</th><th>חברים</th><th>מכסה</th><th class="hide-sm">מוזיקה ביום</th><th class="hide-sm">מצב</th></tr></thead><tbody>' +
      groups.map((g) => '<tr class="click" data-g="' + g.id + '"><td><b>' + esc(g.name) + '</b>' + (g.shared ? ' <span class="chip gold">משותפת</span>' : '') + (g.instructions ? ' <span class="chip accent">הנחיות</span>' : '') + '</td>' +
        '<td class="num">' + num(g.members) + '</td>' +
        '<td class="num">' + (g.max_q == null ? '<span class="muted small">כללי (' + (cfg.maxQ || 'ללא הגבלה') + ')</span>' : g.max_q === 0 ? 'ללא הגבלה' : (g.shared ? num(g.used) + ' / ' : '') + num(g.max_q) + ' <span class="muted small">' + perText(g.eff_per) + '</span>') + '</td>' +
        '<td class="hide-sm num">' + (g.music_per_day ?? '<span class="muted small">כללי</span>') + '</td>' +
        '<td class="hide-sm"><span class="chip ' + STATUS[g.status][1] + '">' + STATUS[g.status][0] + '</span></td></tr>').join('') + '</tbody></table></div>'
      : '<div class="empty">' + ic('shield') + 'עדיין אין קבוצות</div>') + '</div>';
  $('#addg').onclick = () => openGroup(null);
  $$('[data-g]', main).forEach((tr) => { tr.onclick = () => openGroup(+tr.dataset.g); });
}

async function openGroup(id) {
  const [cfg, g, phones] = await Promise.all([api('config').then((r) => r.config), id ? api('groups/' + id) : null, api('phones')]);
  const v = g || { name: '', status: 'default', max_q: null, per: null, per_call: null, music_per_day: null, shared: false, instructions: '', instr_mode: 'add', members: [] };
  const memberSet = new Set(v.members.map((m) => m.phone));
  const d = dialog(id ? ic('shield') + ' ' + esc(v.name) : ic('plus') + ' קבוצה חדשה',
    '<form id="gfm"><div class="grid2">' +
    '<label class="f">שם הקבוצה<input name="name" required maxlength="60" value="' + esc(v.name) + '"></label>' +
    '<label class="f">מצב לחברי הקבוצה<select name="status">' + Object.entries(STATUS).map(([k, [t]]) => '<option value="' + k + '"' + (v.status === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '</div><div class="section-t">' + ic('week') + ' הגבלות <span class="muted small" style="font-weight:400">ריק = כמו בהגדרה הכללית</span></div><div class="grid2">' +
    '<label class="f">כמה שאלות (0 = ללא הגבלה)<input name="max_q" type="number" min="0" max="99999" value="' + (v.max_q ?? '') + '" placeholder="כללי: ' + cfg.maxQ + '"></label>' +
    '<label class="f">בכל<span>' + perPicker('gp', v.per, true) + '</span></label>' +
    '<label class="f">כמה שאלות בשיחה אחת<input name="per_call" type="number" min="1" max="100" value="' + (v.per_call ?? '') + '" placeholder="כללי: ' + cfg.perCall + '"></label>' +
    '<label class="f">קטעי מוזיקה ביום (0 = אסור)<input name="music_per_day" type="number" min="0" max="1000" value="' + (v.music_per_day ?? '') + '" placeholder="כללי: ' + cfg.musicPerDay + '"></label>' +
    sw('shared', v.shared, 'מכסה משותפת', 'השאלות והמוזיקה של כל חברי הקבוצה נספרים יחד, ולא לכל טלפון בנפרד') +
    '</div><div class="section-t">' + ic('shield') + ' נושאים מותרים בלבד לחברי הקבוצה</div>' +
    '<textarea name="topics" rows="2" maxlength="1000" placeholder="ריק = כמו בהגדרה הכללית">' + esc(v.topics || '') + '</textarea>' +
    '<p class="hint">הגבלה טכנית: אחרי כל תשובה, מודל נפרד בודק שהשאלה והתשובה בנושאים האלה. אם לא, המתקשר שומע רק שאפשר לשאול על הנושאים האלה. גם חיפוש באינטרנט, גלישה ומוזיקה לא זמינים לו. ריק = בלי הגבלה.</p>' +
    '<div class="section-t">' + ic('spark') + ' הנחיות ל-AI לחברי הקבוצה</div>' +
    '<textarea name="instructions" rows="3" maxlength="8000">' + esc(v.instructions) + '</textarea>' +
    '<div class="seg" style="margin-top:8px"><label class="row" style="padding:5px 10px;cursor:pointer"><input type="radio" name="instr_mode" value="add"' + (v.instr_mode !== 'replace' ? ' checked' : '') + '> בנוסף להנחיות הכלליות</label>' +
    '<label class="row" style="padding:5px 10px;cursor:pointer"><input type="radio" name="instr_mode" value="replace"' + (v.instr_mode === 'replace' ? ' checked' : '') + '> במקום ההנחיות הכלליות</label></div>' +
    '<p class="err" id="gerr"></p></form>' +
    (id ? '<div class="section-t">' + ic('users') + ' חברי הקבוצה (' + v.members.length + ')</div>' +
      '<div class="row" style="margin-bottom:10px"><input id="gadd" list="gphones" dir="ltr" class="grow" placeholder="מספר טלפון להוספה" inputmode="tel"><datalist id="gphones">' +
      phones.filter((p) => !memberSet.has(p.phone)).map((p) => '<option value="' + esc(p.phone) + '">' + esc(p.name) + '</option>').join('') + '</datalist>' +
      '<button class="btn" id="gaddb">' + ic('plus') + ' הוספה</button></div>' +
      (v.members.length ? '<div class="card" style="margin:0">' + v.members.map((m) => '<div class="msg row"><span class="grow">' + phoneLabel(m.phone, m.name) + '</span><button class="btn ghost sm danger" data-rm="' + esc(m.phone) + '">' + ic('x') + ' הוצאה</button></div>').join('') + '</div>'
        : '<p class="muted small">עדיין אין חברים. מוסיפים כאן, או בחלון של כל טלפון.</p>') : '<p class="hint">אחרי השמירה אפשר להוסיף חברים.</p>'),
    '<button class="btn primary" id="gsave">' + ic('check') + ' שמירה</button>' +
    (id ? '<button class="btn" id="greset">' + ic('reset') + ' איפוס המונה המשותף</button><button class="btn danger" id="gdel">' + ic('trash') + ' מחיקת הקבוצה</button>' : ''));
  wirePer(d);
  $('#gsave').onclick = async () => {
    const f = new FormData($('#gfm'));
    const body = { name: f.get('name'), status: f.get('status'), max_q: f.get('max_q'), per: readPer(d, 'gp') || null, per_call: f.get('per_call'), music_per_day: f.get('music_per_day'),
      shared: f.has('shared'), instructions: f.get('instructions'), instr_mode: f.get('instr_mode'), topics: f.get('topics') || '' };
    try {
      const r = await api(id ? 'groups/' + id : 'groups', { method: id ? 'PUT' : 'POST', body });
      toast('נשמר'); viewGroups().catch(fail);
      if (!id) openGroup(r.id); else d.close();
    } catch (e) { $('#gerr').textContent = e.message; }
  };
  if (!id) return;
  const addMember = async () => {
    try { await api('groups/' + id + '/members', { method: 'POST', body: { phone: $('#gadd').value.trim() } }); toast('נוסף'); openGroup(id); viewGroups().catch(fail); } catch (e) { fail(e); }
  };
  $('#gaddb').onclick = addMember;
  $('#gadd').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); addMember(); } };
  $$('[data-rm]', d).forEach((b) => { b.onclick = async () => {
    try { await api('groups/' + id + '/members/' + encodeURIComponent(b.dataset.rm), { method: 'DELETE' }); toast('הוצא מהקבוצה'); openGroup(id); viewGroups().catch(fail); } catch (e) { fail(e); }
  }; });
  $('#greset').onclick = async () => {
    if (!(await ask({ title: 'איפוס המונה המשותף', text: 'מעכשיו הקבוצה יכולה לשאול שוב את כל המכסה המשותפת. ההיסטוריה נשארת.', ok: 'איפוס' }))) return;
    try { await api('groups/' + id + '/reset', { method: 'POST' }); toast('המונה אופס'); viewGroups().catch(fail); } catch (e) { fail(e); }
  };
  $('#gdel').onclick = async () => {
    if (!(await ask({ title: 'מחיקת הקבוצה', text: 'החברים יישארו, בלי קבוצה, ויחזרו להגדרות הכלליות או האישיות שלהם.', ok: 'מחיקה', danger: true }))) return;
    try { await api('groups/' + id, { method: 'DELETE' }); d.close(); toast('הקבוצה נמחקה'); viewGroups().catch(fail); } catch (e) { fail(e); }
  };
}

// ------------------------------------------------------------------ rules (general limits and instructions)
const sw = (name, on, title, sub) => '<label class="switch"><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '><div><b>' + title + '</b><span>' + sub + '</span></div></label>';

async function viewRules() {
  const { config: c, defaults } = await api('config');
  const main = $('#main');
  main.innerHTML = '<form id="rf" class="card"><div class="card-h"><h3>' + ic('shield') + ' הגבלות והנחיות לכולם</h3></div><div class="card-b">' +
    '<div class="section-t">' + ic('phone') + ' השלוחה</div><div class="grid2">' +
    sw('enabled', c.enabled, 'השלוחה פתוחה', 'כשסגורה, מתקשרים שומעים "השירות סגור כעת"') +
    '<label class="f">מי מורשה להשתמש<select name="access"><option value="all"' + (c.access === 'all' ? ' selected' : '') + '>כל מספר מזוהה, חוץ מחסומים</option><option value="list"' + (c.access === 'list' ? ' selected' : '') + '>רק מספרים שסומנו "מורשה"</option></select></label>' +
    '</div><p class="hint">מספר חסוי לא יכול להשתמש אף פעם, כי ההגבלות נספרות לפי מספר הטלפון. מורשים וחסומים מסמנים בלשונית "טלפונים והרשאות".</p>' +
    '<div class="section-t">' + ic('key') + ' ניהול בקול</div>' +
    '<div class="grid2"><label class="f">טלפונים של מנהל (מופרדים בפסיק)<input name="adminPhones" dir="ltr" value="' + esc((c.adminPhones || []).join(', ')) + '" placeholder="0501234567"></label>' +
    '<label class="f">שם המנהל (למי להפנות בקשות ניהול)<input name="adminName" maxlength="40" value="' + esc(c.adminName || '') + '" placeholder="מנהל השלוחה"></label></div>' +
    '<p class="hint">מהמספרים האלה אפשר לבקש בשיחה פעולות ניהול, למשל "תחסום את 050...", "תן ל-050... עשרים שאלות ביום", "תאפס את המונה של...", "תסגור את השלוחה", "כמה שאלות היו היום". הם לא מוגבלים במכסה. שימו לב: מספר מתקשר אפשר לזייף, ולכן לא כדאי לתת כאן מספר שאינו בשימוש שלכם בלבד.</p>' +
    '<div class="section-t">' + ic('week') + ' כמה שאלות</div><div class="grid2">' +
    '<label class="f">כמה שאלות לכל טלפון (0 = ללא הגבלה)<input name="maxQ" type="number" min="0" max="99999" value="' + c.maxQ + '"></label>' +
    '<label class="f">בכל<span>' + perPicker('gper', c.per, false) + '</span></label>' +
    '<label class="f">כמה שאלות בשיחה אחת<input name="perCall" type="number" min="1" max="100" value="' + c.perCall + '"></label>' +
    sw('sayRemaining', c.sayRemaining, 'להשמיע כמה שאלות נותרו', 'בתחילת השיחה: "נותרו לכם 7 שאלות היום"') +
    '</div><p class="hint">שאלה נספרת רק כשהתקבלה עליה תשובה. תקלה לא נספרת. לטלפון מסוים אפשר לקבוע מכסה אחרת.</p>' +
    '<div class="section-t">' + ic('shield') + ' נושאים מותרים בלבד (לכל המתקשרים)</div>' +
    '<textarea name="topics" rows="2" maxlength="1000" placeholder="למשל: מערכות טלפוניות בימות המשיח, שלוחות, העלאה ועריכה של קבצים">' + esc(c.topics || '') + '</textarea>' +
    '<p class="hint">הגבלה טכנית: אחרי כל תשובה, מודל נפרד בודק שהשאלה והתשובה בנושאים האלה. אם לא, המתקשר שומע רק שאפשר לשאול על הנושאים האלה. גם חיפוש באינטרנט, גלישה ומוזיקה לא זמינים לו. ריק = בלי הגבלה. מנהל לא מוגבל.</p>' +
    sw('allowService', c.allowService !== false, 'שאלות על השירות מותרות גם בהגבלת נושאים', 'כמה שאלות נותרו, המכסה, מה אפשר לשאול. לכל לקוח אפשר לקבוע אחרת') +
    '<div class="section-t">' + ic('spark') + ' הנחיות ל-AI (לכל המתקשרים)</div>' +
    '<textarea name="instructions" rows="8" maxlength="8000">' + esc(c.instructions) + '</textarea>' +
    '<p class="hint">ההנחיות נשלחות ל-Gemini בכל שאלה, כהוראות מערכת. כאן קובעים על מה מותר ואסור לדבר, באיזה סגנון לענות, ומה לומר כשנשאלים על נושא אסור. לטלפון מסוים אפשר להוסיף הנחיות או להחליף אותן. ' +
    '<button type="button" class="link" id="defi">החזרת ברירת המחדל</button></p>' +
    '<div class="section-t">' + ic('chat') + ' מה שומעים בטלפון</div><div class="grid2">' +
    '<label class="f">פתיח בתחילת השיחה<input name="greeting" maxlength="500" value="' + esc(c.greeting) + '"></label>' +
    '<label class="f">אחרי כל תשובה<input name="nextPrompt" maxlength="500" value="' + esc(c.nextPrompt) + '"></label>' +
    '</div>' +
    '<div class="section-t">' + ic('ban') + ' מיילים מכתובות לא רשומות</div><div class="grid2">' +
    '<label class="f">מה עונים לכתובת שאינה של לקוח<select name="mailUnknown"><option value="reply"' + (c.mailUnknown !== 'silent' ? ' selected' : '') + '>תשובה קבועה שהכתובת לא רשומה</option><option value="silent"' + (c.mailUnknown === 'silent' ? ' selected' : '') + '>לא עונים בכלל</option></select></label>' +
    sw('mailUnknownVerified', c.mailUnknownVerified !== false, 'לענות רק לשולח מאומת', 'מייל שלא עבר אימות (DKIM/DMARC) לא מקבל תשובה, כדי לא לשלוח מיילים למי שזייפו את הכתובת שלו') +
    '</div><label class="f">התשובה לכתובת לא רשומה<textarea name="mailUnknownText" rows="2" maxlength="1000">' + esc(c.mailUnknownText || '') + '</textarea></label>' +
    '<p class="hint">מייל מכתובת שאינה משויכת ללקוח לא נשלח ל-Gemini בכלל ולא עולה כסף. משייכים כתובת ללקוח בלשונית "לקוחות".</p>' +
    '<div class="section-t">' + ic('shield') + ' הגנה מהצפה במייל</div><div class="grid2">' +
    '<label class="f">על מי חלה ההגבלה<select name="mailFloodScope"><option value="unknown"' + (c.mailFloodScope !== 'all' ? ' selected' : '') + '>רק כתובות לא רשומות (וכתובת לקוח שלא אומתה)</option><option value="all"' + (c.mailFloodScope === 'all' ? ' selected' : '') + '>כל השולחים, חוץ ממנהל מאומת</option></select></label>' +
    '<label class="f">יותר מכמה מיילים (0 = בלי הגבלה)<input name="mailFloodMax" type="number" min="0" max="1000" value="' + c.mailFloodMax + '"></label>' +
    '<label class="f">בתוך כמה דקות<input name="mailFloodMin" type="number" min="1" max="10080" value="' + c.mailFloodMin + '"></label>' +
    '<label class="f">חסימה לכמה שעות<input name="mailBlockHours" type="number" min="1" max="720" value="' + c.mailBlockHours + '"></label>' +
    '</div><label class="f">ההודעה בזמן החסימה ({hours} = מספר השעות)<textarea name="mailBlockText" rows="2" maxlength="1000">' + esc(c.mailBlockText || '') + '</textarea></label>' +
    '<p class="hint">כתובת שעוברת את המספר נחסמת: היא מקבלת את ההודעה הזו פעם אחת, ועד סוף החסימה לא עונים לה בכלל. את החסימות הפעילות רואים ומשחררים למטה.</p>' +
    '</div><div class="save-bar"><button class="btn primary">' + ic('check') + ' שמירה</button><span class="muted small">שינוי חל מהשיחה הבאה</span></div></form>' +
    '<div class="card" id="mg"></div>';
  wirePer(main);
  drawMailGuard().catch(fail);
  $('#defi').onclick = () => { $('[name=instructions]').value = defaults.instructions; };
  $('#rf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('config', { method: 'PUT', body: {
        enabled: f.has('enabled'), access: f.get('access'), adminPhones: String(f.get('adminPhones') || '').split(/[\s,;]+/).filter(Boolean), adminName: f.get('adminName') || '', maxQ: f.get('maxQ'), per: readPer(main, 'gper'), perCall: f.get('perCall'), sayRemaining: f.has('sayRemaining'),
        instructions: f.get('instructions'), topics: f.get('topics') || '', allowService: f.has('allowService'), greeting: f.get('greeting'), nextPrompt: f.get('nextPrompt'),
        mailUnknown: f.get('mailUnknown'), mailUnknownVerified: f.has('mailUnknownVerified'), mailUnknownText: f.get('mailUnknownText') || '',
        mailFloodScope: f.get('mailFloodScope'), mailFloodMax: f.get('mailFloodMax'), mailFloodMin: f.get('mailFloodMin'), mailBlockHours: f.get('mailBlockHours'), mailBlockText: f.get('mailBlockText') || '',
      } });
      toast('נשמר');
    } catch (err) { fail(err); }
  };
}

// the mail guard: blocks in force, and the unknown addresses that wrote lately
async function drawMailGuard() {
  const box = $('#mg');
  if (!box) return;
  const g = await api('mail-guard');
  const left = (u) => { const h = Math.max(0, u - g.now) / 3600; return h >= 1 ? 'עוד ' + Math.ceil(h) + ' שע׳' : 'עוד ' + Math.max(1, Math.ceil(h * 60)) + ' דק׳'; };
  const blocked = new Set(g.blocks.map((b) => b.addr));
  box.innerHTML = '<div class="card-h"><h3>' + ic('ban') + ' מיילים חסומים ושולחים לא רשומים</h3></div><div class="card-b">' +
    '<div class="section-t">חסומים עכשיו</div>' +
    (g.blocks.length ? '<div class="table-wrap"><table><thead><tr><th>כתובת</th><th>מיילים</th><th>נחסם</th><th>החסימה</th><th></th></tr></thead><tbody>' + g.blocks.map((b) =>
      '<tr><td dir="ltr">' + esc(b.addr) + (b.known ? ' <span class="chip">לקוח</span>' : '') + '</td><td>' + num(b.hits) + '</td><td>' + ago(b.at) + '</td><td>' + left(b.until) + '</td>' +
      '<td><button class="btn sm" data-unblock="' + esc(b.addr) + '">' + ic('check') + ' שחרור</button></td></tr>').join('') + '</tbody></table></div>'
      : '<p class="muted small">אין חסימות פעילות.</p>') +
    '<div class="grid2" style="margin-top:10px"><label class="f">חסימה ידנית של כתובת<input id="mgAddr" dir="ltr" placeholder="name@example.com"></label>' +
    '<label class="f">לכמה שעות<input id="mgHours" type="number" min="1" max="87600" placeholder="ברירת המחדל"></label></div>' +
    '<button class="btn sm" id="mgBlock">' + ic('ban') + ' חסימה</button>' +
    '<div class="section-t">כתובות לא רשומות שכתבו (30 יום)</div>' +
    (g.unknown.length ? '<div class="table-wrap"><table><thead><tr><th>כתובת</th><th>מיילים</th><th>אחרון</th><th>נושא</th><th></th></tr></thead><tbody>' + g.unknown.map((u) =>
      '<tr><td dir="ltr">' + esc(u.addr) + '</td><td>' + num(u.n) + '</td><td>' + ago(u.last) + '</td><td>' + esc(u.subject || '') + '</td>' +
      '<td>' + (blocked.has(u.addr) ? '<span class="chip warn">חסום</span>' : '<button class="btn ghost sm" data-block="' + esc(u.addr) + '">' + ic('ban') + ' חסימה</button>') + '</td></tr>').join('') + '</tbody></table></div>'
      : '<p class="muted small">לא כתבו כתובות לא רשומות.</p>') +
    '<p class="hint">כדי לתת לכתובת גישה, מוסיפים אותה ללקוח בלשונית "לקוחות".</p></div>';
  const block = async (addr, hours) => {
    try { await api('mail-guard/block', { method: 'POST', body: { addr: addr, hours: hours || undefined } }); toast('נחסם'); drawMailGuard().catch(fail); } catch (e) { fail(e); }
  };
  $$('[data-unblock]', box).forEach((b) => { b.onclick = async () => {
    try { await api('mail-guard/' + encodeURIComponent(b.dataset.unblock), { method: 'DELETE' }); toast('שוחרר'); drawMailGuard().catch(fail); } catch (e) { fail(e); }
  }; });
  $$('[data-block]', box).forEach((b) => { b.onclick = () => block(b.dataset.block); });
  $('#mgBlock').onclick = () => block(String($('#mgAddr').value || '').trim(), Number($('#mgHours').value) || 0);
}

// ------------------------------------------------------------------ test
const testChat = [];
let testSession = 's' + Date.now(); // one browser per test conversation, closed on "new conversation"
async function viewTest() {
  const main = $('#main');
  const draw = () => {
    $('#chat').innerHTML = testChat.length ? testChat.map((m) => '<div class="bubble q">' + esc(m.question) + '</div>' +
      (m.error ? '<div class="bubble e">' + esc(m.error) + '</div>' : m.answer == null ? '<div class="bubble a muted">חושב…</div>' : '<div class="bubble a">' + esc(m.answer) + '<span class="meta">' + (m.ms / 1000).toFixed(1) + ' שנ׳ · ' + m.answer.length + ' תווים</span></div>')).join('')
      : '<div class="empty">' + ic('spark') + 'כתבו שאלה כדי לבדוק איך השלוחה תענה, עם ההנחיות וההגדרות השמורות</div>';
  };
  main.innerHTML = '<div class="card"><div class="card-h"><h3>' + ic('spark') + ' בדיקה מהדפדפן</h3>' +
    '<label class="row small muted">בתור הטלפון<input id="tph" dir="ltr" inputmode="tel" placeholder="כללי" style="width:140px" value="' + esc(store.get('ai_test_phone') || '') + '"></label>' +
    '<button class="btn sm" id="tclear">' + ic('reset') + ' שיחה חדשה</button></div><div class="card-b"><div class="chat" id="chat"></div>' +
    '<form id="tf" class="row"><input id="tq" class="grow" placeholder="השאלה, כמו שהמתקשר היה אומר אותה" autocomplete="off"><button class="btn primary">' + ic('send') + ' שליחה</button></form>' +
    '<p class="hint">הבדיקה לא נרשמת בשיחות ולא נספרת במכסה. עם מספר טלפון, נשלחות גם ההנחיות האישיות שלו. <button class="link" id="tsys">מה נשלח ל-AI?</button></p></div></div>';
  draw();
  $('#tclear').onclick = () => {
    api('test/end', { method: 'POST', body: { session: testSession } }).catch(() => {});
    testSession = 's' + Date.now(); testChat.length = 0; draw();
  };
  $('#tph').onchange = (e) => store.set('ai_test_phone', e.target.value.trim() || null);
  let lastSystem = '';
  $('#tsys').onclick = () => dialog(ic('info') + ' ההוראות שנשלחות ל-Gemini', lastSystem ? '<pre style="direction:rtl;text-align:right">' + esc(lastSystem) + '</pre>' : '<p class="muted">שלחו שאלה קודם.</p>');
  $('#tf').onsubmit = async (e) => {
    e.preventDefault();
    const question = $('#tq').value.trim();
    if (!question) return;
    $('#tq').value = '';
    const history = testChat.filter((m) => m.answer).map((m) => ({ question: m.question, answer: m.answer }));
    const item = { question, answer: null };
    testChat.push(item); draw();
    try {
      const r = await api('test', { method: 'POST', body: { question, history, phone: $('#tph').value.trim() || null, session: testSession } });
      Object.assign(item, { answer: r.answer + ((r.actions || []).length ? '\n\n[בוצע: ' + r.actions.map((x) => x.name).join(', ') + ']' : ''), ms: r.ms }); lastSystem = r.system;
      if (r.allowed === false) toast('שימו לב: למספר הזה אין הרשאה בשלוחה', true);
    } catch (err) { item.error = err.message; }
    draw();
  };
}

// ------------------------------------------------------------------ audio from free text
async function viewAudio() {
  const [{ config: c }, voices] = await Promise.all([api('config'), api('voices')]);
  const draft = store.get('ai_audio_prompt') || '';
  const main = $('#main');
  main.innerHTML = '<div class="card"><div class="card-h"><h3>' + ic('chat') + ' יצירת קטע אודיו</h3></div><div class="card-b">' +
    '<p class="hint" style="margin-top:0">כתבו בחופשיות מה ליצור: איך לומר (קול, קצב, הגייה, הפסקות) ואת הטקסט להקראה. הכל נשלח כמו שהוא למודל הקול של Gemini. בקול "אוטומטי" נבחר הקול שמתאים למה שכתבתם (למשל "קול גברי חם"), ואחרת הקול שבוחרים ברשימה.</p>' +
    '<textarea id="aprompt" rows="12" maxlength="8000" placeholder="למשל: הקרא בקול חם ואיטי את הטקסט הבא: ...">' + esc(draft) + '</textarea>' +
    '<div class="grid2" style="margin-top:12px">' +
    '<label class="f">קול<select id="avoice">' + '<option value="auto">אוטומטי: לפי מה שכתוב בבקשה</option>' +
      '<optgroup label="קולות גברים">' + voices.filter((v) => v.gender === 'גבר').map((v) => '<option value="' + v.name + '"' + (store.get('ai_audio_voice') === v.name ? ' selected' : '') + '>' + v.name + ' · ' + esc(v.sound) + '</option>').join('') + '</optgroup>' +
      '<optgroup label="קולות נשים">' + voices.filter((v) => v.gender === 'אישה').map((v) => '<option value="' + v.name + '"' + (store.get('ai_audio_voice') === v.name ? ' selected' : '') + '>' + v.name + ' · ' + esc(v.sound) + '</option>').join('') + '</optgroup>' +
      '</select></label>' +
    '<label class="f">מודל הקול<input id="amodel" dir="ltr" value="' + esc(c.ttsModel) + '"></label>' +
    '</div><div class="section-t">' + ic('phone') + ' העלאה לימות המשיח <span class="muted small" style="font-weight:400">לא חובה: ריק = רק יצירה והורדה</span></div><div class="grid2">' +
    '<label class="f">תיקייה (שלוחה), למשל 1 או 1/2<input id="afolder" dir="ltr" value="' + esc(store.get('ai_audio_folder') || '') + '"></label>' +
    '<label class="f">שם הקובץ, למשל 000<input id="aname" dir="ltr" value="' + esc(store.get('ai_audio_name') || '') + '"></label>' +
    '</div><div class="row" style="margin-top:14px"><button class="btn primary" id="ago">' + ic('spark') + ' צור</button><span class="muted small" id="astate"></span></div>' +
    '<div id="aout" style="margin-top:14px"></div></div></div>';
  $('#aprompt').oninput = (e) => store.set('ai_audio_prompt', e.target.value);
  if (!store.get('ai_audio_voice')) $('#avoice').value = 'auto';
  $('#avoice').onchange = (e) => store.set('ai_audio_voice', e.target.value);
  $('#ago').onclick = async () => {
    const btn = $('#ago');
    const prompt = $('#aprompt').value.trim();
    if (!prompt) return toast('כתבו מה ליצור', true);
    const folder = $('#afolder').value.trim(), name = $('#aname').value.trim();
    store.set('ai_audio_folder', folder || null); store.set('ai_audio_name', name || null);
    btn.disabled = true; $('#astate').textContent = 'יוצר… (קטע ארוך יכול לקחת עד דקה)';
    const t0 = Date.now();
    try {
      const res = await fetch(API + 'audio', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, voice: $('#avoice').value, model: $('#amodel').value.trim(), folder, name }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) || 'שגיאה');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const up = res.headers.get('X-Yemot-Path');
      const used = voices.find((v) => v.name === res.headers.get('X-Voice'));
      $('#aout').innerHTML = '<div class="row" style="margin-top:8px"><button class="btn primary" id="aplay">' + ic('send') + ' השמעה</button><a class="btn" href="' + url + '" download="audio.wav">' + ic('down') + ' הורדה</a>' +
        (up ? '<span class="chip ok">' + ic('check', ' style="width:12px;height:12px"') + ' הועלה לימות המשיח: ' + esc(decodeURIComponent(up)) + '</span>' : '') +
        (used ? '<span class="chip">' + esc(used.name + ' · ' + used.gender + ', ' + used.sound) + '</span>' : '') +
        '<span class="muted small">' + ((Date.now() - t0) / 1000).toFixed(1) + ' שנ׳</span></div>';
      $('#astate').textContent = '';
      $('#aplay').onclick = () => playBlob(blob, 'האודיו שנוצר', prompt.slice(0, 80), 'audio.wav');
      playBlob(blob, 'האודיו שנוצר', prompt.slice(0, 80), 'audio.wav');
    } catch (e) { $('#astate').textContent = ''; fail(e); }
    btn.disabled = false;
  };
}

// ------------------------------------------------------------------ connected systems, clients, drafts and audio jobs
const OVERWRITE = [['ask', 'לשאול לפני דריסה'], ['never', 'אף פעם לא לדרוס'], ['allow', 'מותר לדרוס']];
const lines = (t) => String(t || '').split(/[\n,;]+/).map((x) => x.trim()).filter(Boolean);
const target = (d) => '/' + (d.target_folder ? d.target_folder + '/' : '') + d.target_file;

async function viewSystems() {
  const [systems, drafts, jobs] = await Promise.all([api('systems'), api('drafts'), api('jobs')]);
  const host = location.hostname.replace(/^www\./, '');
  const waiting = drafts.filter((d) => d.status === 'draft');
  const main = $('#main');
  main.innerHTML = '<div class="note-box info">' + ic('info') + '<div>את המערכות משייכים ל<b>לקוחות</b> (בלשונית "לקוחות"): לכל לקוח הטלפון שלו, המיילים שלו והמערכות שלו. מייל ל-<b dir="ltr">ai@' + esc(host) + '</b> עם קובץ שמע, או שיחה מהטלפון של הלקוח, יוצרים קודם <b>טיוטה</b>: שומעים אותה, ורק אחרי אישור היא עולה לשלוחה. ' +
    'לכל <b>מערכת</b> קובעים כללים: לאילו שלוחות מותר להעלות, מה חסום תמיד (למשל <span dir="ltr">/M1000</span>), ואם מותר לדרוס קבצים קיימים.</div></div>' +

    '<div class="card"><div class="card-h"><h3>' + ic('chat') + ' טיוטות שמחכות לאישור</h3><span class="chip">' + waiting.length + '</span></div>' +
    (waiting.length ? waiting.map((d) => '<div class="msg row"><div class="grow"><div class="msg-h"><b>' + esc(d.client || d.who) + '</b><span class="chip accent">' + esc(d.system || '') + '</span><span dir="ltr">' + esc(target(d)) + '</span>' +
      (d.seconds ? '<span class="chip">' + d.seconds + ' שנ׳</span>' : '') + '<span>' + fmtDate(d.at) + '</span><span class="chip">' + (d.via === 'email' ? 'מייל' : 'טלפון') + '</span></div></div>' +
      '<button class="btn ghost sm" data-dplay="' + d.id + '">' + ic('send') + ' השמעה</button><button class="btn sm primary" data-dpub="' + d.id + '">' + ic('check') + ' העלאה</button><button class="btn ghost sm danger" data-ddel="' + d.id + '">' + ic('x') + ' ביטול</button></div>').join('')
      : '<div class="empty">' + ic('chat') + 'אין טיוטות שמחכות</div>') + '</div>' +

    '<div class="card"><div class="card-h"><h3>' + ic('phone') + ' מערכות</h3><button class="btn primary" id="adds">' + ic('plus') + ' חיבור מערכת</button></div>' +
    (systems.length ? '<div class="table-wrap"><table><thead><tr><th>מערכת</th><th>שלוחות מותרות</th><th>חסום</th><th class="hide-sm">דריסה</th></tr></thead><tbody>' +
      systems.map((x) => { let r = {}; try { r = JSON.parse(x.rules || '{}'); } catch {}
        return '<tr class="click" data-s="' + x.id + '"><td><b>' + esc(x.name) + '</b></td><td dir="ltr" class="small">' + esc((r.allow || []).join(', ') || 'הכל') + '</td><td dir="ltr" class="small">' + esc((r.deny || []).join(', ') || '–') + '</td><td class="hide-sm small">' + esc((OVERWRITE.find((o) => o[0] === (r.overwrite || 'ask')) || [])[1] || '') + '</td></tr>'; }).join('') +
      '</tbody></table></div>' : '<div class="empty">' + ic('phone') + 'עדיין לא חוברו מערכות</div>') + '</div>' +

    '<div class="card"><div class="card-h"><h3>' + ic('reset') + ' פעולות אחרונות</h3></div>' +
    (jobs.length ? jobs.slice(0, 40).map((j) => {
      let req = {}; try { req = JSON.parse(j.request); } catch {}
      let res = j.result; try { const r = JSON.parse(j.result); res = Array.isArray(r) ? r.map((x) => 'טיוטה ' + x.draft + ' ← ' + x.target).join(', ') : (r.uploaded || []).join(', ') + (r.seconds ? ' · ' + r.seconds + ' שנ׳' : ''); } catch {}
      const st = { ok: ['בוצע', 'ok'], draft: ['טיוטה', 'gold'], error: ['נכשל', 'danger'] }[j.status] || [j.status, ''];
      return '<div class="msg"><div class="msg-h"><span class="chip">' + (j.via === 'email' ? 'מייל' : j.via === 'admin' ? 'ממשק' : 'טלפון') + '</span><span dir="ltr">' + esc(j.who) + '</span><span>' + fmtDate(j.at) + '</span>' +
        (j.system ? '<span class="chip accent">' + esc(j.system) + '</span>' : '') + '<span class="chip ' + st[1] + '">' + st[0] + '</span></div>' +
        '<div class="msg-q small" dir="ltr" style="text-align:right">' + esc(req.publish ? 'העלאת טיוטה ' + req.publish + (req.overwrite ? ' (עם דריסה)' : '') : [req.source, req.folder && '→ ' + req.folder, req.name, req.start != null && 'מ-' + req.start, req.end != null && 'עד ' + req.end, req.split_every && 'חלקים של ' + req.split_every, req.music && 'מוזיקה: ' + req.music.source, req.effects && req.effects.length && 'אפקטים'].filter(Boolean).join(' ')) + '</div>' +
        '<div class="msg-a' + (j.status === 'error' ? ' err' : '') + '">' + esc(res) + '</div></div>';
    }).join('') : '<div class="empty">' + ic('reset') + 'עדיין לא בוצעו פעולות</div>') + '</div>';

  $('#adds').onclick = () => openSystem(null);
  $$('[data-s]', main).forEach((tr) => { tr.onclick = () => openSystem(systems.find((x) => x.id === +tr.dataset.s)); });
  $$('[data-dplay]', main).forEach((b) => { b.onclick = () => playUrl(b, 'drafts/' + b.dataset.dplay + '/audio', 'טיוטה ' + b.dataset.dplay); });
  $$('[data-ddel]', main).forEach((b) => { b.onclick = async () => {
    if (!(await ask({ title: 'ביטול הטיוטה', text: 'הטיוטה לא תעלה למערכת ותימחק.', ok: 'ביטול הטיוטה', danger: true }))) return;
    try { await api('drafts/' + b.dataset.ddel, { method: 'DELETE' }); toast('בוטלה'); viewSystems().catch(fail); } catch (e) { fail(e); }
  }; });
  $$('[data-dpub]', main).forEach((b) => { b.onclick = async () => {
    const id = b.dataset.dpub;
    try {
      let r = await api('drafts/' + id + '/publish', { method: 'POST', body: {} });
      const p = (r.problems || [])[0];
      if (p && p.needs_confirmation) {
        if (!(await ask({ title: 'דריסת קובץ קיים', text: esc(p.problem) + '<br><br>להעלות ולדרוס?', ok: 'לדרוס ולהעלות', danger: true }))) return;
        r = await api('drafts/' + id + '/publish', { method: 'POST', body: { overwrite: true } });
      }
      if ((r.problems || []).length) throw new Error(r.problems[0].problem);
      toast('הועלה: ' + r.published.map((x) => x.uploaded).join(', ')); viewSystems().catch(fail);
    } catch (e) { fail(e); }
  }; });
}

function openSystem(x) {
  const v = x || { name: '', token: '', rules: '{}' };
  let r = {}; try { r = JSON.parse(v.rules || '{}'); } catch {}
  const d = dialog(x ? ic('phone') + ' ' + esc(v.name) : ic('plus') + ' חיבור מערכת',
    '<form id="sfm"><div class="grid2">' +
    '<label class="f">שם המערכת<input name="name" required maxlength="60" value="' + esc(v.name) + '"></label>' +
    '<label class="f">טוקן (מספר מערכת:סיסמה, או מפתח API)<input name="token" required dir="ltr" value="' + esc(v.token) + '"></label>' +
    '</div><div class="section-t">' + ic('shield') + ' כללים</div><div class="grid2">' +
    '<label class="f">שלוחות מותרות (שורה לכל אחת; ריק = הכל)<textarea name="allow" rows="4" dir="ltr" placeholder="/\n3\n4/*">' + esc((r.allow || []).join('\n')) + '</textarea></label>' +
    '<label class="f">חסום תמיד (שלוחה או קובץ, שורה לכל אחד)<textarea name="deny" rows="4" dir="ltr" placeholder="/M1000\n9/*">' + esc((r.deny || []).join('\n')) + '</textarea></label>' +
    '<label class="f">קובץ קיים באותו שם<select name="overwrite">' + OVERWRITE.map(([k, t]) => '<option value="' + k + '"' + ((r.overwrite || 'ask') === k ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    sw('systemMessages', r.systemMessages !== false, 'מותר להעלות הודעות מערכת', 'קבצי M, למשל M0000 (הפתיח של השלוחה)') +
    '</div><p class="hint"><span dir="ltr">/</span> היא השלוחה הראשית. <span dir="ltr">*</span> פירושו כל דבר: <span dir="ltr">4/*</span> הוא כל השלוחות שבתוך 4, ו-<span dir="ltr">*/M1000</span> הוא M1000 בכל שלוחה. כלל חסימה הוא סופי: לא עוקפים אותו גם כשמבקשים.</p>' +
    '<p class="hint">הטוקן נבדק מול ימות המשיח לפני השמירה, ונשמר כמו שהוא.</p><p class="err" id="serr"></p></form>',
    '<button class="btn primary" id="ssave">' + ic('check') + ' שמירה ובדיקה</button>' + (x ? '<button class="btn danger" id="sdel">' + ic('trash') + ' ניתוק המערכת</button>' : ''));
  $('#ssave').onclick = async () => {
    const f = new FormData($('#sfm'));
    const btn = $('#ssave'); btn.disabled = true;
    try {
      await api(x ? 'systems/' + x.id : 'systems', { method: x ? 'PUT' : 'POST', body: { name: f.get('name'), token: f.get('token'),
        rules: { allow: lines(f.get('allow')), deny: lines(f.get('deny')), overwrite: f.get('overwrite'), systemMessages: f.has('systemMessages') } } });
      d.close(); toast('נשמר'); viewSystems().catch(fail);
    } catch (e) { $('#serr').textContent = e.message; btn.disabled = false; }
  };
  if (x) $('#sdel').onclick = async () => {
    if (!(await ask({ title: 'ניתוק המערכת', text: 'הלקוחות המשויכים לא יוכלו יותר לעבוד עליה. הקבצים בימות המשיח לא נמחקים.', ok: 'ניתוק', danger: true }))) return;
    try { await api('systems/' + x.id, { method: 'DELETE' }); d.close(); toast('נותק'); viewSystems().catch(fail); } catch (e) { fail(e); }
  };
}


// ------------------------------------------------------------------ setup
// Yemot's built-in hold-music names (any system), and the system's own default.
const HOLD = [['ztomao', 'צמאה (מוזיקה בלבד)'], ['ztomao+patiach', 'צמאה עם "שיחתכם חשובה לנו"'], ['Vocal', 'מנגינה ווקאלית חב"ד'], ['Vocal_ani_maamin', 'אני מאמין (ווקאלי)'],
  ['Vocal_torato_magen_lanu', 'תורתו מגן לנו (ווקאלי)'], ['TokerFM', 'טוקר FM'], ['Quiet', 'שקט (של ימות המשיח)']];
function holdOptions(c) {
  const sel = c.holdMusic === 'off' ? 'off' : c.holdMusic === 'default' ? 'default' : HOLD.some((h) => h[0] === c.holdName) ? c.holdName : 'other';
  return [['default', 'המוזיקה בהמתנה של המערכת'], ...HOLD, ['other', 'מוזיקה אחרת לפי שם…'], ['off', 'בלי מוזיקה']]
    .map(([v, t]) => '<option value="' + esc(v) + '"' + (v === sel ? ' selected' : '') + '>' + esc(t) + '</option>').join('');
}
function holdValue(v, other) {
  if (v === 'off' || v === 'default') return { holdMusic: v };
  return { holdMusic: 'custom', holdName: v === 'other' ? String(other || '').trim() : v };
}
async function viewSetup() {
  const [{ config: c }, g, s, y] = await Promise.all([api('config'), api('gemini'), api('setup'), api('yemot')]);
  const link = location.origin + BASE + 'talk';
  const ini = (await api('ini?link=' + encodeURIComponent(link))).ini;
  const main = $('#main');
  main.innerHTML =
    '<div class="card"><div class="card-h"><h3>' + ic('key') + ' מפתח Gemini</h3>' + (g.has_key ? '<span class="chip ok">' + ic('check', ' style="width:12px;height:12px"') + ' מוגדר ' + esc(g.masked) + (g.source === 'env' ? ' (מהגדרות השרת)' : '') + '</span>' : '<span class="chip danger">לא מוגדר</span>') + '</div><div class="card-b">' +
    '<p class="hint" style="margin-top:0">מפתח API של Google AI Studio (נוצר ב-aistudio.google.com, בלחיצה על Get API key). הוא נשמר בשרת ולא מוצג שוב בשלמותו.</p>' +
    '<form id="gf" class="row" style="margin-top:10px"><input id="gk" class="grow" dir="ltr" placeholder="AIza…" autocomplete="off"><button class="btn primary">' + ic('check') + ' שמירה</button>' +
    (g.source === 'db' ? '<button type="button" class="btn danger" id="gdel">' + ic('trash') + ' מחיקה</button>' : '') + '</form></div></div>' +

    '<div class="card"><div class="card-h"><h3>' + ic('phone') + ' טוקן ימות המשיח</h3>' + (y.has_token ? '<span class="chip ok">' + ic('check', ' style="width:12px;height:12px"') + ' מוגדר ' + esc(y.masked) + '</span>' : '<span class="chip ' + (c.listenMode === 'voice' ? '' : 'danger') + '">לא מוגדר</span>') + '</div><div class="card-b">' +
    '<p class="hint" style="margin-top:0">כדי להוריד את הקלטת השאלה ולשלוח אותה ל-Gemini (במצב "הקלטה ושליחה ל-Gemini"). כותבים <code>מספר מערכת:סיסמה</code>, או מפתח API של ימות המשיח. ההקלטה נמחקת מימות המשיח מיד אחרי שנשלחה.</p>' +
    '<form id="yf" class="row" style="margin-top:10px"><input id="yt" class="grow" dir="ltr" placeholder="0771234567:password" autocomplete="off"><button class="btn primary">' + ic('check') + ' שמירה ובדיקה</button>' +
    (y.source === 'db' ? '<button type="button" class="btn danger" id="ydel">' + ic('trash') + ' מחיקה</button>' : '') + '</form></div></div>' +

    '<form id="mf" class="card"><div class="card-h"><h3>' + ic('spark') + ' המודל והתשובות</h3></div><div class="card-b"><div class="grid2">' +
    '<label class="f">מודל<span class="row"><select name="model" id="msel" class="grow" dir="ltr"><option value="' + esc(c.model) + '">' + esc(c.model) + '</option></select>' +
    '<button type="button" class="btn sm" id="mload"' + (g.has_key ? '' : ' disabled title="קודם שומרים מפתח"') + '>' + ic('reset') + ' טעינת מודלים</button></span><span class="hint" id="mhint" style="margin:0"></span></label>' +
    '<label class="f">אורך תשובה מקסימלי (תווים)<input name="maxChars" type="number" min="50" max="4000" value="' + c.maxChars + '"></label>' +
    '<label class="f">יצירתיות (0 עד 2)<input name="temperature" type="number" min="0" max="2" step="0.1" value="' + c.temperature + '"></label>' +
    '<label class="f">זמן המתנה מקסימלי לתשובה (שניות)<input name="timeoutSec" type="number" min="3" max="60" value="' + c.timeoutSec + '"></label>' +
    '<label class="f">מודל גיבוי כשהמודל איטי (ריק = כבוי)<input name="backupModel" dir="ltr" list="models" value="' + esc(c.backupModel || '') + '"></label>' +
    '<label class="f">אחרי כמה שניות לשאול גם את הגיבוי<input name="backupAfterSec" type="number" min="0" max="50" value="' + c.backupAfterSec + '"></label>' +
    sw('noThinking', c.noThinking, 'תשובה מהירה', 'בלי שלב "חשיבה", או עם חשיבה מינימלית במודלים החדשים. מומלץ בטלפון') +
    sw('history', c.history, 'זיכרון בתוך השיחה', 'ה-AI רואה את השאלות והתשובות הקודמות באותה שיחה') +
    sw('keepRecordings', c.keepRecordings, 'לשמור את הקלטות השאלות', 'נשמרות בימות המשיח בתיקייה aiq, ואפשר לשמוע אותן בלשונית שיחות. כבוי: נמחקות מיד אחרי השליחה ל-Gemini') +
    sw('musicEnabled', c.musicEnabled, 'יצירת מוזיקה', 'מתקשר יכול לבקש קטע מוזיקה. נוצר ברקע בערך דקה, ואפשר לשמוע אותו בשיחה') +
    '<label class="f">שירה במוזיקה<select name="musicVocals">' + [['both', 'קול גבר, וזמרת רק כשמבקשים'], ['male', 'קול גבר בלבד'], ['none', 'בלי שירה']].map(([v, t]) => '<option value="' + v + '"' + (c.musicVocals === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label class="f">קטעי מוזיקה לטלפון ביום<input name="musicPerDay" type="number" min="0" max="100" value="' + c.musicPerDay + '"></label>' +
    '<label class="f">גלישה באתרים, כולל כניסה עם שם משתמש וסיסמה<select name="browse">' + [['admin', 'רק מטלפון של מנהל'], ['all', 'לכל המתקשרים'], ['off', 'כבוי']].map(([v, t]) => '<option value="' + v + '"' + (c.browse === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    sw('webSearch', c.webSearch, 'חיפוש באינטרנט', 'ה-AI יכול לבדוק באינטרנט (Google Search): מזג אוויר, חדשות, שעות פתיחה. החיפוש עולה בנפרד ב-Gemini מעבר למכסה החינמית') +
    '</div><div class="section-t">' + ic('phone') + ' זיהוי הדיבור</div><div class="grid2">' +
    '<label class="f">איך מקבלים את השאלה<select name="listenMode"><option value="record"' + (c.listenMode !== 'voice' ? ' selected' : '') + '>הקלטה ושליחה ל-Gemini (בלי יחידות זיהוי דיבור)</option><option value="voice"' + (c.listenMode === 'voice' ? ' selected' : '') + '>זיהוי דיבור של ימות המשיח (עולה יחידות)</option></select></label>' +
    '<label class="f">שפת הזיהוי (רק בזיהוי דיבור)<select name="lang">' + [['he-IL', 'עברית'], ['en-US', 'אנגלית'], ['ar-IL', 'ערבית'], ['ru-RU', 'רוסית'], ['fr-FR', 'צרפתית']].map(([v, t]) => '<option value="' + v + '"' + (c.lang === v ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
    '<label class="f">שקט שמסיים את השאלה (שניות, רק בזיהוי דיבור)<input name="silenceSec" type="number" min="1" max="10" value="' + c.silenceSec + '"></label>' +
    '<label class="f">אורך שאלה מקסימלי (שניות)<input name="maxRecordSec" type="number" min="5" max="120" value="' + c.maxRecordSec + '"></label>' +
    '</div><div class="section-t">' + ic('chat') + ' הקול של התשובה</div><div class="grid2">' +
    '<label class="f">מי מקריא את התשובה<select name="voice"><option value="yemot"' + (c.voice !== 'gemini' ? ' selected' : '') + '>ההקראה של ימות המשיח (מהיר)</option><option value="gemini"' + (c.voice === 'gemini' ? ' selected' : '') + '>קול טבעי של Gemini (כמה שניות יותר)</option></select></label>' +
    '<label class="f">קול<span class="row"><select name="ttsVoice" id="tv" class="grow" dir="ltr">' + ['Orus', 'Charon', 'Puck', 'Fenrir', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Algenib', 'Rasalgethi', 'Alnilam', 'Schedar', 'Achird', 'Zubenelgenubi', 'Sadachbia', 'Sadaltager'].map((v) => '<option' + (c.ttsVoice === v ? ' selected' : '') + '>' + v + '</option>').join('') + '</select><button type="button" class="btn sm" id="tplay">' + ic('send') + ' השמעה</button></span></label>' +
    '<label class="f">מודל הקול<input name="ttsModel" dir="ltr" value="' + esc(c.ttsModel) + '"></label>' +
    '</div><p class="hint">בקול של Gemini התשובה נוצרת כקובץ שמע ועולה לימות המשיח, ולכן צריך טוקן של ימות המשיח. אם יצירת הקול נכשלת, ימות המשיח מקריאים את הטקסט. ההודעות הקבועות נשארות בהקראה של ימות המשיח.</p>' +
    '</div><div class="section-t">' + ic('today') + ' מוזיקה בהמתנה לתשובה</div><div class="grid2">' +
    '<label class="f">מה שומעים בזמן ש-AI חושב<select name="hold" id="hm">' + holdOptions(c) + '</select></label>' +
    '<label class="f" id="hnw"' + (c.holdMusic === 'custom' && !HOLD.some((h) => h[0] === c.holdName) ? '' : ' hidden') + '>שם המוזיקה בהמתנה בימות המשיח<input name="holdName" maxlength="60" dir="ltr" value="' + esc(c.holdMusic === 'custom' && !HOLD.some((h) => h[0] === c.holdName) ? c.holdName : '') + '"></label>' +
    sw('holdContinue', c.holdContinue, 'להמשיך מאיפה שנעצרה', 'בכל שאלה בשיחה המוזיקה ממשיכה, ולא מתחילה מההתחלה') +
    '</div><p class="hint">המוזיקה מוגדרת בשלוחה בימות המשיח. אחרי שינוי כאן מעתיקים שוב את ה-ext.ini שלמטה לשלוחה.</p>' +
    '</div><div class="save-bar"><button class="btn primary">' + ic('check') + ' שמירה</button></div></form>' +

    '<div class="card"><div class="card-h"><h3>' + ic('phone') + ' הגדרת השלוחה בימות המשיח</h3><button class="btn sm" id="cp">' + ic('copy') + ' העתקה</button></div><div class="card-b">' +
    '<p class="hint" style="margin-top:0">יוצרים שלוחה חדשה ומדביקים ב-ext.ini שלה. כל השאר נקבע כאן בממשק.</p><pre id="ini">' + esc(ini) + '</pre>' +
    '<div class="row"><button class="btn sm danger" id="rot">' + ic('reset') + ' החלפת מפתח הגישה</button><span class="hint" style="margin:0">אחרי החלפה צריך לעדכן את השלוחה בימות המשיח</span></div></div></div>' +

    '<form id="pwf" class="card"><div class="card-h"><h3>' + ic('lock') + ' סיסמת הממשק</h3></div><div class="card-b"><div class="grid2">' +
    '<label class="f">הסיסמה הנוכחית<input name="current" type="password" required autocomplete="current-password"></label>' +
    '<label class="f">סיסמה חדשה<input name="next" type="password" required minlength="4" autocomplete="new-password"></label>' +
    '</div><p class="hint">אחרי ההחלפה, כל מי שמחובר במכשיר אחר יתנתק.</p><button class="btn primary">' + ic('check') + ' החלפה</button></div></form>' +

    '<div class="card"><div class="card-h"><h3>' + ic('trash') + ' מחיקת היסטוריה</h3></div><div class="card-b row"><span class="grow muted small">מוחק את כל השאלות והתשובות. המונים של כל הטלפונים מתאפסים.</span><button class="btn danger" id="wipe">מחיקת כל השיחות</button></div></div>';

  $('#yf').onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try { await api('yemot', { method: 'PUT', body: { token: $('#yt').value.trim() } }); toast('הטוקן נשמר ונבדק'); viewSetup().catch(fail); } catch (err) { fail(err); btn.disabled = false; }
  };
  if ($('#ydel')) $('#ydel').onclick = async () => {
    if (!(await ask({ title: 'מחיקת הטוקן', text: 'במצב הקלטה, בלי טוקן השלוחה לא תוכל לענות.', ok: 'מחיקה', danger: true }))) return;
    try { await api('yemot', { method: 'DELETE' }); toast('נמחק'); viewSetup().catch(fail); } catch (err) { fail(err); }
  };
  $('#gf').onsubmit = async (e) => {
    e.preventDefault();
    try { await api('gemini', { method: 'PUT', body: { key: $('#gk').value.trim() } }); toast('המפתח נשמר'); viewSetup().catch(fail); } catch (err) { fail(err); }
  };
  if ($('#gdel')) $('#gdel').onclick = async () => {
    if (!(await ask({ title: 'מחיקת המפתח', text: 'בלי מפתח השלוחה לא תוכל לענות.', ok: 'מחיקה', danger: true }))) return;
    try { await api('gemini', { method: 'DELETE' }); toast('נמחק'); viewSetup().catch(fail); } catch (err) { fail(err); }
  };
  const loadModels = async (quiet) => {
    const btn = $('#mload'); btn.disabled = true;
    try {
      const list = await api('models');
      const cur = $('#msel').value;
      const ids = list.map((m) => m.id);
      if (!ids.includes(cur)) list.unshift({ id: cur, name: 'הנוכחי' });
      $('#msel').innerHTML = list.map((m) => '<option value="' + esc(m.id) + '"' + (m.id === cur ? ' selected' : '') + '>' + esc(m.id) + (m.name && m.name !== m.id ? ' · ' + esc(m.name) : '') + '</option>').join('');
      $('#mhint').textContent = ids.length + ' מודלים זמינים במפתח. בוחרים ולוחצים שמירה';
    } catch (err) { $('#mhint').textContent = err.message; if (!quiet) fail(err); }
    btn.disabled = false;
  };
  $('#mload').onclick = () => loadModels(false);
  $('#tplay').onclick = async () => {
    const btn = $('#tplay'); btn.disabled = true;
    try {
      const res = await fetch(API + 'voice-test', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttsVoice: $('#tv').value, ttsModel: $('[name=ttsModel]').value.trim(), text: 'שלום, כך תישמע התשובה בטלפון. אפשר לשאול אותי כל שאלה.' }) });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))).error) || 'שגיאה');
      playBlob(await res.blob(), 'בדיקת קול', $('#tv').value, 'voice-test.wav');
    } catch (err) { fail(err); }
    btn.disabled = false;
  };
  $('#hm').onchange = (e) => { $('#hnw').hidden = e.target.value !== 'other'; };
  if (g.has_key) loadModels(true);
  $('#mf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('config', { method: 'PUT', body: {
        model: String(f.get('model') || '').trim(), maxChars: f.get('maxChars'), temperature: f.get('temperature'), timeoutSec: f.get('timeoutSec'), backupModel: String(f.get('backupModel') || '').trim(), backupAfterSec: f.get('backupAfterSec'),
        noThinking: f.has('noThinking'), history: f.has('history'), webSearch: f.has('webSearch'), browse: f.get('browse'), keepRecordings: f.has('keepRecordings'), musicEnabled: f.has('musicEnabled'), musicPerDay: f.get('musicPerDay'), musicVocals: f.get('musicVocals'), lang: f.get('lang'), listenMode: f.get('listenMode'), silenceSec: f.get('silenceSec'), maxRecordSec: f.get('maxRecordSec'),
voice: f.get('voice'), ttsVoice: f.get('ttsVoice'), ttsModel: String(f.get('ttsModel') || '').trim(),
                ...holdValue(f.get('hold'), f.get('holdName')), holdContinue: f.has('holdContinue'),
      } });
      $('#ini').textContent = (await api('ini?link=' + encodeURIComponent(link))).ini;
      toast('נשמר');
    } catch (err) { fail(err); }
  };
  $('#cp').onclick = () => navigator.clipboard.writeText($('#ini').textContent).then(() => toast('הועתק'), fail);
  $('#rot').onclick = async () => {
    if (!(await ask({ title: 'החלפת מפתח הגישה', text: 'השלוחה בימות המשיח תפסיק לעבוד עד שתעדכנו בה את המפתח החדש.', ok: 'החלפה', danger: true }))) return;
    try { await api('setup/rotate', { method: 'POST' }); toast('המפתח הוחלף'); viewSetup().catch(fail); } catch (err) { fail(err); }
  };
  $('#pwf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try { token = (await api('password', { method: 'POST', body: { current: f.get('current'), next: f.get('next') } })).token; store.set('ai_token', token); e.target.reset(); toast('הסיסמה הוחלפה'); } catch (err) { fail(err); }
  };
  $('#wipe').onclick = async () => {
    if (!(await ask({ title: 'מחיקת כל השיחות', text: 'כל השאלות והתשובות יימחקו לצמיתות.', ok: 'מחיקת הכל', danger: true }))) return;
    try { await api('messages?all=1', { method: 'DELETE' }); toast('נמחק'); } catch (err) { fail(err); }
  };
}

render();
</script>
</body>
</html>
`;
