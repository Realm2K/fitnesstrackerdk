# Unwraps the resting body: for every point of the skin picture, where it sits on the body. Used by muscles.py.
src=open('build.py').read()
exec(src.split("P=[];Wt=[];UV=[];T=[];part=[]")[0])
R=2048
pos=np.zeros((R,R,3),'f4');nor=np.zeros((R,R,3),'f4');hit=np.zeros((R,R),bool);bone=np.zeros((R,R),'i2')
def paint(m,back=0):
    P=np.array(m.p);U=np.array(m.uv);T=np.array(m.t);key={}; w=np.array([key.setdefault(tuple(np.round(p,5)),i) for i,p in enumerate(P)]); N=normals(P,m.t,w); P=P-N*back; dom=np.array(m.w).argmax(1)
    for t in T:
        uv=U[t]*R; x0,y0=np.floor(uv.min(0)-1.5).astype(int); x1,y1=np.ceil(uv.max(0)+1.5).astype(int)
        x0,y0=max(x0,0),max(y0,0);x1,y1=min(x1,R-1),min(y1,R-1)
        X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        a,b,c=uv; d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1])
        if abs(d)<1e-9: continue
        l1=((b[1]-c[1])*(X-c[0])+(c[0]-b[0])*(Y-c[1]))/d; l2=((c[1]-a[1])*(X-c[0])+(a[0]-c[0])*(Y-c[1]))/d; l3=1-l1-l2
        ins=(l1>=-1e-6)&(l2>=-1e-6)&(l3>=-1e-6)
        ins2=ins
        if not ins2.any(): continue
        yy,xx=(Y[ins2]-.5).astype(int),(X[ins2]-.5).astype(int); L=np.stack([l1[ins2],l2[ins2],l3[ins2]],1)
        pos[yy,xx]=L@P[t]; nor[yy,xx]=L@N[t]; hit[yy,xx]=True; bone[yy,xx]=dom[t[0]]
paint(tris('body')); paint(shorts,.010)      # the shorts are drawn on where they hang
np.savez('/tmp/uv.npz',pos=pos,nor=nor,hit=hit,bone=bone)
