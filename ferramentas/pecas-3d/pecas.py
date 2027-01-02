from lib import *
CAT=[];FN={}
def peca(key,nome,cat,w,d,bloqueia=True,alto=False,luz=None,fx=None,semente=1,**k):
    def dec(f):
        FN[key]=(f,semente);CAT.append(dict(key=key,nome=nome,cat=cat,w=w,d=d,bloqueia=bloqueia,alto=alto,**({'luz':luz} if luz else {}),**({'fx':fx} if fx else {}),**k));return f
    return dec
TINTA='#3a2a20';PT=lambda c='#ffffff':(TOPO,c)
def esteio(s,x,y,h,r=.07,cor='#ffffff',z=0,q=ME):s.caixa(x,y,z,r*2,r*2,h,q,cor,ponta=(TOPO,'#d8b890'))
def corda(s,x,y,z,r,esp=.035):
    n=10
    for k in range(n):
        a,b=k/n*TAU,(k+1)/n*TAU;s.tubo([(x+r*math.cos(a),y+r*math.sin(a),z),(x+r*math.cos(b),y+r*math.sin(b),z)],[esp,esp],PALHA,'#f0d8a8',5)
# ---------------- Natureza ----------------
def tronco(s,h,r,galhos,inc=.15,raiz=5,cor='#ffffff'):
    p=[(0,0,-.05),(inc*.1,0,h*.12),(inc*.5,inc*.2,h*.5),(inc,inc*.1,h)];s.tubo(p,[r*1.75,r*1.12,r*.85,r*.6],CASCA,cor,9,ve=.35)
    for k in range(raiz):
        a=k/raiz*TAU+s.r.uniform(-.3,.3);L=r*s.r.uniform(2.3,3.3);s.tubo([(math.cos(a)*r*.6,math.sin(a)*r*.6,r*1.2),(math.cos(a)*r*1.5,math.sin(a)*r*1.5,r*.35),(math.cos(a)*L,math.sin(a)*L,-.04)],[r*.5,r*.36,r*.1],CASCA,cor,6)
    for g in galhos:s.tubo([(inc*.7,inc*.1,h*.68),tuple((a+b)/2+c for a,b,c in zip((inc*.7,inc*.1,h*.68),g,(0,0,-.12))),g],[r*.55,r*.4,r*.2],CASCA,cor,6)
def arvore(s,q=FOLHA,cores=('#6d9a66','#ffffff'),miolo='#24502a',esc=1,bolas=None,tam=1.15,n=20,casca='#ffffff'):
    bolas=bolas or [(0,0,3.15,1.05),(.95,.15,2.65,.85),(-.9,.25,2.7,.85),(.1,-.85,2.55,.8),(-.1,.9,2.6,.8),(.45,.1,3.75,.7),(-.45,-.1,3.65,.65)]
    with s.em(e=esc):
        tronco(s,2.3,.2,[(x*.75,y*.75,z-.1) for x,y,z,_ in bolas[1:5]],cor=casca);ce=(0,0,2.4)
        for x,y,z,r in bolas:s.copa((x,y,z),r,max(8,int(n*r)),tam*r,q,cores,miolo,.82,ce)
@peca('arvore','Árvore','natureza',1,1,alto=True,fx='folhas')
def f(s):arvore(s)
@peca('arvore_larga','Árvore larga','natureza',1,1,alto=True,semente=5)
def f(s):arvore(s,cores=('#5c8a60','#e8f4d8'),miolo='#1f4528',esc=1.25,bolas=[(0,0,2.7,1),(1.1,.1,2.5,.85),(-1.1,.2,2.45,.85),(.5,-.95,2.4,.8),(-.6,-.8,2.45,.75),(.6,.95,2.5,.8),(-.5,1,2.45,.75),(.1,.1,3.2,.8)],n=17)
@peca('pinheiro','Pinheiro','natureza',1,1,alto=True,semente=3)
def f(s):
    tronco(s,3.2,.15,[],.05,4,'#d8b8a8')
    for i in range(8):
        z=.95+i*.47;r=1.28*(1-i/9);k=max(5,int(9-i*.55))
        for j in range(k):
            a=(j+.5*(i%2))/k*TAU+s.r.uniform(-.12,.12);inc=.62;d=V((math.cos(a),math.sin(a),0));c=V((0,0,z+.28*r))+d*r*.5
            t=r*1.3;n=(d+V((0,0,1.5))).normalized();l=.62+.38*i/8+s.r.uniform(-.08,.08);s.carta(c,t,d*inc+V((0,0,.78)),0,PINHO,[l,l,l],(d*.8+V((0,0,.7))).normalized(),1)
    for a in(0,1.05,2.1):s.carta((0,0,4.55),1,(math.cos(a),math.sin(a),.05),0,PINHO,'#ffffff',V((math.cos(a)*.4,math.sin(a)*.4,.9)),.8)
@peca('sakura','Cerejeira','natureza',1,1,alto=True,fx='sakura',semente=8)
def f(s):arvore(s,FLOR,('#d987a6','#ffd9e6'),'#d58fae',1,[(0,0,2.85,.95),(1.05,.1,2.6,.85),(-1.05,.2,2.55,.85),(.2,-.95,2.45,.78),(-.1,1,2.5,.78),(.5,.1,3.35,.65),(-.5,0,3.25,.62)],1.1,20,'#c8a098')
@peca('bordo','Bordo vermelho','natureza',1,1,alto=True,semente=9)
def f(s):arvore(s,FLOR,('#a83a26','#ff8a4a'),'#a8432a',.9,[(0,0,2.9,.95),(.95,.1,2.55,.85),(-.95,.2,2.6,.82),(.1,-.9,2.5,.78),(-.1,.95,2.5,.78),(.3,.1,3.5,.65)],1.1,20)
@peca('arbusto','Arbusto','natureza',1,1,False)
def f(s):
    for x,y,z,r in[(0,0,.36,.44),(.36,.06,.26,.32),(-.36,-.04,.27,.34),(.05,-.26,.24,.3)]:s.copa((x,y,z),r,int(22*r)+3,r*1.3,FOLHA,('#6a9a62','#ffffff'),'#24502a',.85,(0,0,0))
@peca('flores','Flores','natureza',1,1,False)
def f(s):
    for x,y,z,r,c in[(-.24,.05,.2,.28,('#c86a94','#ffd0e2')),(.24,-.1,.17,.25,('#d8d0c0','#ffffff')),(.05,.26,.2,.25,('#d8a83a','#fff0a0'))]:
        s.copa((x,y,z*.8),r,7,r*1.3,FOLHA,('#6a9a62','#e8ffe0'),'#24502a',.8,(0,0,0));s.copa((x,y,z+.07),r,7,r*1.15,FLOR,c,None,.8,(0,0,0))
@peca('mato','Mato alto','natureza',1,1,False)
def f(s):
    for i in range(9):
        a=s.r.random()*TAU;r=.4*math.sqrt(s.r.random());l=s.r.uniform(.75,1);s.carta((r*math.cos(a),r*math.sin(a),-.02),s.r.uniform(.6,.95),(math.cos(a*3+i),math.sin(a*3+i),0),0,MATO,[l,l,l],V((0,-.2,1)),1.1,True)
@peca('bambu','Bambuzal','natureza',1,1,alto=True,semente=4)
def f(s):
    for i in range(9):
        a=i*2.4;r=.42*math.sqrt((i+.4)/9);x,y=r*math.cos(a),r*math.sin(a);h=s.r.uniform(2.9,4);dx,dy=x*.5+s.r.uniform(-.1,.1),y*.5;c=s.r.choice(['#a8c860','#8fb850','#c0d070']);k=6
        pts=[(x+dx*(j/k)**2,y+dy*(j/k)**2,h*j/k) for j in range(k+1)];s.tubo(pts,[.05]*k+[.03],LISO,c,6)
        for j in range(1,k):s.tubo([(pts[j][0],pts[j][1],pts[j][2]-.015),(pts[j][0],pts[j][1],pts[j][2]+.015)],[.062,.062],LISO,'#6a8a3a',6)
        for j in range(3,k+1):
            p=V(pts[j]);b=s.r.random()*TAU;d=V((math.cos(b),math.sin(b),.2));s.carta(p+d*.28,s.r.uniform(.6,.85),d+V((0,0,.5)),s.r.random()*3,FOLHA,'#f4ffd0',(d*.5+V((0,0,.8))).normalized())
