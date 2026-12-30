// Signing in, and Estelle's side of the hub. Clients go on to client-space.html. The login handler is attached even if the
// Supabase CDN/config is unavailable, preventing a silent native form reload.
(function initialiseClientAccess(){
  const loginScreen = document.querySelector("#loginScreen");
  const hubShell = document.querySelector("#hubShell");
  const loginForm = document.querySelector("#loginForm");
  const loginMessage = document.querySelector("#loginMessage");
  const loginSubmit = document.querySelector("#loginSubmit");
  const signOutButton = document.querySelector("#signOutButton");
  const adminPanel = document.querySelector("#adminPanel");
  const config = window.REFRAME_SUPABASE_CONFIG;
  const showMessage = (message, isError = true) => {
    if (!loginMessage) return;
    loginMessage.textContent = message;
    loginMessage.dataset.state = isError ? "error" : "success";
  };

  let client = null;
  let clientInitError = null;
  try {
    if (window.supabase && config?.url && config?.publishableKey) {
      client = window.supabase.createClient(config.url, config.publishableKey);
      window.reframeSupabaseClient = client;
    }
  } catch (error) {
    clientInitError = error;
    console.error("Reframe Life sign-in service could not initialise:", error);
  }

  async function checkAccess(session) {
    if (!session?.user) {
      hubShell.hidden = true;
      loginScreen.hidden = false;
      return false;
    }
    const { data, error } = await client
      .from("client_access")
      .select("status")
      .eq("user_id", session.user.id)
      .maybeSingle();
    if (error || data?.status !== "active") {
      await client.auth.signOut({ scope: "local" });
      hubShell.hidden = true;
      loginScreen.hidden = false;
      showMessage("We couldn't verify active client access for this account. Please contact Reframe Life if you think this is a mistake.");
      return false;
    }
    const { data: adminRecord } = await client.from("admin_users").select("user_id").eq("user_id", session.user.id).maybeSingle();
    if (!adminRecord) {
      // Clients have their own space. If they came from their workouts page to sign in, take them back there.
      let next = null;
      try { next = sessionStorage.getItem("reframe-after-sign-in"); sessionStorage.removeItem("reframe-after-sign-in"); } catch { /* The client space is fine. */ }
      window.location.replace(next === "workout.html" ? next : "client-space.html");
      return true;
    }
    loginScreen.hidden = true;
    hubShell.hidden = false;
    document.body.classList.add("hub-admin-mode");
    if (adminPanel) adminPanel.hidden = false;
    window.startAdminPlaces?.();
    if (window.loadAdminRecipes) await window.loadAdminRecipes();
    if (window.loadAdminApplications) await window.loadAdminApplications();
    if (window.loadAdminOnboarding) await window.loadAdminOnboarding();
    if (window.loadAdminCheckins) await window.loadAdminCheckins();
    if (window.loadAdminProgressReviews) await window.loadAdminProgressReviews();
    if (window.loadAdminProgrammeReadiness) await window.loadAdminProgrammeReadiness();
    if (window.loadAdminClientRetention) await window.loadAdminClientRetention();
    if (window.loadAdminCoachingOverview) await window.loadAdminCoachingOverview();
    if (window.loadAdminCommunications) await window.loadAdminCommunications();
    if (window.loadAdminTasks) await window.loadAdminTasks();
    if (window.loadAdminOverview) await window.loadAdminOverview();
    if (window.loadAdminClientDirectory) await window.loadAdminClientDirectory();
    if (window.loadAdminCoachingCalendar) await window.loadAdminCoachingCalendar();
    if (window.loadAdminBusiness) await window.loadAdminBusiness();
    window.loadAdminBackup?.();
    return true;
  }

  // Always prevent the browser's default form navigation, even if auth is offline.
  loginForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (loginForm && !loginForm.reportValidity()) return;
    if (!client) {
      showMessage(clientInitError
        ? "The sign-in service couldn't start. Please contact Reframe Life so we can check the connection."
        : "The sign-in service hasn't loaded. Please refresh the page and try again.");
      return;
    }
    if (loginSubmit) {
      loginSubmit.disabled = true;
      loginSubmit.textContent = "Signing in…";
    }
    showMessage("");
    try {
      const email = document.querySelector("#loginEmail").value.trim();
      const password = document.querySelector("#loginPassword").value;
      const { data, error } = await client.auth.signInWithPassword({ email, password });
      if (error) {
        console.error("Reframe Life sign-in error:", error);
        showMessage("We couldn't sign you in. Please check your details or try again shortly.");
      } else {
        await checkAccess(data.session);
      }
    } catch (error) {
      console.error("Reframe Life sign-in could not complete:", error);
      showMessage("The sign-in service didn't respond. Please wait a moment and try again.");
    } finally {
      if (loginSubmit) {
        loginSubmit.disabled = false;
        loginSubmit.innerHTML = 'Sign in <span>↗</span>';
      }
    }
  });

  signOutButton?.addEventListener("click", async () => {
    if (!client) return;
    try {
      await client.auth.signOut({ scope: "local" });
      // Clear their programme from this device. Only workouts still waiting to send are kept.
      try {
        Object.keys(localStorage).filter(key => key.startsWith("reframe-workout-")).forEach(key => {
          const waiting = JSON.parse(localStorage.getItem(key))?.waiting || [];
          if (waiting.length) localStorage.setItem(key, JSON.stringify({ waiting })); else localStorage.removeItem(key);
        });
      } catch { /* Nothing kept, or private browsing. */ }
      hubShell.hidden = true;
      loginScreen.hidden = false;
      document.querySelector("#loginPassword").value = "";
      showMessage("You have been signed out.", false);
    } catch (error) {
      console.error("Reframe Life sign-out error:", error);
      showMessage("We couldn't complete sign-out. Please refresh the page.");
    }
  });

  if (!client) {
    showMessage("The sign-in service hasn't loaded. Please refresh the page and try again.");
    return;
  }

  client.auth.getSession()
    .then(async ({ data: { session } }) => {
      // The admin tools are in later scripts. Wait for them, or a fast answer leaves sections stuck on "Loading".
      if (document.readyState === "loading") await new Promise(resolve => document.addEventListener("DOMContentLoaded", resolve, { once: true }));
      return checkAccess(session);
    })
    .catch(error => {
      console.error("Reframe Life session restore error:", error);
      showMessage("We couldn't restore your previous session. Please try signing in below.");
    });
})();

