# Draws the muscles onto the body's skin: which muscle each point belongs to, a soft groove around each one, and a gentle bulge.
# Reads the unwrapped rest position of the skin (uv.npz, made by unwrap.py) and writes muscles.js.
import numpy as np, base64, io, sys
from PIL import Image, ImageDraw
GROUPS=['','chest','back','lower','front','side','rear','biceps','triceps','forearms','core','glutes','quads','hams','calves']
z=np.load(sys.argv[1] if len(sys.argv)>1 else '/tmp/uv.npz'); hit=z['hit']; P=z['pos'][hit].astype('f8'); N=z['nor'][hit].astype('f8'); R=hit.shape[0]
N/=np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
X=np.abs(P[:,0]); Q=np.stack([X,P[:,1],P[:,2]],1); NX=N[:,0]*np.sign(P[:,0]); Yy=P[:,1]; Zz=P[:,2]
piece=np.zeros(len(P),'i2'); names=['']; fib=np.zeros(len(P))
def put(group,mask,f=None):
    names.append(group); m=mask&(piece==0); piece[m]=len(names)-1
    if f is not None: fib[m]=f[m]
def smooth(pts,n=8):      # closed Catmull-Rom curve through the points
    p=np.array(pts,float); o=[]
    for i in range(len(p)):
        a,b,c,d=p[i-1],p[i],p[(i+1)%len(p)],p[(i+2)%len(p)]
        for t in np.linspace(0,1,n,endpoint=False): o.append(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3))
    return o
S=2000
def poly(pts,u=None,v=None,round=True):   # inside a drawn shape; u, v default to the view from the front or the back
    u=X if u is None else u; v=Yy if v is None else v
    a=np.array(smooth(pts) if round else pts); lo=a.min(0)-.01; hi=a.max(0)+.01; k=S/ max(hi-lo); sz=tuple(((hi-lo)*k).astype(int)+2)
    im=Image.new('L',sz,0); ImageDraw.Draw(im).polygon([tuple((q-lo)*k) for q in a],fill=1); im=np.asarray(im)
    i=((u-lo[0])*k).astype(int); j=((v-lo[1])*k).astype(int); ok=(i>=0)&(j>=0)&(i<sz[0])&(j<sz[1]); o=np.zeros(len(u),bool); o[ok]=im[j[ok],i[ok]]>0; return o
def limb(a,b,outer):      # s: metres along the limb, f: degrees around it. 0 front, 90 outside, 180 back, -90 inside
    a,b=np.array(a),np.array(b); L=np.linalg.norm(b-a); d=(b-a)/L; fr=np.array([0,0,1.])-d*d[2]; fr/=np.linalg.norm(fr); o=np.array(outer,float); o-=d*(o@d)+fr*(o@fr); o/=np.linalg.norm(o)
    r=Q-a; s=r@d; return s,np.degrees(np.arctan2(r@o,r@fr)),np.linalg.norm(r-np.outer(s,d),axis=1),L
