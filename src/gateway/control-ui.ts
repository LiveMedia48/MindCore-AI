export const CONTROL_UI_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>MindCore AI Control</title>
<style>
:root{font-family:Inter,ui-sans-serif,system-ui,-apple-system,Segoe UI,sans-serif;color:#e8edf4;background:#0a1010;--panel:#111a19;--line:#243431;--green:#7ee0b2;--muted:#91a49c}
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:radial-gradient(900px 500px at 75% -10%,#16372d 0%,transparent 60%),#0a1010}
header{height:64px;border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 22px;background:#0c1413dd}
.brand{font-weight:750;letter-spacing:.2px}.brand span{color:var(--green)}.sub{color:var(--muted);font-size:12px;margin-top:3px}
.top{display:flex;gap:9px;align-items:center}.token{width:min(290px,45vw);background:#0a1110;border:1px solid var(--line);border-radius:9px;padding:10px;color:#fff}
button{cursor:pointer;border:1px solid var(--line);background:#172320;color:#e8edf4;border-radius:9px;padding:10px 13px;font-weight:600}button:hover{border-color:#5a9c7c}button.primary{background:#235e45;border-color:#327c5a;color:#f3fff8}button.danger{color:#ffb4b4}
.layout{display:grid;grid-template-columns:280px minmax(0,1fr);height:calc(100vh - 64px);max-height:calc(100vh - 64px)}
aside{border-right:1px solid var(--line);padding:16px;display:flex;flex-direction:column;gap:12px;background:#0d1514}
.session-list{overflow:auto;display:flex;flex-direction:column;gap:6px}.approval-list{max-height:220px;overflow:auto;display:flex;flex-direction:column;gap:8px}.history-list{max-height:180px;overflow:auto;display:flex;flex-direction:column;gap:6px}.history-item{border:1px solid var(--line);border-radius:8px;padding:7px;font-size:11px;color:var(--muted);overflow-wrap:anywhere}.history-item strong{display:block;color:#dce9e2;margin-bottom:3px}.history-item .approved{color:var(--green)}.history-item .denied,.history-item .expired,.history-item .cancelled{color:#ffb4b4}.approval-card{border:1px solid #5c4d2c;background:#211d13;border-radius:10px;padding:9px;font-size:12px}.approval-title{font-weight:700;color:#f3d28b;overflow-wrap:anywhere}.approval-description{color:var(--muted);margin:5px 0}.approval-args{white-space:pre-wrap;overflow-wrap:anywhere;max-height:110px;overflow:auto;color:#c7d4cd;font-size:10px;background:#111610;padding:6px;border-radius:6px}.approval-actions{display:flex;gap:6px;margin-top:8px}.approval-actions button{padding:7px 9px;font-size:11px}.approval-actions .approve{background:#235e45;border-color:#327c5a}.session{width:100%;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:transparent;font-weight:500}.session.active{border-color:#4d9b76;background:#173126}.session small{display:block;color:var(--muted);font-size:11px;margin-top:4px}
main{display:flex;flex-direction:column;min-width:0}.mainbar{display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:1px solid var(--line);color:var(--muted);font-size:12px}
.messages{flex:1;overflow:auto;padding:22px max(18px,calc((100% - 850px)/2));display:flex;flex-direction:column;gap:14px}.empty{margin:auto;text-align:center;color:var(--muted);max-width:420px}.empty h1{font-size:26px;color:#dce9e2}
.msg{max-width:850px;width:fit-content;min-width:80px;border:1px solid var(--line);background:#121c1a;border-radius:14px;padding:12px 15px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}.msg.user{align-self:flex-end;background:#173a2c;border-color:#2d6248}.msg.assistant{align-self:flex-start}.role{font-size:10px;letter-spacing:1px;color:var(--green);margin-bottom:5px}
.composer-wrap{padding:12px 20px 18px;border-top:1px solid var(--line)}.composer{max-width:850px;margin:auto;display:flex;gap:10px;align-items:flex-end}.composer textarea{flex:1;resize:vertical;min-height:48px;max-height:180px;background:#0d1715;border:1px solid var(--line);border-radius:12px;padding:13px;color:#fff;font:inherit}.hint{max-width:850px;margin:7px auto 0;color:#6e8279;font-size:11px}
.status{color:var(--muted);font-size:12px}.status.ok{color:var(--green)}.status.err{color:#ff9b9b}
@media(max-width:760px){header{padding:0 12px;height:auto;min-height:64px;gap:10px;flex-wrap:wrap;padding-top:10px;padding-bottom:10px}.top{width:100%}.token{flex:1;width:0}.layout{grid-template-columns:1fr;height:calc(100vh - 110px);max-height:calc(100vh - 110px)}aside{border-right:0;border-bottom:1px solid var(--line);padding:9px;gap:8px}.session-list{flex-direction:row;max-height:68px}.session{min-width:155px;width:155px}.layout{grid-template-rows:auto minmax(0,1fr)}main{min-height:0}.messages{padding:14px}.composer-wrap{padding:10px}.mainbar{padding:10px 14px}}
</style>
</head>
<body>
<header>
<div><div class="brand">🧠 MindCore <span>AI</span></div><div class="sub">Self-hosted agent control plane</div></div>
<div class="top"><input id="token" class="token" type="password" autocomplete="off" placeholder="Gateway bearer token (if enabled)"><button id="connect" class="primary">Connect</button><span id="status" class="status">Not connected</span></div>
</header>
<div class="layout">
<aside>
<button id="new-chat" class="primary">＋ New conversation</button>
<div class="sub">SESSIONS</div>
<div id="session-list" class="session-list"></div>
<div class="sub">TOOL APPROVALS</div>
<div id="approval-list" class="approval-list"></div>
<div class="sub">RECENT APPROVAL HISTORY</div>
<div id="approval-history" class="history-list"></div>
<button id="delete-session" class="danger">Delete current session</button>
</aside>
<main>
<div class="mainbar"><span id="session-label">New conversation</span><span id="model-label">Model: —</span></div>
<div id="messages" class="messages"><div class="empty"><h1>MindCore AI</h1><p>Connect to your local gateway, then start a conversation. Saved sessions remain on your configured data directory.</p></div></div>
<div class="composer-wrap"><div class="composer"><textarea id="prompt" rows="2" placeholder="Message MindCore AI…"></textarea><button id="send" class="primary">Send ↗</button></div><div class="hint">Enter to send · Shift+Enter for a new line · Token is kept in memory only.</div></div>
</main>
</div>
<script>
(function(){
const el=function(id){return document.getElementById(id)};
let sessionId=null,modelName="—",busy=false,connected=false,currentController=null;
function setStatus(text,type){el("status").textContent=text;el("status").className="status"+(type?" "+type:"")}
function authHeaders(json){const h={};if(json)h["content-type"]="application/json";const token=el("token").value.trim();if(token)h.authorization="Bearer "+token;return h}
async function api(path,options){options=options||{};options.headers=Object.assign(authHeaders(Boolean(options.body)),options.headers||{});const response=await fetch(path,options);if(!response.ok){let message=response.status+" "+response.statusText;try{const body=await response.json();if(body.error&&body.error.message)message=body.error.message}catch{}throw new Error(message)}if(response.status===204)return null;return response.json()}
function renderMarkdown(container,source){
container.replaceChildren();
const fragment=document.createDocumentFragment();
function inline(parent,line){
const pattern=/(\x60[^\x60]*\x60|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
let last=0,match;
while((match=pattern.exec(line))){
if(match.index>last)parent.appendChild(document.createTextNode(line.slice(last,match.index)));
const token=match[0];
if(token.charCodeAt(0)===96){const code=document.createElement("code");code.textContent=token.slice(1,-1);parent.appendChild(code)}
else if(token.startsWith("**")){const strong=document.createElement("strong");strong.textContent=token.slice(2,-2);parent.appendChild(strong)}
else if(token[0]==="*"){const em=document.createElement("em");em.textContent=token.slice(1,-1);parent.appendChild(em)}
else{const linkMatch=/^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);if(linkMatch){let url;try{url=new URL(linkMatch[2],location.href)}catch{}if(url&&(url.protocol==="https:"||url.protocol==="http:")){const a=document.createElement("a");a.href=url.href;a.textContent=linkMatch[1];a.target="_blank";a.rel="noopener noreferrer";parent.appendChild(a)}else parent.appendChild(document.createTextNode(linkMatch[1]))}}
last=pattern.lastIndex;
}
if(last<line.length)parent.appendChild(document.createTextNode(line.slice(last)));
}
const lines=String(source||"").replace(/\r\n/g,"\n").split("\n");
let paragraph=[],list=null,codeLines=null;
function flushParagraph(){if(!paragraph.length)return;const p=document.createElement("p");paragraph.forEach((line,i)=>{if(i)p.appendChild(document.createElement("br"));inline(p,line)});fragment.appendChild(p);paragraph=[]}
function flushList(){if(!list)return;fragment.appendChild(list);list=null}
for(const line of lines){
if(line.trim().startsWith(String.fromCharCode(96,96,96))){flushParagraph();flushList();if(codeLines){const pre=document.createElement("pre"),code=document.createElement("code");code.textContent=codeLines.join("\n");pre.appendChild(code);fragment.appendChild(pre);codeLines=null}else codeLines=[];continue}
if(codeLines){codeLines.push(line);continue}
const heading=/^(#{1,3})\s+(.+)$/.exec(line);
const bullet=/^\s*[-*]\s+(.+)$/.exec(line);
if(heading){flushParagraph();flushList();const h=document.createElement("h"+heading[1].length);inline(h,heading[2]);fragment.appendChild(h);continue}
if(bullet){flushParagraph();if(!list)list=document.createElement("ul");const li=document.createElement("li");inline(li,bullet[1]);list.appendChild(li);continue}
if(!line.trim()){flushParagraph();flushList();continue}
flushList();paragraph.push(line);
}
flushParagraph();flushList();
if(codeLines){const pre=document.createElement("pre"),code=document.createElement("code");code.textContent=codeLines.join("\n");pre.appendChild(code);fragment.appendChild(pre)}
container.appendChild(fragment);
}
function addMessage(role,content){const box=el("messages");const empty=box.querySelector(".empty");if(empty)empty.remove();const item=document.createElement("div");item.className="msg "+(role==="user"?"user":"assistant");const label=document.createElement("div");label.className="role";label.textContent=role==="user"?"YOU":"MINDCORE";const text=document.createElement("div");renderMarkdown(text,content||"");item.appendChild(label);item.appendChild(text);box.appendChild(item);box.scrollTop=box.scrollHeight}
function createStreamingMessage(){const box=el("messages");const empty=box.querySelector(".empty");if(empty)empty.remove();const item=document.createElement("div");item.className="msg assistant";const label=document.createElement("div");label.className="role";label.textContent="MINDCORE";const text=document.createElement("div");item.appendChild(label);item.appendChild(text);box.appendChild(item);box.scrollTop=box.scrollHeight;return text}
function clearMessages(){el("messages").innerHTML='<div class="empty"><h1>New conversation</h1><p>Send a message to begin. The gateway will save this conversation when it returns a session ID.</p></div>'}
async function loadSessions(){const result=await api("/v1/sessions");const list=el("session-list");list.replaceChildren();(result.data||[]).forEach(function(s){const b=document.createElement("button");b.className="session"+(s.id===sessionId?" active":"");b.textContent=s.id;const small=document.createElement("small");small.textContent=s.message_count+" messages";b.appendChild(small);b.onclick=function(){loadSession(s.id)};list.appendChild(b)})}
async function loadSession(id){try{const result=await api("/v1/sessions/"+encodeURIComponent(id));sessionId=result.session_id;el("session-label").textContent=sessionId;el("messages").replaceChildren();(result.messages||[]).forEach(function(m){if(m.role==="user"||m.role==="assistant")addMessage(m.role,m.content)});await loadSessions()}catch(e){setStatus(e.message,"err")}}
async function loadApprovalHistory(){if(!connected)return;const list=el("approval-history");try{const result=await api("/v1/approvals/history?limit=30");list.replaceChildren();(result.data||[]).forEach(function(item){const row=document.createElement("div");row.className="history-item";const title=document.createElement("strong");title.textContent=item.toolName+" · "+item.outcome;title.className=item.outcome;const detail=document.createElement("div");detail.textContent=item.sessionId+" · "+new Date(item.decidedAt).toLocaleString();row.appendChild(title);row.appendChild(detail);list.appendChild(row)});if(!result.data||!result.data.length){const empty=document.createElement("div");empty.className="history-item";empty.textContent="No completed approvals yet.";list.appendChild(empty)}}catch{list.replaceChildren()}}
async function loadApprovals(){if(!connected)return;const list=el("approval-list");try{const result=await api("/v1/approvals");list.replaceChildren();(result.data||[]).forEach(function(item){const card=document.createElement("div");card.className="approval-card";const title=document.createElement("div");title.className="approval-title";title.textContent=item.toolName+" · "+item.sessionId;const description=document.createElement("div");description.className="approval-description";description.textContent=item.description||"This tool requires explicit approval.";const args=document.createElement("pre");args.className="approval-args";let serialized="";try{serialized=JSON.stringify(item.input,null,2)}catch{serialized="[Unable to display arguments]"}args.textContent=serialized.slice(0,2400);const actions=document.createElement("div");actions.className="approval-actions";const approve=document.createElement("button");approve.className="approve";approve.textContent="Approve";const deny=document.createElement("button");deny.className="danger";deny.textContent="Deny";async function decide(approved){approve.disabled=true;deny.disabled=true;try{await api("/v1/approvals/"+encodeURIComponent(item.id),{method:"POST",body:JSON.stringify({approved:approved})});await loadApprovals();setStatus(approved?"Tool approved":"Tool denied","ok")}catch(e){setStatus(e.message,"err");approve.disabled=false;deny.disabled=false}}approve.onclick=function(){decide(true)};deny.onclick=function(){decide(false)};actions.appendChild(approve);actions.appendChild(deny);card.appendChild(title);card.appendChild(description);card.appendChild(args);card.appendChild(actions);list.appendChild(card)})}catch{list.replaceChildren()}}
async function connect(){try{const health=await fetch("/health");if(!health.ok)throw new Error("Gateway health check failed");const models=await api("/v1/models");modelName=(models.data&&models.data[0]&&models.data[0].id)||"—";el("model-label").textContent="Model: "+modelName;connected=true;await loadSessions();await loadApprovals();await loadApprovalHistory();setStatus("Connected","ok")}catch(e){connected=false;setStatus(e.message,"err")}}
async function send(){if(busy){if(currentController)currentController.abort();return}const prompt=el("prompt").value.trim();if(!prompt)return;busy=true;el("send").disabled=false;el("prompt").disabled=true;el("send").textContent="Stop";el("prompt").value="";addMessage("user",prompt);setStatus("Thinking…");currentController=new AbortController();try{const payload={messages:[{role:"user",content:prompt}],stream:true};if(sessionId)payload.session_id=sessionId;const response=await fetch("/v1/chat/completions",{method:"POST",headers:authHeaders(true),body:JSON.stringify(payload),signal:currentController.signal});if(!response.ok){let message=response.status+" "+response.statusText;try{const body=await response.json();if(body.error&&body.error.message)message=body.error.message}catch{}throw new Error(message)}sessionId=response.headers.get("x-mindcore-session-id")||sessionId;el("session-label").textContent=sessionId||"Conversation";const text=createStreamingMessage();const reader=response.body.getReader();const decoder=new TextDecoder();let buffer="",streamError="";function processFrame(frame){const dataLine=frame.split("\n").find(function(line){return line.startsWith("data:")});if(!dataLine)return;const data=dataLine.slice(5).trim();if(!data||data==="[DONE]")return;try{const chunk=JSON.parse(data);if(chunk.error){streamError=chunk.error.message||"Gateway stream error";text.textContent+="\n"+streamError;return}const delta=chunk.choices&&chunk.choices[0]&&chunk.choices[0].delta&&chunk.choices[0].delta.content;if(delta){text.textContent+=delta;el("messages").scrollTop=el("messages").scrollHeight}}catch{}}while(true){const part=await reader.read();if(part.done)break;buffer+=decoder.decode(part.value,{stream:true}).replace(/\r\n/g,"\n");const frames=buffer.split("\n\n");buffer=frames.pop()||"";frames.forEach(processFrame)}buffer+=decoder.decode();if(buffer.trim())processFrame(buffer);renderMarkdown(text,text.textContent);await loadSessions();await loadApprovals();await loadApprovalHistory();if(streamError)setStatus(streamError,"err");else setStatus("Connected","ok")}catch(e){if(e.name==="AbortError")setStatus("Cancelled","");else{addMessage("assistant","Gateway error: "+e.message);setStatus(e.message,"err")}}finally{busy=false;currentController=null;el("send").disabled=false;el("prompt").disabled=false;el("send").textContent="Send ↗";el("prompt").focus()}}
el("connect").addEventListener("click",connect);el("send").addEventListener("click",send);el("new-chat").addEventListener("click",function(){sessionId=null;el("session-label").textContent="New conversation";clearMessages();loadSessions()});el("delete-session").addEventListener("click",async function(){if(!sessionId)return;try{await api("/v1/sessions/"+encodeURIComponent(sessionId),{method:"DELETE"});sessionId=null;el("session-label").textContent="New conversation";clearMessages();await loadSessions();setStatus("Session deleted","ok")}catch(e){setStatus(e.message,"err")}});
el("prompt").addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send()}});
connect();
setInterval(function(){if(connected){loadApprovals();loadApprovalHistory()}},2500);
})();
</script>
</body>
</html>`;
