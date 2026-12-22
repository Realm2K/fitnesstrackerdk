# Builds body.js: one body with shorts and shoes, bones and joints, from MakeHuman's CC0 files in src/.
import json, base64, numpy as np
S='src/'
V=[];VT=[];G={};g=None
for l in open(S+'base.obj'):
    p=l.split()
    if not p: continue
    if p[0]=='v': V.append([float(x) for x in p[1:4]])
    elif p[0]=='vt': VT.append([float(x) for x in p[1:3]])
    elif p[0]=='g': g=p[1]
    elif p[0]=='f': G.setdefault(g,[]).append([tuple(int(y)-1 for y in x.split('/')[:2]) for x in p[1:]])
V=np.array(V); VT=np.array(VT)
def target(n,w):
    for l in open(S+n+'.target'):
        if l[0]=='#' or not l.strip(): continue
        p=l.split(); V[int(p[0])]+=w*np.array([float(x) for x in p[1:4]])
target('caucasian-male-young',1); target('universal-male-young-maxmuscle-averageweight',.75)
V*=.1
sk=json.load(open(S+'default.mhskel')); J={k:V[v].mean(0) for k,v in sk['joints'].items()}
floor=V[:13380,1].min(); V[:,1]-=floor
for k in J: J[k]=J[k]-[0,floor,0]
head=lambda b:J[sk['bones'][b]['head']]; tail=lambda b:J[sk['bones'][b]['tail']]

# ---- bones we move; every other MakeHuman bone follows the nearest of these ----
BONES=['root','spine05','spine04','spine03','spine02','spine01','neck01','neck02','neck03','head']
for s in 'LR': BONES+=[b+'.'+s for b in ['clavicle','shoulder01','upperarm01','upperarm02','lowerarm01','lowerarm02','wrist']+[f'finger{i}-{j}' for i in range(1,6) for j in (1,2,3)]+['upperleg01','upperleg02','lowerleg01','lowerleg02','foot','toes']]
BI={b:i for i,b in enumerate(BONES)}
def owner(b):
    while b not in BI:
        if b.startswith('toe'): return BI['toes.'+b[-1]]
        b=sk['bones'][b]['parent']
    return BI[b]
W=np.zeros((len(V),len(BONES)))
for b,l in json.load(open(S+'default_weights.mhw'))['weights'].items():
    o=owner(b)
    for i,w in l: W[i,o]+=w
W/=np.maximum(W.sum(1,keepdims=True),1e-9)

# ---- parts: 0 skin, 1 shorts, 2 shoes ----
class Mesh:
    def __init__(s): s.p=[];s.w=[];s.uv=[];s.k={};s.t=[]
    def add(s,key,p,w,uv):
        if key not in s.k: s.k[key]=len(s.p); s.p.append(p); s.w.append(w); s.uv.append(uv)
        return s.k[key]
def tris(group,push=0):
    N=np.zeros_like(V)
    for f in G[group]:
        a,b,c=[V[x[0]] for x in f[:3]]; n=np.cross(b-a,c-a)
        for x in f: N[x[0]]+=n
    N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
    P=V+N*push; m=Mesh()
    for f in G[group]:
        i=[m.add(x,P[x[0]],W[x[0]],VT[x[1]] if len(x)>1 else [0,0]) for x in f]
        m.t+= [[i[0],i[1],i[2]]]+([[i[0],i[2],i[3]]] if len(i)==4 else [])
    return m
def clip(m,f):
    """keep the part where f(p) >= 0, cutting triangles exactly on the line"""
    o=Mesh(); d=[f(p) for p in m.p]
    def cut(i,j):
        a,b=min(i,j),max(i,j); t=d[a]/(d[a]-d[b]); L=lambda q:np.asarray(q[a])*(1-t)+np.asarray(q[b])*t
        return o.add((a,b),L(m.p),L(m.w),L(m.uv))
    for t in m.t:
        poly=[]
        for k in range(3):
            i,j=t[k],t[(k+1)%3]
            if d[i]>=0: poly.append(o.add((i,),m.p[i],m.w[i],m.uv[i]))
            if (d[i]>=0)!=(d[j]>=0): poly.append(cut(i,j))
        for k in range(1,len(poly)-1): o.t.append([poly[0],poly[k],poly[k+1]])
    return o
