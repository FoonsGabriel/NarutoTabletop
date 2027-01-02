# Atlas de texturas do kit 3D: 16 quadros de 512 px num estilo de desenho pintado (contorno marrom, manchas suaves).
import numpy as np, math, random
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, zoom
N=512; R=np.random.default_rng(7); random.seed(7)
def ruido(ex,ey,oit=4,wrap=True):
    s=np.zeros((N,N));a=1;t=0
    for o in range(oit):
        b=R.random((N,N));b=gaussian_filter(b,(ey/2**o,ex/2**o),mode='wrap' if wrap else 'reflect');b=(b-b.min())/(b.max()-b.min());s+=a*b;t+=a;a*=.5
    s/=t;return (s-s.min())/(s.max()-s.min())
def degraus(n,k,suave=.35):
    v=n*k;f=np.floor(v);r=v-f;r=np.clip((r-.5)/suave+.5,0,1);return (f+r)/k
def cores(n,lista):
    lista=np.array(lista,float);x=np.linspace(0,1,len(lista));return np.stack([np.interp(n,x,lista[:,i]) for i in range(3)],-1)
def img(a):return Image.fromarray(np.clip(a,0,255).astype('uint8')).convert('RGBA')
def borda(im,cor=(58,36,22),w=7,alfa=235):
    l=Image.new('RGBA',(N,N));d=ImageDraw.Draw(l)
    for i in range(w): 
        d.rectangle([i,i,N-1-i,N-1-i],outline=cor+(int(alfa*(1-(i/w)**2)),))
    return Image.alpha_composite(im,l)
def tabua(c,linhas=26,esc=(70,42,24)):
    n=degraus(ruido(70,5),6);a=cores(n,c);im=img(a);l=Image.new('RGBA',(N*2,N*2));d=ImageDraw.Draw(l)
    for _ in range(linhas):
        y=random.randint(20,N*2-20);x=random.randint(-200,N*2);L=random.randint(150,900);p=[(x+i,y+6*math.sin(i/90+y)) for i in range(0,L,12)]
        d.line(p,fill=esc+(random.randint(70,170),),width=random.randint(2,5))
    for _ in range(3):
        x,y=random.randint(100,900),random.randint(100,900)
        for k in (26,17,8):d.ellipse([x-k*1.7,y-k,x+k*1.7,y+k],outline=esc+(170,),width=4)
    im=Image.alpha_composite(im,l.resize((N,N),Image.LANCZOS));return im
Q={}
Q[0]=tabua([(150,98,54),(186,128,74),(212,156,96),(226,176,116)])
Q[1]=tabua([(82,50,32),(108,68,42),(132,86,54),(150,102,66)],30,(40,24,16))
# casca: sulcos verticais, repete em x
n=ruido(5,60);f=ruido(3,26);a=cores(degraus(n*.6+f*.4,6),[(66,44,30),(98,68,46),(128,92,62),(156,118,82)]);a*=np.where(ruido(4,40)[...,None]<.34,.55,1);Q[2]=img(a)
# topo cortado
y,x=np.mgrid[0:N,0:N];r=np.hypot(x-256,y-256)/256;ang=np.arctan2(y-256,x-256);rr=r+.03*np.sin(ang*3)+.02*np.sin(ang*7)
a=cores(degraus(ruido(40,40)*.5+.5*(1-r.clip(0,1)),6),[(196,142,86),(222,172,112),(240,198,142)]);a*=np.where((np.abs((rr*9)%1-.5)>.43)&(r<.9),.78,1)[...,None];a*=np.where((np.abs(np.sin(ang*4))<.03)&(r<.8)&(r>.15),.7,1)[...,None]
a=np.where((r>.9)[...,None],np.array([86,56,36]),a);Q[3]=img(a)
# pedra
def pedra(c,k=18):
    n=degraus(ruido(60,60),5);a=cores(n,c);a*=(.93+.14*ruido(6,6))[...,None];im=img(a);l=Image.new('RGBA',(N*2,N*2));d=ImageDraw.Draw(l)
    for _ in range(k):
        x,y=random.randint(0,N*2),random.randint(0,N*2);t=random.random()*6.3;p=[(x,y)]
        for i in range(random.randint(3,9)):t+=random.uniform(-.7,.7);x+=math.cos(t)*34;y+=math.sin(t)*34;p.append((x,y))
        d.line(p,fill=(62,60,58,150),width=random.randint(3,6),joint='curve')
    return Image.alpha_composite(im,l.resize((N,N),Image.LANCZOS))
