import {readFileSync} from 'fs';
const R=process.cwd()+'/../../';
const src=readFileSync(R+'src/data/Pecas3D.js','utf8');const {PECA}=await import('data:text/javascript,'+encodeURIComponent(src));
const cp=readFileSync(R+'src/canvas/CenaPecas.js','utf8');const i=cp.indexOf('export function blocosDaPeca'),j=cp.indexOf('\n}\n',i)+3;
const {blocosDaPeca}=await import('data:text/javascript,'+encodeURIComponent('const GRAU=Math.PI/180;export const P={};const PECA=new Proxy({}, {get:(_,k)=>P[k]});'+cp.slice(i,j))).then(m=>{Object.assign(m.P,PECA);return m});
const so=process.argv[2];
for(const [n,f] of Object.entries({patio:'patio',sala:'Sala-De-Aula-Da-Academia',hokage:'Sala-Do-Hokage',hospital:'Hospital-De-Konoha',senju:'Casa-Do-Cla-Senju',sarutobi:'Casa-Do-Cla-Sarutobi'})){
 const L=JSON.parse(readFileSync(`out/${f}.json`));const falta=L.filter(p=>!PECA[p[0]]).map(p=>p[0]);const B=new Set();for(const p of L)if(PECA[p[0]]?.bloqueia&&(p[5]||0)<1.5)blocosDaPeca(p).forEach(b=>B.add(b));
 const W=27,H=15;const G=[...Array(H)].map((_,y)=>[...Array(W)].map((_,x)=>B.has(`${x},${y}`)?'#':'.'));const T=[];let id=0;for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(G[y][x]==='.'){const c='abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'[id++%52];let t=0;const q=[[x,y]];G[y][x]=c;while(q.length){const[x,y]=q.pop();t++;for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1]])if(G[y+b]?.[x+a]==='.'){G[y+b][x+a]=c;q.push([x+a,y+b])}}T.push([t,c])}
const g=T.sort((a,b)=>b[0]-a[0])[0][1];for(const l of G)l.forEach((c,x)=>{if(c===g)l[x]=' '});
 console.log(n,L.length,'faltam',falta.join()||'-');console.log(G.map(l=>l.join('')).join('\n'));}
