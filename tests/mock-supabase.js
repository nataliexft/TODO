// Påhittad Supabase för testerna. Allt sparas i localStorage, så flera flikar delar samma databas.
// Inloggningen ligger i sessionStorage när den finns, så två flikar kan vara två olika personer.
// Ändringar i en flik skickas till de andra som realtidshändelser (via storage-händelsen).
(function(){
 const DEF={docs:[],team:[{email:"nat@x.se",name:"Natalie"},{email:"kev@x.se",name:"Kevin"}]};
 const load=()=>JSON.parse(localStorage.getItem("mockdb")||"null")||JSON.parse(JSON.stringify(DEF));
 const save=s=>localStorage.setItem("mockdb",JSON.stringify(s));
 const merge=(a,b)=>{const r=(a&&typeof a==="object"&&!Array.isArray(a))?{...a}:{};for(const[k,v]of Object.entries(b)){if(v===null)delete r[k];else if(typeof v==="object"&&!Array.isArray(v))r[k]=merge(r[k],v);else r[k]=v}return r};
 window.__rpc=[];
 function from(t){let f=[],lim=1e9,off=0,del=false;const b={select(){return b},eq(k,v){f.push([k,v]);return b},order(){return b},limit(n){lim=n;return b},range(a,z){off=a;lim=z-a+1;return b},delete(){del=true;return b},
   maybeSingle(){return b.then(r=>({data:r.data[0]||null,error:null}))},
   then(res){const store=load();let rows=store[t].filter(r=>f.every(([k,v])=>r[k]===v));if(del){store[t]=store[t].filter(r=>!rows.includes(r));save(store);return Promise.resolve({data:null,error:null}).then(res)}
     rows=[...rows].sort((a,b)=>(b.updated_at||"").localeCompare(a.updated_at||"")).slice(off,off+lim);return Promise.resolve({data:JSON.parse(JSON.stringify(rows)),error:null}).then(res)}};return b}
 const sess=()=>JSON.parse(sessionStorage.getItem("mocksess")||localStorage.getItem("mocksess")||"null");
 const cbs=[];window.addEventListener("storage",e=>{if(e.key==="mockdb")setTimeout(()=>cbs.forEach(cb=>cb({new:null,old:null})),30)});
 window.supabase={createClient(){return{
  from,
  rpc(n,p){window.__rpc.push(n);const store=load();
    if(n==='doc_roll'){const d=store.docs.find(x=>x.col==='uppg'&&x.id===p.p_id);if(!d||d.data.due!==p.p_from)return Promise.resolve({data:false,error:null});d.data.due=p.p_to;d.data.moves=(d.data.moves||0)+1;if(!d.data.firstDue)d.data.firstDue=p.p_from;save(store);return Promise.resolve({data:true,error:null})}
    const now=new Date().toISOString();let r=store.docs.find(x=>x.col===p.p_col&&x.id===p.p_id);
    if(!r){r={col:p.p_col,id:p.p_id,data:{},updated_at:now};store.docs.push(r)}
    r.data=n==="doc_set"?merge({},p.p_data):merge(r.data,p.p_patch);r.updated_at=now;save(store);return Promise.resolve({data:null,error:null})},
  channel(){const c={on(ev,filter,cb){if(cb)cbs.push(cb);return c},subscribe(){return c}};return c},
  auth:{onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}}},async getSession(){const s=sess();return{data:{session:s?{access_token:"test-token",...s}:null}}},
    async signInWithPassword({email,password}){if(password!=="pw")return{error:{message:"bad"}};localStorage.setItem("mocksess",JSON.stringify({user:{id:"uid-"+email,email}}));return{error:null}},
    async updateUser(){return{error:null}},async signOut(){localStorage.removeItem("mocksess");sessionStorage.removeItem("mocksess")}}}}};
})();