/* Admin-only recipe management. Admin status is verified against the protected admin_users table. */
(function initialiseRecipeManager(){
  const client = window.reframeSupabaseClient;
  const panel = document.querySelector("#adminPanel");
  const form = document.querySelector("#recipeAdminForm");
  if (!client || !panel || !form) return;
  const byId = id => document.getElementById(id);
  const message = text => { byId("adminMessage").textContent = text; };
  const lines = value => value.split("\n").map(x => x.trim()).filter(Boolean);
  // The same names as the filters in client-space.js.
  const tagBoxes = ["Quick","One pan","Meal prep","Something sweet","Extra hungry","Cheap"].map(tag => {
    const label = document.createElement("label"), box = document.createElement("input");
    box.type = "checkbox"; box.value = tag; label.append(box, " " + tag); byId("adminTags").append(label); return box;
  });
  async function uploadPhoto(file) {
    if (!file) return null;
    if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      throw new Error("Please choose a JPG, PNG or WebP image under 5MB.");
    }
    const { data: userData } = await client.auth.getUser();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
    const path = userData.user.id + "/" + Date.now() + "-" + safeName;
    const { error } = await client.storage.from("client-resources").upload(path, file, { upsert:false, contentType:file.type });
    if (error) throw error;
    return path;
  }
  async function loadAdminRecipes(){
    const list = byId("adminRecipeList");
    list.textContent = "Loading recipes…";
    const { data, error } = await client.from("recipes")
      .select("id,title,category,is_published,description,ingredients,instructions,prep_minutes,cook_minutes,calories,protein,carbohydrates,fat,image_url,tags,allergens,swap")
      .order("created_at",{ascending:false});
    if (error) { list.textContent = "Couldn't load recipes: " + error.message; return; }
    list.replaceChildren();
    (data || []).forEach(recipe => {
      const row = document.createElement("div"); row.className = "admin-recipe-row";
      const details = document.createElement("div");
      const title = document.createElement("strong"); title.textContent = recipe.title;
      const status = document.createElement("small"); status.textContent = ({breakfast:"Breakfast",lunch:"Lunch or dinner",dinner:"Lunch or dinner",snacks:"Snack"}[recipe.category] || "Other") + (recipe.allergens ? "" : " · Add the allergens") + " · " + (recipe.is_published ? "Published" : "Unpublished");
      details.append(title,status);
      const actions = document.createElement("div"); actions.className = "admin-row-actions";
      const edit = document.createElement("button"); edit.type="button"; edit.className="admin-row-button"; edit.textContent="Edit";
      edit.addEventListener("click",()=>editRecipe(recipe));
      const remove = document.createElement("button"); remove.type="button"; remove.className="admin-row-button"; remove.textContent="Delete";
      remove.addEventListener("click",async()=>{
        if (!window.confirm("Delete “" + recipe.title + "”? This cannot be undone.")) return;
        const { error: deleteError } = await client.from("recipes").delete().eq("id",recipe.id);
        if (deleteError) message("Couldn't delete recipe: " + deleteError.message);
        else { message("Recipe deleted."); await loadAdminRecipes(); }
      });
      actions.append(edit,remove); row.append(details,actions); list.append(row);
    });
    if (!data?.length) list.textContent = "No recipes yet. Add your first recipe above.";
  }
  function editRecipe(r){
    byId("adminRecipeId").value=r.id;
    byId("adminTitle").value=r.title || "";
    byId("adminCategory").value=r.category === "lunch" ? "dinner" : r.category || "breakfast";
    byId("adminAllergens").value=r.allergens || "";
    byId("adminSwap").value=r.swap || "";
    tagBoxes.forEach(box => { box.checked=(r.tags || []).includes(box.value); });
    byId("adminDescription").value=r.description || "";
    byId("adminIngredients").value=(r.ingredients || []).join("\n");
    byId("adminInstructions").value=(r.instructions || []).join("\n");
    byId("adminPrep").value=r.prep_minutes ?? "";
    byId("adminCook").value=r.cook_minutes ?? "";
    byId("adminCalories").value=r.calories ?? "";
    byId("adminProtein").value=r.protein ?? "";
    byId("adminCarbs").value=r.carbohydrates ?? "";
    byId("adminFat").value=r.fat ?? "";
    byId("adminPublished").checked=!!r.is_published;
    byId("adminCancel").hidden=false;
    byId("adminSave").textContent="Update recipe";
    form.scrollIntoView({behavior:"smooth",block:"start"});
  }
  function resetForm(){
    form.reset(); byId("adminRecipeId").value="";
    byId("adminCancel").hidden=true; byId("adminSave").textContent="Save recipe";
  }
  byId("adminCancel").addEventListener("click",()=>{resetForm();message("");});
  form.addEventListener("submit",async event=>{
    event.preventDefault(); byId("adminSave").disabled=true; message("Saving…");
    try {
      const id=byId("adminRecipeId").value;
      const payload={
        title:byId("adminTitle").value.trim(),
        category:byId("adminCategory").value,
        allergens:byId("adminAllergens").value.trim(),
        swap:byId("adminSwap").value.trim(),
        tags:tagBoxes.filter(box => box.checked).map(box => box.value),
        description:byId("adminDescription").value.trim(),
        ingredients:lines(byId("adminIngredients").value),
        instructions:lines(byId("adminInstructions").value),
        prep_minutes:byId("adminPrep").value ? Number(byId("adminPrep").value) : null,
        cook_minutes:byId("adminCook").value ? Number(byId("adminCook").value) : null,
        calories:byId("adminCalories").value ? Number(byId("adminCalories").value) : null,
        protein:byId("adminProtein").value ? Number(byId("adminProtein").value) : null,
        carbohydrates:byId("adminCarbs").value ? Number(byId("adminCarbs").value) : null,
        fat:byId("adminFat").value ? Number(byId("adminFat").value) : null,
        is_published:byId("adminPublished").checked
      };
      const file=byId("adminImage").files[0];
      if(file) payload.image_url=await uploadPhoto(file);
      const result=id
        ? await client.from("recipes").update(payload).eq("id",id)
        : await client.from("recipes").insert(payload);
      if(result.error) throw result.error;
      message(id ? "Recipe updated." : "Recipe added.");
      resetForm(); await loadAdminRecipes();
    } catch(error) { message("Couldn't save: " + (error.message || "Please try again.")); }
    finally { byId("adminSave").disabled=false; }
  });
  window.loadAdminRecipes=loadAdminRecipes;
})();

