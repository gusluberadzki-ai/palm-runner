const heistRoutes={
  road:{pickup:{x:181,z:276},backup:{x:181,z:342},finish:{x:-177.4,z:101}},
  boat:{pickup:{x:335,z:300},backup:{x:335,z:352},finish:{x:103,z:240}},
  air:{pickup:{x:277,z:353},backup:{x:277,z:380},finish:{x:-480,z:152}}
};
const roles=['safe','driver','specter','lookout'];
const vault={x:213,z:268.5};
const heistAlertTime=17000;
function at(pos,mark,r){return pos&&Math.hypot(pos.x-mark.x,pos.z-mark.z)<=r;}
function has(object,key){return Object.hasOwn(object,key);}
function advanceHeist(s,players,now){
  let next=s;
  if(s.stage==='pickup'&&!s.late&&now>=s.pickupUntil){
    next={...next,late:true,pickupUntil:0};
  }
  if(s.heat){
    const marked=Object.keys(s.crew).map(id=>players.get(id)).filter(p=>p?.spotted&&!p.inside&&!p.riding);
    if(marked.length&&now-s.seenAt>=780){
      const p=marked[0];next={...next,seenAt:now,lastSeen:{x:p.x,z:p.z}};
    }else if(!marked.length&&s.stage==='escape'&&now-s.seenAt>=heistAlertTime){
      next={...next,heat:0};
    }
  }
  return next;
}