Q[4]=pedra([(112,112,108),(142,141,134),(166,164,154),(190,187,174)])
Q[5]=pedra([(118,117,112),(146,144,136),(166,163,152),(186,182,168)],9)
# telhado japonês: canaletas verticais com fileiras (branco acinzentado: a cor vem do vértice)
im=Image.new('RGBA',(N*2,N*2),(150,156,168,255));d=ImageDraw.Draw(im);C=8;L=6;w=N*2//C;h=N*2//L
for i in range(C):
    for j in range(L):
        X,Y=i*w,j*h;v=random.randint(-12,12)
        for k in range(w):
            s=math.sin(k/w*math.pi);c=int(104+118*s**.8+v);d.line([(X+k,Y),(X+k,Y+h)],fill=(c,c+3,min(255,c+12),255))
        d.rectangle([X,Y,X+w,Y+16],fill=(58,58,70,150));d.arc([X+4,Y+h-46,X+w-4,Y+h+20],180,360,fill=(44,44,54,255),width=7);d.line([(X,Y),(X,Y+h)],fill=(44,44,54,255),width=9)
Q[6]=im.resize((N,N),Image.LANCZOS)
a=cores(degraus(ruido(90,90),4),[(222,208,182),(236,224,200),(246,238,218)]);a*=(.965+.05*ruido(5,5))[...,None];Q[7]=img(a)
# cachos de folhas com fundo transparente
def cacho(paleta,n=330,tam=(36,56),larg=.5,raio=.40,contorno=(20,48,22)):
    M=N*2;im=Image.new('RGBA',(M,M));
    P=[]
    for i in range(n):
        t=random.random()*6.283;r=raio*M*math.sqrt(random.random());r*=.95+.07*math.sin(t*6+1);P.append((M/2+r*math.cos(t),M/2+r*math.sin(t),t))
    P.sort(key=lambda p:-p[1]*.5-abs(p[0]-M/2)*.25+random.random()*260)
    for i,(x,y,t) in enumerate(P):
        s=random.uniform(*tam);ang=t+random.uniform(-.9,.9);luz=i/len(P)*.72+.28*(1-y/M)+random.uniform(-.1,.1);c=paleta[min(len(paleta)-1,max(0,int(luz*len(paleta))))]
        f=[]
        for k in range(13):
            u=k/12;f.append((u*2-1,math.sin(u*math.pi)**.8*larg))
        f+=[(a,-b) for a,b in f[::-1]];ca,sa=math.cos(ang),math.sin(ang)
        pts=[(x+(a*ca-b*sa)*s,y+(a*sa+b*ca)*s) for a,b in f];d=ImageDraw.Draw(im)
        d.polygon(pts,fill=c+(255,));d.line(pts+[pts[0]],fill=contorno+(255,) if i<len(P)*.45 else tuple(int(v*.62) for v in c)+(255,),width=4)
    return im.resize((N,N),Image.LANCZOS)