/* Admin display names: keep UUIDs as database keys, but show people-friendly names in admin tools. */
window.reframeGetClientNames = async function(userIds){
  const client=window.reframeSupabaseClient;
  const ids=[...new Set((userIds||[]).filter(Boolean))];
  const result=new Map();
  if(!client||!ids.length)return result;
  const {data,error}=await client.from('client_onboarding').select('user_id,responses,submitted_at').in('user_id',ids).order('submitted_at',{ascending:false});
  if(error)throw error;
  (data||[]).forEach(item=>{if(!result.has(item.user_id)){const name=typeof item.responses?.full_name==='string'&&item.responses.full_name.trim()?item.responses.full_name.trim():(typeof item.responses?.name==='string'?item.responses.name.trim():'');result.set(item.user_id,name||'Client');}});
  const missing=ids.filter(id=>!result.has(id));
  if(missing.length){
    const known=new Map(((await window.reframePeople?.())?.clients||[]).map(x=>[x.user_id,x.name||x.email]));
    missing.forEach(id=>result.set(id,known.get(id)||'New client (no questionnaire yet)'));
  }
  return result;
};
/* Coaching length for each plan. One-off programmes have no end date. */
window.reframePlans={
  coaching_4_week:{name:"4 weeks of coaching",days:28},
  coaching_8_week:{name:"8 weeks of coaching",days:56},
  coaching_12_week:{name:"12 weeks of coaching",days:84},
  coaching_6_month:{name:"6 months of coaching",months:6}
};
window.reframePlanEnd=(productKey,start)=>{
  const plan=window.reframePlans[productKey];
  if(!plan||!start)return null;
  const end=new Date(start+"T12:00:00"),day=end.getDate();
  if(plan.months){end.setMonth(end.getMonth()+plan.months);if(end.getDate()<day)end.setDate(0);}else end.setDate(end.getDate()+plan.days);
  return [end.getFullYear(),String(end.getMonth()+1).padStart(2,"0"),String(end.getDate()).padStart(2,"0")].join("-");
};
/* Estelle's own login needs client_access too, but she isn't a client. Kept if it has a questionnaire (a test client). */
window.reframeClientsOnly=async function(rows){
  const client=window.reframeSupabaseClient;
  const {data:admins,error}=await client.from("admin_users").select("user_id");
  if(error)throw error;
  const adminIds=(admins||[]).map(x=>x.user_id);
  if(!adminIds.length)return rows||[];
  const {data:forms,error:formsError}=await client.from("client_onboarding").select("user_id").in("user_id",adminIds);
  if(formsError)throw formsError;
  const testers=new Set((forms||[]).map(x=>x.user_id));
  return (rows||[]).filter(x=>!adminIds.includes(x.user_id)||testers.has(x.user_id));
};
/* Admin-only coaching end dates for the six-month retention process. */
(function initialiseClientRetentionAdmin(){
  const client=window.reframeSupabaseClient;
  const root=document.querySelector("#clientRetentionAdminList");
  const status=document.querySelector("#clientRetentionAdminMessage");
  const refresh=document.querySelector("#refreshClientRetentionAdmin");
  const addSixMonths=value=>{const d=new Date(value+"T12:00:00"),day=d.getDate();d.setMonth(d.getMonth()+6);if(d.getDate()<day)d.setDate(0);return d;};
  const showRetentionDate=d=>d.toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"});
  if(!client||!root||!status)return;

  async function load(){
    status.textContent="Loading client accounts and retention dates…";
    root.replaceChildren();
    if(refresh)refresh.disabled=true;
    try{
      const [{data:accessRows,error:accessError},{data:forms,error:formsError},{data:retentionRows,error:retentionError}]=await Promise.all([
        client.from("client_access").select("user_id,status"),
        client.from("client_onboarding").select("user_id,responses,submitted_at").order("submitted_at",{ascending:false}),
        client.rpc("get_client_retention_schedule")
      ]);
      if(accessError)throw accessError;
      if(formsError)throw formsError;
      if(retentionError)throw retentionError;

      const clients=new Map();
      (await window.reframeClientsOnly(accessRows)).forEach(item=>{
        if(item.user_id&&!clients.has(item.user_id))clients.set(item.user_id,{user_id:item.user_id,status:item.status||"unknown"});
      });
      if(!clients.size){
        status.textContent="No client accounts found yet.";
        return;
      }
      const names=await window.reframeGetClientNames([...clients.keys()]);
      const dates=new Map((retentionRows||[]).map(item=>[item.user_id,item.coaching_ended_at]));
      status.textContent=clients.size+" client account"+(clients.size===1?"":"s")+" found. Only record a date once coaching has actually ended.";

      [...clients.values()].forEach(item=>{
        const row=document.createElement("article");row.className="onboarding-submission";
        const details=document.createElement("div");details.className="submission-details";
        const heading=document.createElement("strong");heading.textContent=names.get(item.user_id)||"Client";
        const meta=document.createElement("small");meta.textContent="Access status: "+item.status;
        const label=document.createElement("label");label.className="submission-answer";
        const title=document.createElement("strong");title.textContent="Actual coaching end date";
        const input=document.createElement("input");input.type="date";
        const existing=dates.get(item.user_id);
        if(existing)input.value=String(existing).slice(0,10);
        const button=document.createElement("button");button.type="button";button.className="admin-save";
        button.textContent=existing?"Update end date":"Record end date";
        const message=document.createElement("p");message.className="admin-status";message.setAttribute("role","status");
        const note=document.createElement("small");note.textContent="The six-month retention period starts from this date. Do not enter a date for a pause or an ongoing programme.";
       const due=document.createElement("p");due.className="admin-status";
       const updateDue=()=>{due.textContent=input.value?"Secure deletion due: "+showRetentionDate(addSixMonths(input.value)):"The secure-deletion due date will appear here once you choose an end date.";};
       updateDue();input.addEventListener("change",updateDue);
        button.addEventListener("click",async()=>{
          if(!input.value){message.textContent="Please choose the date coaching actually ended.";return;}
          if(!window.confirm("Record "+input.value+" as the date this client's coaching ended? This starts their six-month retention period."))return;
          button.disabled=true;message.textContent="Saving end date…";
          try{
            const endedAt=new Date(input.value+"T00:00:00.000Z").toISOString();
            const {error:saveError}=await client.rpc("record_client_coaching_end",{
              p_user_id:item.user_id,
              p_coaching_ended_at:endedAt
            });
            if(saveError)throw saveError;
            message.textContent="Coaching end date saved. The six-month retention period is now recorded.";window.refreshAdminToday?.();
            button.textContent="Update end date";
            dates.set(item.user_id,endedAt);
          }catch(error){
            console.error("Could not record coaching end date:",error);
            message.textContent="We couldn't save this date. Please check your admin access and try again.";
          }finally{button.disabled=false;}
        });
        label.append(title,input);
        details.append(heading,meta,label,note,due,button,message);
        row.append(details);root.append(row);
      });
    }catch(error){
      console.error("Could not load client retention dates:",error);
      status.textContent="We couldn't load the retention panel. Please check admin access and the retention database setup.";
    }finally{if(refresh)refresh.disabled=false;}
  }
  refresh?.addEventListener("click",load);
  window.loadAdminClientRetention=load;
})();


