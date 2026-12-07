"""
1915 年沪杭 / 江墅铁路杭州段中线（2026-12-06，railway 分支）。用户认可的路线（docs/research/铁路.md）：
艮山门站 → 城东贴沙河外侧往南（今天笕杭线线位）→ 清泰门北约 170 米斜跨贴沙河、斜穿城墙豁口进城 → 城里贴城墙里侧（城站正线 = 城站局部 z −14.2 那股）
→ 望江门西南约 280 米穿墙出城 → 今天沪昆绕行线线位 → 南星桥站。
- 拐角圆弧半径 300 米；两个小车站（艮山门、南星桥）、城站前后各一段直线。
- 城里那段：城墙中线往里 18 米（东南墙偏移），城站那段是城站的正线。
输出 data/geo/railway-1915.json：path（每 2 米一点）、stations。
"""
import json,math
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
b=json.load(open(ROOT/'data/geo/railway-1915-osm.json'))
city=json.load(open(ROOT/'data/geo/city-1915.json'))
R=300
def norm(v): l=math.hypot(*v); return (v[0]/l,v[1]/l)
def rdp(pts,eps):
    if len(pts)<3: return list(pts)
    a,c=pts[0],pts[-1]; dx,dz=c[0]-a[0],c[1]-a[1]; L=math.hypot(dx,dz) or 1
    dm,im=0,0
    for i,p in enumerate(pts[1:-1],1):
        dd=abs((p[0]-a[0])*dz-(p[1]-a[1])*dx)/L
        if dd>dm: dm,im=dd,i
    if dm>eps: return rdp(pts[:im+1],eps)[:-1]+rdp(pts[im:],eps)
    return [a,c]
def fillet(pts,R,step=2.0):
    out=[pts[0]]
    for i in range(1,len(pts)-1):
        a,bq,c=pts[i-1],pts[i],pts[i+1]
        u=norm((bq[0]-a[0],bq[1]-a[1])); v=norm((c[0]-bq[0],c[1]-bq[1]))
        th=math.acos(max(-1,min(1,u[0]*v[0]+u[1]*v[1])))
        if th<1e-4: out.append(bq); continue
        T=R*math.tan(th/2); s=1 if u[0]*v[1]-u[1]*v[0]>0 else -1
        l1=math.hypot(bq[0]-a[0],bq[1]-a[1]); l2=math.hypot(c[0]-bq[0],c[1]-bq[1])
        assert T<=l1*0.999+ (0 if i>1 else 0) and T<=l2, ('fillet too big',i,bq,T,l1,l2)
        p0=(bq[0]-u[0]*T,bq[1]-u[1]*T); n=(-u[1]*s,u[0]*s); Cc=(p0[0]+n[0]*R,p0[1]+n[1]*R)
        a0=math.atan2(p0[1]-Cc[1],p0[0]-Cc[0]); N=max(2,math.ceil(R*th/step))
        for k in range(N+1):
            ang=a0+s*th*k/N; out.append((Cc[0]+R*math.cos(ang),Cc[1]+R*math.sin(ang)))
    out.append(pts[-1]); return out
def resample(p,step=2.0):
    S=[0]
    for a,c in zip(p,p[1:]): S.append(S[-1]+math.hypot(c[0]-a[0],c[1]-a[1]))
    L=S[-1]; n=int(L/step); out=[]; j=0
    for k in range(n+1):
        s=L*k/n
        while j<len(p)-2 and S[j+1]<s: j+=1
        t=(s-S[j])/((S[j+1]-S[j]) or 1); out.append((p[j][0]+(p[j+1][0]-p[j][0])*t,p[j][1]+(p[j+1][1]-p[j][1])*t))
    return out