wrap=lambda f,c: (f-c+180)%360-180
sA,fA,rA,LA=limb([.188,1.40,.021],[.355,1.208,.019],[.7,.7,0]); sF,fF,rF,LF=limb([.355,1.208,.019],[.488,1.082,.207],[.7,.7,0])
sT,fT,rT,LT=limb([.085,.933,.038],[.155,.507,.028],[1,0,0]); sC,fC,rC,LC=limb([.158,.507,.012],[.198,.072,.008],[1,0,0])
bone=z['bone'][hit]; BN=['root','spine05','spine04','spine03','spine02','spine01','neck01','neck02','neck03','head']
for s in 'LR': BN+=[b+'.'+s for b in ['clavicle','shoulder01','upperarm01','upperarm02','lowerarm01','lowerarm02','wrist']+[f'finger{i}-{j}' for i in range(1,6) for j in (1,2,3)]+['upperleg01','upperleg02','lowerleg01','lowerleg02','foot','toes']]
isb=lambda *k: np.isin(bone,[i for i,b in enumerate(BN) if b.split('.')[0] in k])
hand=isb('wrist',*[f'finger{i}-{j}' for i in range(1,6) for j in (1,2,3)]); head=isb('head'); foot=isb('foot','toes')
farm=isb('lowerarm01','lowerarm02')&~hand; beyond=(X-.150)*.7+(1.335-Yy)*.35   # >0: out on the arm, past the armpit
arm=(isb('upperarm01','upperarm02')|((sA>-.06)&(rA<.075)&(X>.150)&(Yy<1.47)))&~farm&~hand
front=N[:,2]>-.12; frontT=(Zz>.0)|(N[:,2]>.15); up=Yy
# ---- shoulder cap: three parts that meet in a point on the outside of the arm ----
capEnd=.150-.0011*np.abs(wrap(fA,88))**1.02; cap=arm&(sA<np.maximum(capEnd,.0))&(sA>-.075)&(X>.140)
fd=wrap(fA,88)
under=(np.abs(fd)>118)
put('side',cap&(np.abs(fd)<35-60*np.maximum(0,sA-.05)),fd*.35)
put('front',cap&(fd<0)&~under,fd*.35); put('rear',cap&(fd>0)&~under,fd*.35)
# ---- upper arm ----
bi=arm&(sA>.045)&(sA<.222)&(np.abs(wrap(fA,-8))<54*np.sqrt(np.clip(1-((sA-.135)/.095)**2,0,1))+6)
put('biceps',bi,fA*.5)
tr=lambda c,w,s0,s1: arm&(sA>s0)&(sA<s1)&(np.abs(wrap(fA,c))<w*np.sqrt(np.clip(1-((sA-(s0+s1)/2)/((s1-s0)/2))**2,0,1))+4)
put('triceps',tr(138,31,.045,.200),fA*.5); put('triceps',tr(203,33,.035,.225),fA*.5)
# ---- forearm ----
fa=farm&(sF>-.01)&(sF<.18); w=np.sqrt(np.clip(1-((sF-.082)/.092)**2,0,1))
put('forearms',fa&(np.abs(wrap(fF,60))<44*w+4),fF*.5); put('forearms',fa&(np.abs(wrap(fF,143))<36*w+3),fF*.5); put('forearms',fa&(np.abs(wrap(fF,-62))<72*w+4),fF*.5)
torso=~arm&~farm&~hand&~head&~foot
# ---- front of the trunk ----
F=torso&frontT
put('chest',(F|(arm&(N[:,2]>.05)))&poly([(.006,1.405),(.006,1.29),(.030,1.262),(.072,1.250),(.115,1.262),(.146,1.297),(.163,1.343),(.156,1.385),(.118,1.416),(.05,1.424)]),np.degrees(np.arctan2(Yy-1.35,.19-X))*1.2)
for i,(y1,y0,xo) in enumerate([(1.243,1.196,.056),(1.189,1.139,.060),(1.132,1.080,.060)]):
    put('core',F&poly([(.004,y1-.004),(.004,y0+.004),(.012,y0),(xo-.012,y0+.002),(xo,y0+.012),(xo,y1-.012),(xo-.012,y1-.002),(.012,y1)],round=False),Yy*0)