/* Where each coaching client is in their plan. */
(function initialiseAdminCoachingOverview(){
  const client=window.reframeSupabaseClient;
  const root=document.querySelector("#coachingOverviewList");
  const status=document.querySelector("#coachingOverviewMessage");
  const refresh=document.querySelector("#refreshCoachingOverview");
  if(!client||!root||!status)return;
  const fmt=value=>value?new Date(value+"T12:00:00").toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric"}):"Not set";
  const dateString=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  async function load(){
    root.replaceChildren();status.textContent="Loading ongoing coaching clients…";if(refresh)refresh.disabled=true;
    try{
      const [{data:purchases,error:purchaseError},{data:forms,error:formError},{data:schedules,error:scheduleError},{data:reviews,error:reviewError}]=await Promise.all([
        client.from("client_purchases").select("user_id,product_key,payment_status,created_at").in("product_key",Object.keys(window.reframePlans)).in("payment_status",["paid","active"]).order("created_at",{ascending:false}),
        client.from("client_onboarding").select("id,user_id,product_key,responses,submitted_at").order("submitted_at",{ascending:false}),
        client.from("client_programme_schedules").select("user_id,programme_start_date"),
        client.from("client_progress_reviews").select("user_id,period_start,period_end,progress_summary,wins,challenges,next_goals,coach_feedback,updated_at").order("period_end",{ascending:false})
      ]);
      if(purchaseError)throw purchaseError;if(formError)throw formError;if(scheduleError)throw scheduleError;if(reviewError)throw reviewError;
      const active=new Map();(purchases||[]).forEach(p=>{if(p.user_id&&!active.has(p.user_id))active.set(p.user_id,p);});
      const latestForms=new Map();(forms||[]).forEach(f=>{if(f.user_id&&!latestForms.has(f.user_id))latestForms.set(f.user_id,f);});
      const scheduleByUser=new Map((schedules||[]).map(x=>[x.user_id,x]));
      const reviewsByUser=new Map();(reviews||[]).forEach(r=>{if(!reviewsByUser.has(r.user_id))reviewsByUser.set(r.user_id,[]);reviewsByUser.get(r.user_id).push(r);});
      const ids=[...active.keys()];
      if(!ids.length){status.textContent="No coaching clients yet.";return;}
      const names=await window.reframeGetClientNames(ids);
      status.textContent=ids.length+" coaching client"+(ids.length===1?"":"s")+".";
      for(const userId of ids){
        const form=latestForms.get(userId),schedule=scheduleByUser.get(userId),allClientReviews=reviewsByUser.get(userId)||[];
        const start=schedule?.programme_start_date||null;
        // A review belongs to this coaching programme only when its period starts
        // on or after the recorded programme start date. This excludes test or
        // pre-programme reviews from the live six-month timeline.
        const clientReviews=start?allClientReviews.filter(review=>review.period_start>=start):allClientReviews;
        const plan=window.reframePlans[active.get(userId).product_key];
        const end=window.reframePlanEnd(active.get(userId).product_key,start);
        const now=new Date(),today=dateString(new Date(now.getFullYear(),now.getMonth(),now.getDate()));
        const coachingState=!start?"needs-date":today<start?"upcoming":today>=end?"completed":"active";
        const coachingLabels={"needs-date":"START DATE NEEDED",upcoming:"UPCOMING",active:"ACTIVE",completed:"COMPLETED"};
        const card=document.createElement("article");card.className="onboarding-submission coaching-overview-card";
        const details=document.createElement("div");details.className="submission-details";
        const heading=document.createElement("strong");heading.textContent=names.get(userId)||"Client";
        const packageLine=document.createElement("small");packageLine.textContent=plan.name;
        const stateBadge=document.createElement("span");stateBadge.className="coaching-state-badge";stateBadge.dataset.state=coachingState;stateBadge.textContent=coachingLabels[coachingState];
        const grid=document.createElement("div");grid.className="coaching-overview-grid";
        const addStat=(label,value)=>{const item=document.createElement("div");item.className="coaching-overview-stat";const title=document.createElement("small");title.textContent=label;const val=document.createElement("strong");val.textContent=value;item.append(title,val);grid.append(item);};
        addStat("Coaching start date",fmt(start));
        addStat("Estimated end date",fmt(end));
        addStat("Progress reviews completed",String(clientReviews.length));
        let nextReview="Set a start date first";
        if(start){
          // Use UTC date-only arithmetic so the Sunday milestone cannot shift
          // by a day because of the browser's local timezone.
          const first=new Date(start+"T00:00:00Z");first.setUTCDate(first.getUTCDate()+27);
          while(first.getUTCDay()!==0)first.setUTCDate(first.getUTCDate()+1);
          const now=new Date(),today=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()));
          while(first<today)first.setUTCDate(first.getUTCDate()+28);
          nextReview=first.toISOString().slice(0,10)<=end?first.toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}):"No more before the plan ends";
        }
        addStat("Next four-week review milestone",nextReview);
        details.append(heading,packageLine,stateBadge,grid);
        const latest=clientReviews[0];
        const note=document.createElement("p");note.className="coaching-overview-note";
        note.textContent=latest
          ? "Latest review: "+fmt(latest.period_start)+" – "+fmt(latest.period_end)+(latest.next_goals?" · Next goals: "+latest.next_goals:"")
          : "No four-week progress review has been recorded yet.";
        details.append(note);
        const actions=document.createElement("div");actions.className="admin-actions";
        const reviewButton=document.createElement("button");reviewButton.type="button";reviewButton.className="admin-row-button";reviewButton.textContent="Open progress reviews";
        reviewButton.addEventListener("click",()=>{
          const group=document.querySelector(".progress-review-admin-wrap")?.closest("details.admin-tool-group");
          if(group)group.open=true;
          const target=document.querySelector("#progressReviewAdmin");
          if(target)target.scrollIntoView({behavior:"smooth",block:"start"});
        });
        actions.append(reviewButton);
        if(form){
          const programmeButton=document.createElement("button");programmeButton.type="button";programmeButton.className="admin-row-button";programmeButton.textContent="Open client programme";
          programmeButton.addEventListener("click",async()=>{
            programmeButton.disabled=true;programmeButton.textContent="Finding programme…";
            try{
              const {data,error}=await client.functions.invoke("google-drive-oauth",{body:{action:"get-client-copy",onboarding_id:form.id}});
              if(error)throw error;
              if(data?.copy?.drive_file_url)window.open(data.copy.drive_file_url,"_blank","noopener");
              else{
                const readiness=document.querySelector(".programme-readiness-wrap")?.closest("details.admin-tool-group");
                if(readiness)readiness.open=true;
                document.querySelector("#programmeReadinessList")?.scrollIntoView({behavior:"smooth",block:"start"});
                programmeButton.textContent="Prepare in Programme readiness";
              }
            }catch(error){console.error("Could not open client programme:",error);programmeButton.textContent="Couldn't find programme";}
            finally{programmeButton.disabled=false;}
          });
          actions.append(programmeButton);
        }
        details.append(actions);card.append(details);root.append(card);
      }
    }catch(error){console.error("Could not load coaching overview:",error);status.textContent="We couldn't load the coaching overview. Please check admin access and try again.";}
    finally{if(refresh)refresh.disabled=false;}
  }
  refresh?.addEventListener("click",load);
  window.loadAdminCoachingOverview=load;
})();