@peca('pedra','Pedra grande','natureza',1,1)
def f(s):
    s.bola(0,0,.38,.62,PEDRA,'#ffffff',3,.12,1.2,(1,.85,.82),9,chao=True);s.bola(.52,-.28,.1,.2,PEDRA,'#e8e8e0',2,.12,1.2,(1,1,.8),6,chao=True)
@peca('rocha','Rochedo','natureza',2,2,alto=True,semente=3)
def f(s):
    s.bola(0,.1,.85,1.1,PEDRA,'#ffffff',3,.14,1.1,(.95,.8,1.05),12,chao=True);s.bola(.72,-.45,.3,.52,PEDRA,'#ece8e0',3,.12,1.2,(1,.9,.85),8,chao=True);s.bola(-.75,-.4,.22,.4,PEDRA,'#f4f0e8',2,.12,1.2,(1,.9,.8),7,chao=True)
    for x,y in((-.3,-.85),(.35,-.95),(.95,.3)):s.carta((x,y,-.03),.5,(0,-1,0),0,MATO,'#ffffff',V((0,-.2,1)),1.2,True)
@peca('pedras','Pedrinhas','natureza',1,1,False,semente=6)
def f(s):
    for x,y,r in[(-.2,.05,.2),(.16,-.1,.16),(.22,.22,.13),(-.05,-.28,.11),(-.36,-.22,.08)]:s.bola(x,y,r*.5,r,PEDRA,s.r.choice(['#ffffff','#e8e4dc','#d8dce0']),2,.1,1.2,(1,.9,.75),6,chao=True)
@peca('toco','Toco','natureza',1,1)
def f(s):
    s.tubo([(0,0,-.03),(0,0,.12),(0,0,.5)],[.46,.36,.34],CASCA,'#ffffff',12,PT())
    for k in range(5):a=k*1.3;s.tubo([(.25*math.cos(a),.25*math.sin(a),.16),(.62*math.cos(a),.62*math.sin(a),-.05)],[.13,.04],CASCA,'#ffffff',6)
@peca('tronco_caido','Tronco caído','natureza',2,1,semente=2)
def f(s):
    s.tubo([(-1,.06,.24),(0,0,.25),(1,-.05,.23)],[.26,.24,.22],CASCA,'#ffffff',11,PT(),True);s.tubo([(.3,0,.4),(.45,.1,.75)],[.08,.05],CASCA,'#ffffff',6,PT());s.carta((-.5,-.1,.42),.5,(0,-.4,1),1,FOLHA,'#c8e8b0',V((0,0,1)))
# ---------------- Vila ----------------
@peca('banco','Banco','vila',2,1)
def f(s):
    for i in(-1,0,1):s.caixa(0,i*.17,.4,1.7,.16,.07,MC)
    for x in(-.62,.62):s.caixa(x,0,0,.1,.46,.4,ME);
    s.caixa(0,0,.12,1.24,.07,.1,ME)
@peca('caixotes','Caixotes','vila',1,1)
def f(s):
    def cx(x,y,z,t,r):
        with s.em(x,y,z,rz=r):
            s.caixa(0,0,0,t,t,t,MC)
            for a,b in((-1,-1),(1,-1),(1,1),(-1,1)):s.caixa(a*(t/2-.035),b*(t/2-.035),-.005,.09,.09,t+.02,ME,'#e8c8a0')
            for z0 in(0,t-.09):
                for l in(-1,1):s.caixa(0,l*(t/2),z0,t-.1,.04,.09,ME,'#e8c8a0');s.caixa(l*(t/2),0,z0,.04,t-.1,.09,ME,'#e8c8a0')
    cx(-.2,.08,0,.56,.1);cx(.3,-.18,0,.42,-.3);cx(-.16,.1,.57,.42,.5)
@peca('bau','Baú','vila',1,1)
def f(s):
    s.caixa(0,0,0,.86,.5,.36,ME)
    n=6
    for k in range(n):
        a,b=math.pi*k/n,math.pi*(k+1)/n;P=lambda x,t:(x,-.25*math.cos(t),.36+.2*math.sin(t));s.poli([P(-.43,a),P(.43,a),P(.43,b),P(-.43,b)],ME,[(0,.2),(.5,.2),(.5,0),(0,0)],'#ffffff',None,[(0,.86,9,9),(.86,0,9,9),(.86,0,9,9),(0,.86,9,9)])
    for l in(-1,1):
        p=[(l*.43,-.25*math.cos(math.pi*k/n),.36+.2*math.sin(math.pi*k/n)) for k in range(n+1)];s.poli(p if l>0 else p[::-1],ME,[(.5+q[1],.5-q[2]) for q in p],'#e8d0b8')
    for x in(-.3,.3):
        s.caixa(x,0,.0,.07,.53,.37,LISO,'#55585f')
    s.caixa(0,-.26,.28,.13,.05,.16,LISO,'#c8a040')
def barril(s,x=0,y=0,e=1,agua=False):
    with s.em(x,y,0,e=e):
        z=[0,.14,.4,.66,.8];r=[.27,.31,.345,.31,.27];s.tubo([(0,0,a) for a in z],r,CASCA,'#ffe0b8',14,(LISO,'#4fa8d8') if agua else PT('#e8c8a0'),ve=1)
        if agua:
            for k in range(14):
                a,b=k/14*TAU,(k+1)/14*TAU;s.tubo([(.27*math.cos(a),.27*math.sin(a),.8),(.27*math.cos(b),.27*math.sin(b),.8)],[.03,.03],ME,'#ffffff',4)
        for h,R in((.13,.318),(.64,.322)):s.tubo([(0,0,h),(0,0,h+.07)],[R,R],LISO,'#5a5d66',14)
@peca('barril','Barril','vila',1,1)
def f(s):barril(s)
@peca('barril_agua','Barril com água','vila',1,1)
def f(s):barril(s,agua=True)
@peca('carroca','Carroça','vila',2,1)
def f(s):
    s.caixa(.15,0,.5,1.3,.72,.07,MC)
    for l in(-1,1):
        s.caixa(.15,l*.35,.57,1.3,.05,.26,ME);s.caixa(-.85,l*.28,.5,.9,.06,.07,ME,ry=-.12)
        with s.em(.2,l*.45,.4,rx=math.pi/2):
            n=14
            for k in range(n):
                a,b=k/n*TAU,(k+1)/n*TAU;s.tubo([(.38*math.cos(a),.38*math.sin(a),0),(.38*math.cos(b),.38*math.sin(b),0)],[.045,.045],ME,'#c8a088',5)
            for k in range(7):a=k/7*TAU;s.tubo([(0,0,0),(.37*math.cos(a),.37*math.sin(a),0)],[.03,.025],MC,'#ffffff',4)
            s.cil(0,0,-.07,.07,.14,ME,n=8)
    for x in(-.48,.78):s.caixa(x,0,.57,.05,.66,.26,ME)
    for x,y,r in((-.1,.05,.24),(.35,-.05,.27),(.15,.12,.2)):s.bola(x,y,.68,r,PALHA,'#ffffff',2,.1)
@peca('placa','Placa','vila',1,1,False)
def f(s):
    for x in(-.3,.3):esteio(s,x,0,1.15,.045)
    s.caixa(0,-.05,.6,.95,.06,.42,MC);
    for z,w in((.88,.6),(.78,.68),(.69,.45)):s.caixa((w-.68)/2,-.085,z,w,.005,.03,LISO,'#3a2a20')
@peca('cerca','Cerca','vila',2,1)
def f(s):
    for x in(-.98,0,.98):s.cil(x,0,0,.065,.86,n=8)
    for z in(.3,.64):s.tubo([(-1.06,s.r.uniform(-.02,.02),z),(1.06,s.r.uniform(-.02,.02),z+s.r.uniform(-.02,.02))],[.045,.045],CASCA,'#ffe0b8',7,PT(),True)
    for x in(-.75,-.5,-.25,.25,.5,.75):s.cil(x,.0,.22,.03,.5,n=6)
