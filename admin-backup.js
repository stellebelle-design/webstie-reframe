/* Settings: "Download a backup". Everything comes from the admin_backup() database function
   (supabase/migrations/20261230_admin_backup.sql), which checks for an admin itself.
   The file opens in any browser to read, and holds an exact copy of the data for putting it back. */
(function(){
 const db=window.reframeSupabaseClient,button=document.getElementById("downloadBackup"),status=document.getElementById("backupStatus"),last=document.getElementById("backupLast"),nudge=document.getElementById("backupNudge");
 if(!db||!button||!status||!last||!nudge)return;
 const KEY="reframe-last-backup",WEEK=7*864e5;
 const names={enquiries:"Applications",client_purchases:"What clients have bought",client_access:"Who can get into the client space",client_onboarding:"Questionnaires",client_checkins:"Weekly check-ins",client_progress_reflections:"Clients’ progress reflections",client_progress_reviews:"Your progress reviews",client_workouts:"Saved workouts",client_wins:"Small wins",client_favourites:"Favourite recipes",client_notes:"Your notes to clients",client_private_notes:"Your private notes about clients",client_programme_copies:"Clients’ programmes",client_programme_schedules:"Programme start dates",client_programme_readiness:"Programmes marked ready",client_communication_tasks:"Emails to clients",plan_end_requests:"End my plan requests",admin_tasks:"Your jobs",recipes:"Recipes",client_content:"Client space words and guides"};
 const words=key=>{const text=key.replace(/_/g," ");return text[0].toUpperCase()+text.slice(1);};
 const safe=value=>String(value).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
 const day=date=>new Date(date).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"});

 function show(value){
  if(value===null||value===undefined||value==="")return "";
  if(typeof value==="boolean")return value?"Yes":"No";
  if(Array.isArray(value))return value.length?"<ul>"+value.map(x=>"<li>"+show(x)+"</li>").join("")+"</ul>":"";
  if(typeof value==="object")return "<dl>"+rows(value)+"</dl>";
  return safe(value).replace(/\n/g,"<br>");
 }
 const rows=object=>Object.entries(object).map(([key,value])=>[key,show(value)]).filter(x=>x[1]!=="").map(([key,html])=>"<dt>"+safe(words(key))+"</dt><dd>"+html+"</dd>").join("");

 function page(data){
  const emails=new Map(data.accounts.map(x=>[x.id,x.email]));
  const order=[...Object.keys(names),...Object.keys(data.tables).filter(x=>!names[x])].filter(x=>data.tables[x]);
  const parts=order.map(table=>{
   const list=data.tables[table];
   const items=list.map(row=>{
    // The guides are whole designed pages, so only their titles are shown. The copy below still has them.
    const {user_id,...rest}=table==="client_content"?{name:row.title||row.key}:row;
    return "<article>"+(user_id?"<h3>"+safe(emails.get(user_id)||"Account no longer exists")+"</h3>":"")+"<dl>"+rows(rest)+"</dl></article>";
   }).join("");
   return "<details><summary>"+safe(names[table]||words(table))+" ("+list.length+")</summary>"+(items||"<p>Nothing here yet.</p>")+"</details>";
  }).join("");
  const exact=JSON.stringify(data).replace(/</g,"\\u003c");
  return `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>Reframe Life backup, ${day(data.made_at)}</title>
<style>body{margin:0;background:#F3EFE6;color:#17160F;font:16px/1.55 Inter,Arial,sans-serif}main{max-width:820px;margin:auto;padding:40px 20px}h1{font:400 2.4rem Georgia,serif;margin:0 0 8px}details{background:#fff;border:1px solid #E4DDCC;border-radius:10px;margin:12px 0;padding:14px 18px}summary{cursor:pointer;font-weight:600}article{border-top:1px solid #E4DDCC;margin-top:14px;padding-top:14px}h3{margin:0 0 8px;font-size:1rem}dl{margin:0;display:grid;grid-template-columns:minmax(120px,1fr) 2.4fr;gap:4px 16px}dt{color:#6b6656}dd{margin:0;overflow-wrap:anywhere}ul{margin:0;padding-left:18px}@media(max-width:560px){dl{display:block}dd{margin-bottom:8px}}</style></head>
<body><main><h1>Your backup</h1><p>Made on ${day(data.made_at)}. This holds clients’ private information, including health answers, so keep it on your own computer and don’t email or share it.</p>
<details><summary>Accounts (${data.accounts.length})</summary><dl>${data.accounts.map(x=>"<dt>"+day(x.created_at)+"</dt><dd>"+safe(x.email||"No email")+"</dd>").join("")}</dl></details>${parts}
<p>Not in here: passwords (clients would choose a new one), your Google Drive connection, recipe photos, programmes (they’re in Google Drive) and payments (they’re in Stripe).</p></main>
<script type="application/json" id="reframe-backup">${exact}</script></body></html>`;
 }

 const lastBackup=()=>Number(localStorage.getItem(KEY))||0;
 function showLast(){
  last.textContent=lastBackup()?"Last backup on this computer: "+day(lastBackup())+".":"You haven’t made a backup on this computer yet.";
 }
 async function showNudge(){
  nudge.hidden=true;
  if(Date.now()-lastBackup()<WEEK)return;
  // Only worth asking once there's a client to back up.
  const {data,error}=await db.from("client_purchases").select("user_id").limit(1);
  if(error){console.error("Backup reminder:",error);return;}
  nudge.hidden=!data.length;
 }
 button.addEventListener("click",async()=>{
  button.disabled=true;status.textContent="Collecting everything…";
  try{
   const {data,error}=await db.rpc("admin_backup");
   if(error)throw error;
   if(!data?.tables||!Array.isArray(data.accounts))throw new Error("The backup came back empty.");
   const link=document.createElement("a"),made=new Date(data.made_at);
   link.href=URL.createObjectURL(new Blob([page(data)],{type:"text/html"}));
   link.download="reframe-life-backup-"+made.toLocaleDateString("en-CA")+".html";
   document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000);
   localStorage.setItem(KEY,Date.now());showLast();nudge.hidden=true;
   status.textContent="Done. It’s in your Downloads, called "+link.download+".";
  }catch(error){
   console.error("Backup:",error);
   status.textContent="The backup didn’t work, so nothing was saved. Please try again.";
  }
  button.disabled=false;
 });
 window.loadAdminBackup=()=>{showLast();showNudge();};
})();