arm=lambda p: abs(p[0])>.30 and p[1]<1.2      # hands hang near the hips in the rest pose
WAIST,HEM=1.0,.64
def split(m,test):
    a=Mesh();a.p,a.w,a.uv,a.t=m.p,m.w,m.uv,[t for t in m.t if all(test(m.p[i]) for i in t)]
    b=Mesh();b.p,b.w,b.uv,b.t=m.p,m.w,m.uv,[t for t in m.t if not all(test(m.p[i]) for i in t)]
    return a,b
def merge(a,b):
    n=len(a.p); a.p=list(a.p)+list(b.p); a.w=list(a.w)+list(b.w); a.uv=list(a.uv)+list(b.uv); a.t=a.t+[[x+n for x in t] for t in b.t]; return a
def compact(m):
    used=sorted({i for t in m.t for i in t}); r={v:i for i,v in enumerate(used)}; o=Mesh(); o.p=[np.array(m.p[i]) for i in used]; o.w=[m.w[i] for i in used]; o.uv=[m.uv[i] for i in used]; o.t=[[r[i] for i in t] for t in m.t]; return o
def normals(P,t3,w):
    N=np.zeros_like(P)
    for t in t3:
        n=np.cross(P[t[1]]-P[t[0]],P[t[2]]-P[t[0]])
        for i in t: N[w[i]]+=n
    N=N[w]; return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
def shell(m,push,smooth,keep=lambda p:False):
    """a layer of cloth: the same surface, smoothed and pushed outwards"""
    m=compact(m); P=np.array(m.p); key={}; w=np.array([key.setdefault(tuple(np.round(p,5)),i) for i,p in enumerate(P)]); nb=[set() for _ in P]
    for t in m.t:
        for i in range(3): nb[w[t[i]]]|={w[t[(i+1)%3]],w[t[(i+2)%3]]}
    cnt={}
    for t in m.t:
        for i in range(3): e=tuple(sorted((w[t[i]],w[t[(i+1)%3]]))); cnt[e]=cnt.get(e,0)+1
    edge={i for e,c in cnt.items() if c==1 for i in e}; roots=sorted(set(w))
    for _ in range(smooth):
        Q=P.copy()
        for i in roots:
            n=[j for j in nb[i] if j in edge] if i in edge else list(nb[i])
            if n: Q[i]=P[i]*.5+P[n].mean(0)*.5
        for i in edge: Q[i][1]=P[i][1]
        P=Q
    if smooth>5:
        Wm=np.array(m.w); W0=Wm.copy()
        for _ in range(12):
            Wm=np.array([Wm[i]*.4+Wm[list(nb[i])].mean(0)*.6 if nb[i] else Wm[i] for i in range(len(Wm))])
        k=np.clip((.93-P[:,1:2])/.06,0,1)*np.clip((P[:,1:2]-HEM)/.03,0,1); m.w=list((Wm*k+W0*(1-k))[w])
    P=P[w]; O=np.array(m.p); N=normals(P,m.t,w); NO=normals(O,m.t,w); d=np.array([push(p) if callable(push) else push for p in P]); Q=P+N*d[:,None]
    m.p=list(Q+NO*np.maximum(0,d*.8-((Q-O)*NO).sum(1))[:,None]); return m   # never closer to the skin than 80% of the thickness