@peca('poco','Poço','vila',2,2)
def f(s):
    n=12
    for j in range(3):
        for k in range(n):a=(k+.5*(j%2))/n*TAU;s.caixa(.58*math.cos(a),.58*math.sin(a),j*.2,.18,.31,.19,BLOCO,s.r.choice(['#ffffff','#e8e6e0','#d8dade']),rz=a)
    s.cil(0,0,.0,.5,.34,LISO,'#3a6a8a',12,(LISO,'#3f8fc0'))
    for x in(-.66,.66):esteio(s,x,0,1.75,.06)
    s.tubo([(-.66,0,1.35),(.66,0,1.35)],[.06,.06],CASCA,'#ffe0b8',8);s.tubo([(0,0,1.3),(0,0,.75)],[.018,.018],PALHA,'#c8a878',4);s.cil(0,0,.55,.1,.2,MC,n=8,topo=(LISO,'#3f8fc0'),r2=.13)
    s.telhado(1.3,1.1,1.72,.42,'#8a6a58',.14,.05,frontao=(ME,'#ffffff'))
@peca('torii','Portão torii','vila',4,1,False)
def f(s):
    R='#d8402e'
    for x in(-1.35,1.35):
        s.cil(x,0,0,.24,.24,BLOCO,'#8a8a90',12,(BLOCO,'#8a8a90'));s.tubo([(x,0,.2),(x*.93,0,3.3)],[.16,.13],LISO,R,12)
    s.caixa(0,0,2.45,3.3,.16,.24,LISO,R);s.caixa(0,-.02,2.69,.36,.12,.5,LISO,'#2e2a30');s.caixa(0,-.085,2.75,.26,.01,.38,LISO,'#d8a83a')
    n=10
    for q,c,z,h,d,L in((LISO,R,3.18,.2,.24,1.85),(LISO,'#33303a',3.38,.13,.36,2.05)):
        for k in range(n):
            X=lambda i:-L+2*L*i/n;Z=lambda i:z+.22*abs(2*i/n-1)**2.4;a,b=X(k),X(k+1);za,zb=Z(k),Z(k+1);y=d/2
            for p in([(a,-y,za),(b,-y,zb),(b,-y,zb+h),(a,-y,za+h)],[(b,y,zb),(a,y,za),(a,y,za+h),(b,y,zb+h)],[(a,-y,za+h),(b,-y,zb+h),(b,y,zb+h),(a,y,za+h)],[(a,y,za),(b,y,zb),(b,-y,zb),(a,-y,za)]):s.poli(p,q,[(0,1),(1,1),(1,0),(0,0)],c,None,[(0 if k==0 else 9,9,0,h),(9,0 if k==n-1 else 9,0,h),(9,0 if k==n-1 else 9,h,0),(0 if k==0 else 9,9,h,0)])
            for i,l in((0,-1),(n,1)):
                if k==(0 if l<0 else n-1):
                    p=[(X(i),y,Z(i)),(X(i),-y,Z(i)),(X(i),-y,Z(i)+h),(X(i),y,Z(i)+h)];s.poli(p if l<0 else [p[1],p[0],p[3],p[2]],q,[(0,1),(1,1),(1,0),(0,0)],c)
@peca('lanterna_pedra','Lanterna de pedra','vila',1,1,luz=[3,'#ffc47a'],fx='brasa')
def f(s):
    C='#e8e6de';s.caixa(0,0,0,.62,.62,.14,BLOCO,C);s.cil(0,0,.14,.17,.52,PEDRA,C,10,(PEDRA,C),r2=.14);s.caixa(0,0,.66,.5,.5,.1,BLOCO,C,afina=1.1);s.caixa(0,0,.76,.34,.34,.3,LISO,'#ffcf80');
    for x in(-.17,.17):
        for y in(-.17,.17):s.caixa(x,y,.76,.08,.08,.3,BLOCO,C)
    for l in range(4):
        with s.em(rz=l*math.pi/2):s.poli([(-.46,-.46,1.1),(.46,-.46,1.1),(.09,-.09,1.36),(-.09,-.09,1.36)],BLOCO,[(0,1),(1,1),(.6,0),(.4,0)],C);s.poli([(-.46,-.46,1.04),(.46,-.46,1.04),(.46,-.46,1.1),(-.46,-.46,1.1)],BLOCO,[(0,.1),(1,.1),(1,0),(0,0)],C)
    s.poli([(-.46,.46,1.04),(.46,.46,1.04),(.46,-.46,1.04),(-.46,-.46,1.04)],BLOCO,[(0,1),(1,1),(1,0),(0,0)],C);s.bola(0,0,1.43,.1,PEDRA,C,2,.02)
def lanterna(s,x,y,z,c='#ff8a4a',e=1):
    with s.em(x,y,z,e=e):
        h=[0,.06,.22,.38,.44];r=[.1,.17,.2,.17,.1]
        for i in range(4):
            n=12
            for k in range(n):
                P=lambda k,i:(r[i]*math.cos(k/n*TAU),r[i]*math.sin(k/n*TAU),h[i]);s.poli([P(k,i),P(k+1,i),P(k+1,i+1),P(k,i+1)],LISO,[(0,1),(1,1),(1,0),(0,0)],c,None,[(9,9,0,9),(9,9,0,9),(9,9,9,9),(9,9,9,9)],0,True,1)
        for a in(-.03,.42):s.cil(0,0,a,.11,.05,LISO,TINTA,10,(LISO,TINTA),base=True)
@peca('lanterna_papel','Lanterna de papel','vila',1,1,luz=[3.5,'#ffb066'])
def f(s):esteio(s,.0,.1,2.2,.05);s.caixa(0,-.1,2.05,.08,.62,.08,ME);lanterna(s,0,-.32,1.5,'#ffa050',1.15);s.tubo([(0,-.32,2.0),(0,-.32,2.06)],[.012,.012],LISO,TINTA,4)
@peca('varal_lanternas','Varal de lanternas','vila',4,1,False,luz=[4.5,'#ffb066'])
def f(s):
    for x in(-1.95,1.95):esteio(s,x,0,2.6,.06)
    f=lambda t:2.5-.45*(1-(2*t-1)**2);n=12;s.tubo([(-1.95+3.9*i/n,0,f(i/n)) for i in range(n+1)],[.014]*(n+1),LISO,TINTA,4)
    for i,c in enumerate(['#ff6a4a','#ffd070','#ff8a4a','#ffd070','#ff6a4a']):t=(i+1)/6;lanterna(s,-1.95+3.9*t,0,f(t)-.5,c,.95)
@peca('poste','Poste com luz','vila',1,1,luz=[4.5,'#ffd27a'])
def f(s):
    s.cil(0,0,0,.08,3.1,CASCA,'#e8c8a8',9);s.caixa(0,-.25,2.8,.07,.7,.07,ME);s.caixa(0,-.5,2.45,.2,.2,.28,LISO,'#ffe09a');
    for x in(-.1,.1):
        for y in(-.6,-.4):s.caixa(x,y,2.44,.035,.035,.3,LISO,TINTA)
    s.caixa(0,-.5,2.73,.34,.34,.07,LISO,TINTA,afina=.5)
@peca('estandarte','Estandarte','vila',1,1,False)
def f(s):
    s.cil(-.3,0,0,.045,2.5,ME,'#ffffff',7);s.caixa(.05,0,2.32,.82,.05,.05,ME);n=6
    for i in range(n):
        P=lambda k:(0,.05*math.sin(k*1.3),2.3-1.55*k/n)
        a,b=P(i),P(i+1);p=[(-.22,b[1],b[2]),(.42,b[1]*1.4,b[2]),(.42,a[1]*1.4,a[2]),(-.22,a[1],a[2])];t=[(0,.64,0 if i==n-1 else 9,9),(.64,0,0 if i==n-1 else 9,9),(.64,0,9,0 if i==0 else 9),(0,.64,9,0 if i==0 else 9)];u=[(.1,(i+1)/n),(.9,(i+1)/n),(.9,i/n),(.1,i/n)]
        s.poli(p,LISO,u,'#c03028',None,t);s.poli([p[1],p[0],p[3],p[2]],LISO,u,'#a02822',None,[t[1],t[0],t[3],t[2]])
    for l in(-1,1):
        q=[(.1+.19*math.cos(k/10*TAU),.03+l*.1,1.65+.19*math.sin(k/10*TAU)*-l) for k in range(10)];s.poli(q,LISO,[(.5,.5)]*10,'#f4e8d0');q=[(.1+.11*math.cos(k/10*TAU),.03+l*.11,1.65+.11*math.sin(k/10*TAU)*-l) for k in range(10)];s.poli(q,LISO,[(.5,.5)]*10,'#c03028')
