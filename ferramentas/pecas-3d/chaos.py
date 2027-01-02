import numpy as np, cv2, random, math
rng=np.random.default_rng(5);random.seed(5);N=1024
S0=cv2.imread('out/patio.png').astype(np.float32);H,W=S0.shape[:2]
S0[:60]=S0[60:120][::-1];hsv=cv2.cvtColor(S0.astype(np.uint8),cv2.COLOR_BGR2HSV);agua=(hsv[...,0]>85);verde=(hsv[...,0]>33)&~agua;terra=(hsv[...,0]<22)
def sint(classe,x0,y0,x1,y1,B=96,S=64,fr=.97):
    c=cv2.boxFilter(classe.astype(np.float32),-1,(B,B),anchor=(0,0),borderType=cv2.BORDER_CONSTANT)[:H-B+1,:W-B+1];a=c>fr;z=np.zeros_like(a);z[y0:y1,x0:x1]=True;a&=z;print(a.sum())
    O=np.zeros((N,N,3),np.float32);K=np.zeros((N,N),np.float32);h=np.minimum.outer(np.minimum(np.arange(B)+1,B-np.arange(B)),np.ones(B)*99);h=np.clip(np.minimum(h,h.T)/22,0,1)
    for y in range(0,N,S):
        for x in range(0,N,S):
            ix=np.ix_((np.arange(y,y+B))%N,(np.arange(x,x+B))%N);k=K[ix]
            if k.sum()>100:
                r=cv2.matchTemplate(S0,O[ix],cv2.TM_SQDIFF,mask=np.repeat(k[...,None],3,2));r[~a]=1e18;f=np.argpartition(r.ravel(),600)[:600];i=rng.choice(f)
            else:i=rng.choice(np.flatnonzero(a.ravel()))
            yy,xx=divmod(int(i),W-B+1);al=np.where(k>0,h,1)[...,None];O[ix]=O[ix]*(1-al)+S0[yy:yy+B,xx:xx+B]*al;K[ix]=1
    m=cv2.copyMakeBorder(O,128,128,128,128,cv2.BORDER_WRAP);m=cv2.GaussianBlur(m,(0,0),70)[128:-128,128:-128];return O-.75*(m-m.mean((0,1)))
def fb(ex,ey=None,o=4):
    ey=ey or ex;s=np.zeros((N,N),np.float32)
    for k in range(o):
        v=np.tile(rng.random((N,N)).astype(np.float32),(3,3));v=cv2.GaussianBlur(v,(0,0),max(.6,ex/2**k),sigmaY=max(.6,ey/2**k))[N:2*N,N:2*N];s+=(v-v.mean())/v.std()/2**k
    return np.clip(.5+s/5,0,1)
cor=lambda n,l:np.stack([np.interp(n,np.linspace(0,1,len(l)),[c[2-i] for c in l]) for i in range(3)],-1)
R={}
R['grama']=sint(verde,40,60,1560,900,96,64,.86);R['terra']=sint(terra,300,230,1200,720,80,52,.9)
n=fb(60)*.6+fb(7)*.4;R['areia']=cor(n,[(206,172,112),(222,192,134),(236,210,156),(244,224,178)])*(1-.07*(np.sin((np.arange(N)[:,None]/N*TAU*22 if False else np.arange(N)[:,None]/N*2*np.pi*22)+4*fb(80))>.86))[...,None]
n=fb(70)*.7+fb(9)*.3;R['neve']=cor(n,[(196,212,232),(220,232,244),(238,244,250),(252,253,255)])
def desenhar(base,cor_linha,cont,esp):
    L=np.zeros((N,N),np.uint8)
    for dx in(-N,0,N):
        for dy in(-N,0,N):
            for c in cont:cv2.polylines(L,[np.round(c+np.array([dx,dy])).astype(np.int32)],True,255,esp,cv2.LINE_AA)
    a=(L/255.)[...,None]*.85;return base*(1-a)+np.array(cor_linha[::-1])*a
# calçada de pedra: blocos desencontrados com cantos irregulares
n=fb(50)*.55+fb(6)*.45;b=cor(n,[(128,126,120),(152,149,140),(172,168,156),(192,187,172)]);cont=[];L=8;h=N/L
for j in range(L):
    xs=[0];
    while xs[-1]<N-180:xs.append(xs[-1]+random.choice([128,160,192,150]))
    xs=np.array(xs)+(j*77)%190;ps=list(xs)+[xs[0]+N]
    for a,c in zip(ps,ps[1:]):
        q=np.array([[a+6,j*h+6],[c-6,j*h+6],[c-6,(j+1)*h-6],[a+6,(j+1)*h-6]],float)+rng.uniform(-3,3,(4,2));p=[]
        for i in range(4):
            A,B_=q[i],q[(i+1)%4]
            for t in np.linspace(.07,.93,7):p.append(A+(B_-A)*t+rng.uniform(-1.6,1.6,2))
        p=np.array(p);cont.append(p);m=np.zeros((N,N),np.uint8)
        for dx in(-N,0,N):cv2.fillPoly(m,[np.round(p+np.array([dx,0])).astype(np.int32)],255)
        b=np.where(m[...,None]>0,b*random.uniform(.88,1.1),b)
fora=np.zeros((N,N),np.uint8)
for p in cont:
    for dx in(-N,0,N):cv2.fillPoly(fora,[np.round(p+np.array([dx,0])).astype(np.int32)],255)
b=np.where(fora[...,None]>0,b,cor(fb(5),[(92,88,76),(112,108,90),(104,116,76)]));R['pedra']=desenhar(b,(62,58,54),cont,4)
# assoalho
b=np.zeros((N,N,3));cont=[];Lp=10
for j in range(Lp):
    y0,y1=int(j*N/Lp),int((j+1)*N/Lp);n=np.roll(fb(90,3),random.randint(0,N),1);c=cor(n,[(146,92,50),(178,118,68),(200,142,86),(214,160,104)])
    cs=sorted([(j*389)%N,(j*389+random.choice([440,512,580]))%N])
    for i,(a,e) in enumerate(((cs[0],cs[1]),(cs[1],cs[0]+N))):
        v=random.uniform(.86,1.08)
        for x in range(a,e):b[y0:y1,x%N]=c[y0:y1,x%N]*v
        cont.append(np.array([[a,y0],[e,y0],[e,y1],[a,y1]],float))
R['madeira']=desenhar(b,(74,42,24),cont,4)
for k,v in R.items():cv2.imwrite(f'out/chao-{k}.png',np.clip(v,0,255).astype(np.uint8))
a=np.vstack([np.hstack([cv2.resize(np.tile(np.clip(R[k],0,255).astype(np.uint8),(2,2,1)),(500,500),interpolation=cv2.INTER_AREA) for k in l]) for l in(('grama','terra','areia'),('neve','pedra','madeira'))]);cv2.imwrite('/tmp/chaos.png',a)
