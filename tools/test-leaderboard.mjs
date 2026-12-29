/* Tests the leaderboard server: node tools/test-leaderboard.mjs [address]
   Start it locally first, see README. Creates a test group and deletes it again.
   With --rate-limit it also tests the rate limit: afterwards the server accepts no new groups from this address for an hour. */
import { BOARDS } from "../server/scores.js";
const START=(process.argv.slice(2).find(a=>!a.startsWith("--"))||"http://localhost:8788").replace(/\/$/,"");
let passed=0,failed=0;
const check=(what,ok,details="")=>{ok?passed++:failed++;console.log((ok?"  ok      ":"  FAILED  ")+what+(ok?"":" "+JSON.stringify(details)))};
class Device{
  cookie="";
  async call(path,body,headers={}){
    const r=await fetch(START+"/api/"+path,{method:body===undefined?"GET":"POST",body:body===undefined?undefined:typeof body==="string"?body:JSON.stringify(body),
      headers:{...(body===undefined?{}:{"content-type":"application/json",origin:START}),...(this.cookie?{cookie:this.cookie}:{}),...headers}});
    const c=r.headers.get("set-cookie");if(c){this.cookieHeader=c;this.cookie=/Max-Age=0/.test(c)?"":c.split(";")[0]}
    const raw=await r.text();let j={};try{j=JSON.parse(raw)}catch{}
    return {s:r.status,j,raw};
  }
}
const a=new Device(),b=new Device(),c=new Device(),stranger=new Device(),A={name:"Turbogurke",character:"gurke"};
const w0=BOARDS[0],scores=v=>({scores:{[w0.id]:v}});
let r=await a.call("state");check("without a group: empty state, no cookie",r.s===200&&!r.j.groups.length&&!a.cookie,r);

console.log("Input");
for(const [what,name] of [["too short","a"],["too long","a".repeat(17)],["huge","a".repeat(3000)],["HTML","<b>Mia</b>"],["script","<script>1"],["email address","a@b.de"],["phone number","Mia 01701234"],["number instead of text",5],["empty",""],["only spaces","     "],["control characters","Mia\u202Eabc"]])
  {r=await a.call("group/create",{...A,name});check("name rejected: "+what,r.s===400&&r.j.kind==="name",r)}
r=await a.call("group/create",{...A,character:"<img>"});check("unknown character rejected",r.s===400,r);
r=await a.call("group/create","not json");check("broken JSON rejected",r.s===400,r);
r=await a.call("group/create",JSON.stringify({...A,x:"y".repeat(5000)}));check("body that is too large rejected",r.s===413,r);
r=await a.call("group/create",A,{origin:"https://evil.example"});check("foreign origin rejected",r.s===403,r);
r=await a.call("group/create",JSON.stringify(A),{"content-type":"text/plain"});check("wrong format rejected",r.s===415,r);
r=await a.call("doesnotexist",{});check("unknown route rejected",r.s===404,r);
r=await a.call("constructor",{});check("built-in names are not routes",r.s===404,r);
r=await a.call("scores");check("scores by GET rejected",r.s===405,r);

console.log("Group");
r=await a.call("group/create",A);const g=r.j.groups?.[0];check("group created",r.s===200&&g?.members[0].owner,r);
check("cookie is invisible to scripts",/HttpOnly/.test(a.cookieHeader)&&/SameSite=Lax/.test(a.cookieHeader)&&(!START.startsWith("https")||/__Host-.*Secure/.test(a.cookieHeader)));
check("response does not reveal the device key",!r.raw.includes(a.cookie.split("=")[1])&&!/secret/i.test(r.raw));
r=await b.call("group/preview",{code:g.code});check("invitation preview shows name and size",r.j.group?.count===1&&!r.raw.includes("Turbogurke")&&!r.j.group.joined,r);
r=await b.call("group/preview",{code:"A".repeat(22)});check("guessed link rejected",r.s===404,r);
r=await b.call("group/join",{...A,name:"TURBOGURKE",code:g.code});check("duplicate name rejected",r.s===409,r);
const [b1,b2]=await Promise.all([1,2].map(()=>b.call("group/join",{name:"Mia",character:"oma",code:g.code})));check("joined",b1.s===200,b1);
const both=b1.j.groups[0];const mia=both.members.find(m=>m.name==="Mia");
r=await b.call("group/join",{name:"Mia2",character:"oma",code:g.code});check("joining twice duplicates nothing",r.s===200&&r.j.groups[0].members.filter(m=>/^Mia/.test(m.name)).length<=2,r);