@peca('ponte','Ponte de madeira','vila',3,2,False,chao=True)
def f(s):
    n=10
    for k in range(n):x=-1.5+3*(k+.5)/n;s.caixa(x,0,.01,3/n-.02,1.86,.05,MC,s.r.choice(['#ffffff','#f0e0d0','#e8d8c0']))
    for y in(-.95,.95):
        s.caixa(0,y,0,3.1,.1,.12,ME)
        for x in(-1.48,0,1.48):esteio(s,x,y,.72,.075,'#ffe8d0')
        s.caixa(0,y,.5,2.95,.07,.07,ME,'#ffe8d0')
@peca('memorial','Pedra memorial','vila',2,2,alto=True,semente=4)
def f(s):
    C='#f4f2ea';s.caixa(0,0,0,2,1.3,.16,BLOCO,C);s.caixa(0,0,.16,1.6,.95,.14,BLOCO,C);s.bola(0,0,1.0,.9,PEDRA,'#ffffff',3,.05,1,(.72,.34,.98),5)
    for i in range(6):s.caixa(0,-.31,1.45-i*.13,.62-.05*(i%2),.01,.035,LISO,'#55534e',rx=.0)
    for x in(-.85,.85):s.copa((x,-.35,.22),.24,7,.34,FLOR,('#d888a8','#ffe0ea'),'#24502a',.8,(x,-.35,0))
@peca('barraca','Barraca de ramen','vila',4,2,alto=True,luz=[4,'#ffcf8a'],fx='fumaca')
def f(s):
    for x in(-1.8,1.8):
        for y in(-.8,.8):esteio(s,x,y,2.1,.07)
    s.caixa(0,.85,0,3.6,.1,2.1,ME,'#e8c8a8')
    for x in(-1.82,1.82):s.caixa(x,.3,0,.08,1.1,2.1,ME,'#e8c8a8')
    s.caixa(0,-.45,0,3.5,.5,.72,MC);s.caixa(0,-.5,.72,3.7,.72,.08,ME,'#ffe0c0')
    for x in(-1.2,-.4,.4,1.2):s.cil(x,-1.02,0,.03,.42,ME,n=6);s.cil(x,-1.02,.42,.17,.07,LISO,'#c03028',10,(LISO,'#c03028'))
    for i in range(5):
        x=-1.4+i*.7;n=3
        s.caixa(x,-.86,1.5,.64,.02,.55,LISO,'#c03028' if i%2==0 else '#f4ead6')
    for x in(-1,.1):s.cil(x,-.45,.8,.11,.1,LISO,'#f0e8dc',10,(LISO,'#e0a050'),r2=.15)
    s.cil(1.1,.35,.0,.3,.85,LISO,'#70747c',12,(LISO,'#e8c890'));s.telhado(3.9,2.1,2.08,.75,'#c86a3a',.28,.1)
@peca('chamine','Chaminé','vila',1,1,fx='fumaca')
def f(s):
    for j in range(8):
        for k in range(4):
            with s.em(rz=k*math.pi/2):s.caixa(-.17+.05*(j%2),-.24,j*.24,.44,.14,.225,BLOCO,s.r.choice(['#d87a58','#c86a4a','#e08a68']))
    s.caixa(0,0,1.92,.76,.76,.12,BLOCO,'#8a8a90');s.caixa(0,0,1.99,.4,.4,.06,LISO,'#2a2624')
# ---------------- Fogo e luz ----------------
@peca('fogueira','Fogueira','luz',1,1,luz=[5,'#ff9a40'],fx='fogo')
def f(s):
    for k in range(9):a=k/9*TAU;s.bola(.42*math.cos(a),.42*math.sin(a),.07,.12,PEDRA,'#e0dcd4',1,.1,1.2,(1,1,.8),4,chao=True)
    for k in range(5):a=k/5*TAU+.2;s.tubo([(.34*math.cos(a),.34*math.sin(a),.05),(-.03*math.cos(a),-.03*math.sin(a),.4)],[.055,.045],CASCA,'#c8a088',6,PT(),True)
    s.cil(0,0,0,.3,.03,LISO,'#3a2a24',10,(LISO,'#5a2a1a'))
@peca('tocha','Tocha','luz',1,1,False,luz=[3.5,'#ffa64d'],fx='tocha')
def f(s):
    s.tubo([(0,0,0),(0,0,1.45)],[.05,.065],ME,'#ffffff',7);s.tubo([(0,0,1.35),(0,0,1.62)],[.085,.12],LISO,'#50474a',8,(LISO,'#ff9a40'));corda(s,0,0,1.3,.075,.02)
    for k in range(3):a=k/3*TAU;s.tubo([(.3*math.cos(a),.3*math.sin(a),0),(0,0,.5)],[.03,.03],ME,'#ffffff',5)
@peca('braseiro','Braseiro','luz',1,1,luz=[4,'#ff8c3a'],fx='fogo')
def f(s):
    M='#5c5f68'
    for k in range(3):a=k/3*TAU;s.tubo([(.36*math.cos(a),.36*math.sin(a),0),(.2*math.cos(a),.2*math.sin(a),.5)],[.035,.035],LISO,M,5)
    s.tubo([(0,0,.38),(0,0,.46),(0,0,.66)],[.14,.3,.4],LISO,M,14,(LISO,'#3a2622'),True)
    for k in range(8):a=k*2.4;r=.1*math.sqrt(k);s.bola(r*math.cos(a),r*math.sin(a),.68,.1,LISO,s.r.choice(['#3a3234','#d8501e','#ff8a30']),1,.15,rim=0)
# ---------------- Treino ----------------
@peca('tronco_treino','Tronco de treino','treino',1,1)
def f(s):
    n=9
    for k in range(n):a=k/n*TAU;s.caixa(.36*math.cos(a),.36*math.sin(a),0,.15,.24,.08,BLOCO,s.r.choice(['#ffffff','#e0e0dc']),rz=a)
    s.tubo([(0,0,0),(0,0,.9),(0,0,1.85)],[.25,.24,.245],CASCA,'#ffe8d0',13,PT())
    for z in(.65,.71,1.3,1.36):corda(s,0,0,z,.255)
@peca('alvo','Alvo de kunai','treino',1,1)
def f(s):
    with s.em(0,0,.95,rx=math.pi/2-.12):
        s.cil(0,0,-.07,.55,.16,PALHA,'#d8b888',20,(ALVO,'#ffffff'),base=True)
        for x,y,a in((.1,.12,.3),(-.18,-.05,-.2)):
            with s.em(x,y,.09,rx=a,ry=a):s.tubo([(0,0,0),(0,0,.12)],[.035,.02],LISO,'#50545c',4);s.tubo([(0,0,.12),(0,0,.26)],[.016,.016],LISO,'#8a3030',5);s.cil(0,0,.26,.035,.015,LISO,'#50545c',8,(LISO,'#50545c'))
    for x in(-.38,.38):s.tubo([(x*1.25,-.3,0),(x*.75,.1,1.62)],[.05,.04],MC,'#ffffff',6,PT());s.tubo([(x*1.1,.5,0),(x*.75,.1,1.3)],[.045,.04],ME,'#ffffff',6)
    s.caixa(0,-.16,.3,1,.07,.1,MC)
@peca('espantalho','Espantalho','treino',1,1)
def f(s):
    s.cil(0,0,0,.05,1.6,ME,n=7);s.tubo([(-.72,0,1.22),(.72,0,1.22)],[.045,.045],ME,'#ffffff',7,PT(),True);s.tubo([(0,0,.62),(0,0,.9),(0,0,1.3)],[.26,.2,.24],PALHA,'#e8b878',10,(PALHA,'#e8b878'),True)
    for x in(-.5,.5):s.tubo([(x*.5,0,1.22),(x*1.1,0,1.2)],[.11,.13],LISO,'#3f5f8a',8,(PALHA,'#ffffff'),True)
    s.tubo([(0,0,.85),(0,0,1.32)],[.235,.25],LISO,'#3f5f8a',10);s.bola(0,0,1.55,.21,LISO,'#e0c898',2,.03);s.tubo([(0,0,1.64),(0,0,1.68),(0,0,1.95)],[.42,.4,.03],PALHA,'#e8c070',14,None,True)
    for x in(-.07,.07):s.caixa(x,-.2,1.56,.04,.03,.05,LISO,TINTA)
@peca('armas','Suporte de armas','treino',1,1)
def f(s):
    for x in(-.44,.44):esteio(s,x,.0,1.0,.05);s.caixa(x,0,0,.1,.5,.08,ME)
    for z in(.34,.78):s.caixa(0,0,z,.95,.07,.07,MC)
    for i in range(5):
        x=-.3+i*.15
        with s.em(x,-.1,.06,rx=-.07):s.tubo([(0,0,0),(0,0,1.25)],[.02,.02],ME,'#ffffff',5);s.tubo([(0,0,1.25),(0,0,1.33),(0,0,1.56)],[.02,.05,.004],LISO,'#aab0ba',4)
