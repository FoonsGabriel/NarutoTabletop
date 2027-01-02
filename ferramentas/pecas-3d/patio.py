import numpy as np, cv2, sys
rng=np.random.default_rng(3)
I=cv2.imread('../../public/mapas/Patio-De-Treinamento.webp');H,W=I.shape[:2];M=np.zeros((H,W),np.uint8)
P=lambda *p:cv2.fillPoly(M,[np.array(p,np.int32)],255)
# bordas de árvores e objetos
P((0,0),(W,0),(W,H),(1555,H),(1540,700),(1530,560),(1440,640),(1440,540),(1530,440),(1525,320),(1430,290),(1420,200),(1290,215),(1290,70),(1260,80),(1255,220),(1110,225),(1110,120),(1060,150),(1010,200),(940,205),(770,210),(640,170),(640,90),(560,90),(540,215),(415,220),(410,125),(330,135),(360,200),(350,215),(300,340),(215,345),(212,405),(160,405),(115,385),(20,355),(20,310),(120,300),(130,240),(0,290))
P((0,500),(75,530),(85,540),(235,515),(255,600),(300,625),(385,655),(415,700),(415,740),(470,800),(960,830),(1010,820),(1060,840),(1090,790),(1210,745),(1290,750),(1360,770),(1400,740),(1500,690),(1560,720),(1560,H),(880,H),(900,905),(590,912),(520,915),(430,870),(335,810),(300,760),(260,775),(150,780),(120,760),(0,755))
P((0,690),(80,720),(150,780),(215,850),(260,900),(310,H),(0,H))
for x in(573,840,1108):P((x-50,265),(x+35,265),(x+95,370),(x+85,420),(x+55,460),(x-55,460))
P((0,430),(15,440),(15,500),(0,510));P((1265,440),(1290,450),(1290,455),(1265,455))
esc=(cv2.GaussianBlur(I,(0,0),2).max(2)<118).astype(np.uint8);esc[200:800,380:1400]=0;M[cv2.dilate(esc,np.ones((25,25)))>0]=255
P((540,80),(650,80),(650,180),(560,215),(530,215));P((1100,110),(1300,60),(1300,240),(1100,240));P((325,120),(360,120),(420,125),(420,225),(330,225));P((1440,560),(1560,560),(1560,690),(1440,690));P((230,530),(275,530),(275,610),(230,610))
livre=np.zeros((H,W),bool);livre[250:470,500:1215]=True
src=np.zeros((H,W),np.uint8);src[200:800,300:1420]=255;src[M>0]=0
kn=(M==0).astype(np.uint8);O=I.copy();O[M>0]=0
B=72;S=36
# ordem: de dentro para fora (perto do que já existe)
dist=cv2.distanceTransform((kn==0).astype(np.uint8),cv2.DIST_L2,5)
# fontes válidas
er=cv2.erode(src,np.ones((B,B),np.uint8),anchor=(0,0));val=er[:H-B+1,:W-B+1]>0
lab=cv2.cvtColor(I,cv2.COLOR_BGR2LAB).astype(np.float32);G=I.astype(np.float32)
hsv=cv2.cvtColor(cv2.GaussianBlur(I,(0,0),14),cv2.COLOR_BGR2HSV);verde=((hsv[...,0]>33)&(hsv[...,1]>90));vg=verde[B//2:H-B//2+1,B//2:W-B//2+1]
# terra só no caminho da ponte
cam=np.zeros((H,W),np.uint8);cv2.polylines(cam,[np.array([(40,420),(130,500),(190,640),(235,770),(330,880),(400,960)],np.int32)],False,255,95);cam=cam>0
OK=O.astype(np.float32);K=kn.astype(np.float32)
ys=list(range(0,H-B,S))+[H-B];xs=list(range(0,W-B,S))+[W-B]
todo=[(dist[y+B//2,x+B//2],y,x) for y in ys for x in xs if (kn[y:y+B,x:x+B]==0).any()];todo.sort()
hann=np.minimum.outer(np.minimum(np.arange(B)+1,B-np.arange(B)),np.ones(B)*99);hann=np.minimum(hann,hann.T);al0=np.clip(hann/16,0,1)
for n,(d,y,x) in enumerate(todo):
    k=K[y:y+B,x:x+B];cy,cx=y+B//2,x+B//2;al=val if livre[cy,cx] else val&(vg if not cam[y+B//2,x+B//2] else ~vg)
    if k.sum()>200:
        r=cv2.matchTemplate(G,OK[y:y+B,x:x+B],cv2.TM_SQDIFF,mask=np.repeat(k[...,None],3,2));r[~al]=1e18
        f=np.argpartition(r.ravel(),12)[:12];i=f[np.argmin(r.ravel()[f])] if livre[cy,cx] else rng.choice(f)
    else:i=rng.choice(np.flatnonzero(al.ravel()))
    yy,xx=divmod(int(i),W-B+1);p=G[yy:yy+B,xx:xx+B];a=np.where(k>0,al0*(M[y:y+B,x:x+B]>0),1)[...,None]
    OK[y:y+B,x:x+B]=OK[y:y+B,x:x+B]*(1-a)+p*a;K[y:y+B,x:x+B]=1
m=cv2.GaussianBlur((M>0).astype(np.float32),(0,0),3)[...,None];R=G*(1-m)+OK*m;R=np.where(M[...,None]>0,OK,G)
# sombra da mata na borda
yy,xx=np.mgrid[0:H,0:W];b=np.minimum.reduce([yy*1.0,xx*.8,(W-xx)*.8,(H-yy)*1.3]);n=cv2.GaussianBlur(rng.random((H,W)).astype(np.float32),(0,0),28);n=(n-n.min())/(n.max()-n.min())
s=np.clip((130-b+70*(n-.5))/110,0,1)*.42;s[cam&(b<130)]*=.35;s=cv2.GaussianBlur(s.astype(np.float32),(0,0),6)[...,None]
R=R*(1-s)+R*np.array([.45,.52,.34])*s
# riacho
def fb(e):
    v=cv2.GaussianBlur(rng.random((H,W)).astype(np.float32),(0,0),e);return (v-v.min())/(v.max()-v.min())
rio=np.zeros((H,W),np.uint8);cv2.polylines(rio,[np.array([(-60,690),(60,665),(190,645),(300,668),(345,690)],np.int32)],False,255,104,cv2.LINE_AA);rio=cv2.GaussianBlur(rio,(0,0),9).astype(np.float32)/255+(.34*(fb(13)-.5)+.16*(fb(5)-.5))
mar=np.clip((rio-.34)/.03,0,1)[...,None];ag=np.clip((rio-.5)/.03,0,1)[...,None];fundo=np.clip((rio-.6)/.4,0,1)[...,None]
terra=np.array([62,92,128])*(.8+.4*fb(5)[...,None]);R=R*(1-mar)+terra*mar
azul=np.array([212,176,70])*(1-fundo)+np.array([178,128,40])*fundo;azul=azul*(.88+.24*fb(10)[...,None])
c1,c2=fb(11),fb(8);l=np.clip(1-np.abs(c1-.5)/.02,0,1)*.6+np.clip(1-np.abs(c2-.52)/.014,0,1)*.4;l=np.clip(l,0,1)[...,None]
azul=azul*(1-l)+np.array([240,232,200])*l;R=R*(1-ag)+azul*ag
orla=np.clip(1-np.abs(rio-.5)/.016,0,1)[...,None]*.8;R=R*(1-orla)+np.array([235,232,214])*orla
R=np.clip(R,0,255).astype(np.uint8);cv2.imwrite('/tmp/chao.png',R);np.save('/tmp/rio.npy',ag[...,0]>.5)
cv2.imwrite('out/patio.png',R)