function applyRoomHeist(state,player,command,body,present,now){
  const players=new Map([...present].map(([id,p])=>[id,p.pose]));
  let s=state.heist;
  if(!s){
    if(command!=='plan')return 'Open the heist board first.';
    state.heist={run:crypto.randomUUID(),leader:player,stage:'planning',route:'road',crew:{},heat:0};
    return null;
  }
  s=advanceHeist(s,players,now);
    const mine=s.crew[player],driver=Object.keys(s.crew).find(id=>s.crew[id]==='driver');
    const denied=error=>error;
    if(command==='plan'){
      if(!['complete','cancelled'].includes(s.stage))return null;
      s={run:crypto.randomUUID(),leader:player,stage:'planning',route:'road',crew:{},heat:0};
    }else if(command==='role'){
      if(s.stage!=='planning'||!roles.includes(body.role))return denied('Choose a role during planning.');
      const crew=Object.fromEntries(Object.entries(s.crew).filter(([id])=>players.has(id)&&id!==player));
      if(Object.values(crew).includes(body.role))return denied('That role is already taken.');
      s={...s,crew:{...crew,[player]:body.role}};
    }else if(command==='launch'){
      if(s.stage!=='planning')return denied('The heist is already under way.');
      const crew=Object.fromEntries(Object.entries(s.crew).filter(([id])=>players.has(id)));
      const chosen=Object.values(crew);
      if(!has(crew,player)||chosen.length<2||!chosen.includes('safe')||!chosen.includes('driver'))return denied('Two online players must take Safecracker and Driver first.');
      s={...s,stage:'vault',crew};
    }else if(command==='route'){
      if(player!==driver||!has(heistRoutes,body.route))return denied('The getaway driver picks the route.');
      if(!['planning','vault','pickup'].includes(s.stage))return denied('The route is set once the crew departs.');
      if(s.route!==body.route)s={...s,route:body.route};
    }else if(command==='vault'){
      const p=players.get(player);
      if(s.stage!=='vault'||mine!=='safe'||p?.venue!=='vale'||!at(p,vault,10))return denied('The Safecracker needs to be inside the Vale mansion.');
      s={...s,stage:'pickup',heat:4,seenAt:now,lastSeen:vault,pickupUntil:now+55000,late:false,
        blockadeUntil:now+42000};
    }else if(command==='depart'){
      const p=players.get(player),route=heistRoutes[s.route],point=s.late?route.backup:route.pickup;
      if(s.stage!=='pickup'||player!==driver||!at(p,point,19)||p.alt>3||p.inside)return denied('Bring the getaway vehicle to the marked pickup.');
      if((s.route==='boat'&&p.craft!=='boat')||(s.route==='air'&&p.craft!=='air')||(s.route==='road'&&p.craft!=='road'))return denied('Bring the selected kind of vehicle.');
      const crew=Object.keys(s.crew);
      const aboard=crew.filter(id=>id!==player&&players.get(id)?.riding===player&&at(players.get(id),point,22));
      const safe=crew.find(id=>s.crew[id]==='safe');
      if(!aboard.includes(safe)||aboard.length<1||crew.some(id=>players.has(id)&&id!==player&&!aboard.includes(id)))return denied('Wait for each active crew member to board with F.');
      s={...s,stage:'escape',seenAt:now};
    }else if(command==='deliver'){
      const p=players.get(player),destination=heistRoutes[s.route].finish;
      if(s.stage!=='escape'||player!==driver||s.heat||!at(p,destination,15)||p.alt>3||p.moving)return denied('Lose the patrol and stop at the marked drop.');
      const crew=Object.keys(s.crew);
      const winners=crew.filter(id=>id===player||players.get(id)?.riding===player&&at(players.get(id),destination,22));
      if(!winners.some(id=>s.crew[id]==='safe')||crew.some(id=>players.has(id)&&!winners.includes(id)))return denied('The active crew and the Safecracker must reach the drop together.');
      const total=(s.route==='road'?84000:s.route==='boat'?96000:100000)-(s.late?10000:0);
      s={...s,stage:'complete',winners,pay:Math.floor(total/winners.length)};
    }else if(command==='cancel'){
      if(!mine&&s.leader!==player)return denied('Only the heist crew can end this job.');
      if(!['complete','cancelled'].includes(s.stage))s={...s,stage:'cancelled',heat:0};
    }else if(command!=='tick')return denied('Unknown heist action.');

  if(s.stage==='complete'&&state.heist.stage!=='complete'){
    for(const winner of s.winners){
      const wallet=state.members[winner]??={balance:2500,team:''};
      wallet.balance+=s.pay;
    }
  }
  state.heist=s;
  return null;
}
const onlineCatalog=new Map([[0,900],[2,1800],[4,2100],[10,2800],[13,3600]]);
async function garageList(db,account){
  const {results}=await db.prepare('SELECT model,color,tune FROM online_garages WHERE account=? ORDER BY model').bind(account).all();
  return results;
}
export const teams = ['Coral','Indigo'];
export const homes = ['Palma Bungalow','Coral Townhouse','Marina Residence'];
export const courses = [
  {name:'County Straight',points:[[-545,540],[-420,540],[-300,540],[-180,540],[-60,540]]},
  {name:'Redwood Sprint',points:[[-810,-420],[-680,-420],[-680,-540],[-545,-540],[-420,-540]]},
  {name:'Pine Drift Circuit',kind:'drift',points:Array.from({length:9},(_,i)=>[-875+37*Math.cos(Math.PI+i*Math.PI/4),-31+55*Math.sin(Math.PI+i*Math.PI/4)])},
  {name:'East Bay Boat Dash',kind:'boat',points:[[82,28],[105,40],[130,55],[150,73],[170,95]]}
];
export const blank = () => ({members:{},homes:{},race:null,lastPayment:null});
const racer = (pose,point,course) => pose && !pose.inside && pose.alt<2 && pose.type>=0 &&
  (course.kind==='boat'?pose.craft==='boat':pose.craft==='road'||!['air','boat'].includes(pose.craft)&&![7,8,11,12,15].includes(pose.type)) && Math.hypot(pose.x-point[0],pose.z-point[1])<=11;
