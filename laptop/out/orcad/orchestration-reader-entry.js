var __orcadModuleUrl = require("node:url").pathToFileURL(__filename).href;
var ie=Object.defineProperty;var lr=Object.getOwnPropertyDescriptor;var ur=Object.getOwnPropertyNames;var pr=Object.prototype.hasOwnProperty;var _r=(e,t)=>{for(var r in t)ie(e,r,{get:t[r],enumerable:!0})},fr=(e,t,r,n)=>{if(t&&typeof t=="object"||typeof t=="function")for(let o of ur(t))!pr.call(e,o)&&o!==r&&ie(e,o,{get:()=>t[o],enumerable:!(n=lr(t,o))||n.enumerable});return e};var gr=e=>fr(ie({},"__esModule",{value:!0}),e);var Bo={};_r(Bo,{closeOrchestrationReader:()=>oe,handleOrchestrationRead:()=>dr});module.exports=gr(Bo);var ar=require("node:worker_threads");var pe=require("node:fs"),tt=require("node:path");var hr=/SQLITE_(?:BUSY|LOCKED)|database (?:is )?(?:busy|locked)/i;function Fe(e){if(!e||typeof e!="object")return null;let t="errcode"in e?e.errcode:void 0;return typeof t=="number"&&Number.isFinite(t)?t&255:null}function mr(e){return e instanceof Error?e.message:String(e)}function Sr(e){let t=Fe(e);return t===5||t===6?!0:hr.test(mr(e))}function Pe(e){return Sr(e.error)?"contended":Fe(e.error)===14&&e.databaseFileExists?"wal-index-unavailable":"unreadable"}var K=class{readBigInts=!1;row(t){if(!this.readBigInts)for(let r in t){if(!Object.hasOwn(t,r))continue;let n=t[r];typeof n=="bigint"&&(t[r]=this.integer(n))}return t}result(t){return{changes:this.integer(t.changes,!1),lastInsertRowid:this.integer(t.lastInsertRowid,!1)}}integer(t,r=!0){if(this.readBigInts)return BigInt(t);let n=Number(t);if(!Number.isSafeInteger(n)){if(!r)return BigInt(t);throw new RangeError("SQLite integer cannot be represented safely as a JavaScript number")}return n}};var q=0,$e=8,Ke=16,qe=32,Ge=Ke+qe,Je=224,Go=Ge+Je,M,He,Ue,Be,G=0;function je(e,t,r,n,o){let i=Math.min(n.length,r-1),s=o?n.length-i:0;for(let c=0;c<i;c+=1){let u=n.charCodeAt(s+c);e[t+c]=u>126||u<32?63:u}e[t+i]=0}function Xe(){return M!==void 0}function se(e,t,r,n){if(!M)return;let{sequence:o,view:i,bytes:s}=M;Atomics.store(o,q,++G),i.setFloat64($e,r,!0),e!==He&&(je(s,Ke,qe,e,!1),He=e),(t!==Ue||n!==Be)&&(je(s,Ge,Je,t,n),Ue=t,Be=n),Atomics.store(o,q,++G)}function Ye(){if(!M)return;let{sequence:e,view:t}=M;Atomics.store(e,q,++G),t.setFloat64($e,0,!0),Atomics.store(e,q,++G)}var Er=performance.timeOrigin,ae=!1,w=8,de=Array.from({length:w},()=>""),ce=Array.from({length:w},()=>""),ze=Array.from({length:w},()=>0),Ve=Array.from({length:w},()=>-1),k=0,kr="",Ar="",Rr=0,Tr=-1,le=0,yr,Qe=0;function Ze(){if(typeof process.threadCpuUsage!="function")return-1;let{user:e,system:t}=process.threadCpuUsage();return(e+t)/1e3}var et=-2,wr="fd";function O(e,t){if(!ae&&!Xe())return et;let r=performance.now();if(k<w){let n=k-1,o=t===wr&&n>=0&&ue(de[n])?ce[n]:t,i=Er+r;de[k]=e,ce[k]=o,ze[k]=i,Ve[k]=ae?Ze():-1,se(e,o,i,ue(e))}return k+=1,r}function b(e,t,r){if(e===et)return;k-=1;let n=k>=0&&k<w?Ve[k]:-1;if(k===0)Ye();else if(k<w){let o=k-1,i=de[o];se(i,ce[o],ze[o],ue(i))}if(ae){let o=performance.now(),i=o-Math.max(e,Qe);if(i>0&&i>le){let s=n>=0?Ze():-1,c=n>=0&&s>=0?Math.max(0,s-n):void 0;Or(t,r,e,o,c)}}}function Or(e,t,r,n,o){let i=n-Math.max(r,Qe);i>0&&i>le&&(kr=e,Ar=t,Rr=r,Tr=n-r,le=i,yr=o)}function ue(e){return e==="fsync"||e.startsWith("fs.")}var br=64*1024;function Ir(e){let t=0;for(let r=0;r<e.length;r+=1){let n=e[r];if(t+=typeof n=="string"?n.length:ArrayBuffer.isView(n)?n.byteLength:0,t>br)return!0}return!1}var J=class{constructor(t,r="",n=""){this.prepare=t;this.database=r;this.sql=n;this.statement=this.prepareStatement()}prepare;database;sql;integers=new K;statement;prepareStatement(){let t=this.prepare();return t.setReadBigInts(!0),t}execution(t){return Ir(t)?this.prepareStatement():this.statement}all(...t){let r=O(this.database,this.sql),n;try{n=this.execution(t).all(...t)}finally{b(r,this.database,this.sql)}if(!this.integers.readBigInts)for(let o=0;o<n.length;o+=1)this.integers.row(n[o]);return n}get(...t){let r=O(this.database,this.sql),n;try{n=this.execution(t).get(...t)}finally{b(r,this.database,this.sql)}return n===void 0?void 0:this.integers.row(n)}run(...t){let r=O(this.database,this.sql);try{return this.integers.result(this.execution(t).run(...t))}finally{b(r,this.database,this.sql)}}*iterate(...t){let r,n=!1;try{for(r=this.execution(t).iterate(...t),t.length=0;;){let o=O(this.database,this.sql),i;try{i=r.next()}finally{b(o,this.database,this.sql)}if(i.done){n=!0;break}yield this.integers.row(i.value)}}finally{n||r?.return?.(),r=void 0,t.length=0}}setReadBigInts(t){this.integers.readBigInts=t}};var Nr=256,Cr=/\(\s*\*\s*\)/g,xr=/^\s*PRAGMA\b/i,Lr=/\b(?:ALTER|CREATE|DROP|REINDEX|VACUUM|ATTACH|DETACH)\b/i;function Wr(e){return!xr.test(e)&&!e.replace(Cr,"").includes("*")}function vr(){if(typeof process.getBuiltinModule!="function")throw new Error("node:sqlite is unavailable in this Node.js runtime");let e=process.getBuiltinModule("node:sqlite");if(!Dr(e))throw new Error("node:sqlite is unavailable in this Node.js runtime");return e.DatabaseSync}function Dr(e){return typeof e=="object"&&e!==null&&"DatabaseSync"in e&&typeof e.DatabaseSync=="function"}function Mr(e){return typeof e=="object"&&e!==null&&"backup"in e&&typeof e.backup=="function"}var _e=class{db;readOnly;statementCache=new Map;lastPreparedSql;lastPreparedStmt;label;constructor(t,r={}){if(this.label=(0,tt.basename)(String(t)),this.readOnly=r.readonly===!0,r.fileMustExist&&t!==":memory:"&&!(0,pe.existsSync)(t))throw new Error(`SQLite database does not exist: ${String(t)}`);let n=vr(),o=i=>new n(t,{readOnly:i,timeout:r.timeout});if(this.db=o(r.readonly),"bun"in process.versions&&r.readonly===!0&&this.isWalIndexMissing()&&(0,pe.existsSync)(t)){let i;try{i=o(!1),i.exec("PRAGMA schema_version"),this.readHeader()}catch{}finally{i?.close()}}}readHeader(){this.applyPragma("schema_version")}isWalIndexMissing(){try{return this.readHeader(),!1}catch(t){return Pe({error:t,databaseFileExists:!0})==="wal-index-unavailable"}}exec(t){Lr.test(t)&&(this.statementCache.clear(),this.lastPreparedSql=void 0,this.lastPreparedStmt=void 0);let r=O(this.label,t);try{this.db.exec(t)}finally{b(r,this.label,t)}}function(t,r){this.db.function(t,r)}prepare(t){if(t===this.lastPreparedSql&&this.lastPreparedStmt!==void 0)return this.lastPreparedStmt;let r=this.statementCache.get(t);if(r)return this.statementCache.delete(t),this.statementCache.set(t,r),this.lastPreparedSql=t,this.lastPreparedStmt=r,r;let n=new J(()=>this.db.prepare(t),this.label,t);if(Wr(t)){if(this.statementCache.size>=Nr){let o=this.statementCache.keys().next().value;o!==void 0&&this.statementCache.delete(o)}this.statementCache.set(t,n),this.lastPreparedSql=t,this.lastPreparedStmt=n}return n}pragma(t,r){return this.applyPragma(t,r)}applyPragma(t,r){let n=this.prepare(`PRAGMA ${t}`);if(r?.simple){let o=n.get();return o?Object.values(o)[0]:void 0}return n.all()}get isTransaction(){return this.db.isTransaction}async backup(t,r){if(this.db.isTransaction)throw new Error("SQLite backup requires an idle database connection");let n=typeof process.getBuiltinModule=="function"?process.getBuiltinModule("node:sqlite"):void 0;if(!Mr(n))throw new Error("Asynchronous SQLite backup is unavailable in this Node.js runtime");await n.backup(this.db,t,r??{})}close(){if(this.statementCache.clear(),this.lastPreparedSql=void 0,this.lastPreparedStmt=void 0,"bun"in process.versions&&!this.readOnly)try{this.applyPragma("busy_timeout = 0"),this.applyPragma("wal_checkpoint(TRUNCATE)")}catch{}"bun"in process.versions&&Pr(),this.db.close()}};function Fr(e){if(typeof e!="object"||e===null||!("Bun"in e))return!1;let t=e.Bun;return typeof t=="object"&&t!==null&&"gc"in t&&typeof t.gc=="function"}function Pr(){let e=globalThis;Fr(e)&&e.Bun.gc(!0)}var rt=_e;function Hr(e){typeof e!="number"&&e.unref?.()}var X=class{constructor(t=3e4){this.delayMs=t;this.quietWindowMs=t}delayMs;timer=null;lastActivityAt=0;scheduledFireAt=0;quietWindowMs;getDb=null;clear(){this.getDb=null,this.scheduledFireAt=0,this.timer!==null&&(clearTimeout(this.timer),this.timer=null)}schedule(t,r=this.delayMs){let n=Date.now();this.getDb=t,this.lastActivityAt=n;let o=Math.max(0,r),i=this.timer===null||o<=0||this.quietWindowMs<=0&&o>0||n+o<this.scheduledFireAt;this.quietWindowMs=o,i&&(this.timer!==null&&(clearTimeout(this.timer),this.timer=null),this.arm(o,n))}arm(t,r=Date.now()){this.scheduledFireAt=r+t,this.timer=setTimeout(()=>{this.timer=null,this.scheduledFireAt=0;let n=this.getDb;if(!n)return;let o=Date.now(),i=this.quietWindowMs-(o-this.lastActivityAt);if(i>0){this.arm(Math.min(i,this.quietWindowMs),o);return}this.getDb=null;let s=n();if(!(!s||s.isTransaction))try{s.pragma("shrink_memory")}catch{}},t),Hr(this.timer)}};var he=require("node:v8"),S=require("node:worker_threads");var L=require("node:fs"),Ur=256*1024;function nt(e,t){((0,L.statSync)(e,{throwIfNoEntry:!1})?.size??0)>Ur&&(0,L.renameSync)(e,`${e}.1`),(0,L.appendFileSync)(e,`${JSON.stringify(t)}
`)}var Br=Object.getOwnPropertyDescriptor(Map.prototype,"size")?.get,jr=Object.getOwnPropertyDescriptor(Set.prototype,"size")?.get,$r=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,"byteLength")?.get,Kr=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype),"byteLength")?.get,qr=Object.getOwnPropertyDescriptor(DataView.prototype,"byteLength")?.get,Gr=Map.prototype.entries,Jr=Set.prototype.values;function ot(e){let t=0,r=0,n=0,o=0,i=0,s=!1,c=new Set,u=[[e,1]],l=(a,d)=>u.length>=2048||++i>16384?(s=!0,!1):(u.push([a,d]),!0);for(;u.length>0;){if(o>=2048){s=!0;break}o+=1;let[a,d]=u.pop();if(n=Math.max(n,d),typeof a=="string"){r+=a.length;continue}if(a===null||typeof a!="object"){r+=8;continue}if(c.has(a))continue;if(c.add(a),a instanceof ArrayBuffer){r+=Number($r?.call(a)??0);continue}if(ArrayBuffer.isView(a)){r+=Number((a instanceof DataView?qr:Kr)?.call(a)??0);continue}if(a instanceof Map){t+=Number(Br?.call(a)??0);for(let[h,f]of Gr.call(a))if(!l(h,d+1)||!l(f,d+1))break;continue}if(a instanceof Set){t+=Number(jr?.call(a)??0);for(let h of Jr.call(a))if(!l(h,d+1))break;continue}if(Array.isArray(a)){t+=a.length,s||=a.length>2048;for(let h=0;h<Math.min(a.length,2048);h+=1){let f=Object.getOwnPropertyDescriptor(a,h);if(f&&"value"in f&&!l(f.value,d+1))break}continue}let _=Object.keys(a);_.length>64&&(t+=_.length,s||=_.length>2048);for(let h of _){let f=Object.getOwnPropertyDescriptor(a,h);if(f&&"value"in f&&(r+=h.length,!l(f.value,d+1)))break}}return{kind:Xr(e),items:t,bytes:r,depth:n,truncated:s}}function it(e){return e.bytes>=16777216||e.items>=5e4||e.depth>=100||e.truncated&&(e.bytes>=4194304||e.items>=1e4)}function Xr(e){if(e===null||typeof e!="object")return typeof e;for(let t of["type","kind","command","op"]){let r=Object.getOwnPropertyDescriptor(e,t)?.value;if(typeof r=="string")return r.slice(0,64)}return"object"}var Yr="orca.worker-send-ledger.v1",zr="orca.worker-large-send-log.v1",Vr=48,fe=192,F=40,Qr=0,Zr=4,st=8,en=16,tn=24,rn=32,at=40,nn=48,on=56,ct=64,lt=ct+F,ut=lt+F,dt=ut+F,pt=process.versions.bun!==void 0;function sn(){let e=(0,S.getEnvironmentData)(Yr);return e instanceof SharedArrayBuffer?e:void 0}function an(e){return(e*fe+Qr)/4}function ge(e,t,r){for(let n=0;n<F;n+=1){let o=n<F-1&&n<r.length?r.charCodeAt(n):0;e.setUint8(t+n,o>126||o<32&&o!==0?63:o)}}function dn(e,t){let r=new Int32Array(e);for(let n=0;n<Vr;n+=1)if(Atomics.compareExchange(r,an(n),0,t)===0)return n}function _t(e){let t=S.parentPort,r=sn();if(S.isMainThread||!t||!r)return;let n=dn(r,S.threadId);if(n===void 0)return;let o=new DataView(r,n*fe,fe),i=cn(e);ge(o,ct,i);let s=(0,S.getEnvironmentData)(zr),c=t.postMessage;Object.defineProperty(t,"postMessage",{configurable:!0,writable:!0,value:(...u)=>{try{let l=ot(u[0]);ln(o,l),typeof s=="string"&&it(l)&&un(s,i,l)}catch{}c.call(t,...u)}})}function cn(e){return typeof S.threadName=="string"&&S.threadName.startsWith("orca")?S.threadName:e}function ln(e,t){e.setFloat64(st,e.getFloat64(st,!0)+1,!0),e.setFloat64(en,Date.now(),!0),e.setFloat64(tn,t.bytes,!0),e.setFloat64(dt,e.getFloat64(dt,!0)+t.bytes,!0),e.setFloat64(rn,t.items,!0),e.setInt32(Zr,t.depth,!0),e.setInt32(on,t.truncated?1:0,!0),ge(e,lt,t.kind),t.bytes>e.getFloat64(at,!0)&&(e.setFloat64(at,t.bytes,!0),ge(e,ut,t.kind)),pt||e.setFloat64(nn,(0,he.getHeapStatistics)().used_heap_size,!0)}function un(e,t,r){nt(e,{at:new Date().toISOString(),pid:process.pid,role:t,threadId:S.threadId,...r,heapUsedMB:pt?0:Math.round((0,he.getHeapStatistics)().used_heap_size/2**20)})}function me(e,t){if(t<=0)return"";if(e.length<=t)return e;let r=pn(e.charCodeAt(t-1))?t-1:t;return e.slice(0,r)}function pn(e){return e>=55296&&e<=56319}var fn=280,ft=50;function gt(e){let t=e;try{let n=JSON.parse(e);if(n&&typeof n=="object"){let o="subject"in n?n.subject:null,i="body"in n?n.body:null;t=typeof i=="string"&&i.trim()?i:typeof o=="string"?o:""}}catch{}return me(t.trim(),fn)||null}function gn(e){return e==null||e==="unsupervised"}function Se(e){let{attemptOutcome:t,workerState:r,dispatchStatus:n}=e;return r==="stopped"&&t!=="succeeded"&&t!=="failed"?"stopped":t&&t!=="outcome_unknown"?t:r==="succeeded"?"succeeded":r==="failed"||n==="failed"||n==="circuit_broken"?"failed":n==="completed"&&gn(r)?"succeeded":n==="pending"||n==="dispatched"?"in_progress":t??"in_progress"}function hn(e){let t=new Map;for(let r of e){let n=t.get(r.facet);(!n||n.sequence<r.sequence)&&t.set(r.facet,r)}return t}function mn(e){return e.authorityClock==="execution"?e.executionReceivedAt??null:e.homeReceivedAt}function Sn(e,t,r){if(!e)return{status:"never"};let n=mn(e),o=e.authorityClock==="execution"?t.execution:t.home;if(n===null||o===void 0)return{status:"unverifiable",clock:e.authorityClock};if(n-o>5e3)return{status:"future",clock:e.authorityClock,observedAt:n};let i=Math.max(0,o-n);return{status:i<=r?"fresh":"stale",clock:e.authorityClock,observedAt:n,ageMs:i}}function En(e,t,r){let n=Sn(e,t,r);if(!e)return{status:"unverifiable",reason:"never observed",freshness:n};let o=e.payload;return o.status==="exited"?{status:"exited",freshness:n}:o.status==="unverifiable"?{...o,freshness:n}:n.status!=="fresh"?{status:"unverifiable",reason:`live observation is ${n.status}`,freshness:n}:{...o,freshness:n}}function kn(e){return e.processTurn?.turn==="finished"||e.processTurn?.process==="stopped"||e.liveness.status==="exited"?{outcome:"finished_unverified",source:"observation",reason:"execution finished without an accepted worker report"}:e.liveness.status==="live"?{outcome:"in_progress",source:"observation",reason:null}:{outcome:"outcome_unknown",source:"none",reason:"execution outcome is unverified"}}function An(e){return e?.status==="accepted"?e.outcome:null}function ht(e){let t=hn(e.facts),r=t.get("process_turn")?.payload,n=t.get("artifact_git")?.payload,o=t.get("worker_report")?.payload,i=t.get("coordinator_ack")?.payload,s=En(t.get("liveness"),e.authorityNow,e.freshAfterMs??6e4),c=An(o??null),u=t.get("outcome")?.payload,l=kn({processTurn:r??null,liveness:s}),a=c??u?.outcome??l.outcome,d=c?"worker_report":u?"additive_fact":l.source,_=c?null:u?.reason??l.reason,h=e.activeSibling??!1;return{dispatchId:e.dispatchId,taskId:e.taskId,outcome:a,taskOutcome:h&&a!=="in_progress"?"outcome_unknown":a,outcomeSource:d,outcomeReason:_,activeSibling:h,processTurn:r??null,artifactGit:n??null,workerReport:o??null,coordinatorAcknowledgment:i??null,liveness:s}}var T=class extends Error{code;data;constructor(t,r,n){super(r),this.name="OrchestrationError",this.code=t,this.data=n}};function mt(e){return{id:e.id,dispatchId:e.dispatch_id,taskId:e.task_id,sequence:e.sequence,authorityId:e.authority_id,authorityClock:e.authority_clock,facet:e.facet,payload:JSON.parse(e.payload),sourceObservedAt:e.source_observed_at,executionReceivedAt:e.execution_received_at,homeReceivedAt:e.home_received_at,createdAt:e.created_at}}function St(e,t){return`SELECT 1 FROM dispatch_contexts active
     JOIN worker_dispatches sibling ON sibling.dispatch_id = active.id
     WHERE active.task_id = ${e} AND active.id != ${t}
       AND active.status IN ('pending', 'dispatched')
       AND sibling.state NOT IN ('failed', 'succeeded', 'stopped', 'abandoned')`}var Rn=["id","objective","home_database","coordinator_handle","coordinator_pane_key","coordinator_orca_session_id","coordinator_orca_session_id_generation","consumer_generation","legacy","created_at","updated_at"],Ee=["id","run_id","parent_id","created_by_terminal_handle","created_by_pane_key","created_by_process_incarnation","created_by_run_generation","task_title","display_name","spec","status","deps","result","created_at","completed_at"],Tn=["id","run_id","task_id","contract_version","launch_token_hash","assignee_handle","assignee_pane_key","assignee_orca_session_id","capability_hash","process_incarnation","capability_revoked_at","retry_of_dispatch_id","creator_dispatch_id","creator_handle","creator_pane_key","creator_orca_session_id","host_scope","status","failure_count","last_failure","termination_reason","depth","consumer_generation","dispatched_at","completed_at","created_at","last_heartbeat_at","progress_note","progress_updated_at","follow_up_of_dispatch_id","follow_up_mail_at","creator_turn_source","origin_ref","for_message_id","chat_lineage","brief_fetched_at","brief_context","acts_for","starter_person"],yn=["dispatch_id","runtime_epoch","state","stage","worktree_id","agent_terminal_handle","setup_state","effects","residual_resources","start_options","last_error","created_at","updated_at"],ke=["id","origin_dispatch_id","owner_dispatch_id","prior_owner_dispatch_ids","worktree_id","terminal_handle","pane_key","process_incarnation","endpoint_id","endpoint_incarnation","host_scope","ownership_state","release_state","retained_reason","release_requested_at","release_completed_at","release_error","recovery_attempt_count","last_recovery_at","archive_source","archive_status","auto_release_at","auto_release_dispatch_id","created_at","updated_at","resume_session"],wn=["id","dispatch_id","task_id","sequence","authority_id","authority_clock","facet","payload","source_observed_at","execution_received_at","home_received_at","created_at"],On=["home_run_id","dispatch_id","task_id","home_peer_fingerprint","protocol_version","runtime_epoch","capability_hash","pane_key","process_incarnation","state","stage","worktree_id","terminal_handle","setup_state","effects","residual_resources","to_worker_imported_sequence","depth","consumer_generation","last_error","created_at","updated_at"];function A(e,t){return e.map(r=>t?`${t}.${r}`:r).join(", ")}var Si=A(Rn),Ae=A(Tn),Et=A(yn),I=A(ke),kt=A(wn),Ei=A(On);function P(){return e=>A(e)}var ki=P()(["id","run_id","delivery_contract","from_handle","to_handle","subject","body","type","priority","thread_id","payload","read","sequence","created_at","delivered_at","sender_pane_key","answer_sender_snapshot","reply_to","whole_offer_operation_id","pointer_enter_pending","pointer_pty_id","pointer_process_incarnation"]),Ai=P()(["id","run_id","mailbox_handle","consumer_generation","message_ids","status","created_at","acknowledged_at"]),Ri=P()(["caller_fingerprint","request_id","method","payload_hash","state","receipt","created_at","updated_at"]),Ti=P()(["source_run_id","adopted_run_id","scheduler_state_lost","adopted_at"]),Re=P()(["dispatch_id","environment_id","environment_name","peer_fingerprint","remote_runtime_epoch","protocol_version","remote_worktree_id","remote_terminal_handle","to_home_imported_sequence","to_home_acknowledged_sequence","home_auto_release_at","home_auto_release_state","created_at","updated_at"]);function W(e,t){let r=[...new Set(t)];if(r.length===0)return new Map;let n=JSON.stringify(r),o=e.db.prepare(`SELECT d.id AS dispatch_id, d.task_id, d.status AS dispatch_status,
              d.termination_reason, w.state AS worker_state, w.stage AS worker_stage,
              t.parent_id AS parent_task_id,
              r.id AS resource_id, r.host_scope, r.release_state,
              EXISTS (
                SELECT 1 FROM question_threads q
                 WHERE q.dispatch_id = d.id AND q.status = 'pending'
              ) AS pending_input,
              EXISTS (
                SELECT 1 FROM decision_gates g
                 WHERE g.task_id = d.task_id AND g.status = 'pending'
              ) AS pending_approval,
              EXISTS (
                SELECT 1 FROM messages m
                 WHERE m.run_id = d.run_id AND m.to_handle = 'dispatch:' || d.id
                   AND m.read = 0 AND m.delivery_contract = 'current_delivery'
              ) AS pending_guidance,
              EXISTS (${St("d.task_id","d.id")}) AS active_sibling
         FROM dispatch_contexts d
         LEFT JOIN worker_dispatches w ON w.dispatch_id = d.id
         LEFT JOIN tasks t ON t.id = d.task_id AND t.run_id = d.run_id
         LEFT JOIN worker_terminal_resources r ON r.owner_dispatch_id = d.id
        WHERE d.id IN (SELECT value FROM json_each(?))`).all(n),i=e.db.prepare(`SELECT ${kt} FROM attempt_observation_facts
        WHERE rowid IN (
          SELECT (SELECT rowid FROM attempt_observation_facts
            WHERE dispatch_id = requested.value AND facet = facets.value
            ORDER BY sequence DESC LIMIT 1)
          FROM json_each(?) requested, json_each('["process_turn","artifact_git","worker_report","coordinator_ack","liveness","outcome"]') facets
        )
        ORDER BY dispatch_id, sequence, rowid`).all(n),s=new Map;for(let c of i){let u=s.get(c.dispatch_id)??[];u.push(mt(c)),s.set(c.dispatch_id,u)}return new Map(o.map(c=>{let u=new Map;for(let l of s.get(c.dispatch_id)??[]){let a=u.get(l.facet);(!a||a.sequence<l.sequence)&&u.set(l.facet,l)}return[c.dispatch_id,{row:c,observations:[...u.values()]}]}))}function Te(e,t){let{row:r,observations:n}=e;return{outcome:ht({dispatchId:r.dispatch_id,taskId:r.task_id,facts:n,activeSibling:r.active_sibling===1,authorityNow:{home:t}}).taskOutcome,pendingInput:r.pending_input===1,pendingGuidance:r.pending_guidance===1,pendingApproval:r.pending_approval===1,terminationReason:r.termination_reason,isRoot:r.parent_task_id===null,workerState:r.worker_state,workerStage:r.worker_stage,dispatchStatus:r.dispatch_status,...r.resource_id===null?{}:{hostScope:r.host_scope,releaseState:r.release_state}}}function At(e,t){return new Map([...e].map(([r,n])=>[r,Te(n,t)]))}var Y=["succeeded","failed","stopped","abandoned"],ye=["succeeded","failed"];function Tt(e){let{resource:t}=e;return t?t.release_state==="released"?"released":t.release_state==="unknown"?"release_unknown":t.release_state==="requested"||t.release_state==="releasing"?"release_pending":t.ownership_state!=="owned"||t.release_state==="retained"?"retained":e.workerState!=="unsupervised"&&ye.includes(e.workerState)?"reclaimable":e.workerState!=="unsupervised"&&Y.includes(e.workerState)?"retained":"active":e.agentTerminalHandle?"retained":null}var we="release_state = 'retained' AND retained_reason = 'user_kept'";var yt="auto_release_at IS NOT NULL AND auto_release_dispatch_id = owner_dispatch_id AND ownership_state = 'owned' AND release_state = 'not_requested'";function bn(e){let t="COALESCE(w.created_at, d.created_at)",r=[],n=[];return e.runId&&(r.push("d.run_id = ?"),n.push(e.runId)),e.snapshot&&("databaseId"in e.snapshot?(r.push("d.rowid <= ?"),n.push(e.snapshot.databaseId)):(r.push(`(${t} < ? OR (${t} = ? AND d.id <= ?))`),n.push(e.snapshot.createdAt,e.snapshot.createdAt,e.snapshot.dispatchId))),{where:r,values:n}}var Oe=`(SELECT f.id FROM dispatch_contexts f
   WHERE r.id IS NULL AND f.follow_up_of_dispatch_id = d.id
     AND f.process_incarnation = d.process_incarnation AND f.host_scope IS d.host_scope)`,H=`${Oe} IS NOT NULL`,In=`CASE
  WHEN r.id IS NULL THEN
    CASE
      WHEN NULLIF(COALESCE(w.agent_terminal_handle, d.assignee_handle), '') IS NOT NULL
        AND NOT (${H})
      THEN 'retained'
      ELSE NULL
    END
  WHEN r.release_state = 'released' THEN 'released'
  WHEN r.release_state = 'unknown' THEN 'release_unknown'
  WHEN r.release_state IN ('requested', 'releasing') THEN 'release_pending'
  WHEN r.ownership_state <> 'owned' OR r.release_state = 'retained' THEN 'retained'
  WHEN w.state IN ('succeeded', 'failed') THEN 'reclaimable'
  WHEN w.state IN ('stopped', 'abandoned') THEN 'retained'
  ELSE 'active'
END`,Nn={released:"r.release_state = 'released'",release_unknown:"r.release_state = 'unknown'",release_pending:"r.release_state IN ('requested', 'releasing')",reclaimable:"r.release_state = 'not_requested' AND r.ownership_state = 'owned' AND w.state IN ('succeeded', 'failed')",active:"r.release_state = 'not_requested' AND r.ownership_state = 'owned' AND COALESCE(w.state, 'unsupervised') NOT IN ('succeeded', 'failed', 'stopped', 'abandoned')"},Cn=`(
  (r.id IS NULL AND NULLIF(COALESCE(w.agent_terminal_handle, d.assignee_handle), '') IS NOT NULL AND NOT (${H}))
  OR (
    r.id IS NOT NULL
    AND r.release_state NOT IN ('released', 'unknown', 'requested', 'releasing')
    AND (
      r.ownership_state <> 'owned'
      OR r.release_state = 'retained'
      OR w.state IN ('stopped', 'abandoned')
    )
  )
)`;function wt(e,t,r,n){let o=n===void 0?"":" LIMIT ?",i=n===void 0?t:[...t,n];if(r!=="retained"){let u=[Nn[r],...e];return this.db.prepare(`SELECT d.rowid AS database_id
           FROM worker_terminal_resources r
           JOIN dispatch_contexts d ON d.id = r.owner_dispatch_id
           LEFT JOIN worker_dispatches w ON w.dispatch_id = d.id
          WHERE ${u.join(" AND ")}
          ORDER BY d.rowid DESC${o}`).all(...i).map(a=>a.database_id)}let s=[Cn,...e];return this.db.prepare(`SELECT d.rowid AS database_id
         FROM dispatch_contexts d
         LEFT JOIN worker_dispatches w ON w.dispatch_id = d.id
         LEFT JOIN worker_terminal_resources r ON r.owner_dispatch_id = d.id
        WHERE ${s.join(" AND ")}
        ORDER BY d.rowid DESC${o}`).all(...i).map(u=>u.database_id)}function z(e={}){let{where:t,values:r}=bn(e),n=this.db.prepare(`SELECT ${In} AS terminal_state, COUNT(*) AS row_count
         FROM dispatch_contexts d
         LEFT JOIN worker_dispatches w ON w.dispatch_id = d.id
         LEFT JOIN worker_terminal_resources r ON r.owner_dispatch_id = d.id
        ${t.length>0?`WHERE ${t.join(" AND ")}`:""}
        GROUP BY terminal_state`).all(...r),o={},i=0;for(let s of n)i+=s.row_count,s.terminal_state&&(o[s.terminal_state]=s.row_count);return{total:e.terminalState?o[e.terminalState]??0:i,counts:o}}function Ot(e){if(e.length===0)return new Map;let t=this.db.prepare(`SELECT p.dispatch_id, p.resource_id FROM worker_terminal_resource_prior_owners p
         JOIN worker_terminal_resources r ON r.id = p.resource_id
        WHERE p.dispatch_id IN (SELECT value FROM json_each(?))
        ORDER BY r.updated_at ASC`).all(JSON.stringify(e)),r=[...new Set(t.map(s=>s.resource_id))];if(r.length===0)return new Map;let n=this.db.prepare(`SELECT ${I} FROM worker_terminal_resources
        WHERE id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(r)),o=new Map(n.map(s=>[s.id,s])),i=new Map;for(let s of t){let c=o.get(s.resource_id);c&&i.set(s.dispatch_id,c)}return i}function bt(e){if(e.length===0)return new Map;let t=this.db.prepare(`SELECT ${I} FROM worker_terminal_resources
         WHERE owner_dispatch_id IN (SELECT value FROM json_each(?))`).all(JSON.stringify(e));return new Map(t.map(r=>[r.owner_dispatch_id,r]))}function V(e){let t=this.db.prepare(`SELECT MAX(d.rowid) AS database_id
         FROM dispatch_contexts d
        ${e?"WHERE d.run_id = ?":""}`).get(...e?[e]:[]);return t.database_id===null?null:{databaseId:t.database_id}}function be(e){let t=this.db.prepare(`SELECT d.id AS dispatch_id, d.rowid AS database_id,
              COALESCE(w.created_at, d.created_at) AS created_at
         FROM dispatch_contexts d
         LEFT JOIN worker_dispatches w ON w.dispatch_id = d.id
        WHERE d.id = ?`).get(e);return t?{createdAt:t.created_at,dispatchId:t.dispatch_id,databaseId:t.database_id}:null}function It(e){try{let t=JSON.parse(e);return Array.isArray(t)&&t.every(r=>typeof r=="string")?t:null}catch{return null}}var xn=`CREATE TABLE IF NOT EXISTS worker_terminal_release_attempts (
  resource_id TEXT PRIMARY KEY,
  attempt     INTEGER NOT NULL
)`,Nt="trg_worker_terminal_release_attempts_delete",Ln=`CREATE TRIGGER ${Nt}
AFTER DELETE ON worker_terminal_resources
BEGIN
  DELETE FROM worker_terminal_release_attempts WHERE resource_id = OLD.id;
END`,Hi=`
${xn};
DROP TRIGGER IF EXISTS ${Nt};
${Ln};
DELETE FROM worker_terminal_release_attempts
 WHERE resource_id NOT IN (SELECT id FROM worker_terminal_resources);
`;var Ct=2*6e4;var xt=ye.map(e=>`'${e}'`).join(", "),vn=`(
  EXISTS (
    SELECT 1 FROM worker_dispatches w
     WHERE w.dispatch_id = worker_terminal_resources.owner_dispatch_id
       AND w.state IN (${xt})
  )
  OR EXISTS (
    SELECT 1 FROM remote_dispatch_attachments a
     WHERE a.dispatch_id = worker_terminal_resources.owner_dispatch_id
       AND a.state IN (${xt})
  )
)`;var zi=`SELECT MIN(at) AS at FROM (
  SELECT MIN(auto_release_at) AS at FROM worker_terminal_resources INDEXED BY idx_worker_terminal_resources_auto_release
   WHERE ${yt}
  UNION ALL
  SELECT MIN(home_auto_release_at) FROM federated_dispatches
   WHERE home_auto_release_state = 'armed' AND home_auto_release_at IS NOT NULL
)`;var ls=`ownership_state = 'owned' AND ${we}`;function Lt(e){return e.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}var Mn='"${ORCA_CLI_COMMAND:-orca}"',Fn=String.raw`(?:^|[;&|(\n])(?:[ \t]*(?:(?:if|then|elif|else|do|while|until|!|\{)(?=[ \t])|[A-Za-z_]\w*=(?:[^\s;&|()'"\\]|\\.|'[^']*'|"(?:\\[\s\S]|[^"\\])*")*(?=[ \t])|timeout[ \t]+[^\s;&|()'"]+(?=[ \t])))*[ \t]*`,Ds=new RegExp(String.raw`(${Fn})${Lt(Mn)}|'[^']*(?:'|$)|"(?:\\[\s\S]|[^"\\])*(?:"|$)|\\[\s\S]`,"g");var Pn=["success","failure","cancellation","superseded"],ma=[...Pn,"interruption","unconfirmed"];function Ie(e){return e.agentTerminalHandle?e.paneKey?{kind:"pane_and_terminal",paneKey:e.paneKey,terminalHandle:e.agentTerminalHandle}:{kind:"terminal_only",terminalHandle:e.agentTerminalHandle}:{kind:"unidentifiable"}}function N(e){if(!e)return{kind:"absent"};let t;try{t=JSON.parse(e)}catch{return e.startsWith("local:")?{kind:"local",id:"local",scope:null}:{kind:"unreadable"}}if(!t||typeof t!="object")return{kind:"unreadable"};let r=t,n=typeof r.hostId=="string"?r.hostId:null,o=typeof r.targetId=="string"&&r.targetId.length>0?r.targetId:null;if(r.kind==="local")return{kind:"local",id:n??"local",scope:n==="local"?{kind:"local",hostId:"local"}:null};if(r.kind==="wsl"&&n==="local"){let i=typeof r.distro=="string"&&r.distro.length>0?r.distro:null;return{kind:"local",id:"local",scope:i?{kind:"wsl",hostId:"local",distro:i}:null}}return r.kind==="ssh"&&o?{kind:"remote",id:o,targetId:o,scope:{kind:"ssh",targetId:o}}:typeof r.kind=="string"?{kind:"remote",id:o??n??r.kind,targetId:o,scope:null}:{kind:"unreadable"}}var Ne=new Set(["succeeded","failed","stopped","abandoned"]);var U=100;var Bn=[...Ne].map(e=>`'${e}'`).join(", "),Wt=`d.id AS dispatch_id, d.rowid AS database_id,
    CASE WHEN ${H} THEN NULL
      ELSE COALESCE(w.agent_terminal_handle, d.assignee_handle) END AS agent_terminal_handle,
    CASE WHEN ${H} THEN NULL
      ELSE COALESCE(r.pane_key, d.assignee_pane_key) END AS pane_key,
    (d.status IN ('pending', 'dispatched')
      OR EXISTS (SELECT 1 FROM attempt_observation_facts f
                  WHERE f.dispatch_id = d.id AND f.facet = 'liveness')) AS may_run,
    ((COALESCE(w.state, 'unsupervised') NOT IN (${Bn})
       AND w.stage IS NOT 'released' AND r.release_state IS NOT 'released'
       AND NOT (d.status = 'completed' AND w.dispatch_id IS NULL AND r.id IS NULL))
     OR (r.ownership_state = 'owned' AND r.release_state IS NOT 'released'
         AND r.release_state IS NOT 'retained')) AS may_owe_action`,vt=`LEFT JOIN worker_dispatches w ON w.dispatch_id = d.id
    LEFT JOIN worker_terminal_resources r ON r.owner_dispatch_id = d.id`,jn=`WITH seed(id) AS (
    SELECT id FROM dispatch_contexts
     WHERE run_id = ?1 AND status IN ('pending', 'dispatched', 'failed', 'circuit_broken')
    UNION ALL SELECT dispatch_id FROM worker_dispatches
     WHERE state IN ('starting', 'ready', 'start_unknown', 'stopping', 'stop_unknown')
    UNION ALL SELECT owner_dispatch_id FROM worker_terminal_resources
     WHERE release_state IN ('not_requested', 'requested', 'releasing', 'unknown')
       AND ownership_state = 'owned'
    UNION ALL SELECT r.owner_dispatch_id FROM worker_terminal_resources r
     WHERE r.release_state IN ('not_requested', 'requested', 'releasing', 'unknown', 'retained')
       AND NOT EXISTS (SELECT 1 FROM worker_dispatches w WHERE w.dispatch_id = r.owner_dispatch_id)
    UNION ALL SELECT dispatch_id FROM attempt_observation_facts WHERE facet = 'liveness')
  SELECT ${Wt}
    FROM seed CROSS JOIN dispatch_contexts d ON d.id = seed.id AND d.run_id = ?1
    ${vt}`,$n=`WITH ranked AS (
    SELECT rowid AS database_id, ROW_NUMBER() OVER (ORDER BY rowid DESC) - 1 AS position
      FROM dispatch_contexts WHERE run_id = ?2 AND rowid >= ?3)
  SELECT database_id, position FROM ranked
   WHERE database_id IN (SELECT value FROM json_each(?1))`,Kn=`SELECT rowid AS database_id FROM dispatch_contexts
  WHERE run_id = ? AND rowid >= ? ORDER BY rowid ASC LIMIT 1 OFFSET ?`,qn=`SELECT rowid AS database_id FROM dispatch_contexts
  WHERE run_id = ? AND rowid <= ? ORDER BY rowid DESC LIMIT 1 OFFSET ?`,Gn=`WITH seed(id) AS (
    SELECT id FROM dispatch_contexts
     WHERE assignee_handle IN (SELECT value FROM json_each(?1)) AND rowid BETWEEN ?4 AND ?5
    UNION SELECT dispatch_id FROM worker_dispatches
     WHERE agent_terminal_handle IN (SELECT value FROM json_each(?1))
    UNION SELECT owner_dispatch_id FROM worker_terminal_resources
     WHERE pane_key IN (SELECT value FROM json_each(?2))
    UNION SELECT id FROM dispatch_contexts
     WHERE assignee_pane_key IN (SELECT value FROM json_each(?2)) AND rowid BETWEEN ?4 AND ?5)
  SELECT ${Wt}
    FROM seed CROSS JOIN dispatch_contexts d
      ON d.id = seed.id AND d.run_id = ?3 AND d.rowid BETWEEN ?4 AND ?5
    ${vt}`;function Q(e){let t=Ie({agentTerminalHandle:e.agent_terminal_handle,paneKey:e.pane_key});if(t.kind==="unidentifiable")return[];let r=`handle:${t.terminalHandle}`;return t.kind==="pane_and_terminal"?[r,`pane:${t.paneKey}`]:[r]}var Ce=e=>e.may_run===1||e.may_owe_action===1;function xe(e){let t=this.db.prepare(jn).all(e),r=[...new Map(t.map(u=>[u.dispatch_id,u])).values()];if(!r.some(u=>u.may_run===1))return[];let n=r.filter(Ce),o=this.db.prepare($n).all(JSON.stringify(n.map(u=>u.database_id)),e,n.reduce((u,l)=>Math.min(u,l.database_id),1/0)),i=new Map(o.map(u=>[u.database_id,u.position])),s=new Map;for(let u of n){let l=i.get(u.database_id)??0,a=Math.floor(l/U),d=s.get(a)??{anchor:u,position:l,rows:[]};d.rows.push(u),s.set(a,d)}let c=[...s.entries()].map(([u,{anchor:l,position:a,rows:d}])=>{let _=new Set(d.flatMap(Q));if(_.size===0)return d;let h=(E,C,x)=>this.db.prepare(E).get(e,C,x)?.database_id,f=h(Kn,l.database_id,a-u*U),g=f===void 0?void 0:h(qn,f,U-1),p=E=>JSON.stringify([..._].flatMap(C=>C.startsWith(E)?[C.slice(E.length)]:[])),m=this.db.prepare(Gn).all(p("handle:"),p("pane:"),e,g??0,f??l.database_id),j=new Set(d.map(E=>E.dispatch_id));return Xn([...d,...m.filter(E=>!j.has(E.dispatch_id))])});return Jn(c)}function Jn(e){let t=[];for(let r of e){let n=new Set(r.flatMap(Q)),o=t.find(i=>i.rows.length+r.length<=U&&![...n].some(s=>i.keys.has(s)));o?(o.rows.push(...r),n.forEach(i=>o.keys.add(i))):t.push({rows:r,keys:n})}return t.map(r=>r.rows.map(n=>n.dispatch_id))}function Xn(e){let t=e.filter(Ce),r=new Set(t.flatMap(Q));for(let n of e){let o=Ce(n)?[]:Q(n).filter(i=>r.has(i));o.length>0&&(o.forEach(i=>r.delete(i)),t.push(n))}return t}var Le="The worker inventory changed destructively while paging. Restart without --cursor.";function Yn(e,t){let r=["id = ?"],n=[e.dispatchId];t&&(r.push("run_id = ?"),n.push(t)),e.databaseId!==void 0&&(r.push("rowid = ?"),n.push(e.databaseId));let o=this.db.prepare(`SELECT rowid AS rowid FROM dispatch_contexts WHERE ${r.join(" AND ")}`).get(...n);if(!o)throw new T("worker_list_cursor_expired",Le);return o.rowid}function R(e={}){let t="COALESCE(w.created_at, d.created_at)",r=[],n=[];if(e.runId&&(r.push("d.run_id = ?"),n.push(e.runId)),e.dispatchIds){if(e.dispatchIds.length===0)return[];r.push("d.id IN (SELECT value FROM json_each(?))"),n.push(JSON.stringify(e.dispatchIds))}e.snapshot&&("databaseId"in e.snapshot?(r.push("d.rowid <= ?"),n.push(e.snapshot.databaseId)):(r.push(`(${t} < ? OR (${t} = ? AND d.id <= ?))`),n.push(e.snapshot.createdAt,e.snapshot.createdAt,e.snapshot.dispatchId))),e.after&&(r.push("d.rowid < ?"),n.push(Yn.call(this,e.after,e.runId)));let o=r,i=n,s=e.limit;if(e.terminalState){let d=wt.call(this,r,n,e.terminalState,s);if(d.length===0)return[];o=["d.rowid IN (SELECT value FROM json_each(?))"],i=[JSON.stringify(d)],s=void 0}let c=s===void 0?"":" LIMIT ?";s!==void 0&&i.push(s);let u=this.db.prepare(`SELECT d.id AS dispatch_id,
              d.rowid AS database_id,
              ${t} AS created_at,
              COALESCE(w.state, 'unsupervised') AS worker_state,
              COALESCE(w.agent_terminal_handle, d.assignee_handle) AS raw_agent_terminal_handle,
              COALESCE(r.pane_key, d.assignee_pane_key) AS raw_pane_key,
              COALESCE(w.worktree_id, r.worktree_id) AS worktree_id,
              w.stage AS worker_stage,
              ${Oe} AS handed_on_to,
              t.parent_id AS parent_task_id,
              d.task_id, d.run_id, d.status AS dispatch_status,
              d.termination_reason,
              (SELECT home_label FROM peer_runs WHERE run_id = d.run_id) AS coordinated_from,
              EXISTS (
                SELECT 1 FROM question_threads q
                 WHERE q.dispatch_id = d.id AND q.status = 'pending'
              ) AS pending_input,
              EXISTS (
                SELECT 1 FROM decision_gates g
                 WHERE g.task_id = d.task_id AND g.status = 'pending'
              ) AS pending_approval
         FROM dispatch_contexts d
         LEFT JOIN worker_dispatches w ON w.dispatch_id = d.id
         LEFT JOIN tasks t ON t.id = d.task_id AND t.run_id = d.run_id
         LEFT JOIN worker_terminal_resources r ON r.owner_dispatch_id = d.id
        ${o.length>0?`WHERE ${o.join(" AND ")}`:""}
        ORDER BY d.rowid DESC${c}`).all(...i),l=bt.call(this,u.map(d=>d.dispatch_id)),a=Ot.call(this,u.filter(d=>d.handed_on_to).map(d=>d.dispatch_id));return u.map(d=>{let _=l.get(d.dispatch_id)??null,h=d.handed_on_to?null:d.raw_agent_terminal_handle,f=d.handed_on_to?null:d.raw_pane_key;return{dispatchId:d.dispatch_id,taskId:d.task_id,runId:d.run_id,parentTaskId:d.parent_task_id,workerState:d.worker_state,dispatchStatus:d.dispatch_status,workerStage:d.worker_stage,agentTerminalHandle:h,paneKey:f,worktreeId:d.worktree_id,terminalState:Tt({workerState:d.worker_state,agentTerminalHandle:h,resource:_}),pendingInput:d.pending_input===1,pendingApproval:d.pending_approval===1,terminationReason:d.termination_reason,resource:_,handedOn:d.handed_on_to?{toDispatchId:d.handed_on_to,resource:a.get(d.dispatch_id)??null}:null,coordinatedFrom:d.coordinated_from,createdAt:d.created_at,databaseId:d.database_id}})}function Z(e){return e.length===0?[]:this.db.prepare(`SELECT * FROM federated_dispatches
        WHERE dispatch_id IN (SELECT value FROM json_each(?))`).all(JSON.stringify([...e]))}var zn="structured:";function Dt(e){return`${zn}${e}`}var Vn=`
  SELECT json_extract(s.value, '$[0]') AS session_id, ${A(ke,"r")},
    EXISTS (
      SELECT 1 FROM dispatch_contexts d
      WHERE d.assignee_orca_session_id = json_extract(s.value, '$[0]')
        AND d.process_incarnation = json_extract(s.value, '$[1]')
    ) AS recorded_worker
  FROM json_each(?1) AS s
  LEFT JOIN worker_terminal_resources r ON r.rowid = (
    SELECT rowid FROM worker_terminal_resources
    WHERE process_incarnation = json_extract(s.value, '$[1]')
    ORDER BY updated_at DESC LIMIT 1
  )`;function ee(e){let t=[...new Set(e)];if(t.length===0)return[];let r=t.map(o=>[o,Dt(o)]);return this.db.prepare(Vn).all(JSON.stringify(r)).map(({session_id:o,recorded_worker:i,...s})=>({sessionId:o,resource:s.id===null?null:s,recordedWorker:i===1}))}var Qn=/^[A-Za-z0-9_-]{8,128}$/,Mt=e=>typeof e=="string"&&Qn.test(e);var Ft="structworker_";var Zn=["term_",Ft];function Pt(e){return Zn.some(t=>e.startsWith(t))}var te="orca_session_id:";function We(e){return Mt(e)&&!Pt(e)}function Ht(e){let t=`${te}${e}`;if(!eo(t))throw new Error(`Not an Orca session id: ${e}`);return t}function B(e){if(!e?.startsWith(te))return null;let t=e.slice(te.length);return We(t)?t:null}function eo(e){return B(e)!==null}var Ut=500,to=`
  SELECT s.value AS session_id, d.id AS dispatch_id
    FROM json_each(?1) s
    JOIN dispatch_contexts d ON d.rowid IN (
      SELECT rowid FROM dispatch_contexts
       WHERE creator_orca_session_id = s.value
       ORDER BY rowid DESC LIMIT ?2
    )
   WHERE d.creator_turn_source = 'connector'`;function Bt(e,t,r){let n={candidates:[],federated:[],chatParties:[]};if(t.length===0)return n;let o=new Map;for(let l of e.db.prepare(to).all(JSON.stringify([...new Set(t)]),ft))typeof l.session_id=="string"&&typeof l.dispatch_id=="string"&&o.set(l.dispatch_id,l.session_id);if(o.size===0)return n;let i=[...o.keys()],s=[];for(let l=0;l<i.length;l+=Ut)s.push(...R.call(e,{dispatchIds:i.slice(l,l+Ut)}));let c=W(e,s.map(l=>l.dispatchId)),u=s.flatMap(l=>{let a=c.get(l.dispatchId),d=o.get(l.dispatchId);return!a||!d||no(l,a,r)?[]:[{sessionId:d,row:l,attention:a}]});return{candidates:u,federated:Z.call(e,u.map(l=>l.row.dispatchId)),chatParties:ro(e,u)}}function ro(e,t){return ee.call(e,t.flatMap(({row:r})=>{let n=r.agentTerminalHandle?B(r.agentTerminalHandle):null;return n?[n]:[]}))}function no(e,t,r){if(e.workerState==="stopped"||e.workerState==="abandoned")return!0;let n=Se({attemptOutcome:Te(t,r).outcome,workerState:e.workerState,dispatchStatus:e.dispatchStatus});return n==="succeeded"||n==="failed"}function jt(e){let t={};for(let r of e)r.terminalState&&(t[r.terminalState]=(t[r.terminalState]??0)+1);return{total:e.length,counts:t}}function $t(e,t){if(t.mode==="unpaged"){let a=R.call(e,{runId:t.runId,terminalState:t.terminalState,limit:t.maxSnapshotRows+1});if(a.length>t.maxSnapshotRows)return{kind:"error",code:"worker_list_snapshot_too_large",message:`Legacy worker-list results support at most ${t.maxSnapshotRows} rows; update the client to use pagination.`};let d=t.terminalState?z.call(e,{runId:t.runId,terminalState:t.terminalState}):jt(a);return{kind:"ok",rows:a,inventory:d}}if(t.mode==="v3_snapshot"){let a=R.call(e,{dispatchIds:t.dispatchIds});return a.length!==t.dispatchIds.length||a.some((d,_)=>d.dispatchId!==t.dispatchIds[_])?{kind:"error",code:"worker_list_cursor_expired",message:Le}:{kind:"ok",rows:a}}let r=t.snapshot,n=t.after,o;if(t.legacyCursor){let a=be.call(e,t.legacyCursor);if(!a)return{kind:"error",code:"invalid_argument",message:`Unknown worker-list cursor ${t.legacyCursor}.`};let d=V.call(e,t.runId);if(!d)return{kind:"empty"};r=d,n=a,o=a}else if(!r){let a=V.call(e,t.runId);if(!a)return{kind:"empty"};r=a}let i=!t.hasCursor&&t.terminalState?t.maxSnapshotRows+1:t.limit+1,s;try{s=R.call(e,{runId:t.runId,terminalState:t.terminalState,snapshot:r,after:n,limit:i})}catch(a){if(a instanceof T)return{kind:"error",code:a.code,message:a.message};throw a}let c=!t.hasCursor&&!!t.terminalState&&"databaseId"in r;if(c&&s.length>t.maxSnapshotRows)return{kind:"error",code:"worker_list_snapshot_too_large",message:`Filtered worker-list snapshots support at most ${t.maxSnapshotRows} rows.`};let u=c&&s.length>t.limit,l;return t.needsInventory&&!u&&(l=!t.hasCursor&&!t.terminalState&&s.length<=t.limit?jt(s):z.call(e,{runId:t.runId,terminalState:t.terminalState,snapshot:r})),{kind:"ok",rows:s,snapshot:r,...o?{resolvedLegacyAfter:o}:{},...l?{inventory:l}:{}}}function Kt(e,t){return xe.call(e,t).map(r=>R.call(e,{runId:t,dispatchIds:r}))}function v(e){if(typeof e!="string")return null;let t=Date.parse(e.includes("T")?e:`${e.replace(" ","T")}Z`);return Number.isFinite(t)?t:null}var oo="local";var rc=Object.freeze({kind:"local",id:oo});var io=3e4;function qt(e,t,r){if(r.origins.has(e.dispatch_id))return r.startedAtByOrigin.get(e.dispatch_id);let n=N(t.hostScope??e.host_scope).kind;if(n!=="absent"&&n!=="local")return;if(t.createdAt!==null)return t.createdAt;let o=v(e.created_at)??v(e.fallback_created_at??null),i=v(e.completed_at);return e.state==="failed"&&o!==null&&i!==null&&i>=o&&i-o<=io?i:o??void 0}function Gt(e,t){try{let r=JSON.parse(e);if(!Array.isArray(r))return null;for(let n of r)if(typeof n=="object"&&n!==null&&"kind"in n&&n.kind==="worktree"&&"id"in n&&n.id===t&&"action"in n&&(n.action==="created_child"||n.action==="created_top_level")){let o="createdAt"in n&&typeof n.createdAt=="number"&&Number.isFinite(n.createdAt)?n.createdAt:null,i="hostScope"in n&&typeof n.hostScope=="string"?n.hostScope:null;return{createdAt:o,hostScope:i}}return null}catch{return null}}var y=`COALESCE(worktree_id, CASE WHEN json_valid(start_options)
  THEN json_extract(start_options, '$.resolvedWorktreeId') END)`,mc=`
  CREATE INDEX IF NOT EXISTS idx_worker_dispatches_worktree
    ON worker_dispatches((${y}))
    WHERE (${y}) IS NOT NULL`;function Jt(e,t){let r=t?[...new Set(t)]:null;if(r&&r.length===0)return new Map;let n=so(e,r);if(n.length===0)return new Map;let o=co(e,r,n),i=new Map;for(let c of n){let u=o.owners.has(c.dispatch_id),l=Gt(c.effects,c.worktree_id);if(!u&&!o.origins.has(c.dispatch_id)){let _=N(l?.hostScope??c.host_scope).kind;if(_!=="absent"&&_!=="local")continue}let a=i.get(c.worktree_id)??{startedAt:null,held:!1,releasedWithoutTerminal:!1},d=l!==null;if(l){let _=qt(c,l,o);_!==void 0&&(a.startedAt=Math.max(a.startedAt??0,_))}if(u)a.held||=o.heldOwners.has(c.dispatch_id);else{let _=o.handedOff.has(c.dispatch_id),h=Y.includes(c.state);d&&c.stage==="released"&&c.terminal_handle===null&&h&&(a.releasedWithoutTerminal=!0),a.held||=!_&&(c.terminal_handle!==null||!h||d&&c.stage!=="released")}i.set(c.worktree_id,a)}let s=new Map;for(let[c,u]of i)u.startedAt!==null&&s.set(c,{workerStartedAt:u.startedAt,released:!u.held&&(o.releasedWorktreeIds.has(c)||u.releasedWithoutTerminal)&&!o.heldWorktreeIds.has(c)});return s}function so(e,t){if(t===null)return e.db.prepare(`SELECT w.dispatch_id, w.state, w.stage, w.created_at, d.completed_at, d.host_scope,
                w.effects, w.agent_terminal_handle AS terminal_handle,
                (${y}) AS worktree_id
           FROM worker_dispatches AS w
           LEFT JOIN dispatch_contexts AS d ON d.id = w.dispatch_id
          WHERE (${y}) IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM federated_dispatches fd WHERE fd.dispatch_id = w.dispatch_id)
         UNION ALL
         SELECT dispatch_id, state, stage, created_at, NULL AS completed_at, NULL AS host_scope,
                effects, terminal_handle, worktree_id
           FROM remote_dispatch_attachments WHERE worktree_id IS NOT NULL`).all();let r=JSON.stringify(t);return e.db.prepare(`SELECT w.dispatch_id, w.state, w.stage, w.created_at, d.completed_at, d.host_scope,
              w.effects, w.agent_terminal_handle AS terminal_handle,
              (${y}) AS worktree_id
         FROM json_each(?) AS target
         CROSS JOIN worker_dispatches AS w
           ON (${y}) = target.value
         LEFT JOIN dispatch_contexts AS d ON d.id = w.dispatch_id
        WHERE NOT EXISTS (SELECT 1 FROM federated_dispatches fd WHERE fd.dispatch_id = w.dispatch_id)
       UNION ALL
       SELECT r.dispatch_id, r.state, r.stage, r.created_at, NULL AS completed_at, NULL AS host_scope,
              r.effects, r.terminal_handle, r.worktree_id
         FROM json_each(?) AS target
         CROSS JOIN remote_dispatch_attachments AS r
           ON r.worktree_id = target.value`).all(r,r)}function ao(e,t,r){if(t===null)return e.db.prepare(`SELECT origin_dispatch_id, owner_dispatch_id, prior_owner_dispatch_ids, created_at,
                host_scope, worktree_id, release_state
           FROM worker_terminal_resources`).all();let n=[...new Set(r.map(a=>a.dispatch_id))],o=[...new Set(r.map(a=>a.terminal_handle).filter(a=>!!a))],i=JSON.stringify(t),s=JSON.stringify(n),u=`SELECT t.origin_dispatch_id, t.owner_dispatch_id, t.prior_owner_dispatch_ids, t.created_at,
                      t.host_scope, t.worktree_id, t.release_state
                 FROM json_each(?) AS target
                 CROSS JOIN worker_terminal_resources AS t
                   ON t.worktree_id = target.value
               UNION
               SELECT t.origin_dispatch_id, t.owner_dispatch_id, t.prior_owner_dispatch_ids, t.created_at,
                      t.host_scope, t.worktree_id, t.release_state
                 FROM json_each(?) AS target
                 CROSS JOIN worker_terminal_resources AS t
                   ON t.origin_dispatch_id = target.value
               UNION
               SELECT t.origin_dispatch_id, t.owner_dispatch_id, t.prior_owner_dispatch_ids, t.created_at,
                      t.host_scope, t.worktree_id, t.release_state
                 FROM json_each(?) AS target
                 CROSS JOIN worker_terminal_resources AS t
                   ON t.owner_dispatch_id = target.value${o.length>0?`
       UNION
       SELECT t.origin_dispatch_id, t.owner_dispatch_id, t.prior_owner_dispatch_ids, t.created_at,
              t.host_scope, t.worktree_id, t.release_state
         FROM json_each(?) AS target
         CROSS JOIN worker_terminal_resources AS t
           ON t.terminal_handle = target.value`:""}`,l=o.length>0?[i,s,s,JSON.stringify(o)]:[i,s,s];return e.db.prepare(u).all(...l)}function co(e,t,r){let n=ao(e,t,r),o={origins:new Set,startedAtByOrigin:new Map,owners:new Set,heldOwners:new Set,handedOff:new Set,releasedWorktreeIds:new Set,heldWorktreeIds:new Set};for(let i of n){o.origins.add(i.origin_dispatch_id);let s=v(i.created_at),c=N(i.host_scope).kind;s!==null&&(c==="absent"||c==="local")&&o.startedAtByOrigin.set(i.origin_dispatch_id,Math.max(o.startedAtByOrigin.get(i.origin_dispatch_id)??0,s)),o.owners.add(i.owner_dispatch_id),i.release_state!=="released"&&o.heldOwners.add(i.owner_dispatch_id);for(let u of It(i.prior_owner_dispatch_ids)??[])o.handedOff.add(u);i.worktree_id!==null&&i.release_state==="released"?o.releasedWorktreeIds.add(i.worktree_id):i.worktree_id!==null&&o.heldWorktreeIds.add(i.worktree_id)}return o}var lo="('worker_done', 'escalation', 'merge_ready', 'handoff', 'decision_gate', 'question')";function Xt(e,t){let r=JSON.stringify(t),n=e.db.prepare(`SELECT w.dispatch_id, w.state, w.stage, w.created_at, w.effects,
              w.agent_terminal_handle AS terminal_handle,
              (${y}) AS worktree_id
         FROM json_each(?) AS target
         CROSS JOIN worker_dispatches AS w
           ON (${y}) = target.value
        WHERE NOT EXISTS (SELECT 1 FROM federated_dispatches fd WHERE fd.dispatch_id = w.dispatch_id)`).all(r),o=e.db.prepare(`SELECT r.dispatch_id, r.state, r.stage, r.created_at, r.effects, r.terminal_handle, r.worktree_id
         FROM json_each(?) AS target
         CROSS JOIN remote_dispatch_attachments AS r
           ON r.worktree_id = target.value`).all(r),i=e.db.prepare(`SELECT t.origin_dispatch_id, t.owner_dispatch_id, t.prior_owner_dispatch_ids,
              t.created_at, t.host_scope, t.worktree_id, t.release_state
         FROM json_each(?) AS target
         CROSS JOIN worker_terminal_resources AS t
           ON t.worktree_id = target.value`).all(r);if(n.length===0&&o.length===0&&i.length===0)return null;let s=new Map,c=new Set,u=(g,p)=>{c.add(p);let m=s.get(g);m||(m=new Set,s.set(g,m)),m.add(p)};for(let g of n)u(g.worktree_id,g.dispatch_id);for(let g of o)u(g.worktree_id,g.dispatch_id);for(let g of i)g.worktree_id&&(u(g.worktree_id,g.origin_dispatch_id),u(g.worktree_id,g.owner_dispatch_id));let l=JSON.stringify([...c]),a=[];c.size>0&&(a=e.db.prepare(`SELECT t.origin_dispatch_id, t.owner_dispatch_id, t.prior_owner_dispatch_ids,
                t.created_at, t.host_scope, t.worktree_id, t.release_state
           FROM json_each(?) AS target
           CROSS JOIN worker_terminal_resources AS t
             ON t.owner_dispatch_id = target.value
         UNION
         SELECT t.origin_dispatch_id, t.owner_dispatch_id, t.prior_owner_dispatch_ids,
                t.created_at, t.host_scope, t.worktree_id, t.release_state
           FROM json_each(?) AS target
           CROSS JOIN worker_terminal_resources AS t
             ON t.origin_dispatch_id = target.value`).all(l,l));let d=new Map,_=new Set,h=new Set,f=new Set;if(c.size>0){let g=e.db.prepare(`SELECT d.id, d.run_id, d.status, d.assignee_handle, d.assignee_orca_session_id,
                d.creator_orca_session_id, d.origin_ref, d.host_scope, d.created_at, d.completed_at,
                r.coordinator_orca_session_id
           FROM json_each(?) AS target
           CROSS JOIN dispatch_contexts AS d ON d.id = target.value
           LEFT JOIN runs AS r ON r.id = d.run_id`).all(l);for(let m of g)d.set(m.id,m);for(let m of e.db.prepare(`SELECT DISTINCT q.dispatch_id
           FROM json_each(?) AS target
           CROSS JOIN question_threads AS q INDEXED BY idx_questions_dispatch_status
             ON q.dispatch_id = target.value AND q.status = 'pending'`).all(l))_.add(String(m.dispatch_id));for(let m of e.db.prepare(`SELECT DISTINCT q.dispatch_id
           FROM json_each(?) AS target
           CROSS JOIN remote_questions AS q INDEXED BY idx_remote_questions_dispatch_status
             ON q.dispatch_id = target.value AND q.status = 'pending'`).all(l))_.add(String(m.dispatch_id));for(let m of e.db.prepare(`SELECT DISTINCT r.dispatch_id
           FROM json_each(?) AS target
           CROSS JOIN federation_relay_items AS r INDEXED BY idx_federation_relay_unacked
             ON r.direction = 'to_home' AND r.dispatch_id = target.value
          WHERE r.acked_at IS NULL`).all(l))h.add(String(m.dispatch_id));for(let m of e.db.prepare(`SELECT DISTINCT u.dispatch_id
           FROM json_each(?) AS target
           CROSS JOIN unread_worker_report_dispatches AS u
             ON u.dispatch_id = target.value`).all(l))h.add(String(m.dispatch_id));let p=uo(c,d,n,o);if(p.size>0)for(let m of e.db.prepare(`SELECT DISTINCT m.from_handle
             FROM json_each(?) AS target
             CROSS JOIN messages AS m INDEXED BY idx_messages_unread_worker_reports
               ON m.from_handle = target.value
            WHERE m.read = 0
              AND m.delivery_contract <> 'audit_only'
              AND m.type IN ${lo}`).all(JSON.stringify([...p])))f.add(String(m.from_handle))}return{localDispatches:n,remoteAttachments:o,worktreeTerminals:i,dispatchTerminals:a,dispatchMetaById:d,dispatchIdsByWorktree:s,pendingQuestionDispatches:_,unreadReportDispatches:h,unreadReportHandles:f}}function uo(e,t,r,n){let o=new Set;for(let i of e){o.add(`dispatch:${i}`);let s=t.get(i);s?.assignee_handle&&o.add(s.assignee_handle),s?.assignee_orca_session_id&&We(s.assignee_orca_session_id)&&o.add(Ht(s.assignee_orca_session_id))}for(let i of[...r,...n])i.terminal_handle&&o.add(i.terminal_handle);return o}function Yt(e,t,r){let n=r?.get(t);if(n)return n;let o=e.dispatch(t);if(!o)return;let i=o,s=a=>e.ownedResource(a)??e.formerResource(a),c=new Set([i.id]),u=a=>{for(let d of c)r?.set(d,a);return a},l=s(i.id);for(let a=o;!l&&a.follow_up_of_dispatch_id;){let d=e.dispatch(a.follow_up_of_dispatch_id);if(!d||c.has(d.id))break;c.add(d.id),a=d,l=s(d.id)}for(;;){let a=r?.get(i.id);if(a)return u({latest:a.latest,resource:a.resource??l});let d=l&&l.owner_dispatch_id!==i.id?l:void 0,_=e.followUp(i.id)??(d?e.dispatch(d.owner_dispatch_id):void 0);if(!_||c.has(_.id))return u({latest:i,resource:l});c.add(_.id),i=_,l=s(_.id)??l}}var po="turn_failure",ve=`{"provenance":"${po}",`;function zt(e){return e?.startsWith(ve)===!0}function Vt(e){return`substr(${e}, 1, ${ve.length}) = '${ve}'`}function _o(e){return`CASE WHEN ${Vt(e)} THEN NULL ELSE ${e} END`}var Qt=`COALESCE(
  ${_o("t.result")},
  CASE WHEN ${Vt("d.last_failure")} THEN d.last_failure END)`;var fo=new RegExp("(\\d+)","g"),go=new RegExp("[]","g"),Zt=String.raw`[/\\](?=\*(?![/\\]|\.\w))`,ho=new RegExp(String.raw`(^|[^\w*/\\]|${Zt})\*((?:[^\s*][^*]*?)?(?:[^\s*/\\]|${Zt}))\*(?=[^\w*]|$)`,"g"),mo=/(^|[^\w_])_([^\s_](?:[^_]*?[^\s_])?)_(?=[^\w_]|$)/g;function So(e){return e.replace(mo,"$1$2").replace(ho,"$1$2")}function Eo(e,t){let r=[],n=e.replace(go,"").replace(/`([^`]*)`/g,(o,i)=>`${r.push(i)-1}`).trim().replace(/^(#{1,6}|>|[-*+]|\d+[.)])(?:\s+|$)/,"").replace(/!?\[([^\]]*)\]\([^)]*\)/g,"$1").replace(/(\*\*|__)(.+?)\1/g,"$2");return t(n).replace(fo,(o,i)=>r[Number(i)]??"").trim()}function er(e,{lineLimit:t,skipLine:r,singleEmphasis:n=So}={}){for(let o of e.split(`
`)){let i=r?.test(o)?"":Eo(o.slice(0,t),n);if(i)return i}return""}var tr=80,ko=160,Ao=4e3;function rr(e){let t=De(e.taskTitle,tr)||Ro(e.spec),r=De(e.displayName,ko)||t;return{taskTitle:t,displayName:r}}function Ro(e){return De(er(e,{lineLimit:Ao})||e,tr)}function De(e,t){if(!e)return"";let r=e.trim().replace(/\s+/g," ");return r?r.length<=t?r:`${To(r.slice(0,t-3)).trimEnd()}...`:""}function To(e){if(e.length===0)return e;let t=e.charCodeAt(e.length-1);return t>=55296&&t<=56319?e.slice(0,-1):e}var yo=A(Ee),wo=Ee.map(e=>e==="result"?"NULL AS result":e).join(", "),Oo=`WITH RECURSIVE chain(id) AS (
  SELECT value FROM json_each(?)
  UNION
  SELECT d.follow_up_of_dispatch_id
    FROM dispatch_contexts d
    JOIN chain c ON d.id = c.id
   WHERE d.follow_up_of_dispatch_id IS NOT NULL
  UNION
  SELECT f.id
    FROM dispatch_contexts f
    JOIN chain c ON f.follow_up_of_dispatch_id = c.id
)
SELECT ${Ae}
  FROM dispatch_contexts
 WHERE id IN (SELECT id FROM chain)`,bo=`SELECT ${I}
  FROM worker_terminal_resources
 WHERE owner_dispatch_id IN (SELECT value FROM json_each(?))`,Io=`SELECT p.dispatch_id, p.resource_id
  FROM worker_terminal_resource_prior_owners p
  JOIN worker_terminal_resources r ON r.id = p.resource_id
 WHERE p.dispatch_id IN (SELECT value FROM json_each(?))
 ORDER BY r.updated_at DESC`,No=`SELECT ${I}
  FROM worker_terminal_resources
 WHERE id IN (SELECT value FROM json_each(?))`,Co=`SELECT ${Ae}
  FROM dispatch_contexts
 WHERE id IN (SELECT value FROM json_each(?))`,xo=`SELECT ${yo}
  FROM tasks
 WHERE id IN (SELECT value FROM json_each(?))`,Lo=`SELECT ${wo}
  FROM tasks
 WHERE id IN (SELECT value FROM json_each(?))`,Wo=`SELECT ${Et}
  FROM worker_dispatches
 WHERE dispatch_id IN (SELECT value FROM json_each(?))`,vo=`SELECT ${Re}
  FROM federated_dispatches
 WHERE dispatch_id IN (SELECT value FROM json_each(?))`,Do=`SELECT ${A(I.split(", "),"r")}
  FROM json_each(?) AS h
  JOIN worker_terminal_resources r ON r.rowid = (
    SELECT rowid FROM worker_terminal_resources
     WHERE terminal_handle = h.value
     ORDER BY updated_at DESC
     LIMIT 1
  )`,Lc=`SELECT d.id, ${Qt} AS result
  FROM dispatch_contexts d LEFT JOIN tasks t ON t.id = d.task_id
  WHERE d.id IN (SELECT value FROM json_each(?))`;function nr(e,t,r){let n=r??new Map,o=new Map,i=new Map,s=new Map,c=new Map,u=new Set,l=[...new Set(t)].filter(d=>!n.has(d));for(;l.length>0;){let d=e.db.prepare(Oo).all(JSON.stringify(l));for(let p of l)u.add(p);let _=[];for(let p of d)o.has(p.id)||(o.set(p.id,p),_.push(p.id)),u.add(p.id),p.follow_up_of_dispatch_id&&i.set(p.follow_up_of_dispatch_id,p);if(_.length===0)break;let h=e.db.prepare(bo).all(JSON.stringify(_));for(let p of h)s.set(p.owner_dispatch_id,p);let f=_.filter(p=>!s.has(p)),g=new Set;if(f.length>0){let p=e.db.prepare(Io).all(JSON.stringify(f)),m=new Map;for(let E of p)m.has(E.dispatch_id)||m.set(E.dispatch_id,E.resource_id);let j=[...new Set(m.values())];if(j.length>0){let E=e.db.prepare(No).all(JSON.stringify(j)),C=new Map(E.map(x=>[x.id,x]));for(let[x,cr]of m){let $=C.get(cr);$&&(c.set(x,$),u.has($.owner_dispatch_id)||g.add($.owner_dispatch_id))}}}l=[...g]}let a={dispatch:d=>o.get(d),ownedResource:d=>s.get(d),formerResource:d=>c.get(d),followUp:d=>i.get(d)};for(let d of t)Yt(a,d,n);return{lineages:n,dispatches:o}}function re(e,t,r={}){let n=[...new Set(t)],o=new Map(r.existingDispatches),i=n.filter(f=>!o.has(f));if(i.length>0){let f=e.db.prepare(Co).all(JSON.stringify(i));for(let g of f)o.set(g.id,g)}let s=new Set(r.extraTaskIds??[]);for(let f of n){let g=o.get(f)?.task_id;g&&s.add(g)}let c=new Map,u=r.compactTasks?new Map:void 0,l=r.compactTasks&&r.includeTaskResults!==!1?new Map:void 0;if(s.size>0){let f=r.includeTaskResults===!1?Lo:xo,g=e.db.prepare(f).all(JSON.stringify([...s]));for(let p of g)if(r.compactTasks){let m=rr({spec:p.spec,taskTitle:p.task_title,displayName:p.display_name});u.set(p.id,m.taskTitle||m.displayName||null),l&&p.result!==null&&!zt(p.result)&&l.set(p.id,p.result?gt(p.result):null),c.set(p.id,{...p,spec:"",result:null})}else c.set(p.id,p)}let a=new Map,d=new Map;if(n.length>0){let f=e.db.prepare(Wo).all(JSON.stringify(n));for(let p of f)a.set(p.dispatch_id,p);let g=e.db.prepare(vo).all(JSON.stringify(n));for(let p of g)d.set(p.dispatch_id,p)}let _=new Map,h=[...new Set(r.structuredHandlesToFetch??[])];if(h.length>0){let f=e.db.prepare(Do).all(JSON.stringify(h));for(let g of f)_.set(g.terminal_handle,g)}return{dispatches:o,tasks:c,...u?{taskTitles:u}:{},...l?{taskSummaries:l}:{},workerDispatches:a,federatedDispatches:d,resourcesByHandle:_}}var Mo=`
  WITH created AS (
    SELECT rowid AS seq, id, status, creator_orca_session_id, creator_pane_key FROM dispatch_contexts
    WHERE creator_orca_session_id IN (SELECT value FROM json_each(?1))
    UNION ALL
    SELECT rowid AS seq, id, status, creator_orca_session_id, creator_pane_key FROM dispatch_contexts
    WHERE creator_pane_key IN (SELECT value FROM json_each(?2))
      AND (creator_orca_session_id IS NULL OR creator_orca_session_id NOT IN (SELECT value FROM json_each(?1)))
  )
  SELECT id, creator_orca_session_id, creator_pane_key FROM created
  WHERE status IN ('pending', 'dispatched')
  UNION
  SELECT id, creator_orca_session_id, creator_pane_key FROM (
    SELECT * FROM created ORDER BY seq DESC LIMIT ?3
  )`;function or(e,t){return e.orcaSessionIds.length===0&&e.paneKeys.length===0?[]:this.db.prepare(Mo).all(JSON.stringify(e.orcaSessionIds),JSON.stringify(e.paneKeys),t).flatMap(n=>typeof n=="object"&&n!==null&&"id"in n&&typeof n.id=="string"?[{id:n.id,creatorOrcaSessionId:"creator_orca_session_id"in n&&typeof n.creator_orca_session_id=="string"?n.creator_orca_session_id:null,creatorPaneKey:"creator_pane_key"in n&&typeof n.creator_pane_key=="string"?n.creator_pane_key:null}]:[])}function ir(e,t,r){let n=t.length>0?R.call(e,{dispatchIds:[...t]}):[];if(n.length===0)return{rows:[],attentionFacts:new Map,federatedDispatches:[],chatParties:[]};let o=n.map(s=>s.dispatchId),i=n.flatMap(s=>{let c=s.agentTerminalHandle?B(s.agentTerminalHandle):null;return c?[c]:[]});return{rows:n,attentionFacts:At(W(e,o),r),federatedDispatches:Z.call(e,o),chatParties:i.length>0?ee.call(e,i):[]}}function sr(e,t){let r=nr(e,t),n=new Map,o=new Map;for(let s of t){let c=r.lineages.get(s);c&&(n.set(s,c),o.set(c.latest.id,c.latest))}let i=re(e,[...o.keys()],{existingDispatches:o,includeTaskResults:!1,compactTasks:!0});return{lineages:n,rows:i}}_t("orca-orchestration-reader");var Fo=5e3,Po=-16384,D=null,Me=new X;function Ho(e){if(D?.path!==e){oe();let t=new rt(e,{readonly:!0,fileMustExist:!0,timeout:Fo});t.pragma(`cache_size = ${Po}`),D={path:e,connection:{db:t}}}return D.connection}function dr(e){try{let t=Ho(e.path);t.db.exec("BEGIN");try{return{id:e.id,ok:!0,value:Uo(t,e)}}finally{t.db.exec("COMMIT")}}catch(t){return oe(),{id:e.id,ok:!1,error:t instanceof Error?t.message:String(t)}}}function Uo(e,t){switch(t.read){case"connectorWorkerCandidates":return Bt(e,t.args.sessionIds,t.args.now);case"workerTerminalListPage":return $t(e,t.args);case"workerReportWaitRows":return Kt(e,t.args.runId);case"workerCreatedWorktrees":return Jt(e,t.args.worktreeIds);case"botOrchestrationRows":return Xt(e,t.args.worktreeIds);case"dispatchesCreatedByAny":return or.call(e,t.args.creators,t.args.recentLimit);case"dispatchWorkerListing":return ir(e,t.args.dispatchIds,t.args.now);case"dispatchWorkerRows":return re(e,t.args.dispatchIds,{structuredHandlesToFetch:t.args.structuredHandles,compactTasks:!0});case"workerLineageRows":return sr(e,t.args.dispatchIds);case"workerAttentionInputs":return W(e,t.args.dispatchIds)}}function oe(){Me.clear();let e=D;D=null;try{e?.connection.db.close()}catch{}}var ne=ar.parentPort;ne&&(ne.on("message",e=>{Me.clear(),ne.postMessage(dr(e)),Me.schedule(()=>D?.connection.db??null)}),ne.on("close",oe));0&&(module.exports={closeOrchestrationReader,handleOrchestrationRead});