put('core',F&poly([(.004,1.073),(.004,.905),(.012,.900),(.040,.965),(.060,1.02),(.061,1.062),(.050,1.073)],round=False),Yy*0)
# side of the waist, with the finger-like upper part under the chest
ob=[(.070,1.232),(.069,1.10),(.072,1.035),(.092,1.018),(.118,1.022),(.150,1.045),(.150,1.12),(.150,1.20),(.120,1.218)]
sideU=X+np.maximum(0,.02-Zz)*.35
for i in range(3): y=1.262-i*.028; put('core',torso&(Zz>.0)&(np.abs(Yy-(y-(X-.105)*.55))<.0115)&(X>.092+i*.004)&(X<.158)&(N[:,2]<.86),None)
put('core',torso&(Zz>-.045)&poly(ob),(Yy*600-X*500)*.35)
# ---- back of the trunk ----
B=torso&(N[:,2]<.25)&(Zz<.045)
put('back',torso&(Zz<.022+.25*np.maximum(0,X-.07))&(N[:,2]<.5)&(poly([(.004,1.515),(.004,1.225),(.012,1.225),(.046,1.31),(.066,1.372),(.118,1.415),(.158,1.438),(.150,1.476),(.095,1.492),(.060,1.512),(.036,1.522)])),(Yy*400+X*300)*.4)
put('back',(B|(arm&(N[:,2]<0)))&poly([(.070,1.360),(.052,1.312),(.100,1.306),(.150,1.312),(.178,1.340),(.150,1.395),(.118,1.405)]),(Yy*300+X*400)*.4)
put('back',B&poly([(.018,1.224),(.050,1.297),(.110,1.296),(.158,1.300),(.170,1.318),(.165,1.255),(.146,1.185),(.115,1.125),(.060,1.075),(.050,1.10),(.040,1.17)]),(Yy*420-X*520)*.4)
put('lower',B&poly([(.004,1.214),(.012,1.214),(.034,1.165),(.044,1.09),(.050,1.063),(.030,1.045),(.012,1.015),(.004,1.01)]),X*900)
# ---- hips and legs ----
leg=torso&(Yy<1.07)
glB=N[:,2]<.35
put('glutes',leg&(Zz<.012)&poly([(.006,1.000),(.006,.872),(.040,.846),(.095,.838),(.150,.852),(.190,.880),(.190,.935),(.165,1.005),(.110,1.046),(.055,1.045),(.022,1.022)]),(Yy*300+X*420)*.4)
q=sT/LT
rf=np.abs(wrap(fT,-2+6*(q-.5)))<21*np.sqrt(np.clip(1-((q-.40)/.44)**2,0,1))+3
put('quads',leg&(q>.0)&(q<.84)&rf,fT*.6)
put('quads',leg&(q>.12+.0014*np.maximum(0,60-fT))&(q<.90)&(np.abs(wrap(fT,56))<43*np.sqrt(np.clip(1-((q-.50)/.43)**2,0,1))+3),fT*.6)
put('quads',leg&(q>.40)&(q<.985)&(np.abs(wrap(fT,-50+20*(q-.75)))<36*np.sqrt(np.clip(1-((q-.72)/.28)**2,0,1))+2),fT*.6)
hm=leg&(q>.12)&(q<.93)&(Zz<.05)
hw=np.sqrt(np.clip(1-((np.maximum(q,.45)-.45)/.46)**2,0,1))
put('hams',hm&(np.abs(wrap(fT,154))<25*hw+2),fT*.6); put('hams',hm&(np.abs(wrap(fT,206))<27*hw+2),fT*.6)
c=sC/LC; sh=~hand&(Yy<.50)&~foot
put('calves',sh&(np.abs(wrap(fC,150))<29*np.sqrt(np.clip(1-((c-.25)/.215)**2,0,1))+2)&(c>.04)&(c<.465),fC*.6)
put('calves',sh&(np.abs(wrap(fC,210))<30*np.sqrt(np.clip(1-((c-.27)/.24)**2,0,1))+2)&(c>.04)&(c<.51),fC*.6)
put('calves',sh&(c>.18)&(c<.72)&((np.abs(wrap(fC,112))<17*np.sqrt(np.clip(1-((c-.44)/.27)**2,0,1)))|(np.abs(wrap(fC,248))<15*np.sqrt(np.clip(1-((c-.46)/.25)**2,0,1)))),fC*.6)
# ---- distance to the edge of each muscle, in metres on the skin ----
I=np.zeros((R,R),'i2'); I[hit]=piece; pos=np.zeros((R,R,3)); pos[hit]=P; big=.05
D=np.full((R,R),big); sh4=[(0,1),(1,0),(0,-1),(-1,0),(1,1),(-1,-1),(1,-1),(-1,1)]; steps={}
for s in sh4:
    q2=np.roll(pos,s,(0,1)); ok=np.roll(hit,s,(0,1))&hit; d=np.where(ok,np.linalg.norm(pos-q2,axis=2),9); d[d>.02]=9; steps[s]=d; e=(np.roll(I,s,(0,1))!=I)&(d<9); D[e]=np.minimum(D[e],d[e]*.5)
for _ in range(34):
    for s in sh4: D=np.minimum(D,np.roll(D,s,(0,1))+steps[s])
D=np.minimum(D,.03); G=np.zeros((R,R),'u1'); ids=np.array([GROUPS.index(n) for n in names],'u1'); G[hit]=ids[piece]
ram=lambda a,b: np.clip((D-a)/(b-a),0,1); smo=lambda t:t*t*(3-2*t)
F2=np.zeros((R,R)); F2[hit]=fib; on=I>0
shade=np.where(on,.66+.34*smo(ram(.0003,.0045)),1.0)+np.where(on,.022*np.sin(F2*1.9)*ram(.001,.006),0)
height=np.where(on,np.sqrt(np.clip(D/.022,0,1)),0)
out=np.stack([G*16,np.clip(shade*200,0,255).astype('u1'),(np.round(height*63)*4).astype('u1')],2); done=hit.copy()
for _ in range(8):       # a margin, so nothing leaks in at the seams
    for s in sh4[:4]:
        m=~done&np.roll(done,s,(0,1)); out[m]=np.roll(out,s,(0,1))[m]; done|=m
out[~done]=(0,200,0); im=Image.fromarray(out[::-1].astype('u1')); b=io.BytesIO(); im.save(b,'PNG',compress_level=9)
open('../js/3d/muscles.js','w').write('// Made by body3d/muscles.py. Red: muscle (number x 16), green: shade, blue: height.\nconst MUSCLES3D={groups:'+repr(GROUPS).replace("'",'"')+',png:"data:image/png;base64,'+base64.b64encode(b.getvalue()).decode()+'"};\n')
print(len(b.getvalue())//1024,'KB',{g:int((G[hit]==i).sum()) for i,g in enumerate(GROUPS)})