skin=tris('body'); arms,rest=split(skin,arm)
# hair line: across the forehead with rounded temples, in front of the ear, down to the neck
EAR=(1.632,.040)
def hairy(p):
    if p[1]<1.5: return -1
    front=max(0,p[2]-.03); y=1.622+.52*front-.9*max(0,.02-p[2])+4*max(0,abs(p[0])-.035)*front*4
    h=p[1]-y
    if abs(p[0])>.05: h=min(h,(((p[1]-EAR[0])/.040)**2+((p[2]-EAR[1])/.026)**2-1)*.03)
    return h
top=clip(rest,lambda p:p[1]-(WAIST-.065)); legs=clip(clip(rest,lambda p:(HEM+.08)-p[1]),lambda p:p[1]-.05)
def tuck(m,f):
    """skin that disappears under cloth steps back a little, so it never shows through"""
    m=compact(m); key={}; w=np.array([key.setdefault(tuple(np.round(p,5)),i) for i,p in enumerate(m.p)]); N=normals(np.array(m.p),m.t,w); m.p=[p-n*f(p) for p,n in zip(m.p,N)]; return m
ramp=lambda y,a,b: min(1,max(0,(y-a)/(b-a)))
top=tuck(top,lambda p:.011*ramp(p[1],WAIST+.004,WAIST-.02)+.012*ramp(p[1],WAIST-.02,WAIST-.05) if p[1]<1.05 else 0); legs=tuck(legs,lambda p:max(.006*ramp(p[1],HEM,HEM+.04),.003*ramp(p[1],.066,.052)))
body=merge(merge(arms,top),legs)
hair=shell(clip(split(rest,lambda p:p[1]>1.5)[0],hairy),.004,0)
eyes=merge(tris('helper-l-eye'),tris('helper-r-eye'))
shorts=shell(clip(clip(rest,lambda p:WAIST-p[1]),lambda p:p[1]-HEM),lambda p:.007+.006*min(1,max(0,(.86-p[1])/.2)),14)
# shoes: drawn from the outline of the foot, heel to toe
def shoe(s):
    m=1 if s=='L' else -1; a=J[sk['bones']['foot.'+s]['head']]; d=tail('foot.'+s)-a; d[1]=0; d/=np.linalg.norm(d); sd=np.array([d[2],0,-d[0]])*m
    U=[0,.03,.06,.1,.14,.18,.21,.235,.255,.275]; med=[.031,.031,.036,.038,.045,.051,.051,.047,.040,.034]; lat=[.033,.033,.042,.048,.054,.055,.051,.044,.034,.024]; top=[.080,.089,.093,.100,.090,.072,.060,.051,.044,.036]
    n=30; us=[.275*(1-np.cos(np.pi*k/(n-1)))/2 for k in range(n)]
    sm=lambda tab,u: np.mean([np.interp(u+x,U,tab) for x in (-.012,-.006,0,.006,.012)])
    end=lambda u: np.sqrt(max(0,1-max(0,1-u/.032)**2))*np.sqrt(max(0,1-max(0,1-(.275-u)/.06)**2.2))
    def grid(rows,ring,flip):
        o=Mesh(); R0=len(ring(us[0]))
        for u in rows:
            k=min(1,max(0,(u-.172)/.042)); w=np.zeros(len(BONES)); w[BI['foot.'+s]]=1-k; w[BI['toes.'+s]]=k
            for x,y in ring(u): p=a+d*(u-.068)+sd*x; o.p.append(np.array([p[0],y,p[2]])); o.w.append(w); o.uv.append(np.zeros(2))
        for i in range(len(rows)-1):
            for j in range(R0-1):
                A,B,C,D=i*R0+j,i*R0+j+1,(i+1)*R0+j+1,(i+1)*R0+j; q=[[A,B,C],[A,C,D]]; o.t+=[t if (m>0)!=flip else t[::-1] for t in q]
        return o
    def upper(u):
        e=end(u); r=[]
        for k in range(17):
            t=np.pi*k/16; c,q=np.cos(t),max(0,np.sin(t)); r.append((sm(lat if c>0 else med,u)*e*np.sign(c)*abs(c)**.8,.016+(sm(top,u)-.016)*(.55+.45*e)*q**.75))
        return r
    def under(u):
        e=end(u); l,r=sm(lat,u)*e*1.03+.0025*min(1,e*4),-(sm(med,u)*e*1.03+.0025*min(1,e*4)); lift=.010*max(0,(u-.2)/.075)**2
        return [(r*.97,.025+lift*.4),(r,.021+lift*.5),(r,.006+lift),(r*.93,lift),(0,lift),(l*.93,lift),(l,.006+lift),(l,.021+lift*.5),(l*.97,.025+lift*.4)]
    return grid(us,upper,False),grid(us,under,False)
