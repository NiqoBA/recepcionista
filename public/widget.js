"use strict";(()=>{function w(r){let e=[],t=r.split(`

`),s=t.pop()??"";for(let n of t){let i=n.split(`
`).map(l=>l.trimEnd()).find(l=>l.startsWith("data:"));if(!i)continue;let d=i.replace(/^data:\s?/,"");if(!(!d||d==="[DONE]"))try{e.push(JSON.parse(d))}catch{}}return{events:e,rest:s}}function b(r){return r?.length?r.map(e=>({title:e.title,url:e.url,price:e.price})):[]}async function x(r){let e=`${r.apiBase.replace(/\/$/,"")}/api/chat`,t=await fetch(e,{method:"POST",headers:{"Content-Type":"application/json"},signal:r.signal,body:JSON.stringify({tenant_id:r.tenantId,session_id:r.sessionId,message:r.message,history:r.history})});if(!t.ok){let l=`HTTP ${t.status}`;try{let a=await t.json();l=a.detail??a.error??l}catch{}throw new Error(l)}if(!t.body)throw new Error("Respuesta vac\xEDa del servidor");let s=t.body.getReader(),n=new TextDecoder,i="",d=!1;try{for(;;){let{done:l,value:a}=await s.read();if(l)break;i+=n.decode(a,{stream:!0});let c=w(i);i=c.rest;for(let o of c.events){if(o.type==="meta"){r.handlers.onMeta?.({conversation_id:o.conversation_id,filters:o.filters});continue}if(o.type==="token"&&typeof o.content=="string"){r.handlers.onToken(o.content);continue}if(o.type==="done"){d=!0,r.handlers.onDone(b(o.referenced_properties));continue}if(o.type==="error")throw new Error(o.error??"Error en el stream")}}if(i.trim()){let l=w(i+`

`);for(let a of l.events)if(a.type==="token"&&typeof a.content=="string")r.handlers.onToken(a.content);else if(a.type==="done")d=!0,r.handlers.onDone(b(a.referenced_properties));else if(a.type==="error")throw new Error(a.error??"Error en el stream")}if(!d)throw new Error("La respuesta se cort\xF3 antes de terminar")}finally{try{s.releaseLock()}catch{}}}var h=class{constructor(){this.turns=[];this.sessionId=crypto.randomUUID()}getHistory(){return this.turns.map(e=>({...e}))}push(e,t){this.turns.push({role:e,content:t})}};var v=`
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
  border: none;
  border-radius: 50%;
  background: var(--rw-ink);
  color: #fff;
  cursor: pointer;
  display: grid;
  place-items: center;
  box-shadow: var(--rw-shadow);
  transition: transform 0.15s ease, background 0.15s ease;
}

.rw-bubble:hover {
  transform: scale(1.04);
  background: #1b2a4a;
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
`;var S=`
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"/>
</svg>
`,A=`
<svg viewBox="0 0 24 24" aria-hidden="true">
  <path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.47-4.435 9.89-9.885 9.89m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/>
</svg>
`;function B(r){let e=r.replace(/\D/g,"");return e.length>=8?e:null}var E=/Si alguna te interesa,\s*dejame tu nombre y un (?:tel[eé]fono|telefono) o (?:email|e-mail|mail) y un agente te contacta\.?/i;function H(r){let e=r.replace(/\s+/g," ").trim(),t=e.match(E),s="",n=e;t&&t.index!==void 0&&(s=t[0].trim(),n=e.slice(0,t.index).trim());let i=n.indexOf(":");return i>=0&&(n=n.slice(0,i+1).trim()),{intro:n,cta:s}}function y(r,e){r.textContent="";let t=e.match(E);if(!t||t.index===void 0){r.textContent=e;return}let s=e.slice(0,t.index).trimEnd(),n=t[0].trim(),i=e.slice(t.index+t[0].length);s.trim()&&(r.appendChild(document.createTextNode(s.trim())),r.appendChild(document.createElement("br")));let d=document.createElement("strong");d.className="rw-msg-cta",d.textContent=n,r.appendChild(d),i.trim()&&r.appendChild(document.createTextNode(i))}var f=class{constructor(e,t){this.busy=!1;this.streamingBody=null;this.streamingBlock=null;this.onSend=t.onSend,this.onClose=t.onClose;let s=document.createElement("style");s.textContent=v,e.appendChild(s);let n=t.whatsappNumber?B(t.whatsappNumber):null,i=n?`
        <a class="rw-whatsapp"
           href="https://wa.me/${n}"
           target="_blank"
           rel="noopener noreferrer">
          ${A}
          <span>Escribinos por WhatsApp</span>
        </a>`:"";this.root=document.createElement("div"),this.root.className="rw-root",this.root.innerHTML=`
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
        ${i}
      </div>
      <button type="button" class="rw-bubble" aria-label="Abrir chat">${S}</button>
    `;let d=this.root.querySelector(".rw-header-title");d.textContent=t.businessName,this.messagesEl=this.root.querySelector(".rw-messages"),this.typingEl=this.root.querySelector(".rw-typing"),this.inputEl=this.root.querySelector(".rw-input"),this.sendBtn=this.root.querySelector(".rw-send");let l=this.root.querySelector(".rw-bubble"),a=this.root.querySelector(".rw-close"),c=this.root.querySelector(".rw-composer");l.addEventListener("click",()=>this.setOpen(!0)),a.addEventListener("click",()=>this.setOpen(!1)),c.addEventListener("submit",o=>{o.preventDefault(),this.submit()}),this.inputEl.addEventListener("keydown",o=>{o.key==="Enter"&&!o.shiftKey&&(o.preventDefault(),this.submit())}),e.appendChild(this.root),this.appendAssistant("Hola, \xBFen qu\xE9 te puedo ayudar? Contame qu\xE9 est\xE1s buscando.")}setOpen(e){this.root.classList.toggle("is-open",e),e?this.inputEl.focus():this.onClose?.()}setBusy(e){this.busy=e,this.sendBtn.disabled=e,this.inputEl.disabled=e,this.typingEl.classList.toggle("is-on",e&&!this.streamingBody),this.typingEl.setAttribute("aria-hidden",e?"false":"true")}appendUser(e){let t=document.createElement("div");t.className="rw-msg rw-msg--user",t.textContent=e,this.messagesEl.appendChild(t),this.scrollToBottom()}appendAssistant(e){let t=document.createElement("div");return t.className="rw-msg rw-msg--assistant",y(t,e),this.messagesEl.appendChild(t),this.scrollToBottom(),t}appendError(e){let t=document.createElement("div");t.className="rw-msg rw-msg--error",t.textContent=e,this.messagesEl.appendChild(t),this.scrollToBottom()}beginAssistantStream(){let e=document.createElement("div");e.className="rw-msg-block";let t=document.createElement("div");t.className="rw-msg rw-msg--assistant",t.textContent="",e.appendChild(t),this.messagesEl.appendChild(e),this.streamingBlock=e,this.streamingBody=t,this.typingEl.classList.remove("is-on"),this.scrollToBottom()}appendAssistantToken(e){this.streamingBody||this.beginAssistantStream(),this.streamingBody&&(this.streamingBody.textContent=(this.streamingBody.textContent??"")+e,this.scrollToBottom())}endAssistantStream(e){let t=this.streamingBody,s=this.streamingBlock;if(t){let n=t.textContent??"";if(e.length>0){let{intro:i,cta:d}=H(n);if(t.textContent=i,s&&e.length>0){let l=document.createElement("div");l.className="rw-cards";for(let a of e)l.appendChild(this.buildCard(a));s.appendChild(l)}if(s&&d){let l=document.createElement("div");l.className="rw-msg rw-msg--assistant rw-msg--cta";let a=document.createElement("strong");a.textContent=d,l.appendChild(a),s.appendChild(l)}}else y(t,n.trim())}else if(s&&e.length>0){let n=document.createElement("div");n.className="rw-cards";for(let i of e)n.appendChild(this.buildCard(i));s.appendChild(n)}this.streamingBody=null,this.streamingBlock=null,this.scrollToBottom()}buildCard(e){let t=document.createElement("article");t.className="rw-card";let s=document.createElement("p");if(s.className="rw-card-title",s.textContent=e.title,t.appendChild(s),e.price){let i=document.createElement("p");i.className="rw-card-price",i.textContent=e.price,t.appendChild(i)}let n=document.createElement("a");return n.className="rw-card-link",n.href=e.url,n.target="_blank",n.rel="noopener noreferrer",n.textContent="Ver propiedad",t.appendChild(n),t}submit(){if(this.busy)return;let e=this.inputEl.value.trim();e&&(this.inputEl.value="",this.onSend(e))}scrollToBottom(){this.messagesEl.scrollTop=this.messagesEl.scrollHeight}};function L(r){let e=r.getAttribute("data-tenant-id")?.trim();if(!e)return console.error("[recepcionista] missing data-tenant-id on script tag"),null;let t=r.getAttribute("data-api-base")?.trim()||window.location.origin,s=r.getAttribute("data-business-name")?.trim()||"Asistente",n=r.getAttribute("data-whatsapp-number")?.trim()||void 0;return{tenantId:e,apiBase:t,businessName:s,whatsappNumber:n}}function M(){if(document.currentScript instanceof HTMLScriptElement)return document.currentScript;let r=document.querySelectorAll("script[data-tenant-id]");return r.length?r[r.length-1]:null}function C(){let r=M();if(!r){console.error("[recepcionista] script tag not found");return}let e=L(r);if(!e)return;let{tenantId:t,apiBase:s,businessName:n,whatsappNumber:i}=e,d=document.createElement("div");d.id="recepcionista-widget-root",document.body.appendChild(d);let l=d.attachShadow({mode:"open"}),a=new h,c=null,o=!1,p=new f(l,{businessName:n,whatsappNumber:i,onSend:m=>{k(m)},onClose:()=>{c&&(c.abort(),c=null)}});async function k(m){c&&(c.abort(),c=null);let T=a.getHistory();a.push("user",m),p.appendUser(m),p.setBusy(!0),o=!1,c=new AbortController;let g="";try{await x({apiBase:s,tenantId:t,sessionId:a.sessionId,message:m,history:T,signal:c.signal,handlers:{onToken:u=>{o||(p.beginAssistantStream(),o=!0),g+=u,p.appendAssistantToken(u)},onDone:u=>{o||(p.beginAssistantStream(),o=!0),p.endAssistantStream(u),o=!1,g.trim()&&a.push("assistant",g.trim())}}})}catch(u){u instanceof DOMException&&u.name==="AbortError"?o&&(p.endAssistantStream([]),o=!1):(o&&(p.endAssistantStream([]),o=!1),p.appendError("Hubo un problema, intent\xE1 de nuevo en un momento"),console.warn("[recepcionista] chat error:",u))}finally{c=null,o=!1,p.setBusy(!1)}}}document.readyState==="loading"?document.addEventListener("DOMContentLoaded",C):C();})();
//# sourceMappingURL=widget.js.map
