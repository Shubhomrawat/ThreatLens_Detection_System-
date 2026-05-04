import { useState, useEffect, useCallback, useRef, memo, useMemo } from "react";
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from "recharts";

const API        = "/api";  // proxied to http://localhost:5000 via vite.config.js
const RESET_SECS = 30;

// ─── Country coordinates (lat/lng centre points) ──────────────────────────────
const GEO = {
  US:{lat:37.09,lng:-95.71,name:"United States"},  UK:{lat:51.51,lng:-0.13,name:"United Kingdom"},
  DE:{lat:51.17,lng:10.45,name:"Germany"},          FR:{lat:46.23,lng:2.21,name:"France"},
  IN:{lat:20.59,lng:78.96,name:"India"},            CN:{lat:35.86,lng:104.19,name:"China"},
  RU:{lat:61.52,lng:105.32,name:"Russia"},          BR:{lat:-14.24,lng:-51.93,name:"Brazil"},
  NG:{lat:9.08,lng:8.68,name:"Nigeria"},            KP:{lat:40.34,lng:127.51,name:"N. Korea"},
  IR:{lat:32.43,lng:53.69,name:"Iran"},             AU:{lat:-25.27,lng:133.78,name:"Australia"},
  CA:{lat:56.13,lng:-106.35,name:"Canada"},         JP:{lat:36.20,lng:138.25,name:"Japan"},
  MX:{lat:23.63,lng:-102.55,name:"Mexico"},         ZA:{lat:-30.56,lng:22.94,name:"S. Africa"},
  PK:{lat:30.38,lng:69.35,name:"Pakistan"},         TR:{lat:38.96,lng:35.24,name:"Turkey"},
  UA:{lat:48.38,lng:31.17,name:"Ukraine"},          VN:{lat:14.06,lng:108.28,name:"Vietnam"},
  SG:{lat:1.35,lng:103.82,name:"Singapore"},        KR:{lat:37.57,lng:126.98,name:"South Korea"},
  SA:{lat:23.89,lng:45.08,name:"Saudi Arabia"},     EG:{lat:26.82,lng:30.80,name:"Egypt"},
};
const HIGH_RISK = new Set(["RU","CN","NG","KP","IR","PK"]);
const SERVER_COORDS = { lat:40.71,lng:-74.01 }; // "server" origin for arc lines

// ─── CSS ──────────────────────────────────────────────────────────────────────
// Inject Leaflet CSS as a <link> tag (not @import - unreliable inside style tags)
// ─── CSS ─────────────────────────────────────────────────────────────────────
function injectLeafletCSS() {
  if (document.getElementById("__leaflet-css")) return;
  const link = document.createElement("link");
  link.id = "__leaflet-css";
  link.rel = "stylesheet";
  link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  document.head.appendChild(link);
}
injectLeafletCSS();

// ─── Theme system ─────────────────────────────────────────────────────────────
const THEMES = {
  dark: {
    bg:"#060810", surface:"#080e1c", panel:"#0b1120", border:"#162035",
    text:"#dde4f0", muted:"#4e6a8a", dim:"#1c2d4a", subtext:"#8899bb",
    card:"#0d1628", hover:"rgba(0,210,200,0.06)", inputBg:"rgba(0,0,0,0.4)",
    tableBg:"#080e1c", tableAlt:"rgba(255,255,255,0.018)",
    shadow:"0 4px 24px rgba(0,0,0,0.5)", headerBg:"rgba(8,14,28,0.97)",
    sidebarBg:"#060810",
  },
  light: {
    bg:"#f0f4f8", surface:"#ffffff", panel:"#ffffff", border:"#dde3ed",
    text:"#111827", muted:"#6b7280", dim:"#e5e7eb", subtext:"#4b5563",
    card:"#ffffff", hover:"rgba(0,148,143,0.06)", inputBg:"rgba(255,255,255,0.9)",
    tableBg:"#ffffff", tableAlt:"rgba(0,0,0,0.018)",
    shadow:"0 4px 24px rgba(0,0,0,0.08)", headerBg:"rgba(255,255,255,0.97)",
    sidebarBg:"#f8fafc",
  },
};

let _currentTheme = "dark";
function applyTheme(mode) {
  _currentTheme = mode;
  const t = THEMES[mode];
  const r = document.documentElement.style;
  r.setProperty("--bg",       t.bg);
  r.setProperty("--surface",  t.surface);
  r.setProperty("--panel",    t.panel);
  r.setProperty("--border",   t.border);
  r.setProperty("--text",     t.text);
  r.setProperty("--muted",    t.muted);
  r.setProperty("--dim",      t.dim);
  r.setProperty("--subtext",  t.subtext);
  r.setProperty("--card",     t.card);
  r.setProperty("--hover",    t.hover);
  r.setProperty("--inputbg",  t.inputBg);
  r.setProperty("--tablebg",  t.tableBg);
  r.setProperty("--tablealt", t.tableAlt);
  r.setProperty("--shadow",   t.shadow);
  r.setProperty("--hdrbg",    t.headerBg);
  r.setProperty("--sidebg",   t.sidebarBg);
  document.body.style.background = t.bg;
  document.body.style.color = t.text;
}
applyTheme("dark");

const injectCSS = css => {
  let el = document.getElementById("__tl5");
  if(!el){ el=document.createElement("style"); el.id="__tl5"; document.head.appendChild(el); }
  el.textContent = css;
};
injectCSS(`
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;600;700&display=swap');
  *,*::before,*::after{margin:0;padding:0;box-sizing:border-box}
  :root{
    --bg:#060810;--surface:#080e1c;--panel:#0b1120;--border:#162035;
    --text:#dde4f0;--muted:#4e6a8a;--dim:#1c2d4a;--subtext:#8899bb;
    --card:#0d1628;--hover:rgba(0,210,200,0.06);--inputbg:rgba(0,0,0,0.4);
    --tablebg:#080e1c;--tablealt:rgba(255,255,255,0.018);
    --shadow:0 4px 24px rgba(0,0,0,0.5);--hdrbg:rgba(8,14,28,0.97);--sidebg:#060810;
  }
  html,body,#root{height:100%;min-height:100%}
  body{background:var(--bg);font-family:'Inter',sans-serif;color:var(--text);overflow:hidden;transition:background 0.35s,color 0.35s}
  ::-webkit-scrollbar{width:5px;height:5px}
  ::-webkit-scrollbar-track{background:transparent}
  ::-webkit-scrollbar-thumb{background:var(--dim);border-radius:4px}
  ::-webkit-scrollbar-thumb:hover{background:var(--muted)}

  @keyframes fadeUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
  @keyframes blink{0%,100%{opacity:1}50%{opacity:0.25}}
  @keyframes newRow{from{background:rgba(0,210,200,0.14)}to{background:transparent}}
  @keyframes glowPulse{0%,100%{box-shadow:0 0 4px rgba(0,210,200,0.35)}50%{box-shadow:0 0 18px rgba(0,210,200,0.65)}}
  @keyframes slideInRight{from{opacity:0;transform:translateX(110%)}to{opacity:1;transform:translateX(0)}}
  @keyframes slideOutRight{from{opacity:1}to{opacity:0;transform:translateX(110%)}}
  @keyframes spin{to{transform:rotate(360deg)}}
  @keyframes expandDown{from{opacity:0;max-height:0}to{opacity:1;max-height:700px}}
  @keyframes slideUp{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}
  @keyframes shimmerSlide{0%{left:-100%}100%{left:200%}}
  @keyframes popIn{0%{transform:scale(0.92);opacity:0}100%{transform:scale(1);opacity:1}}
  @keyframes countUp{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
  @keyframes waveflow{0%,100%{transform:scaleY(0.4)}50%{transform:scaleY(1)}}
  @keyframes entrySlide{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:translateY(0)}}

  .fade-up{animation:fadeUp 0.32s ease both}
  .slide-up{animation:slideUp 0.4s ease both}
  .pop-in{animation:popIn 0.25s ease both}

  .nav-item{display:flex;align-items:center;gap:10px;padding:9px 14px;border-radius:10px;cursor:pointer;border:none;background:transparent;font-family:'Inter',sans-serif;font-size:12.5px;font-weight:500;color:var(--muted);width:100%;text-align:left;transition:all 0.18s;position:relative}
  .nav-item:hover{background:var(--hover);color:var(--text)}
  .nav-item.active{background:rgba(0,210,200,0.1);color:#00d2c8;font-weight:700}
  .nav-item.active::before{content:'';position:absolute;left:0;top:20%;bottom:20%;width:3px;border-radius:0 3px 3px 0;background:#00d2c8}
  .nav-section-label{font-family:'JetBrains Mono',monospace;font-size:7.5px;color:var(--dim);letter-spacing:3px;padding:0 8px;margin:12px 0 5px;text-transform:uppercase}

  .panel{background:var(--panel);border:1px solid var(--border);border-radius:14px;position:relative;overflow:hidden;box-shadow:var(--shadow);transition:background 0.3s,border-color 0.3s}
  .panel::after{content:'';position:absolute;top:0;left:10%;right:10%;height:1px;background:linear-gradient(90deg,transparent,rgba(0,210,200,0.1),transparent);pointer-events:none}

  .kpi-card{background:var(--card);border:1px solid var(--border);border-radius:14px;position:relative;overflow:hidden;transition:border-color 0.2s,transform 0.2s,box-shadow 0.2s,background 0.3s;cursor:pointer;box-shadow:var(--shadow)}
  .kpi-card:hover{border-color:rgba(0,210,200,0.4);transform:translateY(-3px);box-shadow:0 8px 32px rgba(0,0,0,0.2),0 0 0 1px rgba(0,210,200,0.08)}
  .kpi-card:active{transform:translateY(0)}

  .glass-card{background:var(--card);border:1px solid var(--border);border-radius:16px;box-shadow:var(--shadow);transition:all 0.3s}

  .btn{cursor:pointer;border:1px solid transparent;border-radius:9px;font-family:'JetBrains Mono',monospace;font-weight:600;letter-spacing:0.5px;transition:all 0.18s;font-size:11px}
  .btn:hover{filter:brightness(1.12);transform:translateY(-1px)}
  .btn:active{transform:translateY(0)}
  .btn:disabled{opacity:0.4;cursor:not-allowed;transform:none;filter:none}

  input,select,textarea{font-family:'Inter',sans-serif;transition:border-color 0.2s,box-shadow 0.2s}
  input:focus,select:focus,textarea:focus{outline:none!important;border-color:#00d2c8!important;box-shadow:0 0 0 3px rgba(0,210,200,0.1)!important}
  .query-input::placeholder{color:var(--dim)}

  .trow{transition:background 0.15s;cursor:pointer}
  .trow:hover{background:var(--hover)!important}
  .trow.is-new{animation:newRow 2s ease forwards}

  .alert-toast{position:fixed;top:68px;right:18px;z-index:9999;display:flex;flex-direction:column;gap:8px;pointer-events:none}
  .alert-toast-item{pointer-events:all;background:var(--card);border:1px solid rgba(239,68,68,0.5);border-left:3px solid #ef4444;border-radius:12px;padding:13px 15px;min-width:290px;max-width:350px;box-shadow:0 8px 32px rgba(0,0,0,0.4);animation:slideInRight 0.3s ease both}
  .alert-toast-item.exiting{animation:slideOutRight 0.3s ease both}

  .drill-modal{position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;backdrop-filter:blur(6px)}
  .drill-box{background:var(--surface);border:1px solid rgba(0,210,200,0.2);border-radius:18px;width:min(780px,94vw);max-height:90vh;overflow-y:auto;box-shadow:0 24px 80px rgba(0,0,0,0.7)}

  .expand-row{animation:expandDown 0.28s ease both;overflow:hidden}

  .timeline-item{position:relative;padding-left:22px;padding-bottom:12px}
  .timeline-item::before{content:'';position:absolute;left:6px;top:10px;bottom:0;width:1px;background:var(--dim)}
  .timeline-item:last-child::before{display:none}
  .timeline-dot{position:absolute;left:0;top:7px;width:12px;height:12px;border-radius:50%;border:2px solid}

  .header-glass{background:var(--hdrbg)!important;backdrop-filter:blur(20px);border-bottom:1px solid var(--border)!important;box-shadow:0 1px 0 rgba(0,210,200,0.04),0 4px 20px rgba(0,0,0,0.1)!important;transition:background 0.3s!important}
  .sidebar-overlay{display:none;position:fixed;inset:0;background:rgba(0,0,0,0.65);z-index:40;backdrop-filter:blur(3px)}
  .sidebar-glass{background:var(--sidebg)!important;border-right:1px solid var(--border)!important;box-shadow:4px 0 32px rgba(0,0,0,0.2)!important;transition:background 0.3s!important}

  .analytics-card{background:var(--panel);border:1px solid var(--border);border-radius:14px;position:relative;overflow:hidden;padding:20px 22px;box-shadow:var(--shadow);transition:background 0.3s}
  .analytics-card::after{content:'';position:absolute;top:0;left:10%;right:10%;height:1px;background:linear-gradient(90deg,transparent,rgba(0,210,200,0.08),transparent)}

  .triage-row{transition:background 0.15s;border-bottom:1px solid var(--dim)}
  .triage-row:hover{background:var(--hover)!important}
  .triage-badge{display:inline-flex;align-items:center;padding:2px 9px;border-radius:5px;font-size:8px;font-weight:800;letter-spacing:1px;font-family:'JetBrains Mono',monospace;border:1px solid;white-space:nowrap}
  .note-input{background:var(--inputbg);border:1px solid var(--border);border-radius:8px;color:var(--text);font-family:'JetBrains Mono',monospace;font-size:10px;padding:7px 11px;width:100%;resize:none}
  .note-input:focus{border-color:rgba(0,210,200,0.4)!important;outline:none!important}
  .action-btn{border:none;border-radius:7px;cursor:pointer;font-family:'JetBrains Mono',monospace;font-size:9px;font-weight:700;padding:4px 10px;transition:all 0.15s;letter-spacing:0.5px}
  .action-btn:hover{filter:brightness(1.2);transform:translateY(-1px)}

  .heatmap-cell{border-radius:4px;transition:transform 0.1s,box-shadow 0.1s;cursor:default}
  .heatmap-cell:hover{transform:scale(1.5);box-shadow:0 0 10px rgba(0,210,200,0.5);z-index:2;position:relative}

  .saved-chip{padding:3px 11px;border-radius:14px;cursor:pointer;border:1px solid var(--border);background:var(--inputbg);color:var(--muted);font-family:'JetBrains Mono',monospace;font-size:8px;transition:all 0.15s;white-space:nowrap}
  .saved-chip:hover{border-color:rgba(0,210,200,0.4);color:#00d2c8}

  .mitre-badge{display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border-radius:4px;font-size:7.5px;font-weight:700;letter-spacing:0.5px;font-family:'JetBrains Mono',monospace;background:rgba(139,92,246,0.14);border:1px solid rgba(139,92,246,0.3);color:#a78bfa;white-space:nowrap}

  .fp-cell{background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px 16px;transition:border-color 0.2s,transform 0.2s}
  .fp-cell:hover{border-color:rgba(0,210,200,0.3);transform:translateY(-1px)}

  .theme-toggle{position:relative;width:48px;height:26px;border-radius:13px;cursor:pointer;border:none;transition:background 0.3s;flex-shrink:0;display:flex;align-items:center}
  .theme-toggle-knob{position:absolute;top:4px;width:18px;height:18px;border-radius:50%;background:#fff;transition:left 0.3s cubic-bezier(0.4,0,0.2,1);box-shadow:0 1px 4px rgba(0,0,0,0.3)}

  /* ─── AI CHATBOT — floating bottom-right ────────────────────────────────── */
  @keyframes chatIn    {from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
  @keyframes botTyping {0%,80%,100%{opacity:0.2}40%{opacity:1}}
  @keyframes floatUp   {0%,100%{transform:translateY(0)}50%{transform:translateY(-5px)}}

  .chat-fab{
    position:fixed;bottom:28px;right:28px;z-index:8000;
    width:56px;height:56px;border-radius:50%;border:none;cursor:pointer;
    background:linear-gradient(135deg,#00d2c8,#0891b2);
    box-shadow:0 4px 24px rgba(0,210,200,0.45),0 0 0 0 rgba(0,210,200,0.3);
    display:flex;align-items:center;justify-content:center;
    font-size:22px;transition:all 0.25s;animation:floatUp 3s ease infinite;
  }
  .chat-fab:hover{transform:scale(1.1) translateY(-3px);box-shadow:0 8px 32px rgba(0,210,200,0.65)}

  .chat-window{
    position:fixed;bottom:96px;right:28px;z-index:8000;
    width:380px;height:560px;
    background:var(--surface);
    border:1px solid rgba(0,210,200,0.2);
    border-radius:20px;
    box-shadow:0 20px 60px rgba(0,0,0,0.4),0 0 0 1px rgba(0,210,200,0.05);
    display:flex;flex-direction:column;overflow:hidden;
    animation:chatIn 0.3s ease both;
  }
  .chat-header{
    padding:14px 18px;
    background:linear-gradient(135deg,rgba(0,210,200,0.08),rgba(139,92,246,0.05));
    border-bottom:1px solid var(--border);
    display:flex;align-items:center;gap:10px;flex-shrink:0;
  }
  .chat-messages{
    flex:1;overflow-y:auto;padding:14px;
    display:flex;flex-direction:column;gap:10px;
  }
  .chat-messages::-webkit-scrollbar{width:3px}
  .chat-messages::-webkit-scrollbar-thumb{background:rgba(0,210,200,0.3);border-radius:2px}

  .msg-user{
    align-self:flex-end;max-width:78%;
    background:linear-gradient(135deg,rgba(0,210,200,0.18),rgba(0,180,175,0.12));
    border:1px solid rgba(0,210,200,0.25);
    border-radius:16px 16px 4px 16px;
    padding:10px 14px;font-size:12.5px;color:var(--text);
    animation:chatIn 0.25s ease both;line-height:1.55;
  }
  .msg-bot{
    align-self:flex-start;max-width:88%;
    background:var(--card);
    border:1px solid var(--border);
    border-radius:4px 16px 16px 16px;
    padding:10px 14px;font-size:12.5px;color:var(--text);
    animation:chatIn 0.25s ease both;line-height:1.65;
  }
  .msg-typing{
    display:flex;gap:5px;align-items:center;padding:10px 14px;
    background:var(--card);border:1px solid var(--border);
    border-radius:4px 14px 14px 14px;align-self:flex-start;width:fit-content;
  }
  .typing-dot{
    width:7px;height:7px;border-radius:50%;background:#4e6a8a;
    animation:botTyping 1.2s ease infinite;
  }
  .typing-dot:nth-child(2){animation-delay:0.2s}
  .typing-dot:nth-child(3){animation-delay:0.4s}

  .chat-input-row{
    padding:12px 14px;border-top:1px solid var(--border);
    display:flex;gap:8px;flex-shrink:0;
    background:var(--surface);
  }
  .chat-input{
    flex:1;background:var(--inputbg);
    border:1px solid var(--border);border-radius:12px;
    padding:9px 14px;font-size:12px;color:var(--text);
    font-family:'Inter',sans-serif;resize:none;
    transition:border-color 0.2s;
  }
  .chat-input:focus{border-color:rgba(0,210,200,0.45)!important;outline:none!important}
  .chat-input::placeholder{color:var(--muted)}
  .chat-send{
    width:40px;height:40px;border-radius:11px;border:none;cursor:pointer;
    background:linear-gradient(135deg,#00d2c8,#0891b2);
    color:#001a1a;font-size:16px;display:flex;align-items:center;justify-content:center;
    transition:all 0.2s;flex-shrink:0;align-self:flex-end;font-weight:700;
  }
  .chat-send:hover{transform:scale(1.08);box-shadow:0 4px 16px rgba(0,210,200,0.4)}
  .chat-send:disabled{opacity:0.35;cursor:not-allowed;transform:none;box-shadow:none}

  .chat-quick{
    display:flex;flex-wrap:wrap;gap:5px;padding:0 14px 10px;
  }
  .chat-quick-btn{
    font-size:9.5px;padding:4px 10px;border-radius:20px;cursor:pointer;
    background:rgba(0,210,200,0.08);border:1px solid rgba(0,210,200,0.2);
    color:#4e9aa0;transition:all 0.15s;font-family:'JetBrains Mono',monospace;
    white-space:nowrap;
  }
  .chat-quick-btn:hover{background:rgba(0,210,200,0.16);color:#00d2c8}
  .chat-quick-btn:disabled{opacity:0.35;cursor:not-allowed}

  @media(max-width:768px){
    .chat-window{width:calc(100vw - 32px);right:16px;bottom:88px}
    .chat-fab{bottom:20px;right:16px}
    body{overflow:auto}
    .sidebar{position:fixed!important;left:0!important;top:0!important;bottom:0!important;z-index:50!important;transform:translateX(-100%);transition:transform 0.28s ease!important}
    .sidebar.open{transform:translateX(0)!important}
    .sidebar-overlay.open{display:block}
    .main-area{margin-left:0!important}
    .topbar-logo{display:flex!important}
    .hamburger{display:flex!important}
    .kpi-grid{grid-template-columns:repeat(2,1fr)!important}
    .chart-grid-2{grid-template-columns:1fr!important}
    .chart-grid-main{grid-template-columns:1fr!important}
    .predict-grid{grid-template-columns:1fr!important}
    .status-footer{display:none!important}
  }
`);