V=[(34,78,40),(48,104,44),(74,138,46),(104,168,54),(142,196,70),(178,218,92)]
Q[8]=cacho(V)
# ramo de pinheiro (leque que desce)
M=N*2;im=Image.new('RGBA',(M,M));d=ImageDraw.Draw(im);P=[(24,62,44),(34,84,54),(48,106,62),(70,130,72),(98,152,84)]
for cam in range(5):
    for k in range(170):
        t=random.uniform(-1,1);y0=90+cam*150+random.uniform(0,60);x0=M/2+t*(80+cam*72);L=random.uniform(110,190);ang=math.pi/2+t*-.9*-1;x1=x0+math.cos(math.pi/2-t*.95)*L;y1=y0+math.sin(math.pi/2-t*.95)*L*.9
        c=P[min(4,max(0,int(random.random()*3+ (1-k/170)*0+ (k/170)*2.4)))];d.line([(x0,y0),(x1,y1)],fill=c+(255,),width=random.randint(7,13))
Q[9]=im.resize((N,N),Image.LANCZOS)
B=[(150,150,156),(184,182,188),(212,210,214),(234,232,234),(250,248,248)]
Q[10]=cacho(B,430,(26,40),.62,.42,(120,104,112))
# tufo de mato
im=Image.new('RGBA',(M,M));d=ImageDraw.Draw(im)
for k in range(150):
    x=M/2+random.gauss(0,150);t=(x-M/2)/300+random.uniform(-.35,.35);L=random.uniform(380,900)*(1-abs(x-M/2)/700);w=random.uniform(13,24);c=V[min(5,int(k/150*4+random.random()*2))]
    p=[(x+math.sin(t)*L*u*(.5+.5*u),M-6-L*u) for u in np.linspace(0,1,9)];e=[(a-w*(1-i/8)/1,b) for i,(a,b) in enumerate(p)]+[(a+w*(1-i/8),b) for i,(a,b) in reversed(list(enumerate(p)))]
    d.polygon(e,fill=c+(255,));d.line(e,fill=tuple(int(v*.6) for v in c)+(255,),width=3)
Q[11]=im.resize((N,N),Image.LANCZOS)
# shoji
a=cores(degraus(ruido(90,90),4),[(244,232,202),(252,244,220),(255,250,234)]);im=img(a);d=ImageDraw.Draw(im)
for i in range(1,4):d.line([(i*128,0),(i*128,N)],fill=(96,62,40,255),width=11)
for i in range(1,5):d.line([(0,i*102),(N,i*102)],fill=(96,62,40,255),width=11)
d.rectangle([0,0,N-1,N-1],outline=(84,52,34,255),width=24);Q[12]=im
# alvo
n=degraus(ruido(60,8),5);a=cores(n,[(196,162,112),(222,192,140),(238,214,166)]);c=np.array([190,48,38]);rd=r+.006*np.sin(ang*9)
for r0,r1 in((.48,.66),(.0,.24)):a=np.where(((rd>r0)&(rd<r1))[...,None],c*(.85+.2*n[...,None]),a)
for e in(.24,.48,.66,.97):a=np.where((np.abs(rd-e)<.011)[...,None],np.array([70,40,26]),a)
Q[13]=img(a)
a=np.repeat((225+28*degraus(ruido(70,70),4))[...,None],3,2);Q[14]=img(a)
# palha / tatame
n=ruido(60,2);a=cores(degraus(n,5),[(168,158,92),(196,186,116),(214,204,136)]);im=img(a);Q[15]=borda(im,(74,92,54),14)
A=Image.new('RGBA',(4*N,4*N))
for k,q in Q.items():
    if k in(8,9,10,11): # cor nas bordas transparentes (sem halo escuro)
        a=np.array(q).astype(float);al=a[...,3:]/255;w=gaussian_filter(al[...,0],14)+1e-4;m=np.stack([gaussian_filter(a[...,i]*al[...,0],14)/w for i in range(3)],-1);a[...,:3]=a[...,:3]*al+m*(1-al);q=Image.fromarray(a.clip(0,255).astype('uint8'))
    A.paste(q,((k%4)*N,(k//4)*N))
A.save('atlas.png');v=Image.new('RGBA',A.size,(70,90,110,255));v.alpha_composite(A);v.convert('RGB').resize((1400,1400)).save('/tmp/atlas.png')