# --- station 城站 track1 line
O=(3116.4,1529.6); A=(3183.5,1444.6); Bw=(3074.1,1784.9); U=norm((Bw[0]-A[0],Bw[1]-A[1])); N=(-U[1],U[0])
T1=lambda lx:(O[0]+U[0]*lx+N[0]*-14.2, O[1]+U[1]*lx+N[1]*-14.2)
# --- north
north=b['north']
# 艮山门站 straight: center (3102,-2790) heading south
GS_C=(3102.0,-2790.0); GS_DIR=(0.0,1.0)
P_start=(GS_C[0],GS_C[1]-230); P_gs2=(GS_C[0],GS_C[1]+230)
nseg=[p for p in north if p[1]>-2400 and p[1]<700]
nseg=rdp(nseg,4.0)
P0=(3512,689); dirn=norm((-0.18,0.98))
C1=(P0[0]+dirn[0]*220,P0[1]+dirn[1]*220); C2=T1(-460)
# --- south: wall offset inside 18 m
se=[w for w in city['wall'] if w['name'].startswith('东南墙')][0]['pts']
def offset(pts,off):
    out=[]
    for i,p in enumerate(pts):
        a=pts[max(0,i-1)];c=pts[min(len(pts)-1,i+1)]
        if 0<i<len(pts)-1:
            u=norm((p[0]-a[0],p[1]-a[1])); v=norm((c[0]-p[0],c[1]-p[1])); t=norm((u[0]+v[0],u[1]+v[1])); k=1/max(0.3,t[0]*v[0]+t[1]*v[1])
        else:
            t=norm((c[0]-a[0],c[1]-a[1])); k=1
        nl=(-t[1]*k,t[0]*k); out.append((p[0]+nl[0]*off,p[1]+nl[1]*off))
    return out
# which side inside? city centre (2000,1500)
o1=offset(se,18); 
if math.hypot(o1[5][0]-2000,o1[5][1]-1500)>math.hypot(se[5][0]-2000,se[5][1]-1500): o1=offset(se,-18)
inner=[p for p in o1 if 1830<p[1]<2470]  # after station, to 望江门
south=b['south']; S0=south[0]; sdir=norm((south[3][0]-south[0][0],south[3][1]-south[0][1]))
# corner: intersect inner last direction line with OSM south line extended backward
def inter(p,d,q,e):
    den=d[0]*e[1]-d[1]*e[0]; t=((q[0]-p[0])*e[1]-(q[1]-p[1])*e[0])/den; return (p[0]+d[0]*t,p[1]+d[1]*t)
din=norm((inner[-1][0]-inner[-2][0],inner[-1][1]-inner[-2][1]))
Cx=inter(inner[-1],din,S0,sdir)
ssegs=rdp(south,4.0)
# 南星桥 station straight: center on south near (2000,4450)
import bisect
def at_s(pts,s):
    acc=0
    for a,c in zip(pts,pts[1:]):
        L=math.hypot(c[0]-a[0],c[1]-a[1])
        if acc+L>=s: t=(s-acc)/L; return (a[0]+(c[0]-a[0])*t,a[1]+(c[1]-a[1])*t)
        acc+=L
sres=resample(south,2)
# find index nearest (2000,4450)
ic=min(range(len(sres)),key=lambda i:math.hypot(sres[i][0]-1990,sres[i][1]-4460))
NX_C=sres[ic]; NX_a=sres[ic-115]; NX_b=sres[ic+115]; NX_dir=norm((NX_b[0]-NX_a[0],NX_b[1]-NX_a[1]))
NX_s=(NX_C[0]-NX_dir[0]*230,NX_C[1]-NX_dir[1]*230); NX_e=(NX_C[0]+NX_dir[0]*230,NX_C[1]+NX_dir[1]*230)
send=(NX_C[0]+NX_dir[0]*260,NX_C[1]+NX_dir[1]*260)
ssegs=[p for p in ssegs if math.hypot(p[0]-NX_C[0],p[1]-NX_C[1])>330 and p[1]<NX_C[1]]
ctrl=[P_start,P_gs2]+nseg+[C1,C2,T1(310)]+inner+[Cx]+ssegs[1:]+[NX_s,send]
# dedupe close
c2=[ctrl[0]]
for p in ctrl[1:]:
    if math.hypot(p[0]-c2[-1][0],p[1]-c2[-1][1])>1: c2.append(p)
ctrl=c2
try:
    path=fillet(ctrl,R)
except AssertionError as e:
    print('ERR',e); 
    for i,p in enumerate(ctrl): print(i,[round(v,1) for v in p])
    raise SystemExit
path=resample(path,2.0)
L=sum(math.hypot(c[0]-a[0],c[1]-a[1]) for a,c in zip(path,path[1:]))
out={'notes':'tools/railway_1915.py 生成。path 每 2 米一点（本地 x, z）；stations：小车站中心、行车方向（path 前进方向）','length_m':round(L,1),
 'stations':{'艮山门站':[GS_C[0],GS_C[1],GS_DIR[0],GS_DIR[1]],'南星桥站':[round(NX_C[0],2),round(NX_C[1],2),round(NX_dir[0],5),round(NX_dir[1],5)]},
 'path':[[round(x,2),round(z,2)] for x,z in path]}
(ROOT/'data/geo/railway-1915.json').write_text(json.dumps(out,ensure_ascii=False))
print('len',round(L),'pts',len(path))