/* Admin control for the point at which a client's personalised programme is ready. */
(function initialiseProgrammeReadiness(){
  const client=window.reframeSupabaseClient;
  const list=document.querySelector("#programmeReadinessList");
  const status=document.querySelector("#programmeReadinessMessage");
  const refresh=document.querySelector("#refreshProgrammeReadiness");
  if(!client||!list||!status)return;
  const labels={personalised_programme:"Personalised Training Programme",coaching_4_week:"Four-Week Coaching",coaching_8_week:"Eight-Week Coaching",coaching_12_week:"Twelve-Week Coaching",coaching_6_month:"Six-Month Ongoing Coaching"};
  async function load(){
    status.textContent="Loading submitted questionnaires…";list.replaceChildren();if(refresh)refresh.disabled=true;
    try{
      const {data:forms,error}=await client.from("client_onboarding")
        .select("id,purchase_id,user_id,product_key,responses,health_responses,submitted_at")
        .order("submitted_at",{ascending:false});
      if(error)throw error;
      if(!forms?.length){status.textContent="No submitted questionnaires yet.";return;}
      // client_onboarding is already protected by the verified-admin RLS policy.
      // Do not filter it through client_access: that table's RLS can expose only
      // the signed-in admin's own row and incorrectly hide other active clients.
      const visible=forms;
      if(!visible.length){status.textContent="No submitted questionnaires yet.";return;}
      const ids=[...new Set(visible.map(x=>x.user_id).filter(Boolean))];
      const displayNames=await window.reframeGetClientNames(ids);
      status.textContent=visible.length+" submitted programme"+(visible.length===1?"":"s")+" to review.";
      for(const item of visible){
        const {data:ready,error:readyError}=await client.from("client_programme_readiness")
          .select("is_ready").eq("purchase_id",item.purchase_id).maybeSingle();
        if(readyError)throw readyError;
        const row=document.createElement("details");row.className="onboarding-submission";row.dataset.userId=item.user_id;
        const summary=document.createElement("summary");
        const heading=document.createElement("strong");heading.textContent=displayNames.get(item.user_id)||item.responses?.name||"Client";
        const packageName=document.createElement("span");packageName.textContent=labels[item.product_key]||"Reframe Life programme";
        const submitted=document.createElement("small");submitted.textContent="Questionnaire submitted "+new Date(item.submitted_at).toLocaleDateString("en-GB");
        const hint=document.createElement("small");hint.className="programme-status-badge";
        hint.textContent=ready?.is_ready?"READY — SHARED":"AWAITING PROGRAMME";
        hint.dataset.state=ready?.is_ready?"ready":"pending";
        summary.append(heading,packageName,submitted,hint);
        const details=document.createElement("div");details.className="submission-details";
        const {data:schedule,error:scheduleError}=await client.from("client_programme_schedules").select("programme_start_date").eq("user_id",item.user_id).maybeSingle();
        if(scheduleError)throw scheduleError;
        if(item.product_key!=="personalised_programme"){
          const startWrap=document.createElement("label");startWrap.className="submission-answer";
          const startTitle=document.createElement("strong");startTitle.textContent="Programme start date";
          const startInput=document.createElement("input");startInput.type="date";startInput.value=schedule?.programme_start_date||"";
          const saveStart=document.createElement("button");saveStart.type="button";saveStart.className="admin-save";saveStart.textContent=schedule?.programme_start_date?"Update start date":"Save start date";
          const startMessage=document.createElement("small");startMessage.setAttribute("role","status");
          saveStart.addEventListener("click",async()=>{
            if(!startInput.value){startMessage.textContent="Please choose the day the client actually begins.";return;}
            saveStart.disabled=true;startMessage.textContent="Saving…";
            try{
              const {data:savedSchedule,error:saveError}=await client.from("client_programme_schedules").upsert({user_id:item.user_id,programme_start_date:startInput.value,updated_at:new Date().toISOString()},{onConflict:"user_id"}).select("user_id,programme_start_date").single();
              if(saveError)throw saveError;
              if(!savedSchedule||savedSchedule.user_id!==item.user_id||savedSchedule.programme_start_date!==startInput.value){
                throw new Error("The database did not confirm the programme start date. Please refresh and try again.");
              }
              startMessage.textContent="Saved and verified. Their review dates and end date are worked out from this.";
              saveStart.textContent="Update start date";
              window.loadAdminCoachingOverview?.();window.loadAdminCoachingCalendar?.();window.refreshAdminToday?.();
            }catch(error){console.error("Could not save programme start date:",error);startMessage.textContent="We couldn't save the date. Please try again.";}
            finally{saveStart.disabled=false;}
          });
          startWrap.append(startTitle,startInput,saveStart,startMessage);details.append(startWrap);
        }
        const questionnaireTitle=document.createElement("h4");questionnaireTitle.textContent="Questionnaire details";
        details.append(questionnaireTitle);
        const screening=Array.isArray(item.health_responses?.screening)?item.health_responses.screening:[];
        const saidYes=screening.filter(x=>x.answer==="Yes").length;
        const safety=document.createElement("p");safety.className="submission-meta";
        const safetyLabel=document.createElement("strong");safetyLabel.textContent="Safety questions: ";
        safety.append(safetyLabel,document.createTextNode(!screening.length?"not answered yet. Ask for them before you write anything.":saidYes?"yes to "+saidYes+". Read them under Client questionnaires before you write anything.":"no to all."));
        details.append(safety);
        Object.entries(item.responses&&typeof item.responses==="object"?item.responses:{}).forEach(([key,value])=>{
          const answer=document.createElement("p");answer.className="submission-meta";
          const strong=document.createElement("strong");strong.textContent=key.replace(/_/g," ")+": ";
          answer.append(strong,document.createTextNode(Array.isArray(value)?value.join(", "):String(value??"—")));
          details.append(answer);
        });
        const programmeTitle=document.createElement("h4");programmeTitle.textContent="Personalised programme";
        const programmeActions=document.createElement("div");programmeActions.className="admin-actions";
        const programmeButton=document.createElement("button");programmeButton.type="button";programmeButton.className="admin-save";
        const programmeMessage=document.createElement("p");programmeMessage.className="admin-status";programmeMessage.setAttribute("role","status");
        const {data:copyLookup,error:copyLookupError}=await client.functions.invoke("google-drive-oauth",{body:{action:"get-client-copy",onboarding_id:item.id}});
        if(copyLookupError)throw copyLookupError;
        const existingCopy=copyLookup?.copy||null;
        async function createCopy(){
          programmeButton.disabled=true;programmeButton.textContent="Creating programme…";programmeMessage.textContent="";
          try{
            const {data:result,error:invokeError}=await client.functions.invoke("google-drive-oauth",{body:{action:"create-client-copy",onboarding_id:item.id}});
            if(invokeError)throw invokeError;
            if(!result?.file?.url)throw new Error("The programme link wasn't returned. Please try again.");
            const copy={drive_file_url:result.file.url,spreadsheet_name:result.file.name};
            showCopyLink(copy);
            programmeMessage.textContent=result.existing?"Your existing client spreadsheet has been updated.":"A separate client spreadsheet is ready.";
          }catch(error){
            console.error("Could not create or open client programme:",error);
            programmeMessage.textContent=error.message||"We couldn't prepare the spreadsheet. Please try again.";
            programmeButton.textContent="Try again";programmeButton.onclick=createCopy;
          }finally{programmeButton.disabled=false;}
        }
        function showCopyLink(copy){
          programmeActions.querySelector("a")?.remove();
          if(copy?.drive_file_url){
            const link=document.createElement("a");link.href=copy.drive_file_url;link.target="_blank";link.rel="noopener noreferrer";
            link.textContent="Open "+(copy.spreadsheet_name||"client programme");programmeActions.insertBefore(link,programmeMessage);
            programmeButton.textContent="Open programme spreadsheet";
            programmeButton.onclick=()=>window.open(copy.drive_file_url,"_blank","noopener");
          }else{
            programmeButton.textContent="Create programme spreadsheet";
            programmeButton.onclick=createCopy;
          }
        }
        programmeActions.append(programmeButton,programmeMessage);
        showCopyLink(existingCopy);
        details.append(programmeTitle,programmeActions);
        const control=document.createElement("label");control.className="admin-publish";
        const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=!!ready?.is_ready;
        const label=document.createElement("span");label.textContent="Share this programme with them. They’ll get an email that shows them how to follow it on their phone.";
        const message=document.createElement("p");message.className="admin-status";message.setAttribute("role","status");
        // For clients who don't use Google: the link opens without signing in. Hidden until the hub knows how it's set now.
        const linkControl=document.createElement("label");linkControl.className="admin-publish";linkControl.hidden=true;
        const linkBox=document.createElement("input");linkBox.type="checkbox";
        const linkLabel=document.createElement("span");linkLabel.textContent="They don’t have a Google account. Let the link open without signing in. Anyone who has the link can see and change this programme, so leave health details out of it.";
        linkControl.append(linkBox,linkLabel);
        const setAccess=async share=>{
          const body={action:"share-client-copy",onboarding_id:item.id,share};
          if(share&&!linkControl.hidden)body.link=linkBox.checked;
          const {data:access,error:accessError}=await client.functions.invoke("google-drive-oauth",{body});
          if(accessError){
            const reason=await accessError.context?.clone?.().text().catch(()=>"");
            throw new Error(reason||"Google couldn’t change who can open it. Please try again.");
          }
          if(typeof access?.shared!=="boolean")throw new Error("Sharing isn’t switched on in Supabase yet.");
          return access;
        };
        row.addEventListener("toggle",async()=>{
          if(!row.open||!linkControl.hidden)return;
          const {data:access}=await client.functions.invoke("google-drive-oauth",{body:{action:"client-copy-access",onboarding_id:item.id}}).catch(()=>({}));
          if(typeof access?.link!=="boolean"||access.reason==="no-copy"||!linkControl.hidden)return;
          linkBox.checked=access.link;linkControl.hidden=false;
        });
        linkBox.addEventListener("change",async()=>{
          if(!checkbox.checked){message.textContent=linkBox.checked?"The link will open without signing in once you share it.":"";return;}
          linkBox.disabled=checkbox.disabled=true;message.textContent="Saving…";
          try{
            const access=await setAccess(true);
            message.textContent=access.link?"Saved. The link now opens without signing in.":"Saved. They now need to sign in to Google to open it.";
          }catch(error){
            console.error("Could not change the programme link:",error);
            linkBox.checked=!linkBox.checked;message.textContent="That didn’t save. "+error.message;
          }finally{linkBox.disabled=checkbox.disabled=false;}
        });
        checkbox.addEventListener("change",async()=>{
          checkbox.disabled=linkBox.disabled=true;message.textContent=checkbox.checked?"Sharing…":"Saving…";
          // Only show a client their programme once Google lets them open it.
          let step="share",access=null;
          try{
            if(checkbox.checked)access=await setAccess(true);
            step="save";
            const {data:savedReady,error:saveError}=await client.from("client_programme_readiness").upsert({
              purchase_id:item.purchase_id,user_id:item.user_id,is_ready:checkbox.checked,updated_at:new Date().toISOString()
            },{onConflict:"purchase_id"}).select("purchase_id,user_id,is_ready").single();
            if(saveError)throw saveError;
            if(!savedReady || savedReady.user_id!==item.user_id || savedReady.is_ready!==checkbox.checked){
              throw new Error("The database did not confirm the readiness change. Please refresh and try again.");
            }
            hint.textContent=checkbox.checked?"READY — SHARED":"AWAITING PROGRAMME";
            hint.dataset.state=checkbox.checked?"ready":"pending";
            window.refreshAdminToday?.();
            if(checkbox.checked)message.textContent=access.reason==="no-copy"
              ?"Saved, but there’s no spreadsheet here to share. Please email their programme to them yourself."
              :access.emailed?"Shared. Google has emailed them the link, and it’s in their client space too.":"Shared. They could already open it, so Google hasn’t emailed them again.";
            else{step="unshare";await setAccess(false);linkBox.checked=false;message.textContent="Saved. They can’t open this programme now.";}
          }catch(error){
            console.error("Could not update programme readiness:",error);
            if(step==="unshare")message.textContent="It’s hidden in their client space, but they may still be able to open the link. "+error.message;
            else{checkbox.checked=!checkbox.checked;message.textContent=step==="share"?"Not shared yet. "+error.message:"We couldn't save that change. Please try again.";}
          }
          finally{checkbox.disabled=linkBox.disabled=false;}
        });
        control.append(checkbox,label);details.append(control,linkControl,message);
        if(window.adminClientWorkouts)details.append(window.adminClientWorkouts(item.id,row));
        row.append(summary,details);list.append(row);
      }
    }catch(error){console.error("Could not load programme readiness:",error);status.textContent="We couldn't load programme readiness. Please check administrator access and try again.";}
    finally{if(refresh)refresh.disabled=false;}
  }
  refresh?.addEventListener("click",load);
  window.openAdminProgrammeForTask=async(sourceKey,userId)=>{
    window.showAdminSection?.("adminProgrammeReadiness");
    await load();
    const row=[...list.querySelectorAll("[data-user-id]")].find(node=>node.dataset.userId===userId);
    if(!row)throw new Error("The programme could not be found.");
    row.open=true;row.scrollIntoView({block:"start"});
  };
  window.loadAdminProgrammeReadiness=load;
})();