L,Rr=shoe('L'),shoe('R'); shoes=merge(L[0],Rr[0]); sole=merge(L[1],Rr[1])
P=[];Wt=[];UV=[];T=[];part=[]
for k,m in enumerate([body,shorts,shoes,eyes,hair,sole]):
    n=len(P); used=sorted({i for t in m.t for i in t}); r={v:n+i for i,v in enumerate(used)}
    P+=[m.p[i] for i in used]; Wt+=[m.w[i] for i in used]; UV+=[m.uv[i] for i in used]; part+=[k]*len(used); T+=[[r[i] for i in t] for t in m.t]
P=np.array(P);Wt=np.array(Wt);UV=np.array(UV);T=np.array(T)
si=np.argsort(-Wt,1)[:,:4]; sw=np.take_along_axis(Wt,si,1); sw/=sw.sum(1,keepdims=True); q=np.round(sw*255).astype(int); q[:,0]+=255-q.sum(1)
# normals come from the welded surface, so texture seams stay invisible
key={}; weld=[key.setdefault((part[i],)+tuple(np.round(p,5)),i) for i,p in enumerate(P)]; N=np.zeros_like(P)
for t in T:
    a,b,c=P[t]; n=np.cross(b-a,c-a)
    for i in t: N[weld[i]]+=n
N=N[weld]; N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
ball=lambda f: (lambda a,b: a+(b-a)*np.array([1,0,1])/np.linalg.norm((b-a)[[0,2]])*.125-[0,a[1]-.02,0])(head(f),tail(f))   # where the shoe bends
b64=lambda a:base64.b64encode(a.tobytes()).decode()
rnd=lambda v:[round(float(x),4) for x in v]
joints={b:rnd(ball('foot'+b[-2:]) if b.startswith('toes') else head(b)) for b in BONES}
extra={'headTop':rnd(tail('head')),'knuckle.L':rnd(head('finger3-1.L')),'knuckle.R':rnd(head('finger3-1.R')),'index.L':rnd(head('finger2-1.L')),'pinky.L':rnd(head('finger5-1.L')),'index.R':rnd(head('finger2-1.R')),'pinky.R':rnd(head('finger5-1.R'))}
for s in 'LR':
    for f in range(1,6): extra[f'tip{f}.{s}']=rnd(tail(f'finger{f}-3.{s}'))
out={'n':len(P),'bones':BONES,'joints':joints,'extra':extra,'pos':b64(np.round(P*10000).astype('<i2')),'nor':b64(np.round(N*127).astype('i1')),'uv':b64(np.round(np.clip(UV,0,1)*65535).astype('<u2')),'idx':b64(T.astype('<u2')),'si':b64(si.astype('u1')),'sw':b64(q.astype('u1')),'part':b64(np.array(part,'u1'))}
if __name__=='__main__':
    js='// Made by body3d/build.py from the MakeHuman base mesh (CC0, makehumancommunity.org). Do not edit by hand.\nconst BODY='+json.dumps(out,separators=(',',':'))+";\nif(typeof module!=='undefined')module.exports=BODY;\n"
    open('../js/3d/body.js','w').write(js); print(len(P),'points',len(T),'triangles',len(js)//1024,'KB')