@peca('rolo','Rolo de pergaminho','treino',1,1)
def f(s):
    s.tubo([(-.48,0,.2),(.48,0,.2)],[.2,.2],LISO,'#e8d4a4',12,(PALHA,'#f0dcae'),True)
    for x in(-.28,.28):s.tubo([(x-.035,0,.2),(x+.035,0,.2)],[.212,.212],LISO,'#8a3030',12)
    s.tubo([(-.58,0,.2),(.58,0,.2)],[.06,.06],ME,'#ffffff',8,PT(),True)
# ---------------- Construção ----------------
def estrutura(s,w,h,t=.16,meio=True):
    for x in(-w/2+.07,w/2-.07):s.caixa(x,0,0,.14,t+.05,h,ME)
    s.caixa(0,0,h-.13,w,t+.06,.13,ME);s.caixa(0,0,0,w,t+.05,.13,ME)
@peca('parede','Parede','construcao',2,1,alto=True)
def f(s):s.caixa(0,0,.1,1.9,.13,2.05,REBOCO,faces='yY');estrutura(s,2,2.2);s.caixa(0,0,.72,1.9,.17,.08,ME);s.caixa(0,0,.1,1.9,.15,.64,ME,'#e0c0a0',faces='yY')
@peca('parede_janela','Parede com janela','construcao',2,1,alto=True)
def f(s):
    s.caixa(0,0,.1,1.9,.13,.62,ME,'#e0c0a0',faces='yY');s.caixa(0,0,1.72,1.9,.13,.4,REBOCO,faces='yY')
    for x in(-.66,.66):s.caixa(x,0,.7,.52,.13,1.05,REBOCO,faces='yY')
    for l in(-1,1):s.poli([(l*.44,l*.05,.78),(-l*.44,l*.05,.78),(-l*.44,l*.05,1.7),(l*.44,l*.05,1.7)],SHOJI,[(0,1),(1,1),(1,0),(0,0)],'#ffffff')
    for x in(-.44,.44):s.caixa(x,0,.72,.09,.19,1.02,ME)
    for z in(.7,1.69):s.caixa(0,0,z,.96,.21,.09,ME)
    estrutura(s,2,2.2)
@peca('parede_shoji','Parede de papel','construcao',2,1,alto=True)
def f(s):
    for x in(-.47,.47):s.caixa(x,0,.12,.9,.07,1.95,SHOJI,faces='yY',inteira=True)
    s.caixa(0,0,.1,.09,.12,2,ME);estrutura(s,2,2.2,.1)
@peca('parede_porta','Parede com porta','construcao',2,1,False,porta=True)
def f(s):
    for x in(-.8,.8):s.caixa(x,0,0,.36,.13,1.95,REBOCO,faces='yY')
    for x in(-.93,.93,-.6,.6):s.caixa(x,0,0,.13,.21,2.2,ME)
    s.caixa(0,0,1.88,2,.13,.25,REBOCO,faces='yY');s.caixa(0,0,1.82,1.3,.2,.1,ME);s.caixa(0,0,2.07,2,.22,.13,ME)
    for i in range(3):s.caixa(-.38+i*.38,-.06,1.42,.36,.015,.42,LISO,'#3a5a8a')
@peca('parede_madeira','Parede de madeira','construcao',2,1,alto=True)
def f(s):
    for i in range(7):s.caixa(0,0,.06+i*.3,1.94,.12,.295,MC,s.r.choice(['#ffffff','#f0dcc8','#e8d0b8']),faces='yYZ')
    estrutura(s,2,2.2)
@peca('parede_pedra','Parede de pedra','construcao',2,1,alto=True)
def f(s):
    for j in range(6):
        x=-1;i=0
        while x<.999:
            w=min(.5 if (j+i)%3 else .34,1-x);w=1-x if 1-x-w<.15 else w;s.caixa(x+w/2,0,j*.37,w-.012,.3+s.r.uniform(-.03,.03),.358,BLOCO,s.r.choice(['#ffffff','#e6e4de','#d6d8dc','#f0ece0']));x+=w;i+=1
@peca('muro','Muro de clã','construcao',2,1,alto=True)
def f(s):
    for i in range(4):s.caixa(-.75+i*.5,0,0,.495,.36,.32,BLOCO,s.r.choice(['#ffffff','#e6e4de','#d6d8dc']))
    s.caixa(0,0,.32,2,.24,1.05,REBOCO)
    for x in(-.95,.95):s.caixa(x,0,.32,.1,.28,1.05,ME)
    s.telhado(2,.42,1.36,.2,'#5a6478',.1,0,.05,'#4a5264',None)
@peca('pilar','Pilar de madeira','construcao',1,1)
def f(s):s.caixa(0,0,0,.42,.42,.1,BLOCO);s.cil(0,0,.1,.13,2.1,CASCA,'#e8b898',12);s.caixa(0,0,2.1,.5,.2,.1,ME)
@peca('pilar_vermelho','Pilar vermelho','construcao',1,1)
def f(s):s.cil(0,0,0,.24,.14,BLOCO,'#d8d8d8',12,(BLOCO,'#d8d8d8'));s.cil(0,0,.14,.16,2.06,LISO,'#c83a2c',12,(LISO,'#c83a2c'));s.cil(0,0,1.95,.17,.08,LISO,'#d8a83a',12)
for k,nm,c in(('telhado','Telhado laranja','#d8703c'),('telhado_azul','Telhado escuro','#5a6478'),('telhado_verde','Telhado verde','#4f8a6a')):
    def mk(c):
        def f(s):s.telhado(4,4,2.2,1.25,c,.35,.14)
        return f
    peca(k,nm,'construcao',4,4,False,teto=True)(mk(c))
def casa(s,w,d,h,cor,porta=0,alt=1.1,parede='#ffffff',andar=0,janelas=True):
    with s.em(0,0,andar):
        if not andar:s.caixa(0,0,0,w+.16,d+.16,.14,BLOCO)
        s.caixa(0,0,.1,w,d,h-.1,REBOCO,parede,faces='xXyY');s.caixa(0,0,.1,w+.03,d+.03,.55,ME,'#e0c0a0',faces='xXyY')
        nx,ny=max(1,round(w/1.5)),max(1,round(d/1.5))
        for l in(-1,1):
            for i in range(nx+1):s.caixa(-w/2+w*i/nx,l*d/2,.1,.13,.13,h-.1,ME)
            for i in range(1,ny):s.caixa(l*w/2,-d/2+d*i/ny,.1,.13,.13,h-.1,ME)
            for z in(.62,h-.13):s.caixa(0,l*d/2,z,w,.1,.1,ME);s.caixa(l*w/2,0,z,.1,d,.1,ME)
        v=lambda x,y,g:None
        for i in range(nx):
            x=-w/2+w*(i+.5)/nx
            for l in(-1,1):
                if l<0 and i==porta:
                    s.caixa(x,-d/2-.02,.1,.92,.08,1.75,SHOJI,faces='y',inteira=True);s.caixa(x,-d/2-.02,1.85,1.06,.14,.1,ME);s.caixa(x,-d/2-.02,.08,.06,.12,1.8,ME)
                    for e in(-.5,.5):s.caixa(x+e,-d/2-.02,.1,.09,.14,1.8,ME)
                    if not andar:s.caixa(x,-d/2-.32,0,1.2,.5,.1,BLOCO);[s.caixa(x-.34+k*.34,-d/2-.1,1.38,.32,.015,.44,LISO,cor) for k in range(3)]
                elif janelas:
                    with s.em(x,l*d/2,0,rz=0 if l<0 else math.pi):s.caixa(0,-.03,.9,.74,.06,.72,SHOJI,faces='y',inteira=True);s.caixa(0,-.03,.84,.86,.14,.07,ME);s.caixa(0,-.03,1.62,.86,.14,.07,ME)
        for j in range(ny):
            y=-d/2+d*(j+.5)/ny
            for l in(-1,1):
                with s.em(l*w/2,y,0,rz=l*math.pi/2):s.caixa(0,-.03,.9,.7,.06,.72,SHOJI,faces='y',inteira=True);s.caixa(0,-.03,.84,.82,.14,.07,ME);s.caixa(0,-.03,1.62,.82,.14,.07,ME)
        s.telhado(w,d,h,alt,cor,.4,.14)
