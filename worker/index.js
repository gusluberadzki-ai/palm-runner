import { gameHtml } from './game-html.js';
import { roomActivity } from './activities.js';

const publicRooms=[
  {code:'F0EE000001',name:'Solana Free Roam',mode:'casual',description:'Explore, drive and meet up. Player combat is off.'},
  {code:'FACE000002',name:'County Race Club',mode:'race',description:'Checkpoint races and team standings. Player combat is off.'},
  {code:'BA77000003',name:'Breakwater Arena',mode:'combat',description:'Free roam with optional player combat.'}
];
const publicExpiry=253402300799000;
const publicRoom=code=>publicRooms.find(room=>room.code===code);
const capacity = 8;
const ttl = 35000;
const roomLifetime = 45 * 60 * 1000;
const codePattern = /^[A-F0-9]{10}$/;
const tokenPattern = /^[a-f0-9-]{36}$/;
const reply = (status, body) => Response.json(body, {
  status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
});
function randomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(5)), n => n.toString(16).padStart(2, '0')).join('').toUpperCase();
}
function cleanName(raw) {
  if (typeof raw !== 'string') return 'Driver';
  return raw.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 20) || 'Driver';
}
function cleanPosition(p) {
  if (!p || ![p.x,p.z,p.h,p.alt].every(Number.isFinite)) return null;
  if (Math.abs(p.x)>20000 || Math.abs(p.z)>20000 || p.alt<0 || p.alt>650) return null;
  const type = Number.isInteger(p.type) && p.type >= 0 && p.type <= 255 ? p.type : -1;
  const color = Number.isInteger(p.color) && p.color >= 0 && p.color < 7 ? p.color : 0;
  return JSON.stringify({
    x: Math.round(p.x*100)/100, z: Math.round(p.z*100)/100,
    h: Math.atan2(Math.sin(p.h),Math.cos(p.h)), alt: Math.round(p.alt*100)/100,
    type, color, craft:['road','air','boat'].includes(p.craft)?p.craft:'foot',spotted:p.spotted===true,riding:typeof p.riding==='string'&&tokenPattern.test(p.riding)?p.riding:null, vehicleId:typeof p.vehicleId==='string'&&/^[-a-f0-9]{36}$/.test(p.vehicleId)?p.vehicleId:null, inside: p.inside===true, moving: p.moving===true,
    ...(p.inside===true&&typeof p.venue==='string'&&/^[a-z0-9-]{1,32}$/.test(p.venue)&&
      [p.roomX,p.roomZ,p.roomH].every(Number.isFinite)&&Math.abs(p.roomX)<16&&Math.abs(p.roomZ)<16
      ?{venue:p.venue,roomX:p.roomX,roomZ:p.roomZ,roomH:p.roomH}:{})
  });
}
async function invitation(db, room, name, now) {
  const id=crypto.randomUUID(),token=crypto.randomUUID();
  const add=await db.prepare(
    'INSERT INTO online_players (id,token,room,name,updated,seq,pose) SELECT ?,?,?,?,?,0,NULL '+
    'WHERE EXISTS(SELECT 1 FROM online_rooms WHERE code=? AND expires>?) '+
    'AND (SELECT COUNT(*) FROM online_players WHERE room=? AND updated>?)<?'
  ).bind(id,token,room,name,now,room,now,room,now-ttl,capacity).run();
  return add.meta.changes===1 ? reply(200,{room,id,token,capacity,publicRoom:publicRoom(room)||null}) : reply(409,{error:'Room is full or expired.'});
}
async function parseSmallJson(request) {
  if (!request.body) return null;
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let bytes=0,body='';
  try {
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>1500){await reader.cancel();return null;}
      body+=decoder.decode(value,{stream:true});
    }
    const result=JSON.parse(body+decoder.decode());
    return result && typeof result==='object' && !Array.isArray(result) ? result : null;
  } catch { return null; }
}
async function online(request,db,path,origin) {
  if(!db)return reply(503,{error:'Online is temporarily unavailable.'});
  if(path==='status'&&request.method==='GET'){
    await db.prepare('SELECT code FROM online_rooms LIMIT 1').first();
    return reply(200,{online:true,capacity});
  }
  if(path==='public'&&request.method==='GET'){
    const now=Date.now();
    const {results}=await db.prepare('SELECT room,COUNT(*) AS players FROM online_players WHERE room IN (?,?,?) AND updated>? GROUP BY room')
      .bind(...publicRooms.map(r=>r.code),now-ttl).all();
    const counts=new Map(results.map(r=>[r.room,r.players]));
    return reply(200,{rooms:publicRooms.map(r=>({...r,players:counts.get(r.code)||0,capacity}))});
  }
  if(request.method!=='POST')return reply(405,{error:'Method not allowed.'});
  if(request.headers.has('origin')&&request.headers.get('origin')!==origin)return reply(403,{error:'Use the Palm Runner site to join.'});
  const input=await parseSmallJson(request);
  if(!input)return reply(400,{error:'Invalid room request.'});
  const now=Date.now();
  if(path==='create'){
    await db.batch([
      db.prepare('DELETE FROM online_players WHERE updated<=?').bind(now-ttl),
      db.prepare('DELETE FROM online_rooms WHERE expires<=?').bind(now)
    ]);
    const code=randomCode();
    await db.prepare('INSERT INTO online_rooms(code,expires) VALUES(?,?)').bind(code,now+roomLifetime).run();
    return invitation(db,code,cleanName(input.name),now);
  }
  const room=typeof input.room==='string'?input.room.trim().toUpperCase():'';
  if(!codePattern.test(room))return reply(400,{error:'Enter the 10-character room code.'});
  if(path==='join'){
    if(publicRoom(room)){
      await db.batch([
        db.prepare('INSERT OR IGNORE INTO online_rooms(code,expires) VALUES(?,?)').bind(room,publicExpiry),
        db.prepare('DELETE FROM online_players WHERE room=? AND updated<=?').bind(room,now-ttl),
        db.prepare('UPDATE online_rooms SET activity=NULL,activity_version=activity_version+1 WHERE code=? AND activity IS NOT NULL AND NOT EXISTS(SELECT 1 FROM online_players WHERE room=? AND updated>?)').bind(room,room,now-ttl)
      ]);
      return invitation(db,room,cleanName(input.name),now);
    }
    const exists=await db.prepare('SELECT code FROM online_rooms WHERE code=? AND expires>?').bind(room,now).first();
    if(!exists)return reply(404,{error:'Room not found or expired.'});
    await db.prepare('DELETE FROM online_players WHERE room=? AND updated<=?').bind(room,now-ttl).run();
    return invitation(db,room,cleanName(input.name),now);
  }
  if(typeof input.token!=='string'||!tokenPattern.test(input.token))return reply(401,{error:'Join the room again.'});
  if(path==='leave'){
    await db.prepare('DELETE FROM online_players WHERE room=? AND token=?').bind(room,input.token).run();
    return reply(200,{left:true});
  }
  if(path!=='sync'&&path!=='activity')return reply(404,{error:'Unknown room operation.'});
  const row=await db.prepare('SELECT id,updated,seq FROM online_players WHERE room=? AND token=?').bind(room,input.token).first();
  if(!row||now-row.updated>=ttl)return reply(410,{error:'Connection expired. Rejoin the room.'});
  if(path==='activity'){
    const mode=publicRoom(room)?.mode;
    if(mode&&mode!=='combat'&&['combat','hit','recover'].includes(input.action))return reply(409,{error:'Player combat is disabled in this public lobby.'});
    const result=await roomActivity(db,room,row.id,input,now,ttl,request.headers.get('oai-authenticated-user-id'));
    return reply(result.error?409:200,{...result,serverTime:now});
  }
  const pose=cleanPosition(input.pose);
  if(!pose||!Number.isSafeInteger(input.seq)||input.seq<1)return reply(400,{error:'Invalid player snapshot.'});
  if(input.seq>row.seq&&now-row.updated>=100){
    // The conditional update makes retries and out-of-order arrivals safe.
    await db.batch([
      db.prepare('UPDATE online_players SET pose=?,updated=?,seq=? WHERE id=? AND seq<? AND updated<=?')
        .bind(pose,now,input.seq,row.id,input.seq,now-100),
      db.prepare('UPDATE online_rooms SET expires=? WHERE code=? AND expires<?')
        .bind(now+roomLifetime,room,now+roomLifetime-60000)
    ]);
  }
  const {results}=await db.prepare(
    'SELECT id,name,pose FROM online_players WHERE room=? AND updated>? AND id<>? AND pose IS NOT NULL ORDER BY id LIMIT 7'
  ).bind(room,now-ttl,row.id).all();
  const activity=await roomActivity(db,room,row.id,null,now,ttl);
  return reply(200,{players:results.map(p=>({id:p.id,name:p.name,...JSON.parse(p.pose)})),...activity,serverTime:now});
}
export default {
  async fetch(request, env) {
    const url=new URL(request.url);
    if(url.pathname.startsWith('/api/online/')) {
      try { return await online(request,env.DB,url.pathname.slice('/api/online/'.length),url.origin); }
      catch (error) {
        console.error('Palm Runner rooms:',error.message);
        return reply(503,{error:'Room service unavailable. Try again in a moment.'});
      }
    }
    if((request.method==='GET'||request.method==='HEAD')&&(url.pathname==='/'||url.pathname==='/index.html')){
      return new Response(request.method==='HEAD'?null:gameHtml,{
        headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-cache','x-content-type-options':'nosniff'}
      });
    }
    return new Response('Not found',{status:404});
  }
};
