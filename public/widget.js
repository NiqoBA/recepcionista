"use strict";(()=>{function x(r){let t=[],e=r.split(`

`),i=e.pop()??"";for(let n of e){let s=n.split(`
`).map(o=>o.trimEnd()).find(o=>o.startsWith("data:"));if(!s)continue;let d=s.replace(/^data:\s?/,"");if(!(!d||d==="[DONE]"))try{t.push(JSON.parse(d))}catch{}}return{events:t,rest:i}}function v(r){return r?.length?r.map(t=>({title:t.title,url:t.url,price:t.price})):[]}async function y(r){let t=`${r.apiBase.replace(/\/$/,"")}/api/chat`,e=await fetch(t,{method:"POST",headers:{"Content-Type":"application/json"},signal:r.signal,body:JSON.stringify({tenant_id:r.tenantId,session_id:r.sessionId,message:r.message,history:r.history})});if(!e.ok){let o=`HTTP ${e.status}`;try{let l=await e.json();o=l.detail??l.error??o}catch{}throw new Error(o)}if(!e.body)throw new Error("Respuesta vac\xEDa del servidor");let i=e.body.getReader(),n=new TextDecoder,s="",d=!1;try{for(;;){let{done:o,value:l}=await i.read();if(o)break;s+=n.decode(l,{stream:!0});let u=x(s);s=u.rest;for(let a of u.events){if(a.type==="meta"){r.handlers.onMeta?.({conversation_id:a.conversation_id,filters:a.filters});continue}if(a.type==="token"&&typeof a.content=="string"){r.handlers.onToken(a.content);continue}if(a.type==="done"){d=!0,r.handlers.onDone(v(a.referenced_properties));continue}if(a.type==="error")throw new Error(a.error??"Error en el stream")}}if(s.trim()){let o=x(s+`

`);for(let l of o.events)if(l.type==="token"&&typeof l.content=="string")r.handlers.onToken(l.content);else if(l.type==="done")d=!0,r.handlers.onDone(v(l.referenced_properties));else if(l.type==="error")throw new Error(l.error??"Error en el stream")}if(!d)throw new Error("La respuesta se cort\xF3 antes de terminar")}finally{try{i.releaseLock()}catch{}}}var g=class{constructor(){this.turns=[];this.sessionId=crypto.randomUUID()}getHistory(){return this.turns.map(t=>({...t}))}push(t,e){this.turns.push({role:t,content:e})}};var E=`
:host {
  all: initial;
  font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
}

*, *::before, *::after {
  box-sizing: border-box;
}

.rw-root {
  --rw-ink: #14213d;
  --rw-ink-soft: #3a4458;
  --rw-muted: #6b7280;
  --rw-line: #e5e7eb;
  --rw-bg: #ffffff;
  --rw-bg-soft: #f4f6f8;
  --rw-accent: #0f766e;
  --rw-accent-hover: #0d9488;
  --rw-user: #14213d;
  --rw-bot: #f4f6f8;
  --rw-danger: #9f1239;
  --rw-shadow: 0 12px 40px rgba(20, 33, 61, 0.18);
  --rw-radius: 16px;
  --rw-panel-w: min(380px, calc(100vw - 24px));
  --rw-panel-h: min(560px, calc(100vh - 100px));
  position: fixed;
  z-index: 2147483000;
  inset: auto 16px 16px auto;
  color: var(--rw-ink);
  line-height: 1.45;
  font-size: 14px;
}

.rw-bubble {
  width: 56px;
  height: 56px;
  border: 2px solid rgba(255, 255, 255, 0.9);
  border-radius: 50%;
  background: #ffffff;
  color: var(--rw-ink);
  cursor: pointer;
  display: grid;
  place-items: center;
  box-shadow: var(--rw-shadow);
  transition: transform 0.15s ease, background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
}

.rw-bubble:hover {
  transform: scale(1.04);
  background: #f4f6f8;
  color: var(--rw-accent);
}

.rw-bubble:focus-visible {
  outline: 2px solid var(--rw-accent);
  outline-offset: 3px;
}

.rw-bubble svg {
  width: 26px;
  height: 26px;
  fill: currentColor;
}

.rw-panel {
  display: none;
  flex-direction: column;
  width: var(--rw-panel-w);
  height: var(--rw-panel-h);
  margin-bottom: 12px;
  background: var(--rw-bg);
  border: 1px solid var(--rw-line);
  border-radius: var(--rw-radius);
  box-shadow: var(--rw-shadow);
  overflow: hidden;
}

.rw-root.is-open .rw-panel {
  display: flex;
}

.rw-root.is-open .rw-bubble {
  background: var(--rw-accent);
  color: #fff;
  border-color: var(--rw-accent);
}
.rw-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 16px;
  background: var(--rw-ink);
  color: #fff;
}

.rw-header-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.rw-header-sub {
  margin: 2px 0 0;
  font-size: 11px;
  opacity: 0.75;
  font-weight: 400;
}

.rw-close {
  border: none;
  background: transparent;
  color: #fff;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  cursor: pointer;
  font-size: 20px;
  line-height: 1;
  opacity: 0.85;
}

.rw-close:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.1);
}

.rw-messages {
  flex: 1;
  overflow-y: auto;
  padding: 16px;
  background: var(--rw-bg-soft);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rw-msg {
  max-width: 88%;
  padding: 10px 12px;
  border-radius: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}

.rw-msg--user {
  align-self: flex-end;
  background: var(--rw-user);
  color: #fff;
  border-bottom-right-radius: 4px;
}

.rw-msg--assistant {
  align-self: flex-start;
  background: var(--rw-bot);
  color: var(--rw-ink);
  border: 1px solid var(--rw-line);
  border-bottom-left-radius: 4px;
}

.rw-msg--cta {
  font-size: 13px;
}

.rw-msg--cta strong {
  font-weight: 700;
}

.rw-msg--error {
  align-self: stretch;
  max-width: 100%;
  background: #fff1f2;
  color: var(--rw-danger);
  border: 1px solid #fecdd3;
}

.rw-msg-block {
  align-self: flex-start;
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 92%;
}

.rw-cards {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rw-card {
  background: #fff;
  border: 1px solid var(--rw-line);
  border-radius: 10px;
  padding: 10px 12px;
}

.rw-card-title {
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--rw-ink);
}

.rw-card-price {
  margin: 0 0 8px;
  font-size: 12px;
  color: var(--rw-accent);
  font-weight: 600;
}

.rw-card-link {
  display: inline-block;
  font-size: 12px;
  color: var(--rw-ink);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.rw-card-link:hover {
  color: var(--rw-accent);
}

.rw-typing {
  align-self: flex-start;
  display: none;
  gap: 4px;
  padding: 10px 14px;
  background: #fff;
  border: 1px solid var(--rw-line);
  border-radius: 12px;
}

.rw-typing.is-on {
  display: inline-flex;
}

.rw-typing span {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--rw-muted);
  animation: rw-bounce 1.2s infinite ease-in-out;
}

.rw-typing span:nth-child(2) { animation-delay: 0.15s; }
.rw-typing span:nth-child(3) { animation-delay: 0.3s; }

@keyframes rw-bounce {
  0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
  40% { transform: translateY(-4px); opacity: 1; }
}

.rw-composer {
  display: flex;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid var(--rw-line);
  background: #fff;
}

.rw-input {
  flex: 1;
  border: 1px solid var(--rw-line);
  border-radius: 10px;
  padding: 10px 12px;
  font: inherit;
  color: var(--rw-ink);
  background: var(--rw-bg-soft);
  outline: none;
  resize: none;
  min-height: 42px;
  max-height: 96px;
}

.rw-input:focus {
  border-color: var(--rw-accent);
  background: #fff;
}

.rw-send {
  border: none;
  border-radius: 10px;
  padding: 0 14px;
  background: var(--rw-accent);
  color: #fff;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}

.rw-send:hover:not(:disabled) {
  background: var(--rw-accent-hover);
}

.rw-send:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.rw-whatsapp {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0 12px 12px;
  padding: 10px 14px;
  border-radius: 10px;
  background: #25d366;
  color: #fff;
  font: inherit;
  font-weight: 600;
  font-size: 13px;
  text-decoration: none;
  transition: background 0.15s ease, transform 0.15s ease;
}

.rw-whatsapp:hover {
  background: #1ebe57;
  transform: translateY(-1px);
}

.rw-whatsapp:focus-visible {
  outline: 2px solid var(--rw-accent);
  outline-offset: 2px;
}

.rw-whatsapp svg {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}

.rw-hint {
  position: absolute;
  right: 68px;
  bottom: 8px;
  max-width: min(240px, calc(100vw - 88px));
  padding: 10px 28px 10px 12px;
  background: var(--rw-ink);
  color: #fff;
  border-radius: 12px;
  box-shadow: var(--rw-shadow);
  font-size: 13px;
  line-height: 1.35;
  opacity: 0;
  transform: translateX(6px);
  pointer-events: none;
  visibility: hidden;
  transition: opacity 0.22s ease, transform 0.22s ease, visibility 0.22s;
  z-index: 2;
}

.rw-hint.is-visible {
  opacity: 1;
  transform: translateX(0);
  pointer-events: auto;
  visibility: visible;
}

.rw-hint::after {
  content: "";
  position: absolute;
  right: -5px;
  bottom: 18px;
  width: 10px;
  height: 10px;
  background: var(--rw-ink);
  transform: rotate(45deg);
  border-radius: 1px;
}

.rw-hint-text {
  display: block;
}

.rw-hint-close {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: rgba(255, 255, 255, 0.75);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  display: grid;
  place-items: center;
  padding: 0;
}

.rw-hint-close:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.12);
}

.rw-root.is-open .rw-hint {
  display: none;
}

@media (max-width: 480px) {
  .rw-root {
    inset: auto 0 0 0;
    padding: 0;
  }

  .rw-bubble {
    position: absolute;
    right: 16px;
    bottom: 16px;
  }

  .rw-hint {
    right: 80px;
    bottom: 24px;
    max-width: min(220px, calc(100vw - 100px));
  }

  .rw-root.is-open .rw-bubble {
    display: none;
  }

  .rw-panel {
    width: 100vw;
    height: 100dvh;
    max-height: 100dvh;
    margin: 0;
    border-radius: 0;
    border: none;
  }
}
`;var H="\xBFBusc\xE1s alguna propiedad? Preguntame",L=2500,A=7e3,B=`
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>
</svg>
`,M=`
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.47-4.435 9.89-9.885 9.89m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>
</svg>
`;function N(r){let t=r.replace(/\D/g,"");return t.length>=8?t:null}var C=/Si alguna te interesa,\s*dejame tu nombre y un (?:tel[eé]fono|telefono) o (?:email|e-mail|mail) y un agente te contacta\.?/i;function D(r){let t=r.replace(/\s+/g," ").trim(),e=t.match(C),i="",n=t;e&&e.index!==void 0&&(i=e[0].trim(),n=t.slice(0,e.index).trim());let s=n.indexOf(":");return s>=0&&(n=n.slice(0,s+1).trim()),{intro:n,cta:i}}function T(r,t){r.textContent="";let e=t.match(C);if(!e||e.index===void 0){r.textContent=t;return}let i=t.slice(0,e.index).trimEnd(),n=e[0].trim(),s=t.slice(e.index+e[0].length);i.trim()&&(r.appendChild(document.createTextNode(i.trim())),r.appendChild(document.createElement("br")));let d=document.createElement("strong");d.className="rw-msg-cta",d.textContent=n,r.appendChild(d),s.trim()&&r.appendChild(document.createTextNode(s))}var w=class{constructor(t,e){this.busy=!1;this.streamingBody=null;this.streamingBlock=null;this.chatOpenedOnce=!1;this.hintDismissed=!1;this.hintShowTimer=null;this.hintHideTimer=null;this.onSend=e.onSend,this.onClose=e.onClose;let i=document.createElement("style");i.textContent=E,t.appendChild(i);let n=e.whatsappNumber?N(e.whatsappNumber):null,s=n?`
        <a class="rw-whatsapp"
           href="https://wa.me/${n}"
           target="_blank"
           rel="noopener noreferrer">
          ${M}
          <span>Escribinos por WhatsApp</span>
        </a>`:"",d=e.hintText?.trim()||H;this.root=document.createElement("div"),this.root.className="rw-root",this.root.innerHTML=`
      <div class="rw-panel" role="dialog" aria-label="Chat de asistencia">
        <header class="rw-header">
          <div>
            <p class="rw-header-title"></p>
            <p class="rw-header-sub">Asistente \xB7 respondemos al instante</p>
          </div>
          <button type="button" class="rw-close" aria-label="Cerrar">\xD7</button>
        </header>
        <div class="rw-messages" role="log" aria-live="polite"></div>
        <div class="rw-typing" aria-hidden="true">
          <span></span><span></span><span></span>
        </div>
        <form class="rw-composer">
          <textarea class="rw-input" rows="1" placeholder="Escrib\xED tu consulta\u2026" aria-label="Mensaje"></textarea>
          <button type="submit" class="rw-send">Enviar</button>
        </form>
        ${s}
      </div>
      <div class="rw-hint" role="status" aria-live="polite" hidden>
        <span class="rw-hint-text"></span>
        <button type="button" class="rw-hint-close" aria-label="Cerrar sugerencia">\xD7</button>
      </div>
      <button type="button" class="rw-bubble" aria-label="Abrir chat">${B}</button>
    `;let o=this.root.querySelector(".rw-header-title");o.textContent=e.businessName,this.messagesEl=this.root.querySelector(".rw-messages"),this.typingEl=this.root.querySelector(".rw-typing"),this.inputEl=this.root.querySelector(".rw-input"),this.sendBtn=this.root.querySelector(".rw-send"),this.hintEl=this.root.querySelector(".rw-hint");let l=this.hintEl.querySelector(".rw-hint-text");l.textContent=d;let u=this.root.querySelector(".rw-bubble"),a=this.root.querySelector(".rw-close"),c=this.root.querySelector(".rw-hint-close"),p=this.root.querySelector(".rw-composer");u.addEventListener("click",()=>this.setOpen(!0)),a.addEventListener("click",()=>this.setOpen(!1)),c.addEventListener("click",h=>{h.stopPropagation(),this.dismissHint(!0)}),p.addEventListener("submit",h=>{h.preventDefault(),this.submit()}),this.inputEl.addEventListener("keydown",h=>{h.key==="Enter"&&!h.shiftKey&&(h.preventDefault(),this.submit())}),this.onDocPointerDown=h=>{if(this.hintDismissed||!this.hintEl.classList.contains("is-visible"))return;let m=h.composedPath();m.includes(this.hintEl)||m.includes(u)||this.dismissHint(!0)},document.addEventListener("pointerdown",this.onDocPointerDown,!0),t.appendChild(this.root),this.appendAssistant("Hola, \xBFen qu\xE9 te puedo ayudar? Contame qu\xE9 est\xE1s buscando."),this.scheduleHint()}setOpen(t){this.root.classList.toggle("is-open",t),t?(this.chatOpenedOnce=!0,this.dismissHint(!0),this.inputEl.focus()):this.onClose?.()}scheduleHint(){this.chatOpenedOnce||this.hintDismissed||(this.clearHintTimers(),this.hintShowTimer=setTimeout(()=>{this.hintShowTimer=null,!(this.chatOpenedOnce||this.hintDismissed)&&(this.hintEl.hidden=!1,this.hintEl.offsetWidth,this.hintEl.classList.add("is-visible"),this.hintHideTimer=setTimeout(()=>{this.hintHideTimer=null,this.dismissHint(!0)},A))},L))}dismissHint(t){t&&(this.hintDismissed=!0),this.clearHintTimers(),this.hintEl.classList.remove("is-visible"),window.setTimeout(()=>{this.hintEl.classList.contains("is-visible")||(this.hintEl.hidden=!0)},240)}clearHintTimers(){this.hintShowTimer!==null&&(clearTimeout(this.hintShowTimer),this.hintShowTimer=null),this.hintHideTimer!==null&&(clearTimeout(this.hintHideTimer),this.hintHideTimer=null)}setBusy(t){this.busy=t,this.sendBtn.disabled=t,this.inputEl.disabled=t,this.typingEl.classList.toggle("is-on",t&&!this.streamingBody),this.typingEl.setAttribute("aria-hidden",t?"false":"true")}appendUser(t){let e=document.createElement("div");e.className="rw-msg rw-msg--user",e.textContent=t,this.messagesEl.appendChild(e),this.scrollToBottom()}appendAssistant(t){let e=document.createElement("div");return e.className="rw-msg rw-msg--assistant",T(e,t),this.messagesEl.appendChild(e),this.scrollToBottom(),e}appendError(t){let e=document.createElement("div");e.className="rw-msg rw-msg--error",e.textContent=t,this.messagesEl.appendChild(e),this.scrollToBottom()}beginAssistantStream(){let t=document.createElement("div");t.className="rw-msg-block";let e=document.createElement("div");e.className="rw-msg rw-msg--assistant",e.textContent="",t.appendChild(e),this.messagesEl.appendChild(t),this.streamingBlock=t,this.streamingBody=e,this.typingEl.classList.remove("is-on"),this.scrollToBottom()}appendAssistantToken(t){this.streamingBody||this.beginAssistantStream(),this.streamingBody&&(this.streamingBody.textContent=(this.streamingBody.textContent??"")+t,this.scrollToBottom())}endAssistantStream(t){let e=this.streamingBody,i=this.streamingBlock;if(e){let n=e.textContent??"";if(t.length>0){let{intro:s,cta:d}=D(n);if(e.textContent=s,i&&t.length>0){let o=document.createElement("div");o.className="rw-cards";for(let l of t)o.appendChild(this.buildCard(l));i.appendChild(o)}if(i&&d){let o=document.createElement("div");o.className="rw-msg rw-msg--assistant rw-msg--cta";let l=document.createElement("strong");l.textContent=d,o.appendChild(l),i.appendChild(o)}}else T(e,n.trim())}else if(i&&t.length>0){let n=document.createElement("div");n.className="rw-cards";for(let s of t)n.appendChild(this.buildCard(s));i.appendChild(n)}this.streamingBody=null,this.streamingBlock=null,this.scrollToBottom()}buildCard(t){let e=document.createElement("article");e.className="rw-card";let i=document.createElement("p");if(i.className="rw-card-title",i.textContent=t.title,e.appendChild(i),t.price){let s=document.createElement("p");s.className="rw-card-price",s.textContent=t.price,e.appendChild(s)}let n=document.createElement("a");return n.className="rw-card-link",n.href=t.url,n.target="_blank",n.rel="noopener noreferrer",n.textContent="Ver propiedad",e.appendChild(n),e}submit(){if(this.busy)return;let t=this.inputEl.value.trim();t&&(this.inputEl.value="",this.onSend(t))}scrollToBottom(){this.messagesEl.scrollTop=this.messagesEl.scrollHeight}};function _(r){let t=r.getAttribute("data-tenant-id")?.trim();if(!t)return console.error("[recepcionista] missing data-tenant-id on script tag"),null;let e=r.getAttribute("data-api-base")?.trim()||window.location.origin,i=r.getAttribute("data-business-name")?.trim()||"Asistente",n=r.getAttribute("data-whatsapp-number")?.trim()||void 0,s=r.getAttribute("data-hint-text")?.trim()||void 0;return{tenantId:t,apiBase:e,businessName:i,whatsappNumber:n,hintText:s}}function O(){if(document.currentScript instanceof HTMLScriptElement)return document.currentScript;let r=document.querySelectorAll("script[data-tenant-id]");return r.length?r[r.length-1]:null}function k(){let r=O();if(!r){console.error("[recepcionista] script tag not found");return}let t=_(r);if(!t)return;let{tenantId:e,apiBase:i,businessName:n,whatsappNumber:s,hintText:d}=t,o=document.createElement("div");o.id="recepcionista-widget-root",document.body.appendChild(o);let l=o.attachShadow({mode:"open"}),u=new g,a=null,c=!1,p=new w(l,{businessName:n,whatsappNumber:s,hintText:d,onSend:m=>{h(m)},onClose:()=>{a&&(a.abort(),a=null)}});async function h(m){a&&(a.abort(),a=null);let S=u.getHistory();u.push("user",m),p.appendUser(m),p.setBusy(!0),c=!1,a=new AbortController;let b="";try{await y({apiBase:i,tenantId:e,sessionId:u.sessionId,message:m,history:S,signal:a.signal,handlers:{onToken:f=>{c||(p.beginAssistantStream(),c=!0),b+=f,p.appendAssistantToken(f)},onDone:f=>{c||(p.beginAssistantStream(),c=!0),p.endAssistantStream(f),c=!1,b.trim()&&u.push("assistant",b.trim())}}})}catch(f){f instanceof DOMException&&f.name==="AbortError"?c&&(p.endAssistantStream([]),c=!1):(c&&(p.endAssistantStream([]),c=!1),p.appendError("Hubo un problema, intent\xE1 de nuevo en un momento"),console.warn("[recepcionista] chat error:",f))}finally{a=null,c=!1,p.setBusy(!1)}}}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",k):k();})();
//# sourceMappingURL=widget.js.map
