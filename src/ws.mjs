// Minimal RFC 6455 server for text-only JSON peers (Twilio ConversationRelay).
// ponytail: text/ping/close only, no extensions or binary; swap for `ws` if a peer needs more.
import {createHash} from 'node:crypto';
const GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11', MAX=65536;
export function accept(req,socket,onText){
 const key=req.headers['sec-websocket-key'];
 if(!key||req.headers.upgrade?.toLowerCase()!=='websocket'){socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');return null}
 socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+createHash('sha1').update(key+GUID).digest('base64')+'\r\n\r\n');
 const frame=(op,payload=Buffer.alloc(0))=>{const n=payload.length,h=n<126?Buffer.from([0x80|op,n]):n<65536?Buffer.from([0x80|op,126,n>>8,n&255]):Buffer.concat([Buffer.from([0x80|op,127]),(b=>{b.writeBigUInt64BE(BigInt(n));return b})(Buffer.alloc(8))]);if(!socket.destroyed)socket.write(Buffer.concat([h,payload]))};
 const peer={send:obj=>frame(1,Buffer.from(JSON.stringify(obj))),close:()=>{frame(8);socket.end()}};
 let buf=Buffer.alloc(0),parts=[];
 socket.on('data',chunk=>{buf=Buffer.concat([buf,chunk]);
  for(;;){if(buf.length<2)return;const fin=buf[0]&0x80,op=buf[0]&15,masked=buf[1]&0x80;let len=buf[1]&127,off=2;
   if(len===126){if(buf.length<4)return;len=buf.readUInt16BE(2);off=4}else if(len===127){if(buf.length<10)return;len=Number(buf.readBigUInt64BE(2));off=10}
   if(!masked||len>MAX){socket.destroy();return}
   if(buf.length<off+4+len)return;const mask=buf.subarray(off,off+4),data=Buffer.from(buf.subarray(off+4,off+4+len));buf=buf.subarray(off+4+len);
   for(let i=0;i<data.length;i++)data[i]^=mask[i&3];
   if(op===8){peer.close();return}if(op===9){frame(10,data);continue}if(op===10)continue;
   if(op===1||op===0){parts.push(data);if(parts.reduce((a,b)=>a+b.length,0)>MAX){socket.destroy();return}if(fin){const text=Buffer.concat(parts).toString('utf8');parts=[];onText(text)}}
  }});
 socket.on('error',()=>socket.destroy());
 return peer;
}