@peca('casa','Casa','construcao',4,3,alto=True,luz=[3,'#ffd090'])
def f(s):casa(s,3.9,2.9,2.2,'#d8703c',1)
@peca('casa_azul','Casa escura','construcao',4,4,alto=True,semente=2)
def f(s):casa(s,3.9,3.9,2.2,'#5a6478',0,1.3,'#f4ead8')
@peca('sobrado','Sobrado','construcao',4,4,alto=True,semente=3)
def f(s):
    casa(s,3.9,3.9,2.15,'#4f8a6a',1,.75);casa(s,2.9,2.9,1.95,'#4f8a6a',9,1.15,andar=2.45)
@peca('torre','Torre de vigia','construcao',2,2,alto=True)
def f(s):
    for x in(-1,1):
        for y in(-1,1):s.tubo([(x*.88,y*.88,0),(x*.68,y*.68,4.9)],[.09,.075],CASCA,'#ffe0c0',8)
    for z in(1.2,2.4):
        e=.88-.2*z/4.9
        for l in(-1,1):s.caixa(0,l*e,z,2*e,.07,.1,ME);s.caixa(l*e,0,z,.07,2*e,.1,ME)
    for l in(-1,1):s.tubo([(-.84,l*.84,.2),(.77,l*.77,2.4)],[.04,.04],ME,'#ffffff',5)
    for i in range(7):s.caixa(0,-.9+i*.3,3.5,2.1,.285,.08,MC)
    for l in(-1,1):
        for z in(3.85,4.15):s.caixa(0,l*1,z,2.05,.05,.07,ME);s.caixa(l*1,0,z,.05,2.05,.07,ME)
    for z in range(11):s.caixa(0,-.98,.2+z*.3,.42,.05,.05,MC)
    for x in(-.23,.23):s.caixa(x,-.98,0,.06,.06,3.6,ME)
    s.telhado(1.9,1.9,4.85,.8,'#8a6a58',.3,.08,frontao=(ME,'#ffffff'))
@peca('escada','Escada de pedra','construcao',2,1,False,chao=True)
def f(s):
    for i in range(4):s.caixa(0,-.375+i*.25,0,2,.25,.14*(i+1),BLOCO,'#f0eee6' if i%2 else '#ffffff')
def piso(key,nome,q,cor,tab):
    def f(s):
        if tab:
            for i in range(6):s.caixa(0,-1+(i+.5)/3,0,2,1/3,.035,q,s.r.choice([cor,'#f0dcc8','#e4ccb0']),faces='xXyYZ')
        elif q==PALHA:
            for x,y,w,d in((-.5,0,1,2),(.5,0,1,2)):s.caixa(x,y,0,w,d,.035,q,cor,faces='xXyYZ',inteira=True)
        else:
            for i in range(3):
                for j in range(3):s.caixa(-2/3+i*2/3,-2/3+j*2/3,0,.655,.655,.035,q,s.r.choice([cor,'#e4e2da','#d8dade']),faces='xXyYZ')
    peca(key,nome,'construcao',2,2,False,chao=True)(f)
piso('piso_madeira','Piso de madeira',MC,'#ffffff',True);piso('piso_tatame','Tatame',PALHA,'#ffffff',False);piso('piso_pedra','Piso de pedra',BLOCO,'#ffffff',False)
# ---------------- Interior ----------------
@peca('mesa','Mesa baixa','interior',2,1)
def f(s):
    s.caixa(0,0,.36,1.5,.8,.07,ME,'#ffe0c0')
    for x in(-.66,.66):
        for y in(-.32,.32):s.caixa(x,y,0,.09,.09,.36,ME)
    s.cil(-.3,.05,.43,.07,.1,LISO,'#4f8a6a',9,(LISO,'#a8c880'));s.cil(.25,-.1,.43,.1,.13,LISO,'#5a5d66',10,(LISO,'#5a5d66'),r2=.07)
@peca('almofada','Almofada','interior',1,1,False)
def f(s):s.caixa(0,0,0,.56,.56,.1,LISO,'#c03028',afina=.86)
@peca('futon','Futon','interior',1,2)
def f(s):s.caixa(0,0,0,.92,1.85,.14,LISO,'#f4f0e8');s.caixa(0,-.3,.12,.97,1.2,.09,LISO,'#4a6a9a',afina=.96);s.caixa(0,.66,.13,.6,.32,.12,LISO,'#ffffff',afina=.85)
@peca('cama','Cama','interior',1,2)
def f(s):
    s.caixa(0,0,.25,.95,1.9,.1,ME);s.caixa(0,0,.35,.88,1.82,.16,LISO,'#ffffff');s.caixa(0,-.28,.42,.92,1.25,.12,LISO,'#8ab0c8',afina=.95);s.caixa(0,.66,.5,.58,.32,.12,LISO,'#ffffff',afina=.85);s.caixa(0,.93,0,.95,.07,.95,ME)
    for x in(-.42,.42):s.caixa(x,-.88,0,.08,.08,.5,ME)
@peca('estante','Estante de livros','interior',2,1,alto=True)
def f(s):
    s.caixa(0,.17,0,1.7,.05,1.95,ME,'#b89880')
    for x in(-.85,.85):s.caixa(x,0,0,.07,.4,2,ME)
    for z in(.04,.52,1.0,1.48,1.95):s.caixa(0,0,z,1.7,.4,.05,ME)
    for z in(.09,.57,1.05,1.53):
        x=-.8
        while x<.72:
            w=s.r.uniform(.05,.11);h=s.r.uniform(.26,.39)
            if s.r.random()<.9:s.caixa(x+w/2,-.02,z,w*.94,.27,h,LISO,s.r.choice(['#8a3030','#3a5a7a','#4a6a4a','#c8a860','#6a4a6a','#d8ccb0']),faces='xXyZ')
            x+=w
@peca('carteira','Carteira da Academia','interior',3,1)
def f(s):
    s.caixa(0,-.12,.62,2.9,.5,.07,MC,'#ffd8b0');s.caixa(0,.1,.1,2.7,.05,.5,ME)
    for x in(-1.3,0,1.3):s.caixa(x,-.1,0,.08,.42,.62,ME)
    s.caixa(.5,-.15,.69,.22,.16,.03,LISO,'#3a5a7a',rz=.3);s.caixa(-.7,-.1,.69,.26,.2,.008,LISO,'#f8f4e8',rz=-.2)
@peca('banco_longo','Banco comprido','interior',3,1,False)
def f(s):
    s.caixa(0,0,.34,2.8,.32,.07,MC)
    for x in(-1.2,1.2):s.caixa(x,0,0,.08,.28,.34,ME)
@peca('lousa','Lousa','interior',4,1,alto=True)
def f(s):
    s.caixa(0,0,.7,3.7,.07,1.35,LISO,'#3a6a50');
    for z in(.66,2.02):s.caixa(0,0,z,3.86,.13,.09,MC)
    for x in(-1.9,1.9):s.caixa(x,0,0,.1,.13,2.11,MC)
    for x in(-1.1,0,1.1):
        with s.em(x,-.045,1.36):
            for k in range(4):
                with s.em(ry=k*math.pi/2+.3):s.poli([(-.07,0,.04),(.07,0,.04),(0,0,.36)],LISO,[(.4,.5),(.6,.5),(.5,.2)],'#cfe0d4')
    s.caixa(0,-.1,.7,3.4,.1,.04,ME)
@peca('escrivaninha','Escrivaninha','interior',3,1,semente=2)
def f(s):
    s.caixa(0,0,.66,2.7,.85,.08,ME,'#ffd0b0')
    for x in(-1.05,1.05):
        s.caixa(x,0,0,.5,.75,.66,ME)
        for z in(.06,.26,.46):s.caixa(x,-.385,z,.42,.02,.17,MC);s.caixa(x,-.4,z+.07,.1,.03,.03,LISO,'#c8a040')
    s.caixa(0,-.3,.1,1.7,.04,.5,ME)
    for i in range(6):s.caixa(-.95+s.r.uniform(-.02,.02),.05,.74+i*.045,.42,.32,.042,LISO,s.r.choice(['#f8f4e8','#e8dcc0','#8a3030']),rz=s.r.uniform(-.1,.1))
    s.caixa(.1,-.1,.74,.5,.34,.006,LISO,'#fffaf0');s.cil(.9,.1,.74,.07,.13,LISO,'#3a3a44',8,(LISO,'#1a1a20'));s.caixa(0,.55,0,.5,.45,.45,LISO,'#2e3a50');s.caixa(0,.78,.4,.5,.1,.7,LISO,'#2e3a50')
