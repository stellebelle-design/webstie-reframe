/* One page for each client: Estelle's private notes, their programme, workouts, check-ins and questionnaire.
   Admins only. The database checks that itself for every table read here.
   The cards are the same ones the "everyone" lists use, so there is one place to change each of them. */
(function(){
 const db=window.reframeSupabaseClient,byId=id=>document.getElementById(id);
 const heading=byId("place-client"),plan=byId("clientPagePlan"),email=byId("clientPageEmail"),message=byId("clientPageMessage"),body=byId("clientPageBody"),everyone=byId("adminEveryone");
 if(!db||!heading||!body)return;
 const make=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const button=(text,cls,run)=>{const n=make("button",cls,text);n.type="button";n.addEventListener("click",run);return n;};
 const pad=n=>String(n).padStart(2,"0"),dayKey=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join("-");
 const asDate=value=>new Date(String(value).length===10?value+"T12:00:00":value);
 const date=value=>asDate(value).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:asDate(value).getFullYear()===new Date().getFullYear()?undefined:"numeric"});
 const daysBetween=(a,b)=>Math.round((asDate(dayKey(asDate(b)))-asDate(dayKey(asDate(a))))/864e5);
 const ago=value=>{const n=daysBetween(value,new Date());return n<=0?"Today":n===1?"Yesterday":n<14?n+" days ago":date(value);};
 let showing=0,listsOld=false,keepNotes=null; // keepNotes saves anything typed but not saved yet. showing goes up each time, so a slow answer never lands on someone else's page.

 async function rows(query){const {data,error}=await query;if(error)throw error;return data||[];}
 function section(id,title){const n=make("section","client-page-part");n.id="client-"+id;n.dataset.part=id;const h=make("h3",null,title);h.tabIndex=-1;n.append(h);body.append(n);return n;}
 function fact(name,value){const n=make("div");n.append(make("dt",null,name),make("dd",null,value));return n;}
 function goTo(id){const part=byId("client-"+id);if(!part)return;part.scrollIntoView({block:"start"});part.querySelector("h3").focus({preventScroll:true});}

 function where(product,start){
  const known=window.reframePlans[product];
  if(!known)return "One-off programme";
  if(!start)return "Start date not chosen yet";
  const today=dayKey(new Date()),end=window.reframePlanEnd(product,start);
  if(today<start)return "Starts "+date(start);
  if(today>=end)return "Finished "+date(end);
  const week=Math.floor(daysBetween(start,today)/7)+1,weeks=known.days&&known.days/7;
  return "Week "+week+(weeks?" of "+weeks:"")+", finishes "+date(end);
 }

 function privateNotes(host,userId){
  host.append(make("p","client-page-line","Only you can see these. Clients can ask for a copy of what you keep about them, so write it as if they might read it one day."));
  const area=make("textarea"),save=make("button","admin-save","Save my notes"),status=make("p","admin-status");
  area.rows=6;area.maxLength=10000;area.disabled=true;area.setAttribute("aria-label","Your private notes");area.placeholder="Anything you want to remember, like what you talked about on your call or how they like to be encouraged.";
  save.type="button";save.disabled=true;status.setAttribute("role","status");host.append(area,save,status);
  let saved="",queue=Promise.resolve();
  const store=async()=>{
   const note=area.value.trim();
   if(note===saved)return;
   status.textContent="Saving…";
   const {error}=note?await db.from("client_private_notes").upsert({user_id:userId,note,updated_at:new Date().toISOString()},{onConflict:"user_id"}):await db.from("client_private_notes").delete().eq("user_id",userId);
   if(error){
    console.error("Could not save the private notes:",error);status.textContent="That didn’t save. Please try again.";
    if(!host.isConnected)alert("Your last private note didn’t save. Here it is, so you can copy it:\n\n"+note);
    return;
   }
   saved=note;status.textContent=note?"Saved":"Removed";
  };
  // One save at a time, in order. Leaving the box saves too, so nothing is lost if she forgets the button.
  const keep=()=>{queue=queue.then(store);return queue;};
  area.addEventListener("change",keep);
  keepNotes=()=>{if(!area.disabled&&area.value.trim()!==saved)return keep();};
  area.addEventListener("input",()=>{status.textContent="";});
  save.addEventListener("click",async()=>{await keep();if(area.value.trim()===saved)status.textContent=saved?"Saved":"";});
  return db.from("client_private_notes").select("note").eq("user_id",userId).maybeSingle().then(({data,error})=>{
   if(error){console.error("Could not load the private notes:",error);status.textContent="Your notes couldn’t load just now. Please refresh the page before you write anything.";return;}
   area.value=saved=data?.note||"";area.disabled=save.disabled=false;
  });
 }

 function checkIns(host,list,reviews,c){
  const holder=make("div","onboarding-admin-list");host.append(holder);
  if(!list.length)holder.append(make("p","admin-status","No check-ins yet. They’ll show here as soon as "+c.first+" sends one."));
  let shown=0;
  const more=button("Show older check-ins","admin-row-button",()=>show(10));
  function show(count){
   list.slice(shown,shown+count).forEach(item=>holder.append(window.adminCheckinCard(item,c.name,true)));
   shown+=count;more.hidden=shown>=list.length;
  }
  show(3);
  // A job can point at an older check-in, so bring it into view first.
  host.openCheckin=id=>{
   const at=list.findIndex(x=>x.id===id);if(at<0)return;
   if(at>=shown)show(at-shown+1);
   const card=[...holder.children].find(x=>x.dataset.checkinId===id);card.open=true;card.scrollIntoView({block:"center"});
  };
  const actions=make("div","admin-actions");
  actions.append(more,button(reviews.length?"Open their progress reviews":"Write a progress review","admin-row-button",()=>window.openAdminProgressReviewForTask("",c.userId).catch(error=>{console.error("Could not open the review:",error);})));
  host.append(actions);
  if(reviews.length)host.append(make("p","client-page-line","Last review: "+date(reviews[0].period_start)+" to "+date(reviews[0].period_end)+"."));
 }

 const leave=()=>{keepNotes?.();keepNotes=null;};
 // Closing the tab too quickly: the browser asks first, and the notes are saved meanwhile.
 window.addEventListener("beforeunload",event=>{if(keepNotes?.())event.preventDefault();});

 window.loadAdminClientPage=async userId=>{
  leave();
  const mine=++showing,still=()=>mine===showing;
  listsOld=true;body.replaceChildren();heading.textContent="client";plan.textContent="";email.hidden=true;message.textContent="Loading…";
  try{
   const read=(table,columns)=>db.from(table).select(columns).eq("user_id",userId);
   const [access,bought,forms,dates,checkins,reviews,workouts,names,people]=await Promise.all([
    rows(read("client_access","user_id,status")),
    rows(read("client_purchases","product_key,payment_status,created_at").in("payment_status",["paid","active"]).order("created_at",{ascending:false})),
    rows(read("client_onboarding","id,purchase_id,user_id,product_key,responses,health_responses,health_information_consent,health_information_consented_at,submitted_at").order("submitted_at",{ascending:false})),
    rows(read("client_programme_schedules","programme_start_date")),
    rows(read("client_checkins","id,user_id,week_start,energy,mood,confidence,consistency,wins,support_needed,coach_feedback,created_at").order("week_start",{ascending:false})),
    rows(read("client_progress_reviews","period_start,period_end").order("period_start",{ascending:false})),
    rows(read("client_workouts","finished_at").order("finished_at",{ascending:false}).limit(1)),
    window.reframeGetClientNames([userId]),window.reframePeople?.()
   ]);
   if(!still())return;
   if(!access.length&&!forms.length&&!bought.length){message.textContent="I couldn’t find this client. Their information may have been deleted.";return;}
   const name=names.get(userId)||"Client",isNew=/^New client|@/.test(name),first=isNew?"them":name.split(/\s+/)[0];
   const coaching=bought.find(x=>window.reframePlans[x.product_key]),product=coaching?.product_key||bought[0]?.product_key||forms[0]?.product_key;
   const c={userId,name,first,product},start=dates[0]?.programme_start_date,known=window.reframePlans[product];
   heading.textContent=name;message.textContent="";
   plan.textContent=(known?.name||"One-off programme")+(access[0]?.status==="active"?"":" · their access is off");
   const address=(people?.clients||[]).find(x=>x.user_id===userId)?.email;
   if(address){email.href="https://mail.google.com/mail/?"+new URLSearchParams({view:"cm",fs:"1",to:address});email.hidden=false;}

   const facts=make("dl","client-page-facts");
   facts.append(fact("Where they are",where(product,start)),fact("Last workout",workouts.length?ago(workouts[0].finished_at):"None yet"));
   if(known)facts.append(fact("Last check-in",checkins.length?ago(checkins[0].created_at):"None yet"));
   body.append(facts);

   // Safety answers and allergies stay in sight, so they're never missed when writing a plan.
   const health=forms[0]?.health_responses||{},screening=Array.isArray(health.screening)?health.screening:[],yes=screening.filter(x=>x.answer==="Yes").length;
   const remember=[];
   if(forms.length&&!screening.length)remember.push("The safety questions haven’t been answered.");
   if(yes)remember.push("Answered yes to "+yes+" safety question"+(yes===1?"":"s")+".");
   if(health.allergies)remember.push("Allergies or intolerances: "+health.allergies);
   if(remember.length){
    const box=make("div","client-page-remember");box.append(make("strong",null,"Keep in mind"),...remember.map(x=>make("p",null,x)),button("Read their answers","admin-link",()=>{const card=body.querySelector("#client-questionnaire details");if(card)card.open=true;goTo("questionnaire");}));
    body.append(box);
   }

   const jump=make("nav","client-page-jump");jump.setAttribute("aria-label","Parts of this page");body.append(jump);
   const part=(id,title,label)=>{jump.append(button(label,"",()=>goTo(id)));return section(id,title);};

   const waiting=[privateNotes(part("notes","your notes","Your notes"),userId)];

   const programme=part("programme","programme","Programme"),programmes=make("div","onboarding-admin-list programme-readiness-wrap");programme.append(programmes);
   if(!forms.length)programmes.append(make("p","admin-status","You can start this once their questionnaire is in."));
   else{
    programmes.append(make("p","admin-status","Loading their programme…"));
    waiting.push(Promise.all(forms.map(form=>window.adminProgrammeRow(form,name,true))).then(cards=>{if(!still())return;programmes.replaceChildren(...cards);cards[0].open=true;})
     .catch(error=>{console.error("Could not load their programme:",error);programmes.replaceChildren(make("p","admin-status","Their programme couldn’t load just now. Please refresh the page and try again."));}));
   }

   const trained=part("workouts","workouts","Workouts");
   if(forms.length)trained.append(window.adminClientWorkouts(forms[0].id,null,userId));
   else trained.append(make("p","admin-status","Nothing saved yet. Each workout shows here once they finish it on their phone."));

   if(known){
    checkIns(part("checkins","check-ins","Check-ins"),checkins,reviews,c);
    waiting.push(window.showClientNote(part("message","a note for "+first,"Note for "+first),c));
   }

   const answers=part("questionnaire","questionnaire","Questionnaire"),holder=make("div","onboarding-admin-list");answers.append(holder);
   if(!forms.length)holder.append(make("p","admin-status","They haven’t sent this yet."));
   forms.forEach(form=>holder.append(window.adminQuestionnaireCard(form,name,true)));
   await Promise.all(waiting);
  }catch(error){
   if(!still())return;
   console.error("Could not load this client's page:",error);
   body.replaceChildren(button("Try again","admin-save",()=>window.loadAdminClientPage(userId)));message.textContent="This page couldn’t load just now.";
  }
 };
 // Nothing about a client stays behind once Estelle leaves their page.
 window.closeAdminClientPage=()=>{leave();showing++;body.replaceChildren();heading.textContent="client";plan.textContent=message.textContent="";email.hidden=true;email.removeAttribute("href");};

 window.openAdminClient=async(userId,part,checkinId)=>{
  if(!userId)throw new Error("This job isn’t linked to a client.");
  scrollTo(0,0);
  await window.goAdminPlace("client-"+userId);
  if(!part){heading.focus({preventScroll:true});return;}
  goTo(part);
  if(part==="questionnaire"){const card=body.querySelector("#client-questionnaire details");if(card)card.open=true;}
  if(checkinId)byId("client-checkins")?.openCheckin(checkinId);
 };

 // The lists of everyone were loaded at sign-in. Bring them up to date after a change on someone's own page.
 window.refreshAdminClientLists=()=>{
  if(!listsOld||!everyone?.open)return;
  listsOld=false;
  window.loadAdminCheckins?.();window.loadAdminProgrammeReadiness?.();window.loadAdminOnboarding?.();window.loadAdminCoachingOverview?.();
 };
 everyone?.addEventListener("toggle",window.refreshAdminClientLists);
})();