export function applyActivity(state,id,players,input,now) {
  const present = new Map(players.map(p=>[p.id,p]));
  const me = present.get(id);
  if (!me) return 'Rejoin the room.';
  const {action,value,target}=input;
  if (action==='pay' && !state.members[target]) {
    if (!present.has(target)) return 'That player has left the room.';
    state.members[target]={balance:2500,team:''};
  }
  const member=state.members[id]??={balance:2500,team:''};
  if(action==='heist')return applyRoomHeist(state,id,value?.command,value||{},present,now);
  if (action==='combat') {
    if(typeof value!=='boolean')return 'Choose a combat setting.';
    member.combat=value;
    member.protectedUntil=now+2500;
  } else if(action==='hit'){
    const opponent=present.get(target),victim=state.members[target],a=me.pose,b=opponent?.pose;
    if(!member.combat||!victim?.combat||target===id||!a||!b||a.type>=0||a.inside||b.inside)return 'Both players need Combat mode.';
    const gun=[null,{distance:83,delay:245,health:30,car:18},{distance:48,delay:680,health:43,car:25},{distance:106,delay:126,health:20,car:13}][value?.weapon];
    if(!gun||Math.hypot(a.x-b.x,a.z-b.z,a.alt-b.alt)>gun.distance+4)return 'Target out of range.';
    if(now<(member.fireAt||0)||now<(victim.protectedUntil||0))return 'Target is protected or weapon is cycling.';
    if(b.type>=0&&(!b.vehicleId||b.vehicleId!==value.vehicleId))return 'The target changed vehicles.';
    if(b.type<0&&value.vehicleId)return 'The driver stepped out.';
    member.fireAt=now+gun.delay;
    const events=(victim.hits??=[]);
    const number=(victim.hitSeq||0)+1;
    victim.hitSeq=number;
    events.push({number,from:me.name,vehicleId:value.vehicleId||null,damage:b.type>=0?gun.car:gun.health,glass:b.type>=0&&value.glass===true,at:now});
    if(events.length>16)events.shift();
  } else if(action==='recover'){
    if(now<(member.nextRecovery||0))return 'Recovery is already cooling down.';
    member.nextRecovery=now+20000;member.protectedUntil=now+5000;
  } else if (action==='park' || action==='drive') {
    const fleet=state.vehicles??={};
    if(typeof target!=='string'||!/^[-a-f0-9]{36}$/.test(target))return 'Unknown room vehicle.';
    const vehicle=fleet[target];
    if(action==='park'){
      const p=value;
      if(!p||![p.x,p.z,p.h,p.alt,p.hp].every(Number.isFinite)||Math.abs(p.x)>20000||Math.abs(p.z)>20000||
        p.alt<0||p.alt>1.1||p.hp<0||p.hp>100||!Number.isInteger(p.type)||p.type<0||p.type>255||
        !Number.isInteger(p.color)||p.color<0||p.color>6)return 'Invalid parked vehicle.';
      if(vehicle&&vehicle.driver!==id&&!(vehicle.driver===null&&vehicle.parkedBy===id))return 'Someone else has this vehicle.';
      if(!vehicle&&Object.keys(fleet).length>=48){
        const oldest=Object.entries(fleet).filter(([,v])=>!present.has(v.driver)).sort((a,b)=>a[1].parkedAt-b[1].parkedAt)[0];
        if(!oldest)return 'The room vehicle limit was reached.';
        delete fleet[oldest[0]];
      }
      fleet[target]={id:target,x:p.x,z:p.z,h:Math.atan2(Math.sin(p.h),Math.cos(p.h)),alt:p.alt,type:p.type,color:p.color,hp:p.hp,
        driver:null,parkedBy:id,parkedAt:now,garageTune:[0,1,2,3].includes(p.garageTune)?p.garageTune:undefined};
    }else{
      if(!vehicle||vehicle.hp<=0)return 'This vehicle cannot be driven.';
      if(present.has(vehicle.driver)&&vehicle.driver!==id)return 'Another player is driving.';
      const p=me.pose;
      if(!p||p.type>=0||p.inside||Math.hypot(p.x-vehicle.x,p.z-vehicle.z)>6)return 'Stand beside the vehicle first.';
      if(Object.values(fleet).some(v=>v.id!==target&&v.driver===id))return 'Park your current vehicle first.';
      vehicle.driver=id;
    }
  } else if(action==='ping'){
    if(!me.pose||me.pose.inside)return 'Step outside to place a room ping.';
    state.ping={x:me.pose.x,z:me.pose.z,name:me.name,by:id,until:now+120000};
  } else if (action==='team') {
    if (![...teams,''].includes(value)) return 'Choose a team.';
    member.team=value;
  } else if (action==='pay') {
    if (target===id || !present.has(target)) return 'Choose another active player.';
    if (!Number.isSafeInteger(value)||value<1||value>member.balance) return 'Enter an amount within your room balance.';
    member.balance-=value;
    state.members[target].balance+=value;
    state.lastPayment={from:id,to:target,amount:value,at:now};
  } else if (action==='home') {
    if (!Number.isInteger(value)||!homes[value]) return 'Unknown property.';
    const occupant=state.homes[value];
    if (occupant&&occupant!==id&&present.has(occupant)) return 'Another player has claimed that property.';
    for (const key of Object.keys(state.homes)) if (state.homes[key]===id) delete state.homes[key];
    state.homes[value]=id;
  } else if(action==='advanceSeries'){
    if(!(state.series?.leg<3)||!state.race?.teams||now<state.race.deadline||[0,2,3][state.series.leg]!==state.race.course)return 'The current event is still running.';
    state.series.leg++;
  } else if(action==='series'){
    if(state.series?.leg<3)return 'A race night is already underway.';
    if(state.race&&now<state.race.deadline&&state.race.finished.length<Object.keys(state.race.progress).length)return 'Wait for the current race to finish.';
    state.series={leg:0,points:{Coral:0,Indigo:0}};
  } else if (action==='ready') {
    if (!Number.isInteger(value)||!courses[value]) return 'Choose a course.';
    if (!racer(me.pose,courses[value].points[0],courses[value])) return 'Bring the right vehicle within 11 m of the start.';
    member.ready=member.ready===value?null:value;
  } else if (action==='start') {
    if (!Number.isInteger(value)||!courses[value]) return 'Choose a course.';
    if (state.race&&now<state.race.deadline&&(!state.race.finished.length||now<state.race.lastFinish+20000)) return 'A race is already running.';
    const series=state.series?.leg<3?state.series:null;
    if(series&&[0,2,3][series.leg]!==value)return 'Start the race night’s next event.';
    const entries=players.filter(p=>state.members[p.id]?.ready===value&&racer(p.pose,courses[value].points[0],courses[value])&&(!series||teams.includes(state.members[p.id].team)));
    if(series&&new Set(entries.map(p=>state.members[p.id].team)).size<2)return 'Both teams need a ready driver.';
    if (!entries.some(p=>p.id===id)||entries.length<2) return 'At least two drivers must mark ready at the start.';
    for(const p of entries)state.members[p.id].ready=null;
    state.race={course:value,start:now+5000,deadline:now+180000,progress:Object.fromEntries(entries.map(p=>[p.id,1])),finished:[],lastFinish:0,teams:series?Object.fromEntries(entries.map(p=>[p.id,state.members[p.id].team])):null};
  } else if (action==='checkpoint') {
    const race=state.race;
    const index=race?.progress[id];
    const point=courses[race?.course]?.points[index];
    if (!point||value!==index||now<race.start||now>=race.deadline||!racer(me.pose,point,courses[race.course])) return 'Drive through the active checkpoint.';
    race.progress[id]++;
    if (index===courses[race.course].points.length-1) {
      const prize=race.finished.length===0?800:350;
      race.finished.push({id,name:me.name,time:now-race.start,prize});
      race.lastFinish=now;
      member.balance+=prize;
      if(race.teams&&state.series?.leg<3){
        state.series.points[race.teams[id]]+=race.finished.length===1?3:1;
        if(race.finished.length===Object.keys(race.progress).filter(p=>present.has(p)).length){state.series.leg++;race.deadline=now;}
      }
    }
  } else return 'Unknown room activity.';
  return null;
}
export async function roomActivity(db,room,id,input,now,ttl,account) {
  const garage=typeof input?.action==='string'&&input.action.startsWith('garage');
  if(garage&&!account)return {error:'Sign in with ChatGPT to use your online garage.'};
  if(input?.action==='garageList')return {garage:await garageList(db,account)};
  if(input?.action==='garageStyle'){
    const p=input.value;
    if(!p||!onlineCatalog.has(p.model)||!Number.isInteger(p.color)||p.color<0||p.color>6||!Number.isInteger(p.tune)||p.tune<0||p.tune>3)return {error:'Invalid garage setup.'};
    const r=await db.prepare('UPDATE online_garages SET color=?,tune=? WHERE account=? AND model=?').bind(p.color,p.tune,account,p.model).run();
    if(!r.meta.changes)return {error:'Buy that vehicle first.'};
    return {garage:await garageList(db,account)};
  }
  for(let attempt=0;attempt<4;attempt++){
    const row=await db.prepare('SELECT activity,activity_version FROM online_rooms WHERE code=?').bind(room).first();
    if(!row)return {error:'Room expired.'};
    const state=row.activity?JSON.parse(row.activity):blank();
    if(!input)return {activity:state,activityVersion:row.activity_version};
    const {results}=await db.prepare('SELECT id,name,pose FROM online_players WHERE room=? AND updated>?').bind(room,now-ttl).all();
    const players=results.map(p=>({...p,pose:p.pose?JSON.parse(p.pose):null}));
    const active=new Set(players.map(p=>p.id));
    for(const key of Object.keys(state.members))if(!active.has(key))delete state.members[key];
    for(const key of Object.keys(state.homes))if(!active.has(state.homes[key]))delete state.homes[key];
    if(input.action==='garageBuy'){
      const model=input.value,price=onlineCatalog.get(model);
      if(!price||!active.has(id))return {error:'Unknown garage vehicle.'};
      const wallet=state.members[id]??={balance:2500,team:''};
      if(wallet.balance<price)return {error:'Earn more room credits to buy this vehicle.'};
      const owned=await db.prepare('SELECT model FROM online_garages WHERE account=? AND model=?').bind(account,model).first();
      if(owned)return {error:'That vehicle is already in your garage.'};
      wallet.balance-=price;
      // The insert checks the same room version as the debit. Both execute in one D1 transaction.
      let result;
      try{
        result=await db.batch([
          db.prepare('INSERT INTO online_garages(account,model) SELECT ?,? WHERE EXISTS(SELECT 1 FROM online_rooms WHERE code=? AND activity_version=?)').bind(account,model,room,row.activity_version),
          db.prepare('UPDATE online_rooms SET activity=?,activity_version=activity_version+1 WHERE code=? AND activity_version=?').bind(JSON.stringify(state),room,row.activity_version)
        ]);
      }catch(error){
        if(await db.prepare('SELECT model FROM online_garages WHERE account=? AND model=?').bind(account,model).first())return {error:'That vehicle is already in your garage.'};
        throw error;
      }
      if(result[0].meta.changes&&result[1].meta.changes)return {activity:state,activityVersion:row.activity_version+1,garage:await garageList(db,account)};
      continue;
    }
    const error=applyActivity(state,id,players,input,now);
    if(error)return {error};
    const write=await db.prepare('UPDATE online_rooms SET activity=?,activity_version=activity_version+1 WHERE code=? AND activity_version=?')
      .bind(JSON.stringify(state),room,row.activity_version).run();
    if(write.meta.changes)return {activity:state,activityVersion:row.activity_version+1};
  }
  return {error:'Room is busy. Try again.'};
}