@peca('balcao','Balcão','interior',3,1)
def f(s):
    s.caixa(0,0,0,2.9,.6,.92,ME,'#f0c8a0');s.caixa(0,0,.92,3,.74,.08,MC)
    for i in range(5):s.caixa(-1.14+i*.57,-.31,.12,.48,.02,.66,MC)
@peca('vaso','Vaso com planta','interior',1,1)
def f(s):
    s.tubo([(0,0,0),(0,0,.2),(0,0,.4)],[.16,.24,.21],LISO,'#a85a3a',11,(LISO,'#4a3428'));s.copa((0,0,.72),.34,11,.48,FOLHA,('#6a9a62','#ffffff'),'#24502a',1,(0,0,.3))
@peca('irori','Lareira irori','interior',2,2,luz=[4,'#ff9a50'],fx='fogo')
def f(s):
    for k in range(4):
        with s.em(rz=k*math.pi/2):s.caixa(0,-.66,0,1.5,.18,.16,ME)
    s.caixa(0,0,0,1.2,1.2,.08,LISO,'#8a8078')
    for k in range(5):a=k/5*TAU;s.tubo([(.26*math.cos(a),.26*math.sin(a),.1),(0,0,.26)],[.04,.035],CASCA,'#b89080',6,PT(),True)
@peca('biombo','Biombo','interior',2,1,alto=True)
def f(s):
    for i,(x,a) in enumerate(((-.66,.3),(0,-.3),(.66,.3))):
        with s.em(x,0,0,rz=a):
            s.caixa(0,0,.06,.66,.04,1.5,LISO,'#f4ecd8');
            for z in(.04,1.53):s.caixa(0,0,z,.7,.06,.06,LISO,TINTA)
            for e in(-.34,.34):s.caixa(e,0,0,.05,.06,1.6,LISO,TINTA)
            s.caixa(0,0,.3,.64,.05,.5,LISO,'#8ab0a0',faces='yY')
@peca('tapete','Tapete','interior',3,2,False,chao=True)
def f(s):s.caixa(0,0,0,2.9,1.9,.02,LISO,'#9a2e28');s.caixa(0,0,.005,2.6,1.6,.02,LISO,'#d8b060');s.caixa(0,0,.01,2.5,1.5,.02,LISO,'#a83830')
# ---------------- Segunda leva: interiores ----------------
@peca('janela_grande','Janelão','construcao',2,1,alto=True)
def f(s):
    s.caixa(0,0,.1,1.9,.13,.4,ME,'#e0c0a0',faces='yY')
    for l in(-1,1):
        p=[(l*.94,l*.03,.5),(-l*.94,l*.03,.5),(-l*.94,l*.03,2.1),(l*.94,l*.03,2.1)];s.poli(p,LISO,[(0,1),(1,1),(1,0),(0,0)],'#cfe4ea',brilho=1)
    for x in(-.47,0,.47):s.caixa(x,0,.5,.05,.1,1.6,ME)
    for z in(.48,1.0,1.55):s.caixa(0,0,z,1.9,.1,.05,ME)
    estrutura(s,2,2.2)
def clara(s,h,porta=False):
    V_='#7fa088'
    if not porta:s.caixa(0,0,.08,1.98,.13,.6,LISO,V_,faces='yY');s.caixa(0,0,.68,1.98,.13,h-.75,REBOCO,faces='yY');s.caixa(0,0,.66,2,.18,.07,ME)
    s.caixa(0,0,h-.1,2,.2,.1,ME);s.caixa(0,0,0,2,.18,.1,ME) if not porta else None
    for x in(-.96,.96):s.caixa(x,0,0,.09,.2,h,ME)
@peca('parede_clara','Parede de hospital','construcao',2,1,alto=True)
def f(s):clara(s,2.2)
@peca('meia_clara','Meia parede de hospital','construcao',2,1,alto=True)
def f(s):clara(s,1.15)
@peca('meia_parede','Meia parede','construcao',2,1,alto=True)
def f(s):s.caixa(0,0,.1,1.9,.13,.95,REBOCO,faces='yY');estrutura(s,2,1.15)
@peca('mureta','Mureta de madeira','construcao',2,1)
def f(s):
    for i in range(2):s.caixa(0,0,.06+i*.26,1.94,.12,.255,MC,s.r.choice(['#ffffff','#f0dcc8']),faces='yY')
    for x in(-.95,.95):s.caixa(x,0,0,.11,.2,.66,ME)
    s.caixa(0,0,.58,2.02,.24,.09,ME)
@peca('mureta_pedra','Mureta de pedra','construcao',2,1)
def f(s):
    for j in range(2):
        for i in range(4):s.caixa(-.75+i*.5,0,j*.28,.49,.34,.272,BLOCO,s.r.choice(['#ffffff','#dcdad6','#c8cad0']))
    s.caixa(0,0,.56,2.02,.46,.1,BLOCO,'#8a8c98')
@peca('parede_vermelha','Parede vermelha','construcao',2,1,alto=True)
def f(s):
    s.caixa(0,0,.1,1.9,.13,2.0,LISO,'#a83028',faces='yY');estrutura(s,2,2.2);n=26
    for l in(-1,1):s.tubo([((.06+.34*i/n)*math.cos(i/n*TAU*2),l*.06,1.15+(.06+.34*i/n)*math.sin(i/n*TAU*2)) for i in range(n)],[.032]*n,LISO,'#5a1814',5,rim=0)
@peca('porta_dupla','Portão de duas folhas','construcao',4,1,alto=True)
def f(s):
    for l in(-1,1):
        for i in range(4):s.caixa(l*(.2+i*.39),0,.06,.38,.12,2.1,ME,s.r.choice(['#ffffff','#e8d0c0']))
        for z in(.35,1.7):s.caixa(l*.78,0,z,1.5,.17,.1,LISO,'#4a4c54')
        s.cil(l*.2,-.1,1.0,.06,.05,LISO,'#c8a040',10,(LISO,'#c8a040'));s.caixa(l*1.75,0,0,.34,.36,2.5,BLOCO,'#7a7c88');s.caixa(l*1.75,-.19,.4,.2,.02,1.6,LISO,'#a83028',faces='y')
    s.caixa(0,0,2.18,3.3,.26,.18,ME)
@peca('sofa','Sofá','interior',2,1)
def f(s):
    C='#46506e';s.caixa(0,0,.08,1.8,.72,.26,LISO,C);s.caixa(0,.3,.3,1.8,.18,.52,LISO,C,afina=.97)
    for x in(-.44,.44):s.caixa(x,-.06,.33,.84,.56,.12,LISO,'#5a668a',afina=.95)
    for x in(-.93,.93):s.caixa(x,0,.06,.12,.74,.52,ME)
@peca('poltrona','Poltrona','interior',1,1)
def f(s):
    C='#3a4560';s.caixa(0,0,.1,.66,.62,.3,LISO,C);s.caixa(0,.28,.3,.66,.15,.85,LISO,C,afina=.9);s.caixa(0,-.04,.38,.5,.5,.1,LISO,'#4c5a7c',afina=.94)
    for x in(-.34,.34):s.caixa(x,-.02,.1,.12,.58,.5,ME)
@peca('banquinho','Banquinho','interior',1,1,False)
def f(s):
    s.cil(0,0,.42,.21,.08,LISO,'#3c3f4a',12,(LISO,'#4c5060'),base=True);s.cil(0,0,.08,.03,.34,LISO,'#8a8e98',6,(LISO,'#8a8e98'))
    for k in range(4):a=k/4*TAU+.4;s.tubo([(0,0,.1),(.2*math.cos(a),.2*math.sin(a),.02)],[.025,.02],LISO,'#8a8e98',5)
@peca('criado','Criado-mudo com flores','interior',1,1)
def f(s):
    s.caixa(0,0,0,.56,.5,.6,ME,'#ffe0c0')
    for z in(.08,.33):s.caixa(0,-.26,z,.46,.02,.2,MC);s.caixa(0,-.275,z+.08,.1,.02,.03,LISO,'#c8a040')
    s.tubo([(0,0,.6),(0,0,.7),(0,0,.82)],[.07,.1,.06],LISO,'#7fb0c8',9);s.copa((0,0,.95),.17,8,.26,FLOR,('#e090a8','#fff0f4'),'#4a7a4a',.9,(0,0,.8))