console.log("Scores");
r=await a.call("scores",scores(w0.min+240));check("score arrived",r.j.groups?.[0].members[0].scores[w0.id]===w0.min+240,r);
r=await a.call("scores",scores(w0.min));check("a lower score changes nothing",r.j.groups[0].members[0].scores[w0.id]===w0.min+240,r);
for(const w of BOARDS)for(const [what,v] of [["too much",w.max+1],["too little",w.min-1],["fraction",w.min+.5],["text","9"],["null",null]]){r=await a.call("scores",{scores:{[w.id]:v}});check(w.id+" rejected: "+what,r.s===400,r)}
r=await a.call("scores",{scores:{nonsense:5}});check("unknown board rejected",r.s===400,r);
r=await a.call("scores",{scores:[1]});check("list instead of scores rejected",r.s===400,r);
r=await stranger.call("scores",scores(w0.max));check("without a group nothing is stored",r.s===200&&!r.j.groups.length,r);
r=await b.call("group/preview",{code:g.code,board:w0.id,from:g.me});check("challenge states the real score",r.j.challenge?.from.score===w0.min+240,r);

console.log("Permissions");
for(const [what,groupName] of [["too short","a"],["too long","a".repeat(31)],["HTML","<b>Wir</b>"],["phone number","Ruf 0171234"],["not text",5],["null",null]])
  {r=await c.call("group/create",{name:"Fremd",character:"farn",groupName});check("group name rejected: "+what,r.s===400&&r.j.kind==="groupName",r)}
const h=(await c.call("group/create",{name:"Fremd",character:"farn",groupName:"Klasse 4b"})).j.groups[0];check("own group name when creating",h?.name==="Klasse 4b",h);
r=await a.call("group/rename",{group:g.id,groupName:"  Mia &  die Bande "});check("owner renames the group",r.j.groups?.[0].name==="Mia & die Bande",r);
r=await b.call("state");check("everybody gets the new name",r.j.groups[0].name==="Mia & die Bande"&&r.j.groups[0].code===g.code,r);
r=await b.call("group/rename",{group:g.id,groupName:"Meine"});check("not the owner: cannot rename",r.s===403,r);
r=await c.call("group/rename",{group:g.id,groupName:"Meine"});check("other group: cannot rename",r.s===403,r);
r=await c.call("me/delete",{group:g.id});check("other group: cannot leave",r.s===403,r);
r=await c.call("group/delete",{group:g.id});check("other group: cannot delete",r.s===403,r);
r=await c.call("member/remove",{group:h.id,id:mia.id});check("cannot remove a member of another group",r.s===404,r);
r=await b.call("group/delete",{group:g.id});check("not the owner: cannot delete",r.s===403,r);
r=await b.call("member/remove",{group:g.id,id:g.me});check("not the owner: cannot remove",r.s===403,r);
r=await c.call("state");check("other group is not visible",!r.raw.includes(g.id)&&!r.raw.includes("Mia"),r);
r=await b.call("me/update",{group:g.id,name:"turbogurke",character:"oma"});check("changing to a taken name rejected",r.s===409,r);
r=await b.call("me/update",{group:g.id,name:"Zoé-Mia",character:"zisch"});check("changed own name",r.j.groups?.[0].members.some(m=>m.name==="Zoé-Mia"&&m.character==="zisch"),r);

console.log("Deleting");
r=await a.call("member/remove",{group:g.id,id:mia.id});check("removed, link is new",r.j.groups?.[0].members.length===1&&r.j.groups[0].code!==g.code,r);
const code=r.j.groups[0].code;
r=await b.call("state");check("removed members see nothing any more",!r.j.groups.length&&!b.cookie,r);
r=await b.call("group/join",{name:"Mia",character:"oma",code:g.code});check("old link no longer works",r.s===404,r);
await b.call("group/join",{name:"Mia",character:"oma",code});
r=await a.call("me/delete",{group:g.id});check("own entry deleted",r.s===200&&!r.j.groups.length,r);
r=await b.call("state");check("ownership has passed on, scores are gone",r.j.groups[0].members.length===1&&r.j.groups[0].members[0].owner&&!r.raw.includes("Turbogurke"),r);
r=await b.call("me/delete",{group:g.id});r=await a.call("group/preview",{code});check("the last person takes the group with them",r.s===404,r);

console.log("Limits");
const many=await Promise.all(Array.from({length:24},(_,i)=>new Device().call("group/join",{name:"Gast "+i,character:"farn",code:h.code})));
r=await c.call("state");check("at most 20 per group, even at the same time",r.j.groups[0].members.length===20&&many.filter(x=>x.s===409).length===5,many.map(x=>x.s));
let limited=0;for(let i=0;i<8;i++)limited+=(await Promise.all(Array.from({length:10},()=>c.call("scores",scores(w0.min))))).filter(x=>x.s===429).length;
check("too many requests are limited",limited===20,limited);
r=await c.call("group/delete",{group:h.id});check("owner deletes the whole group",r.s===200&&!r.j.groups.length,r);
if(process.argv.includes("--rate-limit")){const s=[];for(let i=0;i<22;i++){const x=new Device(),y=await x.call("group/create",A);s.push(y.s);if(y.s===200)await x.call("group/delete",{group:y.j.group})}check("too many new groups are limited",s.at(-1)===429,s)}
console.log(`\n${passed} passed, ${failed} failed`);process.exit(failed?1:0);
