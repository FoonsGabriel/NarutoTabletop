import * as THREE from 'three';
import { Pecas3D } from '../../../src/canvas/Pecas3D.js';
const W=innerWidth,H=innerHeight;const r=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true,alpha:true});r.setSize(W,H);document.body.appendChild(r.domElement);
window.T=THREE;window.R=r;const c=new THREE.Scene();window.C=c;const k=new Pecas3D(c,{renderer:r});window.K=k;
window.foto=async(lista,cam,fundo,orto)=>{c.background=fundo==null?null:new THREE.Color(fundo);await k.definir(lista);while(!k.mapa.image)await new Promise(r=>setTimeout(r,50));
 const a=orto?new THREE.OrthographicCamera(-orto[0],orto[0],orto[1],-orto[1],-50,100):new THREE.PerspectiveCamera(32,W/H,.1,300);a.position.set(...cam[0]);if(cam[2])a.up.set(...cam[2]);a.lookAt(...cam[1]);a.updateMatrixWorld();r.render(c,a);return r.info.render};
window.pronto=1;