// ─── Design tokens ────────────────────────────────────────────────────────────
const C = {
  get bg()      { return getComputedStyle(document.documentElement).getPropertyValue("--bg").trim()      || "#060810"; },
  get surface() { return getComputedStyle(document.documentElement).getPropertyValue("--surface").trim() || "#080e1c"; },
  get panel()   { return getComputedStyle(document.documentElement).getPropertyValue("--panel").trim()   || "#0b1120"; },
  get border()  { return getComputedStyle(document.documentElement).getPropertyValue("--border").trim()  || "#162035"; },
  get text()    { return getComputedStyle(document.documentElement).getPropertyValue("--text").trim()    || "#dde4f0"; },
  get muted()   { return getComputedStyle(document.documentElement).getPropertyValue("--muted").trim()   || "#4e6a8a"; },
  get dim()     { return getComputedStyle(document.documentElement).getPropertyValue("--dim").trim()     || "#1c2d4a"; },
  get card()    { return getComputedStyle(document.documentElement).getPropertyValue("--card").trim()    || "#0d1628"; },
  teal:"#00d2c8", orange:"#ff6b35", violet:"#8b5cf6",
  safe:"#22c55e", warn:"#eab308", danger:"#ef4444",
};
const mono      = { fontFamily:"'JetBrains Mono',monospace" };
const riskColor = l => l==="SAFE"?C.safe:l==="SUSPICIOUS"?C.warn:C.danger;
const fmtTime   = t => t ? t.slice(11,19) : "--";
const fmtPct    = s => (s*100).toFixed(1)+"%";

