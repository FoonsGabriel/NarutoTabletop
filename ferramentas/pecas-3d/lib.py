import bpy, bmesh, math, random, json, os
from mathutils import Vector as V, Matrix, Euler, noise
from mathutils.bvhtree import BVHTree
MC,ME,CASCA,TOPO,PEDRA,BLOCO,TELHA,REBOCO,FOLHA,PINHO,FLOR,MATO,SHOJI,ALVO,LISO,PALHA=range(16)
TAU=math.tau
def lin(h):
    c=[int(h[i:i+2],16)/255 for i in(1,3,5)];return [(v/12.92 if v<=.04045 else((v+.055)/1.055)**2.4) for v in c]
class Peca:
    """Junta polígonos: cada canto tem posição, uv no atlas, normal, cor e distância até as bordas (traço de tinta)."""
    def __init__(s,semente=1): s.P=[];s.r=random.Random(semente);s.M=[Matrix()]
    def em(s,x=0,y=0,z=0,rx=0,ry=0,rz=0,e=1): s.M.append(s.M[-1]@Matrix.Translation((x,y,z))@Euler((rx,ry,rz)).to_matrix().to_4x4()@Matrix.Scale(e,4));return s
    def __enter__(s):return s
    def __exit__(s,*a):s.M.pop()
    def uv(s,q,u,v):
        m=.016;u=m+(1-2*m)*min(1,max(0,u));v=m+(1-2*m)*min(1,max(0,v));return((q%4+u)/4,1-(q//4+v)/4)
    def poli(s,pts,q,uvs,cor='#ffffff',normais=None,tinta=None,rim=0,ao=True,brilho=0):
        """tinta: [(a,b,c,d)] distâncias às bordas; None = calcula para quadriláteros."""
        M=s.M[-1];p=[M@V(x) for x in pts];R=M.to_3x3().normalized()
        n=None if normais is None else [(R@V(x)).normalized() for x in normais]
        if tinta is None:
            k=len(p)
            if k==4:
                w=((p[1]-p[0]).length+(p[2]-p[3]).length)/2;h=((p[3]-p[0]).length+(p[2]-p[1]).length)/2
                tinta=[(0,w,0,h),(w,0,0,h),(w,0,h,0),(0,w,h,0)]
            elif k==3:
                def dist(a,b,c):return (b-a).cross(c-a).length/max(1e-6,(c-b).length)
                tinta=[(dist(p[0],p[1],p[2]),0,0,9),(0,dist(p[1],p[2],p[0]),0,9),(0,0,dist(p[2],p[0],p[1]),9)]
            else: tinta=[(9,9,9,9)]*k
        elif tinta is False: tinta=[(9,9,9,9)]*len(p)
        c=lin(cor) if isinstance(cor,str) else cor
        s.P.append(dict(p=p,uv=[s.uv(q,*u) for u in uvs],n=n,c=c,t=tinta,rim=rim,ao=ao,folha=q in(FOLHA,PINHO,FLOR,MATO),b=brilho))
    def caixa(s,x,y,z,sx,sy,sz,q=MC,cor='#ffffff',rx=0,ry=0,rz=0,ponta=None,faces='xXyYzZ',esc=.45,afina=1,inteira=False):
        """Caixa com base em z (centro em x,y). O veio segue o lado mais comprido."""
        with s.em(x,y,z,rx,ry,rz):
            a,b=sx/2,sy/2;t=afina
            C=lambda i,j,k:((-a,a)[i]*(t if k else 1),(-b,b)[j]*(t if k else 1),(0,sz)[k])
            F={'x':[(0,1,0),(0,0,0),(0,0,1),(0,1,1)],'X':[(1,0,0),(1,1,0),(1,1,1),(1,0,1)],'y':[(0,0,0),(1,0,0),(1,0,1),(0,0,1)],'Y':[(1,1,0),(0,1,0),(0,1,1),(1,1,1)],'z':[(0,1,0),(1,1,0),(1,0,0),(0,0,0)],'Z':[(0,0,1),(1,0,1),(1,1,1),(0,1,1)]}
            D={'x':(sy,sz),'X':(sy,sz),'y':(sx,sz),'Y':(sx,sz),'z':(sx,sy),'Z':(sx,sy)};maior=max(sx,sy,sz)
            for f in faces:
                w,h=D[f];qq,cc=q,cor
                if ponta and max(w,h)<maior*.6:qq,cc=ponta
                if inteira:uv=[(0,1),(1,1),(1,0),(0,0)]
                else:
                    gira=h>w;L,A=(h,w) if gira else (w,h);us,vs=min(1,L*esc),min(1,A*esc);u0,v0=s.r.random()*(1-us),s.r.random()*(1-vs)
                    uv=[(u0,v0+vs),(u0+us,v0+vs),(u0+us,v0),(u0,v0)]
                    if gira:uv=[(u0,v0),(u0,v0+vs),(u0+us,v0+vs),(u0+us,v0)]
                s.poli([C(*i) for i in F[f]],qq,uv,cc)
    def tubo(s,pts,raios,q=CASCA,cor='#ffffff',n=8,topo=None,base=False,rim=1,vol=1,ve=.5):
        """Tubo que segue pontos; topo = (quadro, cor)."""
        pts=[V(p) for p in pts];an=[];ant=None
        for i,p in enumerate(pts):
            d=(pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]).normalized();u=(ant-d*ant.dot(d)).normalized() if ant else d.orthogonal().normalized();ant=u;w=d.cross(u)
            an.append([(u*math.cos(k/n*TAU)+w*math.sin(k/n*TAU)) for k in range(n)])
        comp=[0]
        for a,b in zip(pts,pts[1:]):comp.append(comp[-1]+(b-a).length)
        vt=max(1,comp[-1]*ve)
        for i in range(len(pts)-1):
            for k in range(n):
                j=(k+1)%n;A=[pts[i]+an[i][k]*raios[i],pts[i]+an[i][j]*raios[i],pts[i+1]+an[i+1][j]*raios[i+1],pts[i+1]+an[i+1][k]*raios[i+1]]
                v0,v1=comp[i]*ve/vt,comp[i+1]*ve/vt;e0=0 if i==0 and base else 9;e1=0 if i==len(pts)-2 and topo else 9;h=comp[i+1]-comp[i]
                s.poli(A,q,[(k/n*vol,v0),((k+1)/n*vol,v0),((k+1)/n*vol,v1),(k/n*vol,v1)],cor,[an[i][k],an[i][j],an[i+1][j],an[i+1][k]],[(9,9,e0,e1+h),(9,9,e0,e1+h),(9,9,e0+h,e1),(9,9,e0+h,e1)],rim)
        for fim,qc in((True,topo),(False,(topo or (q,cor)) if base else None)):
            if not qc:continue
            i=-1 if fim else 0;L=[pts[i]+an[i][k]*raios[i] for k in range(n)];U=[(.5+.46*math.cos(k/n*TAU),.5+.46*math.sin(k/n*TAU)) for k in range(n)]
            if not fim:L=L[::-1]
            d=(pts[-1]-pts[-2]) if fim else (pts[0]-pts[1]);ce=sum(L,V())/n
            for k in range(n):s.poli([ce,L[k],L[(k+1)%n]],qc[0],[(.5,.5),U[k],U[(k+1)%n]],qc[1],[d]*3,[(raios[i],9,9,9),(0,9,9,9),(0,9,9,9)])
    def cil(s,x,y,z,r,h,q=CASCA,cor='#ffffff',n=12,topo=(TOPO,'#ffffff'),r2=None,**k):s.tubo([(x,y,z),(x,y,z+h)],[r,r if r2 is None else r2],q,cor,n,topo,**k)
    def bola(s,x,y,z,r,q=PEDRA,cor='#ffffff',sub=2,am=.18,freq=1.1,ach=(1,1,1),corte=0,rim=1,suave=True,chao=False):
        """Pedra ou massa arredondada com ruído; corte = lascas planas."""
        bm=bmesh.new();bmesh.ops.create_icosphere(bm,subdivisions=sub,radius=1);o=V((s.r.random()*50,s.r.random()*50,s.r.random()*50))
        planos=[(V((s.r.gauss(0,1),s.r.gauss(0,1),s.r.gauss(.3,1))).normalized(),s.r.uniform(.68,.9)) for _ in range(corte)]
        for v in bm.verts:
            c=v.co.copy();c*=1+am*noise.noise(c*freq+o)*2
            for n,d in planos:
                e=c.dot(n)-d
                if e>0:c-=n*e
            v.co=V((c.x*ach[0],c.y*ach[1],c.z*ach[2]))*r
            if chao and v.co.z+z<0:v.co.z=-z
        bm.normal_update()
        for f in bm.faces:
            if chao and all(v.co.z+z<.001 for v in f.verts):continue
            p=[v.co+V((x,y,z)) for v in f.verts];n=f.normal;i=max(range(3),key=lambda i:abs(n[i]));a,b=[(1,2),(0,2),(0,1)][i];k=2.3*r*max(ach)
            def nv(v):
                if not suave:return n
                m=sum((g.normal for g in v.link_faces if g.normal.dot(n)>.75),V());return m.normalized() if m.length else n
            s.poli(p,q,[((c.co[a])/k+.5,.5-(c.co[b])/k) for c in f.verts],cor,[nv(v) for v in f.verts],False,rim)
        bm.free()
    def carta(s,c,tam,nor,giro=0,q=FOLHA,cor='#ffffff',n=None,asp=1,pe=False):
        """Quadrado com cacho de folhas virado para `nor`; n = normal da luz."""
        c=V(c);f=V(nor).normalized();u=V((0,0,1)).cross(f)
        u=u.normalized() if u.length>.05 else V((1,0,0));w=f.cross(u);ca,sa=math.cos(giro),math.sin(giro);u,w=u*ca+w*sa,w*ca-u*sa;a,b=u*tam*asp/2,w*tam/2
        if pe:c=c+b
        s.poli([c-a-b,c+a-b,c+a+b,c-a+b],q,[(0,1),(1,1),(1,0),(0,0)],cor,[n or f]*4,False)
    def copa(s,c,r,k,tam,q=FOLHA,cores=('#5f8f58','#ffffff'),miolo='#2c5a30',ach=.8,centro=None):
        """Bola de folhas: miolo escuro + cachos virados para fora."""
        c=V(c);o=V(centro) if centro else c
        if miolo:s.bola(*c,r*.74,LISO,miolo,1,.12,ach=(1,1,ach),rim=0)
        c0,c1=lin(cores[0]),lin(cores[1])
        for i in range(k):
            z=1-2*(i+.5)/k;t=i*2.39996+s.r.uniform(-.3,.3);h=math.sqrt(1-z*z);d=V((h*math.cos(t),h*math.sin(t),z));p=c+V((d.x,d.y,d.z*ach))*r*s.r.uniform(.72,.95)
            n=((p-o).normalized()+d*.4+V((0,0,.35))).normalized();l=min(1,max(0,.5+.5*n.z+s.r.uniform(-.12,.12)));v=(d+V((s.r.uniform(-.35,.35),s.r.uniform(-.35,.35),.25)))
            s.carta(p,tam*s.r.uniform(.85,1.2),v,s.r.uniform(-.6,.6),q,[a+(b-a)*l for a,b in zip(c0,c1)],n)
    def telhado(s,w,d,z,alt,cor='#c0563a',beiral=.3,curva=.1,esp=.09,cume='#5a4034',frontao=(REBOCO,'#ffffff'),y=0,x=0):
        """Duas águas (cumeeira ao longo de x), beiral levantado nas pontas."""
        W,D=w/2+beiral,d/2+beiral;nu=max(1,round(2*W/.95));nv=max(1,round(math.hypot(D,alt)/.85))
        inc=alt/(d/2)
        def P(u,v,l):
            yy=D*v;zz=z+alt-inc*yy*(1-.22*v*(1-v)*2)+curva*(abs(2*u-1)**3)*(.3+.7*v);return(x+(2*u-1)*W,y+l*yy,zz)
        for l in(-1,1):
            for i in range(nu):
                for j in range(nv):
                    a,b,c,e=i/nu,(i+1)/nu,j/nv,(j+1)/nv;p=[P(a,e,l),P(b,e,l),P(b,c,l),P(a,c,l)]
                    if l>0:p=[p[1],p[0],p[3],p[2]]
                    s.poli(p,TELHA,[(0,1),(1,1),(1,0),(0,0)],cor,None,False)
                # testeira e forro
                a,b=i/nu,(i+1)/nu;q0,q1=V(P(a,1,l)),V(P(b,1,l));t=V((0,0,esp));f=[q0-t,q1-t,q1,q0]
                s.poli(f if l<0 else f[::-1],ME,[(0,.3),(1,.3),(1,0),(0,0)],'#d8b090')
                f=[V(P(a,0,l))-t,V(P(b,0,l))-t,q1-t,q0-t];s.poli(f if l<0 else f[::-1],ME,[(0,0),(1,0),(1,1),(0,1)],'#9a8070')
            for u in(0,1):
                for j in range(nv):
                    a,b=V(P(u,j/nv,l)),V(P(u,(j+1)/nv,l));t=V((0,0,esp));f=[b-t,a-t,a,b]
                    s.poli(f if (l<0)!=(u==1) else f[::-1],ME,[(0,.2),(1,.2),(1,0),(0,0)],'#e8c8a8')
        if frontao:
            for l in(-1,1):
                X=x+l*(w/2-.02);p=[(X,y-d/2,z-.02),(X,y+d/2,z-.02),(X,y,z+alt-.05)];s.poli(p if l>0 else p[::-1],frontao[0],[(0,1),(1,1),(.5,0)],frontao[1])
        c=V(P(.5,0,1));s.caixa(x,y,c.z-.03,2*W+.06,.16,.15,ME,cume)
        for l in(-1,1):s.caixa(x+l*(W),y,P(1,0,1)[2]-.03,.12,.24,.27,ME,cume,afina=.7)
    def cores_ao(s,chao=True):
        T=[];
        for f in s.P:
            if f['folha']:continue
            b=len(T)
            T.append(f['p'])
        vs=[];fs=[]
        for p in T:fs.append(tuple(range(len(vs),len(vs)+len(p))));vs+=p
        if chao:fs.append(tuple(range(len(vs),len(vs)+4)));vs+=[V((-20,-20,-.002)),V((20,-20,-.002)),V((20,20,-.002)),V((-20,20,-.002))]
        return BVHTree.FromPolygons(vs,fs) if fs else None
    def malha(s,nome):
        arv=s.cores_ao();dirs=[]
        for i in range(20):
            z=(i+.5)/20;t=i*2.39996;h=math.sqrt(1-z*z);dirs.append(V((h*math.cos(t),h*math.sin(t),z)))
        mem={}
        def ao(p,n):
            k=(round(p.x,3),round(p.y,3),round(p.z,3),round(n.x,1),round(n.y,1),round(n.z,1))
            if k in mem:return mem[k]
            R=V((0,0,1)).rotation_difference(n).to_matrix();m=0
            for d in dirs:
                h=arv.ray_cast(p+n*.012,R@d,1.1);m+=0 if h[0] is None else 1-h[3]/1.1
            mem[k]=v=max(.38,1-.85*m/len(dirs));return v
        me=bpy.data.meshes.new(nome);vs=[];fs=[]
        for f in s.P:fs.append(tuple(range(len(vs),len(vs)+len(f['p']))));vs+=f['p']
        me.from_pydata(vs,[],fs);me.update()
        u0,u1,u2=[me.uv_layers.new(name=n) for n in('UV','T1','T2')];co=me.color_attributes.new('Cor','FLOAT_COLOR','CORNER');nl=[];mats=[]
        for m in('atlas','folha'):me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
        for pol,f in zip(me.polygons,s.P):
            pol.material_index=int(f['folha']);pol.use_smooth=True
            for k,li in enumerate(pol.loop_indices):
                n=f['n'][k] if f['n'] else pol.normal.copy();nl.append(n);p=f['p'][k];meio=sum(f['p'],V())/len(f['p'])
                if f['folha']:a=.62+.38*min(1,max(0,p.z/max(.3,s.alto)))if s.alto>1 else .8+.2*min(1,p.z/max(.1,s.alto))
                else:a=ao(p.lerp(meio,.06),n if n.dot(pol.normal)>0 else pol.normal)
                if f['b']:a=1
                u0.data[li].uv=f['uv'][k];t=f['t'][k];u1.data[li].uv=(t[0],t[1]);u2.data[li].uv=(t[2],t[3]);c=f['c'];co.data[li].color=(c[0]*a,c[1]*a,c[2]*a,1 if f['rim'] else (.5 if f['b'] else 0))
        me.normals_split_custom_set(nl);return me
    @property
    def alto(s):
        if not hasattr(s,'_h'):s._h=max(p.z for f in s.P for p in f['p'])
        return s._h
