/* In a client's profile: write the note they see in their client space, and see their small wins. */
window.showClientNote=async(summary,c)=>{
  const db=window.reframeSupabaseClient,make=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
  document.getElementById("clientNoteBox")?.remove();
  if(!/^coaching_/.test(c.product||""))return; // Only coaching clients have the box and small wins.
  const box=make("div","","client-note-box");box.id="clientNoteBox";summary.after(box);
  const label=make("label","A note for "+c.name.split(" ")[0]),area=make("textarea");area.rows=4;area.maxLength=2000;area.disabled=true;
  area.placeholder="Write something and it’ll show in their client space. Leave it empty and there’s no box.";
  const save=make("button","Save note","admin-save"),status=make("p","","admin-status"),wins=make("div");save.type="button";save.disabled=true;status.setAttribute("role","status");
  label.append(area);box.append(label,save,status,wins);
  try{
    const [note,won]=await Promise.all([db.from("client_notes").select("note").eq("user_id",c.userId).maybeSingle(),db.from("client_wins").select("win,created_at").eq("user_id",c.userId).order("created_at",{ascending:false}).limit(5)]);
    if(note.error||won.error)throw note.error||won.error;
    area.value=note.data?.note||"";area.disabled=save.disabled=false;
    if(won.data.length){const list=make("ul");won.data.forEach(w=>list.append(make("li",w.win+" ("+new Date(w.created_at).toLocaleDateString("en-GB",{day:"numeric",month:"short"})+")")));wins.append(make("strong","Their latest small wins"),list);}
  }catch(error){console.error("Could not load the client note:",error);status.textContent="I couldn’t load their note just now. Please close this and try again.";return;}
  save.addEventListener("click",async()=>{
    const text=area.value.trim();save.disabled=true;status.textContent="Saving…";
    const {error}=text?await db.from("client_notes").upsert({user_id:c.userId,note:text,updated_at:new Date().toISOString()},{onConflict:"user_id"}):await db.from("client_notes").delete().eq("user_id",c.userId);
    if(error)console.error("Could not save the client note:",error);
    status.textContent=error?"That didn’t save. Please try again.":text?"Saved. They’ll see it next time they open their space.":"Removed. The box won’t show.";save.disabled=false;
  });
};
