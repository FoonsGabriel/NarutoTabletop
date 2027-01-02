import os;REPO=os.path.abspath('../..')
import numpy as np,cv2,json,math,random,sys
P=REPO+'/public/mapas/';G=64;rng=np.random.default_rng(4)
T={k:cv2.imread(P+f'chao/{k}.webp').astype(np.float32) for k in('madeira','grama','pedra','terra')}
def fb(H,W,e):
    v=cv2.GaussianBlur(rng.random((H,W)).astype(np.float32),(0,0),e);return (v-v.min())/(v.max()-v.min())
class M:
    def __init__(s,arq,fundo=(20,16,14)):
        s.arq=arq;s.O=cv2.imread(P+arq+'.webp').astype(np.float32);s.H,s.W=s.O.shape[:2];s.C=np.zeros_like(s.O)+np.array(fundo,np.float32);s.L=[];s.r=random.Random(3)
    def masc(s,f,pena=0):
        m=np.zeros((s.H,s.W),np.uint8)
        if f[0]=='r':cv2.rectangle(m,(int(f[1]*G),int(f[2]*G)),(int(f[3]*G),int(f[4]*G)),255,-1)
        elif f[0]=='e':cv2.ellipse(m,(int(f[1]*G),int(f[2]*G)),(int(f[3]*G),int(f[4]*G)),0,0,360,255,-1,cv2.LINE_AA)
        else:cv2.fillPoly(m,[np.round(np.array(f[1:])*G).astype(np.int32)],255,cv2.LINE_AA)
        m=m.astype(np.float32)/255
        return (cv2.GaussianBlur(m,(0,0),pena) if pena else m)[...,None]
    def por(s,f,img,pena=0):m=s.masc(f,pena);s.C=s.C*(1-m)+img*m
    def tex(s,k,esc=1,cor=(1,1,1),vira=False):
        esc*=.72 if k=='madeira' else 1
        t=T[k];t=cv2.resize(t,None,fx=esc,fy=esc,interpolation=cv2.INTER_AREA) if esc!=1 else t
        if vira:t=t.transpose(1,0,2)
        n=(s.H//t.shape[0]+2,s.W//t.shape[1]+2,1);return np.tile(t,n)[:s.H,:s.W]*np.array(cor[::-1],np.float32)
    def tatame(s,x0,y0,x1,y1):
        n=fb(s.H,s.W,1.2);n=cv2.GaussianBlur(n,(0,0),sigmaX=5,sigmaY=.6);n=(n-n.mean())/n.std();b=np.array([118,178,196],np.float32)*(1+.035*n[...,None])*(.95+.1*fb(s.H,s.W,60)[...,None]);s.por(('r',x0,y0,x1,y1),b)
        y=y0;j=0
        while y<y1-.01:
            x=x0-(1 if j%2 else 0)
            while x<x1-.01:
                a,c=max(x,x0),min(x+2,x1);p0=(int(a*G),int(y*G));p1=(int(c*G),int(min(y+1,y1)*G));cv2.rectangle(s.C,p0,p1,(52,88,80),5);x+=2
            y+=1;j+=1
    def azulejo(s,f):
        n=fb(s.H,s.W,40);b=np.array([176,196,208],np.float32)*(.93+.1*n[...,None]+.05*fb(s.H,s.W,3)[...,None]);l=G*.75
        for j in range(int(s.H/l)+1):
            for i in range(int(s.W/l)+1):b[int(j*l):int((j+1)*l),int(i*l):int((i+1)*l)]*=rng.uniform(.95,1.03)
        for i in range(int(s.W/l)+1):b[:,int(i*l):int(i*l)+2]*=.78
        for j in range(int(s.H/l)+1):b[int(j*l):int(j*l)+2]*=.78
        s.por(f,b)
    def copia(s,f,pena=2):s.por(f,s.O,pena)
    def agua(s,f):
        m=cv2.GaussianBlur(s.masc(f)[...,0],(0,0),9)+.3*(fb(s.H,s.W,13)-.5);ag=np.clip((m-.5)/.03,0,1)[...,None];bd=np.clip((m-.3)/.03,0,1)[...,None];fu=np.clip((m-.6)/.4,0,1)[...,None]
        s.C=s.C*(1-bd)+np.array([78,92,100])*bd;a=np.array([150,128,62])*(1-fu)+np.array([112,84,34])*fu;c=fb(s.H,s.W,11);l=(np.clip(1-np.abs(c-.5)/.016,0,1)*.45)[...,None];a=a*(1-l)+np.array([232,222,190])*l;s.C=s.C*(1-ag)+a*ag
    def sol(s,f,forca=.28):m=s.masc(f,7)*forca;s.C=s.C*(1+m*np.array([.35,.8,1.15]))
    def contato(s,x0,y0,x1,y1):  # sombra suave junto da parede
        m=np.zeros((s.H,s.W),np.float32);cv2.line(m,(int(x0*G),int(y0*G)),(int(x1*G),int(y1*G)),1,18);m=np.clip(cv2.GaussianBlur(m,(0,0),15),0,1)[...,None];s.C*=1-.4*m
    def a(s,k,x,y,g=0,t=1,h=0):
        p=[k,round(x,2),round(y,2),round(g)%360,round(t,2)]
        if h:p.append(h)
        s.L.append(p)
    def reta(s,k,x0,y0,x1,y1,g=None,w=2):
        L=math.hypot(x1-x0,y1-y0);n=max(1,math.ceil(L/w-.12));a=math.degrees(math.atan2(y1-y0,x1-x0)) if g is None else g;p=min(w,L);s.contato(x0,y0,x1,y1)
        for i in range(n):
            u=(p/2+(L-p)*(i/(n-1) if n>1 else .5))/L if L else 0;e=.012*(i%2);s.a(k,x0+(x1-x0)*u+e*(y1!=y0),y0+(y1-y0)*u+e*(x1!=x0),a)
    def arco(s,k,cx,cy,rx,ry,a0,a1,w=1.94):
        N=400;A=[math.radians(a0+(a1-a0)*i/N) for i in range(N+1)];Q=[(cx+rx*math.cos(a),cy+ry*math.sin(a)) for a in A];c=[0]
        for p,q in zip(Q,Q[1:]):c.append(c[-1]+math.dist(p,q))
        n=max(1,round(c[-1]/w))
        for i in range(n):
            d=c[-1]*(i+.5)/n;j=min(range(N+1),key=lambda j:abs(c[j]-d));x,y=Q[j];a=A[j];ix,iy=-math.cos(a)/rx,-math.sin(a)/ry;s.a(k,x,y,math.degrees(math.atan2(-ix,iy)))
    def fim(s):
        cv2.imwrite(P+f'chao/{s.arq}.webp',np.clip(s.C,0,255).astype(np.uint8),[cv2.IMWRITE_WEBP_QUALITY,86]);cv2.imwrite(f'ver/{s.arq}.png',np.clip(s.C,0,255).astype(np.uint8));json.dump(s.L,open(f'out/{s.arq}.json','w'),separators=(',',':'));print(s.arq,len(s.L))
SUL=0;OESTE=90;LESTE=-90;NORTE=180  # para que lado a frente da peça olha
def sala():
    m=M('Sala-De-Aula-Da-Academia');m.por(('r',1.9,2.6,25.1,14.1),m.tex('madeira',1,(.93,.88,.84)));m.por(('r',7.1,3,19.2,6.25),m.tex('madeira',1,(1.05,1,.95)));m.contato(7.1,6.3,19.2,6.3);m.copia(('p',(21.5,5.65),(22.4,5.9),(22.05,6.6),(21.3,6.3)),1)
    for y in(3.6,6.2,8.8,11.4):m.sol(('p',(2.1,y),(5.6,y+1.1),(5.6,y+2.5),(2.1,y+1.4)))
    m.reta('janela_grande',1.9,2.7,1.9,14,LESTE);m.reta('parede_janela',25.1,2.7,25.1,14,OESTE);m.reta('parede',1.9,2.7,20.9,2.7);m.a('parede_porta',21.95,2.7);m.a('parede',24,2.7);m.reta('mureta',1.9,14.05,25.1,14.05)
    m.a('lousa',10.55,2.95,0,1.25);m.a('lousa',15.45,2.95,0,1.25);m.a('kakemono',4.1,2.86,0,1.05);m.a('kakemono',19.5,2.86,0,1.05);m.a('estante_rolos',6.75,3.05,0,.95);m.a('vaso',24.2,3.6,0,1.35);m.a('escrivaninha',13.1,4.5,0,1.25)
    for y,yb in((7.45,8.35),(9.5,10.45),(11.75,12.75)):
        for i in range(5):m.a('carteira',6.3+i*3.45,y,0,1.1);m.a('banco_longo',6.3+i*3.45,yb)
    m.a('barril',2.7,13.3);m.a('caixotes',24.3,13.2,20,.9);m.a('luminaria',2.6,3.4);m.fim()
def hokage():
    m=M('Sala-Do-Hokage',(40,26,22));E=('e',13,7.3,12.1,6.75);m.por(E,m.tex('madeira',1,(1,.92,.86)));m.copia(('r',8.3,6.1,17.75,7.35),1);m.copia(('r',8.3,3.55,8.85,6.2),1);m.copia(('r',17.25,3.55,17.75,6.2),1);Z=m.O.copy();h=int(1.0*G);y0=int(6.18*G)
    for i in range(1,4):Z[y0-i*h:y0-(i-1)*h]=m.O[y0:y0+h][::-1] if i%2 else m.O[y0:y0+h]
    m.por(('r',8.8,3.5,17.3,6.19),Z);m.copia(('p',(9.2,7.35),(16.95,7.35),(16.95,8.6),(16.3,10.2),(14.9,11.3),(13,11.75),(11.2,11.3),(9.8,10.2),(9.2,8.6)),1)
    for x in(6.5,9.2,15.8,18.4):m.sol(('p',(x,1.9),(x+1.3,1.9),(x+.2,5.6),(x-1.4,5.6)),.24)
    m.arco('janela_grande',13,7.3,12.1,6.5,-138,-42);m.arco('parede_vermelha',13,7.3,12.1,6.5,-180,-138);m.arco('parede_vermelha',13,7.3,12.1,6.5,-42,0);m.arco('mureta_pedra',13,7.3,12.1,6.5,0,80);m.arco('mureta_pedra',13,7.3,12.1,6.5,100,180)
    m.a('porta_dupla',13,13.75,NORTE);m.a('escrivaninha',13.1,4.6,0,1.75);m.a('estante_rolos',2.55,5.2,-72,1.1);m.a('estante_rolos',2.15,7.7,-86,1.1);m.a('estante_rolos',23.45,5.2,72,1.1);m.a('estante_rolos',23.85,7.7,86,1.1)
    m.a('vaso',4.9,3.5,0,1.5);m.a('vaso',21.1,3.5,0,1.5);m.a('criado',6.1,2.9,0,1.2);m.a('mesa',21.6,5,20,.85);m.a('criado',4.3,10.7,-50,1.1);m.a('luminaria',22.6,10.3);m.a('bau',21.6,11.4,40);m.a('estandarte',5.8,12.0,-20,.8);m.a('estandarte',20.3,12.1,20,.8);m.a('luminaria',3.6,9.6);m.fim()
def hospital():
    m=M('Hospital-De-Konoha',(70,62,60));m.por(('r',0,13.4,26.2,14.8),m.tex('pedra',1,(.72,.72,.8)));m.azulejo(('r',.9,.9,25.6,13.4));m.copia(('r',10.75,9.95,16.52,12.45),1);m.copia(('r',21.62,11.57,23.38,12.47),1);m.por(('r',11.4,13.1,14.8,14.2),m.tex('madeira',1,(.9,.85,.8),True))
    for y in(1.6,7.4,9.9):m.sol(('p',(1.1,y),(4.2,y+.9),(4.2,y+2.1),(1.1,y+1.2)),.2)
    m.reta('janela_grande',.9,.9,.9,13.4,LESTE);m.reta('parede_clara',25.6,.9,25.6,13.4,OESTE)
    for x0,x1,k in((.9,2.5,'parede_clara'),(2.5,7,'janela_grande'),(7,10.8,'parede_clara'),(10.8,15.2,'janela_grande'),(15.2,25.6,'parede_clara')):m.reta(k,x0,.9,x1,.9)
    for x0,x1 in((.9,6.7),(8.1,9.6),(10.7,19.1),(20.4,25.6)):m.reta('meia_clara',x0,6.45,x1,6.45)
    m.reta('meia_clara',9.1,.9,9.1,6.45,OESTE);m.reta('meia_clara',17.1,.9,17.1,6.45,OESTE);m.reta('meia_clara',19.7,8.9,25.6,8.9);m.reta('meia_clara',19.7,8.9,19.7,10.6,OESTE);m.reta('meia_clara',19.7,12.2,19.7,13.6,OESTE)
    m.reta('mureta',.9,13.4,11.2,13.4);m.reta('mureta',15,13.4,25.6,13.4)
    for x in(11.2,15):m.a('pilar',x,13.4)
    for x in(3.2,6.8):m.a('cama',x,2.75,0,1.3)
    m.a('criado',4.45,1.9);m.a('criado',8.1,1.9);m.a('biombo',5.1,3,90);m.a('armario',1.55,2.2,LESTE);m.a('banco',4.5,5.65);m.a('vaso',1.6,5.3);m.a('carrinho',8.4,4.3)
    m.a('vaso',9.85,1.75,0,1.1);m.a('balcao',11.9,1.65,0,.72);m.a('pia',13.5,1.6);m.a('armario',15,1.45);m.a('armario',16.1,1.45);m.a('cama',12.9,3.5,90,1.35);m.a('banquinho',13.8,4.75);m.a('carrinho',15.9,3.3,0,1.1);m.a('criado',9.75,3.9,LESTE,.95)
    m.a('bancada',20.1,2.3,0,1.05);m.a('tambor',22.3,2.4,0,.01) if 0 else None;m.a('kakemono',23.5,1.08);m.a('armario',17.95,1.6);m.a('criado',17.85,4.9,LESTE,1.1);m.a('banquinho',20.4,3.7);m.a('cama',23.6,4.6,0,1.25);m.a('estante',25,2.9,OESTE,.95);m.a('vaso',24.8,1.7);m.a('vaso',24.9,5.5)
    m.a('balcao',13.6,8.7,0,1.45);m.a('balcao',11.3,8.05,70,.5);m.a('balcao',15.9,8.05,-70,.5);m.a('poltrona',13.55,7.75,NORTE,.9)
    m.a('vaso',1.75,8.6);m.a('vaso',1.75,12.6)
    for y in(9.7,11.4):m.a('sofa',1.9,y,LESTE,.85)
    for x in(4.4,6.2,7.9):m.a('sofa',x,12.3,NORTE,.9)
    m.a('estante',22.4,10.1,0,1.3);m.a('caixotes',20.6,9.7,0,.75);m.a('criado',24.8,12.3,0,1.1)
    for x in(10,16.1):m.a('vaso',x,14.15,0,1.05);m.a('lanterna_papel',x+(-.9 if x<13 else .9),14.1,0,.9)
    m.fim()
def senju():
    m=M('Casa-Do-Cla-Senju',(46,70,58));m.C=m.tex('grama',1,(.82,.86,.78));esc=(.72,.62,.56);m.por(('r',.9,2.6,17.3,14.25),m.tex('madeira',1,esc));m.por(('r',17.3,1.2,25.6,14),m.tex('madeira',1,(.95,.88,.8)));m.por(('r',19.3,4.3,25.6,11.8),m.tex('grama',1,(.86,.9,.8)))
    m.tatame(11.4,1,17.2,4);m.tatame(11.4,5.3,16.6,10.2);m.tatame(1,8.7,6.9,14);m.copia(('p',(19.9,5.1),(22.3,5.1),(22.6,7.3),(23,8.6),(22.4,10.9),(21.4,11.7),(20.2,11.7),(19.8,9.3),(19.9,7)),9)
    for y in(4.6,6.8):m.sol(('p',(1.2,y),(4.6,y+.9),(4.6,y+1.9),(1.2,y+1)),.25)
    m.reta('parede_janela',.9,2.6,.9,8.6,LESTE);m.reta('parede_janela',.9,8.6,.9,14.2,LESTE);m.reta('parede',.9,2.6,3,2.6);m.reta('parede_shoji',3,2.6,6.9,2.6);m.reta('parede',10.3,2.6,11.2,2.6);m.reta('parede',11.2,.9,11.2,2.6,LESTE);m.reta('parede',11.2,.9,17.3,.9)
    m.reta('parede',17.3,.9,17.3,4.2,OESTE);m.reta('parede_shoji',17.3,4.9,17.3,6.9,OESTE);m.reta('parede_shoji',17.3,8.4,17.3,10.4,OESTE);m.reta('parede',17.3,10.4,17.3,14.2,OESTE)
    m.reta('meia_parede',.9,8.6,3.9,8.6);m.reta('meia_parede',5.4,8.6,7,8.6);m.reta('meia_parede',7,8.6,7,14.2,OESTE);m.reta('meia_parede',7,10.4,8.9,10.4);m.reta('meia_parede',10.1,10.4,13.3,10.4);m.reta('meia_parede',14.9,10.4,17.3,10.4);m.reta('meia_parede',11.2,10.4,11.2,14.2,OESTE);m.reta('mureta',.9,14.25,17.3,14.25)
    for x,y in((.9,2.6),(.9,8.6),(7,8.6),(7,10.4),(11.2,10.4),(17.3,10.4),(17.3,.9),(17.3,4.2),(.9,14.2),(7,14.2),(11.2,14.2),(17.3,14.2)):m.a('pilar',x,y,0,1.02)
    m.a('arvore_larga',8.7,4.3,20,1.45);m.a('bau',3.1,4.2,0,1.2);m.a('biombo',5.4,4,0,1.05);m.a('estandarte',6.75,3.3,0,.85);m.a('estandarte',10.9,3.9,0,.85)
    m.a('kakemono',13.3,1.06,0,1.05);m.a('kakemono',15,1.06,0,1.05);m.a('mesa',14.1,2.8,0,.9);m.a('luminaria',11.7,2.3,0,.8);m.a('luminaria',16.6,2.3,0,.8)
    m.a('mesa',14,7.55,90,1.45)
    for x,y in((14,5.9),(13.05,7),(13.05,8.15),(14.95,7),(14.95,8.15),(14,9.3)):m.a('almofada',x,y)
    m.a('futon',4.2,11.7,15,1.1);m.a('futon',5.6,11.2,-25,1.1);m.a('barril',2.6,9.6,0,.8);m.a('vaso',3.4,9.4,0,.8);m.a('vaso',2.6,10.7,0,.85);m.a('barril',6.4,9.4,0,.7);m.a('balcao',3.1,13.3,0,.8);m.a('balcao',5.6,13.3,0,.8)
    m.a('estante_rolos',7.55,11.5,LESTE,.95);m.a('estante_rolos',7.55,13.3,LESTE,.9);m.a('balcao',9.8,13.55,0,.8);m.a('caixotes',10.5,11.5,0,.8);m.a('armario',8.1,9.5,LESTE,.95)
    m.a('estante_rolos',11.75,12.9,LESTE,.95);m.a('escrivaninha',14.5,13.05,0,.75);m.a('almofada',14.5,12.15);m.a('barril',16.5,10.95,0,.8);m.a('estante',16.75,12.4,OESTE,.8);m.a('bau',12.7,13.6,0,.8);m.a('armas',12.1,11,0,.8)
    m.a('estandarte',18.3,4.7,10,.85);m.a('estandarte',18.3,10,-10,.85)
    for x,y in((20,1.9),(23.2,2),(19.5,13.2),(22.3,13.2)):m.a('luminaria',x,y,0,1.15)
    for x0,x1,y in((19.3,20.5,3.95),(22.1,25.4,3.95),(19.3,20.5,11.85),(22,24.8,11.85)):m.reta('cerca',x0,y,x1,y)
    for y0,y1 in((4,6.8),(8.9,11.8)):m.reta('cerca',19.2,y0,19.2,y1)
    m.reta('muro',17.6,.75,25.8,.75);m.reta('muro',25.85,.75,25.85,14.5,OESTE);m.reta('mureta_pedra',17.5,14.45,25.8,14.45)
    m.a('arvore_larga',24.1,5,60,1.2);m.a('lanterna_pedra',23.9,7.7,0,1.35);m.a('arbusto',19.9,5.2);m.a('arbusto',19.9,11);m.a('arbusto',24.4,9.4,0,1.2);m.a('arbusto',24.9,10.9,40,1.2);m.a('pedras',23.2,10.3);m.a('pedras',23.1,8.9);m.a('mato',23.2,11.2,0,.8);m.a('flores',20.3,7.9,0,.8)
    for x,y,k,t in((.4,.6,'arbusto',1.3),(2,1.2,'pedra',.9),(3.6,.7,'arvore',.9),(5.6,.7,'arbusto',1.2),(10,.9,'arbusto',1.1),(.3,5.5,'arbusto',.8),(.3,12,'arbusto',.9)):m.a(k,x,y,x*70,t)
    m.fim()
def sarutobi():
    m=M('Casa-Do-Cla-Sarutobi',(24,20,20));md=(.84,.74,.66);m.por(('r',4.9,.3,25.6,13.5),m.tex('madeira',1,md));m.por(('r',5,.3,6.4,13.5),m.tex('madeira',1,(1.02,.92,.84),True));m.por(('r',.5,.3,4.9,11.8),m.tex('grama',1,(.84,.85,.74)));m.por(('r',.5,11.8,4.9,13.5),m.tex('madeira',1,(.8,.74,.7),True));m.por(('r',10.6,13.4,15.7,14.7),m.tex('madeira',1,(.8,.7,.62)))
    m.tatame(6.6,2.6,17.3,4.6);m.tatame(6.6,5.1,17.3,11.1);m.tatame(17.6,7.9,24.1,11.1);m.agua(('e',2.95,6,1.5,1.2));m.copia(('r',20.15,4.12,23.38,5.58),1);m.copia(('r',9.7,11.85,16.3,13.15),1)
    for y in(5.3,7.7,1.6):m.sol(('p',(5.1,y),(9.3,y+2.4),(9.3,y+3.6),(5.1,y+1.2)),.24)
    m.reta('muro',.45,.3,.45,13.5,LESTE);m.reta('muro',.45,.3,4.9,.3)
    m.reta('parede_madeira',4.9,.4,8.9,.4);m.reta('parede',8.9,.4,14.9,.4);m.reta('parede_madeira',14.9,.4,17.3,.4);m.reta('parede',17.3,.4,25.6,.4);m.reta('parede_janela',25.6,.4,25.6,13.5,OESTE)
    m.reta('parede_shoji',6.55,.4,6.55,4.8,LESTE);m.reta('parede_shoji',6.55,7.3,6.55,11.3,LESTE);m.reta('parede_shoji',17.3,.4,17.3,4.8,OESTE);m.reta('meia_parede',17.3,7.8,17.3,11.3,OESTE)
    m.reta('meia_parede',6.55,4.85,10.4,4.85);m.reta('meia_parede',13.5,4.85,17.3,4.85);m.reta('meia_parede',17.4,7.8,20.4,7.8);m.reta('meia_parede',22.5,7.8,24.2,7.8);m.reta('meia_parede',24.2,7.8,24.2,11.3,OESTE)
    m.reta('mureta',6.55,11.3,11,11.3);m.reta('mureta',13.3,11.3,17.3,11.3);m.reta('mureta',17.3,11.3,24.2,11.3);m.reta('mureta_pedra',.5,13.6,10.4,13.6);m.reta('mureta_pedra',15.7,13.6,25.6,13.6)
    for x,y in((6.55,4.85),(6.55,11.3),(17.3,4.85),(17.3,11.3),(17.3,7.8),(24.2,7.8),(24.2,11.3),(10.4,13.6),(15.7,13.6)):m.a('pilar',x,y)
    m.a('estandarte',10.75,13.3,0,.85);m.a('estandarte',15.3,13.3,0,.85)
    m.a('kakemono',11.4,.58,0,1.15);m.a('kakemono',7.7,.58);m.a('kakemono',15.9,.58);m.a('mesa',11.4,2.1,0,1.1);m.a('bonsai',13.8,2,0,1.1);m.a('criado',9.4,1.9,0,1.05);m.a('luminaria',10.1,1.3,0,.8);m.a('luminaria',12.7,1.3,0,.8);m.a('almofada',10,3.85,0,1.2);m.a('almofada',13.8,3.85,0,1.2)
    m.a('irori',12.05,7.4,0,1.35);m.a('mesa',12.1,9.15,0,1.6)
    for x,y in((9.85,8.2),(14.25,8.2),(11.2,10.4),(13,10.4)):m.a('almofada',x,y,0,1.2)
    m.a('balcao',7.25,8.6,LESTE,.75);m.a('vaso',7.3,10.6);m.a('estante',16.75,7.4,OESTE,.95);m.a('armario',16.8,9.5,OESTE,.9)
    m.a('espada',21.5,1.5,0,1.35);m.a('mesa',18.2,3,90,.75);m.a('rolo',18.2,3,90,.8,.42);m.a('estandarte',24.4,1.2,0,.95);m.a('tronco_caido',24.5,4.2,90,.7);m.a('luminaria',24.5,7,0,1.1);m.a('armas',19,.95);m.a('alvo',23.1,.95,0,.9)
    m.a('bau',21.8,10.2,0,1.3);m.a('biombo',18.9,8.5);m.a('criado',22.8,12.6,0,1.2);m.a('tambor',24.1,12.4,0,1.1);m.a('luminaria',6.1,1.7,0,1.05);m.a('luminaria',5.8,10.6,0,1.05);m.a('luminaria',8.4,11.75,0,1.05);m.a('luminaria',19.6,11.75,0,1.05)
    m.a('bordo',1.7,1.8,0,.95);m.a('bordo',1.3,10.7,80,.75);m.a('estatua',3.8,2,0,1.15);m.a('pedra',2.4,3.9,0,1.15);m.a('pedra',4.1,4.5,90,.7);m.a('pedra',1.4,6,30,.75);m.a('pedra',3.8,7,10,1);m.a('lanterna_pedra',1.5,8.3,0,1.1);m.a('pedra',4.4,8.7,70,.85);m.a('pedra',1.9,9.8,0,.6);m.a('pedras',2.6,8.9)
    for x,y in((2.6,.9),(4.3,.8),(1.1,3.6),(1.2,4.5),(3.4,10.2),(4.2,10.9),(2.9,11.1)):m.a('arbusto',x,y,x*90,.85)
    m.a('bambu',1.1,12.7,0,.7);m.a('pedra',1.9,12.8,0,.7);m.a('mato',3.3,9.5,0,.7);m.a('flores',2.3,10.3,0,.8);m.fim()
F=dict(sala=sala,hokage=hokage,hospital=hospital,senju=senju,sarutobi=sarutobi)
for k in sys.argv[1:] or F:F[k]()