// ─── Load Leaflet once ────────────────────────────────────────────────────────
function loadLeaflet() {
  return new Promise(resolve => {
    if (window.L) { resolve(window.L); return; }
    const s = document.createElement("script");
    s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    s.onload = () => resolve(window.L);
    document.head.appendChild(s);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// SHARED COMPONENTS
// ─────────────────────────────────────────────────────────────────────────────

function Badge({ label, size=9 }) {
  const c = riskColor(label);
  return <span style={{...mono,fontSize:size,fontWeight:700,letterSpacing:1.5,padding:"3px 9px",borderRadius:3,background:c+"18",color:c,border:`1px solid ${c}45`}}>{label}</span>;
}

const ChartTip = ({ active, payload, label }) => {
  if (!active||!payload?.length) return null;
  return (
    <div style={{background:"#0f1928",border:`1px solid ${C.border}`,borderRadius:8,padding:"9px 13px",...mono,fontSize:11,boxShadow:"0 8px 24px rgba(0,0,0,0.5)"}}>
      <div style={{color:C.muted,marginBottom:4}}>{label}</div>
      {payload.map((p,i)=><div key={i} style={{color:p.color||C.teal}}>{p.name}: <b>{typeof p.value==="number"?p.value.toFixed(3):p.value}</b></div>)}
    </div>
  );
};

function SLabel({ text, extra }) {
  return (
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
      <span style={{...mono,fontSize:9,color:C.muted,letterSpacing:3,textTransform:"uppercase"}}>{text}</span>
      {extra}
    </div>
  );
}

function CountdownRing({ secs, total, active, onClick, size=40 }) {
  const r=size/2-4, circ=2*Math.PI*r, offset=circ*(1-secs/total), col=active?C.teal:C.muted;
  return (
    <div onClick={onClick} style={{position:"relative",width:size,height:size,cursor:"pointer",flexShrink:0}}>
      <svg width={size} height={size} style={{transform:"rotate(-90deg)"}}>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={C.dim} strokeWidth={3}/>
        <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={col} strokeWidth={3}
          strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round"
          style={{transition:active?"stroke-dashoffset 1s linear":"none",filter:active?`drop-shadow(0 0 4px ${C.teal})`:"none"}}/>
      </svg>
      <div style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center"}}>
        {active?<span style={{...mono,fontSize:9,fontWeight:700,color:C.teal}}>{secs}</span>:<span style={{fontSize:12}}>↺</span>}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ALERT TOASTS
// ─────────────────────────────────────────────────────────────────────────────
function AlertToast({ alerts, onDismiss }) {
  return (
    <div className="alert-toast">
      {alerts.map(a=>(
        <div key={a.id} className={`alert-toast-item${a.exiting?" exiting":""}`}>
          <div style={{display:"flex",justifyContent:"space-between",marginBottom:6}}>
            <div style={{display:"flex",alignItems:"center",gap:7}}>
              <span style={{fontSize:13}}>🚨</span>
              <span style={{...mono,fontSize:10,fontWeight:700,color:C.danger}}>BLOCKED</span>
              <span style={{...mono,fontSize:9,color:C.warn,fontWeight:600}}>· {a.attack_type}</span>
            </div>
            <button onClick={()=>onDismiss(a.id)} style={{background:"transparent",border:"none",color:C.muted,cursor:"pointer",fontSize:14}}>×</button>
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:4}}>
            <span style={{fontSize:12,fontWeight:700}}>{a.username}</span>
            <span style={{...mono,fontSize:9,color:C.muted}}>{a.ip_address}</span>
            <span style={{...mono,fontSize:9,background:C.dim,padding:"1px 6px",borderRadius:3,color:C.muted}}>{a.country}</span>
          </div>
          <div style={{display:"flex",justifyContent:"space-between"}}>
            <span style={{fontSize:10,color:C.muted}}>{a.device?.split("/")[0]}</span>
            <span style={{...mono,fontSize:13,fontWeight:700,color:C.danger}}>{(a.risk_score*100).toFixed(0)}%</span>
          </div>
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// KPI DRILL-DOWN MODAL
// ─────────────────────────────────────────────────────────────────────────────
function DrillModal({ filter, events, onClose }) {
  if (!filter) return null;
  const filtered = filter==="ALL" ? events : events.filter(e=>e.prediction===filter);
  const title = filter==="ALL" ? "All Events" : `${filter} Events`;
  const accent = filter==="BLOCKED"?C.danger:filter==="SUSPICIOUS"?C.warn:filter==="SAFE"?C.safe:C.teal;

  return (
    <div className="drill-modal" onClick={onClose}>
      <div className="drill-box" onClick={e=>e.stopPropagation()}>
        <div style={{padding:"20px 24px",borderBottom:`1px solid ${C.border}`,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <div>
            <div style={{fontSize:16,fontWeight:700}}>{title}</div>
            <div style={{...mono,fontSize:9,color:C.muted,marginTop:3}}>{filtered.length} event{filtered.length!==1?"s":""} · click row for full details</div>
          </div>
          <button onClick={onClose} className="btn" style={{background:C.dim,color:C.muted,padding:"6px 14px",fontSize:12}}>✕ Close</button>
        </div>
        <div style={{maxHeight:"70vh",overflowY:"auto"}}>
          <table style={{width:"100%",borderCollapse:"collapse"}}>
            <thead style={{position:"sticky",top:0,background:"#080e1c",zIndex:2}}>
              <tr style={{borderBottom:`1px solid ${C.dim}`}}>
                {["User","IP","Country","Device","Risk","Attack Type","Time"].map(h=>(
                  <th key={h} style={{padding:"9px 12px",color:C.muted,textAlign:"left",...mono,fontSize:8,letterSpacing:2,textTransform:"uppercase",fontWeight:600}}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((e,i)=>{
                const c=riskColor(e.prediction);
                return (
                  <tr key={e.id} className="trow" style={{borderBottom:`1px solid ${C.dim}22`,background:i%2===0?"transparent":"rgba(255,255,255,0.01)"}}>
                    <td style={{padding:"9px 12px",fontSize:12,fontWeight:700}}>{e.username}</td>
                    <td style={{padding:"9px 12px",...mono,fontSize:10,color:C.muted}}>{e.ip_address}</td>
                    <td style={{padding:"9px 12px"}}>
                      <span style={{...mono,fontSize:10,background:C.dim,padding:"2px 7px",borderRadius:3}}>{e.country}</span>
                    </td>
                    <td style={{padding:"9px 12px",fontSize:10,color:C.muted,maxWidth:100,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.device}</td>
                    <td style={{padding:"9px 12px"}}>
                      <div style={{display:"flex",alignItems:"center",gap:7}}>
                        <div style={{height:3,width:60,background:C.dim,borderRadius:2,overflow:"hidden"}}>
                          <div style={{width:`${e.risk_score*100}%`,height:"100%",background:`linear-gradient(90deg,${c}80,${c})`,borderRadius:2}}/>
                        </div>
                        <span style={{...mono,fontSize:9,color:c}}>{fmtPct(e.risk_score)}</span>
                      </div>
                    </td>
                    <td style={{padding:"9px 12px"}}>
                      {e.attack_type!=="None"
                        ?<span style={{fontSize:9,fontWeight:700,color:C.warn,background:C.warn+"15",padding:"2px 8px",borderRadius:3}}>{e.attack_type}</span>
                        :<span style={{color:C.dim}}>—</span>}
                    </td>
                    <td style={{padding:"9px 12px",...mono,fontSize:10,color:C.muted}}>{fmtTime(e.timestamp)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length&&<div style={{textAlign:"center",padding:"40px 0",color:C.muted,fontSize:12}}>No events in this category</div>}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SHAP CHART
// ─────────────────────────────────────────────────────────────────────────────
function ShapChart({ explanation }) {
  if (!explanation?.length) return null;
  const top=explanation.slice(0,8);
  const maxAbs=Math.max(...top.map(e=>Math.abs(e.contribution_pct)),1);
  return (
    <div className="panel" style={{padding:"18px 18px",marginTop:14}}>
      <SLabel text="Why this verdict? — SHAP Feature Contributions"/>
      <div style={{display:"flex",flexDirection:"column",gap:9}}>
        {top.map((e,i)=>{
          const pos=e.contribution_pct>0;
          const col=pos?C.danger:C.safe;
          return (
            <div key={i} style={{display:"grid",gridTemplateColumns:"170px 1fr 54px",alignItems:"center",gap:10}}>
              <span style={{...mono,fontSize:9,color:C.muted,textAlign:"right",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.feature}</span>
              <div style={{background:C.dim,borderRadius:3,height:8,overflow:"hidden"}}>
                <div style={{width:`${(Math.abs(e.contribution_pct)/maxAbs)*100}%`,height:"100%",borderRadius:3,background:col,opacity:0.85,transition:"width 0.5s ease"}}/>
              </div>
              <span style={{...mono,fontSize:10,fontWeight:700,color:col,textAlign:"right"}}>{pos?"+":""}{e.contribution_pct.toFixed(1)}%</span>
            </div>
          );
        })}
      </div>
      <div style={{marginTop:10,display:"flex",gap:14}}>
        {[[C.danger,"Raises risk"],[C.safe,"Lowers risk"]].map(([c,l])=>(
          <span key={l} style={{fontSize:9,color:C.muted,display:"flex",alignItems:"center",gap:5}}>
            <span style={{width:10,height:6,borderRadius:2,background:c,display:"inline-block"}}/>{l}
          </span>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// BEHAVIOUR BASELINE PANEL
// ─────────────────────────────────────────────────────────────────────────────
function BehaviourBaseline({ events }) {
  const [selected, setSelected] = useState("");

  // Build per-user profile from all events
  const profiles = useMemo(()=>{
    const p={};
    events.forEach(e=>{
      if(!p[e.username]) p[e.username]={ hours:[], countries:new Set(), devices:new Set(), risks:[], events:[], failedAttempts:[] };
      const u=p[e.username];
      u.hours.push(e.hour_of_day);
      u.countries.add(e.country);
      u.devices.add(e.device);
      u.risks.push(e.risk_score);
      u.events.push(e);
      u.failedAttempts.push(e.failed_attempts);
    });
    // Compute baselines - safe version with null guards
    return Object.entries(p).map(([username,d])=>{
      try {
        const sortedHours=[...d.hours].sort((a,b)=>a-b);
        const mid=Math.floor(sortedHours.length/2);
        const typicalHour=sortedHours[mid]??12;
        // Count occurrences of each country safely
        const countryCounts={};
        d.events.forEach(e=>{countryCounts[e.country]=(countryCounts[e.country]||0)+1;});
        const typicalCountry=Object.entries(countryCounts).sort((a,b)=>b[1]-a[1])[0]?.[0]||"Unknown";
        const avgRisk=d.risks.length>0?d.risks.reduce((a,b)=>a+b,0)/d.risks.length:0;
        const latest=d.events[0]||null;
        const anomalyCountry=!!(latest&&latest.country&&latest.country!==typicalCountry);
        const anomalyHour=!!(latest&&typeof latest.hour_of_day==="number"&&Math.abs(latest.hour_of_day-typicalHour)>6);
        const anomalyRisk=!!(latest&&latest.risk_score>0.4&&avgRisk<0.3);
        const anomalyScore=(anomalyCountry?2:0)+(anomalyHour?1:0)+(anomalyRisk?2:0);
        return {username,typicalHour,typicalCountry,avgRisk,latest,anomalyCountry,anomalyHour,anomalyRisk,anomalyScore,totalEvents:d.events.length,countries:d.countries,devices:d.devices};
      } catch(err) {
        return null;
      }
    }).filter(p=>p&&p.totalEvents>=2).sort((a,b)=>b.anomalyScore-a.anomalyScore);
  },[events]);

  const sel = (profiles.find(p=>p.username===selected)||profiles[0])||null;
  if (!profiles.length) return (
    <div style={{textAlign:"center",padding:"60px 0",color:C.muted}}>
      <div style={{fontSize:32,marginBottom:10,opacity:0.1}}>🧠</div>
      <div style={{fontSize:13,fontWeight:600}}>No baseline data yet</div>
      <div style={{fontSize:11,marginTop:6}}>Simulate at least 30 events to generate user behaviour profiles</div>
    </div>
  );

  return (
    <div style={{display:"grid",gridTemplateColumns:"260px 1fr",gap:16,height:"100%"}}>
      {/* User list */}
      <div className="panel" style={{padding:"16px 14px"}}>
        <SLabel text="User Profiles"/>
        <div style={{display:"flex",flexDirection:"column",gap:4,maxHeight:480,overflowY:"auto"}}>
          {profiles.map(p=>{
            const ac=p.anomalyScore>2?C.danger:p.anomalyScore>0?C.warn:C.safe;
            const isActive=selected?p.username===selected:p===profiles[0];
            return (
              <div key={p.username} onClick={()=>setSelected(p.username)}
                style={{padding:"9px 12px",borderRadius:8,cursor:"pointer",border:`1px solid ${isActive?ac+"60":C.border}`,background:isActive?ac+"10":"transparent",transition:"all 0.15s"}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                  <div style={{display:"flex",alignItems:"center",gap:8}}>
                    <div style={{width:26,height:26,borderRadius:7,background:ac+"20",border:`1px solid ${ac}40`,display:"flex",alignItems:"center",justifyContent:"center",...mono,fontSize:9,color:ac,fontWeight:700,flexShrink:0}}>
                      {p.username.slice(-2).toUpperCase()}
                    </div>
                    <div>
                      <div style={{fontSize:11,fontWeight:700,color:C.text}}>{p.username}</div>
                      <div style={{fontSize:9,color:C.muted}}>{p.totalEvents} events</div>
                    </div>
                  </div>
                  <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:3}}>
                    {p.anomalyScore>0&&<span style={{...mono,fontSize:8,color:ac,fontWeight:700,letterSpacing:1}}>ANOMALY</span>}
                    <span style={{...mono,fontSize:9,color:riskColor(p.avgRisk>0.6?"BLOCKED":p.avgRisk>0.3?"SUSPICIOUS":"SAFE")}}>{(p.avgRisk*100).toFixed(0)}%</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Baseline detail */}
      {sel&&(
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          {/* Header */}
          <div className="panel" style={{padding:"18px 20px"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:16}}>
              <div>
                <div style={{fontSize:18,fontWeight:700}}>{sel.username}</div>
                <div style={{...mono,fontSize:9,color:C.muted,marginTop:3}}>{sel.totalEvents} total events · {sel.countries?.size||0} countries · {sel.devices?.size||0} devices</div>
              </div>
              {sel.anomalyScore>0&&(
                <div style={{background:sel.anomalyScore>2?C.danger+"20":C.warn+"20",border:`1px solid ${sel.anomalyScore>2?C.danger+"60":C.warn+"60"}`,borderRadius:8,padding:"8px 14px",textAlign:"center"}}>
                  <div style={{...mono,fontSize:9,color:sel.anomalyScore>2?C.danger:C.warn,fontWeight:700}}>⚠ ANOMALY DETECTED</div>
                  <div style={{fontSize:9,color:C.muted,marginTop:2}}>Score: {sel.anomalyScore}/5</div>
                </div>
              )}
            </div>

            {/* Baseline vs Current */}
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12}}>
              {/* Typical */}
              <div style={{background:C.bg,borderRadius:8,padding:"14px 16px",border:`1px solid ${C.border}`}}>
                <div style={{...mono,fontSize:8,color:C.safe,letterSpacing:2,marginBottom:10}}>✓ TYPICAL BEHAVIOUR</div>
                {[
                  ["Login time", `~${sel.typicalHour}:00 ${sel.typicalHour<12?"AM":"PM"}`],
                  ["Home country", sel.typicalCountry||"Unknown"],
                  ["Avg risk score", `${(sel.avgRisk*100).toFixed(1)}%`],
                  ["Known devices", sel.devices?.size>0?[...sel.devices].slice(0,2).join(", ").split("/")[0]||"—":"—"],
                ].map(([k,v])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                    <span style={{fontSize:10,color:C.muted}}>{k}</span>
                    <span style={{...mono,fontSize:11,fontWeight:600,color:C.safe}}>{v}</span>
                  </div>
                ))}
              </div>

              {/* Current */}
              <div style={{background:C.bg,borderRadius:8,padding:"14px 16px",border:`1px solid ${sel.anomalyScore>0?C.danger+"40":C.border}`}}>
                <div style={{...mono,fontSize:8,color:sel.anomalyScore>0?C.danger:C.teal,letterSpacing:2,marginBottom:10}}>
                  {sel.anomalyScore>0?"⚠ CURRENT — ANOMALOUS":"✓ CURRENT — NORMAL"}
                </div>
                {sel.latest&&[
                  ["Login time", `${sel.latest.hour_of_day}:00 ${sel.latest.hour_of_day<12?"AM":"PM"}`, sel.anomalyHour],
                  ["Country", sel.latest.country, sel.anomalyCountry],
                  ["Risk score", `${(sel.latest.risk_score*100).toFixed(1)}%`, sel.anomalyRisk],
                  ["Device", sel.latest.device?.split("/")[0]||"Unknown", false],
                ].map(([k,v,anom])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                    <span style={{fontSize:10,color:C.muted}}>{k}</span>
                    <div style={{display:"flex",alignItems:"center",gap:6}}>
                      {anom&&<span style={{fontSize:10}}>⚠</span>}
                      <span style={{...mono,fontSize:11,fontWeight:600,color:anom?C.danger:C.text}}>{v}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Anomaly flags */}
            {sel.anomalyScore>0&&(
              <div style={{marginTop:14,display:"flex",flexDirection:"column",gap:6}}>
                <div style={{...mono,fontSize:8,color:C.muted,letterSpacing:2,marginBottom:4}}>ANOMALY FLAGS</div>
                {[
                  [sel.anomalyCountry, `Login from ${sel.latest?.country} — typical country is ${sel.typicalCountry}`, C.danger],
                  [sel.anomalyHour,    `Login at ${sel.latest?.hour_of_day}:00 — typical is ~${sel.typicalHour}:00`, C.warn],
                  [sel.anomalyRisk,    `Risk score ${(sel.latest?.risk_score*100).toFixed(0)}% — baseline is ${(sel.avgRisk*100).toFixed(0)}%`, C.danger],
                ].filter(([flag])=>flag).map(([_,msg,col],i)=>(
                  <div key={i} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:7,background:col+"10",border:`1px solid ${col}30`}}>
                    <span style={{fontSize:14}}>⚠</span>
                    <span style={{fontSize:11,color:C.text}}>{msg}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent event mini-timeline */}
          <div className="panel" style={{padding:"16px 18px"}}>
            <SLabel text="Recent Activity Timeline"/>
            <div style={{display:"flex",flexDirection:"column",gap:0,maxHeight:200,overflowY:"auto"}}>
              {(sel.events||[]).map((e,i)=>{
                const c=riskColor(e.prediction);
                return (
                  <div key={e.id} className="timeline-item">
                    <div className="timeline-dot" style={{background:c+"30",borderColor:c}}/>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                      <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
                        <span style={{...mono,fontSize:9,color:C.muted}}>{fmtTime(e.timestamp)}</span>
                        <span style={{...mono,fontSize:9,background:C.dim,padding:"1px 6px",borderRadius:3,color:C.muted}}>{e.country}</span>
                        {e.attack_type!=="None"&&<span style={{fontSize:9,color:C.warn,fontWeight:600}}>⚠ {e.attack_type}</span>}
                      </div>
                      <span style={{...mono,fontSize:10,fontWeight:700,color:c}}>{(e.risk_score*100).toFixed(0)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LEAFLET THREAT MAP with arc lines
// ─────────────────────────────────────────────────────────────────────────────
function LeafletThreatMap({ flagged }) {
  const mapRef         = useRef(null);
  const mapObj         = useRef(null);
  const layerG         = useRef(null);
  const flagMapRef     = useRef({});
  const maxCountRef    = useRef(1);
  const drawMarkersRef = useRef(null);

  // Compute flagMap for display (not used in drawAll to avoid stale closure)
  const flagMap  = useMemo(()=>{ const m={}; flagged.forEach(f=>{m[f.country]=f.count;}); return m; },[flagged]);
  const maxCount = Math.max(...Object.values(flagMap), 1);

  // Keep refs in sync
  useEffect(()=>{
    flagMapRef.current  = flagMap;
    maxCountRef.current = maxCount;
  },[flagMap, maxCount]);

  useEffect(()=>{
    let destroyed = false;
    loadLeaflet().then(L=>{
      if (destroyed || mapObj.current || !mapRef.current) return;
      try {
        mapObj.current = L.map(mapRef.current, {
          center:[20,10], zoom:2, minZoom:1, maxZoom:10,
          zoomControl:true, attributionControl:true,
          preferCanvas:true,
        });
        L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{
          maxZoom:18,
          attribution:'&copy; <a href="https://openstreetmap.org">OpenStreetMap</a>',
        }).addTo(mapObj.current);
        layerG.current = L.layerGroup().addTo(mapObj.current);
        setTimeout(()=>{ drawMarkersRef.current(L, flagMapRef.current, maxCountRef.current); }, 200);
      } catch(mapErr) { console.error("Map init error:", mapErr); }
    });
    return ()=>{
      destroyed = true;
      if (mapObj.current) {
        try { mapObj.current.remove(); } catch(e){}
        mapObj.current = null;
        layerG.current = null;
      }
    };
  },[]);// eslint-disable-line

  useEffect(()=>{
    flagMapRef.current = {};
    flagged.forEach(f=>{flagMapRef.current[f.country]=f.count;});
    maxCountRef.current = Math.max(...Object.values(flagMapRef.current), 1);
    if (window.L && mapObj.current && layerG.current) {
      drawMarkersRef.current(window.L, flagMapRef.current, maxCountRef.current);
    }
  },[flagged]);// eslint-disable-line

  // Store drawMarkers in ref so effects can always call the latest version
  drawMarkersRef.current = function drawMarkers(L, fm, mc) {
    if(!layerG.current || !L) return;
    try { layerG.current.clearLayers(); } catch(e) { return; }
    const safeFm = fm || {};
    const safeMc = mc || 1;

    // Draw arc lines from server to threat origins
    Object.entries(safeFm).forEach(([code,count])=>{
      try {
      const geo=GEO[code]; if(!geo) return;
      const intensity=count/safeMc;
      const isHR=HIGH_RISK.has(code);
      const col=isHR?"#ef4444":"#f59e0b";

      // Curved arc using polyline with intermediate points
      const pts=[];
      const steps=20;
      const sx=SERVER_COORDS.lng, sy=SERVER_COORDS.lat;
      const ex=geo.lng, ey=geo.lat;
      const midLat=(sy+ey)/2+(ey-sy)*0.15;
      const midLng=(sx+ex)/2;
      for(let i=0;i<=steps;i++){
        const t=i/steps;
        const lat=sy*(1-t)*(1-t)+midLat*2*(1-t)*t+ey*t*t;
        const lng=sx*(1-t)*(1-t)+midLng*2*(1-t)*t+ex*t*t;
        pts.push([lat,lng]);
      }
      const arc=L.polyline(pts,{
        color:col, weight:1+intensity*2,
        opacity:0.3+intensity*0.5,
        dashArray:"5,6",
      });
      arc.addTo(layerG.current);

      // Pulsing circle at origin
      const radius=50000+count*60000;
      L.circle([geo.lat,geo.lng],{
        radius, color:col, fillColor:col,
        fillOpacity:0.12+intensity*0.25,
        weight:1.5, opacity:0.7,
      }).addTo(layerG.current)
        .bindPopup(`
          <div style="font-family:monospace;padding:4px">
            <div style="font-size:13px;font-weight:700;color:${col};margin-bottom:6px">${code} — ${geo.name||code}</div>
            <div style="font-size:11px;color:#aaa">${count} flagged event${count!==1?"s":""}</div>
            <div style="font-size:11px;color:#aaa">${isHR?"⚠ High-risk country":"Known threat origin"}</div>
          </div>
        `);

      // Dot marker
      L.circleMarker([geo.lat,geo.lng],{
        radius:4+intensity*8, color:col,
        fillColor:col, fillOpacity:0.9, weight:1.5,
      }).addTo(layerG.current);
      } catch(markerErr) { /* skip bad marker */ }
    });

    // Safe country markers
    Object.entries(GEO).forEach(([code,geo])=>{
      if(safeFm[code]) return;
      try {
      L.circleMarker([geo.lat,geo.lng],{
        radius:3, color:"#1c2d4a",
        fillColor:"#1c2d4a", fillOpacity:0.8, weight:1,
      }).addTo(layerG.current);
      } catch(e) { /* skip */ }
    });
  };

  return (
    <div className="panel" style={{overflow:"hidden"}}>
      <div style={{padding:"14px 18px 12px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <SLabel text="Global Threat Map — Leaflet · Arc Attack Lines"/>
        <div style={{display:"flex",gap:12}}>
          {[[C.teal,"Safe"],[C.warn,"Threats"],[C.danger,"High-risk"]].map(([c,l])=>(
            <span key={l} style={{fontSize:9,color:C.muted,display:"flex",alignItems:"center",gap:4}}>
              <span style={{width:8,height:8,borderRadius:2,background:c,display:"inline-block"}}/>{l}
            </span>
          ))}
        </div>
      </div>
      <div ref={mapRef} style={{width:"100%",height:400}}/>
      {/* Threat strip */}
      {flagged.length>0&&(
        <div style={{padding:"10px 18px 14px",display:"flex",gap:10,overflowX:"auto"}}>
          {flagged.map(f=>{
            const intensity=f.count/maxCount;
            const isHR=HIGH_RISK.has(f.country);
            const col=isHR?C.danger:C.warn;
            return (
              <div key={f.country} style={{flexShrink:0,background:C.dim,borderRadius:8,padding:"8px 14px",border:`1px solid ${col}${Math.round(30+intensity*80).toString(16)}`,textAlign:"center",minWidth:64}}>
                <div style={{...mono,fontSize:11,fontWeight:700,color:col}}>{f.country}</div>
                <div style={{...mono,fontSize:15,fontWeight:700,color:C.text,lineHeight:1.3}}>{f.count}</div>
                <div style={{fontSize:8,color:C.muted}}>threats</div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LIVE EVENT STREAM — Crazy Improved UI
// ─────────────────────────────────────────────────────────────────────────────

const COUNTRY_FLAGS = {
  US:"🇺🇸",UK:"🇬🇧",DE:"🇩🇪",FR:"🇫🇷",IN:"🇮🇳",CN:"🇨🇳",RU:"🇷🇺",
  BR:"🇧🇷",NG:"🇳🇬",KP:"🇰🇵",IR:"🇮🇷",AU:"🇦🇺",CA:"🇨🇦",JP:"🇯🇵",
  MX:"🇲🇽",ZA:"🇿🇦",PK:"🇵🇰",TR:"🇹🇷",UA:"🇺🇦",VN:"🇻🇳",SG:"🇸🇬",
  KR:"🇰🇷",SA:"🇸🇦",EG:"🇪🇬",
};
const ATTACK_META = {
  "Brute Force":        { icon:"⚡", color:"#ef4444", short:"BF" },
  "Credential Stuffing":{ icon:"🎭", color:"#f59e0b", short:"CS" },
  "Account Takeover":   { icon:"🔓", color:"#8b5cf6", short:"ATO" },
  "Anomalous Login":    { icon:"⚠",  color:"#eab308", short:"ANO" },
};

// MITRE ATT&CK technique mappings
const MITRE = {
  "Brute Force":         { id:"T1110.001", name:"Password Guessing",    tactic:"Credential Access" },
  "Credential Stuffing": { id:"T1110.004", name:"Credential Stuffing",  tactic:"Credential Access" },
  "Account Takeover":    { id:"T1078",     name:"Valid Accounts",       tactic:"Defense Evasion"   },
  "Anomalous Login":     { id:"T1078.004", name:"Cloud Accounts",       tactic:"Initial Access"    },
};

// Severity from risk score
const severityOf = (score, prediction) => {
  if (prediction === "BLOCKED" && score >= 0.8) return { label:"CRITICAL", color:"#ff0040", bg:"rgba(255,0,64,0.15)"  };
  if (prediction === "BLOCKED")                  return { label:"HIGH",     color:"#ef4444", bg:"rgba(239,68,68,0.15)" };
  if (prediction === "SUSPICIOUS")               return { label:"MEDIUM",   color:"#f59e0b", bg:"rgba(245,158,11,0.15)"};
  return                                                 { label:"LOW",      color:"#22c55e", bg:"rgba(34,197,94,0.12)" };
};

// CSV export helper
const exportCSV = (rows, filename="threatlens_events.csv") => {
  const cols = ["id","timestamp","username","ip_address","country","device",
    "hour_of_day","failed_attempts","country_risk","is_new_device","is_new_ip",
    "ip_reputation","login_frequency_deviation","time_since_last_login_hours",
    "vpn_proxy","risk_score","prediction","attack_type"];
  const header = cols.join(",");
  const lines  = rows.map(r => cols.map(c => {
    const v = r[c] ?? "";
    return String(v).includes(",") ? `"${v}"` : v;
  }).join(","));
  const blob = new Blob([header+"\n"+lines.join("\n")], {type:"text/csv"});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
};
const VERDICT_META = {
  SAFE:       { icon:"✓", label:"SAFE",  bg:"rgba(34,197,94,0.12)",  ring:"rgba(34,197,94,0.35)"  },
  SUSPICIOUS: { icon:"?", label:"SUSP",  bg:"rgba(234,179,8,0.12)",  ring:"rgba(234,179,8,0.35)"  },
  BLOCKED:    { icon:"✕", label:"BLKD",  bg:"rgba(239,68,68,0.15)",  ring:"rgba(239,68,68,0.45)"  },
};

// ─────────────────────────────────────────────────────────────────────────────
// DEVICE FINGERPRINT TRACKER — Browser-based fingerprint profiling
// ─────────────────────────────────────────────────────────────────────────────
function useDeviceFingerprint() {
  const [fp, setFp] = useState(null);
  useEffect(()=>{
    const collect = async () => {
      const nav = window.navigator;
      const scr = window.screen;

      // Canvas fingerprint
      let canvasHash = "unavailable";
      try {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        ctx.textBaseline = "top";
        ctx.font = "14px Arial";
        ctx.fillStyle = "#f60"; ctx.fillRect(125,1,62,20);
        ctx.fillStyle = "#069"; ctx.fillText("ThreatLens🛡", 2, 2);
        ctx.fillStyle = "rgba(102,204,0,0.7)"; ctx.fillText("ThreatLens🛡", 4, 4);
        canvasHash = canvas.toDataURL().slice(-20);
      } catch(e) {}

      // WebGL fingerprint
      let webglVendor = "unavailable", webglRenderer = "unavailable";
      try {
        const gl = document.createElement("canvas").getContext("webgl");
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        if(ext) {
          webglVendor   = gl.getParameter(ext.UNMASKED_VENDOR_WEBGL);
          webglRenderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL).slice(0,40);
        }
      } catch(e) {}

      // Audio fingerprint
      let audioHash = "unavailable";
      try {
        const ctx2 = new (window.AudioContext||window.webkitAudioContext)({sampleRate:44100});
        const osc  = ctx2.createOscillator();
        const ana  = ctx2.createAnalyser();
        osc.connect(ana);
        ana.connect(ctx2.destination);
        osc.start(0);
        const buf = new Float32Array(ana.frequencyBinCount);
        ana.getFloatFrequencyData(buf);
        audioHash = buf.slice(0,5).map(v=>Math.abs(v).toFixed(1)).join(",");
        ctx2.close();
      } catch(e) {}

      // Timezone & locale
      const tz   = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const lang  = nav.language || "unknown";
      const langs = (nav.languages||[]).join(", ") || lang;

      // Fonts (probe a subset)
      const testFonts = ["Arial","Courier New","Georgia","Times New Roman","Verdana",
        "Helvetica","Comic Sans MS","Impact","Lucida Console","Tahoma",
        "Trebuchet MS","Palatino","Book Antiqua","Garamond","Futura"];
      const availFonts = [];
      try {
        const base  = document.createElement("span");
        base.style.cssText = "position:absolute;left:-9999px;fontSize:72px;fontFamily:monospace";
        base.innerText = "mmmmmmmmmmlli";
        document.body.appendChild(base);
        const { width:bw, height:bh } = base.getBoundingClientRect();
        for(const font of testFonts) {
          base.style.fontFamily = `${font}, monospace`;
          const { width:fw, height:fh } = base.getBoundingClientRect();
          if(fw!==bw||fh!==bh) availFonts.push(font);
        }
        document.body.removeChild(base);
      } catch(e) {}

      // Media devices count
      let mics=0, cameras=0;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        mics    = devices.filter(d=>d.kind==="audioinput").length;
        cameras = devices.filter(d=>d.kind==="videoinput").length;
      } catch(e) {}

      // CPU concurrency & memory
      const cpuCores  = nav.hardwareConcurrency || "unknown";
      const memory    = nav.deviceMemory ? nav.deviceMemory+"GB" : "unknown";
      const platform  = nav.platform || "unknown";
      const cookiesOk = nav.cookieEnabled;
      const doNotTrack= nav.doNotTrack === "1" ? "Enabled" : "Disabled";
      const touchPoints= nav.maxTouchPoints || 0;

      // Connection
      const conn    = nav.connection || nav.mozConnection || nav.webkitConnection || {};
      const connType= conn.effectiveType || conn.type || "unknown";
      const downlink= conn.downlink ? conn.downlink+"Mbps" : "unknown";

      // Build fingerprint hash (simple checksum)
      const raw = [canvasHash,webglVendor,webglRenderer,audioHash,tz,lang,
        scr.width,scr.height,scr.colorDepth,cpuCores,memory,platform,
        touchPoints,availFonts.join("")].join("|");
      let hash = 0;
      for(let i=0;i<raw.length;i++) hash = ((hash<<5)-hash)+raw.charCodeAt(i);
      const fpHash = (hash >>> 0).toString(16).toUpperCase().padStart(8,"0");

      // Risk signals
      const risks = [];
      if(touchPoints>0&&scr.width<768) risks.push("Mobile device");
      if(doNotTrack==="Enabled") risks.push("Do-Not-Track active");
      if(availFonts.length<3) risks.push("Minimal fonts — possible headless browser");
      if(canvasHash==="unavailable") risks.push("Canvas fingerprinting blocked");
      if(audioHash==="unavailable") risks.push("Audio context blocked");
      if(webglVendor==="unavailable") risks.push("WebGL unavailable");
      if(connType==="unknown") risks.push("Connection type hidden");

      setFp({
        hash:fpHash,
        browser:{ ua:nav.userAgent.slice(0,80), lang, langs, cookiesOk, doNotTrack, plugins:nav.plugins?.length||0 },
        screen:{ width:scr.width, height:scr.height, colorDepth:scr.colorDepth+"bit", pixelRatio:window.devicePixelRatio||1, orientation:scr.orientation?.type||"unknown" },
        hardware:{ cpuCores, memory, platform, touchPoints, mics, cameras },
        network:{ connType, downlink, tz },
        fingerprints:{ canvas:canvasHash, audio:audioHash, webglVendor, webglRenderer },
        fonts:{ detected:availFonts, total:availFonts.length },
        risks,
        collectedAt: new Date().toISOString(),
      });
    };
    collect();
  },[]);
  return fp;
}

function DeviceFingerprintPanel({ events }) {
  const fp = useDeviceFingerprint();

  // Aggregate fingerprint data from stored events
  const fpStats = useMemo(()=>{
    const devices={}, countries={}, ips={};
    events.forEach(e=>{
      const d=e.device||"Unknown";
      devices[d]=(devices[d]||0)+1;
      countries[e.country]=(countries[e.country]||0)+1;
      if(e.is_new_device===1) ips[e.ip_address]=(ips[e.ip_address]||0)+1;
    });
    const topDevices  = Object.entries(devices).sort((a,b)=>b[1]-a[1]).slice(0,6);
    const newDeviceEvts = events.filter(e=>e.is_new_device===1);
    const newIPEvts     = events.filter(e=>e.is_new_ip===1);
    const vpnEvts       = events.filter(e=>e.vpn_proxy===1);
    return { topDevices, newDeviceEvts, newIPEvts, vpnEvts,
      newDeviceRate: events.length ? (newDeviceEvts.length/events.length*100).toFixed(1) : 0 };
  },[events]);

  const InfoRow = ({label,value,mono:isMono=true})=>(
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",
      padding:"6px 0",borderBottom:`1px solid var(--dim)`}}>
      <span style={{fontSize:10,color:"var(--muted)",flexShrink:0}}>{label}</span>
      <span style={{...(isMono?mono:{}),fontSize:10,color:"var(--text)",textAlign:"right",
        maxWidth:"60%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{value}</span>
    </div>
  );

  const Section = ({title,children,accent="#00d2c8"})=>(
    <div style={{background:"var(--card)",border:"1px solid var(--border)",borderRadius:14,
      overflow:"hidden",boxShadow:"var(--shadow)"}}>
      <div style={{padding:"12px 16px",borderBottom:"1px solid var(--dim)",
        background:`linear-gradient(135deg,${accent}08,transparent)`,
        display:"flex",alignItems:"center",gap:8}}>
        <div style={{width:3,height:16,borderRadius:2,background:accent,flexShrink:0}}/>
        <span style={{...mono,fontSize:9,letterSpacing:2,color:accent,fontWeight:700,textTransform:"uppercase"}}>{title}</span>
      </div>
      <div style={{padding:"14px 16px"}}>{children}</div>
    </div>
  );

  return (
    <div className="fade-up" style={{display:"flex",flexDirection:"column",gap:16}}>

      {/* ── Header KPIs ── */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12}}>
        {[
          {label:"Browser FP Hash", val:fp?.hash||"Collecting…",  col:"#00d2c8"},
          {label:"New Device Rate",  val:`${fpStats.newDeviceRate}%`, col:fpStats.newDeviceRate>30?"#ef4444":"#22c55e"},
          {label:"VPN/Proxy Events", val:fpStats.vpnEvts.length,  col:fpStats.vpnEvts.length>5?"#ef4444":"#eab308"},
          {label:"New IPs Detected", val:fpStats.newIPEvts.length, col:"#8b5cf6"},
        ].map(({label,val,col})=>(
          <div key={label} className="kpi-card" style={{padding:"16px 18px"}}>
            <div style={{position:"absolute",top:0,left:0,right:0,height:2,
              background:`linear-gradient(90deg,transparent,${col}cc,transparent)`}}/>
            <div style={{...mono,fontSize:8,color:"var(--muted)",letterSpacing:2,marginBottom:6}}>{label}</div>
            <div style={{...mono,fontSize:22,fontWeight:700,color:col,lineHeight:1}}>{val}</div>
          </div>
        ))}
      </div>

      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>

        {/* ── Your Browser Fingerprint ── */}
        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          {fp ? <>
            <Section title="Browser Identity" accent="#00d2c8">
              <div style={{...mono,fontSize:16,fontWeight:700,color:"#00d2c8",marginBottom:12,
                letterSpacing:2,textAlign:"center",padding:"8px",borderRadius:8,
                background:"rgba(0,210,200,0.06)",border:"1px solid rgba(0,210,200,0.15)"}}>
                FP: {fp.hash}
              </div>
              <InfoRow label="User Agent"    value={fp.browser.ua}/>
              <InfoRow label="Language"      value={fp.browser.langs}/>
              <InfoRow label="Cookies"       value={fp.browser.cookiesOk?"Enabled":"Disabled"}/>
              <InfoRow label="Do-Not-Track"  value={fp.browser.doNotTrack}/>
              <InfoRow label="Plugins"       value={fp.browser.plugins+" detected"}/>
              <InfoRow label="Collected At"  value={fp.collectedAt.slice(11,19)+" UTC"}/>
            </Section>

            <Section title="Display & Hardware" accent="#8b5cf6">
              <InfoRow label="Resolution"    value={`${fp.screen.width}×${fp.screen.height}`}/>
              <InfoRow label="Color Depth"   value={fp.screen.colorDepth}/>
              <InfoRow label="Pixel Ratio"   value={`${fp.screen.pixelRatio}×`}/>
              <InfoRow label="Orientation"   value={fp.screen.orientation}/>
              <InfoRow label="CPU Cores"     value={fp.hardware.cpuCores}/>
              <InfoRow label="RAM"           value={fp.hardware.memory}/>
              <InfoRow label="Platform"      value={fp.hardware.platform}/>
              <InfoRow label="Touch Points"  value={fp.hardware.touchPoints}/>
              <InfoRow label="Microphones"   value={fp.hardware.mics}/>
              <InfoRow label="Cameras"       value={fp.hardware.cameras}/>
            </Section>
          </> : (
            <div style={{background:"var(--card)",border:"1px solid var(--border)",borderRadius:14,
              padding:"60px 20px",textAlign:"center",color:"var(--muted)"}}>
              <div style={{fontSize:32,marginBottom:10,opacity:0.2}}>🔍</div>
              <div style={{fontSize:13,fontWeight:600}}>Collecting fingerprint…</div>
            </div>
          )}
        </div>

        <div style={{display:"flex",flexDirection:"column",gap:14}}>
          {fp && <>
            <Section title="Network & Locale" accent="#f59e0b">
              <InfoRow label="Timezone"     value={fp.network.tz}/>
              <InfoRow label="Connection"   value={fp.network.connType}/>
              <InfoRow label="Bandwidth"    value={fp.network.downlink}/>
            </Section>

            <Section title="Entropy Sources" accent="#22c55e">
              <InfoRow label="Canvas Hash"  value={fp.fingerprints.canvas}/>
              <InfoRow label="Audio Hash"   value={fp.fingerprints.audio}/>
              <InfoRow label="WebGL Vendor" value={fp.fingerprints.webglVendor}/>
              <InfoRow label="WebGL GPU"    value={fp.fingerprints.webglRenderer}/>
              <InfoRow label="Fonts Found"  value={`${fp.fonts.total} / 15 probed`}/>
              <div style={{marginTop:8,display:"flex",flexWrap:"wrap",gap:4}}>
                {fp.fonts.detected.map(f=>(
                  <span key={f} style={{...mono,fontSize:8,padding:"2px 7px",borderRadius:4,
                    background:"rgba(34,197,94,0.1)",border:"1px solid rgba(34,197,94,0.25)",
                    color:"#22c55e"}}>{f}</span>
                ))}
              </div>
            </Section>

            {/* Risk signals */}
            <Section title="Anomaly Signals" accent={fp.risks.length>0?"#ef4444":"#22c55e"}>
              {fp.risks.length===0 ? (
                <div style={{display:"flex",alignItems:"center",gap:8,color:"#22c55e",fontSize:12}}>
                  <span>✓</span><span>No anomaly signals detected</span>
                </div>
              ) : fp.risks.map((r,i)=>(
                <div key={i} style={{display:"flex",alignItems:"center",gap:8,padding:"6px 10px",
                  borderRadius:7,background:"rgba(239,68,68,0.08)",border:"1px solid rgba(239,68,68,0.2)",
                  marginBottom:6}}>
                  <span style={{fontSize:12}}>⚠</span>
                  <span style={{fontSize:11,color:"var(--text)"}}>{r}</span>
                </div>
              ))}
            </Section>
          </>}

          {/* Device breakdown from events */}
          <Section title="Device Distribution (Event Data)" accent="#00d2c8">
            {fpStats.topDevices.length===0
              ? <div style={{color:"var(--muted)",fontSize:11,textAlign:"center",padding:"20px 0"}}>Simulate events to see device data</div>
              : fpStats.topDevices.map(([device,count],i)=>{
                const max = fpStats.topDevices[0][1];
                return (
                  <div key={device} style={{marginBottom:10}}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                      <span style={{fontSize:10,color:"var(--text)",fontWeight:500}}>{device}</span>
                      <span style={{...mono,fontSize:10,color:"#00d2c8",fontWeight:700}}>{count}</span>
                    </div>
                    <div style={{background:"var(--dim)",borderRadius:3,height:5,overflow:"hidden"}}>
                      <div style={{width:`${(count/max)*100}%`,height:"100%",borderRadius:3,
                        background:`linear-gradient(90deg,#00d2c880,#00d2c8)`,transition:"width 0.6s ease"}}/>
                    </div>
                  </div>
                );
              })
            }
          </Section>
        </div>
      </div>
    </div>
  );
}

// ADVANCED EVENTS TABLE — query filter + expandable rows + full JSON
// ─────────────────────────────────────────────────────────────────────────────
function parseQuery(q, events) {
  // Supports: field=value AND field>value AND field<value
  // Fields: user, ip, country, risk, attack, prediction, hour, failed
  if (!q.trim()) return events;
  try {
    const tokens = q.toLowerCase().split(/\s+and\s+/);
    return events.filter(e => {
      return tokens.every(tok => {
        const m = tok.match(/^(\w+)\s*(=|>|<|!=|>=|<=|~)\s*(.+)$/);
        if (!m || !m[1] || !m[3]) return true;
        const [,field,op,val] = m;
        const v = val.replace(/^['"]|['"]$/g,"").trim();

        const fieldMap = {
          user:       String(e.username||"").toLowerCase(),
          ip:         String(e.ip_address||""),
          country:    String(e.country||"").toLowerCase(),
          attack:     String(e.attack_type||"").toLowerCase(),
          prediction: String(e.prediction||"").toLowerCase(),
          device:     String(e.device||"").toLowerCase(),
          risk:       e.risk_score*100,
          hour:       e.hour_of_day,
          failed:     e.failed_attempts,
        };
        const actual = fieldMap[field];
        if (actual===undefined) return true;

        if (typeof actual==="number") {
          const n=parseFloat(v);
          if (op==="=")  return actual===n;
          if (op===">")  return actual>n;
          if (op==="<")  return actual<n;
          if (op===">=") return actual>=n;
          if (op==="<=") return actual<=n;
          if (op==="!=") return actual!==n;
        } else {
          const s=String(actual);
          if (op==="=")  return s===v;
          if (op==="!=") return s!==v;
          if (op==="~")  return s.includes(v);
        }
        return true;
      });
    });
  } catch { return events; }
}

function ExpandedRow({ event }) {
  const details = {
    "Event ID":           event.id,
    "Timestamp (UTC)":    event.timestamp,
    "Username":           event.username,
    "IP Address":         event.ip_address,
    "Country":            event.country,
    "Device":             event.device,
    "Hour of Day":        `${event.hour_of_day}:00`,
    "Day of Week":        ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][event.day_of_week]||event.day_of_week,
    "Failed Attempts":    event.failed_attempts,
    "Country Risk":       event.country_risk?.toFixed(2),
    "Is New Device":      event.is_new_device?"Yes":"No",
    "Is New IP":          event.is_new_ip?"Yes":"No",
    "IP Reputation":      event.ip_reputation?.toFixed(3),
    "Session Dur. (prev)":event.session_duration_prev?.toFixed(0)+"s",
    "Freq. Deviation":    event.login_frequency_deviation?.toFixed(2),
    "Time Since Login":   event.time_since_last_login_hours?.toFixed(1)+"h",
    "VPN / Proxy":        event.vpn_proxy?"Yes":"No",
    "Risk Score":         fmtPct(event.risk_score),
    "ML Verdict":         event.prediction,
    "Attack Type":        event.attack_type,
  };
  return (
    <tr><td colSpan={9} style={{padding:0,borderBottom:`1px solid ${C.dim}`}}>
      <div className="expand-row" style={{background:"#060c18",borderTop:`1px solid ${C.dim}`}}>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:0}}>
          {/* Session Details */}
          <div style={{padding:"16px 18px",borderRight:`1px solid ${C.dim}`}}>
            <div style={{...mono,fontSize:8,color:C.teal,letterSpacing:2,marginBottom:10}}>SESSION DETAILS</div>
            {Object.entries(details).slice(0,10).map(([k,v])=>(
              <div key={k} style={{display:"flex",justifyContent:"space-between",marginBottom:6,gap:8}}>
                <span style={{fontSize:9,color:C.muted,flexShrink:0}}>{k}</span>
                <span style={{...mono,fontSize:9,color:C.text,textAlign:"right"}}>{v}</span>
              </div>
            ))}
          </div>
          {/* ML Features */}
          <div style={{padding:"16px 18px",borderRight:`1px solid ${C.dim}`}}>
            <div style={{...mono,fontSize:8,color:C.violet,letterSpacing:2,marginBottom:10}}>ML FEATURES</div>
            {Object.entries(details).slice(10).map(([k,v])=>(
              <div key={k} style={{display:"flex",justifyContent:"space-between",marginBottom:6,gap:8}}>
                <span style={{fontSize:9,color:C.muted,flexShrink:0}}>{k}</span>
                <span style={{...mono,fontSize:9,color:C.text,textAlign:"right"}}>{v}</span>
              </div>
            ))}
          </div>
          {/* Raw JSON */}
          <div style={{padding:"16px 18px"}}>
            <div style={{...mono,fontSize:8,color:C.warn,letterSpacing:2,marginBottom:10}}>RAW JSON LOG</div>
            <pre style={{...mono,fontSize:8,color:C.muted,background:C.bg,borderRadius:6,padding:"10px",overflow:"auto",maxHeight:200,border:`1px solid ${C.border}`,lineHeight:1.6}}>
              {(()=>{try{return JSON.stringify(event,null,2)}catch(e){return 'Unable to serialize'}})()}
            </pre>
          </div>
        </div>
      </div>
    </td></tr>
  );
}

function AdvancedEventsTable({ events, initialQuery="" }) {
  const [query,    setQuery]    = useState(initialQuery);
  const [liveQ,    setLiveQ]    = useState(initialQuery);
  const [expanded, setExpanded] = useState(null);
  const [page,     setPage]     = useState(0);
  const [saved,    setSaved]    = useState(()=>{
    try { return JSON.parse(localStorage.getItem("tl_saved_searches")||"[]"); } catch { return []; }
  });
  const PER_PAGE = 15;

  const saveSearch = () => {
    if(!query.trim()) return;
    const updated = [...saved.filter(s=>s!==query), query].slice(-8);
    setSaved(updated);
    try { localStorage.setItem("tl_saved_searches", JSON.stringify(updated)); } catch {}
  };
  const deleteSaved = q => {
    const updated = saved.filter(s=>s!==q);
    setSaved(updated);
    try { localStorage.setItem("tl_saved_searches", JSON.stringify(updated)); } catch {}
  };

  const filtered = useMemo(()=>parseQuery(liveQ, events),[liveQ,events]);
  const paged    = filtered.slice(page*PER_PAGE,(page+1)*PER_PAGE);
  const pages    = Math.ceil(filtered.length/PER_PAGE);

  const exampleQueries = [
    "risk > 80 AND country=RU",
    "user~user_4 AND attack=Brute Force",
    "prediction=BLOCKED AND failed > 5",
    "country=CN AND vpn=1",
  ];

  return (
    <div className="panel fade-up" style={{padding:0,overflow:"visible"}}>
      {/* Query bar */}
      <div style={{padding:"16px 20px",borderBottom:`1px solid ${C.border}`,background:"#080e1c",borderRadius:"10px 10px 0 0"}}>
        <div style={{...mono,fontSize:8,color:C.muted,letterSpacing:2,marginBottom:8}}>QUERY FILTER — SIEM-STYLE</div>
        <div style={{display:"flex",gap:8,marginBottom:8}}>
          <input
            className="query-input"
            value={query}
            onChange={e=>setQuery(e.target.value)}
            onKeyDown={e=>{ if(e.key==="Enter"){setLiveQ(query);setPage(0);} if(e.key==="Escape")setQuery(""); }}
            placeholder='e.g.  risk > 80 AND country=RU  |  user~4196 AND attack=Brute Force  |  prediction=BLOCKED'
            style={{flex:1,...mono,fontSize:11,background:C.bg,border:`1px solid ${C.border}`,borderRadius:7,padding:"9px 14px",color:C.text}}
          />
          <button onClick={()=>{setLiveQ(query);setPage(0);}} className="btn"
            style={{background:C.teal,color:"#001a1a",padding:"8px 18px",fontSize:11,fontWeight:700}}>▶ RUN</button>
          <button onClick={saveSearch} className="btn" title="Save this search"
            style={{background:"rgba(139,92,246,0.15)",color:C.violet,border:`1px solid rgba(139,92,246,0.4)`,padding:"8px 14px",fontSize:11}}>⭐ Save</button>
          <button onClick={()=>{setQuery("");setLiveQ("");setPage(0);}} className="btn"
            style={{background:C.dim,color:C.muted,padding:"8px 14px",fontSize:11}}>✕</button>
          <button onClick={()=>exportCSV(filtered,`events_${liveQ.replace(/\s+/g,"_")||"all"}.csv`)} className="btn"
            style={{background:"rgba(0,210,200,0.1)",color:C.teal,border:`1px solid ${C.teal}30`,padding:"8px 14px",fontSize:11}}
            title="Export filtered results as CSV">⬇ CSV</button>
        </div>
        {/* Saved searches */}
        {saved.length>0&&(
          <div style={{display:"flex",gap:5,flexWrap:"wrap",alignItems:"center",marginBottom:6}}>
            <span style={{fontSize:8,color:C.muted,...mono,letterSpacing:1}}>SAVED:</span>
            {saved.map(s=>(
              <div key={s} style={{display:"flex",alignItems:"center",gap:0}}>
                <button className="saved-chip" onClick={()=>{setQuery(s);setLiveQ(s);setPage(0);}}>{s}</button>
                <button onClick={()=>deleteSaved(s)} style={{background:"transparent",border:"none",color:C.dim,cursor:"pointer",fontSize:10,padding:"2px 4px"}}>×</button>
              </div>
            ))}
          </div>
        )}
        <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
          <span style={{fontSize:8,color:C.muted,...mono}}>QUICK:</span>
          {exampleQueries.map(q=>(
            <button key={q} onClick={()=>{setQuery(q);setLiveQ(q);setPage(0);}} className="btn"
              style={{background:C.dim,color:C.muted,padding:"3px 10px",fontSize:8,letterSpacing:0.5,...mono}}>
              {q}
            </button>
          ))}
        </div>
        <div style={{marginTop:6,fontSize:9,color:C.muted}}>
          Syntax: <code style={{...mono,color:C.teal}}>field=value</code> · <code style={{...mono,color:C.teal}}>field&gt;number</code> · <code style={{...mono,color:C.teal}}>field~substring</code> · join with <code style={{...mono,color:C.teal}}>AND</code>
          &nbsp;·&nbsp; Fields: <code style={{...mono,color:C.muted}}>user ip country risk attack prediction hour failed device</code>
        </div>
      </div>

      {/* Results header */}
      <div style={{padding:"10px 20px",display:"flex",justifyContent:"space-between",alignItems:"center",borderBottom:`1px solid ${C.border}`}}>
        <span style={{...mono,fontSize:9,color:C.muted}}>
          {filtered.length} result{filtered.length!==1?"s":""} · page {page+1}/{pages||1}
          {liveQ&&<span style={{color:C.teal}}> · query: <em>{liveQ}</em></span>}
        </span>
        <div style={{display:"flex",gap:6}}>
          <button onClick={()=>setPage(p=>Math.max(0,p-1))} disabled={page===0} className="btn"
            style={{background:C.dim,color:C.muted,padding:"4px 12px",fontSize:11}}>← Prev</button>
          <button onClick={()=>setPage(p=>Math.min(pages-1,p+1))} disabled={page>=pages-1} className="btn"
            style={{background:C.dim,color:C.muted,padding:"4px 12px",fontSize:11}}>Next →</button>
        </div>
      </div>

      {/* Table */}
      <div style={{overflowX:"auto",padding:"0 0 0"}}>
        <table style={{width:"100%",borderCollapse:"collapse",minWidth:700}}>
          <thead>
            <tr style={{borderBottom:`1px solid ${C.dim}`,background:"#080e1c"}}>
              <th style={{width:28}}/>
              {["Time","User","IP","Country","Failed","Risk","Status","Attack"].map(h=>(
                <th key={h} style={{padding:"8px 11px",color:C.muted,textAlign:"left",...mono,fontSize:8,letterSpacing:2,textTransform:"uppercase",fontWeight:600}}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {paged.map((e,i)=>{
              const c=riskColor(e.prediction);
              const isExp=expanded===e.id;
              return (
                <>
                  <tr key={e.id} className="trow"
                    onClick={()=>setExpanded(isExp?null:e.id)}
                    style={{borderBottom:isExp?"none":`1px solid ${C.dim}22`,background:isExp?`${C.teal}08`:"transparent"}}>
                    <td style={{padding:"10px 8px 10px 14px",textAlign:"center"}}>
                      <span style={{...mono,fontSize:10,color:isExp?C.teal:C.dim,transition:"transform 0.2s",display:"inline-block",transform:isExp?"rotate(90deg)":"rotate(0deg)"}}>▶</span>
                    </td>
                    <td style={{padding:"10px 11px",...mono,fontSize:10,color:C.muted}}>{fmtTime(e.timestamp)}</td>
                    <td style={{padding:"10px 11px",fontSize:12,fontWeight:700}}>{e.username}</td>
                    <td style={{padding:"10px 11px",...mono,fontSize:10,color:C.muted}}>{e.ip_address}</td>
                    <td style={{padding:"10px 11px"}}>
                      <span style={{...mono,fontSize:10,background:C.dim,padding:"2px 7px",borderRadius:3}}>{e.country}</span>
                    </td>
                    <td style={{padding:"10px 11px",textAlign:"center"}}>
                      <span style={{...mono,fontSize:11,fontWeight:700,color:e.failed_attempts>3?C.danger:C.text,background:e.failed_attempts>3?C.danger+"15":"transparent",padding:"2px 7px",borderRadius:3}}>
                        {e.failed_attempts}
                      </span>
                    </td>
                    <td style={{padding:"10px 11px",minWidth:100}}>
                      <div style={{display:"flex",alignItems:"center",gap:7}}>
                        <div style={{height:3,flex:1,background:C.dim,borderRadius:2,overflow:"hidden"}}>
                          <div style={{width:`${e.risk_score*100}%`,height:"100%",background:`linear-gradient(90deg,${c}80,${c})`,borderRadius:2}}/>
                        </div>
                        <span style={{...mono,fontSize:9,color:c,minWidth:32}}>{fmtPct(e.risk_score)}</span>
                      </div>
                    </td>
                    <td style={{padding:"10px 11px"}}><Badge label={e.prediction}/></td>
                    <td style={{padding:"10px 11px"}}>
                      {e.attack_type!=="None"
                        ?<span style={{fontSize:9,fontWeight:700,color:C.warn,background:C.warn+"15",padding:"2px 8px",borderRadius:3}}>{e.attack_type}</span>
                        :<span style={{color:C.dim}}>—</span>}
                    </td>
                  </tr>
                  {isExp&&<ExpandedRow key={`exp-${e.id}`} event={e}/>}
                </>
              );
            })}
          </tbody>
        </table>
        {!paged.length&&(
          <div style={{textAlign:"center",padding:"48px 0",color:C.muted}}>
            <div style={{fontSize:28,marginBottom:8,opacity:0.15}}>◎</div>
            <div style={{fontSize:12}}>No events match your query</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// DASHBOARD — Interactive KPI cards + charts
// ─────────────────────────────────────────────────────────────────────────────
function Dashboard({ stats, events, onDrillDown }) {
  const ATK = [C.danger, C.warn, C.violet, C.teal, "#06b6d4"];

  if (!stats) return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",
      height:400,gap:16,background:"var(--panel)",borderRadius:16,border:"1px solid var(--border)"}}>
      <div style={{fontSize:48,opacity:0.08}}>⚡</div>
      <div style={{fontSize:15,fontWeight:700,color:"var(--muted)"}}>Backend Offline</div>
      <div style={{fontSize:12,color:"var(--muted)",textAlign:"center",lineHeight:1.8}}>
        Start the Flask backend to see live data
      </div>
      <code style={{...mono,fontSize:11,color:"#00d2c8",background:"var(--card)",
        padding:"8px 16px",borderRadius:8,border:"1px solid var(--border)"}}>
        cd backend &amp;&amp; python app.py
      </code>
    </div>
  );

  const KPI_DATA = [
    { l:"Total Events",   v:stats.total,              c:"#00d2c8", f:"ALL",       icon:"◈", grad:"linear-gradient(135deg,#00d2c8,#0891b2)" },
    { l:"Safe",           v:stats.safe,               c:"#22c55e", f:"SAFE",      icon:"✓", grad:"linear-gradient(135deg,#22c55e,#16a34a)" },
    { l:"Suspicious",     v:stats.suspicious,         c:"#eab308", f:"SUSPICIOUS",icon:"◆", grad:"linear-gradient(135deg,#eab308,#ca8a04)" },
    { l:"Blocked",        v:stats.blocked,            c:"#ef4444", f:"BLOCKED",   icon:"■", grad:"linear-gradient(135deg,#ef4444,#b91c1c)" },
    { l:"Detection Rate", v:stats.detection_rate+"%", c:"#8b5cf6", f:"ALL",       icon:"%", grad:"linear-gradient(135deg,#8b5cf6,#7c3aed)" },
  ];

  return (
    <div className="fade-up" style={{display:"flex",flexDirection:"column",gap:16}}>

      {/* KPI Cards */}
      <div style={{...mono,fontSize:8,color:"var(--muted)",letterSpacing:2}}>
        ▸ CLICK ANY CARD TO DRILL DOWN INTO EVENTS
      </div>
      <div className="kpi-grid" style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:12}}>
        {KPI_DATA.map((k,i)=>(
          <div key={i} className="kpi-card" style={{padding:"18px 20px"}}
            onClick={()=>onDrillDown(k.f)} title={`Explore ${k.l}`}>
            {/* Top gradient bar */}
            <div style={{position:"absolute",top:0,left:0,right:0,height:3,
              background:k.grad,borderRadius:"14px 14px 0 0"}}/>
            {/* Icon watermark */}
            <div style={{position:"absolute",bottom:8,right:14,fontSize:32,
              opacity:0.06,color:k.c,fontWeight:900}}>{k.icon}</div>
            <div style={{...mono,fontSize:8.5,color:"var(--muted)",
              letterSpacing:2.5,textTransform:"uppercase",marginBottom:8}}>{k.l}</div>
            <div style={{...mono,fontSize:32,fontWeight:800,color:k.c,lineHeight:1,
              marginBottom:6}}>{k.v}</div>
            <div style={{display:"flex",alignItems:"center",gap:5}}>
              <div style={{height:2,flex:1,background:"var(--dim)",borderRadius:1,overflow:"hidden"}}>
                <div style={{height:"100%",width:`${Math.min(100, typeof k.v==="number" ? (k.v/Math.max(stats.total,1))*100 : parseFloat(k.v)||0)}%`,
                  background:k.grad,borderRadius:1,transition:"width 0.7s ease"}}/>
              </div>
              <span style={{...mono,fontSize:8,color:k.c+"99"}}>▶ explore</span>
            </div>
          </div>
        ))}
      </div>

      {/* Main charts */}
      <div className="chart-grid-main" style={{display:"grid",gridTemplateColumns:"2fr 1fr",gap:14}}>
        <div className="panel" style={{padding:"20px 20px"}}>
          <SLabel text="Risk Score Trend — Last 20 Events"/>
          <ResponsiveContainer width="100%" height={190}>
            <AreaChart data={stats.risk_trend}>
              <defs>
                <linearGradient id="rg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="#00d2c8" stopOpacity={0.35}/>
                  <stop offset="95%" stopColor="#00d2c8" stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--dim)"/>
              <XAxis dataKey="time" stroke="var(--dim)" tick={{fontSize:9,fill:"var(--muted)"}} tickFormatter={t=>t.slice(-5)}/>
              <YAxis stroke="var(--dim)" tick={{fontSize:9,fill:"var(--muted)"}} domain={[0,1]} tickFormatter={v=>(v*100).toFixed(0)+"%"}/>
              <Tooltip content={<ChartTip/>}/>
              <Area type="monotone" dataKey="score" name="Risk" stroke="#00d2c8" strokeWidth={2.5} fill="url(#rg)" dot={false}/>
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="panel" style={{padding:"20px 20px"}}>
          <SLabel text="Attack Distribution"/>
          {stats.attack_distribution.length>0 ? (
            <>
              <ResponsiveContainer width="100%" height={130}>
                <PieChart>
                  <Pie data={stats.attack_distribution} dataKey="count" cx="50%" cy="50%"
                    innerRadius={38} outerRadius={58} paddingAngle={5} strokeWidth={0}>
                    {stats.attack_distribution.map((_,i)=><Cell key={i} fill={ATK[i%ATK.length]}/>)}
                  </Pie>
                  <Tooltip content={<ChartTip/>}/>
                </PieChart>
              </ResponsiveContainer>
              <div style={{display:"flex",flexDirection:"column",gap:6,marginTop:6}}>
                {stats.attack_distribution.map((a,i)=>(
                  <div key={a.type} style={{display:"flex",alignItems:"center",gap:8}}>
                    <span style={{width:8,height:8,borderRadius:2,background:ATK[i%ATK.length],flexShrink:0}}/>
                    <span style={{color:"var(--muted)",flex:1,fontSize:10,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.type}</span>
                    <span style={{...mono,fontWeight:700,color:"var(--text)",fontSize:11}}>{a.count}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div style={{textAlign:"center",color:"var(--muted)",fontSize:12,paddingTop:48,paddingBottom:20}}>
              Simulate events to populate
            </div>
          )}
        </div>
      </div>

      {/* Bottom charts */}
      <div className="chart-grid-2" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
        <div className="panel" style={{padding:"20px 20px"}}>
          <SLabel text="Hourly Login Volume"/>
          <ResponsiveContainer width="100%" height={150}>
            <BarChart data={stats.hourly_activity} barSize={12}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--dim)" vertical={false}/>
              <XAxis dataKey="hour" stroke="var(--dim)" tick={{fontSize:9,fill:"var(--muted)"}} tickFormatter={h=>h%6===0?`${h}h`:""}/>
              <YAxis stroke="var(--dim)" tick={{fontSize:9,fill:"var(--muted)"}}/>
              <Tooltip content={<ChartTip/>}/>
              <Bar dataKey="count" name="Logins" radius={[4,4,0,0]}>
                {stats.hourly_activity.map((h,i)=>(
                  <Cell key={i} fill={(h.hour>=0&&h.hour<=6)?"#ef4444bb":"#00d2c8bb"}/>
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div style={{...mono,fontSize:8,color:"var(--muted)",marginTop:6}}>
            🔴 off-hours (0–6h) &nbsp; 🟢 business hours
          </div>
        </div>

        <div className="panel" style={{padding:"20px 20px"}}>
          <SLabel text="Top Threat Origins"/>
          {stats.top_flagged_countries.length>0 ? (
            <div style={{display:"flex",flexDirection:"column",gap:10}}>
              {stats.top_flagged_countries.slice(0,5).map((c,i)=>{
                const max=stats.top_flagged_countries[0].count||1;
                const isHR=HIGH_RISK.has(c.country);
                return (
                  <div key={c.country}>
                    <div style={{display:"flex",justifyContent:"space-between",marginBottom:5}}>
                      <div style={{display:"flex",gap:7,alignItems:"center"}}>
                        <span style={{...mono,fontSize:9,color:"var(--muted)"}}>#{i+1}</span>
                        <span style={{fontSize:12,fontWeight:700,color:"var(--text)"}}>{c.country}</span>
                        {isHR&&<span style={{fontSize:8,color:"#ef4444",background:"rgba(239,68,68,0.12)",
                          padding:"1px 6px",borderRadius:4,...mono,fontWeight:700}}>HIGH RISK</span>}
                      </div>
                      <span style={{...mono,fontSize:11,fontWeight:700,color:"#ef4444"}}>{c.count}</span>
                    </div>
                    <div style={{background:"var(--dim)",borderRadius:3,height:5,overflow:"hidden"}}>
                      <div style={{width:`${(c.count/max)*100}%`,height:"100%",borderRadius:3,
                        background:"linear-gradient(90deg,#f59e0b,#ef4444)",
                        transition:"width 0.6s ease"}}/>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{color:"var(--muted)",fontSize:12,paddingTop:36,textAlign:"center"}}>No data yet</div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// PREDICT PANEL
// ─────────────────────────────────────────────────────────────────────────────
function PredictPanel({ onResult }) {
  const [form, setForm] = useState({
    username:"user_demo", ip_address:"185.220.101.45", country:"RU", device:"Chrome/Windows",
    hour_of_day:3, day_of_week:1, failed_attempts:8, country_risk:4.5,
    is_new_device:1, is_new_ip:1, ip_reputation:0.85, session_duration_prev:30,
    login_frequency_deviation:7.2, time_since_last_login_hours:0.1, vpn_proxy:1,
  });
  const [result, setResult]   = useState(null);
  const [loading, setLoading] = useState(false);
  const set = (k,v) => setForm(f=>({...f,[k]:v}));

  const PRESETS = [
    {l:"🔴 Brute Force",    c:C.danger, v:{hour_of_day:3,  failed_attempts:12, country_risk:4.5, is_new_device:1, is_new_ip:1, ip_reputation:0.9,  vpn_proxy:1, login_frequency_deviation:9,   time_since_last_login_hours:0.05, country:"RU"}},
    {l:"🟢 Normal",         c:C.safe,   v:{hour_of_day:14, failed_attempts:0,  country_risk:1,   is_new_device:0, is_new_ip:0, ip_reputation:0.05, vpn_proxy:0, login_frequency_deviation:0.3, time_since_last_login_hours:24,   country:"US"}},
    {l:"🟡 Suspicious",     c:C.warn,   v:{hour_of_day:1,  failed_attempts:2,  country_risk:3,   is_new_device:1, is_new_ip:1, ip_reputation:0.5,  vpn_proxy:1, login_frequency_deviation:4,   time_since_last_login_hours:300,  country:"NG"}},
    {l:"🟠 Cred. Stuffing", c:C.orange, v:{hour_of_day:4,  failed_attempts:1,  country_risk:4,   is_new_device:1, is_new_ip:1, ip_reputation:0.75, vpn_proxy:1, login_frequency_deviation:11,  time_since_last_login_hours:0.1,  country:"CN"}},
  ];

  const predict = async () => {
    setLoading(true);
    try {
      const r=await fetch(`${API}/predict`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(form)});
      setResult(await r.json()); onResult?.();
    } catch { alert("Backend offline — run: python app.py"); }
    setLoading(false);
  };

  const F=({label,k,type="number",step=1})=>(
    <div style={{display:"flex",flexDirection:"column",gap:5}}>
      <label style={{...mono,fontSize:9,color:C.muted,letterSpacing:2,textTransform:"uppercase"}}>{label}</label>
      <input type={type} step={step} value={form[k]}
        onChange={e=>set(k,type==="number"?parseFloat(e.target.value):e.target.value)}
        style={{background:C.surface,border:`1px solid ${C.border}`,color:C.text,borderRadius:6,padding:"8px 10px",fontSize:12,...mono,width:"100%"}}/>
    </div>
  );
  const color=result?riskColor(result.prediction):C.teal;
  return (
    <div className="fade-up" style={{display:"flex",flexDirection:"column",gap:16}}>
      <div className="predict-grid" style={{display:"grid",gridTemplateColumns:"1fr 280px",gap:16}}>
        <div className="panel" style={{padding:22}}>
          <SLabel text="Submit Login Event"/>
          <div style={{display:"flex",gap:8,marginBottom:16,flexWrap:"wrap"}}>
            {PRESETS.map(p=>(
              <button key={p.l} onClick={()=>setForm(f=>({...f,...p.v}))} className="btn"
                style={{background:p.c+"15",border:`1px solid ${p.c}40`,color:p.c,padding:"5px 12px",fontSize:11}}>{p.l}</button>
            ))}
          </div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:12,marginBottom:14}}>
            <F label="Username"        k="username"                    type="text"/>
            <F label="IP Address"      k="ip_address"                  type="text"/>
            <F label="Country"         k="country"                     type="text"/>
            <F label="Device"          k="device"                      type="text"/>
            <F label="Hour (0-23)"     k="hour_of_day"/>
            <F label="Day of Week"     k="day_of_week"/>
            <F label="Failed Attempts" k="failed_attempts"/>
            <F label="Country Risk"    k="country_risk"                step={0.1}/>
            <F label="IP Reputation"   k="ip_reputation"               step={0.01}/>
            <F label="Freq Deviation"  k="login_frequency_deviation"   step={0.1}/>
            <F label="Hrs Since Login" k="time_since_last_login_hours"  step={0.1}/>
            <F label="Session Dur."    k="session_duration_prev"/>
          </div>
          <div style={{display:"flex",gap:10,marginBottom:20,flexWrap:"wrap"}}>
            {[["New Device","is_new_device"],["New IP","is_new_ip"],["VPN/Proxy","vpn_proxy"]].map(([l,k])=>(
              <div key={k} onClick={()=>set(k,form[k]?0:1)}
                style={{display:"flex",alignItems:"center",gap:8,cursor:"pointer",padding:"8px 14px",borderRadius:7,userSelect:"none",transition:"all 0.18s",background:form[k]?C.teal+"18":C.surface,border:`1px solid ${form[k]?C.teal+"60":C.border}`,color:form[k]?C.teal:C.muted,fontSize:12,fontWeight:600}}>
                <div style={{width:13,height:13,borderRadius:3,background:form[k]?C.teal:"transparent",border:`2px solid ${form[k]?C.teal:C.muted}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:8,color:C.bg}}>{form[k]?"✓":""}</div>
                {l}
              </div>
            ))}
          </div>
          <button onClick={predict} disabled={loading} className="btn"
            style={{background:loading?C.dim:`linear-gradient(135deg,${C.teal},#008fa0)`,color:loading?C.muted:"#001a1a",padding:"11px 30px",fontSize:13,fontWeight:700,letterSpacing:1}}>
            {loading?"ANALYZING···":"▶ RUN PREDICTION"}
          </button>
        </div>
        <div className="panel" style={{padding:22,display:"flex",flexDirection:"column",gap:14,alignItems:"center"}}>
          <SLabel text="ML Verdict"/>
          {result?(
            <div className="fade-up" style={{width:"100%",display:"flex",flexDirection:"column",gap:14,alignItems:"center"}}>
              <div style={{position:"relative",width:120,height:120}}>
                <svg width={120} height={120} style={{transform:"rotate(-90deg)"}}>
                  <circle cx={60} cy={60} r={50} fill="none" stroke={C.dim} strokeWidth={6}/>
                  <circle cx={60} cy={60} r={50} fill="none" stroke={color} strokeWidth={6}
                    strokeDasharray={314} strokeDashoffset={314*(1-result.risk_score)} strokeLinecap="round"
                    style={{filter:`drop-shadow(0 0 8px ${color})`,transition:"all 0.6s ease"}}/>
                </svg>
                <div style={{position:"absolute",inset:0,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
                  <span style={{...mono,fontSize:26,fontWeight:700,color,lineHeight:1}}>{(result.risk_score*100).toFixed(0)}</span>
                  <span style={{...mono,fontSize:9,color:C.muted}}>RISK %</span>
                </div>
              </div>
              <Badge label={result.prediction}/>
              <div style={{width:"100%",display:"flex",flexDirection:"column",gap:8}}>
                {[["Attack",result.attack_type,C.warn],["Confidence",fmtPct(result.model_confidence),C.violet],["Risk Score",fmtPct(result.risk_score),color]].map(([k,v,c])=>(
                  <div key={k} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"9px 12px",borderRadius:7,background:C.surface,border:`1px solid ${C.border}`}}>
                    <span style={{fontSize:11,color:C.muted}}>{k}</span>
                    <span style={{...mono,fontSize:12,fontWeight:700,color:c}}>{v}</span>
                  </div>
                ))}
              </div>
            </div>
          ):(
            <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:10,color:C.muted}}>
              <div style={{fontSize:44,opacity:0.1}}>◎</div>
              <div style={{fontSize:12,textAlign:"center",lineHeight:1.8}}>Run a prediction<br/>to see the verdict</div>
            </div>
          )}
        </div>
      </div>
      {result&&<ShapChart explanation={result.explanation}/>}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LOGIN TIMELINE (sidebar)
// ─────────────────────────────────────────────────────────────────────────────
function LoginTimeline({ events }) {
  const [expanded,setExpanded]=useState(false);
  const byUser={};
  events.slice(0,120).forEach(e=>{
    if(!byUser[e.username])byUser[e.username]=[];
    if(byUser[e.username].length<3)byUser[e.username].push(e);
  });
  const users=Object.entries(byUser).slice(0,expanded?12:5);
  return (
    <div style={{padding:"14px 16px",borderTop:`1px solid ${C.border}`}}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
        <span style={{...mono,fontSize:8,color:C.muted,letterSpacing:3,textTransform:"uppercase"}}>Login Timeline</span>
        <button onClick={()=>setExpanded(x=>!x)} style={{background:"transparent",border:"none",color:C.teal,fontSize:9,cursor:"pointer",...mono}}>
          {expanded?"▲ less":"▼ more"}
        </button>
      </div>
      <div style={{maxHeight:expanded?340:200,overflowY:"auto"}}>
        {!users.length&&<div style={{fontSize:10,color:C.muted,textAlign:"center",padding:"12px 0"}}>No events yet</div>}
        {users.map(([username,evts])=>(
          <div key={username} style={{marginBottom:12}}>
            <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:5}}>
              <div style={{width:22,height:22,borderRadius:6,background:`linear-gradient(135deg,${C.teal}30,${C.violet}20)`,border:`1px solid ${C.teal}40`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:9,color:C.teal,fontWeight:700,flexShrink:0}}>
                {username.slice(-2).toUpperCase()}
              </div>
              <span style={{fontSize:10,fontWeight:700,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{username}</span>
            </div>
            {evts.map((e,i)=>{
              const c=riskColor(e.prediction);
              return (
                <div key={e.id} className="timeline-item">
                  <div className="timeline-dot" style={{background:c+"30",borderColor:c}}/>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                    <div><span style={{...mono,fontSize:8,color:C.muted}}>{fmtTime(e.timestamp)}</span><span style={{...mono,fontSize:8,color:C.muted,marginLeft:4}}>· {e.country}</span></div>
                    <span style={{...mono,fontSize:8,fontWeight:700,color:c}}>{(e.risk_score*100).toFixed(0)}%</span>
                  </div>
                  {e.attack_type!=="None"&&<span style={{fontSize:8,color:C.warn,marginTop:1,display:"block"}}>⚠ {e.attack_type}</span>}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}


// ─────────────────────────────────────────────────────────────────────────────
// ANALYTICS PAGE — advanced visualizations
// ─────────────────────────────────────────────────────────────────────────────
function AnalyticsPage({ events, stats }) {
  const riskBuckets = useMemo(()=>{
    const b = { "0-20":0, "20-40":0, "40-60":0, "60-80":0, "80-100":0 };
    events.forEach(e=>{
      const p = e.risk_score*100;
      if(p<20) b["0-20"]++;
      else if(p<40) b["20-40"]++;
      else if(p<60) b["40-60"]++;
      else if(p<80) b["60-80"]++;
      else b["80-100"]++;
    });
    return Object.entries(b).map(([range,count])=>({range,count}));
  },[events]);

  const attackOverTime = useMemo(()=>{
    const map={};
    events.slice(0,60).forEach(e=>{
      const h=e.timestamp?.slice(11,13)||"00";
      const key=`${h}:00`;
      if(!map[key]) map[key]={time:key,brute:0,stuffing:0,takeover:0,anomalous:0,safe:0};
      if(e.attack_type==="Brute Force") map[key].brute++;
      else if(e.attack_type==="Credential Stuffing") map[key].stuffing++;
      else if(e.attack_type==="Account Takeover") map[key].takeover++;
      else if(e.attack_type==="Anomalous Login") map[key].anomalous++;
      else map[key].safe++;
    });
    return Object.values(map).slice(-12);
  },[events]);

  const vpnStats = useMemo(()=>{
    const vpn=events.filter(e=>e.vpn_proxy===1).length;
    const noVpn=events.length-vpn;
    return [{name:"VPN/Proxy",value:vpn,color:C.violet},{name:"Direct",value:noVpn,color:C.teal}];
  },[events]);

  const deviceStats = useMemo(()=>{
    const d={};
    events.forEach(e=>{ if(e.device){ const k=e.device.split("/")[0]; d[k]=(d[k]||0)+1; }});
    return Object.entries(d).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,value],i)=>({name,value,color:[C.teal,C.violet,C.warn,C.orange,C.safe][i]}));
  },[events]);

  const failedDist = useMemo(()=>{
    const b={"0":0,"1-3":0,"4-7":0,"8-15":0,"16+":0};
    events.forEach(e=>{
      const f=e.failed_attempts||0;
      if(f===0) b["0"]++;
      else if(f<=3) b["1-3"]++;
      else if(f<=7) b["4-7"]++;
      else if(f<=15) b["8-15"]++;
      else b["16+"]++;
    });
    return Object.entries(b).map(([range,count],i)=>({range,count,fill:[C.safe,C.teal,C.warn,C.orange,C.danger][i]}));
  },[events]);

  const topUsers = useMemo(()=>{
    const u={};
    events.forEach(e=>{
      if(!u[e.username]) u[e.username]={user:e.username,blocked:0,suspicious:0,total:0,maxRisk:0};
      u[e.username].total++;
      if(e.prediction==="BLOCKED") u[e.username].blocked++;
      if(e.prediction==="SUSPICIOUS") u[e.username].suspicious++;
      if(e.risk_score>u[e.username].maxRisk) u[e.username].maxRisk=e.risk_score;
    });
    return Object.values(u).sort((a,b)=>(b.blocked*3+b.suspicious)-(a.blocked*3+a.suspicious)).slice(0,6);
  },[events]);

  if(!events.length) return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:360,gap:14}}>
      <div style={{fontSize:40,opacity:0.1}}>📊</div>
      <div style={{fontSize:14,fontWeight:600,color:C.muted}}>No data yet — simulate events to populate analytics</div>
    </div>
  );

  const COLORS=[C.danger,C.warn,C.violet,C.teal,C.orange,C.safe];

  return (
    <div className="fade-up" style={{display:"flex",flexDirection:"column",gap:16}}>

      {/* ── Row 1: risk distribution + attack over time ── */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 2fr",gap:14}}>

        {/* Risk Distribution Histogram */}
        <div className="analytics-card">
          <SLabel text="Risk Score Distribution"/>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={riskBuckets} barSize={28}>
              <CartesianGrid strokeDasharray="3 3" stroke={C.dim} vertical={false}/>
              <XAxis dataKey="range" stroke={C.dim} tick={{fontSize:9,fill:C.muted}}/>
              <YAxis stroke={C.dim} tick={{fontSize:9,fill:C.muted}}/>
              <Tooltip content={<ChartTip/>}/>
              <Bar dataKey="count" name="Events" radius={[5,5,0,0]}>
                {riskBuckets.map((b,i)=>(
                  <Cell key={i} fill={
                    i===0?C.safe:i===1?C.teal:i===2?C.warn:i===3?C.orange:C.danger
                  }/>
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Attack Types Over Time */}
        <div className="analytics-card">
          <SLabel text="Attack Pattern Timeline — Stacked"/>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={attackOverTime} barSize={18}>
              <CartesianGrid strokeDasharray="3 3" stroke={C.dim} vertical={false}/>
              <XAxis dataKey="time" stroke={C.dim} tick={{fontSize:9,fill:C.muted}}/>
              <YAxis stroke={C.dim} tick={{fontSize:9,fill:C.muted}}/>
              <Tooltip content={<ChartTip/>}/>
              <Legend wrapperStyle={{fontSize:9,color:C.muted}}/>
              <Bar dataKey="brute"     name="Brute Force"         stackId="a" fill={C.danger}  radius={[0,0,0,0]}/>
              <Bar dataKey="stuffing"  name="Cred. Stuffing"      stackId="a" fill={C.orange}/>
              <Bar dataKey="takeover"  name="Account Takeover"    stackId="a" fill={C.violet}/>
              <Bar dataKey="anomalous" name="Anomalous"           stackId="a" fill={C.warn}/>
              <Bar dataKey="safe"      name="Safe"                stackId="a" fill={C.teal+"80"} radius={[4,4,0,0]}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Row 2: VPN pie + device pie + failed attempts ── */}
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:14}}>

        {/* VPN breakdown */}
        <div className="analytics-card">
          <SLabel text="VPN / Proxy Usage"/>
          <ResponsiveContainer width="100%" height={160}>
            <PieChart>
              <Pie data={vpnStats} dataKey="value" cx="50%" cy="50%" innerRadius={45} outerRadius={68} paddingAngle={6} strokeWidth={0}>
                {vpnStats.map((e,i)=><Cell key={i} fill={e.color}/>)}
              </Pie>
              <Tooltip content={<ChartTip/>}/>
            </PieChart>
          </ResponsiveContainer>
          <div style={{display:"flex",gap:12,justifyContent:"center",marginTop:6}}>
            {vpnStats.map(e=>(
              <span key={e.name} style={{display:"flex",alignItems:"center",gap:5,fontSize:10,color:C.muted}}>
                <span style={{width:9,height:9,borderRadius:2,background:e.color,display:"inline-block"}}/>
                {e.name} <b style={{color:C.text}}>{e.value}</b>
              </span>
            ))}
          </div>
        </div>

        {/* Device breakdown */}
        <div className="analytics-card">
          <SLabel text="Login Device Breakdown"/>
          <div style={{display:"flex",flexDirection:"column",gap:9,marginTop:4}}>
            {deviceStats.map((d,i)=>{
              const max=deviceStats[0]?.value||1;
              return (
                <div key={d.name}>
                  <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                    <span style={{fontSize:10,color:C.muted}}>{d.name}</span>
                    <span style={{...mono,fontSize:10,fontWeight:700,color:d.color}}>{d.value}</span>
                  </div>
                  <div style={{background:C.dim,borderRadius:3,height:6,overflow:"hidden"}}>
                    <div style={{width:`${(d.value/max)*100}%`,height:"100%",borderRadius:3,
                      background:`linear-gradient(90deg,${d.color}80,${d.color})`,transition:"width 0.6s ease"}}/>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Failed attempts */}
        <div className="analytics-card">
          <SLabel text="Failed Attempts Distribution"/>
          <ResponsiveContainer width="100%" height={160}>
            <BarChart data={failedDist} barSize={28}>
              <CartesianGrid strokeDasharray="3 3" stroke={C.dim} vertical={false}/>
              <XAxis dataKey="range" stroke={C.dim} tick={{fontSize:9,fill:C.muted}}/>
              <YAxis stroke={C.dim} tick={{fontSize:9,fill:C.muted}}/>
              <Tooltip content={<ChartTip/>}/>
              <Bar dataKey="count" name="Events" radius={[4,4,0,0]}>
                {failedDist.map((b,i)=><Cell key={i} fill={b.fill}/>)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ── Row 3: top risky users table ── */}
      <div className="analytics-card">
        <SLabel text="Top Risk Users — Behavioural Threat Score" extra={
          <span style={{...mono,fontSize:8,color:C.muted}}>blocked×3 + suspicious×1</span>
        }/>
        <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10}}>
          {topUsers.map((u,i)=>{
            const score=u.blocked*3+u.suspicious;
            const maxScore=topUsers[0]?topUsers[0].blocked*3+topUsers[0].suspicious:1;
            const tc=u.blocked>2?C.danger:u.blocked>0?C.warn:C.teal;
            return (
              <div key={u.user} style={{
                background:C.bg,borderRadius:10,padding:"13px 14px",
                border:`1px solid ${tc}30`,
              }}>
                <div style={{display:"flex",alignItems:"center",gap:9,marginBottom:8}}>
                  <div style={{
                    width:32,height:32,borderRadius:8,
                    background:`linear-gradient(135deg,${tc}20,${tc}08)`,
                    border:`1px solid ${tc}40`,
                    display:"flex",alignItems:"center",justifyContent:"center",
                    ...mono,fontSize:10,color:tc,fontWeight:700,flexShrink:0,
                  }}>{i+1}</div>
                  <div style={{overflow:"hidden"}}>
                    <div style={{fontSize:11,fontWeight:700,color:C.text,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{u.user}</div>
                    <div style={{fontSize:9,color:C.muted}}>{u.total} total events</div>
                  </div>
                </div>
                <div style={{display:"flex",gap:6,marginBottom:8}}>
                  <span style={{...mono,fontSize:9,background:C.danger+"18",color:C.danger,padding:"2px 7px",borderRadius:4}}>✕ {u.blocked}</span>
                  <span style={{...mono,fontSize:9,background:C.warn+"18",color:C.warn,padding:"2px 7px",borderRadius:4}}>? {u.suspicious}</span>
                  <span style={{...mono,fontSize:9,background:C.dim,color:C.muted,padding:"2px 7px",borderRadius:4}}>{(u.maxRisk*100).toFixed(0)}%</span>
                </div>
                <div style={{background:C.dim,borderRadius:3,height:4,overflow:"hidden"}}>
                  <div style={{width:`${(score/maxScore)*100}%`,height:"100%",borderRadius:3,
                    background:`linear-gradient(90deg,${tc}80,${tc})`}}/>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Row 4: area chart risk over time full width ── */}
      {stats?.risk_trend?.length > 0 && (
        <div className="analytics-card">
          <SLabel text="Risk Score Trend — Full Timeline"/>
          <ResponsiveContainer width="100%" height={160}>
            <AreaChart data={stats.risk_trend}>
              <defs>
                <linearGradient id="rg2" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={C.teal} stopOpacity={0.35}/>
                  <stop offset="95%" stopColor={C.teal} stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={C.dim}/>
              <XAxis dataKey="time" stroke={C.dim} tick={{fontSize:8,fill:C.muted}} tickFormatter={t=>t.slice(-5)}/>
              <YAxis stroke={C.dim} tick={{fontSize:8,fill:C.muted}} domain={[0,1]} tickFormatter={v=>(v*100).toFixed(0)+"%"}/>
              <Tooltip content={<ChartTip/>}/>
              <Area type="monotone" dataKey="score" name="Risk" stroke={C.teal} strokeWidth={2} fill="url(#rg2)" dot={false}/>
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* ── Row 5: Activity Heatmap ── */}
      <ActivityHeatmap events={events}/>

      {/* ── Row 6: MITRE ATT&CK Coverage ── */}
      <div className="analytics-card">
        <SLabel text="MITRE ATT\&CK Coverage — Detected Techniques"/>
        <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:10}}>
          {Object.entries(MITRE).map(([attackType,tech])=>{
            const count = events.filter(e=>e.attack_type===attackType).length;
            const pct   = events.length ? Math.round(count/events.length*100) : 0;
            const meta  = ATTACK_META[attackType];
            return (
              <div key={attackType} style={{background:C.bg,borderRadius:10,padding:"14px 16px",
                border:`1px solid ${count>0?meta?.color+"40":C.border}`}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:8}}>
                  <span className="mitre-badge">{tech.id}</span>
                  <span style={{...mono,fontSize:9,color:C.dim}}>{tech.tactic}</span>
                </div>
                <div style={{fontSize:11,fontWeight:700,color:count>0?meta?.color:C.muted,marginBottom:4}}>
                  {meta?.icon} {attackType}
                </div>
                <div style={{fontSize:10,color:C.muted,marginBottom:8}}>{tech.name}</div>
                <div style={{background:C.dim,borderRadius:3,height:5,overflow:"hidden",marginBottom:5}}>
                  <div style={{width:`${pct}%`,height:"100%",borderRadius:3,
                    background:count>0?`linear-gradient(90deg,${meta?.color}80,${meta?.color})`:"transparent",
                    transition:"width 0.6s ease"}}/>
                </div>
                <div style={{display:"flex",justifyContent:"space-between"}}>
                  <span style={{...mono,fontSize:9,color:count>0?meta?.color:C.dim}}>{count} events</span>
                  <span style={{...mono,fontSize:9,color:C.muted}}>{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TRIAGE PANEL — Analyst Alert Queue (Splunk Notable Events style)
// ─────────────────────────────────────────────────────────────────────────────
function TriagePanel({ events, triageState, onTriage, onPivot }) {
  const [statusFilter, setStatusFilter] = useState("new");
  const [sevFilter,    setSevFilter]    = useState("ALL");
  const [noteId,       setNoteId]       = useState(null);
  const [noteText,     setNoteText]     = useState("");
  const [search,       setSearch]       = useState("");
  const [selectedIds,  setSelectedIds]  = useState(new Set());

  // Only BLOCKED + SUSPICIOUS events go to triage
  const alerts = useMemo(()=> events.filter(e=>e.prediction!=="SAFE"), [events]);

  const getStatus  = id => triageState[id]?.status  || "new";
  const getNote    = id => triageState[id]?.note     || "";
  const getAck     = id => triageState[id]?.ackedBy  || "";
  const getAckTime = id => triageState[id]?.ackedAt  || "";

  const filtered = useMemo(()=>{
    let list = alerts.filter(e=> statusFilter==="all" ? true : getStatus(e.id)===statusFilter);
    if (sevFilter !== "ALL") list = list.filter(e=> severityOf(e.risk_score,e.prediction).label===sevFilter);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(e=>(e.username||"").toLowerCase().includes(q)||(e.ip_address||"").includes(q)||(e.country||"").toLowerCase().includes(q)||(e.attack_type||"").toLowerCase().includes(q));
    }
    return list.sort((a,b)=>b.risk_score-a.risk_score);
  },[alerts,statusFilter,sevFilter,search,triageState]);

  const counts = useMemo(()=>({
    new:        alerts.filter(e=>getStatus(e.id)==="new").length,
    ack:        alerts.filter(e=>getStatus(e.id)==="ack").length,
    escalated:  alerts.filter(e=>getStatus(e.id)==="escalated").length,
    dismissed:  alerts.filter(e=>getStatus(e.id)==="dismissed").length,
    critical:   alerts.filter(e=>severityOf(e.risk_score,e.prediction).label==="CRITICAL").length,
  }),[alerts,triageState]);

  const bulkAck = () => {
    selectedIds.forEach(id=> onTriage(id,"ack","Bulk acknowledged"));
    setSelectedIds(new Set());
  };

  const toggleSelect = id => {
    setSelectedIds(prev=>{
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  const STATUS_COLORS = {
    new:"#ef4444", ack:"#22c55e", escalated:"#f59e0b", dismissed:"#4e6a8a"
  };

  const ageStr = ts => {
    if(!ts) return "—";
    const secs = Math.floor((Date.now()-new Date(ts+"Z").getTime())/1000);
    if(secs<60)  return `${secs}s ago`;
    if(secs<3600) return `${Math.floor(secs/60)}m ago`;
    return `${Math.floor(secs/3600)}h ago`;
  };

  if(!events.length) return (
    <div style={{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",height:360,gap:14}}>
      <div style={{fontSize:36,opacity:0.1}}>🎯</div>
      <div style={{fontSize:14,fontWeight:600,color:C.muted}}>No alerts — simulate events to populate the triage queue</div>
    </div>
  );

  return (
    <div className="fade-up" style={{display:"flex",flexDirection:"column",gap:14}}>

      {/* ── Summary KPI strip ── */}
      <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:10}}>
        {[
          {label:"Open Alerts",   val:counts.new,       col:"#ef4444"},
          {label:"Critical",      val:counts.critical,  col:"#ff0040"},
          {label:"Acknowledged",  val:counts.ack,       col:"#22c55e"},
          {label:"Escalated",     val:counts.escalated, col:"#f59e0b"},
          {label:"Dismissed",     val:counts.dismissed, col:"#4e6a8a"},
        ].map(({label,val,col})=>(
          <div key={label} className="kpi-card" style={{padding:"12px 16px"}}>
            <div style={{position:"absolute",top:0,left:0,right:0,height:2,background:`linear-gradient(90deg,transparent,${col}cc,transparent)`}}/>
            <div style={{...mono,fontSize:8,color:C.muted,letterSpacing:2,marginBottom:4}}>{label}</div>
            <div style={{...mono,fontSize:26,fontWeight:700,color:col,lineHeight:1}}>{val}</div>
          </div>
        ))}
      </div>

      {/* ── Controls ── */}
      <div className="panel" style={{padding:"14px 18px",display:"flex",gap:10,alignItems:"center",flexWrap:"wrap"}}>
        {/* Status tabs */}
        <div style={{display:"flex",gap:4}}>
          {[["new","🔴 New"],["ack","✓ Acked"],["escalated","⬆ Escalated"],["dismissed","✗ Dismissed"],["all","◈ All"]].map(([s,l])=>(
            <button key={s} onClick={()=>setStatusFilter(s)} className="btn"
              style={{padding:"5px 12px",fontSize:9,...mono,
                background:statusFilter===s?`${STATUS_COLORS[s]||C.teal}20`:"transparent",
                color:statusFilter===s?STATUS_COLORS[s]||C.teal:C.muted,
                border:`1px solid ${statusFilter===s?STATUS_COLORS[s]||C.teal:C.border}`}}>
              {l}{s!=="all"&&counts[s]>0&&<span style={{marginLeft:5,background:"rgba(255,255,255,0.1)",padding:"0 5px",borderRadius:8}}>{counts[s]}</span>}
            </button>
          ))}
        </div>

        <div style={{width:1,height:20,background:C.border}}/>

        {/* Severity filter */}
        {["ALL","CRITICAL","HIGH","MEDIUM"].map(sv=>(
          <button key={sv} onClick={()=>setSevFilter(sv)} className="btn"
            style={{padding:"4px 10px",fontSize:9,...mono,
              background:sevFilter===sv?"rgba(139,92,246,0.2)":"transparent",
              color:sevFilter===sv?C.violet:C.muted,
              border:`1px solid ${sevFilter===sv?"rgba(139,92,246,0.5)":C.border}`}}>
            {sv}
          </button>
        ))}

        {/* Search */}
        <input value={search} onChange={e=>setSearch(e.target.value)}
          placeholder="🔍 Search user, IP, country, attack…"
          style={{flex:1,minWidth:200,background:"rgba(0,0,0,0.4)",border:`1px solid ${C.border}`,borderRadius:8,
            padding:"6px 14px",color:C.text,...mono,fontSize:10}}/>

        {/* Bulk ack */}
        {selectedIds.size>0&&(
          <button onClick={bulkAck} className="btn"
            style={{background:"rgba(34,197,94,0.2)",color:C.safe,border:`1px solid ${C.safe}50`,padding:"5px 14px",fontSize:10}}>
            ✓ Ack {selectedIds.size} selected
          </button>
        )}

        {/* Export */}
        <button onClick={()=>exportCSV(filtered,"triage_alerts.csv")} className="btn"
          style={{background:"rgba(0,210,200,0.1)",color:C.teal,border:`1px solid ${C.teal}40`,padding:"5px 12px",fontSize:10}}>
          ⬇ Export CSV
        </button>

        <span style={{...mono,fontSize:9,color:C.muted,marginLeft:"auto"}}>
          {filtered.length} alert{filtered.length!==1?"s":""}
        </span>
      </div>

      {/* ── Alert Table ── */}
      <div className="panel" style={{overflow:"hidden"}}>
        <table style={{width:"100%",borderCollapse:"collapse"}}>
          <thead>
            <tr style={{background:"#080e1c",borderBottom:`1px solid ${C.border}`}}>
              <th style={{width:32,padding:"9px 10px 9px 14px"}}>
                <input type="checkbox" onChange={e=>{
                  if(e.target.checked) setSelectedIds(new Set(filtered.map(r=>r.id)));
                  else setSelectedIds(new Set());
                }} style={{cursor:"pointer",accentColor:C.teal}}/>
              </th>
              {["Severity","User","IP","Country","Attack","MITRE","Risk","Age","Status","Actions"].map(h=>(
                <th key={h} style={{padding:"9px 10px",color:C.muted,textAlign:"left",...mono,fontSize:8,letterSpacing:2,textTransform:"uppercase",fontWeight:600}}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((e,i)=>{
              const sev    = severityOf(e.risk_score, e.prediction);
              const status = getStatus(e.id);
              const mitre  = MITRE[e.attack_type];
              const rc     = riskColor(e.prediction);
              const isExp  = noteId===e.id;
              const isSel  = selectedIds.has(e.id);
              return (
                <>
                  <tr key={e.id} className="triage-row"
                    style={{background:isSel?"rgba(0,210,200,0.06)":i%2===0?"transparent":"rgba(255,255,255,0.01)"}}>
                    <td style={{padding:"10px 10px 10px 14px"}}>
                      <input type="checkbox" checked={isSel} onChange={()=>toggleSelect(e.id)}
                        style={{cursor:"pointer",accentColor:C.teal}}/>
                    </td>
                    {/* Severity */}
                    <td style={{padding:"10px 10px"}}>
                      <span className="triage-badge" style={{color:sev.color,background:sev.bg,borderColor:sev.color+"50"}}>
                        {sev.label}
                      </span>
                    </td>
                    {/* User — click to pivot */}
                    <td style={{padding:"10px 10px"}}>
                      <span onClick={()=>onPivot&&onPivot("user",e.username)}
                        style={{fontSize:12,fontWeight:700,cursor:"pointer",color:C.text,
                          borderBottom:`1px dashed ${C.teal}50`}}
                        title="Click to pivot — show all events from this user">
                        {e.username}
                      </span>
                    </td>
                    {/* IP — click to pivot */}
                    <td style={{padding:"10px 10px"}}>
                      <span onClick={()=>onPivot&&onPivot("ip",e.ip_address)}
                        style={{...mono,fontSize:9,color:C.muted,cursor:"pointer",
                          borderBottom:`1px dashed ${C.teal}30`}}
                        title="Click to pivot — show all events from this IP">
                        {e.ip_address}
                      </span>
                    </td>
                    {/* Country */}
                    <td style={{padding:"10px 10px"}}>
                      <span style={{...mono,fontSize:10,background:C.dim,padding:"2px 7px",borderRadius:3,
                        color:HIGH_RISK.has(e.country)?C.danger:C.muted}}>
                        {e.country}{HIGH_RISK.has(e.country)?" ⚠":""}
                      </span>
                    </td>
                    {/* Attack */}
                    <td style={{padding:"10px 10px"}}>
                      {ATTACK_META[e.attack_type]
                        ?<span style={{fontSize:9,fontWeight:700,color:ATTACK_META[e.attack_type].color,
                            background:ATTACK_META[e.attack_type].color+"15",padding:"2px 8px",borderRadius:3}}>
                            {ATTACK_META[e.attack_type].icon} {e.attack_type}
                          </span>
                        :<span style={{color:C.muted,fontSize:9}}>—</span>}
                    </td>
                    {/* MITRE */}
                    <td style={{padding:"10px 10px"}}>
                      {mitre
                        ?<span className="mitre-badge" title={`${mitre.tactic}: ${mitre.name}`}>
                            {mitre.id}
                          </span>
                        :<span style={{color:C.dim,fontSize:9}}>—</span>}
                    </td>
                    {/* Risk */}
                    <td style={{padding:"10px 10px"}}>
                      <div style={{display:"flex",alignItems:"center",gap:6}}>
                        <div style={{height:3,width:48,background:C.dim,borderRadius:2,overflow:"hidden"}}>
                          <div style={{width:`${e.risk_score*100}%`,height:"100%",background:`linear-gradient(90deg,${rc}80,${rc})`,borderRadius:2}}/>
                        </div>
                        <span style={{...mono,fontSize:9,color:rc,fontWeight:700}}>{(e.risk_score*100).toFixed(0)}%</span>
                      </div>
                    </td>
                    {/* Age */}
                    <td style={{padding:"10px 10px",...mono,fontSize:9,color:C.muted}}>
                      {ageStr(e.timestamp)}
                    </td>
                    {/* Status */}
                    <td style={{padding:"10px 10px"}}>
                      <span className="triage-badge"
                        style={{color:STATUS_COLORS[status]||C.muted,
                          background:(STATUS_COLORS[status]||C.muted)+"18",
                          borderColor:(STATUS_COLORS[status]||C.muted)+"40"}}>
                        {status.toUpperCase()}
                      </span>
                      {getAck(e.id)&&<div style={{fontSize:7,color:C.muted,marginTop:2,...mono}}>{getAckTime(e.id)?.slice(11,19)}</div>}
                    </td>
                    {/* Actions */}
                    <td style={{padding:"10px 10px"}}>
                      <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                        {status==="new"&&<>
                          <button className="action-btn"
                            onClick={()=>onTriage(e.id,"ack","Acknowledged")}
                            style={{background:"rgba(34,197,94,0.15)",color:C.safe,border:`1px solid ${C.safe}40`}}
                            title="Acknowledge — reviewed, no action needed">✓ Ack</button>
                          <button className="action-btn"
                            onClick={()=>onTriage(e.id,"escalated","Escalated to Tier 2")}
                            style={{background:"rgba(245,158,11,0.15)",color:C.warn,border:`1px solid ${C.warn}40`}}
                            title="Escalate — requires further investigation">⬆ Esc</button>
                          <button className="action-btn"
                            onClick={()=>onTriage(e.id,"dismissed","False positive")}
                            style={{background:"rgba(78,106,138,0.15)",color:C.muted,border:`1px solid ${C.muted}40`}}
                            title="Dismiss — false positive">✗ FP</button>
                        </>}
                        {status!=="new"&&
                          <button className="action-btn"
                            onClick={()=>onTriage(e.id,"new","")}
                            style={{background:"rgba(239,68,68,0.1)",color:C.muted,border:`1px solid ${C.border}`}}
                            title="Re-open alert">↺ Reopen</button>}
                        <button className="action-btn"
                          onClick={()=>{setNoteId(isExp?null:e.id);setNoteText(getNote(e.id));}}
                          style={{background:"rgba(139,92,246,0.12)",color:C.violet,border:`1px solid rgba(139,92,246,0.3)`}}
                          title="Add analyst note">✎ Note</button>
                      </div>
                    </td>
                  </tr>
                  {/* Inline note editor */}
                  {isExp&&(
                    <tr key={`note-${e.id}`}><td colSpan={11} style={{padding:"0 14px 10px 48px",background:"rgba(0,0,0,0.3)"}}>
                      <div style={{display:"flex",gap:8,alignItems:"flex-end"}}>
                        <div style={{flex:1}}>
                          <div style={{...mono,fontSize:8,color:C.violet,letterSpacing:2,marginBottom:5}}>ANALYST NOTE</div>
                          <textarea className="note-input" rows={2} value={noteText}
                            onChange={e=>setNoteText(e.target.value)}
                            placeholder="Add investigation notes, IOCs, context…"/>
                        </div>
                        <button className="action-btn"
                          onClick={()=>{onTriage(e.id,status,noteText);setNoteId(null);}}
                          style={{background:"rgba(0,210,200,0.15)",color:C.teal,border:`1px solid ${C.teal}40`,padding:"8px 16px"}}>
                          Save Note
                        </button>
                      </div>
                      {getNote(e.id)&&<div style={{marginTop:6,fontSize:10,color:C.muted,fontStyle:"italic"}}>
                        📝 Saved: {getNote(e.id)}
                      </div>}
                    </td></tr>
                  )}
                </>
              );
            })}
          </tbody>
        </table>
        {!filtered.length&&<div style={{textAlign:"center",padding:"48px 0",color:C.muted}}>
          <div style={{fontSize:28,marginBottom:8,opacity:0.15}}>🎯</div>
          <div style={{fontSize:12}}>No alerts match this filter</div>
        </div>}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// ACTIVITY HEATMAP — Hour × Day grid (GitHub-style)
// ─────────────────────────────────────────────────────────────────────────────
function ActivityHeatmap({ events }) {
  const DAYS  = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  const HOURS = Array.from({length:24},(_,i)=>i);

  const grid = useMemo(()=>{
    const g = {};
    DAYS.forEach(d=>{ g[d]={}; HOURS.forEach(h=>{ g[d][h]={total:0,attacks:0}; }); });
    events.forEach(e=>{
      const d = DAYS[e.day_of_week] || "Mon";
      const h = e.hour_of_day ?? 0;
      if(g[d]&&g[d][h]!==undefined){
        g[d][h].total++;
        if(e.prediction!=="SAFE") g[d][h].attacks++;
      }
    });
    return g;
  },[events]);

  const maxVal = Math.max(...DAYS.flatMap(d=>HOURS.map(h=>grid[d][h].total)),1);

  const cellColor = (total,attacks) => {
    if(!total) return "#0d1524";
    const intensity = total/maxVal;
    if(attacks/total > 0.5) return `rgba(239,68,68,${0.2+intensity*0.7})`;
    if(attacks > 0)          return `rgba(245,158,11,${0.2+intensity*0.7})`;
    return                         `rgba(0,210,200,${0.15+intensity*0.75})`;
  };

  return (
    <div className="analytics-card">
      <SLabel text="Login Activity Heatmap — Hour × Day of Week" extra={
        <div style={{display:"flex",gap:10}}>
          {[[C.teal,"Safe"],[C.warn,"Mixed"],[C.danger,"Attack-heavy"]].map(([c,l])=>(
            <span key={l} style={{fontSize:9,color:C.muted,display:"flex",alignItems:"center",gap:4}}>
              <span style={{width:10,height:10,borderRadius:2,background:c,display:"inline-block",opacity:0.7}}/>{l}
            </span>
          ))}
        </div>
      }/>
      <div style={{overflowX:"auto"}}>
        <div style={{display:"grid",gridTemplateColumns:`32px repeat(24,1fr)`,gap:3,minWidth:600}}>
          {/* Hour labels */}
          <div/>
          {HOURS.map(h=>(
            <div key={h} style={{...mono,fontSize:7,color:C.dim,textAlign:"center",marginBottom:2}}>
              {h%6===0?`${h}h`:""}
            </div>
          ))}
          {/* Grid rows */}
          {DAYS.map(day=>(
            <>
              <div key={day} style={{...mono,fontSize:8,color:C.muted,display:"flex",alignItems:"center"}}>{day}</div>
              {HOURS.map(h=>{
                const {total,attacks}=grid[day][h];
                return (
                  <div key={h} className="heatmap-cell"
                    style={{
                      height:18,
                      background:cellColor(total,attacks),
                      border:"1px solid rgba(255,255,255,0.03)",
                    }}
                    title={`${day} ${h}:00 — ${total} event${total!==1?"s":""}${attacks?`, ${attacks} attacks`:""}`}
                  />
                );
              })}
            </>
          ))}
        </div>
        <div style={{marginTop:10,...mono,fontSize:8,color:C.dim}}>
          Hover any cell for details · Darker = more activity · Red = attack-heavy hours
        </div>
      </div>
    </div>
  );
}


const QUICK_QUESTIONS = [
  "What attacks are detected?",
  "How does the ML model work?",
  "What is SHAP?",
  "Explain the risk score",
  "What is credential stuffing?",
  "How to read the threat map?",
];

function AIChatbot({ events, stats }) {
  const [open,     setOpen]    = useState(false);
  const [messages, setMessages]= useState([{
    role:"assistant",
    content:"Hi! I\'m the ThreatLens AI Assistant 🛡️\n\nI can explain how the ML model works, interpret security events, analyse your current threat data, or answer any questions about the dashboard.\n\nWhat would you like to know?"
  }]);
  const [input,    setInput]   = useState("");
  const [loading,  setLoading] = useState(false);
  const bottomRef  = useRef(null);
  const inputRef   = useRef(null);

  useEffect(()=>{
    if(open) setTimeout(()=>inputRef.current?.focus(), 100);
  },[open]);

  useEffect(()=>{
    bottomRef.current?.scrollIntoView({behavior:"smooth"});
  },[messages]);

  const buildContext = () => {
    // Keep system prompt SHORT — large prompts burn token quota fast
    const s = stats;
    const summary = s
      ? `Dashboard: ${s.total} events | Safe:${s.safe} Suspicious:${s.suspicious} Blocked:${s.blocked} | Detection:${s.detection_rate}% | Top threats: ${(s.top_flagged_countries||[]).slice(0,3).map(c=>c.country).join(", ")||"none"}`
      : "No event data yet.";

    return `You are ThreatLens AI — a concise cybersecurity assistant. The system uses a Random Forest ML model with 11 behavioural features to detect 4 attack types: Brute Force, Credential Stuffing, Account Takeover, Anomalous Login. Risk 0-30%=SAFE, 30-60%=SUSPICIOUS, 60-100%=BLOCKED.\n\nCurrent state: ${summary}\n\nBe brief and direct. Max 3 sentences unless asked for detail.`;
  };

  const [cooldown, setCooldown] = useState(0);

  // Countdown ticker for the send cooldown
  useEffect(()=>{
    if (cooldown <= 0) return;
    const t = setTimeout(()=> setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async (text) => {
    const userMsg = text || input.trim();
    if (!userMsg || loading || cooldown > 0) return;
    setInput("");
    const newMessages = [...messages, {role:"user", content:userMsg}];
    setMessages(newMessages);
    setLoading(true);

    try {
      const res = await fetch(`${API}/chat`, {
        method: "POST",
        headers: { "Content-Type":"application/json" },
        body: JSON.stringify({
          system: buildContext(),
          // Only send last 6 messages — prevents history growing indefinitely
          // and burning through Gemini's token quota
          messages: newMessages.slice(-6).map(m=>({role:m.role, content:m.content})),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errMsg = data?.message || data?.error || `Server error ${res.status}`;
        setMessages(prev=>[...prev, {role:"assistant", content:`⚠️ ${errMsg}`}]);
        // shorter cooldown on rate-limit so user can retry after backend backoff
        setCooldown(res.status === 429 ? 65 : 5);
      } else {
        const reply = data?.content?.[0]?.text || "Sorry, I couldn\'t generate a response.";
        setMessages(prev=>[...prev, {role:"assistant", content:reply}]);
        setCooldown(5);   // 5-second pause between messages
      }
    } catch(err) {
      setMessages(prev=>[...prev, {role:"assistant",
        content:"⚠️ Connection error. Make sure the Flask backend is running on port 5000."}]);
      setCooldown(5);
    }
    setLoading(false);
  };

  const handleKey = e => {
    if(e.key==="Enter" && !e.shiftKey){ e.preventDefault(); send(); }
  };

  return (
    <>
      {/* Floating Action Button */}
      <button className="chat-fab" onClick={()=>setOpen(o=>!o)}
        title={open?"Close AI Assistant":"Ask ThreatLens AI"}>
        {open ? "✕" : "🤖"}
      </button>

      {/* Chat Window */}
      {open && (
        <div className="chat-window">
          {/* Header */}
          <div className="chat-header" style={{gap:10}}>
            <div style={{
              width:36,height:36,borderRadius:10,flexShrink:0,
              background:"linear-gradient(135deg,rgba(0,210,200,0.25),rgba(139,92,246,0.15))",
              border:"1px solid rgba(0,210,200,0.3)",
              display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,
            }}>🛡️</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:13,fontWeight:800,color:"#dde4f0",letterSpacing:0.3}}>
                ThreatLens <span style={{color:"#00d2c8"}}>AI</span>
              </div>
              <div style={{fontFamily:"'IBM Plex Mono',monospace",fontSize:8,color:"#4e6a8a",marginTop:1}}>
                {loading?"THINKING···":"ONLINE · Powered by Claude"}
              </div>
            </div>
            <button onClick={()=>setOpen(false)}
              style={{background:"transparent",border:"none",color:"#4e6a8a",cursor:"pointer",fontSize:16,padding:"0 2px"}}>×</button>
          </div>

          {/* Messages */}
          <div className="chat-messages">
            {messages.map((m,i)=>(
              <div key={i} className={m.role==="user"?"msg-user":"msg-bot"}>
                {m.content.split("\n").map((line,j)=>(
                  <div key={j} style={{marginBottom:line?2:0}}>{line||<br/>}</div>
                ))}
              </div>
            ))}
            {loading && (
              <div className="msg-typing">
                <div className="typing-dot"/><div className="typing-dot"/><div className="typing-dot"/>
              </div>
            )}
            <div ref={bottomRef}/>
          </div>

          {/* Quick questions */}
          {messages.length<=2 && (
            <div className="chat-quick">
              {QUICK_QUESTIONS.map(q=>(
                <button key={q} className="chat-quick-btn"
                  onClick={()=>send(q)}
                  disabled={cooldown > 0 || loading}
                  style={{opacity: cooldown > 0 ? 0.4 : 1, cursor: cooldown > 0 ? "not-allowed" : "pointer"}}
                >{q}</button>
              ))}
            </div>
          )}

          {/* Input row */}
          <div className="chat-input-row">
            <textarea
              ref={inputRef}
              className="chat-input"
              value={input}
              onChange={e=>setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder={cooldown > 0 ? `Wait ${cooldown}s before sending again…` : "Ask anything about your security data..."}
              rows={1}
              style={{lineHeight:1.5, opacity: cooldown > 0 ? 0.6 : 1}}
              disabled={cooldown > 0}
            />
            <button
              className="chat-send"
              onClick={()=>send()}
              disabled={loading || !input.trim() || cooldown > 0}
              title={cooldown > 0 ? `Cooldown: ${cooldown}s` : "Send"}
            >
              {loading ? "⏳" : cooldown > 0 ? cooldown : "➤"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SIDEBAR
// ─────────────────────────────────────────────────────────────────────────────
function Sidebar({ tab, setTab, stats, arActive, setArActive, countdown, onMobileClose, isOpen, events, openAlerts }) {
  const TABS = [
    {key:"dashboard",   icon:"◈",  label:"Dashboard",      desc:"KPIs & overview",        group:"main"},
    {key:"triage",      icon:"🎯", label:"Triage Queue",   desc:"Alert analyst workflow",  group:"main"},
    {key:"analytics",   icon:"📊", label:"Analytics",      desc:"Charts & heatmap",        group:"main"},
    {key:"map",         icon:"🌍", label:"Threat Map",     desc:"Leaflet · arc lines",     group:"intel"},
    {key:"baseline",    icon:"🧠", label:"Behaviour",      desc:"Anomaly baseline",        group:"intel"},
    {key:"fingerprint", icon:"🔍", label:"Device FP",      desc:"Fingerprint tracker",     group:"intel"},
    {key:"predict",     icon:"◎",  label:"Predict",        desc:"ML verdict + SHAP",       group:"tools"},
    {key:"events",      icon:"≡",  label:"All Events",     desc:"Query filter + export",   group:"tools"},
  ];
  return (
    <>
      <div className={`sidebar-overlay ${isOpen?"open":""}`} onClick={onMobileClose}/>
      <aside className={`sidebar sidebar-glass ${isOpen?"open":""}`} style={{
        width:230,borderRight:`1px solid rgba(0,210,200,0.1)`,
        display:"flex",flexDirection:"column",height:"100vh",
        position:"sticky",top:0,flexShrink:0,zIndex:50,overflowY:"auto",
        boxShadow:"4px 0 24px rgba(0,0,0,0.4)",
      }}>
        {/* Logo */}
        <div style={{padding:"18px 16px 14px",borderBottom:`1px solid var(--border)`,flexShrink:0,
          background:"linear-gradient(180deg,rgba(0,210,200,0.04),transparent)"}}>
          <div style={{display:"flex",alignItems:"center",gap:10}}>
            <div style={{
              width:36,height:36,borderRadius:10,flexShrink:0,
              background:"linear-gradient(135deg,rgba(0,210,200,0.3),rgba(139,92,246,0.2))",
              border:"1px solid rgba(0,210,200,0.4)",
              display:"flex",alignItems:"center",justifyContent:"center",
              fontSize:16,color:"#00d2c8",animation:"glowPulse 3s infinite",
              boxShadow:"0 0 12px rgba(0,210,200,0.2)",
            }}>⬡</div>
            <div>
              <div style={{fontSize:15,fontWeight:800,letterSpacing:1.5,
                background:"linear-gradient(135deg,#00d2c8,#8b5cf6)",
                WebkitBackgroundClip:"text",WebkitTextFillColor:"transparent"}}>
                ThreatLens
              </div>
              <div style={{...mono,fontSize:7.5,color:"var(--muted)",letterSpacing:2,marginTop:1}}>
                ML SECURITY · v8.0
              </div>
            </div>
          </div>
        </div>
        {/* Nav */}
        <nav style={{padding:"10px 10px 0",flexShrink:0}}>
          {[
            {group:"main",  label:"OVERVIEW"},
            {group:"intel", label:"INTELLIGENCE"},
            {group:"tools", lbel:"TOOLS"},
          ].map(({group,label})=>(
            <div key={group}>
              <div className="nav-section-label">{label}</div>
              {TABS.filter(t=>t.group===group).map(({key,icon,desc,label:lbl})=>(
                <button key={key} onClick={()=>{setTab(key);onMobileClose();}} className={`nav-item ${tab===key?"active":""}`}>
                  <span style={{fontSize:["map","baseline","analytics"].includes(key)?14:16,flexShrink:0,width:20,textAlign:"center"}}>{icon}</span>
                  <div style={{flex:1}}>
                    <div style={{fontSize:12.5,display:"flex",alignItems:"center",gap:6}}>
                      {lbl}
                      {key==="triage"&&openAlerts>0&&(
                        <span style={{background:"#ef4444",color:"#fff",borderRadius:10,padding:"0 6px",fontSize:9,fontWeight:800,...mono,animation:"blink 2s infinite"}}>
                          {openAlerts}
                        </span>
                      )}
                    </div>
                    <div style={{fontSize:9,color:C.dim,marginTop:1}}>{desc}</div>
                  </div>
                </button>
              ))}
            </div>
          ))}
        </nav>
        {/* Auto-reset */}
        <div style={{padding:"14px 16px",borderTop:`1px solid ${C.border}`,borderBottom:`1px solid ${C.border}`,flexShrink:0,marginTop:6}}>
          <div style={{...mono,fontSize:8,color:C.muted,letterSpacing:3,textTransform:"uppercase",marginBottom:10}}>Auto-Reset</div>
          <div style={{display:"flex",alignItems:"center",gap:12}}>
            <CountdownRing secs={countdown} total={RESET_SECS} active={arActive} onClick={()=>setArActive(a=>!a)} size={44}/>
            <div>
              <div style={{fontSize:12,fontWeight:700,color:arActive?C.teal:C.muted,marginBottom:3}}>{arActive?"Active":"Inactive"}</div>
              <div style={{fontSize:10,color:C.muted,lineHeight:1.5}}>{arActive?`Resets in ${countdown}s`:"Click ring to start"}</div>
            </div>
          </div>
          {arActive&&<div style={{marginTop:10,height:3,background:C.dim,borderRadius:2,overflow:"hidden"}}><div style={{height:"100%",borderRadius:2,width:`${(countdown/RESET_SECS)*100}%`,background:`linear-gradient(90deg,${C.teal},${C.violet})`,transition:"width 1s linear"}}/></div>}
        </div>
        {/* Timeline */}
        <LoginTimeline events={events}/>
        {/* Status */}
        <div style={{padding:"14px 16px",flexShrink:0}}>
          <div style={{...mono,fontSize:8,color:C.muted,letterSpacing:3,textTransform:"uppercase",marginBottom:10}}>System</div>
          {[["ML Model","RF+SHAP",C.safe],["Map","Leaflet",C.safe],["API",stats?"Online":"Offline",stats?C.safe:C.danger]].map(([k,v,c])=>(
            <div key={k} style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:7}}>
              <span style={{fontSize:11,color:C.muted}}>{k}</span>
              <span style={{...mono,fontSize:10,fontWeight:600,color:c,display:"flex",alignItems:"center",gap:5}}>
                <span style={{width:5,height:5,borderRadius:"50%",background:c,animation:c===C.safe?"blink 2s infinite":"none"}}/>
                {v}
              </span>
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// APP SHELL
// ─────────────────────────────────────────────────────────────────────────────
export default function App() {
  const [stats,       setStats]       = useState(null);
  const [events,      setEvents]      = useState([]);
  const [tab,         setTab]         = useState("dashboard");
  const [simCount,    setSimCount]    = useState(20);
  const [simLoading,  setSimLoading]  = useState(false);
  const [arActive,    setArActive]    = useState(false);
  const [countdown,   setCountdown]   = useState(RESET_SECS);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [clock,       setClock]       = useState("");
  const [alerts,      setAlerts]      = useState([]);
  const [drillFilter, setDrillFilter] = useState(null);
  const [resetKey,    setResetKey]    = useState(0);
  const [triageState, setTriageState] = useState({});
  const [soundOn,     setSoundOn]     = useState(false);
  const [pivotQuery,  setPivotQuery]  = useState("");
  const [dark,        setDark]        = useState(true);
  const countRef     = useRef(RESET_SECS);
  const arRef        = useRef(false);
  const alertIdRef   = useRef(0);
  const prevEventIds = useRef(new Set());
  const audioRef     = useRef(null);

  // Keyboard shortcuts
  useEffect(()=>{
    const KEYS = { d:"dashboard", a:"analytics", m:"map",
                   b:"baseline", f:"fingerprint", p:"predict", e:"events", t:"triage" };
    const handler = ev => {
      if(ev.target.tagName==="INPUT"||ev.target.tagName==="TEXTAREA") return;
      if(ev.altKey && KEYS[ev.key]) { ev.preventDefault(); setTab(KEYS[ev.key]); }
    };
    window.addEventListener("keydown", handler);
    return ()=>window.removeEventListener("keydown",handler);
  },[]);

  // Triage helper
  const onTriage = useCallback((id, status, note)=>{
    setTriageState(prev=>({...prev,[id]:{
      status, note: note||prev[id]?.note||"",
      ackedAt: new Date().toISOString().slice(0,19),
    }}));
  },[]);

  // Pivot: from triage click → open Event Explorer with pre-filled query
  const onPivot = useCallback((field, value)=>{
    const q = field==="user" ? `user=${value}` : `ip=${value}`;
    setPivotQuery(q);
    setTab("events");
  },[]);

  useEffect(()=>{
    const tick=()=>setClock(new Date().toLocaleTimeString("en-US",{hour12:false}));
    tick(); const id=setInterval(tick,1000); return()=>clearInterval(id);
  },[]);

  const dismissAlert = useCallback(id=>setAlerts(a=>a.filter(x=>x.id!==id)),[]);
  const fireAlert = useCallback(event=>{
    const id=++alertIdRef.current;
    setAlerts(a=>[...a.slice(-2),{...event,id}]);
    setTimeout(()=>setAlerts(a=>a.filter(x=>x.id!==id)),6000);
    // Sound alert
    if(soundOn){
      try {
        const ctx = new (window.AudioContext||window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.setValueAtTime(880,ctx.currentTime);
        osc.frequency.setValueAtTime(660,ctx.currentTime+0.1);
        gain.gain.setValueAtTime(0.3,ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.4);
        osc.start(ctx.currentTime); osc.stop(ctx.currentTime+0.4);
      } catch {}
    }
  },[soundOn]);

  const fetchData = useCallback(async()=>{
    try {
      const [s,e]=await Promise.all([fetch(`${API}/stats`),fetch(`${API}/events?limit=100`)]);
      const ns=await s.json(); const ne=await e.json();
      const hasNew=ne.some(ev=>!prevEventIds.current.has(ev.id));
      if(hasNew){
        ne.filter(ev=>ev.prediction==="BLOCKED"&&!prevEventIds.current.has(ev.id)).forEach(ev=>fireAlert(ev));
        ne.forEach(ev=>prevEventIds.current.add(ev.id)); setEvents(ne);
      }
      setStats(ns);
    } catch {}
  },[fireAlert]);

  const resetAndFetch=useCallback(async()=>{
    try {
      await fetch(`${API}/reset`,{method:"POST"});
      // ── Immediately clear ALL local state so every page shows empty ──
      prevEventIds.current = new Set();   // reset seen-event tracking
      setEvents([]);                       // empty the events array RIGHT NOW
      setStats(null);                      // clear dashboard stats
      setAlerts([]);                       // dismiss all alert toasts
      setResetKey(k => k + 1);            // remount feed / events / baseline
      // Then fetch fresh (empty) data from backend
      await fetchData();
    } catch {}
  },[fetchData]);

  useEffect(()=>{fetchData();},[fetchData]);
  useEffect(()=>{const id=setInterval(fetchData,5000);return()=>clearInterval(id);},[fetchData]);

  useEffect(()=>{
    arRef.current=arActive;
    if(!arActive){countRef.current=RESET_SECS;setCountdown(RESET_SECS);return;}
    const tick=setInterval(()=>{
      if(!arRef.current)return;
      countRef.current-=1;setCountdown(countRef.current);
      if(countRef.current<=0){
        resetAndFetch();
        countRef.current=RESET_SECS;
        setCountdown(RESET_SECS);
      }
    },1000);
    return()=>clearInterval(tick);
  },[arActive,resetAndFetch]);

  const simulate=async()=>{
    setSimLoading(true);
    try{await fetch(`${API}/simulate`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({count:simCount})});await fetchData();}
    catch{alert("Backend offline — run: python app.py");}
    setSimLoading(false);
  };

  const PAGE_TITLES={
    dashboard:   "Security Overview",
    triage:      "Alert Triage Queue — Analyst Workflow",
    analytics:   "Analytics, Heatmap & MITRE ATT\u0026CK Coverage",
    map:         "Global Threat Map — Leaflet",
    baseline:    "Behaviour Baseline — Anomaly Detection",
    fingerprint: "Device Fingerprint Tracker",
    predict:     "ML Prediction Engine + SHAP Explainability",
    events:      "Event Explorer — SIEM Query Engine",
  };

  const openAlerts = useMemo(()=> events.filter(e=>e.prediction!=="SAFE"&&(!triageState[e.id]||triageState[e.id].status==="new")).length, [events,triageState]);

  return (
    <div style={{display:"flex",height:"100vh",overflow:"hidden",background:C.bg}}>

      {/* KPI drill-down modal */}
      {drillFilter&&<DrillModal filter={drillFilter} events={events} onClose={()=>setDrillFilter(null)}/>}

      <AlertToast alerts={alerts} onDismiss={dismissAlert}/>
      <AIChatbot events={events} stats={stats}/>

      <Sidebar tab={tab} setTab={setTab} stats={stats}
        arActive={arActive} setArActive={setArActive} countdown={countdown}
        onMobileClose={()=>setSidebarOpen(false)} isOpen={sidebarOpen}
        events={events} openAlerts={openAlerts}/>

      <div className="main-area" style={{flex:1,display:"flex",flexDirection:"column",overflow:"hidden",minWidth:0}}>
        {/* Topbar */}
        <header className="header-glass" style={{height:52,display:"flex",alignItems:"center",padding:"0 20px",gap:12,flexShrink:0}}>
          <button className="hamburger" onClick={()=>setSidebarOpen(o=>!o)}
            style={{display:"none",background:"transparent",border:"none",cursor:"pointer",flexDirection:"column",gap:4,padding:4,color:C.muted}}>
            {[0,1,2].map(i=><span key={i} style={{display:"block",width:20,height:2,background:"currentColor",borderRadius:2}}/>)}
          </button>
          <div className="topbar-logo" style={{display:"none",alignItems:"center",gap:8,marginRight:4}}>
            <div style={{width:26,height:26,borderRadius:6,background:`linear-gradient(135deg,${C.teal}35,${C.violet}25)`,border:`1px solid ${C.teal}50`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,color:C.teal}}>⬡</div>
            <span style={{fontSize:13,fontWeight:800,letterSpacing:1.5}}>THREAT<span style={{color:C.teal}}>LENS</span></span>
          </div>
          <div style={{flex:1}}>
            <div style={{fontSize:14,fontWeight:700,color:C.text}}>{PAGE_TITLES[tab]}</div>
          </div>
          <div style={{display:"flex",alignItems:"center",gap:12,flexShrink:0}}>
            <div style={{display:"flex",alignItems:"center",gap:8,padding:"5px 12px",borderRadius:7,background:C.panel,border:`1px solid ${C.border}`}}>
              <span style={{...mono,fontSize:9,color:C.muted}}>SIM</span>
              <input type="number" value={simCount} min={1} max={200} onChange={e=>setSimCount(parseInt(e.target.value))}
                style={{width:42,background:"transparent",border:`1px solid ${C.border}`,color:C.text,borderRadius:5,padding:"3px 6px",...mono,fontSize:11,textAlign:"center"}}/>
              <button onClick={simulate} disabled={simLoading} className="btn"
                style={{background:simLoading?C.dim:C.violet+"cc",color:"#fff",padding:"4px 10px",fontSize:11}}>
                {simLoading?"···":"⚡"}
              </button>
            </div>
            {/* Theme toggle */}
            <button
              className="theme-toggle"
              onClick={()=>{ const next=dark?"light":"dark"; setDark(!dark); applyTheme(next); }}
              style={{ background: dark ? "#1c2d4a" : "#e2e8f0" }}
              title={dark ? "Switch to Light Mode" : "Switch to Dark Mode"}
            >
              <span className="theme-toggle-knob" style={{ left: dark ? 4 : 26 }}/>
              <span style={{ position:"absolute", right: dark ? 6 : "auto", left: dark ? "auto" : 6,
                fontSize:11, lineHeight:1 }}>{dark ? "🌙" : "☀️"}</span>
            </button>
            <button onClick={()=>setSoundOn(s=>!s)} className="btn"
              title={soundOn?"Sound alerts ON — click to mute":"Sound alerts OFF — click to enable"}
              style={{background:soundOn?"rgba(0,210,200,0.12)":C.panel,border:`1px solid ${soundOn?C.teal:C.border}`,
                color:soundOn?C.teal:C.muted,padding:"6px 12px",fontSize:14}}>
              {soundOn?"🔔":"🔕"}
            </button>
            <div style={{display:"flex",alignItems:"center",gap:5,padding:"4px 10px",borderRadius:20,background:stats?C.safe+"18":C.danger+"18",border:`1px solid ${stats?C.safe+"50":C.danger+"50"}`}}>
              <span style={{width:6,height:6,borderRadius:"50%",background:stats?C.safe:C.danger,animation:"blink 1.5s infinite"}}/>
              <span style={{...mono,fontSize:9,color:stats?C.safe:C.danger}}>{stats?"ONLINE":"OFFLINE"}</span>
            </div>
            <span style={{...mono,fontSize:11,color:C.muted}}>{clock}</span>
            <button onClick={fetchData} className="btn" style={{background:C.panel,border:`1px solid ${C.border}`,color:C.muted,padding:"6px 12px",fontSize:12}}>↻</button>
          </div>
        </header>

        {/* Page content */}
        <main style={{flex:1,overflowY:"auto",padding:"18px 20px 24px"}}>
          {tab==="triage"      && <TriagePanel events={events} triageState={triageState} onTriage={onTriage} onPivot={onPivot}/>}
          {tab==="dashboard"   && <Dashboard stats={stats} events={events} onDrillDown={setDrillFilter}/>}
          {tab==="analytics"   && <AnalyticsPage events={events} stats={stats}/>}
          {tab==="map"         && <div className="fade-up" style={{display:"flex",flexDirection:"column",gap:16}}><LeafletThreatMap flagged={stats?.top_flagged_countries||[]}/></div>}
          {tab==="baseline"    && <div className="fade-up"><BehaviourBaseline key={`baseline-${resetKey}`} events={events}/></div>}
          {tab==="fingerprint" && <DeviceFingerprintPanel events={events}/>}
          {tab==="predict"     && <PredictPanel onResult={fetchData}/>}
          {tab==="events"      && <AdvancedEventsTable key={`events-${resetKey}-${pivotQuery}`} events={events} initialQuery={pivotQuery}/>}
        </main>

        {/* Footer */}
        <footer className="status-footer" style={{
          height:28,background:"var(--surface)",borderTop:`1px solid var(--border)`,
          display:"flex",alignItems:"center",justifyContent:"space-between",
          padding:"0 20px",flexShrink:0,
        }}>
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <span style={{...mono,fontSize:7.5,color:"var(--dim)",letterSpacing:1.5}}>
              ThreatLens v8.0
            </span>
            {["RF+SHAP","TRIAGE","DEVICE FP","MITRE ATT&CK","HEATMAP","SIEM QUERY"].map(f=>(
              <span key={f} style={{...mono,fontSize:7,color:"var(--dim)",
                background:"var(--card)",padding:"1px 6px",borderRadius:4,
                border:"1px solid var(--border)"}}>
                {f}
              </span>
            ))}
          </div>
          <div style={{display:"flex",gap:16,alignItems:"center"}}>
            {stats&&<>
              <span style={{...mono,fontSize:8,color:"var(--muted)"}}>{stats.total} events</span>
              <span style={{...mono,fontSize:8,color:"#ef4444"}}>{stats.blocked} blocked</span>
              <span style={{...mono,fontSize:8,color:"#22c55e"}}>{stats.detection_rate}% detection</span>
            </>}
            {arActive&&<span style={{...mono,fontSize:8,color:"#00d2c8",animation:"blink 1s infinite"}}>
              ● RESET IN {countdown}s
            </span>}
            <span style={{...mono,fontSize:7.5,color:"var(--dim)"}}>
              Alt+[D/A/T/F/E] shortcuts
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}