@peca('luminaria','Luminária de chão','interior',1,1,luz=[3.5,'#ffcf80'])
def f(s):
    s.caixa(0,0,0,.36,.36,.07,LISO,TINTA);s.caixa(0,0,.1,.27,.27,.56,LISO,'#ffe2a0')
    for f_ in s.P[-6:]:f_['b']=1;f_['ao']=False
    for x in(-.15,.15):
        for y in(-.15,.15):s.caixa(x,y,.05,.045,.045,.68,LISO,TINTA)
    s.caixa(0,0,.7,.38,.38,.06,LISO,TINTA);s.caixa(0,0,.36,.3,.3,.03,LISO,TINTA)
@peca('bancada','Bancada com frascos','interior',3,1)
def f(s):
    s.caixa(0,0,.72,2.7,.78,.08,ME,'#ffe0c0')
    for x in(-1.25,1.25):
        for y in(-.3,.3):s.caixa(x,y,0,.1,.1,.72,ME)
    s.caixa(0,0,.18,2.5,.6,.05,ME)
    for x,c,h in((-1,'#6ac87a',.34),(-.62,'#5aa8d8',.28),(-.2,'#7a6ae0',.22),(.25,'#e06a9a',.38)):s.tubo([(x,.08,.8),(x,.08,.8+h*.6),(x,.08,.8+h*.75),(x,.08,.8+h)],[.13,.12,.05,.055],LISO,c,10,(LISO,'#d8c8a8'))
    s.caixa(.8,-.05,.8,.42,.3,.16,LISO,'#e0cfa0');s.cil(1.12,.1,.8,.07,.2,LISO,'#70747c',9,(LISO,'#50545c'))
@peca('armario','Armário','interior',1,1,alto=True)
def f(s):
    s.caixa(0,0,0,.92,.56,1.7,ME,'#f0d0b0');s.caixa(0,0,1.7,1,.64,.07,ME)
    for x in(-.22,.22):s.caixa(x,-.285,.1,.4,.025,1.5,MC);s.caixa(x*.3,-.31,.85,.03,.03,.16,LISO,'#c8a040')
def rolos(s,w,h,seed=0):
    s.caixa(0,.15,0,w,.05,h,ME,'#a08878');n=max(2,round(w/.6))
    for i in range(n+1):s.caixa(-w/2+w*i/n,0,0,.05,.38,h,ME)
    m=max(2,round(h/.45))
    for j in range(m+1):s.caixa(0,0,j*(h-.04)/m,w,.38,.04,ME)
    for i in range(n):
        for j in range(m):
            for k in range(4):
                if s.r.random()<.82:
                    x=-w/2+w*(i+.5)/n+(k-1.5)*w/n*.22;z=j*(h-.04)/m+.1;s.tubo([(x,-.17,z),(x,.1,z)],[.055,.055],LISO,s.r.choice(['#e8dcc0','#d8c8a0','#8a94b0','#f0e8d8','#a84a40']),7,(LISO,'#c8b890'),True)
@peca('estante_rolos','Estante de pergaminhos','interior',2,1,alto=True,semente=4)
def f(s):rolos(s,1.85,1.9)
@peca('kakemono','Pergaminho de parede','interior',1,1,False)
def f(s):
    s.caixa(0,.02,.75,.74,.015,1.2,LISO,'#8a7a5a',faces='yY');s.caixa(0,0,.85,.6,.02,1.0,LISO,'#f4ead2',faces='yY')
    for z in(.72,1.95):s.tubo([(-.42,0,z),(.42,0,z)],[.03,.03],ME,'#ffffff',7,PT(),True)
    for a,b,r in((0,1.35,.2),):
        q=[(r*math.cos(k/14*TAU),-.016,b+r*math.sin(k/14*TAU)) for k in range(14)];s.poli(q,LISO,[(.5,.5)]*14,'#b03028');q=[(r*.55*math.cos(k/14*TAU),-.02,b+r*.55*math.sin(k/14*TAU)) for k in range(14)];s.poli(q,LISO,[(.5,.5)]*14,'#f4ead2')
@peca('espada','Espada no suporte','interior',2,1)
def f(s):
    for x in(-.55,.55):s.caixa(x,0,0,.1,.4,.07,ME);s.caixa(x,0,0,.08,.1,.75,ME);s.caixa(x,-.07,.5,.07,.12,.05,ME)
    s.tubo([(-.95,-.09,.6),(-.2,-.09,.57),(.55,-.09,.6)],[.035,.035,.035],LISO,'#2a2c3a',7,(LISO,'#c8a040'),True);s.cil(.0,0,0,.001,.001,LISO,TINTA,3);s.tubo([(.57,-.09,.6),(.61,-.09,.6)],[.07,.07],LISO,'#c8a040',8,(LISO,'#c8a040'),True);s.tubo([(.61,-.09,.6),(.95,-.09,.63)],[.035,.035],LISO,'#a83028',7,(LISO,'#c8a040'))
@peca('tambor','Tambor taiko','interior',1,1)
def f(s):
    with s.em(0,0,.58,rx=math.pi/2):
        s.tubo([(0,0,-.3),(0,0,0),(0,0,.3)],[.32,.4,.32],LISO,'#a83028',14,(LISO,'#f0e4c8'),True)
        for z in(-.27,.27):s.tubo([(0,0,z-.02),(0,0,z+.02)],[.345,.345],LISO,'#3a2a20',14)
    for x in(-.3,.3):s.caixa(x,0,0,.09,.6,.4,ME)
@peca('bonsai','Bonsai','interior',1,1)
def f(s):
    s.caixa(0,0,0,.72,.5,.42,ME);s.caixa(0,0,.42,.5,.32,.12,LISO,'#7a4a34',afina=1.12);s.tubo([(0,0,.5),(.1,0,.7),(-.05,0,.9),(.08,0,1.05)],[.07,.055,.045,.03],CASCA,'#ffffff',7)
    for x,y,z,r in((.18,0,.92,.19),(-.22,.02,.96,.2),(.06,0,1.16,.2)):s.copa((x,y,z),r,8,r*1.3,PINHO if False else FOLHA,('#4a7a52','#d8f0c0'),'#24502a',.6)
@peca('estatua','Estátua de pedra','vila',1,1,alto=True)
def f(s):
    C='#e4e4dc';s.caixa(0,0,0,.95,.85,.3,BLOCO,C);s.caixa(0,0,.3,.78,.7,.22,BLOCO,C);s.bola(0,.02,.85,.36,PEDRA,C,3,.04,1,(1,.85,1.05));s.bola(0,-.02,1.42,.24,PEDRA,C,3,.03,1,(1,.95,1.05))
    for x in(-1,1):s.bola(x*.28,-.16,.66,.19,PEDRA,C,2,.03,1,(1,1.2,.8));s.tubo([(x*.3,0,1.05),(x*.26,-.28,.95),(x*.04,-.36,1.1)],[.1,.09,.07],PEDRA,C,8);s.bola(x*.25,0,1.44,.08,PEDRA,C,1,.02)
@peca('carrinho','Carrinho de remédios','interior',1,1)
def f(s):
    for z in(.2,.72):s.caixa(0,0,z,.8,.5,.05,LISO,'#c8d0d4')
    for x in(-.37,.37):
        for y in(-.22,.22):s.tubo([(x,y,.06),(x,y,.9)],[.022,.022],LISO,'#9aa2aa',6);s.bola(x,y,.05,.05,LISO,'#3a3c44',1,.01)
    s.caixa(-.15,0,.77,.26,.3,.1,LISO,'#ffffff');s.cil(.18,.05,.77,.06,.18,LISO,'#6ab08a',8,(LISO,'#e8e0d0'));s.cil(.05,-.1,.77,.05,.13,LISO,'#d88a5a',8,(LISO,'#e8e0d0'))
@peca('pia','Pia','interior',1,1)
def f(s):
    s.caixa(0,0,0,.86,.56,.74,ME,'#ffe0c0');s.caixa(0,0,.74,.94,.64,.14,LISO,'#f4f6f6');s.caixa(0,-.02,.86,.66,.4,.03,LISO,'#a8c8d4');s.tubo([(0,.26,.88),(0,.26,1.12),(0,.06,1.14)],[.03,.03,.025],LISO,'#9aa2aa',7)
    for x in(-.2,.2):s.caixa(x,-.29,.08,.36,.02,.58,MC)