/* Build the admin workspace as separate expandable cards. */
(function organiseAdminWorkspace(){
  function build(){
    const panel=document.querySelector("#adminPanel");
    if(!panel || panel.dataset.workspaceOrganised==="true")return;
    const recipeForm=panel.querySelector("#recipeAdminForm");
    const recipeList=panel.querySelector("#adminRecipeBank");
    const groups=[
      {title:"Add, edit or remove a recipe",open:true,nodes:[recipeForm,recipeList]},
      {title:"Weekly check-ins",selector:".checkin-admin-wrap",button:"Load check-ins"},
      {title:"Four-week progress reviews",selector:".progress-review-admin-wrap",button:"Load reviews"},
      {title:"Start and end dates",selector:".coaching-overview-wrap",button:"Load clients"},
      {title:"Programmes to prepare and share",selector:".programme-readiness-wrap",button:"Load clients"},
      {title:"Questionnaires",selector:".onboarding-admin-wrap",button:"Load submissions"},
      {title:"Messages to send",selector:".client-communications-wrap"},
      {title:"Finished clients and deleting their information",selector:".client-retention-admin-wrap",button:"Load client dates"}
    ];
    groups.forEach((group,index)=>{
      const nodes=(group.nodes||[panel.querySelector(group.selector)]).filter(Boolean);
      if(!nodes.length || nodes.some(node=>node.closest("details.admin-tool-group")))return;
      const anchor=nodes[0];
      const details=document.createElement("details");
      details.className="admin-tool-group";
      details.open=!!group.open;
      const summary=document.createElement("summary");
      const label=document.createElement("span");
      label.textContent=group.title;
      const hint=document.createElement("span");
      hint.className="admin-tool-hint";
      hint.textContent="Open section";
      summary.append(label,hint);
      details.append(summary);
      anchor.parentNode.insertBefore(details,anchor);
      nodes.forEach(node=>details.append(node));
      if(group.button){
        const refresh=details.querySelector(".admin-submissions-heading button");
        if(refresh)refresh.textContent=group.button;
      }
    });
    panel.dataset.workspaceOrganised="true";
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",build,{once:true});
  else build();
})();
