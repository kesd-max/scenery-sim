import{D as Fa,R as _a,L as jt,C as os,N as Xn,B as It,F as wt,a as lt,V as B,M as Ga,b as Na,G as pt,c as vt,d as O,e as Gt,I as ot,f as Ke,Q as re,g as ft,h as H,P as Nt,i as st,j as Kt,S as _t,k as Ls,l as Q,m as ns,n as rn,o as Zn,p as jn,q as Se,r as qn,s as Z,t as ne,u as oe,v as Oo,w as Lt,x as is,y as Vt,W as Oa,H as Ho,z as Ha,A as Ba,E as Qn,J as Ua,K as Jn,O as Co,T as Bo,U as Po,X as ta,Y as ea,Z as Ya,_ as Ka,$ as $a,a0 as Va,a1 as cn,a2 as Xa,a3 as Za,a4 as ja,a5 as qa,a6 as Qa,a7 as Hs,a8 as ae,a9 as Ja,aa as ti,ab as ei,ac as si,ad as oi,ae as Ht,af as Dt,ag as Bt,ah as Ao,ai as ko,aj as et,ak as ni,al as ue,am as de,an as uo,ao as qt,ap as ai,aq as ii,ar as ri,as as ci}from"./three-6T_0agZJ.js";import{D as Qe,L as fo,s as li,S as po,a as ln,T as hn,b as Ro,c as ps,W as un,d as Eo,e as ms,l as dn,f as fn,g as hi,h as pn,i as ui,j as di,G as fe}from"./index-D0Bt_VNE.js";import{R as fi,a as mn,W as pi,b as pe,C as me}from"./physics-Dpp4Z9O0.js";import"./react-DKF_IuCQ.js";const q={world:{groundSize:60,skyZenith:3107760,skyMid:7250900,skyHorizon:13229293,fogColor:13229293,fogNear:120,fogFar:700,hemiIntensity:.9,sunIntensity:4.2,sunColor:16773330},sky:{coverage:.46,drift:.9,cloudOctaves:5,envMapSize:256},camera:{fov:72,near:.1,far:1e3},sim:{fixedDt:1/120,maxSubsteps:8},renderer:{maxPixelRatio:2,antialias:!0,exposure:1},audio:{masterVolume:.85,walkStride:2,runStride:2.7,minTravelForStep:.35,stepPitchJitter:.09}},At=300,mi=At/2,ee={x:0,y:1,z:30},sa=[{cx:-64,cz:-66,amp:6.5,sigma:12},{cx:60,cz:-66,amp:5.5,sigma:11},{cx:-78,cz:-24,amp:4.6,sigma:10},{cx:80,cz:-20,amp:4.2,sigma:9.5},{cx:78,cz:66,amp:4.2,sigma:9.5},{cx:120,cz:110,amp:5.2,sigma:12},{cx:-125,cz:-110,amp:5.6,sigma:13},{cx:130,cz:-95,amp:4.6,sigma:11}],gi=[{name:"北侧堆场",cx:-6,cz:-57,width:44,depth:14},{name:"东侧堆场",cx:44,cz:-15,width:14,depth:34},{name:"足球场",cx:-86,cz:92,width:121,depth:84}],rs={cx:-86,cz:92,length:105,width:68,goalW:7.32,goalH:2.44,lineInset:.6,apron:8};function oa(n,t,e=0){const s=rs;return Math.abs(n-s.cx)<=s.length/2+e&&Math.abs(t-s.cz)<=s.width/2+e}function Lo(n,t){let e=0;for(const s of sa){const o=n-s.cx,a=t-s.cz,i=2*s.sigma*s.sigma;e+=s.amp*Math.exp(-(o*o+a*a)/i)}return e}function na(n){const t=n<=0?0:n>=1?1:n;return t*t*(3-2*t)}function Ve(n,t,e){return 1-na((n-t)/e)}function gs(n,t){let e=Math.imul(n,374761393)+Math.imul(t,668265263)|0;return e=Math.imul(e^e>>>13,1274126177),((e^e>>>16)>>>0)/4294967296}function as(n,t){const e=Math.floor(n),s=Math.floor(t),o=n-e,a=t-s,i=o*o*(3-2*o),r=a*a*(3-2*a),c=gs(e,s),l=gs(e+1,s),h=gs(e,s+1),d=gs(e+1,s+1);return(c*(1-i)+l*i)*(1-r)+(h*(1-i)+d*i)*r}const wi=[{wavelength:34,amp:.6},{wavelength:14,amp:.26},{wavelength:7,amp:.09}],vi=.3;function xi(n,t){let e=0;for(const s of wi)e+=(as(n/s.wavelength,t/s.wavelength)-.5)*2*s.amp;return e}function Tt(n,t){let e=0;for(const c of Te){const l=Math.max(0,Math.abs(n-c.cx)-c.hx),h=Math.max(0,Math.abs(t-c.cz)-c.hz),d=Ve(Math.hypot(l,h),1.5,5);if(d>e&&(e=d),e>=1)return 0}const s=Ve(Fs(n,t),0,12);for(const c of ga){const l=Math.max(0,Math.abs(n-c.cx)-c.width/2),h=Math.max(0,Math.abs(t-c.cz)-c.depth/2),d=Math.hypot(l,h),f=Ve(d,4,10);if(f>e&&(e=f),e>=1)return 0}for(const c of gi){const l=Math.max(0,Math.abs(n-c.cx)-c.width/2),h=Math.max(0,Math.abs(t-c.cz)-c.depth/2),d=Math.hypot(l,h),f=Ve(d,0,10);if(f>e&&(e=f),e>=1)return 0}for(const c of Hi){const l=Math.max(0,Math.abs(n-c.x)-c.hx),h=Math.max(0,Math.abs(t-c.z)-c.hz),d=Ve(Math.hypot(l,h),.6,3);if(d>e&&(e=d),e>=1)return 0}const o=Math.max(Math.abs(n),Math.abs(t)),a=na((o-(mi-10))/10);if(a>e&&(e=a),e>=1)return 0;const i=1-Math.max(e,s),r=(1-e)*(1-(1-vi)*s);return Lo(n,t)*i+xi(n,t)*r}const Te=[{id:"ns",cx:0,cz:-3,hx:3.5,hz:49},{id:"ew",cx:0,cz:12,hx:54,hz:3},{id:"north",cx:-3.75,cz:-20,hx:42.25,hz:2.3},{id:"east",cx:36,cz:-4.35,hx:2.5,hz:13.35}],yi=[{cx:0,cz:-3,width:7,depth:98},{cx:-28.75,cz:12,width:50.5,depth:6},{cx:28.75,cz:12,width:50.5,depth:6},{cx:(-46-3.5)/2,cz:-20,width:42.5,depth:4.6},{cx:(38.5+3.5)/2,cz:-20,width:35,depth:4.6},{cx:36,cz:-4.35,width:5,depth:26.7}],Do=[{name:"北径",pts:[[0,-50],[1.8,-60],[-1.2,-72],[2.2,-84],[.8,-94],[-1.6,-108],[1.4,-122],[-.6,-136]],w0:3.2,w1:.7},{name:"南径",pts:[[0,44],[-1.5,54],[1.2,64],[-.8,76],[.4,88],[0,96],[1.6,110],[-1.2,124],[.6,138]],w0:3.2,w1:.8},{name:"西径",pts:[[-52,12],[-62,12.8],[-74,11.2],[-86,12.4],[-96,12],[-110,13.2],[-124,11.6],[-138,12.8]],w0:3,w1:.7},{name:"东径",pts:[[52,12],[62,11.4],[74,12.6],[86,11.8],[96,12.2],[110,11.4],[124,12.6],[138,11.8]],w0:3,w1:.7},{name:"C1 门前道",pts:[[-12,24],[-8,23.8],[-3,23.2]],w0:.6,w1:.6},{name:"C2 门前道",pts:[[-25,31],[-20,33],[-14,34.5],[-3,34]],w0:.6,w1:.6},{name:"C3 门前道",pts:[[21,20.6],[14,19],[8,18.5],[3,18.5]],w0:.6,w1:.6},{name:"C4 门前道",pts:[[-14,38.5],[-9,37.5],[-3,37]],w0:.6,w1:.6},{name:"水井小径",pts:[[-8,23.8],[-9,27],[-9.5,30.2]],w0:.5,w1:.5},{name:"菜畦西",pts:[[-30.3,36.6],[-30.3,38.4]],w0:1.1,w1:1.1},{name:"菜畦东",pts:[[-26.7,36.6],[-26.7,38.4]],w0:1.1,w1:1.1},{name:"办公楼前道",pts:[[13,-6],[8,-6],[3.4,-6]],w0:.75,w1:.75},{name:"主楼南道",pts:[[24,-24.5],[23.8,-21],[23.6,-17.9]],w0:.75,w1:.75},{name:"仓库东道",pts:[[-12.6,-34],[-12,-27],[-12,-22.4]],w0:.75,w1:.75},{name:"哨所门前",pts:[[10.5,30],[7,29.7],[3.4,29.4]],w0:.6,w1:.6},{name:"生活楼门前道",pts:[[-46,38],[-49.5,38],[-54,36.6],[-59,34.4],[-64,32]],w0:.6,w1:.7},{name:"竹径",pts:[[-1.2,-72],[-5.2,-74],[-8.6,-76.6],[-11.5,-79.5]],w0:.9,w1:.5},{name:"教堂西小径",pts:[[-46,-17.7],[-46,-14],[-44.8,-11.6],[-43.4,-10.2]],w0:.7,w1:.6},{name:"东园小径",pts:[[36,9],[37.5,14],[35.5,19],[32,24]],w0:.7,w1:.6},{name:"球场小径",pts:[[-86,58],[-90,50],[-88,42],[-78,36],[-64,32]],w0:1.2,w1:.7}];function Mi(n){const t=[];for(const e of n){const s=[0];for(let i=1;i<e.pts.length;i++){const[r,c]=e.pts[i-1],[l,h]=e.pts[i];s.push(s[i-1]+Math.hypot(l-r,h-c))}const o=Math.max(s[s.length-1],1e-6),a=i=>e.w0+(e.w1-e.w0)*i;for(let i=0;i<e.pts.length-1;i++)t.push({ax:e.pts[i][0],az:e.pts[i][1],bx:e.pts[i+1][0],bz:e.pts[i+1][1],wa:a(s[i]/o),wb:a(s[i+1]/o)})}return t}const aa=Mi(Do);function ia(n,t){let e=1/0;for(const s of aa){const o=s.bx-s.ax,a=s.bz-s.az,i=o*o+a*a;let r=i>1e-9?((n-s.ax)*o+(t-s.az)*a)/i:0;r=Math.max(0,Math.min(1,r));const c=n-(s.ax+o*r),l=t-(s.az+a*r),h=Math.hypot(c,l)-(s.wa+(s.wb-s.wa)*r);h<e&&(e=h)}return e}const bi=.01;function ra(n,t,e,s,o=0){for(const a of Te){const i=Math.abs(n-a.cx)-(a.hx+e+o),r=Math.abs(t-a.cz)-(a.hz+s+o);if(i<0&&r<0)return a.id}return null}const Ft=.35,Si=1.8,zi=2.3,gn=10722448,Uo=[],Me=[],ca=100*Math.PI/180,Yo=.09,Io=Ft+Yo/2+.01;function Wo(n){return n==="north"||n==="west"?1:-1}function Ds(n){const t=n.side==="north"||n.side==="south"?"x":"z",e=Wo(n.side)*Io;return t==="x"?{x:n.hingeX+n.width/2,z:n.hingeZ-e}:{x:n.hingeX-e,z:n.hingeZ+n.width/2}}function Ti(n,t){const e=n.closedYaw+n.swingSign*ca*t,s=n.width/2;return{x:n.hingeX+Math.cos(e)*s,z:n.hingeZ-Math.sin(e)*s,yaw:e}}function la(n,t,e){const s=n.width/2,o=ca*e;if(t===0){const h=n.closedYaw+n.swingSign*o;return{x:n.hingeX+Math.cos(h)*s,z:n.hingeZ-Math.sin(h)*s,yaw:h,hingeX:n.hingeX,hingeZ:n.hingeZ,width:s}}const a=Math.cos(n.closedYaw),i=-Math.sin(n.closedYaw),r=n.hingeX+a*n.width,c=n.hingeZ+i*n.width,l=n.closedYaw+Math.PI-n.swingSign*o;return{x:r+Math.cos(l)*s,z:c-Math.sin(l)*s,yaw:l,hingeX:r,hingeZ:c,width:s}}const Ps=.12;function be(n,t,e,s,o,a,i,r,c){const{cx:l,cz:h}=t,d=Ft,f=-a/2,u=a/2,g=c.filter(M=>M.side===e).map(M=>{const S=Math.min(M.width??Si,Math.max(1.2,a-.8)),b=M.offset??0,z=Math.max(f+S/2,Math.min(u-S/2,b));return{a:z-S/2,b:z+S/2,h:Math.min(M.height??zi,i-.15)}}).sort((M,S)=>M.a-S.a),m=[];let p=f;for(const M of g)M.a>p+.05&&m.push([p,M.a]),p=Math.max(p,M.b);p<u-.05&&m.push([p,u]);const w=(M,S,b,z,T,L=d,k=!1)=>{const D=s==="x"?{x:l+M,y:S,z:o,hx:z,hy:b,hz:L,kind:"building",variant:T,shadow:!0}:{x:o,y:S,z:h+M,hx:L,hy:b,hz:z,kind:"building",variant:T,shadow:!0};T==="wall"&&t.wallTint!==void 0&&(D.tint=t.wallTint),k&&(D.visual=!0,D.shadow=!1),n.push(D)},v=r+i/2,x=i/2;if(r<.01){const M=-Wo(e);for(const[S,b]of m){const z=(b-S)/2+.02,T=(S+b)/2;n.push(s==="x"?{x:l+T,y:.28,z:o+M*.34,hx:z,hy:.28,hz:.08,kind:"building",variant:"trim",tint:gn,visual:!0,shadow:!1}:{x:o+M*.34,y:.28,z:h+T,hx:.08,hy:.28,hz:z,kind:"building",variant:"trim",tint:gn,visual:!0,shadow:!1})}}const y=t.windows===!0&&!(t.windowlessSides??[]).includes(e);for(const[M,S]of m){const b=S-M;if(b<.12)continue;if(!y||b<2.8){w((M+S)/2,v,x,b/2,"wall");continue}const z=t.windowScale??1,T=Math.min(1.9*z,b-1),L=(M+S)/2,k=r+Math.max(.9,i*(t.windowSillFrac??.3)),D=r+i*(t.windowTopFrac??.78);if(D-k<1){w((M+S)/2,v,x,b/2,"wall");continue}const E=(b-T)/2;E>.06&&(w(M+E/2,v,x,E/2,"wall"),w(S-E/2,v,x,E/2,"wall"));const P=k-r;P>.06&&w(L,r+P/2,P/2,T/2,"wall");const R=r+i-D;R>.06&&w(L,D+R/2,R/2,T/2,"wall"),Uo.push({x:s==="x"?l+L:o,y:k+(D-k)/2,z:s==="x"?o:h+L,w:T,h:D-k,side:e,nx:e==="east"?1:e==="west"?-1:0,nz:e==="south"?1:e==="north"?-1:0})}for(const M of g){const S=i-M.h;S>.1&&w((M.a+M.b)/2,r+M.h+S/2,S/2,(M.b-M.a)/2,"doorFrame");const b=Wo(e);Me.push({hingeX:s==="x"?l+M.a:o+b*Io,hingeZ:s==="x"?o+b*Io:h+M.a,baseY:r,width:M.b-M.a,height:M.h,side:e,closedYaw:s==="x"?0:-Math.PI/2,swingSign:e==="north"||e==="east"?-1:1,building:t.name??`建筑@(${l},${h})`})}}function ha(n,t,e,s,o,a,i,r){const h=s+1.1;for(let d=0;d<20;d++){const f=d/19,u=h*(1-f)*.98+.12,g=a+i*((d+1)/20);n.push({x:t,y:g-i/20/2,z:e,hx:u/2,hy:i/20/2,hz:(o+.55*2)/2,kind:"building",variant:"roof",tint:r,shadow:!0})}n.push({x:t,y:a+i+.06,z:e,hx:.26,hy:.07,hz:(o+.55*2)/2,kind:"building",variant:"roof",tint:r,shadow:!0})}function ua(n,t,e,s,o,a,i,r){const h=s+1.1,d=o+.55*2;for(let f=0;f<20;f++){const u=f/19,g=h*(1-u)*.98+.12,m=d*(1-u)*.98+.12,p=a+i*((f+1)/20);n.push({x:t,y:p-i/20/2,z:e,hx:g/2,hy:i/20/2,hz:m/2,kind:"building",variant:"roof",tint:r,shadow:!0})}}function da(n,t,e,s,o,a,i){for(let l=0;l<18;l++){const h=(l+1)/18,d=s*Math.pow(1-h,.85)+.05,f=o+a*h;n.push({x:t,y:f-a/18/2,z:e,hx:d/2,hy:a/18/2,hz:d/2,kind:"building",variant:"roof",tint:i,shadow:!0})}const c=o+a;n.push({x:t,y:c+.85,z:e,hx:.07,hy:.85,hz:.07,kind:"building",variant:"doorFrame",shadow:!0}),n.push({x:t,y:c+1.15,z:e,hx:.42,hy:.07,hz:.07,kind:"building",variant:"doorFrame",shadow:!0})}function Ct(n,t,e,s,o,a,i,r="trim",c){n.push({x:t,y:e,z:s,hx:o,hy:a,hz:i,kind:"building",variant:r,tint:c,visual:!0,shadow:!1})}function Ci(n,t,e,s,o){const{cx:a,cz:i,width:r,depth:c}=t,l=r/2,h=c/2,d=(u,g,m,p)=>{const w=m-p/2;Ct(n,a,u,i-(h+w),l+m,g,p/2),Ct(n,a,u,i+(h+w),l+m,g,p/2),Ct(n,a-(l+w),u,i,p/2,g,h+m),Ct(n,a+(l+w),u,i,p/2,g,h+m)};d(e-.11,.11,.13,.24);for(let u=1;u<s;u++)d(u*o-.02,.045,.07,.16);const f=t.roofKind??"gable";if(f==="gable"||f==="hip"){const u=e+.02;Ct(n,a-(l+.5),u,i,.03,.12,h+.55),Ct(n,a+(l+.5),u,i,.03,.12,h+.55),f==="hip"&&(Ct(n,a,u,i-(h+.5),l+.55,.12,.03),Ct(n,a,u,i+(h+.5),l+.55,.12,.03))}for(const u of t.balconies??[])Pi(n,t,u,o)}function Pi(n,t,e,s){const{cx:o,cz:a,width:i,depth:r}=t,c=i/2,l=r/2,h=e.width??4.6,d=e.depth??1.3,f=e.offset??0,u=e.floor*s,g=e.side==="north"||e.side==="south",m=e.side==="west"||e.side==="north"?-1:1,p=g?e.side==="north"?a-l:a+l:e.side==="west"?o-c:o+c,w=(x,y,M,S,b,z)=>{g?Ct(n,o+f+x,M,p+m*y,S,b,z):Ct(n,p+m*y,M,a+f+x,z,b,S)};w(0,d/2-.02,u+.02,h/2,.08,d/2),w(0,d-.03,u+1.1,h/2,.04,.03),w(0,d-.03,u+.2,h/2,.03,.025);const v=Math.max(6,Math.round((h-.2)/.3));for(let x=0;x<=v;x++){const y=-(h/2-.1)+x*(h-.2)/v;w(y,d-.03,u+.6,.016,.46,.016)}for(const x of[-1,1]){const y=x*(h/2-.03);w(y,d/2,u+1.1,.03,.04,d/2-.05);for(const M of[.18,.6,1.02])w(y,M,u+.6,.016,.46,.016)}for(const x of[-1,1])w(x*(h/2-.45),.28,u-.26,.07,.2,.28)}function wn(n,t,e,s,o,a,i){const r=s/2-Ft,c=o/2-Ft,l=(h,d,f,u)=>{d-h<.05||u-f<.05||n.push({x:t+(h+d)/2,y:a,z:e+(f+u)/2,hx:(d-h)/2,hy:Ps/2,hz:(u-f)/2,kind:"building",variant:"roof",shadow:!1})};l(-r,r,-c,i.z0),l(-r,r,i.z1,c),l(-r,i.x0,i.z0,i.z1),l(i.x1,r,i.z0,i.z1)}function Ai(n,t,e,s,o,a,i){const h=-o,d=s,f=t+s*-.45,u=e+o*-.45,g=i+.9;for(const w of[-1,1])n.push({x:f+h*.4*w,y:a+g/2,z:u+d*.4*w,hx:.05,hy:g/2,hz:.05,kind:"building",variant:"ladder",shadow:!1,climb:!0});const m=a+.5,p=Math.max(2,Math.floor((i+.3)/.45));for(let w=0;w<p;w++){const v=m+w*.45;n.push({x:f,y:v,z:u,hx:Math.abs(s)>.5?.05:.4,hy:.04,hz:Math.abs(o)>.5?.05:.4,kind:"building",variant:"ladder",shadow:!1,climb:!0})}}function Fo(n,t){const{cx:e,cz:s,width:o,depth:a}=n,i=o/2,r=a/2,c=Ft,l=Math.max(1,n.floors??1),h=n.height,d=[],f=n.doors??[],u=n.stairSide??"east",g=1,m=1.4,p=Ft+m/2+.35;let w=0,v=0,x=0,y=1;u==="east"?(w=i-p,v=-r+p,x=0,y=1):u==="west"?(w=-i+p,v=-r+p,x=0,y=1):u==="north"?(w=i-p,v=-r+p,x=-1,y=0):(w=i-p,v=r-p,x=-1,y=0);const M=g/2+.15,S=m/2,b=y!==0?{x0:w-M,x1:w+M,z0:v-S,z1:v+S}:{x0:w-S,x1:w+S,z0:v-M,z1:v+M},z=i-Ft,T=r-Ft,L=l>1&&b.x0>-z&&b.x1<z&&b.z0>-T&&b.z1<T;for(let P=0;P<l;P++){const R=P*h,F=P===0?f:[];if(be(d,n,"north","x",s-r,o,h,R,F),be(d,n,"south","x",s+r,o,h,R,F),be(d,n,"east","z",e+i,a,h,R,F),be(d,n,"west","z",e-i,a,h,R,F),P<l-1)if(L){wn(d,e,s,o,a,R+h,b),Ai(d,e+w,s+v,x,y,R,h+Ps);const I=P===0?R:R+Ps/2,C=R+h+Ps/2;t.push({x:e+w,z:s+v,hx:(b.x1-b.x0)/2+.55,hz:(b.z1-b.z0)/2+.55,bottomY:I,topY:C,y0:I-.6,y1:C+.6,dirX:x,dirZ:y,exitX:e+w+x*1.3,exitZ:s+v+y*1.3,building:`楼房@(${e},${s}) L${P+1}→${P+2}`})}else wn(d,e,s,o,a,R+h,{x0:1e6,x1:1000001,z0:1e6,z1:1000001})}const k=h*l;if(n.roof===!1)return d;const D=n.roofKind??"gable",E=n.roofRise??Math.min(o*.42,6.5);return D==="gable"?ha(d,e,s,o,a,k,E,n.roofTint):D==="hip"?ua(d,e,s,o,a,k,E,n.roofTint):D==="spire"?da(d,e,s,o,k,E,n.roofTint):d.push({x:e,y:k+.15,z:s,hx:i+c,hy:.15,hz:r+c,kind:"building",variant:"roof",shadow:!0}),Ci(d,n,k,l,h),d}function ki(n){const t=[],l={cx:-26,cz:-10,width:22,depth:11,height:7.5,floors:1,doors:[{side:"west",offset:0,width:2.8,height:3.3},{side:"south",offset:-5,width:1.8,height:2.6}],windows:!0,windowlessSides:["south","west"],roof:!1,wallTint:15722970};t.push(...Fo(l,n)),ha(t,-26,-10,22,11,7.5,4.6,5068390);const h=4.4,d=-10+11/2+h/2,f=4,u={cx:-26,cz:d,doors:[{side:"south",offset:4,width:1.8,height:2.5},{side:"east",offset:-.6,width:1.6}],windows:!0,wallTint:15722970};be(t,u,"south","x",d+h/2,22,f,0,u.doors??[]),be(t,u,"east","z",-26+22/2,h,f,0,u.doors??[]),be(t,u,"west","z",-26-22/2,h,f,0,u.doors??[]),ua(t,-26,d,22,h,f,1.6,5068390);const g=6.2,m=15,p=-26-22/2-g/2,w=-10,v=4,x={cx:p,cz:w,width:g,depth:g,height:m/v,floors:v,doors:[{side:"west",offset:0,width:1.8,height:2.8},{side:"east",offset:0,width:2.8,height:3.3},{side:"south",offset:0,width:1.6,height:2.4}],windows:!0,windowlessSides:["east"],roof:!1,stairSide:"north",wallTint:15722970};return t.push(...Fo(x,n)),da(t,p,w,g*.92,m,8.5,5068390),t}function Ri(n){for(const t of Uo){const e=t.nx===0,s=t.w/2,o=t.h/2,a=(r,c,l,h,d,f)=>{e?Ct(n,t.x+r,l,t.z+t.nz*(Ft+c),h,d,f):Ct(n,t.x+t.nx*(Ft+c),l,t.z+r,f,d,h)};a(0,.02,t.y-o-.07,s+.2,.07,.13),a(-(s+.06),.01,t.y,.06,o,.08),a(s+.06,.01,t.y,.06,o,.08),a(0,.01,t.y+o+.06,s+.14,.06,.08);const i=-.24999999999999997;a(0,i,t.y,.022,o-.02,.015),a(0,i,t.y,s-.02,.022,.015),t.w>2.6&&(a(-t.w/6,i,t.y,.018,o-.02,.015),a(t.w/6,i,t.y,.018,o-.02,.015))}}function Ei(n){for(const t of Me){const e=Ds(t),s=t.side==="east"?1:t.side==="west"?-1:0,o=t.side==="south"?1:t.side==="north"?-1:0,a=t.width/2,i=t.baseY,r=(l,h,d,f,u,g,m="trim")=>{o!==0?Ct(n,e.x+l,d,e.z+o*(Ft+h),f,u,g,m):Ct(n,e.x+s*(Ft+h),d,e.z+l,g,u,f,m)};for(const l of[-1,1])r(l*(a+.06),.01,i+t.height/2,.06,t.height/2,.09);r(0,.01,i+t.height+.07,a+.13,.07,.09),r(0,.3,i+t.height+.22,a+.28,.05,.33);for(const l of[-1,1])r(l*(a-.02),.16,i+t.height+.02,.05,.14,.16);const c=i+Math.min(2.05,t.height-.25);for(const l of[-1,1])r(l*(a+.24),.05,c,.05,.09,.06,"lamp")}}const fa=[{cx:20,cz:-6,width:14,depth:11,height:3.9,floors:3,doors:[{side:"west",offset:0,width:2.4,height:2.8},{side:"north",offset:-3.5,width:1.6}],windows:!0,windowScale:1.9,windowSillFrac:.24,windowTopFrac:.9,roofKind:"hip",stairSide:"west",style:"standard",name:"办公楼",balconies:[{side:"west",floor:1,width:4.6}],wallTint:14277594,roofTint:5595244},{cx:24,cz:-30,width:15,depth:11,height:3.7,floors:4,doors:[{side:"south",offset:0,width:2.6,height:2.9},{side:"west",offset:3,width:1.8},{side:"east",offset:-2,width:1.8}],windows:!0,windowScale:2,windowSillFrac:.24,windowTopFrac:.9,roofKind:"gable",stairSide:"east",style:"standard",name:"东北主楼",balconies:[{side:"west",floor:1,width:4.8}],wallTint:13814196,roofTint:5199195},{cx:-22,cz:-34,width:18,depth:10,height:4.2,floors:2,doors:[{side:"south",offset:4,width:3,height:3.2},{side:"north",offset:-4,width:2.4,height:2.8},{side:"east",offset:0,width:2,height:2.4}],windows:!0,roofKind:"gable",roofRise:5.2,stairSide:"east",style:"standard",name:"仓库",wallTint:12892578,roofTint:5397076},{cx:30,cz:32,width:6.4,depth:6.4,height:3.6,floors:3,doors:[{side:"west",offset:0,width:1.4},{side:"south",offset:0,width:1.4}],windows:!0,roofKind:"spire",roofRise:4.2,climb:"ladder",stairSide:"north",style:"standard",name:"哨塔",wallTint:14011833,roofTint:4608090},{cx:14,cz:30,width:7,depth:6.5,height:3.2,doors:[{side:"west",offset:0,width:1.6},{side:"north",offset:0,width:1.4}],windows:!0,roofKind:"gable",roofRise:2.4,style:"standard",name:"哨所",wallTint:13551022,roofTint:8215110},{cx:-40,cz:38,width:12,depth:10,height:3.6,floors:2,doors:[{side:"west",offset:0,width:1.8},{side:"south",offset:2,width:1.6}],windows:!0,roofKind:"hip",stairSide:"east",style:"standard",name:"生活楼",wallTint:14340024,roofTint:5657184},{cx:-16,cz:24,width:8,depth:6.5,height:2.75,doors:[{side:"east",offset:0,width:1.3,height:2.05},{side:"north",offset:0,width:1.2,height:2}],windows:!0,roofKind:"gable",roofRise:2.7,style:"standard",name:"村舍#1",wallTint:15126948,roofTint:9394755},{cx:-29,cz:31,width:8,depth:6,height:2.75,doors:[{side:"east",offset:0,width:1.3,height:2.05},{side:"south",offset:0,width:1.2,height:2}],windows:!0,roofKind:"gable",roofRise:2.7,style:"standard",name:"村舍#2",wallTint:12896930,roofTint:9987150},{cx:25,cz:20.6,width:8,depth:6.5,height:2.75,doors:[{side:"west",offset:0,width:1.3,height:2.05},{side:"north",offset:0,width:1.2,height:2}],windows:!0,roofKind:"gable",roofRise:2.7,style:"standard",name:"村舍#3",wallTint:14204558,roofTint:8671805},{cx:-18,cz:38.5,width:8,depth:6,height:2.7,doors:[{side:"east",offset:0,width:1.3,height:2.05},{side:"south",offset:0,width:1.2,height:2}],windows:!0,roofKind:"gable",roofRise:2.6,style:"standard",name:"村舍#4",wallTint:14071708,roofTint:10118992}],_o=[],pa=[...fa.flatMap(n=>Fo(n,_o)),...ki(_o)],vn=_o;for(let n=Me.length-1;n>0;n--){const t=Me[n],e=Ds(t);Me.slice(0,n).some(o=>{const a=Ds(o);return Math.abs(e.x-a.x)<.05&&Math.abs(e.z-a.z)<.05&&Math.abs(t.baseY-o.baseY)<.05&&Math.abs(t.width-o.width)<.05&&Math.abs(t.height-o.height)<.05})&&Me.splice(n,1)}{const n=[];Ri(n),Ei(n),pa.push(...n)}const xn=Uo,Is=Me,ws=3.2,Li=.9,Di={north:[0,-1],south:[0,1],west:[-1,0],east:[1,0]},Ko=Is.map(n=>{const t=Ds(n),[e,s]=Di[n.side],o=n.width/2+Li;return{cx:t.x+e*ws/2,cz:t.z+s*ws/2,hx:Math.abs(e)>0?ws/2:o,hz:Math.abs(s)>0?ws/2:o}});function ma(n,t,e=0){for(const s of Ko)if(Math.abs(n-s.cx)<s.hx+e&&Math.abs(t-s.cz)<s.hz+e)return!0;return!1}const Ii=[{name:"教堂中殿",cx:-26,cz:-10,width:22,depth:11,top:7.5+4.6,floors:1,doors:2,roofKind:"gable",group:"church-nave"},{name:"教堂侧廊",cx:-26,cz:-2.3,width:22,depth:4.4,top:4+1.6,floors:1,doors:2,roofKind:"hip",group:"church-nave"},{name:"教堂钟楼",cx:-40.1,cz:-10,width:6.2,depth:6.2,top:15+8.5,floors:3,doors:3,roofKind:"spire",group:"church-nave"}],ga=[...fa.map((n,t)=>({name:n.name??`楼房#${t+1}`,cx:n.cx,cz:n.cz,width:n.width,depth:n.depth,top:n.height*(n.floors??1)+(n.roofRise??Math.min(n.width*.42,6.5)),floors:n.floors??1,doors:(n.doors??[]).length,roofKind:n.roofKind??"gable"})),...Ii];function Et(n,t,e){const s=e===90;return{x:n,y:.55,z:t,hx:s?.5:1.8,hy:.55,hz:s?1.8:.5,kind:"barrier",variant:"concrete",shadow:!0}}function gt(n,t,e,s,o,a,i=.5){const r=i/2;Math.abs(e-o)<.01?n.push({x:(t+s)/2,y:r,z:e,hx:Math.abs(s-t)/2,hy:r,hz:.13,kind:"wall",variant:"wall",tint:a}):n.push({x:t,y:r,z:(e+o)/2,hx:.13,hy:r,hz:Math.abs(o-e)/2,kind:"wall",variant:"wall",tint:a})}function vs(n,t,e,s,o,a,i=[],r=.5){const c=(l,h,d)=>{const f=i.filter(m=>m.side===d).map(m=>[Math.max(l,Math.min(m.a,m.b)),Math.min(h,Math.max(m.a,m.b))]).sort((m,p)=>m[0]-p[0]),u=[];let g=l;for(const[m,p]of f)m>g+.05&&u.push([g,m]),g=Math.max(g,p);return g<h-.05&&u.push([g,h]),u};for(const[l,h]of[[t,"w"],[s,"e"]])for(const[d,f]of c(e,o,h))gt(n,l,d,l,f,a,r);for(const[l,h]of[[e,"n"],[o,"s"]])for(const[d,f]of c(t+.13,s-.13,h))gt(n,d,l,f,l,a,r)}function xs(n,t,e,s,o,a){n.push({x:t,y:(s+o)/2,z:e,hx:.3,hy:(o-s)/2,hz:.3,kind:"building",variant:"wall",tint:a,shadow:!0})}function Wi(n,t,e){for(const r of[-1,1])n.push({x:t,y:.4,z:e+r*.76,hx:.9,hy:.4,hz:.14,kind:"wall",variant:"wall",tint:12170150}),n.push({x:t+r*.76,y:.4,z:e,hx:.14,hy:.4,hz:.62,kind:"wall",variant:"wall",tint:12170150}),n.push({x:t+r*1,y:1.05,z:e,hx:.08,hy:1.05,hz:.08,kind:"wall",variant:"wall",tint:8219218});n.push({x:t,y:1.78,z:e,hx:.92,hy:.05,hz:.05,kind:"wall",variant:"doorFrame",shadow:!0});const i=[[2.16,.06,1.05,.78],[2.33,.06,.68,.78],[2.48,.05,.12,.78]];for(const[r,c,l,h]of i)n.push({x:t,y:r,z:e,hx:l,hy:c,hz:h,kind:"wall",variant:"roof",tint:7236194,shadow:!0})}function Fi(){const n=[];xs(n,-17.6,25.3,1.2,6,9405816),xs(n,-30.6,32.2,1.2,6,9405816),xs(n,26.4,21.2,1.2,6,9405816),xs(n,-19.6,39.6,1.2,5.7,9405816),gt(n,-11.1,19.55,-11.1,23.35,11775132),gt(n,-11.1,24.65,-11.1,28.45,11775132),gt(n,-20.5,19.55,-11.23,19.55,11775132),gt(n,-20.5,28.45,-11.23,28.45,11775132),gt(n,-23.9,27.05,-23.9,30.35,11775132),gt(n,-23.9,31.65,-23.9,34.95,11775132),gt(n,-32.5,27.05,-24.03,27.05,11775132),gt(n,-32.5,34.95,-24.03,34.95,11775132),gt(n,20.1,17.3,20.1,19.95,11775132),gt(n,20.1,21.25,20.1,24.55,11775132),gt(n,20.23,24.55,29.5,24.55,11775132),gt(n,-12.9,34.3,-12.9,37.85,11775132),gt(n,-12.9,39.15,-12.9,42.7,11775132),gt(n,-21.5,34.3,-13.03,34.3,11775132),gt(n,-21.5,42.7,-13.03,42.7,11775132),vs(n,9,-13.5,28.5,1.5,11775132,[{side:"w",a:-7.2,b:-4.8}]),vs(n,-49.5,30.5,-32.5,45.5,11775132,[{side:"w",a:36.8,b:39.2}]),vs(n,9,24.5,20.5,36.5,11775132,[{side:"w",a:28.7,b:31}]),vs(n,-33.5,-41.5,-13.5,-27.5,11775132,[{side:"e",a:-35.2,b:-32.8}]),Wi(n,-9.5,31.2);const e=10127986;return gt(n,-31.9,35.8,-25.1,35.8,e,.35),gt(n,-31.9,39.2,-25.1,39.2,e,.35),gt(n,-31.9,35.9,-31.9,39.1,e,.35),gt(n,-25.1,35.9,-25.1,39.1,e,.35),n}function _i(n){const t=[];for(const e of n){if(e.kind!=="wall"||e.variant!=="wall"){t.push(e);continue}let s=[{x0:e.x-e.hx,x1:e.x+e.hx,z0:e.z-e.hz,z1:e.z+e.hz}];for(const o of Ko){const a=o.cx-o.hx,i=o.cx+o.hx,r=o.cz-o.hz,c=o.cz+o.hz,l=[];for(const h of s){const d=h.x0<i&&h.x1>a,f=h.z0<c&&h.z1>r;if(!d||!f){l.push(h);continue}const u=h.x1-h.x0,g=h.z1-h.z0;u>=g?(h.x0<a&&l.push({x0:h.x0,x1:Math.min(h.x1,a),z0:h.z0,z1:h.z1}),h.x1>i&&l.push({x0:Math.max(h.x0,i),x1:h.x1,z0:h.z0,z1:h.z1})):(h.z0<r&&l.push({x0:h.x0,x1:h.x1,z0:h.z0,z1:Math.min(h.z1,r)}),h.z1>c&&l.push({x0:h.x0,x1:h.x1,z0:Math.max(h.z0,c),z1:h.z1}))}s=l}for(const o of s){const a=o.x1-o.x0,i=o.z1-o.z0;if(a<.05||i<.05)continue;const r={...e,x:(o.x0+o.x1)/2,z:(o.z0+o.z1)/2,hx:a/2,hz:i/2};wa(r)||t.push(r)}}return t}function wa(n){for(const t of Ko)if(Math.abs(t.cx-n.x)<t.hx+n.hx&&Math.abs(t.cz-n.z)<t.hz+n.hz)return!0;return!1}const Gi=_i(Fi()),Ni=[Et(-6.6,4,0),Et(6.6,4,0),Et(-6.6,19,0),Et(6.6,19,0),Et(-8,-26,90),Et(8,-26,90),Et(-16,-52,0),Et(12,-52,0),Et(-26,-52,0),Et(46,-30,90),Et(-56,28,90),Et(58,26,90),Et(30,4.5,90)].filter(n=>!wa(n));function Oi(){const n=rs,t=n.goalW/2,e=[];for(const s of[-1,1]){const o=n.cx+s*(n.length/2-n.lineInset);for(const a of[-1,1])e.push({x:o,y:n.goalH/2,z:n.cz+a*t,hx:.07,hy:n.goalH/2,hz:.07,kind:"metal",variant:"trim",shadow:!0});e.push({x:o,y:n.goalH,z:n.cz,hx:.07,hy:.07,hz:t,kind:"metal",variant:"trim",shadow:!0})}return e}const le=[...pa,...Gi,...Ni,...Oi()],Hi=le.filter(n=>n.kind!=="building").map(n=>({x:n.x,z:n.z,hx:n.hx,hz:n.hz}));function De(n,t,e,s=!1){if(ra(n,t,e,e,2.2)||oa(n,t,rs.apron+e)||ia(n,t)<.5||ma(n,t,.9))return!0;for(const o of le)if(Math.abs(n-o.x)<o.hx+e+.8&&Math.abs(t-o.z)<o.hz+e+.8)return!0;if(Math.abs(n)<6&&t>6&&t<33)return!0;for(const o of va)if(Math.hypot(n-o.x,t-o.z)<o.r)return!0;if(!s){for(const o of Ki)if(Math.hypot(n-o.x,t-o.z)<o.r)return!0}for(const o of sa)if(Math.hypot(n-o.cx,t-o.cz)<o.sigma*Yi)return!0;return!1}const va=[{x:0,z:30,r:3.5},{x:0,z:22,r:3.5},{x:6,z:26,r:3.5},{x:-48,z:-10,r:3.5},{x:24,z:-14,r:3.5},{x:0,z:20,r:3.5},{x:2,z:35,r:3.5},{x:-6,z:25.5,r:3.5},{x:.5,z:-44,r:3.5}],Bi={pine:3,broadleaf:2.3,birch:2.3,bamboo:2.1,willow:2.8},yn=4,Mn=.6,Ui=.32,Yi=1.5,Ie=26,ys=.12,As={x:-10,z:-1,r:3.6,note:"十字路口旁空地（海棠树位）"},Ki=[{x:-58,z:-58,r:9.5,note:"主山南坡林窗（从房区望山脊）"},{x:56,z:-58,r:8.5,note:"东北丘南坡林窗（望向谷口）"},{x:-70,z:-22,r:8,note:"西丘东坡林窗（从主路向西不闷）"},As];function $i(){const n=[];let t=2654435769;const e=()=>(t=t*1664525+1013904223>>>0,t/4294967296),s=[[-8.6,-16.4,1.15,1,.4],[-8.4,-8.3,1.05,0,2.1],[8.8,-16.5,1.2,2,4],[8.2,-13.2,1,1,1.2],[8.4,17.6,1.1,0,5]];for(const[p,w,v,x,y]of s)n.push({x:p,z:w,y:Tt(p,w),species:"broadleaf",scale:v,rotY:y,variant:x,trunkR:.36*v,foliageTint:.5,blossom:1,planted:!0});const o=Bi,a={x:-8.5,z:35.5,trunkR:.5,rotY:.9,tint:.38};{const{x:p,z:w,trunkR:v,rotY:x,tint:y}=a,M=n.some(z=>{const T=Math.max(o.broadleaf,o[z.species]);return Math.hypot(z.x-p,z.z-w)<T-1e-9}),S=le.some(z=>Math.abs(p-z.x)<z.hx+v&&Math.abs(w-z.z)<z.hz+v),b=ra(p,w,v,v,.6);!M&&!S&&!b&&n.push({x:p,z:w,y:Tt(p,w),species:"broadleaf",scale:1,scaleXZ:1.9,scaleY:1,rotY:x,variant:0,trunkR:v,foliageTint:y,planted:!0})}const i=12e3;for(let p=0;p<i;p++){const w=(e()-.5)*(At-4.4),v=(e()-.5)*(At-4.4),x=Fs(w,v),y=x>0;if(!y&&e()>.05)continue;const M=(as(w/21+7.3,v/21-3.1)-.5)*9,S=Math.max(0,x+M);let b=0;if(y){if(b=Math.min(1,Lo(w,v)/yn),e()>1-Math.pow(b,1.4)*Mn)continue;if(S<Ie){const W=S/Ie;if(e()>ys+(1-ys)*Math.pow(W,1.5))continue}}const z=Math.min(1,x/16),T=y?.28+z*.12:.18,L=e()<T?"pine":"broadleaf",k=y&&S<Ie?.62+.38*(S/Ie):1,D=1-(1-Ui)*b,E=y?(L==="pine"?.6+e()*.7:.55+e()*.5)*D*k:.45+e()*.3,P=(L==="pine"?.42:.36)*E,R=1.9*E;if(De(w,v,R))continue;let F=!1;for(const W of n){const G=Math.max(o[W.species],o[L]);if(Math.hypot(W.x-w,W.z-v)<G){F=!0;break}}if(F)continue;let I=L;if(L==="broadleaf"){const W=Math.sin(w*12.9898+v*78.233)*43758.5453;W-Math.floor(W)<(y?.3:.38)&&(I="birch")}const C=e()*Math.PI*2,A=Math.floor(e()*3),_=e();n.push({x:w,z:v,y:Tt(w,v),species:I,scale:E,rotY:C,variant:A,trunkR:P,foliageTint:I==="pine"?_*.5:I==="birch"?.28+_*.6:.1+Math.pow(_,.7)*.9})}const r=[{species:"birch",x:-6.3,items:[[-34,.82,0,1.1,.58],[-30,.74,2,2.6,.46],[-14,.86,1,.5,.52],[-10,.72,0,3.4,.62],[-6,.8,2,1.9,.4],[0,.75,1,4.2,.55],[8,.84,0,.9,.5],[16.8,.73,2,2.2,.6],[21,.78,1,5.1,.44],[33,.7,0,3.8,.56]]},{species:"broadleaf",x:6.3,items:[[-33,.85,1,.6,.55],[-29,.78,0,2.9,.42],[-23.5,.88,2,4.4,.62],[-9.5,.76,1,1.4,.48],[7.5,.84,0,3.1,.58],[22,.8,2,5.3,.4],[31,.74,1,2,.52]]}],c=[[12,7.2,.82,2,.8,.6],[20.5,7.2,.76,0,3.6,.46],[12.5,16.8,.72,1,2.4,.5]],l=(p,w,v,x,y,M,S)=>{const b=o[p];for(const z of n){const T=Math.max(b,o[z.species]);if(Math.hypot(z.x-w,z.z-v)<T)return}n.push({x:w,z:v,y:Tt(w,v),species:p,scale:x,rotY:M,variant:y,trunkR:(p==="birch"?.3:.36)*x,foliageTint:S,planted:!0})};for(const p of r)for(const[w,v,x,y,M]of p.items)l(p.species,p.x,w,v,x,y,M);for(const[p,w,v,x,y,M]of c)l("broadleaf",p,w,v,x,y,M);const h=[[-9.4,38.2,.98,1,2.4,.6],[-9.6,40.5,.92,0,4.4,.56],[-9.2,43.5,1,2,3.2,.64],[-9.4,47,.9,1,1.1,.54],[-9,51,1.02,0,2.9,.58],[10.2,42.5,1.05,1,1.9,.52],[10,45,.92,2,4.6,.6],[9.6,48.5,1.02,0,3.3,.55],[9.4,52,.96,1,.7,.62],[-9,-45,.94,2,5,.52]];for(const[p,w,v,x,y,M]of h){if(De(p,w,2.8*v))continue;let S=!1;for(const b of n){const z=Math.max(o.willow,o[b.species]);if(Math.hypot(b.x-p,b.z-w)<z){S=!0;break}}S||n.push({x:p,z:w,y:Tt(p,w),species:"willow",scale:v,rotY:y,variant:x,trunkR:.34*v,foliageTint:M,planted:!0})}const d=[[-10,-1,1.45,0,.7,!0],[-11,-6,1.05,1,2.4,!1],[-12,4,1,2,4.1,!1],[-15,4,.95,0,1.3,!1],[-18,4,1,1,5.2,!1],[-11,-10,.9,2,3.3,!1]];for(const[p,w,v,x,y,M]of d){const S=1.9*v;if(De(p,w,S,M))continue;let b=!1;for(const z of n){const T=Math.max(o.broadleaf,o[z.species]);if(Math.hypot(z.x-p,z.z-w)<T){b=!0;break}}b||n.push({x:p,z:w,y:Tt(p,w),species:"broadleaf",scale:v,rotY:y,variant:x,trunkR:.36*v,foliageTint:.5,blossom:2,planted:!0})}const f=p=>{const w=Math.sin(p*127.1)*43758.5453;return w-Math.floor(w)},u=o.bamboo,g=(p,w,v,x,y)=>{if(!De(p,w,1.5*v)){for(const M of n){const S=Math.max(u,o[M.species]);if(Math.hypot(M.x-p,M.z-w)<S)return}n.push({x:p,z:w,y:Tt(p,w),species:"bamboo",scale:v,rotY:y,variant:x,trunkR:.5*v,foliageTint:.5+f(p*3.1+w*7.7)*.25,planted:!0})}},m=(p,w,v,x,y)=>{const M=[0];for(let T=1;T<p.pts.length;T++){const[L,k]=p.pts[T-1],[D,E]=p.pts[T];M.push(M[T-1]+Math.hypot(D-L,E-k))}const S=M[M.length-1],b=T=>{const L=Math.min(S-1e-4,Math.max(0,T));let k=1;for(;k<M.length-1&&M[k]<L;)k++;const D=M[k]-M[k-1]||1,E=(L-M[k-1])/D,[P,R]=p.pts[k-1],[F,I]=p.pts[k];return[P+(F-P)*E,R+(I-R)*E,(F-P)/D,(I-R)/D]},z=(T,L)=>{let k=1/0,D=0,E=0;for(let P=1;P<p.pts.length;P++){const[R,F]=p.pts[P-1],[I,C]=p.pts[P],A=I-R,_=C-F,W=A*A+_*_||1e-6,G=Math.max(0,Math.min(1,((T-R)*A+(L-F)*_)/W)),N=R+A*G,U=F+_*G,Y=Math.hypot(T-N,L-U);if(Y<k){const $=Math.sqrt(W);k=Y,D=M[P-1]+G*$,E=(T-N)*(-_/$)+(L-U)*(A/$)}}return[D,E]};for(let T=n.length-1;T>=0;T--){const L=n[T];if(L.planted)continue;const[k,D]=z(L.x,L.z);k>=w&&k<=v&&Math.abs(D)<=x&&n.splice(T,1)}for(let T=w+1,L=0;T<=v;T+=2,L++){const[k,D,E,P]=b(T);for(const R of[-1,1])for(const F of[0,1,2]){const I=y+L*2+(R>0?1:0)+F*97,C=F===0?3.6+f(I*3.7)*3.4:F===1?7.4+f(I*5.9)*3.2:11.2+f(I*7.1)*3,A=(f(I*9.1)-.5)*1.8,_=k+-P*C*R+E*A,W=D+E*C*R+P*A,G=.95+f(I*11.3)*.35,N=Math.floor(f(I*13.7)*3);g(_,W,G,N,f(I*17.9)*Math.PI*2)}}};m(Do[0],17,46,15,0),m(Do[1],12,48,13,731);{let p=1831565813;const w=()=>(p=p*1664525+1013904223>>>0,p/4294967296),v=16e3;for(let x=0;x<v;x++){const y=-44+w()*88,M=-40+w()*115;if(w()>.55)continue;const S=w(),b=S<.3?"pine":S<.45?"birch":"broadleaf",z=.7+w()*.4,T=1.9*z;if(De(y,M,T))continue;let L=!1;for(const k of n){const D=Math.max(o[k.species],o[b]);if(Math.hypot(k.x-y,k.z-M)<D){L=!0;break}}L||n.push({x:y,z:M,y:Tt(y,M),species:b,scale:z,rotY:w()*Math.PI*2,variant:Math.floor(w()*3),trunkR:(b==="pine"?.42:.36)*z,foliageTint:.2+w()*.65,planted:!1})}}{let p=1374496523;const w=()=>(p=p*1664525+1013904223>>>0,p/4294967296),v=12e3;for(let x=0;x<v;x++){const y=(w()-.5)*(At-4.4),M=(w()-.5)*(At-4.4),S=Fs(y,M);if(S<=0)continue;const b=(as(y/21+7.3,M/21-3.1)-.5)*9,z=Math.max(0,S+b);if(z<Ie){const I=z/Ie;if(w()>ys+(1-ys)*Math.pow(I,1.5))continue}else if(w()>.65)continue;const T=Math.min(1,Lo(y,M)/yn);if(w()>1-Math.pow(T,1.4)*Mn)continue;const L=w(),D=.28+Math.min(1,S/16)*.12,E=L<D?"pine":L<D+.15?"birch":"broadleaf",P=E==="pine"?.6+w()*.7:.55+w()*.5,R=1.9*P;if(De(y,M,R))continue;let F=!1;for(const I of n){const C=Math.max(o[I.species],o[E]);if(Math.hypot(I.x-y,I.z-M)<C){F=!0;break}}F||n.push({x:y,z:M,y:Tt(y,M),species:E,scale:P,rotY:w()*Math.PI*2,variant:Math.floor(w()*3),trunkR:(E==="pine"?.42:.36)*P,foliageTint:.15+w()*.8,planted:!1})}}return n}const Ws=$i();function Vi(n,t,e){for(const s of le)if(Math.abs(n-s.x)<s.hx+e*.4&&Math.abs(t-s.z)<s.hz+e*.4)return!0;if(oa(n,t,e*.5))return!0;for(const s of Te)if(Math.abs(n-s.cx)<s.hx+.25+e*.4&&Math.abs(t-s.cz)<s.hz+.25+e*.4)return!0;if(ia(n,t)<Math.max(.35,e*.5)||ma(n,t,e*.5+.15)||e>.3&&Math.hypot(n-As.x,t-As.z)<As.r)return!0;for(const s of va)if(Math.hypot(n-s.x,t-s.z)<1.5)return!0;return!1}function Ae(n,t,e){const s=[];let o=t;const a=()=>(o=o*1664525+1013904223>>>0,o/4294967296),i=Math.ceil(n*(e.attemptScale??3.4)),r=Math.max(.05,e.minGap),c=new Map,l=(f,u)=>`${f},${u}`,h=f=>{const u=l(Math.floor(f.x/r),Math.floor(f.z/r)),g=c.get(u);g?g.push(f):c.set(u,[f])},d=(f,u)=>{const g=Math.floor(f/r),m=Math.floor(u/r);for(let p=g-1;p<=g+1;p++)for(let w=m-1;w<=m+1;w++){const v=c.get(l(p,w));if(v){for(const x of v)if(Math.hypot(x.x-f,x.z-u)<e.minGap)return!0}}return!1};for(let f=0;f<i&&s.length<n;f++){const u=(a()-.5)*(At-e.margin*2),g=(a()-.5)*(At-e.margin*2);if(Vi(u,g,e.minGap)||e.bias&&!e.bias(u,g,a)||d(u,g))continue;const m={x:u,z:g,y:Tt(u,g),scale:e.scaleMin+a()*(e.scaleMax-e.scaleMin),rotY:a()*Math.PI*2,tint:Math.floor(a()*e.tints)};s.push(m),h(m)}return s}const ke={grassLow:.26,grassMid:.34,grassTall:.52,flowerViolet:.92,flowerWhite:.96,flowerGold:1,fern:1.55};function Fs(n,t){const e=Math.max(0,-40-t),s=Math.max(0,Math.abs(n)-44);return Math.hypot(e,s)}function Re(n,t){return Math.max(0,Math.min(1,(Fs(n,t)-2)/12))}function Ee(n,t){const e=as(n/24+3.7,t/24-1.9),s=as(n/8.5-5.3,t/8.5+8.1);return e*.72+s*.28}const xa=Ae(9e4,625341585,{minGap:ke.grassLow,margin:1,scaleMin:.55,scaleMax:.95,tints:3,attemptScale:5,bias:(n,t,e)=>{let s=1/0;for(const i of Te){const r=Math.max(0,Math.abs(n-i.cx)-i.hx),c=Math.max(0,Math.abs(t-i.cz)-i.hz);s=Math.min(s,Math.hypot(r,c))}const o=s<6?1:.72+.28*Math.max(0,1-(s-6)/18),a=.62+.55*Ee(n,t);return e()<o*(.35+.65*Re(n,t))*a}}),ya=Ae(36e3,2135587861,{minGap:ke.grassMid,margin:1.2,scaleMin:.55,scaleMax:.82,tints:3,attemptScale:5,bias:(n,t,e)=>{const s=.3+1.52*Ee(n,t);return e()<(.45+.55*Re(n,t))*s}}),Ma=Ae(34e3,1759714724,{minGap:ke.grassTall,margin:1.4,scaleMin:.78,scaleMax:1.1,tints:3,attemptScale:4.8,bias:(n,t,e)=>{const s=Math.hypot(n,t)/(At*.5);let o=1/0;for(const r of Te){const c=Math.max(0,Math.abs(n-r.cx)-r.hx),l=Math.max(0,Math.abs(t-r.cz)-r.hz);o=Math.min(o,Math.hypot(c,l))}const a=o<7?1:.45,i=.16+1.64*Ee(n+61,t-43);return e()<Math.min(1,a*(.4+s*.3)*(.3+.7*Re(n,t))*i)}}),ba=Ae(12e3,461845907,{minGap:ke.flowerViolet,margin:1.6,scaleMin:.75,scaleMax:1.2,tints:1,attemptScale:6,bias:(n,t,e)=>{const s=Ee(n+37,t+11),o=.25+1.5*s*s;return e()<(n>0?1:.3)*(.25+.75*Re(n,t))*o}}),Sa=Ae(10800,3432918353,{minGap:ke.flowerWhite,margin:1.6,scaleMin:.75,scaleMax:1.15,tints:1,attemptScale:6,bias:(n,t,e)=>{const s=Ee(n-29,t+53),o=.25+1.5*s*s;return e()<(n<0?1:.3)*(.25+.75*Re(n,t))*o}}),za=Ae(9e3,2246822507,{minGap:ke.flowerGold,margin:1.8,scaleMin:.7,scaleMax:1.1,tints:1,attemptScale:5,bias:(n,t,e)=>{const s=t>0?1:.35,o=1-Re(n,t)*.7,a=Ee(n-71,t-47),i=.25+1.5*a*a;return e()<s*o*i}}),Ta=Ae(9500,3266489909,{minGap:ke.fern,margin:2,scaleMin:.85,scaleMax:1.45,tints:1,attemptScale:5,bias:(n,t,e)=>{const s=Math.max(Math.abs(n),Math.abs(t)),o=s>42&&s<55,a=.3+1.4*Ee(n-19,t+23);return e()<(o?1:.3)*(.3+.7*Re(n,t))*a}});xa.length+ya.length+Ma.length+ba.length+Sa.length+za.length+Ta.length;const Ca=512,dt=Ca/2;function Pa(n){let t=n>>>0;return()=>{t=t+1831565813>>>0;let e=t;return e=Math.imul(e^e>>>15,e|1),e^=e+Math.imul(e^e>>>7,e|61),((e^e>>>14)>>>0)/4294967296}}function xe(n){const t=Pa(n==="pine"?8811:n==="birch"?7733:n==="bamboo"?6644:n==="ivy"?5511:n==="willow"?4422:9922),e=Ca,s=new Uint8Array(e*e*4);for(let c=3;c<s.length;c+=4)s[c]=255;const o=(c,l)=>({ox:c*dt,oy:l*dt}),a=(c,l,h,d,f,u)=>{const g=Math.cos(f),m=Math.sin(f),p=Math.ceil(Math.max(h,d))+1;for(let w=-p;w<=p;w++)for(let v=-p;v<=p;v++){const x=v*g+w*m,y=-v*m+w*g,M=(x/h)**2+(y/d)**2;if(M>1)continue;const S=Math.round(c+v),b=Math.round(l+w);if(S<0||S>=e||b<0||b>=e)continue;const z=(b*e+S)*4,T=Math.min(1,(1-M)*5),L=Math.round(255*T);L>s[z+1]&&(s[z]=u,s[z+1]=L,s[z+2]=0)}},i=(c,l,h,d,f,u)=>{const g=Math.hypot(h-c,d-l),m=Math.max(2,Math.ceil(g));for(let p=0;p<=m;p++){const w=p/m,v=c+(h-c)*w,x=l+(d-l)*w+Math.sin(w*Math.PI)*4;a(v,x,f,f,0,u)}};for(let c=0;c<2;c++)for(let l=0;l<2;l++){const h=c*2+l,{ox:d,oy:f}=o(l,c),u=d+dt*.5,g=f+dt*.5;if(n==="pine"){const m=6+h;for(let p=0;p<m;p++){const w=p/m*Math.PI*2+(t()-.5)*.35+h*.4,v=dt*(.3+t()*.16),x=u+Math.cos(w)*v,y=g+Math.sin(w)*v;i(u,g,x,y,2.2,55);const M=9;for(let S=0;S<M;S++){const b=.12+S/M*.88,z=u+Math.cos(w)*v*b,T=g+Math.sin(w)*v*b;for(const L of[-1,1]){const k=dt*(.085+t()*.055)*(1.15-b*.5),D=w-L*.42,E=z+Math.cos(D)*k*L,P=T+Math.sin(D)*k*L,R=Math.round(150+(1-(T-f)/dt)*90+(t()-.5)*30);a((z+E)/2,(T+P)/2,k*.5,2.4+t()*1.6,D,Math.max(70,Math.min(250,R)))}}}}else if(n==="birch"){const m=6+h%3;for(let p=0;p<m;p++){const w=p/m*Math.PI*2+(t()-.5)*.5+h*.35,v=dt*(.26+t()*.12),x=u+Math.cos(w)*v,y=g+Math.sin(w)*v;i(u,g,x,y,1.8,52);const M=12+h%2*3;for(let S=0;S<M;S++){const b=.15+S/M*.85,z=u+Math.cos(w)*v*b,T=g+Math.sin(w)*v*b,L=S%2===0?1:-1,k=dt*(.03+t()*.045)*(1.1-b*.3),D=z-Math.sin(w)*k*L,E=T+Math.cos(w)*k*L,P=dt*(.03+t()*.022)*(1.05-b*.2),R=P*(.55+t()*.15),F=w+L*(.4+t()*.5)+(t()-.5)*.6,I=Math.round(140+b*100+(t()-.5)*30);a(D,E,P,R,F,Math.max(95,Math.min(255,I)))}}}else if(n==="bamboo"){const m=3+h%2;for(let p=0;p<m;p++){const w=p%2===0?1:-1,v=(t()-.5)*.5+h*.35,x=dt*(.32+t()*.12),y=u+Math.cos(v)*x*w,M=g+Math.sin(v)*x;i(u,g,y,M,1.8,58);const S=9+Math.floor(t()*3);for(let b=0;b<S;b++){const z=.16+b/S*.84,T=u+Math.cos(v)*x*w*z,L=g+Math.sin(v)*x*z,k=b%2===0?1:-1,D=dt*(.02+t()*.03)*(1.1-z*.3),E=T-Math.sin(v)*D*k*w,P=L+Math.cos(v)*D*k*w,R=dt*(.17+t()*.08)*(1.05-z*.2),F=5+t()*2,I=.55+t()*.55,C=(w>0?0:Math.PI)+k*I*.6+(t()-.5)*.4,A=Math.round(170+(1-z)*55+(t()-.5)*25);a(E+Math.cos(C)*R*.45,P+Math.sin(C)*R*.45+R*.18,R*.5,F,C,Math.max(110,Math.min(255,A)))}}}else if(n==="willow"){const m=3+h%2;for(let p=0;p<m;p++){const w=u+(p-(m-1)/2)*dt*.24+(t()-.5)*dt*.04,v=f+dt*(.05+t()*.08),x=dt*(.8+t()*.12),y=(t()-.5)*.2,M=b=>[w+Math.sin(b*2.4+y*7)*dt*.055*b,v+x*b];for(let b=0;b<=26;b++){const[z,T]=M(b/26);a(z,T,1.15,1.15,0,58)}const S=16+Math.floor(t()*6);for(let b=0;b<S;b++){const z=.04+b/S*.94,[T,L]=M(z),k=b%2===0?1:-1,D=Math.PI/2+k*(.55+t()*.42),E=dt*(.085+t()*.035)*(1.02-z*.25),P=4.2+t()*1.8,R=Math.round(185+(1-z)*45+(t()-.5)*22);a(T+Math.cos(D)*E*.5,L+Math.sin(D)*E*.5+E*.3,E*.5,P,D,Math.max(130,Math.min(255,R)))}}}else if(n==="ivy"){const m=h%2===0?3:5,p=dt*(.3+t()*.05),w=(t()-.5)*.5;i(u,g+p*.55,u+Math.sin(w)*p*.9,g+p*1.35,1.6,70);const v=(x,y,M,S)=>{const b=x+w,z=Math.cos(b-Math.PI/2),T=Math.sin(b-Math.PI/2);a(u+z*p*.42*y,g+T*p*.42*y,p*.62*y,p*.3*M,b-Math.PI/2,S)};v(0,1,1,205),v(-52*Math.PI/180,.86,.9,185),v(52*Math.PI/180,.86,.9,185),m===5&&(v(-88*Math.PI/180,.6,.7,170),v(88*Math.PI/180,.6,.7,170)),a(u,g+p*.3,p*.3,p*.22,w,165)}else{const m=5+h%2;for(let p=0;p<m;p++){const w=p/m*Math.PI*2+(t()-.5)*.45+h*.5,v=dt*(.28+t()*.14),x=u+Math.cos(w)*v,y=g+Math.sin(w)*v;i(u,g,x,y,2.8,48);const M=11+h%3*2;for(let S=0;S<M;S++){const b=.14+S/M*.86,z=u+Math.cos(w)*v*b,T=g+Math.sin(w)*v*b,L=S%2===0?1:-1,k=dt*(.035+t()*.055)*(1.1-b*.35),D=z-Math.sin(w)*k*L,E=T+Math.cos(w)*k*L,P=dt*(.055+t()*.038)*(1.05-b*.25),R=P*(.42+t()*.16),F=w+L*(.5+t()*.6)+(t()-.5)*.5,C=Math.round(120+b*110+(t()-.5)*35);a(D,E,P,R,F,Math.max(85,Math.min(255,C)))}}}}const r=new Fa(s,e,e,_a);return r.needsUpdate=!0,r.minFilter=jt,r.magFilter=jt,r.generateMipmaps=!1,r.wrapS=os,r.wrapT=os,r.colorSpace=Xn,r}const $o=()=>({pos:[],nrm:[],uv:[],col:[],idx:[]});function Pt(n,t,e,s,o){const a=$o(),i=n.length,r=f=>{if(i===2)return[n[0][0]+(n[1][0]-n[0][0])*f,n[0][1]+(n[1][1]-n[0][1])*f,n[0][2]+(n[1][2]-n[0][2])*f];const u=f*(i-1),g=Math.min(i-2,Math.floor(u)),m=u-g,p=n[Math.max(0,g-1)],w=n[g],v=n[Math.min(i-1,g+1)],x=n[Math.min(i-1,g+2)],y=m*m,M=y*m,S=(b,z,T,L)=>.5*(2*z+(-b+T)*m+(2*b-5*z+4*T-L)*y+(-b+3*z-3*T+L)*M);return[S(p[0],w[0],v[0],x[0]),S(p[1],w[1],v[1],x[1]),S(p[2],w[2],v[2],x[2])]},c=Math.max(6,(i-1)*5),l=[];for(let f=0;f<=c;f++)l.push(r(f/c));let h=null;for(let f=0;f<=c;f++){const u=f/c,g=l[f],m=l[Math.max(0,f-1)],p=l[Math.min(c,f+1)];let w=p[0]-m[0],v=p[1]-m[1],x=p[2]-m[2];const y=Math.hypot(w,v,x)||1;w/=y,v/=y,x/=y;let M,S,b;if(h){const P=h[0]*w+h[1]*v+h[2]*x;M=h[0]-w*P,S=h[1]-v*P,b=h[2]-x*P}else{const P=Math.abs(v)>.92?1:0,R=Math.abs(v)>.92?0:1;M=v*0-x*R,S=x*P-w*0,b=w*R-v*P}const z=Math.hypot(M,S,b)||1;M/=z,S/=z,b/=z,h=[M,S,b];const T=v*b-x*S,L=x*M-w*b,k=w*S-v*M,D=u<.18?1+(.18-u)*1.9:1,E=(t+(e-t)*u)*D;for(let P=0;P<=s;P++){const R=P/s*Math.PI*2,F=Math.cos(R),I=Math.sin(R),C=M*F+T*I,A=S*F+L*I,_=b*F+k*I;a.pos.push(g[0]+C*E,g[1]+A*E,g[2]+_*E),a.nrm.push(C,A,_),a.uv.push(P/s,u*3.5),a.col.push(o[0],o[1],o[2])}}const d=s+1;for(let f=0;f<c;f++)for(let u=0;u<s;u++){const g=f*d+u,m=g+d;a.idx.push(g,g+1,m,g+1,m+1,m)}return a}function cs(n){const t=$o();for(const e of n){const s=t.pos.length/3;t.pos.push(...e.pos),t.nrm.push(...e.nrm),t.uv.push(...e.uv),t.col.push(...e.col);for(const o of e.idx)t.idx.push(o+s)}return t}function ls(n){const t=new It;return t.setAttribute("position",new wt(n.pos,3)),t.setAttribute("normal",new wt(n.nrm,3)),t.setAttribute("uv",new wt(n.uv,2)),t.setAttribute("color",new wt(n.col,3)),t.setIndex(n.idx),t.computeBoundingSphere(),t}const hs=()=>({pos:[],nrm:[],uv:[],off:[],idx:[]}),Bs=2.399963229728653,tt=n=>{const t=Math.sin(n*127.1)*43758.5453;return t-Math.floor(t)};function ce(n,t,e,s,o,a,i,r,c,l,h){const d=n.pos.length/3,f=Math.cos(c),u=Math.sin(c),g=l%2*.5,m=Math.floor(l/2)*.5,p=[[-.5,-.42],[.5,-.42],[.5,.42],[-.5,.42]],w=[[g,m+.5],[g+.5,m+.5],[g+.5,m],[g,m]];for(let v=0;v<4;v++)n.pos.push(t,e,s),n.nrm.push(o,a,i),n.uv.push(w[v][0],w[v][1]),n.off.push((p[v][0]*f-p[v][1]*u)*r,(p[v][0]*u+p[v][1]*f)*r,h);n.idx.push(d,d+1,d+2,d,d+2,d+3)}function Xi(n){const t=n===0?1.28:n===1?1.08:.94,e=n===0?.88:n===1?1.06:1.24,s=n===0?.12:n===1?-.16:.18,o=n===0?.08:n===1?-.1:.06,a=n*29.7+3.1,i=[.115,.098,.082],r=[Pt([[0,-1.2,0],[s*.6,7.2*t,o*.5],[s*.25,15.6*t,-o*.2]],.36*e,.035,7,i)],c=hs(),l=11;for(let d=0;d<l;d++){const f=d/(l-1),u=(4.6+f*11.6)*t,g=.82+tt(a+d*17.3)*.36,m=(Math.pow(1-f,1.08)*3.05+.24)*e*g,p=Math.max(4,Math.round(9-f*5)),w=s*(.6*(1-Math.abs(f-.5)*1.4)),v=o*(.5*(1-f));for(let x=0;x<p;x++){const y=x/p*Math.PI*2+d*Bs+(tt(a+d*41+x*7)-.5)*.42,M=Math.cos(y),S=Math.sin(y),b=m*(.78+tt(a+d*53+x*11)*.42),z=-(.55+tt(a+d*19+x*5)*.45)*(.95-f*.55);d<5&&x%3===0&&r.push(Pt([[w,u,v],[w+M*b*.52,u-z*.42,v+S*b*.52],[w+M*b*.92,u-z*.88,v+S*b*.92]],.095*(1-f*.6),.025,4,i));const T=f>.75?1:f>.45?2:3;for(let L=0;L<T;L++){const k=T===1?.65:.36+L/(T-1)*.66,D=w+M*b*k,E=u-z*k*k+(tt(a+d*71+x*13+L)-.45)*.28,P=v+S*b*k,R=(1.38+(1-f)*1.08)*(.82+tt(a+d*31+x*17+L)*.38)*(L===T-1?.92:1.06),F=(tt(a+d*89+x*23+L)-.5)*1.15,I=Math.floor(tt(a+d*61+x*29+L*5)*4),C=M*.72,A=.42+f*.38-(1-k)*.25,_=S*.72,W=Math.hypot(C,A,_)||1,G=Math.max(.28,Math.min(1,.34+k*.48+f*.28));ce(c,D,E,P,C/W,A/W,_/W,R,F,I,G)}}}const h=15.6*t;return ce(c,s*.25,h,-o*.2,0,1,0,1.15,0,0,1),{trunk:ls(cs(r)),cards:us(c)}}function Aa(n){const t=n===0?1.05:n===1?1.2:.94,e=n===0?1.04:n===1?.9:1.22,s=(n-1)*.26,o=10+n*17.3,a=[.098,.082,.07],i=[Pt([[0,-1,0],[s*.7,3.6*t,.12],[s*.4,7.6*t,.05]],.34,.13,7,a),Pt([[s*.5,4.4*t,.08],[.8*e,6*t,.42],[1.42*e,8*t,.74]],.12,.04,5,a),Pt([[s*.5,4.8*t,.04],[-.74*e,6.4*t,-.36],[-1.36*e,8.3*t,-.7]],.11,.04,5,a),Pt([[s*.4,5.3*t,.06],[.22,6.9*t,-.7*e],[.42,8.6*t,-1.24*e]],.1,.035,5,a),Pt([[s*.4,5.7*t,.04],[-.28,7.2*t,.72*e],[-.52,8.9*t,1.18*e]],.09,.035,5,a)],r=[[s*.3,8.2*t,0,2.15*e,1.58,2.05*e,40],[1.5*e,7.2*t,.76,1.7*e,1.28,1.66*e,30],[-1.42*e,7.4*t,-.72,1.72*e,1.3,1.66*e,30],[.38,7.9*t,-1.24*e,1.58*e,1.2,1.54*e,26],[-.48,8.1*t,1.18*e,1.56*e,1.18,1.52*e,26],[.16*(n-1),9.5*t,-.25,1.46*e,1.12,1.42*e,22]],c=hs(),l=1.58;return r.forEach((h,d)=>{const[f,u,g,m,p,w,v]=h;for(let x=0;x<v;x++){const M=1-2*((x+.5)/v),S=Math.sqrt(Math.max(0,1-M*M)),b=x*Bs+d*1.3+o,z=Math.cos(b)*S,T=M,L=Math.sin(b)*S,k=.72+tt(d*37+x+o)*.34,D=f+z*m*k,E=u+T*p*k,P=g+L*w*k,R=(l+tt(d*13+x+o)*.48)*(.74+(1-d*.08)*.36),F=tt(d*53+x+o)*Math.PI*2,I=Math.floor(tt(d*71+x*11+o)*4),C=z,A=T*.85+.15,_=L,W=Math.hypot(C,A,_)||1,G=Math.max(.25,Math.min(1,(k-.52)*1.45+(T*.5+.5)*.35));ce(c,D,E,P,C/W,A/W,_/W,R,F,I,G)}}),{trunk:ls(cs(i)),cards:us(c)}}function ka(n){const t=n===0?1.06:n===1?1.2:.94,e=n===0?.96:n===1?.84:1.08,s=(n-1)*.3,o=40+n*23.7,a=[.46,.45,.41],i=[Pt([[0,-.9,0],[s*.5,4.8*t,.14],[s*.2,9.4*t,-.05]],.26,.03,6,a),Pt([[s*.4,4.4*t,.1],[.62*e,6.2*t,.4],[1.15*e,7.9*t,.62]],.075,.022,4,a),Pt([[s*.4,5*t,.06],[-.58*e,6.8*t,-.34],[-1.05*e,8.4*t,-.6]],.07,.022,4,a),Pt([[s*.3,5.6*t,.05],[.18,7.2*t,-.66*e],[.38,8.8*t,-1.1*e]],.065,.02,4,a),Pt([[s*.3,6.1*t,.04],[-.24,7.6*t,.6*e],[-.44,9.1*t,1*e]],.06,.02,4,a)],r=[[s*.25,8.6*t,0,1.38*e,1.62,1.34*e,26],[.88*e,7.6*t,.5,.78*e,1.3,.74*e,18],[-.82*e,7.9*t,-.44,.8*e,1.34,.75*e,18],[.3,7.6*t,-.85*e,.8*e,1.15,.76*e,14],[-.34,9.9*t,.3,.92,1.1,.88,12]],c=hs(),l=1.32;return r.forEach((h,d)=>{const[f,u,g,m,p,w,v]=h;for(let x=0;x<v;x++){const M=1-2*((x+.5)/v),S=Math.sqrt(Math.max(0,1-M*M)),b=x*Bs+d*1.3+o,z=Math.cos(b)*S,T=M,L=Math.sin(b)*S,k=.72+tt(d*37+x+o)*.34,D=f+z*m*k,E=u+T*p*k,P=g+L*w*k,R=(l+tt(d*13+x+o)*.42)*(.76+(1-d*.08)*.34),F=tt(d*53+x+o)*Math.PI*2,I=Math.floor(tt(d*71+x*11+o)*4),C=z,A=T*.85+.15,_=L,W=Math.hypot(C,A,_)||1,G=Math.max(.25,Math.min(1,(k-.52)*1.45+(T*.5+.5)*.35));ce(c,D,E,P,C/W,A/W,_/W,R,F,I,G)}}),{trunk:ls(cs(i)),cards:us(c)}}function Zi(n){const t=n===0?1:n===1?1.14:.9,e=Pa(2816+n*37),s=[],o=hs(),a=9+n*2,i=5;for(let r=0;r<a;r++){const c=e()*Math.PI*2,l=Math.sqrt(e())*.5,h=Math.cos(c)*l,d=Math.sin(c)*l,f=(6.2+e()*3.2)*t,u=(.3+l/.5*1.1)*(.5+e()*.8),g=c+(e()-.5)*.9,m=Math.cos(g)*u,p=Math.sin(g)*u,w=.042+e()*.02,v=.82+e()*.32,x=$o(),y=13+Math.floor(e()*4),M=e()*6.28,S=C=>[h+m*Math.pow(C,1.7)+Math.sin(C*4.2+M)*.05*C,f*C,d+p*Math.pow(C,1.7)+Math.cos(C*3.6+M)*.05*C],b=C=>w*(1-.7*Math.pow(C,.9)),z=[],T=[.085*v,.105*v,.032*v],L=[.17*v,.19*v,.06*v],k=C=>{const A=Math.min(1,Math.max(0,(C-.15)/.7));return[T[0]+(L[0]-T[0])*A,T[1]+(L[1]-T[1])*A,T[2]+(L[2]-T[2])*A]},D=C=>{const A=k(C);return[A[0]*.5+.012,A[1]*.5+.01,A[2]*.5+.004]};z.push({t:0,rk:1.14,col:k(0)});for(let C=1;C<=y;C++){const A=C/(y+1);z.push({t:Math.max(0,A-.011),rk:1,col:k(A)}),z.push({t:A,rk:1.34,col:D(A)}),z.push({t:Math.min(1,A+.011),rk:1,col:k(A)})}z.push({t:1,rk:.92,col:k(1)});for(const C of z){const[A,_,W]=S(C.t),G=Math.max(.006,b(C.t)*C.rk);for(let N=0;N<=i;N++){const U=N/i*Math.PI*2,Y=Math.sin(U),$=Math.cos(U);x.pos.push(A+$*G,_,W+Y*G),x.nrm.push($,.1,Y),x.uv.push(N/i,C.t*4),x.col.push(C.col[0],C.col[1],C.col[2])}}const E=i+1;for(let C=0;C<z.length-1;C++)for(let A=0;A<i;A++){const _=C*E+A,W=_+E;x.idx.push(_,_+1,W,_+1,W+1,W)}s.push(x);const P=7+Math.floor(e()*3);for(let C=0;C<P;C++){const A=.46+C/P*.5+(e()-.5)*.05,[_,W,G]=S(Math.min(1,A)),N=e()*Math.PI*2,U=.15+e()*.45,Y=_+Math.cos(N)*U,$=W+(e()-.5)*.25,nt=G+Math.sin(N)*U,rt=(1.05+e()*.55)*(.92+t*.12),yt=e()*Math.PI*2,mt=Math.floor(e()*4),zt=Math.cos(N)*.55,K=.62+A*.25,kt=Math.sin(N)*.55,ct=Math.hypot(zt,K,kt)||1,Rt=Math.max(.3,Math.min(1,.32+A*.42+U*.5));ce(o,Y,$,nt,zt/ct,K/ct,kt/ct,rt,yt,mt,Rt)}const[R,F,I]=S(1);ce(o,R,F-.15,I,.35,.82,.35,1.15+e()*.3,e()*Math.PI*2,Math.floor(e()*4),1)}return{trunk:ls(cs(s)),cards:us(o)}}function ji(n){const t=n===0?1:n===1?1.1:.92,e=n===0?1:n===1?1.14:.9,s=(n-1)*.3,o=50+n*13.7,a=[.1,.085,.072],i=[Pt([[0,-1,0],[s*.5,2.4*t,.06],[s,4.3*t,.02]],.34,.17,7,a)],r=6;for(let d=0;d<r;d++){const f=d/r*Math.PI*2+n*.5+(tt(o+d*7.3)-.5)*.4,u=Math.cos(f),g=Math.sin(f),m=(2+tt(o+d*3.1)*.8)*e,p=(3.9+tt(o+d*5.7)*.8)*t,w=(6+tt(o+d*9.9)*.9)*t;i.push(Pt([[s*.8,p,.04],[u*m*.5,p+(w-p)*.95,g*m*.5],[u*m,w-.4,g*m]],.105,.032,5,a))}const c=hs(),l=18;for(let d=0;d<l;d++){const u=1-2*((d+.5)/l),g=Math.sqrt(Math.max(0,1-u*u)),m=d*Bs+o,p=Math.cos(m)*g*1.7*e+s*.6,w=6.9*t+u*.62,v=Math.sin(m)*g*1.7*e,x=1.3+tt(o+d*11)*.3,y=tt(o+d*13)*Math.PI*2,M=Math.floor(tt(o+d*17)*4),S=Math.cos(m)*g,b=u*.5+.72,z=Math.sin(m)*g,T=Math.hypot(S,b,z)||1;ce(c,p,w,v,S/T,b/T,z/T,x,y,M,.85)}const h=24;for(let d=0;d<h;d++){const f=d/h*Math.PI*2+(tt(o+d*21.7)-.5)*.35,u=Math.cos(f),g=Math.sin(f),m=(1.7+tt(o+d*5.3)*1.2)*e,p=(7.1+(tt(o+d*8.9)-.5)*.6)*t,w=(1.9+tt(o+d*4.1)*.8)*t,v=Math.max(2,p-w),x=Math.max(3,Math.round(v/.72)),y=(tt(o+d*6.1)-.5)*.18;for(let M=0;M<x;M++){const S=(M+.5)/x,b=m*(1+S*.12),z=u*b+Math.sin(f*3.1+S*2)*y,T=p-v*S,L=g*b+Math.cos(f*2.7+S*2.4)*y,k=(1.55+tt(o+d*31+M*7)*.35)*(.92+S*.12),D=(tt(o+d*37+M*11)-.5)*.5,E=Math.floor(tt(o+d*41+M*13)*4),P=u*.8,R=.34-S*.26,F=g*.8,I=Math.hypot(P,R,F)||1,C=Math.max(.45,Math.min(1,.95-S*.5+tt(o+d*43+M)*.08));ce(c,z,T,L,P/I,R/I,F/I,k,D,E,C)}}return{trunk:ls(cs(i)),cards:us(c)}}function us(n){const t=new It;return t.setAttribute("position",new wt(n.pos,3)),t.setAttribute("normal",new wt(n.nrm,3)),t.setAttribute("uv",new wt(n.uv,2)),t.setAttribute("aCardOff",new wt(n.off,3)),t.setIndex(n.idx),t.computeBoundingSphere(),t}const Vo=`
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uWindTime;

/**
 * 树在风里的弯曲偏移。
 *
 * p 是**树局部空间**的顶点（不是世界坐标）；instXZ 是该实例的世界 XZ，
 * 只用来做相位。返回偏移后的位置，调用方直接赋回 transformed。
 */
vec3 fpsTreeBend(vec3 p, vec2 instXZ) {
  if (uWindStrength <= 0.0005) return p;

  float kW = clamp((p.y - 1.2) / 3.2, 0.0, 1.0);
  kW *= kW;

  float phase = instXZ.x * 0.19 + instXZ.y * 0.23;
  float sway = sin(uWindTime * 1.35 + phase) * 0.62
             + sin(uWindTime * 2.95 + phase * 1.7) * 0.38;

  p.xz += uWindDir * ((sway + 1.8) * uWindStrength * kW);
  return p;
}
`;function Ra(n,t){n.onBeforeCompile=e=>{e.uniforms.uWindDir={value:t.dir},e.uniforms.uWindStrength={value:t.strength},e.uniforms.uWindTime={value:t.time},n.userData.treeWindUniforms=e.uniforms,e.vertexShader=e.vertexShader.replace("#include <common>",`#include <common>
${Vo}`).replace("#include <begin_vertex>",`#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 windInstXZ = instanceMatrix[3].xz;
        #else
          vec2 windInstXZ = vec2(0.0);
        #endif
        transformed = fpsTreeBend(transformed, windInstXZ);`)},n.customProgramCacheKey=()=>"tree-bark-wind"}const Ge={pine:{shadow:new B(.0135,.033,.027),mid:new B(.03,.0705,.0525),lit:new B(.053,.118,.085)},broadleaf:{shadow:new B(.018,.033,.018),mid:new B(.04,.075,.0345),lit:new B(.072,.125,.052)},birch:{shadow:new B(.0165,.03,.012),mid:new B(.042,.076,.03),lit:new B(.082,.128,.047)},bamboo:{shadow:new B(.018,.034,.012),mid:new B(.048,.085,.026),lit:new B(.098,.15,.043)},willow:{shadow:new B(.019,.037,.014),mid:new B(.05,.092,.032),lit:new B(.105,.165,.055)}};function Ne(n,t,e,s,o,a,i){n.map=t,n.transparent=!1,n.side=lt,n.alphaTest=.01,n.onBeforeCompile=r=>{r.uniforms.uLeafAtlas={value:t},r.uniforms.uColShadow={value:e.shadow},r.uniforms.uColMid={value:e.mid},r.uniforms.uColLit={value:e.lit},r.uniforms.uSeasonTint={value:o.tint},r.uniforms.uLeafKeep={value:o.keep},r.uniforms.uAccentColor={value:o.accentColor},r.uniforms.uAccentStart={value:o.accentStart},r.uniforms.uAccentAmount={value:o.accentAmount},r.uniforms.uWindDir={value:a.dir},r.uniforms.uWindStrength={value:a.strength},r.uniforms.uWindTime={value:a.time},r.uniforms.uSunDirW={value:i.dir},r.uniforms.uSunColorK={value:i.colorK},n.userData.foliageUniforms=r.uniforms,r.vertexShader=r.vertexShader.replace("#include <common>",`#include <common>
        attribute vec3 aCardOff;
        /**
         * 每棵树的叶色偏移 0~1（由 TreeDef.foliageTint 生成）。
         * 缺省几何没有这个属性时 WebGL 给 0 —— 即"冷深绿"，
         * 不会出现全黑或 NaN。
         */
        attribute float aFoliageTint;
        /**
         * 蓝花楹标记（0/1，来自 TreeDef.blossom）。
         * 与 aFoliageTint 同一条实例流，不参与色阶查表 ——
         * 只用来看"这棵树要不要整冠铺花色"。
         */
        attribute float aBlossom;
        /** 风：方向 / 位移 / 时间的 uniform 与弯曲函数（与树干共用一份） */
        ${Vo}
        varying vec3 vCardNrm;
        varying float vInnerAO;
        varying float vTint;
        varying float vBlossom;
        /** 卡片中心的世界坐标（透光的方向判定用） */
        varying vec3 vCardWorld;
        /**
         * 每张卡一个稳定的随机数（0~1），供季节做"整卡剔除"。
         *
         * 种子必须掺入**实例的世界位置**：只用 aCardOff.xy 的话，
         * 同一变体的所有树会算出同一组随机数 → 每棵树掉的是同一批位置的
         * 卡片，远看像所有树共用一张"冬天剪影"。
         */
        varying float vCardRand;`).replace("#include <begin_vertex>",`#include <begin_vertex>
        // 法线转到世界空间，供片元做"朝上程度"判定
        vCardNrm = normalize(mat3(modelMatrix) * objectNormal);
        vInnerAO = aCardOff.z;
        vTint = aFoliageTint;
        vBlossom = aBlossom;
        #ifdef USE_INSTANCING
          vec3 vInstPos = instanceMatrix[3].xyz;
        #else
          vec3 vInstPos = vec3(0.0);
        #endif
        vCardRand = fract(sin(dot(aCardOff.xy + vInstPos.xz, vec2(12.9898, 78.233))) * 43758.5453);

        /**
         * 风：树冠跟着树干一起弯。
         *
         * 位移场在 treeWind.ts，树干材质调的是**同一个函数**——
         * 两边各写一份会出现"树冠平移、树干不动"，也就是用户看到的
         * "树叶整体离开树干"。这里只负责把实例位置传进去做相位。
         *
         * 再加一层**逐卡颤动**：弯曲是整棵树级别的低频动作，
         * 叶片之间还需要各自的小幅高频抖动（阵风扫过时叶面翻动的观感）。
         * 幅度乘 uWindStrength，无风时必须完全静止 ——
         * 设置里拖到最小却还在动，就是假生效。
         */
        transformed = fpsTreeBend(transformed, vec2(vInstPos.x, vInstPos.z));
        float cardFlutter = uWindStrength * vCardRand;
        transformed += vec3(
          sin(uWindTime * 3.7 + aCardOff.x * 3.1 + aCardOff.y * 2.3),
          sin(uWindTime * 5.1 + aCardOff.y * 2.7 + aCardOff.x * 1.3) * 0.5,
          cos(uWindTime * 3.3 + aCardOff.x * 2.3 + aCardOff.y * 2.9)
        ) * (0.22 * cardFlutter);

        /**
         * 卡片中心的世界坐标（透光的方向判定用）。
         * 必须在实例矩阵之后取 —— 与"坑 1"同一个原因。
         */
        vec4 cardWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          cardWorld = instanceMatrix * cardWorld;
        #endif
        vCardWorld = (modelMatrix * cardWorld).xyz;`).replace("#include <project_vertex>",`vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        mvPosition.xy += aCardOff.xy;
        gl_Position = projectionMatrix * mvPosition;`),r.fragmentShader=r.fragmentShader.replace("#include <common>",`#include <common>
        uniform sampler2D uLeafAtlas;
        uniform vec3 uColShadow;
        uniform vec3 uColMid;
        uniform vec3 uColLit;
        uniform vec3 uSeasonTint;
        uniform float uLeafKeep;
        uniform vec3 uAccentColor;
        uniform float uAccentStart;
        uniform float uAccentAmount;
        uniform vec3 uSunDirW;
        uniform vec3 uSunColorK;
        varying vec3 vCardNrm;
        varying float vInnerAO;
        varying float vTint;
        varying float vBlossom;
        varying vec3 vCardWorld;
        varying float vCardRand;`).replace("#include <color_fragment>",`#include <color_fragment>
        {
          /**
           * 季节落叶：**整卡剔除**。
           *
           * 冬天阔叶树只剩 30% 的卡片 —— 视觉上是"叶子掉光了，剩下枝干
           * 和几片残叶"，而不是"所有叶子变小"（后者看起来像树生病了）。
           * 松树常绿，keep = 0.9，只掉少量老针。
           *
           * discard 放在采样之前：被剔掉的卡片不应该付出贴图采样成本，
           * 而树冠的 overdraw 恰恰是这类场景最贵的一项。
           */
          if (vCardRand > uLeafKeep) discard;

          vec4 leafTex = texture2D(uLeafAtlas, vMapUv);

          /**
           * 假 NdotL：只用卡的朝上程度。
           *
           * 不能用真正的光照方向算 —— billboard 的法线是人为给的，
           * 与真实光角无关，用真实光照会让整片树冠随太阳角度整体跳变。
           * cel shading 要的恰恰是"明暗关系稳定"。
           */
          float upness = clamp(vCardNrm.y * 0.5 + 0.5, 0.0, 1.0);
          float shade = clamp((upness * 0.62 + 0.22) * vInnerAO, 0.0, 1.0);

          // 叶图集 R 通道：同一张卡内的叶片明暗差（避免整张卡一个色）
          float leafMicro = 0.80 + 0.36 * leafTex.r;

          // 三档插值：先 shadow→mid，再 mid→lit
          float tMid = smoothstep(0.20, 0.38, shade);
          float tLit = smoothstep(0.56, 0.72, shade);

          vec3 col = mix(uColShadow, uColMid, tMid);
          col = mix(col, uColLit, tLit);

          /**
           * 每棵树的叶色偏移（用户："树叶的颜色能多种吗"）。
           *
           * 五档色阶：冷青绿 → 深绿 → 基准 → 黄绿 → 橙金。乘在反照率上，
           * 所以明暗关系（cel 三档）完全不受影响 —— 只是换个色相。
           *
           * 为什么是"乘一个 tint"而不是"换一套 palette"：
           * palette 换掉会把 shadow/mid/lit 三档的比例也改掉，
           * 树与树之间会出现"有的树像塑料、有的树像实物"；
           * 乘 tint 保证所有树的明暗结构一致，只有色相不同。
           *
           * 五档而不是四档（用户："春夏秋的植被颜色多一点"）：
           * 四档时相邻两棵树最多差 20% 色相，远看仍像同一片林；
           * 五档把两端拉开（冷青到橙金跨了 40%），林相才有"几棵树不同"
           * 的层次。再往上加档收益很小 —— 除非改变每棵树的构图，
           * 否则颜色差异会被距离与雾吃掉。
           */
          vec3 tintA = vec3(0.70, 0.98, 0.96); // 冷青绿（背阴/松林感）
          vec3 tintB = vec3(0.86, 1.02, 0.86); // 深绿
          vec3 tintC = vec3(1.00, 1.00, 1.00); // 基准（原配色）
          vec3 tintD = vec3(1.18, 1.06, 0.62); // 黄绿（开始转色）
          vec3 tintE = vec3(1.40, 0.90, 0.40); // 橙金（将落）
          vec3 tint;
          if (vTint < 0.22) tint = mix(tintA, tintB, vTint / 0.22);
          else if (vTint < 0.48) tint = mix(tintB, tintC, (vTint - 0.22) / 0.26);
          else if (vTint < 0.72) tint = mix(tintC, tintD, (vTint - 0.48) / 0.24);
          else tint = mix(tintD, tintE, (vTint - 0.72) / 0.28);

          diffuseColor.rgb = col * leafMicro * tint * uSeasonTint;

          /**
           * ---- 强调树：春天樱花 / 秋天红枫（用户："春天有樱花树，秋天有枫树"）----
           *
           * ## 为什么是"重着色"而不是"再乘一个 tint"
           *
           * 樱花粉的绿通道必须**低于**红通道，而基础配色是绿主导的
           * （lit 只有 0.072/0.125/0.052）—— 乘法只能把某一通道压下去，
           * 压不出"红比绿高两倍"。所以直接给一个绝对色，
           * 再按 cel 的相对亮度（k）铺出三档明暗：
           *
           *   k = 0.30（阴影） / 0.62（中间调） / 1.00（受光）
           *
           * 这个比例与 palette 的 shadow≈lit×0.25 / mid≈lit×0.60 对齐，
           * 于是强调树的立体感和旁边的普通树完全一致，
           * 不会出现"樱花树像一块平色贴纸"。
           *
           * 阈值判定用 vTint（每棵树的固定偏移），所以同一棵树
           * 在整个季节里都是樱花 / 枫，不会随视角闪烁。
           */
          float kShade = mix(0.30, 0.62, tMid);
          kShade = mix(kShade, 1.00, tLit);
          float accentW = smoothstep(uAccentStart, uAccentStart + 0.08, vTint) * uAccentAmount;
          vec3 accented = uAccentColor * kShade * leafMicro;
          diffuseColor.rgb = mix(diffuseColor.rgb, accented, accentW);

          /**
           * ---- 花树：整冠叠绝对色（1 = 蓝花楹紫，2 = 海棠粉）----
           *
           * 紫色与粉色都不可能从绿色树冠"乘"出来（缺蓝光通道），
           * 所以和樱花/枫同一手法：在色阶/季节之后叠**绝对色**，
           * 只乘 cel 明暗 kShade 与叶图集的微观明暗 leafMicro
           * （保住叶片质感）。排在 accent 之后：春樱秋枫先改色，
           * 花色最后覆盖整冠，花树在四季里都不被季节强调色串掉。
           *
           * ## 为什么用"编码值"而不是再加一个 attribute
           *
           * aBlossom 从 0/1 标记扩成 0/1/2 的花种编码：同一份实例流、
           * 同一个 varying、多一次比较，零额外带宽。再加一条 attribute
           * 要为每棵树多传一个 float，还要改深度材质那套顶点声明 ——
           * 花种是**离散枚举**，本来就不需要连续通道。
           *
           * 蓝花楹线性反照率取偏蓝的紫罗兰（sRGB 约 #8261cc）；
           * 海棠取偏暖的玫瑰粉（sRGB 约 #b8455f）—— 真实海棠是
           * "深粉红花梗 + 浅粉白花冠"，远景里读到的是前者压着后者，
           * 给太浅的白粉会在暖光下直接过曝成一团白雾。
           */
          float jacW = smoothstep(0.50, 0.90, vBlossom) * (1.0 - smoothstep(1.50, 1.90, vBlossom));
          float appleW = smoothstep(1.50, 1.90, vBlossom);
          vec3 jacCol = vec3(0.22, 0.12, 0.60) * kShade * leafMicro;
          vec3 appleCol = vec3(0.58, 0.17, 0.28) * kShade * leafMicro;
          diffuseColor.rgb = mix(diffuseColor.rgb, jacCol, jacW);
          diffuseColor.rgb = mix(diffuseColor.rgb, appleCol, appleW);

          /**
           * 每张卡的小亮度差（0.90~1.10）。
           *
           * cel 三档 + 叶图集明暗管的是"一张卡内部"，而树冠由
           * 170+ 张卡组成 —— 如果每张卡的平均亮度完全一样，
           * 近看树冠像一块平滑的色饼。三维噪声太贵，逐卡随机最划算。
           */
          diffuseColor.rgb *= 0.90 + 0.20 * vCardRand;
        }`).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
        {
          vec3 cardView = normalize(cameraPosition - vCardWorld);
          float backlit = pow(clamp(dot(cardView, -normalize(uSunDirW)), 0.0, 1.0), 3.0);
          float thin = 0.35 + 0.65 * clamp(vCardNrm.y * 0.5 + 0.5, 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * uSunColorK * (backlit * thin);
        }`).replace("#include <alphatest_fragment>",`{
          float camDist = length(vViewPosition);
          float cut = mix(0.42, 0.20, smoothstep(28.0, 150.0, camDist));
          float mask = texture2D(uLeafAtlas, vMapUv).g;
          if (mask < cut) discard;
          diffuseColor.a = 1.0;
        }`)},n.customProgramCacheKey=()=>`foliage-${s}`,n.needsUpdate=!0}function Ea(n,t,e){const s=new Ga({depthPacking:Na,side:lt});return s.alphaMap=n,s.alphaTest=.35,s.onBeforeCompile=o=>{o.uniforms.uWindDir={value:e.dir},o.uniforms.uWindStrength={value:e.strength},o.uniforms.uWindTime={value:e.time},s.userData.foliageDepthUniforms=o.uniforms,o.vertexShader=o.vertexShader.replace("#include <common>",`#include <common>
        attribute vec3 aCardOff;
        ${Vo}`).replace("#include <begin_vertex>",`#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 vInstPosD = instanceMatrix[3].xyz;
        #else
          vec3 vInstPosD = vec3(0.0);
        #endif
        transformed = fpsTreeBend(transformed, vec2(vInstPosD.x, vInstPosD.z));`).replace("#include <project_vertex>",`vec4 mvPosition = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;
        mvPosition.xy += aCardOff.xy;
        gl_Position = projectionMatrix * mvPosition;`)},s.customProgramCacheKey=()=>`foliage-depth-${t}`,s}const Xe=["pine","broadleaf","birch","bamboo","willow"];class qi{constructor(t=2048){this.shadowMapSizeHint=t,this.root.name="vegetation",this.build()}root=new pt;slots=[];disposables=[];leafSeason={pine:{tint:new B(1,1,1),keep:1,accentColor:new B,accentStart:1,accentAmount:0},broadleaf:{tint:new B(1,1,1),keep:1,accentColor:new B,accentStart:1,accentAmount:0},birch:{tint:new B(1,1,1),keep:1,accentColor:new B,accentStart:1,accentAmount:0},bamboo:{tint:new B(1,1,1),keep:1,accentColor:new B,accentStart:1,accentAmount:0},willow:{tint:new B(1,1,1),keep:1,accentColor:new B,accentStart:1,accentAmount:0}};leafMats={};barkMats={};wind={dir:new vt(.94,.34).normalize(),strength:0,time:0};sun={dir:new B(.36,.72,.49).normalize(),colorK:new B(.4,.36,.28)};depthMats={};track(t){return this.disposables.push(t),t}build(){for(const d of Xe)for(const f of[0,1,2]){const u=Ws.filter(g=>g.species===d&&g.variant===f);this.slots.push({species:d,variant:f,instances:u,trunkMesh:null,cardMesh:null})}const t={pine:this.track(xe("pine")),broadleaf:this.track(xe("broadleaf")),birch:this.track(xe("birch")),bamboo:this.track(xe("bamboo")),willow:this.track(xe("willow"))},e={},s={};for(const d of this.slots){if(d.instances.length===0)continue;const f=`${d.species}-${d.variant}`,u=d.species==="pine"?Xi(d.variant):d.species==="birch"?ka(d.variant):d.species==="bamboo"?Zi(d.variant):d.species==="willow"?ji(d.variant):Aa(d.variant);e[f]=this.track(u.trunk),s[f]=this.track(u.cards)}const o={pine:this.track(new O({vertexColors:!0,roughness:.92,metalness:0})),broadleaf:this.track(new O({vertexColors:!0,roughness:.9,metalness:0})),birch:this.track(new O({vertexColors:!0,roughness:.88,metalness:0})),bamboo:this.track(new O({vertexColors:!0,roughness:.55,metalness:0})),willow:this.track(new O({vertexColors:!0,roughness:.88,metalness:0}))};for(const d of Xe)Ra(o[d],this.wind),this.barkMats[d]=o[d];const a={pine:this.track(new O({roughness:.86,metalness:0})),broadleaf:this.track(new O({roughness:.84,metalness:0})),birch:this.track(new O({roughness:.82,metalness:0})),bamboo:this.track(new O({roughness:.78,metalness:0})),willow:this.track(new O({roughness:.8,metalness:0}))};Ne(a.pine,t.pine,Ge.pine,"pine",this.leafSeason.pine,this.wind,this.sun),Ne(a.broadleaf,t.broadleaf,Ge.broadleaf,"broadleaf",this.leafSeason.broadleaf,this.wind,this.sun),Ne(a.birch,t.birch,Ge.birch,"birch",this.leafSeason.birch,this.wind,this.sun),Ne(a.bamboo,t.bamboo,Ge.bamboo,"bamboo",this.leafSeason.bamboo,this.wind,this.sun),Ne(a.willow,t.willow,Ge.willow,"willow",this.leafSeason.willow,this.wind,this.sun),this.leafMats.pine=a.pine,this.leafMats.broadleaf=a.broadleaf,this.leafMats.birch=a.birch,this.leafMats.bamboo=a.bamboo,this.leafMats.willow=a.willow;for(const d of Xe)this.depthMats[d]=this.track(Ea(t[d],d,this.wind));const i=new Gt,r=new re,c=new B,l=new B,h=new B(0,1,0);for(const d of this.slots){if(d.instances.length===0)continue;const f=`${d.species}-${d.variant}`,u=d.instances.length,g=new ot(e[f],o[d.species],u),m=new ot(s[f],a[d.species],u);g.name=`tree-trunk-${f}`,m.name=`tree-crown-${f}`;const p=new Float32Array(u);for(let x=0;x<u;x++)p[x]=d.instances[x].foliageTint;s[f].setAttribute("aFoliageTint",new Ke(p,1));const w=new Float32Array(u);for(let x=0;x<u;x++)w[x]=d.instances[x].blossom??0;s[f].setAttribute("aBlossom",new Ke(w,1));for(let x=0;x<u;x++){const y=d.instances[x];c.set(y.x,y.y,y.z),r.setFromAxisAngle(h,y.rotY),l.set(y.scaleXZ??y.scale,y.scaleY??y.scale,y.scaleXZ??y.scale),i.compose(c,r,l),g.setMatrixAt(x,i),m.setMatrixAt(x,i)}g.instanceMatrix.needsUpdate=!0,m.instanceMatrix.needsUpdate=!0,g.castShadow=!0,g.receiveShadow=!0,m.castShadow=!0,m.receiveShadow=!0,m.customDepthMaterial=this.depthMats[d.species];const v=s[f].boundingSphere;v&&v.applyMatrix4(new Gt().makeScale(1.35,1.35,1.35)),this.root.add(g),this.root.add(m),d.trunkMesh=g,d.cardMesh=m}this.shadowMapSizeHint}get treeCount(){return Ws.length}get drawCalls(){let t=0;for(const e of this.slots)e.trunkMesh&&t++,e.cardMesh&&t++;return t}setSeason(t,e,s){for(const o of Xe){const a=this.leafSeason[o];a.tint.set(t[0],t[1],t[2]),a.keep=Math.min(1,Math.max(0,e[o])),o==="broadleaf"&&s?.color?(a.accentColor.set(s.color[0],s.color[1],s.color[2]),a.accentStart=s.start,a.accentAmount=s.strength):(a.accentAmount=0,a.accentStart=1);const i=this.leafMats[o]?.userData.foliageUniforms;i?.uLeafKeep&&(i.uLeafKeep.value=a.keep),i?.uAccentStart&&(i.uAccentStart.value=a.accentStart),i?.uAccentAmount&&(i.uAccentAmount.value=a.accentAmount)}}setWind(t,e,s){const o=Math.min(2.2,Math.max(.2,t));this.wind.dir.set(e,s);const a=this.wind.dir.length();a>1e-6&&this.wind.dir.multiplyScalar(1/a),this.wind.strength=.075*Math.pow(o,1.8),this.writeWindUniforms()}updateWind(t){this.wind.time=t,this.writeWindUniforms()}setSun(t,e,s){this.sun.dir.set(t[0],t[1],t[2]),this.sun.dir.lengthSq()>1e-8&&this.sun.dir.normalize();const o=Math.min(.7,Math.max(.18,s*.15));this.sun.colorK.set(e[0]*o,e[1]*o,e[2]*o)}writeWindUniforms(){for(const t of Xe){const e=[this.leafMats[t]?.userData.foliageUniforms,this.barkMats[t]?.userData.treeWindUniforms,this.depthMats[t]?.userData.foliageDepthUniforms];for(const s of e)s&&(s.uWindStrength&&(s.uWindStrength.value=this.wind.strength),s.uWindTime&&(s.uWindTime.value=this.wind.time))}}get windCoherence(){const t=this.leafMats.broadleaf?.userData.foliageUniforms,e=this.barkMats.broadleaf?.userData.treeWindUniforms;return{crownStrength:t?.uWindStrength?.value??null,trunkStrength:e?.uWindStrength?.value??null,crownTime:t?.uWindTime?.value??null,trunkTime:e?.uWindTime?.value??null,trunkPatched:e!==void 0}}get windInfo(){return{dir:[this.wind.dir.x,this.wind.dir.y],strength:this.wind.strength,time:this.wind.time}}get seasonState(){const t=this.leafSeason.broadleaf.tint,e=this.leafSeason.broadleaf;return{tint:[t.x,t.y,t.z],keep:{pine:this.leafSeason.pine.keep,broadleaf:this.leafSeason.broadleaf.keep,birch:this.leafSeason.birch.keep,bamboo:this.leafSeason.bamboo.keep,willow:this.leafSeason.willow.keep},accent:{color:e.accentAmount>0?[e.accentColor.x,e.accentColor.y,e.accentColor.z]:null,start:e.accentStart,amount:e.accentAmount}}}dispose(){for(const t of this.disposables)t.dispose();this.disposables.length=0,this.root.clear()}}function ds(n,t,e,s,o){const a=e.length/3;if(o&&o.length!==a)throw new Error(`plantGeometry: phases 长度 ${o.length} ≠ 顶点数 ${a}`);const i=new Float32Array(a*2);let r=0;for(let l=0;l<a;l++){const h=n[l*3+1];h>r&&(r=h)}const c=r>1e-5?1/r:0;for(let l=0;l<a;l++){const h=n[l*3+1]*c;i[l*2]=h<0?0:h>1?1:h,i[l*2+1]=o?o[l]:0}return{positions:new Float32Array(n),normals:new Float32Array(t),colors:new Float32Array(e),indices:new Uint16Array(s),uvs:i}}function ks(n=1){const t=[],e=[],s=[],o=[],a=[];let i=0;const r=[{ox:0,oz:0,ang:0,lean:.2,w:.105,h:1.06},{ox:.11,oz:.06,ang:1.05,lean:.3,w:.098,h:.98},{ox:-.1,oz:.09,ang:2.1,lean:.34,w:.1,h:1},{ox:.09,oz:-.11,ang:3.14,lean:.28,w:.094,h:.92},{ox:-.12,oz:-.07,ang:4.19,lean:.36,w:.094,h:.94},{ox:.13,oz:-.02,ang:5.24,lean:.34,w:.088,h:.84},{ox:.04,oz:.12,ang:.62,lean:.44,w:.115,h:.72},{ox:-.05,oz:-.13,ang:3.72,lean:.4,w:.108,h:.7},{ox:.15,oz:.07,ang:1.62,lean:.48,w:.102,h:.66}];for(let c=0;c<r.length;c++){const l=r[c],h=c/r.length,d=Math.cos(l.ang),f=Math.sin(l.ang),u=d,g=f,m=-f,p=d,w=[{t:0,hw:l.w},{t:.36,hw:l.w*.82},{t:.72,hw:l.w*.44}];for(const x of w){const y=l.lean*x.t*x.t,M=x.t*l.h*n,S=l.ox+m*y,b=l.oz+p*y;t.push(S-u*x.hw,M,b-g*x.hw),e.push(-u*.35+m*.3,.88,-g*.35+p*.3),s.push(x.t,0,0),t.push(S+u*x.hw,M,b+g*x.hw),e.push(u*.35+m*.3,.88,g*.35+p*.3),s.push(x.t,0,0),a.push(h,h)}const v=l.lean;t.push(l.ox+m*v,l.h*n,l.oz+p*v),e.push(m*.4,.92,p*.4),s.push(1,0,0),a.push(h),o.push(i+0,i+1,i+2,i+1,i+3,i+2),o.push(i+2,i+3,i+4,i+3,i+5,i+4),o.push(i+4,i+5,i+6),i+=7}return ds(t,e,s,o,a)}function ie(n,t=1){const e=[],s=[],o=[],a=[],i=[];let r=0;const c=(f,u,g,m,p,w)=>{const v=Math.cos(g),x=Math.sin(g),y=-x*.045,M=v*.045,S=r;e.push(f-y,0,u-M,f+y,0,u+M,f+v*m*t,p*t,u+x*m*t),s.push(v*.3,.92,x*.3,v*.3,.92,x*.3,v*.4,.88,x*.4),o.push(.04,.13,.04,.04,.13,.04,.08,.22,.07),i.push(w,w,w),a.push(S,S+1,S+2),r+=3},l=f=>{const u=Math.sin(f*127.1+311.7)*43758.5453;return u-Math.floor(u)},h=(f,u,g,m,p,w,v,x)=>{const y=f*t,M=u*t,S=g*t,b=m*t;let z=p*.9,T=1,L=w*.9;const k=Math.hypot(z,T,L);z/=k,T/=k,L/=k;const D=(P,R,F,I,C,A,_,W,G,N)=>{e.push(P,R,F),s.push(I,C,A),o.push(_,W,G),i.push(N)};{const P=y*.3,R=S*.3,F=y,I=Math.max(.05,M-b*.08),C=S;let A=F-P;const _=I;let W=C-R;const G=Math.hypot(A,_,W)||1;A/=G,W/=G;let N=-W,U=A;const Y=Math.hypot(N,U);Y<1e-4?(N=1,U=0):(N/=Y,U/=Y);const $=A,nt=_/G,rt=W,yt=nt*U,mt=rt*N-$*U,zt=-nt*N,K=.009*t;for(const[kt,ct,Rt]of[[N,0,U],[yt,mt,zt]]){const $t=e.length/3;D(P-kt*K,0-ct*K,R-Rt*K,kt,ct,Rt,.045,.11,.04,x),D(P+kt*K,0+ct*K,R+Rt*K,kt,ct,Rt,.045,.11,.04,x),D(F+kt*K,I+ct*K,C+Rt*K,kt,ct,Rt,.06,.14,.05,x),D(F-kt*K,I-ct*K,C-Rt*K,kt,ct,Rt,.06,.14,.05,x),a.push($t,$t+1,$t+2,$t,$t+2,$t+3)}}const E=(P,R,F,I,C,A,_,W,G,N)=>{const U=Math.cos(P),Y=Math.sin(P),$=-Y,nt=U;let rt=z+U*N,yt=T,mt=L+Y*N;const zt=Math.hypot(rt,yt,mt);rt/=zt,yt/=zt,mt/=zt;const K=e.length/3,kt=[{t:.12,wf:.62,upMix:0},{t:.55,wf:1,upMix:.2},{t:1,wf:.3,upMix:.4}];for(const ct of kt){const Rt=R+(F-R)*ct.t,$t=C+b*(.02*ct.t+A*ct.t*ct.t),Ys=y+U*Rt+z*$t,Ks=M+T*$t,$s=S+Y*Rt+L*$t,fs=I*ct.wf,Vs=b*.14*ct.t,Xs=(.72+.36*ct.t)*_,Le=W*ct.t,Zs=v[0]*Xs*(1-Le)+.92*Le,js=v[1]*Xs*(1-Le)+.92*Le,qs=v[2]*Xs*(1-Le)+.88*Le,on=z*(Vs+ct.upMix*b*.05),nn=T*(Vs+ct.upMix*b*.05),an=L*(Vs+ct.upMix*b*.05),Qs=b*.03*ct.t;let Js=rt*.8-$*.58+U*.22,to=yt*.8,eo=mt*.8-nt*.58+Y*.22,so=Math.hypot(Js,to,eo);Js/=so,to/=so,eo/=so;let oo=rt*.95+U*.25,no=yt*.95,ao=mt*.95+Y*.25,io=Math.hypot(oo,no,ao);oo/=io,no/=io,ao/=io;let ro=rt*.8+$*.58+U*.22,co=yt*.8,lo=mt*.8+nt*.58+Y*.22;const ho=Math.hypot(ro,co,lo);ro/=ho,co/=ho,lo/=ho,D(Ys-$*fs+on,Ks+nn,$s-nt*fs+an,Js,to,eo,Zs,js,qs,G),D(Ys+z*Qs,Ks+T*Qs,$s+L*Qs,oo,no,ao,Zs,js,qs,G),D(Ys+$*fs+on,Ks+nn,$s+nt*fs+an,ro,co,lo,Zs,js,qs,G)}a.push(K,K+1,K+3,K+1,K+4,K+3),a.push(K+1,K+2,K+4,K+2,K+5,K+4),a.push(K+3,K+4,K+6,K+4,K+7,K+6),a.push(K+4,K+5,K+7,K+5,K+8,K+7),a.push(K,K+3,K+1,K+1,K+3,K+4),a.push(K+1,K+4,K+2,K+2,K+4,K+5),a.push(K+3,K+6,K+4,K+4,K+6,K+7),a.push(K+4,K+7,K+5,K+5,K+7,K+8)};for(let P=0;P<6;P++){const R=l(x*17.3+P*7.7),F=l(x*31.7+P*3.1);E(P/6*Math.PI*2+(R-.5)*.45,b*.26,b,b*.34,0,-.16-F*.1,.96+R*.1,0,(x+P*.137)%1,.3+R*.32)}for(let P=0;P<5;P++){const R=l(x*23.9+P*5.3),F=l(x*41.1+P*9.7);E(P/5*Math.PI*2+.55+(R-.5)*.5,b*.08,b*.6,b*.24,b*.3,.26+F*.1,1.06+R*.08,.18,(x+.31+P*.19)%1,.1+R*.22)}{const P=e.length/3,R=y+z*b*.28,F=M+T*b*.28+b*.03,I=S+L*b*.28;D(R,F,I,z,T,L,v[0]*.62,v[1]*.56,v[2]*.5,x);for(let C=0;C<=5;C++){const A=C/5*Math.PI*2;D(R+Math.cos(A)*b*.2,F+b*.01,I+Math.sin(A)*b*.2,z,T,L,v[0]*.8,v[1]*.72,v[2]*.62,x)}for(let C=0;C<5;C++)a.push(P,P+1+C,P+2+C),a.push(P,P+2+C,P+1+C)}r=e.length/3};for(let f=0;f<9;f++){const u=f/9*Math.PI*2+.3;c(Math.cos(u)*.08,Math.sin(u)*.08,u,.42+f%2*.13,.3+f%3*.08,f/9)}const d=[[0,.56,0,.155,.35,.2],[.26,.44,.2,.138,-.4,.3],[-.29,.48,.17,.142,.3,-.35],[.2,.38,-.26,.143,-.25,-.4],[-.23,.4,-.23,.124,.42,.15],[.37,.36,-.06,.128,-.35,.25],[-.36,.38,.04,.131,.22,-.38],[.07,.46,.32,.121,-.18,.42],[-.12,.52,-.12,.124,.28,.28]];for(let f=0;f<d.length;f++){const u=d[f];h(u[0],u[1],u[2],u[3],u[4],u[5],n[f%n.length],f/d.length)}return ds(e,s,o,a,i)}function Qi(n=1.35){const t=[],e=[],s=[],o=[],a=[];let i=0;const r=11;{const c=.06*n,l=.2*n,h=6,d=[.05,.09,.035],f=[.09,.2,.07];for(let u=0;u<h;u++){const g=u/h*Math.PI*2,m=(u+1)/h*Math.PI*2,p=Math.cos(g)*c,w=Math.sin(g)*c,v=Math.cos(m)*c,x=Math.sin(m)*c,y=i;t.push(p,0,w,v,0,x,0,l,0);const M=Math.cos((g+m)*.5),S=Math.sin((g+m)*.5);e.push(M*.7,.4,S*.7,M*.7,.4,S*.7,M*.55,.75,S*.55),s.push(d[0],d[1],d[2],d[0],d[1],d[2],f[0],f[1],f[2]),a.push(0,0,0),o.push(y,y+1,y+2),i+=3}}for(let c=0;c<r;c++){const l=c/r,h=c/r*Math.PI*2+c%3*.16,d=Math.cos(h),f=Math.sin(h),u=d,g=f,m=-f,p=d,w=(.68+c%3*.16)*n,v=(.38+c%2*.12)*n,x=6;for(let z=0;z<x;z++){const T=.12+z/x*.78,L=Math.min(.98,T+.14),k=Math.sin(T*Math.PI)*.85+.15,D=(.19+c%2*.04)*k*n,E=Math.sin(T*Math.PI*.78)*v,P=Math.sin(L*Math.PI*.78)*v,R=Math.max(.02,(E+P)*.5-D*.18),F=T*w,I=L*w,C=(T+.09)*w,A=[.035+T*.06,.125+T*.14,.035+T*.04],_=[.075+T*.11,.215+T*.17,.05+T*.05];for(const W of[-1,1]){const G=i;t.push(u*F,E,g*F,u*I,P,g*I,u*C+m*W*D,R,g*C+p*W*D);const N=u*.22+m*W*.25,U=.92,Y=g*.22+p*W*.25;e.push(N,U,Y,N,U,Y,N,U,Y),s.push(A[0],A[1],A[2],A[0],A[1],A[2],_[0],_[1],_[2]),a.push(l,l,l),o.push(G,G+1,G+2),i+=3}}const y=i,M=w*.86,S=Math.sin(.86*Math.PI*.78)*v,b=Math.sin(1*Math.PI*.78)*v*.85;t.push(u*M-m*.045,S,g*M-p*.045,u*M+m*.045,S,g*M+p*.045,u*w,b,g*w),e.push(u*.35,.9,g*.35,u*.35,.9,g*.35,u*.45,.85,g*.45),s.push(.11,.26,.07,.11,.26,.07,.16,.34,.1),a.push(l,l,l),o.push(y,y+1,y+2),i+=3}return ds(t,e,s,o,a)}function Ji(n,t=1){const e=[],s=[],o=[],a=[],i=[];let r=0;const c=g=>{const m=Math.sin(g*127.1+311.7)*43758.5453;return m-Math.floor(m)},l=(g,m,p,w,v,x,y,M,S,b)=>{const z=r;e.push(g[0],g[1],g[2],m[0],m[1],m[2],p[0],p[1],p[2]),s.push(y,M,S,y,M,S,y,M,S),o.push(w[0],w[1],w[2],v[0],v[1],v[2],x[0],x[1],x[2]),i.push(b,b,b),a.push(z,z+1,z+2),r+=3},h=[.035,.12,.04],d=[.08,.22,.07],f=(g,m,p,w,v,x)=>{const y=Math.hypot(w,v)||1,M=-v/y*.016*t,S=w/y*.016*t,b=g+w,z=m+v;l([g+M,0,m+S],[g-M,0,m-S],[b-M*.6,p,z-S*.6],h,h,d,0,.75,0,x),l([g+M,0,m+S],[b-M*.6,p,z-S*.6],[b+M*.6,p,z+S*.6],h,d,d,0,.75,0,x)};for(let g=0;g<5;g++){const m=g/5*Math.PI*2+c(g+3)*.8,p=(.16+c(g+7)*.1)*t,w=.035*t,v=-Math.sin(m)*w,x=Math.cos(m)*w;l([v,.015,x],[-v,.015,-x],[Math.cos(m)*p,.04*t,Math.sin(m)*p],h,h,d,0,.9,0,g/5)}const u=5;for(let g=0;g<u;g++){const m=g/u*Math.PI*2+c(g*3+11)*.9,p=(.07+c(g+5)*.19)*t,w=Math.cos(m)*p,v=Math.sin(m)*p,x=(.48+c(g+17)*.28)*t,y=(c(g+23)-.5)*.16*t,M=(c(g+29)-.5)*.16*t,S=w+y,b=v+M,z=(g/u+c(g+31)*.35)%1;f(w,v,x,y,M,z);const T=n[g%n.length],L=.88+c(g+37)*.22,k=[T[0]*L,T[1]*L,T[2]*L],D=[.95,.78,.3],E=(.1+c(g+41)*.05)*t,P=c(g+43)*Math.PI*2,R=x+.012,F=5,I=.4;for(let A=0;A<F;A++){const _=P+A/F*Math.PI*2,W=Math.cos(_-I),G=Math.sin(_-I),N=Math.cos(_+I),U=Math.sin(_+I),Y=E*.24,$=R+.022,nt=R+.055+A%2*.008,rt=[S+W*Y,$,b+G*Y],yt=[S+N*Y,$,b+U*Y],mt=[S+W*E,nt,b+G*E],zt=[S+N*E,nt,b+U*E];l(rt,yt,zt,k,k,k,0,1,0,z),l(rt,zt,mt,k,k,k,0,1,0,z)}const C=E*.3;for(let A=0;A<5;A++){const _=P+A/5*Math.PI*2,W=P+(A+1)/5*Math.PI*2;l([S,R+.035,b],[S+Math.cos(_)*C,R+.04,b+Math.sin(_)*C],[S+Math.cos(W)*C,R+.04,b+Math.sin(W)*C],D,D,D,0,1,0,z)}}return ds(e,s,o,a,i)}function tr(n=1){const t=[],e=[],s=[],o=[],a=[];let i=0;const r=m=>{const p=Math.sin(m*127.1+311.7)*43758.5453;return p-Math.floor(p)},c=(m,p,w,v,x,y,M,S,b,z)=>{const T=i;t.push(m[0],m[1],m[2],p[0],p[1],p[2],w[0],w[1],w[2]),e.push(M,S,b,M,S,b,M,S,b),s.push(v[0],v[1],v[2],x[0],x[1],x[2],y[0],y[1],y[2]),a.push(z,z,z),o.push(T,T+1,T+2),i+=3},l=[.035,.12,.045],h=[.09,.22,.08],d=[.4,.22,.66],f=[.6,.36,.88],u=[.82,.52,1];for(let m=0;m<6;m++){const p=m/6*Math.PI*2+r(m+4)*.7,w=(.12+r(m+9)*.08)*n,v=.024*n,x=-Math.sin(p)*v,y=Math.cos(p)*v;c([x,.01,y],[-x,.01,-y],[Math.cos(p)*w,.035*n,Math.sin(p)*w],l,l,h,0,.9,0,m/6)}const g=7;for(let m=0;m<g;m++){const p=m/g*Math.PI*2+r(m+5)*.6,w=Math.cos(p)*(.04+r(m+8)*.15)*n,v=Math.sin(p)*(.04+r(m+12)*.15)*n,x=(.52+r(m+15)*.26)*n,y=w+(r(m+18)-.5)*.1*n,M=v+(r(m+21)-.5)*.1*n,S=(m/g+r(m+25)*.3)%1,b=y-w,z=M-v,T=Math.hypot(b,z)||1,L=-z/T*.014*n,k=b/T*.014*n;c([w+L,0,v+k],[w-L,0,v-k],[y-L*.55,x,M-k*.55],l,l,h,0,.8,0,S),c([w+L,0,v+k],[y-L*.55,x,M-k*.55],[y+L*.55,x,M+k*.55],l,h,h,0,.8,0,S);const D=x*.62,E=x*1.07,P=.032*n,R=(D+E)*.5;for(const[F,I]of[[1,0],[0,1]]){const C=F*P,A=I*P,_=y+F*P*.4,W=M+I*P*.4,G=y-F*P*.4,N=M-I*P*.4;c([y-C,D,M-A],[y+C,D,M+A],[_+F*.01,E,W+I*.01],d,d,u,F*.4,.92,I*.4,S),c([y-C,D,M-A],[_+F*.01,E,W+I*.01],[G,E,N],d,u,f,F*.4,.92,I*.4,S)}c([y,R,M],[y+.018*n,E,M],[y,E+.04*n,M],f,u,u,0,1,0,S)}return ds(t,e,s,o,a)}function Jt(n){const t=new It;return t.setAttribute("position",new ft(n.positions,3)),t.setAttribute("normal",new ft(n.normals,3)),t.setAttribute("color",new ft(n.colors,3)),t.setAttribute("uv",new ft(n.uvs,2)),t.setIndex(new ft(n.indices,1)),t.computeBoundingSphere(),t}const er=`
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uSnowCover;
varying float vPlantH;
varying float vPlantPhase;
varying float vPlantRand;
varying vec3 vPlantWorld;
`,sr=`
float plantT = uv.x;
#ifdef USE_INSTANCING
  vec3 plantInst = instanceMatrix[3].xyz;
#else
  vec3 plantInst = vec3(0.0);
#endif
float plantRand = fract(sin(dot(plantInst.xz, vec2(12.9898, 78.233))) * 43758.5453);

/**
 * 冬季整丛暂隐：把顶点坍缩成零面积三角形（比移到屏幕外省一次
 * 实例可见性上传，也不会留下可被拾取/投影的残影）。
 * 阴影 pass 不跑这段（深度材质没有注入），但草本来就不投影。
 */
if (plantRand < uSnowCover * 0.86) {
  transformed = vec3(0.0);
} else {
  float plantPhase = plantInst.x * 0.24 + plantInst.z * 0.21
                   + sin(plantInst.x * 0.07 + plantInst.z * 0.052) * 1.7
                   + uv.y * 6.2831853;
  float gust = 0.72 + 0.28 * sin(uTime * 0.9 + plantPhase * 0.18);
  float flutter = sin(uTime * 2.4 + plantPhase) * 0.72
                + sin(uTime * 5.3 + plantPhase * 2.3) * 0.28;
  float bladeAmp = 0.8 + 0.4 * fract(uv.y * 7.31 + 0.17);
  float wind = (flutter + 0.42) * gust * uWindStrength * plantT * plantT * bladeAmp;
  transformed.x += uWindDir.x * wind;
  transformed.z += uWindDir.y * wind;
}
vPlantH = plantT;
vPlantPhase = uv.y;
vPlantRand = plantRand;

/**
 * 世界坐标：透光方向与距离淡出都要用。
 * 必须在实例矩阵之后取（InstancedMesh 的实例变换就在实例矩阵里）。
 */
vec4 plantWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  plantWorld = instanceMatrix * plantWorld;
#endif
vPlantWorld = (modelMatrix * plantWorld).xyz;
`,or=`
uniform vec3 uSunDirW;
uniform vec3 uSunColorK;
uniform vec3 uSeasonTint;
uniform float uSnowCover;
uniform float uFadeNear;
uniform float uFadeFar;
varying float vPlantH;
varying float vPlantPhase;
varying float vPlantRand;
varying vec3 vPlantWorld;
`,nr=`
{
  float micro = 0.92 + 0.16 * fract(vPlantPhase * 13.7 + vPlantRand * 31.7);
  diffuseColor.rgb *= micro;

  float patchA = sin(vPlantWorld.x * 0.16 + sin(vPlantWorld.z * 0.11) * 2.1);
  float patchB = sin(vPlantWorld.z * 0.13 + sin(vPlantWorld.x * 0.07) * 1.7);
  float patchMix = patchA * patchB * 0.5 + 0.5;

  diffuseColor.rgb *= mix(0.62, 1.0, 0.35 + 0.65 * vPlantH);

  vec3 hueCool = vec3(0.90, 1.04, 0.98);
  vec3 hueWarm = vec3(1.12, 1.02, 0.72);
  diffuseColor.rgb *= mix(hueCool, hueWarm, vPlantRand);
  diffuseColor.rgb *= mix(vec3(0.90, 0.98, 1.02), vec3(1.10, 1.02, 0.82), patchMix);
  diffuseColor.rgb *= uSeasonTint;

  if (uSnowCover > 0.001) {
    float snowK = uSnowCover * (0.85 - 0.65 * vPlantH);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.58, 0.63), snowK);
  }
}
`,ar=`
{
  vec3 plantView = normalize(cameraPosition - vPlantWorld);
  float backlight = pow(clamp(dot(plantView, -normalize(uSunDirW)), 0.0, 1.0), 4.0);
  float thin = 0.30 + 0.70 * vPlantH;
  totalEmissiveRadiance += diffuseColor.rgb * uSunColorK * (backlight * thin);
}
`,ir=`
{
  float plantFade = 1.0 - smoothstep(uFadeNear, uFadeFar, distance(vPlantWorld, cameraPosition));
  if (plantFade < 0.02) discard;
  gl_FragColor = vec4(outgoingLight, diffuseColor.a * plantFade);
}
`,rr=[{root:[.018,.055,.028],mid:[.055,.16,.062],tip:[.12,.29,.1]},{root:[.028,.062,.026],mid:[.1,.2,.068],tip:[.2,.32,.11]},{root:[.048,.058,.024],mid:[.16,.19,.06],tip:[.34,.3,.11]}],mo=[[[.58,.32,.86],[.72,.4,.8],[.46,.3,.88]],[[.88,.9,.86],[.82,.88,.9],[.94,.92,.84]],[[.88,.72,.24],[.92,.8,.3],[.84,.64,.2]]];class bt{root=new pt;slots=[];disposables=[];material;static BASE_WIND_STRENGTH=.11;static WIND_EXPONENT=1.7;windScale=1;seasonTint={value:new B(1,1,1)};seasonSnow={value:0};static FADE_NEAR=40;static FADE_FAR=52;uTime={value:0};uWindDir={value:new vt(.94,.34)};uWindStrength={value:bt.BASE_WIND_STRENGTH};uSunDirW={value:new B(.36,.72,.49).normalize()};uSunColorK={value:new B(.4,.36,.28)};uFadeNear={value:bt.FADE_NEAR};uFadeFar={value:bt.FADE_FAR};tmpSunDir=new B;windDir=new vt(.94,.34);constructor(){this.root.name="groundcover",this.material=this.track(this.createMaterial()),this.build()}setDensity(t){this.density=Math.max(.05,Math.min(1,t)),this.rebuilt=!1}density=1;static CULL_R=60;static REBUILD_STEP=8;static CELL=20;lastCX=NaN;lastCZ=NaN;rebuilt=!1;cellKey(t,e){return Math.floor(t/bt.CELL)<<16^Math.floor(e/bt.CELL)&65535}cullTo(t,e){if(this.rebuilt){const h=t-this.lastCX,d=e-this.lastCZ;if(h*h+d*d<bt.REBUILD_STEP*bt.REBUILD_STEP)return}this.lastCX=t,this.lastCZ=e,this.rebuilt=!0;const s=bt.CULL_R,o=bt.CELL,a=s*s,i=Math.floor((t-s)/o),r=Math.floor((t+s)/o),c=Math.floor((e-s)/o),l=Math.floor((e+s)/o);for(const h of this.slots){const d=h.mesh.instanceMatrix.array,f=Math.round(h.count*this.density);let u=0;t:for(let g=i;g<=r;g++)for(let m=c;m<=l;m++){const p=g<<16^m&65535,w=h.cells.get(p);if(w)for(const v of w){if(v>=f)continue;const x=h.xs[v]-t,y=h.zs[v]-e;if(!(x*x+y*y>a)&&(d.set(h.mats.subarray(v*16,v*16+16),u*16),u++,u>=f))break t}}h.mesh.count=u,h.mesh.instanceMatrix.needsUpdate=!0}}get densityInfo(){let t=0,e=0;for(const s of this.slots)t+=s.mesh.count,e+=Math.round(s.count*this.density);return{slots:this.slots.length,drawn:t,total:e}}setWindScale(t,e=.94,s=.34){this.windScale=Math.min(2.2,Math.max(.2,t));const o=bt.BASE_WIND_STRENGTH*Math.pow(this.windScale,bt.WIND_EXPONENT);this.windDir.set(e,s);const a=this.windDir.length();a>1e-6&&this.windDir.multiplyScalar(1/a),this.uWindStrength.value=o,this.uWindDir.value.copy(this.windDir)}get windInfo(){return{scale:this.windScale,strength:bt.BASE_WIND_STRENGTH*Math.pow(this.windScale,bt.WIND_EXPONENT),dir:[this.windDir.x,this.windDir.y]}}setSeason(t,e,s){this.seasonTint.value.set(t[0],t[1],t[2]),this.seasonSnow.value=Math.min(1,Math.max(0,e));for(const o of this.slots){const a=o.mesh.name;a.includes("flower")?o.mesh.visible=s&&e<.5:a.includes("fern")&&(o.mesh.visible=e<.5)}}track(t){return this.disposables.push(t),t}build(){const t=[{name:"grass-low",defs:xa,build:()=>ks(1),tints:3,castShadow:!1},{name:"grass-mid",defs:ya,build:()=>ks(1),tints:3,castShadow:!1},{name:"grass-tall",defs:Ma,build:()=>ks(1),tints:3,castShadow:!1},{name:"flower-violet",defs:ba,build:()=>ie(mo[0]),tints:1,castShadow:!1},{name:"flower-white",defs:Sa,build:()=>ie(mo[1]),tints:1,castShadow:!1},{name:"flower-gold",defs:za,build:()=>ie(mo[2]),tints:1,castShadow:!1},{name:"fern",defs:Ta,build:()=>Qi(1.35),tints:1,castShadow:!0}],e=new Gt,s=new re,o=new B,a=new B,i=new B(0,1,0);for(const r of t)if(r.defs.length!==0)for(let c=0;c<r.tints;c++){const l=r.defs.filter(v=>v.tint===c);if(l.length===0)continue;const h=this.track(Jt(r.build(c)));r.name.startsWith("grass")&&this.applyGrassPalette(h,rr[c]);const d=new ot(h,this.material,l.length);d.name=`cover-${r.name}-${c}`,d.castShadow=r.castShadow,d.frustumCulled=!1,d.receiveShadow=!0;const f=l.length,u=new Float32Array(f*16),g=new Float32Array(f),m=new Float32Array(f),p=new Map;for(let v=0;v<f;v++){const x=l[v];o.set(x.x,x.y,x.z),s.setFromAxisAngle(i,x.rotY),a.set(x.scale,x.scale,x.scale),e.compose(o,s,a),d.setMatrixAt(v,e),e.toArray(u,v*16),g[v]=x.x,m[v]=x.z;const y=this.cellKey(x.x,x.z),M=p.get(y);M?M.push(v):p.set(y,[v])}d.instanceMatrix.needsUpdate=!0;const w=h.boundingSphere;w&&(w.radius*=1.6),this.root.add(d),this.slots.push({mesh:d,count:l.length,mats:u,xs:g,zs:m,cells:p})}}applyGrassPalette(t,e){const s=t.getAttribute("color"),o=t.getAttribute("uv"),a=s.count,i=s.array;for(let r=0;r<a;r++){const c=o.getX(r);let l;if(c<.5){const h=c/.5;l=[e.root[0]+(e.mid[0]-e.root[0])*h,e.root[1]+(e.mid[1]-e.root[1])*h,e.root[2]+(e.mid[2]-e.root[2])*h]}else{const h=(c-.5)/.5;l=[e.mid[0]+(e.tip[0]-e.mid[0])*h,e.mid[1]+(e.tip[1]-e.mid[1])*h,e.mid[2]+(e.tip[2]-e.mid[2])*h]}i[r*3]=l[0],i[r*3+1]=l[1],i[r*3+2]=l[2]}s.needsUpdate=!0}createMaterial(){const t=new O({vertexColors:!0,roughness:.88,metalness:0,side:lt,transparent:!0,depthWrite:!0});return t.onBeforeCompile=e=>{e.uniforms.uTime=this.uTime,e.uniforms.uWindDir=this.uWindDir,e.uniforms.uWindStrength=this.uWindStrength,e.uniforms.uSnowCover=this.seasonSnow,e.uniforms.uSeasonTint=this.seasonTint,e.uniforms.uSunDirW=this.uSunDirW,e.uniforms.uSunColorK=this.uSunColorK,e.uniforms.uFadeNear=this.uFadeNear,e.uniforms.uFadeFar=this.uFadeFar,e.vertexShader=e.vertexShader.replace("#include <common>",`#include <common>
${er}`).replace("#include <begin_vertex>",`#include <begin_vertex>
${sr}`),e.fragmentShader=e.fragmentShader.replace("#include <common>",`#include <common>
${or}`).replace("#include <color_fragment>",`#include <color_fragment>
${nr}`).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
${ar}`).replace("#include <opaque_fragment>",ir)},t.customProgramCacheKey=()=>"plant-standard",t.userData.plantUniforms={uTime:this.uTime,uWindStrength:this.uWindStrength,uSunDirW:this.uSunDirW,uSunColorK:this.uSunColorK},t}update(t,e,s=0,o=0){this.cullTo(s,o),this.uTime.value=t;const a=this.tmpSunDir.set(e.sunDir[0],e.sunDir[1],e.sunDir[2]).normalize();this.uSunDirW.value.copy(a);const i=Math.min(.7,Math.max(.18,e.sunIntensity*.15));this.uSunColorK.value.set(e.sunColor[0]*i,e.sunColor[1]*i,e.sunColor[2]*i)}get plantCount(){let t=0;for(const e of this.slots)t+=e.count;return t}get drawCalls(){return this.slots.length}get slotInfo(){return this.slots.map(t=>({name:t.mesh.name,count:t.count}))}dispose(){for(const t of this.disposables)t.dispose();this.disposables.length=0,this.root.clear()}}const Mt=n=>{const t=Math.sin(n*127.1)*43758.5453;return t-Math.floor(t)},bn=2e4;function cr(){const n=le.filter(s=>s.kind==="building"&&s.variant==="wall"),t=[],e=(s,o,a)=>{const i=o===0?s.x+a*(s.hx+.3):s.x,r=o===1?s.z+a*(s.hz+.3):s.z,c=o===0?.3:s.hz-.02,l=o===1?.3:s.hx-.02,h=s.hy-.02;for(const d of n)if(d!==s&&Math.abs(i-d.x)<c+d.hx&&Math.abs(s.y-d.y)<h+d.hy&&Math.abs(r-d.z)<l+d.hz)return!0;return!1};for(const s of n){if(s.y-s.hy>.6)continue;const o=s.hx<s.hz?0:1;for(const a of[-1,1]){if(e(s,o,a))continue;const i=o===0?s.hx:s.hz;t.push({axis:o,sign:a,plane:o===0?s.x+a*i:s.z+a*i,u0:o===0?s.z-s.hz:s.x-s.hx,u1:o===0?s.z+s.hz:s.x+s.hx,y0:s.y-s.hy,y1:s.y+s.hy})}}return t}const lr=[.045,.105,.03],hr=[.21,.14,.026],ur=[.2,.03,.038];function dr(n,t,e,s,o,a,i,r,c){const l=n.pos.length/3,h=Math.cos(a),d=Math.sin(a),f=o*.5,u=[[-f*.86,-f],[f*.86,-f],[f*.86,f],[-f*.86,f]],g=r%2*.5,m=Math.floor(r/2)*.5,p=.0075,w=[[g+p,m+p],[g+.5-p,m+p],[g+.5-p,m+.5-p],[g+p,m+.5-p]],v=t.axis===0?t.sign:0,x=t.axis===1?t.sign:0;for(let y=0;y<4;y++){const M=u[y][0]*h-u[y][1]*d,S=u[y][0]*d+u[y][1]*h;t.axis===0?n.pos.push(t.plane+t.sign*i,s+S,e+M):n.pos.push(e+M,s+S,t.plane+t.sign*i),n.nrm.push(v,.06,x),n.uv.push(w[y][0],w[y][1]),n.col.push(c[0],c[1],c[2])}n.idx.push(l,l+1,l+2,l,l+2,l+3)}class fr{root=new pt;material;atlas;mesh=null;stats;constructor(){this.root.name="ivy",this.atlas=xe("ivy"),this.material=new O({vertexColors:!0,alphaMap:this.atlas,alphaTest:.45,side:lt,roughness:.55,metalness:0});const t={pos:[],nrm:[],uv:[],col:[],idx:[]},e=cr();let s=0,o=0;if(e.forEach((a,i)=>{const r=a.u1-a.u0,c=a.y1-a.y0;if(r<1.2||c<1.2||Mt(i*7.13+1.7)>.75)return;const l=2+Math.floor(Mt(i*3.71+.3)*Math.min(3,r/2));for(let h=0;h<l&&!(o>=bn);h++){s++;const d=i*131+h*7.7,f=a.u0+r*(.08+Mt(d+1)*.84),u=Math.min(c,2.2+Mt(d+2)*3),g=.1+Mt(d+3)*.22,m=2.2+Mt(d+4)*3.4,p=Mt(d+5)*6.283,w=(Mt(d+6)-.5)*.5,v=Math.max(8,Math.round(u/.12));for(let x=0;x<=v&&!(o>=bn);x++){const y=x/v,M=a.y0+y*u,S=f+Math.sin(y*m+p)*g*r*.5+w*y*r*.25;if(S<a.u0+.08||S>a.u1-.08)continue;const b=y>.45?2:1;for(let z=0;z<b;z++){const T=d+x*3.3+z*17.7,L=.15+Mt(T)*.13;dr(t,a,S+(Mt(T+1.1)-.5)*.2,M+(Mt(T+2.3)-.5)*.16,L,Mt(T+3.7)*Math.PI*2,.09+Mt(T+4.9)*.07,Math.floor(Mt(T+5.5)*4),pr(Mt(T+6.1),y)),o++}}}}),t.pos.length>0){const a=new It;a.setAttribute("position",new wt(t.pos,3)),a.setAttribute("normal",new wt(t.nrm,3)),a.setAttribute("uv",new wt(t.uv,2)),a.setAttribute("color",new wt(t.col,3)),a.setIndex(t.idx),a.computeBoundingSphere(),this.mesh=new H(a,this.material),this.mesh.name="ivy-walls",this.mesh.receiveShadow=!0,this.root.add(this.mesh)}this.stats={faces:e.length,vines:s,leaves:o}}setSeason(t,e){this.material.color.setRGB(t[0],t[1],t[2]),this.root.visible=e>.25}dispose(){this.mesh?.geometry.dispose(),this.material.dispose(),this.atlas.dispose(),this.root.clear()}}function pr(n,t){const e=Math.min(1,.1+t*.55),s=n<1-e?lr:n<1-e*.45?hr:ur,o=.82+Mt(n*91.7)*.36;return[s[0]*o,s[1]*o,s[2]*o]}const go=25,mr=9.15,wo=16.5,Sn=5.5,zn=11,Tn=9.15;function gr(){const n=rs,t=Math.round(n.length*go),e=Math.round(n.width*go),s=document.createElement("canvas");s.width=t,s.height=e;const o=s.getContext("2d"),a=v=>v*go,i=8;for(let v=0;v<i;v++)o.fillStyle=v%2===0?"#3d7a3f":"#458a48",o.fillRect(v*t/i,0,t/i+1,e);let r=1355261726;const c=()=>(r=r*1664525+1013904223>>>0,r/4294967296),l=Math.round(t*e/900);for(let v=0;v<l;v++){const x=c()*t,y=c()*e,M=c()>.5;o.fillStyle=M?"rgba(28,62,30,0.20)":"rgba(126,178,110,0.16)",o.fillRect(x,y,2+c()*3,2+c()*3)}o.strokeStyle="rgba(238,242,238,0.92)",o.lineWidth=Math.max(2,a(.12)),o.lineCap="butt";const h=a(n.lineInset),d=h,f=t-h,u=h,g=e-h;o.strokeRect(d,u,f-d,g-u);const m=t/2,p=e/2;o.beginPath(),o.moveTo(m,u),o.lineTo(m,g),o.stroke(),o.beginPath(),o.arc(m,p,a(mr),0,Math.PI*2),o.stroke(),o.fillStyle="rgba(238,242,238,0.92)",o.beginPath(),o.arc(m,p,a(.25),0,Math.PI*2),o.fill();for(const v of[-1,1]){const x=v<0?d:f,y=-v,M=a(wo),S=a(n.goalW/2+wo);o.strokeRect(y>0?x:x-M,p-S,M,S*2);const b=a(Sn),z=a(n.goalW/2+Sn);o.strokeRect(y>0?x:x-b,p-z,b,z*2);const T=x+y*a(zn);o.beginPath(),o.arc(T,p,a(.22),0,Math.PI*2),o.fill();const L=Math.acos((wo-zn)/Tn),k=y>0?-L:Math.PI-L,D=y>0?L:Math.PI+L;o.beginPath(),o.arc(T,p,a(Tn),k,D,!1),o.stroke()}for(const[v,x,y]of[[d,u,0],[f,u,Math.PI/2],[f,g,Math.PI],[d,g,-Math.PI/2]])o.beginPath(),o.arc(v,x,a(1),y,y+Math.PI/2),o.stroke();const w=new Kt(s);return w.colorSpace=_t,w.anisotropy=8,w.wrapS=os,w.wrapT=os,w}class wr{root=new pt;disposables=[];constructor(){this.root.name="football-field";const t=rs,e=this.track(gr()),s=this.track(new Nt(t.length,t.width)),o=this.track(new O({map:e,roughness:.92,metalness:0})),a=new H(s,o);a.name="pitch-turf",a.rotation.x=-Math.PI/2,a.position.set(t.cx,.02,t.cz),a.receiveShadow=!0,this.root.add(a);const i=this.track(new st(.03,.04,1.3,6)),r=this.track(new O({color:15263970,roughness:.7,metalness:0})),c=this.track(new Nt(.34,.24)),l=this.track(new O({color:15234602,roughness:.8,metalness:0,side:lt})),h=t.length/2-t.lineInset,d=t.width/2-t.lineInset;for(const[f,u]of[[-1,-1],[1,-1],[1,1],[-1,1]]){const g=t.cx+f*h,m=t.cz+u*d,p=new H(i,r);p.position.set(g,.65,m),p.castShadow=!0,this.root.add(p);const w=new H(c,l);w.position.set(g+f*.18,1.15,m),w.rotation.y=f>0?0:Math.PI,this.root.add(w)}}track(t){return this.disposables.push(t),t}dispose(){for(const t of this.disposables)t.dispose();this.disposables.length=0,this.root.clear()}}const Ze=4.1,He=.62,Xo=3.92;function vr(){const n=[],t=(s,o,a,i=0)=>{s.translate(o,a,i),n.push(s)};t(new st(.15,.19,.26,8),0,.13),t(new st(.048,.072,Ze,8),0,Ze/2+.2),t(new st(.085,.085,.07,8),0,Ze+.16),t(new Q(He,.052,.052),He/2,Ze+.06),t(new st(.018,.018,.14,6),He,Ze-.01),t(new st(.02,.17,.1,6),He,Xo+.18);const e=ns(n,!1);for(const s of n)s.dispose();if(!e)throw new Error("StreetLampField: 灯柱几何合并失败");return e}function xr(){const n=new st(.105,.145,.3,6);return n.translate(He,Xo,0),n}function yr(){const n=[],t=[-38,-18,4,26,40],e=[-37,-19,-2,26,38];for(const s of t)n.push({x:-4.55,z:s,yaw:0,light:s===26||s===4});for(const s of e)n.push({x:4.55,z:s,yaw:Math.PI,light:s===26||s===-2});for(const s of[-28,24,40])n.push({x:s,z:8.4,yaw:-Math.PI/2,light:s===24});for(const s of[-28,28])n.push({x:s,z:15.6,yaw:Math.PI/2,light:!1});return n}function Mr(n,t){for(const e of le)if(!e.visual&&e.kind==="building"&&e.variant!=="roof"&&Math.abs(n-e.x)<e.hx+.45&&Math.abs(t-e.z)<e.hz+.45)return!0;return!1}function br(n,t){for(const e of Ws)if(Math.hypot(e.x-n,e.z-t)<1.8)return!0;return!1}class Sr{root=new pt;poleGeo;headGeo;poleMat;headMat;lamps=[];lights=[];disposables=[];constructor(){this.root.name="street-lamps",this.poleGeo=vr(),this.headGeo=xr(),this.disposables.push(this.poleGeo,this.headGeo),this.poleMat=new O({color:2369579,roughness:.62,metalness:.55}),this.headMat=new O({color:3814186,roughness:.38,metalness:.2,emissive:16757862,emissiveIntensity:0}),this.disposables.push(this.poleMat,this.headMat),this.lamps=yr().filter(c=>!Mr(c.x,c.z)&&!br(c.x,c.z));const t=new Gt,e=new re,s=new B(0,1,0),o=new B,a=new B(1,1,1),i=new ot(this.poleGeo,this.poleMat,this.lamps.length);i.name="street-lamp-poles",i.castShadow=!0,i.receiveShadow=!0;const r=new ot(this.headGeo,this.headMat,this.lamps.length);r.name="street-lamp-heads",this.lamps.forEach((c,l)=>{const h=Tt(c.x,c.z);if(o.set(c.x,h,c.z),e.setFromAxisAngle(s,c.yaw),t.compose(o,e,a),i.setMatrixAt(l,t),r.setMatrixAt(l,t),c.light){const d=new B(He,Xo,0).applyAxisAngle(s,c.yaw).add(new B(c.x,h,c.z)),f=new Ls(16756838,0,20,2);f.position.copy(d),f.castShadow=!1,this.root.add(f),this.lights.push(f)}}),i.instanceMatrix.needsUpdate=!0,r.instanceMatrix.needsUpdate=!0,this.root.add(i,r)}get count(){return this.lamps.length}get lightCount(){return this.lights.length}setNight(t){const e=Math.min(1,Math.max(0,t));this.headMat.emissiveIntensity=3.8*e;for(const s of this.lights)s.intensity=22*e}dispose(){this.root.removeFromParent();for(const t of this.disposables)t.dispose();this.disposables.length=0,this.lamps.length=0,this.lights.length=0}}const Rs=16,Cn=.5;function Zo(){const n=[],t=[];for(let e=0;e<Rs;e++){const s=ga[e];s?(n.push(new rn(s.cx,s.cz,s.width/2+Cn,s.depth/2+Cn)),t.push(s.top)):(n.push(new rn(0,0,0,0)),t.push(0))}return{boxes:n,tops:t}}const jo=`
uniform vec4 uOccluder[${Rs}];
uniform float uOccluderTop[${Rs}];

/** 是否落在某个建筑的室内体积里（footprint 内 且 低于屋顶）。 */
bool insideBuilding(vec3 p) {
  for (int i = 0; i < ${Rs}; i++) {
    vec4 o = uOccluder[i];
    if (o.z <= 0.0) continue;
    if (abs(p.x - o.x) < o.z && abs(p.z - o.y) < o.w && p.y < uOccluderTop[i]) {
      return true;
    }
  }
  return false;
}
`,Pn=[{count:700,boxSize:14,boxHeight:11.5,fallSpeed:30,streakLength:.86,streakWidth:.0028,baseOpacity:.3,nearFade:[.9,2.6]},{count:1400,boxSize:34,boxHeight:17,fallSpeed:26,streakLength:1.05,streakWidth:.0046,baseOpacity:.17,nearFade:[2.5,7]},{count:1100,boxSize:62,boxHeight:24,fallSpeed:19,streakLength:1.48,streakWidth:.0095,baseOpacity:.085,nearFade:[10,26]}],zr=`
precision highp float;
attribute vec3 aSeed;
attribute vec2 aCorner;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform float uTime;
uniform float uBoxSize;
uniform float uBoxHeight;
uniform float uFallSpeed;
uniform float uStreakLen;
uniform float uStreakW;
uniform vec2 uNearFade;
/** 风：XZ 方向（单位向量）+ 强度 0~1（0 = 无风、1 = 最大档） */
uniform vec2 uWindDir;
uniform float uWindStrength;

/**
 * 建筑遮挡（室内不下雨）。
 *
 * 与 LeafField 共用 buildingOccluders.ts 的同一段 GLSL 与同一份数据 ——
 * 「雪不进室内」和「雨不进室内」必须是同一个语义，否则会出现
 * 「站在屋里听雨但看不到雨」这类更难查的不一致。
 * 注意这只影响**可见性**，雨声是天气预设控制的（声音不分室内外）。
 */
${jo}

varying vec2 vCorner;
varying float vFade;

void main() {
  vec3 p = aSeed;
  float hw = uBoxSize * 0.5;

  /**
   * 下落 + 环绕。
   *
   * x/z 用「mod(x - camX + hw, boxW) - hw + camX」：
   * 减去相机位置 → 环绕到 [-hw, hw) → 加回相机位置。
   * 效果是盒子永远跟着相机，但雨丝的世界坐标是连续的（不会"跳"）。
   */
  p.y = mod(p.y - uTime * uFallSpeed, uBoxHeight) - 2.0;
  p.x = mod(p.x - uCamPos.x + hw, uBoxSize) - hw + uCamPos.x;
  p.z = mod(p.z - uCamPos.z + hw, uBoxSize) - hw + uCamPos.z;

  vec3 rel = p - uCamPos;
  float camDist = length(rel);

  /**
   * 近处淡出。
   *
   * 每层的区间不同 —— near 层在 0.9~2.6m 淡出，
   * far 层在 10~26m 才完全可见。
   *
   * 为什么 far 层也需要近处淡出：far 层的盒子是 62m，
   * 但玩家可能站在盒子边缘，此时"远处"的雨丝其实离玩家只有几米，
   * 会被放大成粗白条。淡出区间随层半径线性放大，就不会有这个瑕疵。
   */
  vFade = smoothstep(uNearFade.x, uNearFade.y, camDist);

  /**
   * ---- 风：雨的倾斜与横向漂移（用户："风应该影响雨的方向"）----
   *
   * 两件事必须**同时**做，只做一件都不像风吹雨：
   *
   * 1. **雨丝倾斜**（velDir 带水平分量）—— 只做这一件时，
   *    雨丝是斜的，但每条雨丝还落在原地，看起来像"一整块斜着的布"。
   * 2. **下落过程的横向位移** —— 雨点从盒顶落到地面期间被吹走
   *    slant × 高度 米。位移必须从盒顶 0 线性增到地面最大：
   *    反过来写（顶部最大）会让雨点看起来**逆风飞行**（实拍能立刻看出来）。
   *
   * 两项用**同一个斜率** slant：位移的斜率就是速度的水平分量，
   * 雨丝方向 = 雨点轨迹方向，两者不一致会看到"斜着的虚线在横着走"。
   *
   * 0.62 是最大档的斜率，约等于 32° 倾角 —— 真实暴雨在强风里的量级。
   */
  float slant = uWindStrength * 0.62;
  float fallT = uBoxHeight - (p.y + 2.0);
  p.x += uWindDir.x * slant * fallT;
  p.z += uWindDir.y * slant * fallT;

  /**
   * 速度方向：竖直向下 + 7° 基础倾斜（约 0.12 水平分量）+ 风的分量。
   * 完全竖直会让雨看起来像"下落的虚线"。
   */
  vec3 velDir = normalize(vec3(-0.12 + uWindDir.x * slant, -1.0, 0.05 + uWindDir.y * slant));

  /**
   * 条带横向轴 = velDir × viewDir。
   *
   * 这个叉乘保证条带永远侧对相机：从任何角度看都是一条细线，
   * 而不是有时看到正方形正面、有时看到侧棱（变成一条竖线消失）。
   */
  vec3 viewDir = normalize(rel + vec3(1e-4));
  vec3 sideAxis = cross(velDir, viewDir);
  float sl = length(sideAxis);
  sideAxis = (sl > 1e-4) ? (sideAxis / sl) : uCamRight;

  vec3 wp = p
    + velDir * (uStreakLen * aCorner.y)
    + sideAxis * (aCorner.x * uStreakW);

  /**
   * 室内不下雨。
   *
   * 雨盒跟随相机，站在屋里时整盒雨丝会穿过屋顶落进房间。
   * 判断用的是条带的**下端**（wp，aCorner.y = 1 那一头）：
   * 条带只有一米长，端点判定足以覆盖"一半在屋檐下一半在屋里"的情况，
   * 而且比两端各判一次便宜。
   *
   * 与雪同理：从窗口看出去雨还在（室外部分不受影响），
   * 只有建筑体积内部被挖空 —— 观感就是"雨落到屋顶为止"。
   */
  if (insideBuilding(wp)) vFade = 0.0;

  vCorner = aCorner;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`,Tr=`
precision highp float;
uniform float uOpacity;
uniform vec3 uTint;
varying vec2 vCorner;
varying float vFade;

void main() {
  /// 横向：中心亮、两侧透明。指数 1.5 让"芯"清晰、边缘雾化
  float edge = pow(max(1.0 - abs(vCorner.x), 0.0), 1.5);

  /// 纵向：尾端（上）淡、头端（下）实 —— 符合雨丝拖尾的观感
  float along = 1.0 - vCorner.y * 0.55;

  float a = edge * along * vFade * uOpacity;
  if (a < 0.004) discard;

  gl_FragColor = vec4(uTint, a);
}
`;class Cr{geometry;material;mesh;spec;activeCount;constructor(t,e){this.spec=t;const{count:s,boxSize:o,boxHeight:a}=t,i=new Zn,r=[[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]],c=new Float32Array(r.length*3),l=new Float32Array(r.length*2);r.forEach(([u,g],m)=>{c[m*3]=0,c[m*3+1]=0,c[m*3+2]=0,l[m*2]=u,l[m*2+1]=g}),i.setAttribute("position",new ft(c,3)),i.setAttribute("aCorner",new ft(l,2));let h=49734321+s;const d=()=>(h=h*1664525+1013904223>>>0,h/4294967296),f=new Float32Array(s*3);for(let u=0;u<s;u++)f[u*3]=(d()-.5)*o,f[u*3+1]=d()*a,f[u*3+2]=(d()-.5)*o;i.setAttribute("aSeed",new Ke(f,3)),i.instanceCount=s,i.boundingSphere=new jn(new B,1/0),this.material=new Se({uniforms:{uViewProj:{value:new Gt},uCamPos:{value:new B},uCamRight:{value:new B(1,0,0)},uTime:{value:0},uBoxSize:{value:o},uBoxHeight:{value:a},uFallSpeed:{value:t.fallSpeed},uStreakLen:{value:t.streakLength},uStreakW:{value:t.streakWidth},uNearFade:{value:new vt(t.nearFade[0],t.nearFade[1])},uWindDir:{value:new vt(.94,.34)},uWindStrength:{value:0},uOpacity:{value:t.baseOpacity},uOccluder:{value:e.boxes},uOccluderTop:{value:e.tops},uTint:{value:new Z().setRGB(.8,.86,.95,ne)}},vertexShader:zr,fragmentShader:Tr,transparent:!0,depthWrite:!1,depthTest:!0,blending:qn,side:lt}),this.mesh=new H(i,this.material),this.mesh.frustumCulled=!1,this.mesh.renderOrder=10,this.geometry=i,this.activeCount=s}dispose(){this.geometry.dispose(),this.material.dispose()}}class Pr{root=new pt;layers=[];tmpCamPos=new B;tmpRight=new B;windDir=new vt(.94,.34).normalize();windStrength=0;constructor(){this.root.name="rain";const t=Zo();for(let e=0;e<Pn.length;e++){const s=new Cr(Pn[e],t);s.mesh.renderOrder=10+e,this.layers.push(s),this.root.add(s.mesh)}}update(t,e,s=1,o=1){e.updateMatrixWorld();const a=new Gt().multiplyMatrices(e.projectionMatrix,e.matrixWorldInverse);this.tmpCamPos.setFromMatrixPosition(e.matrixWorld),this.tmpRight.setFromMatrixColumn(e.matrixWorld,0);for(const i of this.layers){const r=i.material.uniforms;r.uTime.value=t,r.uViewProj.value.copy(a),r.uCamPos.value.copy(this.tmpCamPos),r.uCamRight.value.copy(this.tmpRight),r.uWindDir.value.copy(this.windDir),r.uWindStrength.value=this.windStrength;const c=Math.round(i.spec.count*Math.min(2,Math.max(0,s)));i.activeCount=Math.min(i.spec.count,c),i.geometry.instanceCount=i.activeCount,r.uOpacity.value=i.spec.baseOpacity*o}this.root.visible=!this.manualHidden&&s>.01&&o>.01}setWind(t,e,s){this.windDir.set(e,s);const o=this.windDir.length();o>1e-6&&this.windDir.multiplyScalar(1/o);const a=Math.min(2.2,Math.max(.2,t));this.windStrength=(a-.2)/2}get windInfo(){const t=this.windStrength*.62;return{dir:[this.windDir.x,this.windDir.y],strength:this.windStrength,slantDeg:Math.atan(t)*180/Math.PI}}get totalStreaks(){return this.layers.reduce((t,e)=>t+e.activeCount,0)}get layerInfo(){return this.layers.map(t=>{const e=t.material.vertexShader.indexOf("insideBuilding(wp)");return{count:t.spec.count,active:t.activeCount,boxSize:t.spec.boxSize,boxHeight:t.spec.boxHeight,streakWidth:t.spec.streakWidth,baseOpacity:t.spec.baseOpacity,instanceCount:t.geometry.instanceCount,renderOrder:t.mesh.renderOrder,visible:t.mesh.visible,opacity:t.material.uniforms.uOpacity.value,indoorMasked:e>=0,indoorMaskBeforeClip:e>=0&&e<t.material.vertexShader.lastIndexOf("gl_Position = uViewProj")}})}setLayerVisible(t,e){const s=this.layers[t];s&&(s.mesh.visible=e)}setVisible(t){this.manualHidden=!t,this.root.visible=t}manualHidden=!1;dispose(){for(const t of this.layers)t.dispose();this.layers.length=0,this.root.clear()}}const vo=1200,Be=34,Go=13,Ar=`
precision highp float;
attribute vec3 aSeed;
attribute vec2 aCorner;

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTime;
/** 风力倍率：同时放大"摆动幅度"和"被推着走"的速度 */
uniform float uWind;
/** 风推位移的**累积量**（米），由 CPU 按 ∫wind·dt 累加 */
uniform float uWindDrift;
/** 风：XZ 方向（单位向量）。累积位移沿它推，侧向摆与它垂直 */
uniform vec2 uWindDir;
/** 下落速度 / 自转 / 尺寸倍率（秋叶与花瓣的手感差异） */
uniform float uFallScale;
uniform float uSpinScale;
uniform float uSizeScale;
/** 水平飘摆倍率（雪在风里左右飘得最远） */
uniform float uDriftScale;
/** 距离淡出区间（近处淡入 a→b；远处 1−smoothstep(b,a)） */
uniform float uFadeInA;
uniform float uFadeInB;
uniform float uFadeOutA;
uniform float uFadeOutB;

/**
 * 建筑遮挡（室内不落雪）。
 *
 * 粒子盒跟随相机，不知道墙的存在 —— 站在室内时整盒粒子会穿过屋顶
 * 落到房间里。遮挡表与判断函数见 buildingOccluders.ts
 * （雨与飘落物共用同一份，语义必须一致）。
 */
${jo}

varying vec2 vUv;
varying float vKind;
varying float vFade;

void main() {
  /**
   * 每片叶子一个稳定的随机数（0~1）。
   *
   * 用 sin-dot 哈希而不是传 attribute：省一个 float3 的显存，
   * 而且这个值只由 aSeed 决定，永远一致。
   * 它同时决定了：下落速度、漂移相位、翻转速度、大小、颜色。
   * —— 全部从一个数派生，叶子之间才不会"整齐划一"。
   */
  float seedW = fract(sin(dot(aSeed.xz, vec2(12.9898, 78.233))) * 43758.5453);

  /// 下落速度 0.72~1.37（再乘样式倍率：花瓣 0.78 更飘）
  float fallSpd = (0.72 + seedW * 0.65) * uFallScale;

  /**
   * 水平漂移 = 摆动 + 平移。
   *
   * 「sin(...) * 2.1 * uWind」 是风涡引起的来回摆（幅度随风力放大）；
   * 「uWindDrift」 是整体被风推走的**累积**位移 —— 用累积量而不是
   * 「uTime × 速度」，是因为玩家拖动风力滑块的瞬间，后者会让全场叶子
   * 按新的速度系数重新乘一遍时间 → 整片叶子瞬移。
   */
  float swayA = sin(uTime * (0.85 + seedW * 0.7) + aSeed.x * 1.7) * 2.1 * uWind * uDriftScale;
  float swayB = cos(uTime * (0.70 + seedW * 0.6) + aSeed.z * 1.5) * 1.8 * uWind * uDriftScale;

  /**
   * 风的两个分量必须**分开**加，不能合起来当标量用。
   *
   * 第一版把累积位移只加在 x 上（风向被硬编码成 +X），所以风向这个概念
   * 在飘落物里是假的 —— 用户"风应该影响树叶"的感受里，
   * 一大半是"叶子和雨、和草不是一个方向"造成的。
   *
   * 现在：累积位移沿 uWindDir（被风推着走），
   * 摆动分量沿风向、侧向分量与风向垂直（涡流里的横摆）。
   * 两条都与 uWindDir 同源，所以风向一变整场雨/叶/草一起转。
   */
  vec2 drift = uWindDir * (uWindDrift * uDriftScale + swayA)
             + vec2(-uWindDir.y, uWindDir.x) * swayB;

  /// 盒体环绕（与雨同一套做法，盒子跟随相机）
  vec3 rel = vec3(
    mod(aSeed.x + drift.x - uCamPos.x, ${Be.toFixed(1)}) - ${(Be*.5).toFixed(1)},
    mod(aSeed.y - uTime * fallSpd - uCamPos.y, ${Go.toFixed(1)}) - ${(Go*.35).toFixed(1)},
    mod(aSeed.z + drift.y - uCamPos.z, ${Be.toFixed(1)}) - ${(Be*.5).toFixed(1)}
  );
  vec3 wp = uCamPos + rel;

  /**
   * 自转 + 翻转抖颤。
   *
   * ang 是绕视线方向的自转；
   * flutter 把 Y 轴压扁到 0.42~1.0，模拟叶子翻面时投影面积变小。
   * 这一项是"像落叶"与"像贴纸"的分界线。
   */
  float ang = uTime * (1.8 + seedW * 2.4) * uSpinScale + aSeed.x * 3.1;
  float ca = cos(ang), sa = sin(ang);
  float flutter = 0.42 + 0.58 * abs(sin(uTime * (2.6 + seedW * 2.1) * uSpinScale + aSeed.y * 2.3));

  /// 大小 0.075~0.143m（真实阔叶约 10cm；花瓣乘 0.86）
  float sz = (0.075 + seedW * 0.068) * uSizeScale;
  vec2 c2 = vec2(aCorner.x, aCorner.y * 2.0 - 1.0);
  vec2 rC = vec2(c2.x * ca - c2.y * sa, (c2.x * sa + c2.y * ca) * flutter);
  wp += (uCamRight * rC.x + uCamUp * rC.y) * sz;

  vUv = c2 * 0.5 + 0.5;
  vKind = seedW;

  /**
   * 距离淡出：近处淡入、远处淡出。
   *
   * 近处淡出是必须的（贴在镜头上的粒子会糊满半个屏幕）；
   * 远处淡出更重要 —— 34m 盒子里远处的粒子只有几个像素，
   * 会变成闪烁的噪点。
   *
   * 远处用 1 − smoothstep(near, far, d) 而不是 smoothstep(far, near, d)：
   * 后者 edge0 > edge1，是 GLSL 规范里的**未定义行为**。
   * 多数驱动碰巧能跑，但那是在赌实现（换台机器可能整片消失）。
   * 雪的 far 给到 34m（远处也要看到在下雪），秋叶只有 18.5m。
   */
  float d = length(rel);
  vFade = smoothstep(uFadeInA, uFadeInB, d) * (1.0 - smoothstep(uFadeOutB, uFadeOutA, d));

  /**
   * 室内不上雪（用户："怎么屋里也下雪"）。
   *
   * 粒子盒跟随相机，不知道墙的存在 —— 站在室内时整盒粒子会穿过屋顶
   * 落到房间里。这里按每片雪的世界坐标判断是否在建筑体积内：
   * 在 footprint 内且低于屋顶 → 直接透明。
   *
   * 视觉上等价于"雪花落到屋顶就停了"，从窗户/门口往外看仍有雪
   * （室外部分不受影响），只有建筑体积内部被挖空。
   */
  if (insideBuilding(wp)) vFade = 0.0;

  gl_Position = uViewProj * vec4(wp, 1.0);
}
`,kr=`
precision highp float;
varying vec2 vUv;
varying float vKind;
varying float vFade;

uniform vec3 uLeafColA;
uniform vec3 uLeafColB;
uniform float uLight;
/** 0 = 秋叶（长椭圆 + 叶脉），1 = 樱花瓣（顶端带缺口），2 = 雪花（圆形柔边） */
uniform float uStyle;

void main() {
  vec2 p = vUv * 2.0 - 1.0;

  float leafMask;
  if (uStyle < 0.5) {
    /**
     * 秋叶轮廓：椭圆遮罩。
     *
     * 「abs(p.x)*1.25 + p.y*p.y*0.95」 在中心为 0、边缘到 1 附近，
     * 用 smoothstep(0.95, 0.42, ...) 反相 → 中心 1、边缘 0。
     * 1.25 让形状横向收窄（叶子是长的，不是圆的）。
     */
    leafMask = smoothstep(0.95, 0.42, abs(p.x) * 1.25 + p.y * p.y * 0.95);
  } else if (uStyle < 1.5) {
    /**
     * 樱花瓣：下窄上宽 + 顶端中央一个缺口。
     *
     * 宽度系数随 p.y 从 1.9（根部/窄）变到 1.2（瓣尖/宽），
     * 于是轮廓是"水滴"而不是椭圆；顶端再用一条细窄的缺口切一刀，
     * 这是樱花花瓣最好认的特征（远看只有一个像素宽也成立）。
     */
    float dPetal = abs(p.x) * (1.90 - 0.35 * p.y) + p.y * p.y * 0.85;
    float petal = smoothstep(0.98, 0.40, dPetal);
    float notch = smoothstep(0.10, 0.0, abs(p.x)) * smoothstep(0.35, 0.85, p.y);
    leafMask = petal * (1.0 - 0.85 * notch);
  } else {
    /**
     * 雪花：圆形 + 软边。
     *
     * 不做六角形 —— 一片雪在这个项目里只占 3~6 像素，
     * 六角的细节全在亚像素上，只会变成闪烁。圆形柔边反而更"像雪"：
     * 真实雪片在失焦时本来就是一团圆点。
     */
    leafMask = smoothstep(1.02, 0.55, length(p));
  }
  if (leafMask < 0.08) discard;

  vec3 col;
  if (uStyle < 1.5) {
    /// 中脉：秋叶明显一点，花瓣几乎没有
    float vein = smoothstep(0.14, 0.0, abs(p.x)) * (uStyle < 0.5 ? 0.20 : 0.05);
    col = mix(uLeafColA, uLeafColB, vKind) * uLight * (1.0 - vein);
  } else {
    /**
     * 雪：中心亮、边缘略暗（有一点点厚度感）。
     *
     * 亮度不直接用 uLight —— 阴天 uLight 只有 0.6，雪会变成灰点，
     * 看起来像下灰而不是下雪。取 0.55 + 0.45*uLight：
     * 亮处仍随天气变化，但暗不到失去"白"的身份。
     */
    float core = smoothstep(0.75, 0.0, length(p));
    col = mix(uLeafColA, uLeafColB, core) * (0.55 + 0.45 * uLight);
  }

  if (leafMask * vFade < 0.02) discard;
  gl_FragColor = vec4(col, leafMask * vFade * (uStyle > 1.5 ? 0.78 : 0.90));
}
`;class Rr{root=new pt;geometry;material;mesh;tmpCamPos=new B;tmpRight=new B;tmpUp=new B;style=Qe;windScale=1;windDrift=0;windDir=new vt(.94,.34).normalize();lastTime=null;constructor(){this.root.name="leaves";const t=new Zn,e=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,-.5],[.5,.5],[-.5,.5]],s=new Float32Array(e.length*3),o=new Float32Array(e.length*2);e.forEach(([h,d],f)=>{s[f*3]=0,s[f*3+1]=0,s[f*3+2]=0,o[f*2]=h*2,o[f*2+1]=d+.5}),t.setAttribute("position",new ft(s,3)),t.setAttribute("aCorner",new ft(o,2));let a=1374496523;const i=()=>(a=a*1664525+1013904223>>>0,a/4294967296),r=new Float32Array(vo*3);for(let h=0;h<vo;h++)r[h*3]=(i()-.5)*Be,r[h*3+1]=i()*Go,r[h*3+2]=(i()-.5)*Be;t.setAttribute("aSeed",new Ke(r,3)),t.instanceCount=fo[Qe].count,t.boundingSphere=new jn(new B,1/0),this.geometry=t;const{boxes:c,tops:l}=Zo();this.material=new Se({uniforms:{uViewProj:{value:new Gt},uCamPos:{value:new B},uCamRight:{value:new B(1,0,0)},uCamUp:{value:new B(0,1,0)},uTime:{value:0},uLeafColA:{value:new B},uLeafColB:{value:new B},uOccluder:{value:c},uOccluderTop:{value:l},uWind:{value:1},uWindDrift:{value:0},uWindDir:{value:new vt(.94,.34).normalize()},uFallScale:{value:1},uSpinScale:{value:1},uSizeScale:{value:1},uDriftScale:{value:1},uFadeInA:{value:2.6},uFadeInB:{value:5.2},uFadeOutA:{value:18.5},uFadeOutB:{value:9.5},uStyle:{value:0},uLight:{value:1}},vertexShader:Ar,fragmentShader:kr,transparent:!0,depthWrite:!1,depthTest:!0,blending:qn,side:lt}),this.setStyle(Qe),this.mesh=new H(t,this.material),this.mesh.frustumCulled=!1,this.mesh.renderOrder=20,this.root.add(this.mesh)}update(t,e,s=1){e.updateMatrixWorld();const o=this.lastTime===null?0:Math.min(.1,Math.max(0,t-this.lastTime));this.lastTime=t,this.windDrift+=o*1.1*this.windScale;const a=this.material.uniforms;a.uTime.value=t,a.uWind.value=this.windScale,a.uWindDrift.value=this.windDrift,a.uWindDir.value.copy(this.windDir),a.uViewProj.value.multiplyMatrices(e.projectionMatrix,e.matrixWorldInverse),this.tmpCamPos.setFromMatrixPosition(e.matrixWorld),this.tmpRight.setFromMatrixColumn(e.matrixWorld,0),this.tmpUp.setFromMatrixColumn(e.matrixWorld,1),a.uCamPos.value.copy(this.tmpCamPos),a.uCamRight.value.copy(this.tmpRight),a.uCamUp.value.copy(this.tmpUp),a.uLight.value=s}setStyle(t){const e=fo[t]??fo[Qe];this.style=e.key;const s=this.material.uniforms;s.uLeafColA.value.set(e.colA[0],e.colA[1],e.colA[2]),s.uLeafColB.value.set(e.colB[0],e.colB[1],e.colB[2]),s.uStyle.value=e.key==="sakura"?1:e.key==="snow"?2:0,s.uSizeScale.value=e.sizeScale,s.uFallScale.value=e.fallScale,s.uSpinScale.value=e.spinScale,s.uDriftScale.value=e.driftScale,s.uFadeInA.value=e.fadeIn[0],s.uFadeInB.value=e.fadeIn[1],s.uFadeOutA.value=e.fadeOut[0],s.uFadeOutB.value=e.fadeOut[1],this.geometry.instanceCount=Math.min(vo,e.count)}setWind(t,e,s){this.windScale=Math.min(2.2,Math.max(.2,t)),this.windDir.set(e,s);const o=this.windDir.length();o>1e-6&&this.windDir.multiplyScalar(1/o)}get windInfo(){return{dir:[this.windDir.x,this.windDir.y],scale:this.windScale,drift:this.windDrift}}dispose(){this.geometry.dispose(),this.material.dispose(),this.root.clear()}get info(){return{count:this.geometry.instanceCount,renderOrder:this.mesh.renderOrder,visible:this.root.visible,hasFade:this.material.fragmentShader.includes("vFade"),indoorMasked:this.material.vertexShader.includes("insideBuilding(wp)"),indoorMaskBeforeClip:this.material.vertexShader.indexOf("insideBuilding(wp)")>=0&&this.material.vertexShader.indexOf("insideBuilding(wp)")<this.material.vertexShader.lastIndexOf("gl_Position = uViewProj"),style:this.style,wind:this.windScale}}setVisible(t){this.root.visible=t}}const qo=`
// 2D → 1D 哈希。常数取自经典 GLSL 哈希（避开 sin 精度问题，纯乘加）。
float fpsHash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// 平滑插值的 value noise（比 gradient noise 便宜，云/雾这种软结构够用）
float fpsNoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = fpsHash21(i);
  float b = fpsHash21(i + vec2(1.0, 0.0));
  float c = fpsHash21(i + vec2(0.0, 1.0));
  float d = fpsHash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

/**
 * 5 层 fbm，每层旋转 37° 再放大 2.03 倍。
 * 旋转是必须的：只做 2 倍放大会让各八度的网格对齐，出现明显的十字状条纹
 * （俗称"格子云"）。旋转后各八度方向不同，纹理才自然。
 */
float fpsFbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 5; i++) {
    v += a * fpsNoise2(p);
    p = m * p * 2.03;
    a *= 0.5;
  }
  return v;
}

/** 低层数 fbm：只需要柔和大结构时用（省一半 ALU）。 */
float fpsFbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * fpsNoise2(p);
    p = m * p * 2.07;
    a *= 0.5;
  }
  return v;
}
`,Er=`
float fpsIgn(vec2 pixel) {
  return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
}
`,No=132*Math.PI/180,je=4096,xo=1024;function Lr(n){let t=n>>>0;return()=>(t=t*1664525+1013904223>>>0,t/4294967296)}function Dr(n){const e=document.createElement("canvas");e.width=64,e.height=64;const s=e.getContext("2d"),o=Math.round(n[0]*255),a=Math.round(n[1]*255),i=Math.round(n[2]*255),r=s.createRadialGradient(64/2,64/2,0,64/2,64/2,64/2);return r.addColorStop(0,"rgba(255,255,255,1)"),r.addColorStop(.12,`rgba(${o},${a},${i},0.96)`),r.addColorStop(.36,`rgba(${o},${a},${i},0.28)`),r.addColorStop(1,`rgba(${o},${a},${i},0)`),s.fillStyle=r,s.fillRect(0,0,64,64),e}function Ir(){const n=document.createElement("canvas");n.width=je,n.height=xo;const t=n.getContext("2d");t.fillStyle="#000",t.fillRect(0,0,je,xo);const e=Lr(1470283998),o=[[.72,.8,1],[1,.95,.88],[1,.58,.3],[.45,.85,1]].map(Dr),a=()=>{const d=e();return d<.7?0:d<.88?1:d<.96?2:3},i=xo/No,r=Math.cos(No),c=(d,f,u,g,m)=>{const p=(f/(Math.PI*2)+.5)*je,w=d*i,v=Math.max(.28,Math.sin(d))*u,x=u;t.globalAlpha=g;for(const y of[-je,0,je])t.drawImage(m,p-v/2+y,w-x/2,v,x)};t.globalCompositeOperation="lighter";const l=(d,f,u,g,m)=>{for(let p=0;p<d;p++){const w=e(),v=Math.acos(1-w*(1-r)),x=(e()*2-1)*Math.PI,y=f+e()*(u-f),M=g+Math.pow(e(),1.8)*(m-g);c(v,x,y,M,o[a()])}};l(260,3.2,6.5,.35,1),l(900,1.9,3.4,.12,.42),l(1900,1.1,2,.04,.14);const h=new Kt(n);return h.wrapS=oe,h.wrapT=os,h.minFilter=jt,h.magFilter=jt,h.generateMipmaps=!1,h.colorSpace=Xn,h}function Wr(){return{zenith:new Z(3107760),mid:new Z(7250900),horizon:new Z(13229293),cloudLit:new Z(16513007),cloudDark:new Z(8359587),sunTint:new Z(16771524),coverage:.46,streak:0,drift:.9,cloudOctaves:5,starAmount:0}}function Fr(n){const t={...Wr(),...n.params},e=Ir(),s={uZenith:{value:t.zenith.clone()},uMid:{value:t.mid.clone()},uHorizon:{value:t.horizon.clone()},uCloudLit:{value:t.cloudLit.clone()},uCloudDark:{value:t.cloudDark.clone()},uSunTint:{value:t.sunTint.clone()},uSunDir:{value:new B(0,1,0)},uTime:{value:0},uCoverage:{value:t.coverage},uStreak:{value:t.streak},uDrift:{value:t.drift},uStarTex:{value:e},uStarAmount:{value:t.starAmount},uStarPole:{value:new B(0,.6428,-.766).normalize()},uStarRef:{value:new B(1,0,0)},uStarInvMax:{value:1/No}},o=new Se({side:Oo,depthWrite:!1,fog:!1,uniforms:s,vertexShader:`
      varying vec3 vDir;
      void main() {
        /**
         * **必须在顶点里归一化，不能把原始 position 传到片元再归一化。**
         *
         * 踩过的坑：原来传 position（半径 1500 的球坐标），片元里 normalize。
         * 屏幕顶边会有一排像素在地平线色和天顶色之间反复跳，
         * 逐像素极差 93（8 帧连拍，正常应 <12）。
         *
         * 原因是插值精度：半径 1500 的坐标，两个相邻顶点相距 147m，
         * 光栅化时在其中插出中间值再 normalize —— 归一化会把这个
         * 147m 的线性插值之差放大成很大的角度差（far plane 附近
         * 浮点有效位只剩几米）。极点/接缝附近尤其明显。
         *
         * 顶点里先归一化后，插值的是**单位向量**，误差与半径无关。
         * 顶点密度（64×40）足够让单位向量的线性插值误差 < 0.3°。
         */
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      precision highp float;

      uniform vec3 uZenith;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudDark;
      uniform vec3 uSunTint;
      uniform vec3 uSunDir;
      uniform float uTime;
      uniform float uCoverage;
      uniform float uStreak;
      uniform float uDrift;
      uniform sampler2D uStarTex;
      uniform float uStarAmount;
      uniform vec3 uStarPole;
      uniform vec3 uStarRef;
      uniform float uStarInvMax;

      varying vec3 vDir;

      ${qo}
      ${Er}

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;

        // ---------- 1. 三段式大气梯度 ----------
        /**
         * 抬头的视角（俯视图）下 y 很大，怎么调都好看；
         * 但**站在地面上平视时 y 全在 ±0.1 以内**，绝大部分像素落在
         * 第一段 smoothstep 的起点附近 —— 那里过渡还没开始，
         * 整片画面直接是 uHorizon 的纯色（实测 (201,220,237)
         * 铺满屏幕中间 60% 宽、从上到下不带渐变，看着像有东西挡住视线）。
         *
         * 所以第一段的区间必须压到地平线附近：
         * - 原来 (-0.04, 0.22)：y=0 时只走 15%，还是纯地平线色
         * - 现在 (-0.02, 0.085)：y=0 时约 18%，但 y=0.05（≈3° 仰角）
         *   已经到 74%，y=0.085（≈5°）完全变成 uMid。
         *   人站着看天，3~5° 就是"大半屏"的位置，这样才有肉眼可辨的蓝。
         */
        vec3 sky = mix(uHorizon, uMid, smoothstep(-0.02, 0.085, y));
        sky = mix(sky, uZenith, smoothstep(0.10, 0.62, y));

        // 地平线以下（俯视地面时偶尔会看到穹顶下缘）：继续压向雾色，
        // 不留一条硬边，远处地面与天空才能无缝衔接。
        sky = mix(sky, uHorizon * 0.94, smoothstep(0.0, -0.12, y));

        // ---------- 2. 太阳方向 ----------
        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(d, sunDir), 0.0);

        /**
         * 太阳本体：用角度阈值而不是 pow 画圆盘。
         *
         * pow(sunDot, N) 的问题是**没有边界** —— 它从中心一路衰减到 90°，
         * 用 N=420 时半高宽约 2.2°，但尾部长得离谱，叠加到 255 之后
         * 看起来是一个边缘发虚的大圆斑，而不是"一个太阳"。
         *
         * 真实太阳的角直径约 0.53°，游戏里为了可见性放大到约 2.5°。
         * 用 acos 求实际夹角，smoothstep 给一个 0.35° 的软边，
         * 这样圆盘有明确的边缘，且**角尺度与相机位置无关**（天空是无限远的）。
         *
         * 为什么不做成独立 mesh：做过，会歪。
         * mesh 放在 sunDir*300 处，相机不在原点时，从相机看 mesh 的方向
         * 与绝对 sunDir 差一个视差角，结果天空的太阳和 mesh 的太阳错位，
         * 两个白斑叠在一起变成竖着的鸡蛋（实测 99x128，比例 0.77）。
         * 天空 shader 里画则天然正确 —— 它本来就是按视线方向采样的。
         */
        float sunAngle = acos(clamp(sunDot, -1.0, 1.0));   // 弧度
        // 真实太阳角直径 0.53°，游戏里放大到 3.2° 才有存在感。
        // 半径 0.028 rad ≈ 1.6°；0.35° 的软边（比真太阳的 0.03° 软得多，
        // 但硬边在 8bit 屏幕上会有锯齿，宁可略软）。
        const float SUN_RADIUS = 0.028;
        float disc = 1.0 - smoothstep(SUN_RADIUS - 0.006, SUN_RADIUS + 0.006, sunAngle);

        // Mie 前向散射：太阳周围的大气光晕。
        // 两个不同幂次叠加 = 一个宽而弱的外晕 + 一个窄而强的内核，
        // 单用一个 pow 会得到"发光的圆片"，不像大气散射。
        // 太阳压向地平线时宽晕额外加强（穿射的大气厚度最大，
        // 参考图的"金光带"就是这一项撑起来的）。
        float horizonBoost = 1.0 - smoothstep(0.0, 0.5, abs(y));
        /**
         * 夜晚的"太阳圆盘"就是月亮。白天圆盘给 12.0 的 HDR 辐亮度，
         * 夜里如果照搬，月亮会亮得像探照灯（用户："夜晚月亮太亮"）。
         * 按 starAmount 从"太阳"平滑过渡到"月亮"：圆盘压到 1/10，
         * Mie 光晕也收到 22%，只剩一圈很淡的月晕。
         */
        float nightK = smoothstep(0.05, 0.9, uStarAmount);
        vec3 mie = uSunTint * (
          0.16 * pow(sunDot, 3.0) * (0.65 + 0.9 * horizonBoost) +
          0.42 * pow(sunDot, 24.0) * (0.55 + 0.45 * horizonBoost)
        );
        mie *= mix(1.0, 0.22, nightK);
        sky += mie;

        // 圆盘本身的辐亮度（线性 HDR，远高于 1.0），
        // 交给渲染器的 ACES 压成纯白
        sky += uSunTint * disc * mix(12.0, 1.2, nightK);

        // ---------- 2.5 夜晚：星点 + 地平线城市辉光 ----------
        /**
         * 星点贴图是**绕天极的极坐标**（u = 绕极方位角，v = 离极角），
         * 由视线方向现算 (θ, φ) 采样 —— 见 starField 的文件头。
         * 星星在云之前加到 sky 上：云量大的夜晚星点自动被云盖住，
         * 这是免费的"夜晚 + 暴雨看不到星星"。
         *
         * 淡出两处：
         * - 地平线附近（y 从 0.015 到 0.11）：星点落进山影/雾里，
         *   硬切会在山脊上留一圈整齐的亮点；
         * - 贴图底缘（v 靠近 1 = θ 接近 132°）：贴图外没有星，
         *   边缘要给 smoothstep，否则地平线下会出现一条采样硬边。
         */
        if (uStarAmount > 0.001) {
          vec3 pole = normalize(uStarPole);
          vec3 sref = normalize(uStarRef);
          vec3 east = cross(sref, pole);
          float theta = acos(clamp(dot(d, pole), -1.0, 1.0));
          float phi = atan(dot(d, east), dot(d, sref));
          vec2 suv = vec2(phi * 0.15915494 + 0.5, theta * uStarInvMax);
          vec3 st = texture2D(uStarTex, suv).rgb;
          float starFade = smoothstep(0.015, 0.11, y) * (1.0 - smoothstep(0.90, 1.0, suv.y));
          sky += st * (uStarAmount * starFade);

          /**
           * 城市辉光：参考图地平线上那圈暖橙。
           *
           * 真实的成因是远处城镇灯光被大气散射 —— 贴地最浓、
           * 20° 仰角内消散，方位上带低频起伏（城镇不是均匀一圈灯）。
           * 它是星点夜空的"地面锚点"：没有这圈暖光，画面会分不清
           * 是夜空还是贴图没加载（纯黑）。
           */
          float az2 = atan(d.z, d.x);
          float glow = pow(clamp(1.0 - max(y, 0.0) * 5.5, 0.0, 1.0), 2.4);
          float gn = fpsNoise2(vec2(az2 * 2.1 + 13.7, 0.5)) * 0.6
                   + fpsNoise2(vec2(az2 * 5.3, 2.2)) * 0.4;
          sky += vec3(0.085, 0.038, 0.014) * glow * (0.30 + 0.70 * gn) * uStarAmount;
        }

        // ---------- 3. 云的采样坐标 ----------
        // 把视线投影到一块"虚拟云平面"上。d.xz / (y + k) 就是标准做法：
        // y 越小（视线越平），投影越远，云被压缩得越扁 —— 正是真实透视。
        // k = 0.14 决定压缩强度，太大会让地平线附近的云糊成一片。
        vec2 cloudUv = d.xz / (max(y, 0.0) + 0.14);
        cloudUv *= 0.62;
        // 漂移：云随时间缓慢横移。用 uv 偏移而不是 uTime 参与噪声，
        // 这样云的形状会保持，只整体平移（直接给 fbm 加时间会"沸腾"）
        cloudUv += vec2(uTime * uDrift * 0.012, uTime * uDrift * 0.007);

        // 云量控制：coverage 越高，阈值越低，云覆盖越广
        float thr = mix(0.62, 0.34, clamp(uCoverage, 0.0, 1.0));

        // ---------- 4. 高层积云 ----------
        float f1 = fpsFbm2(cloudUv * 1.35);
        // 二次扰动：用第一层的结果偏移第二层的采样点，
        // 让云边缘产生"卷曲/翻涌"的形态，而不是规整的团块
        float f2 = fpsFbm2(cloudUv * 3.1 + vec2(f1 * 1.15, -f1 * 0.85));
        float shape = f1 * 0.58 + f2 * 0.42;

        float density = smoothstep(thr, thr + 0.26, shape);

        // 地平线附近必须淡出：那里的 cloudUv 会趋近无穷，
        // 不淡出就会出现横向拉伸的条纹（这是投影法的固有问题）
        density *= smoothstep(0.0, 0.10, y);
        // 天顶也稍淡，让"抬头看到深蓝天"这件事成立
        density *= mix(1.0, 0.72, smoothstep(0.55, 1.0, y));

        // ---------- 5. 低层贴地云带 ----------
        // 方位角 + 高度做 fbm：这层的云不会随视线产生透视，
        // 而是贴着地平线环绕一圈，形成远山上方那条雾带。
        float az = atan(d.z, d.x);
        float bank = fpsFbm3(vec2(az * 4.2 + uTime * uDrift * 0.004, y * 9.5));
        float bankMask = smoothstep(0.012, 0.075, y) * smoothstep(0.30, 0.10, y);
        float lowBank = smoothstep(0.46, 0.66, bank) * bankMask * 0.85;

        // ---------- 5.5 晚霞层云（横向云街）----------
        /**
         * 参考图的晚霞是**水平层叠**的：贴地平线一摞橙红透光的云条，
         * 上面才是深蓝天。投影法的主积云做不出这种层理（它的压扁
         * 方向是径向的），所以单独加一层：采样坐标取
         * （方位角, 视线高度），方位向低频、仰角向高频 ——
         * 云自然沿地平线拉成一条条横带，抬头看是递远的层。
         *
         * 只在 uStreak > 0 时出现（环境合成按太阳高度驱动，
         * 正午为 0，黄昏/黎明到 0.4~0.5）。
         */
        float st = fpsFbm2(vec2(az * 2.4 + uTime * uDrift * 0.0035, y * 22.0));
        float streakMask = smoothstep(0.012, 0.10, y) * (1.0 - smoothstep(0.24, 0.44, y));
        float streakD = smoothstep(0.50, 0.68, st) * streakMask * uStreak;
        // 云条的暖光注入量由"离太阳方位的角度"决定：
        // 日落一侧的云被从下方点亮成橙金色，背面只剩冷蓝。
        float azLit = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)),
                                  normalize(vec3(sunDir.x, 0.001, sunDir.z))), 0.0), 2.2);
        vec3 streakCol = mix(uCloudDark * 0.9, uCloudLit * (0.75 + 1.05 * azLit), 0.28 + 0.72 * azLit);

        float totalCloud = clamp(max(density, lowBank), 0.0, 1.0);

        // ---------- 6. 云的明暗 ----------
        // 银边：在"朝太阳偏移"的位置再采一次，取差值判断哪一侧被照亮。
        // 这是让云有"体积"的关键 —— 只按 sunDot 染色会得到均匀发光的棉花。
        vec2 litOffset = sunDir.xz * 0.16;
        float litSample = fpsFbm2((cloudUv + litOffset) * 1.35);
        float lit = clamp((f1 - litSample) * 4.6 + 0.42, 0.0, 1.0);

        // 太阳正对的云顶部更亮
        lit += pow(sunDot, 2.4) * 0.30;
        // 云体越厚越暗（模拟自遮挡）
        lit -= smoothstep(0.55, 0.95, shape) * 0.22;
        lit = clamp(lit, 0.0, 1.0);

        vec3 cloudCol = mix(uCloudDark, uCloudLit, smoothstep(0.18, 0.78, lit));
        // 银边高光：云边缘的强散射，允许超过 1.0 让 tone mapping 压出亮部层次
        float rim = smoothstep(0.55, 0.92, lit) * (1.0 - smoothstep(0.72, 1.0, totalCloud));
        cloudCol += uCloudLit * rim * 0.55 * (0.35 + 0.65 * pow(sunDot, 1.6));

        // 云底的冷色反光（天空散射打到云肚子上的蓝光）
        cloudCol = mix(cloudCol, cloudCol * vec3(0.82, 0.88, 1.06), (1.0 - lit) * 0.55);

        // ---------- 7. 合成 ----------
        // 云不透明度不要到 1.0：留一点天空透出来，云才"薄"，
        // 全遮会变成一块灰板，也丢掉了地平线的空气感
        float cloudAlpha = totalCloud * mix(0.92, 0.74, smoothstep(0.02, 0.20, y));
        vec3 col = mix(sky, cloudCol, cloudAlpha);

        // 晚霞层云压在最后：横云条要能盖在团云前面才有"一层摞一层"
        // 的层理；乘 0.85 留一点透光，保持薄云的空气感
        col = mix(col, streakCol, clamp(streakD, 0.0, 1.0) * 0.85);

        // 太阳本体已经在第 2 步用角度阈值画进 sky 里了，
        // 这里不再叠加 pow(sunDot, 420) 那类核心 ——
        // 两处叠加会把边缘重新糊开，圆盘又变回"发虚的圆斑"。

        // ---------- 8. 输出 ----------
        // 这里**不做 tone mapping**：天空是光源，HDR 值交给渲染器统一处理，
        // 否则 p95 会被压到 195 上下，高光层次全丢。
        // 但 sRGB 编码必须自己做 —— ShaderMaterial 不会自动转换。
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>

        // 抖动：打散 8bit 量化台阶（大面积平滑渐变必然出现色阶带）
        // 幅度 ±0.5/255 刚好够打散台阶，又不产生可见噪点
        float ign = fpsIgn(gl_FragCoord.xy);
        gl_FragColor.rgb += (ign - 0.5) / 255.0;
      }
    `}),a=new Lt(n.radius,64,40),i=new H(a,o);return i.renderOrder=-2,i.frustumCulled=!1,{mesh:i,material:o,setSunDirection(r){s.uSunDir.value.copy(r).normalize()},setTime(r){s.uTime.value=r},applyParams(r){s.uZenith.value.copy(r.zenith),s.uMid.value.copy(r.mid),s.uHorizon.value.copy(r.horizon),s.uCloudLit.value.copy(r.cloudLit),s.uCloudDark.value.copy(r.cloudDark),s.uSunTint.value.copy(r.sunTint),s.uCoverage.value=r.coverage,s.uStreak.value=r.streak,s.uStarAmount.value=r.starAmount},dispose(){a.dispose(),o.dispose(),e.dispose()}}}function _r(n){const{renderer:t,skyMesh:e}=n,s=n.size??256,o=n.groundBounce??new Z(7038544),a=new is,i=e.parent,r=e.position.clone();a.add(e),e.position.set(0,0,0);const c=new Lt(s*.5,16,12,Math.PI,Math.PI,0,Math.PI/2),l=new Vt({color:o.clone().multiplyScalar(.3),side:Oo,fog:!1}),h=new H(c,l);a.add(h);const d=new Oa(s,{type:Ho,generateMipmaps:!1,minFilter:jt,magFilter:jt}),f=new Ha(1,4e3,d);f.position.set(0,0,0);const u=t.toneMapping,g=t.getRenderTarget();t.toneMapping=Ba;try{f.update(t,a)}finally{t.toneMapping=u,t.setRenderTarget(g),i&&i.add(e),e.position.copy(r),c.dispose(),l.dispose()}const m=new Qn(t);m.compileCubemapShader();const p=m.fromCubemap(d.texture);return d.dispose(),m.dispose(),{texture:p.texture,dispose(){p.dispose()}}}function Gr(n,t){const e=new Qn(n),s=new is;s.background=t.clone();const o=e.fromScene(s,0,.1,100);return e.dispose(),{texture:o.texture,dispose(){o.dispose()}}}const Qo=new B(38,76,52),yo=Qo.length();class Nr{constructor(t,e){this.scene=t,this.track=e,this.build()}handle=null;mesh=null;envBake=null;envBaseIntensity=.85;get dome(){return this.handle}build(){const t=new Z(q.world.skyZenith),e=new Z(q.world.skyMid),s=new Z(q.world.skyHorizon),o=Fr({radius:950,params:{zenith:t,mid:e,horizon:s,coverage:q.sky.coverage,drift:q.sky.drift,cloudOctaves:q.sky.cloudOctaves}});this.handle=o,this.track(o.material),this.track(o.mesh.geometry),this.mesh=o.mesh,this.scene.add(o.mesh),o.setSunDirection(Qo.clone().normalize())}bakeEnvironment(t){if(!(!this.mesh||this.envBake))try{this.envBake=_r({renderer:t,skyMesh:this.mesh,size:q.sky.envMapSize,groundBounce:new Z(9077352)}),this.scene.environment=this.envBake.texture,this.envBaseIntensity=.85,this.scene.environmentIntensity=this.envBaseIntensity}catch(e){console.warn("[SkySystem] IBL 烘焙失败，退化为纯色环境:",e),this.envBake=Gr(t,new Z(q.world.skyHorizon)),this.scene.environment=this.envBake.texture,this.envBaseIntensity=.6,this.scene.environmentIntensity=this.envBaseIntensity}}sync(t,e){this.mesh&&this.mesh.position.set(t,0,e)}setTime(t){this.handle?.setTime(t)}dispose(){this.envBake?.dispose(),this.envBake=null,this.scene.environment=null,this.handle=null,this.mesh=null}}const Or={ground:{macroFreq:.085,microFreq:.52,albedoGain:.34,normalGain:.85,roughGain:.16,fadeNear:26,fadeFar:72},road:{macroFreq:.13,microFreq:.85,albedoGain:.22,normalGain:.62,roughGain:.22,fadeNear:30,fadeFar:80},concrete:{macroFreq:.22,microFreq:1.1,albedoGain:.15,normalGain:.2,roughGain:.1,fadeNear:34,fadeFar:90},backdrop:{macroFreq:.05,microFreq:.3,albedoGain:.05,normalGain:0,roughGain:0,fadeNear:200,fadeFar:600}};function Hr(n,t,e,s){const o=n.macroFreq.toFixed(4),a=n.microFreq.toFixed(4),i=(n.albedoGain*t).toFixed(3),r=(n.normalGain*t).toFixed(3),c=(n.roughGain*t).toFixed(3);return{colorPatch:`
      {
        vec2 wp = vEnvWorld.xz;

        /**
         * 细节淡出。远处直接整段跳过，省 ALU 也省掉"爬雪花"。
         * 0.002 这个阈值意味着淡出到 0.2% 以下就认为完全不可见。
         */
        float detailFade = ${`smoothstep(${s.toFixed(1)}, ${e.toFixed(1)}, vEnvViewDist)`};

        if (detailFade > 0.002) {
          /**
           * 三档尺度。
           *
           * - m1 大尺度（约 12m 周期，fpsFbm3 自带 3 个八度）：决定"这一片是草还是秃土"
           * - m2 米级（约 2m）：土块被踩乱的密度
           * - m3 厘米级：只给近距离粗糙手感，远处被 detailFade 吃掉
           *
           * 权重 0.55/0.30/0.15 参照参考项目 pvFbm2 的 0.58/0.28/0.14。
           * 照搬的理由是它确实给出"大结构主导、细节点缀"的自然分布；
           * 等权重会让画面变成均匀花斑，像喷了一层噪点。
           *
           * **归一化系数 3.4 是必须的，不能省。**
           * fbm 是多个 [0,1] 噪声的加权平均，结果集中在 0.35~0.65，
           * 所以 (m - 0.5) 实际只有 ±0.15 左右；按权重再衰减一次后
           * 只剩 ±0.08。若直接拿它乘增益，最终反照率扰动只有标称值的
           * 1/4，怎么调增益都"看不出效果"。乘 3.4 把典型值拉回 ±0.5，
           * 后面 albedoGain 才真正等于"最大相对扰动"。
           */
          float m1 = fpsFbm3(wp * ${o});
          float m2 = fpsNoise2(wp * ${a});
          float m3 = fpsNoise2(wp * ${a} * 5.7);
          float shade01 = (m1 - 0.5) * 0.55 + (m2 - 0.5) * 0.30 + (m3 - 0.5) * 0.15;
          float shade = clamp(shade01 * 3.4, -1.0, 1.0);

          diffuseColor.rgb *= 1.0 + shade * ${i} * detailFade;

          /**
           * 色相偏移（±3%）。
           *
           * 纯按亮度乘会得到"灰阶发霉"的质感；真实土壤的暗部偏冷
           * （潮湿的阴影反射天光），亮部偏暖（干燥的有机质）。
           * 只给 ±3%，再多就能看出红绿分离，非常假。
           */
          diffuseColor.rgb *= vec3(1.0 - shade * 0.030, 1.0, 1.0 + shade * 0.030);

          /**
           * 法线扰动：中心差分求梯度。
           *
           * 参考项目 stoneGradX / gritNX 的写法：
           *   (noise(p + e) - noise(p - e)) * k
           * 得到噪声场的偏导，正好可当切平面方向上的坡度。
           *
           * 两级叠加：低频给"土包/坑"的大起伏，高频给"碎石"的细搓感。
           * 高频权重只有 0.4，因为它的梯度本身更陡，等权会让地面像砂纸。
           *
           * e 取 0.07 世界米：太小（<0.02）会被浮点精度吃掉，尤其远处
           * vEnvWorld 数值已经到几十上百，减法直接丢精度；太大（>0.3）
           * 会把相邻两个凸起平均掉，梯度趋近 0，扰动等于没做。
           */
          float e = 0.07;
          float gx1 = fpsNoise2(wp * ${o} * 3.2 + vec2(e, 0.0)) - fpsNoise2(wp * ${o} * 3.2 - vec2(e, 0.0));
          float gz1 = fpsNoise2(wp * ${o} * 3.2 + vec2(0.0, e)) - fpsNoise2(wp * ${o} * 3.2 - vec2(0.0, e));
          float gx2 = fpsNoise2(wp * ${a} + vec2(e, 0.0)) - fpsNoise2(wp * ${a} - vec2(e, 0.0));
          float gz2 = fpsNoise2(wp * ${a} + vec2(0.0, e)) - fpsNoise2(wp * ${a} - vec2(0.0, e));

          vEnvNormalPerturb = vec3(
            (gx1 * 1.9 + gx2 * 0.8) * ${r} * 4.0,
            0.0,
            (gz1 * 1.9 + gz2 * 0.8) * ${r} * 4.0
          );
          vEnvRoughBias = shade * ${c} * 0.5;
        } else {
          vEnvNormalPerturb = vec3(0.0);
          vEnvRoughBias = 0.0;
        }
      }`,roughPatch:`
      roughnessFactor = clamp(roughnessFactor + vEnvRoughBias, 0.04, 1.0);`,normalPatch:`
      normal = normalize(normal + (viewMatrix * vec4(vEnvNormalPerturb, 0.0)).xyz);`}}const An=new WeakMap;let Br=0;function Es(n,t){const{kind:e,strength:s=1}=t,o=Or[e],a=t.fadeNear??o.fadeNear,i=t.fadeFar??o.fadeFar,r=Hr(o,s,a,i),c=n.onBeforeCompile;n.onBeforeCompile=(l,h)=>{c&&c(l,h),l.vertexShader=l.vertexShader.replace("#include <common>",`#include <common>
        varying vec3 vEnvWorld;
        varying float vEnvViewDist;`).replace("#include <begin_vertex>",`#include <begin_vertex>
        vEnvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        // 与相机的距离在世界空间算。不能用 gl_FragCoord.z：
        // 那是屏幕空间非线性深度，换算成米还要拆投影矩阵，得不偿失。
        vEnvViewDist = distance(vEnvWorld, cameraPosition);`),l.fragmentShader=l.fragmentShader.replace("#include <common>",`#include <common>
        varying vec3 vEnvWorld;
        varying float vEnvViewDist;
        // 三段注入之间的片元级中转量（不是 varying，同一片元内先后使用）
        vec3 vEnvNormalPerturb = vec3(0.0);
        float vEnvRoughBias = 0.0;
        ${qo}`).replace("#include <color_fragment>",`#include <color_fragment>
${r.colorPatch}`).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
${r.roughPatch}`).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
${r.normalPatch}`)},n.customProgramCacheKey=()=>{let l=An.get(n);return l===void 0&&(l=++Br,An.set(n,l)),`envDetail#${l}-${e}-${s.toFixed(2)}-${a}-${i}`},n.needsUpdate=!0}function Ms(n,t){let e=n*374761393+t*668265263|0;return e=(e^e>>>13)*1274126177,e=e^e>>>16,(e>>>0)%1e5/1e5}function La(n,t){const e=Math.floor(n),s=Math.floor(t),o=n-e,a=t-s,i=o*o*(3-2*o),r=a*a*(3-2*a),c=Ms(e,s),l=Ms(e+1,s),h=Ms(e,s+1),d=Ms(e+1,s+1);return(c*(1-i)+l*i)*(1-r)+(h*(1-i)+d*i)*r}function _s(n,t,e){let s=0,o=.5;const a=.8,i=.6;let r=n,c=t;for(let l=0;l<e;l++){s+=o*La(r,c);const h=(r*a-c*i)*2.03,d=(r*i+c*a)*2.03;r=h,c=d,o*=.5}return s}function Gs(n,t,e){const s=Math.min(1,Math.max(0,(e-n)/(t-n)));return s*s*(3-2*s)}function Ur(n,t,e,s){const o=Math.hypot(n,t),a=Gs(e+20,e+120,o),i=_s(n*.0085,t*.0085,4),r=_s(n*.026,t*.026,2),c=(i-.5)*44+(r-.5)*7;let l=0;{let f=.5,u=.0022,g=n,m=t;const p=.8,w=.6;for(let v=0;v<4;v++){const x=La(g*u,m*u);l+=f*(1-Math.abs(x*2-1));const y=(g*p-m*w)*2.11,M=(g*w+m*p)*2.11;g=y,m=M,f*=.52}}const h=Gs(.18,.42,o/900);return a*9+a*(c+l*h*s)}function Yr(n){const{radius:t,segments:e,flatRadius:s}=n,o=new Nt(t*2,t*2,e,e);o.rotateX(-Math.PI/2);const a=o.getAttribute("position");for(let u=0;u<a.count;u++){const g=a.getX(u),m=a.getZ(u),p=Ur(g,m,s,58);a.setY(u,p-(p<.001?.02:0))}a.needsUpdate=!0,o.computeVertexNormals();const i=new Float32Array(a.count*3),r=new Z(3622447),c=new Z(7173731),l=new Z(8225401),h=new Z;for(let u=0;u<a.count;u++){const g=a.getX(u),m=a.getZ(u),p=a.getY(u),w=Math.hypot(g,m),v=_s(g*.045+11.3,m*.045-7.7,3),x=_s(g*.16+3.1,m*.16+5.9,2);h.copy(r),h.offsetHSL((v-.5)*.04,(v-.5)*.08,(v-.5)*.08+(x-.5)*.04),h.lerp(c,Gs(170,430,w));const y=Gs(22,50,p)*.4;y>0&&h.lerp(l,y),i[u*3]=h.r,i[u*3+1]=h.g,i[u*3+2]=h.b}o.setAttribute("color",new ft(i,3)),o.computeBoundingSphere();const d=new O({color:16777215,vertexColors:!0,roughness:1,metalness:0});Es(d,{kind:"backdrop",strength:2});const f=new H(o,d);return f.position.y=-.06,f.receiveShadow=!1,f.castShadow=!1,f.frustumCulled=!1,{mesh:f,dispose(){o.dispose(),d.dispose()}}}const Kr=`
/**
 * 到最近道路路缘的欧氏距离（路面内 = 0，路外为正）。
 * 每条路是一个轴对齐矩形带，取矩形 SDF 的最小值。
 */
float fpsRoadEdgeDist(vec2 p) {
  float d = 1e6;
${Te.map(n=>`  {
    vec2 q = vec2(abs(p.x - (${n.cx.toFixed(3)})) - ${n.hx.toFixed(3)},
                  abs(p.y - (${n.cz.toFixed(3)})) - ${n.hz.toFixed(3)});
    d = min(d, length(max(q, 0.0)));
  }`).join(`
`)}
  return d;
}

/**
 * 到最近路缘的内缩量（路面内为正，路外为负）。
 * 每条带沿**短轴**量到自己的中心线，取 max（最近的那条路缘）：
 * 南北向带的短轴是 x，东西向带的短轴是 z。
 */
float fpsRoadInset(vec2 p) {
  float d = -1e6;
${Te.map(n=>n.hz>=n.hx?`  d = max(d, ${n.hx.toFixed(3)} - abs(p.x - (${n.cx.toFixed(3)})));`:`  d = max(d, ${n.hz.toFixed(3)} - abs(p.y - (${n.cz.toFixed(3)})));`).join(`
`)}
  return d;
}
`,$r=`
/**
 * 到最近土径边缘的有符号距离（负 = 在径面上，即"踩进土里的深度"）。
 */
float fpsTrailDist(vec2 p) {
  float d = 1e6;
${aa.map(n=>`  {
    vec2 a = vec2(${n.ax.toFixed(2)}, ${n.az.toFixed(2)});
    vec2 b = vec2(${n.bx.toFixed(2)}, ${n.bz.toFixed(2)});
    vec2 ab = b - a;
    vec2 ap = p - a;
    float t = clamp(dot(ap, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    d = min(d, length(ap - ab * t) - mix(${n.wa.toFixed(2)}, ${n.wb.toFixed(2)}, t));
  }`).join(`
`)}
  return d;
}
`,Vr=`
/**
 * 返回 vec4(法线扰动 x, 法线扰动 z, 波脊, 落点闪光)。
 *
 * 法线扰动不加归一化，由调用方按积水强度加权后叠到地面上。
 *
 * ## 为什么除了法线还要单独返回"波脊"
 *
 * 只给法线扰动时，涟漪**只有在中远距离才看得见** —— 那里的水面在掠射，
 * 法线一偏，反射到的天色就变了，环就浮出来了。可雨点恰恰是打在**脚边**
 * 最该看见：俯视时视野角只有三十来度，菲涅尔权重掉到 0.05，水面基本是
 * 一层深色水底，法线怎么偏都还是那个深色，环彻底消失（实拍确认过）。
 *
 * 真实水环在俯视下是靠**波峰接光更亮、波谷更暗**被看见的，所以这里额外
 * 返回一个有符号的波脊值（正 = 峰，负 = 谷），由调用方在最后一段直接加到
 * 像素上。这不是物理光照，是把"水面起伏"用一个显式项补回来，
 * 代价只有一次加法。
 *
 * 第 4 个分量只放落点中心那一瞬的亮点（水花溅起），恒为正。
 */
vec4 fpsRainRipples(vec2 wp, float t, float viewDist) {
  vec2 totN = vec2(0.0);
  float crest = 0.0;
  float flash = 0.0;

  /**
   * ---- 八度 0：主涟漪 3x3 格 ----
   *
   * 环半径上限 0.125m < 半格 0.16m，邻格的环最多伸进本格 0.125m，
   * 3x3 已完全覆盖。格子再小就会让"每格都有环"糊成噪声，再大就回到
   * 大水波 —— 0.32m 是"一眼能数出几个环、但整体是密的"那个区间。
   */
  float nearFade = smoothstep(16.0, 7.0, viewDist);
  if (nearFade > 0.02) {
    vec2 p = wp * 3.1;
    vec2 baseCell = floor(p);
    vec2 f = fract(p);
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        vec2 cell = baseCell + vec2(float(dx), float(dy));
        float h = fpsHash21(cell + 13.7);
        /// 只有 72% 的格子真的落雨：全落会让整片水面糊成"沸腾"，看不出环
        if (h < 0.28) continue;
        /**
         * 周期 0.25~0.45 秒。
         *
         * 上一版是 0.6~0.95 秒（环慢慢扩张）—— 那正是"晕"的根源：
         * 慢环在水面上划出一道道清晰的圆弧扫过去，眼睛会不由自主地跟着追。
         * 真实雨点打出的水冠 0.2 秒内就散完了。
         */
        float ph = fract(t * (2.4 + h * 2.2) + h * 3.7);
        /// 落点在格内随机偏 0.15~0.85，避免所有环同心（那是靶子不是雨）
        vec2 center = vec2(float(dx), float(dy)) + 0.15
                    + 0.70 * vec2(fpsHash21(cell + 3.1), fpsHash21(cell + 9.7));
        vec2 d = f - center;
        float r = length(d) + 1e-4;

        float ringR = ph * 0.125;
        /// 前半程迅速长起来，后半程随 (1-ph)^2 变淡 —— 真实水环也是这样
        float fade = (1.0 - ph) * (1.0 - ph) * smoothstep(0.0, 0.05, ph);
        float q1 = (r - ringR) / 0.021;
        float q2 = (r - ringR * 0.62) / 0.013;
        float ring1 = exp(-q1 * q1) * fade;
        float ring2 = exp(-q2 * q2) * fade * 0.50;
        /// 环带内再乘一层高频正弦：一个环其实是"一圈圈"的，不是单薄的一条线
        float wave = sin((r - ringR) * 105.0) * (ring1 + ring2);
        totN += (d / r) * wave * 0.22 * nearFade;
        crest += wave * 0.55 * nearFade;

        /// 落点中心的一瞬亮点 = 水花溅起（只在寿命最初 0.10 秒）
        float qc = r / 0.022;
        flash += exp(-qc * qc) * smoothstep(0.10, 0.0, ph) * 0.55 * nearFade;
      }
    }
  }

  /**
   * ---- 八度 1：毛细水花 3x3 格 ----
   *
   * 频率是主涟漪的 2.3 倍、寿命更短、没有次环 —— 它不负责"涟漪"的形状，
   * 只负责近处那层"噼里啪啦"的细节。
   */
  float fineFade = smoothstep(6.0, 2.5, viewDist);
  if (fineFade > 0.02) {
    vec2 p = wp * 7.1;
    vec2 baseCell = floor(p);
    vec2 f = fract(p);
    for (int dy = -1; dy <= 1; dy++) {
      for (int dx = -1; dx <= 1; dx++) {
        vec2 cell = baseCell + vec2(float(dx), float(dy));
        float h = fpsHash21(cell + 51.3);
        float ph = fract(t * (3.4 + h * 2.8) + h * 5.1);
        vec2 center = vec2(float(dx), float(dy)) + 0.18
                    + 0.64 * vec2(fpsHash21(cell + 11.4), fpsHash21(cell + 23.9));
        vec2 d = f - center;
        float r = length(d) + 1e-4;
        float ringR = ph * 0.050;
        float fade = (1.0 - ph) * (1.0 - ph) * smoothstep(0.0, 0.06, ph);
        float q1 = (r - ringR) / 0.007;
        float ring1 = exp(-q1 * q1) * fade;
        float w1 = sin((r - ringR) * 190.0) * ring1;
        totN += (d / r) * w1 * 0.055 * fineFade;
        crest += w1 * 0.28 * fineFade;
        flash += ring1 * 0.22 * fineFade;
      }
    }
  }

  return vec4(totN, clamp(crest, -0.9, 0.9), min(flash, 1.2));
}
`,Xr=`
/**
 * 表层基底参数（线性空间）。
 *
 * 这些数值来自参考项目 track_ground.js 的 Theme 4「GOLDEN BIRCH VALLEY」
 * 一系（本项目目标环境：秋季林地军事基地）。用户提供的参考截图
 * （clipboard 那张）实测主色是：
 *   上部 rgb(148,161,147)  绿偏灰（远处林地）
 *   中部 rgb(105,133,125)  青绿（近处深林）
 *   底部 rgb(86,86,84)     深灰（地面阴影）
 * 特点是**绿/青占比高、饱和度低、整体偏冷**，与绿野林的印象相反 ——
 * 参考截图是一片背光的密林，颜色被压暗压灰了。
 *
 * 所以草地基准色不能取"鲜草绿"，要取偏冷、偏灰的青绿；
 * 落叶是点缀而不是主色，密度必须控住。
 */
const vec3 GRASS_BASE   = vec3(0.058, 0.104, 0.078);   // 冷青绿（阴处草地，蓝通道保留）
const vec3 GRASS_WARM   = vec3(0.118, 0.122, 0.062);   // 秋草偏黄
const vec3 MUD_DRY      = vec3(0.150, 0.128, 0.082);   // 干土压暗（降低土黄冲击）
const vec3 MUD_WET      = vec3(0.052, 0.048, 0.036);
const vec3 LEAF_GOLD_A  = vec3(0.320, 0.210, 0.055);
const vec3 LEAF_GOLD_B  = vec3(0.460, 0.300, 0.075);
const vec3 MOSS_DARK    = vec3(0.042, 0.108, 0.046);
const vec3 MOSS_LIGHT   = vec3(0.098, 0.196, 0.072);
const vec3 ROCK_DARK    = vec3(0.062, 0.068, 0.062);
const vec3 ROCK_WARM    = vec3(0.148, 0.140, 0.120);

/**
 * 一片落叶：网格哈希法。
 *
 * 参考项目 track_ground.js 731-765 行的实现，做了三点简化：
 *  - 去掉 「vAttr.x」（路面横向位置），改用世界坐标判断"是否在草丛里"
 *  - 叶形用更少的运算（参考项目那版为了动画做了额外旋转）
 *
 * 为什么必须用网格而不是噪声：噪声给出的是连续斑块，边缘永远糊；
 * 而落叶在视觉上**必须是边缘锐利的独立小块**。哈希网格天然做到这点。
 */
vec3 goldenLeafLayer(vec2 wp, vec3 baseAlb, float leafDensity) {
  if (leafDensity < 0.01) return baseAlb;

  vec2 grid = wp * 1.42;
  vec2 cell = floor(grid);
  vec2 f = fract(grid) - 0.5;

  /** 三个独立哈希：是否长叶 / 叶心偏移 / 叶朝向与大小 */
  float h1 = fpsHash21(cell + 11.3);
  float h2 = fpsHash21(cell + 27.1);
  float h3 = fpsHash21(cell + 43.9);

  /**
   * 阈值控制密度。参考项目按"路面边缘/内侧"给不同的阈值
   * （0.825 / 0.948），这里按 leafDensity 连续插值。
   */
  float thresh = mix(0.96, 0.78, leafDensity);
  if (h1 <= thresh) return baseAlb;

  // 叶心在格内随机偏移，避免所有叶子都长在格子中心形成可见网格
  vec2 off = f - (vec2(h2, h3) - 0.5) * 0.52;

  // 随机旋转：不转的话所有叶子朝向一致，一眼就看出是程序生成
  float ang = h1 * 28.0;
  float ca = cos(ang), sa = sin(ang);
  vec2 r = vec2(off.x * ca - off.y * sa, off.x * sa + off.y * ca);

  /**
   * 叶形：椭圆 + 垂直于长轴的二次项。
   *
   * 「length(vec2(x, y * (1.85 + 0.55*|x|)))」 中那个随 |x| 增长的比例，
   * 让叶尖比叶身更细，得到尖头形状 —— 这是参考项目里最精巧的一处，
   * 只用一次 length 就做出了杨柳叶轮廓。
   */
  float scale = mix(0.15, 0.24, fract(h2 * 9.7));
  vec2 lp = r / scale;
  float d = length(vec2(lp.x, lp.y * (1.85 + 0.55 * abs(lp.x))));
  float leaf = smoothstep(1.0, 0.46, d);
  if (leaf < 0.01) return baseAlb;

  // 叶脉：沿短轴的暗线
  float vein = smoothstep(0.18, 0.0, abs(lp.y)) * 0.26;

  // 叶色在金黄~橙褐之间按哈希选择，避免一整片同色
  vec3 leafCol = mix(
    mix(LEAF_GOLD_A, LEAF_GOLD_B, h2),
    vec3(0.300, 0.280, 0.095),
    step(0.68, h3)
  ) * (0.88 + vein);

  // 叶子下方的接地阴影：参考项目用了 0.34 的压暗，这里同值
  float shadow = smoothstep(1.30, 0.72, d) * (1.0 - leaf) * 0.34;
  baseAlb *= (1.0 - shadow);
  return mix(baseAlb, leafCol, leaf * 0.92);
}

/**
 * 计算地表反照率、粗糙度与法线扰动。
 *
 * 这一整段是参考项目 track_ground.js 第 545~628 行的结构移植，
 * 去掉了贴图采样（用户要求）与车辆相关项（本项目无车）。
 */
void fpsGroundShade(
  vec3 wp, vec3 V, vec3 baseN, float viewDist,
  out vec3 albedo, out float rough, out vec3 normal
) {
  vec2 p = wp.xz;

  /**
   * ---- 1. 斜率与"岩石出露"掩码 ----
   *
   * 参考项目用 「slope = 1 - N.y」，然后 「rockMask = max(坡度项, 陡坎项)」。
   * 我们的关卡地面是平的（N.y = 1），所以坡度项恒为 0，
   * 岩石出露完全由噪声决定 —— 这正是"军事基地平整地块里有几块裸土"的效果。
   */
  float slope = 1.0 - clamp(baseN.y, 0.0, 1.0);
  float rockOutcrop = fpsFbm3(p * 0.14 + vec2(-1.7, 3.4));
  float screeVein = fpsFbm3(p * 0.34 + vec2(5.1, -2.8));
  float earthPatch = smoothstep(0.42, 0.76, fpsFbm3(p * 0.19 + vec2(-4.3, 1.6)));

  float rockMask = smoothstep(0.42, 0.68, rockOutcrop * 0.72 + screeVein * 0.28 + slope * 0.4);

  /**
   * ---- 2. 泥土层 ----
   *
   * 干湿双极插值：「mix(MUD_DRY, MUD_WET, wetness)」。
   * 参考项目用 capillaryRim + rutMask 决定湿度；我们没有车辙，
   * 改用低频噪声当"低洼积水处"，这样雨后的水洼会在固定位置出现，不会随机跳。
   */
  float wetness = smoothstep(0.46, 0.74, fpsFbm3(p * 0.085 + vec2(2.6, -1.2)));
  vec3 mudAlb = mix(MUD_DRY, MUD_WET, wetness);

  /**
   * 碎石与土团。
   *
   * 参考项目这两项都在厘米级（3.8 / 9.5 / 1.45），
   * 且**叠加而不是混合**（「mudAlb *= 0.74 + 0.46*mudClod」）——
   * 乘法的好处是不会把泥底色冲掉，只在上面加明暗颗粒。
   */
  float gravel = smoothstep(0.56, 0.80, fpsNoise2(p * 3.8 + vec2(1.7, -2.3))) * 0.65
               + smoothstep(0.60, 0.84, fpsNoise2(p * 9.5 - vec2(4.1, 2.9))) * 0.35;
  float mudChunk = smoothstep(0.54, 0.78, fpsFbm3(p * 1.45 + vec2(0.8, 3.1)));
  mudAlb *= (0.74 + 0.46 * mudChunk);

  vec3 wetStone = mix(vec3(0.150, 0.145, 0.135), vec3(0.280, 0.270, 0.255),
                      fpsNoise2(p * 14.0));
  mudAlb = mix(mudAlb, wetStone, smoothstep(0.48, 0.82, gravel) * 0.62);

  /**
   * ---- 3. 岩石层 ----
   *
   * 参考项目的 strata 是"沿世界 y 的正弦 + 噪声相位偏移"，
   * 因为沉积岩是水平层状。我们的地面没有高度差，照搬会得到一条水平纹理
   * 在整个平面上滑动 —— 所以这里改用 xz 平面内的走向，
   * 用 「p.x + p.y」 的对角方向模拟岩层倾角。
   */
  float strataPhase = p.x * 0.62 + p.y * 0.78;
  float strata = 0.5 + 0.5 * sin(strataPhase * 3.2 + fpsFbm3(p * 0.24) * 4.4);
  vec3 rockAlb = mix(ROCK_DARK, ROCK_WARM, clamp(strata * 0.62 + rockOutcrop * 0.38, 0.0, 1.0));
  rockAlb *= (0.72 + 0.28 * fpsNoise2(p * 6.5));

  /**
   * ---- 4. 草地层 ----
   *
   * 参考项目草地是 「grassAlb * (1.08, 1.02, 0.86)」（秋季偏黄）。
   * 这里用两级噪声在 GRASS_BASE / GRASS_WARM 之间插值：
   * 大尺度决定"这块地是青草还是枯草"，小尺度给草丛的疏密。
   */
  float grassTone = smoothstep(0.34, 0.72, fpsFbm3(p * 0.21 + vec2(-3.2, 1.4)));
  vec3 grassAlb = mix(GRASS_BASE, GRASS_WARM, grassTone);
  // 草丛的明暗斑（参考项目里叫 detailG，是草叶自身的密度差）
  grassAlb *= (0.82 + 0.36 * fpsNoise2(p * 2.6));
  grassAlb *= (0.90 + 0.20 * fpsNoise2(p * 11.0));

  /**
   * ---- 5. 五层混合 ----
   *
   * 参考项目的结构（track_ground.js 625-627）：
   *   screeMix = mix(grassAlb, mix(mudAlb*0.92, rockAlb*0.88, screeVein), earthPatch*0.52)
   *   groundAlb = mix(mudAlb, mix(screeMix, rockAlb, rockMask), grassMask)
   *
   * 注意 「*0.92 / *0.88」 这种压暗：参考项目用它表达"过渡带比纯材质略暗"，
   * 因为过渡带上往往有更多阴影和碎屑。照搬，因为它确实让五层的接缝不明显。
   */
  vec3 screeMix = mix(grassAlb, mix(mudAlb * 0.92, rockAlb * 0.88, smoothstep(0.35, 0.72, screeVein)),
                      earthPatch * 0.52);

  /**
   * ⚠️ 关键差异：这里没有 vAttr.x（路面横向位置）。
   *
   * 参考项目用 「grassMask = smoothstep(0.94, 1.18, edgeCoord)」 把路面和
   * 路肩分开，因为它的几何是沿道路生成的一条带子，天生有"横向坐标"。
   * 我们的几何是**一整块平面**，没有这个概念。
   *
   * 所以用"到最近路缘的距离"重建这个坐标 —— 路网由
   * fpsRoadEdgeDist 从 levelLayout.ROAD_BANDS 生成（见文件顶部），
   * 加路/改路时这里不需要动。
   */
  float distToRoad = fpsRoadEdgeDist(p);

  /**
   * 路面到草地的过渡，加噪声扰动让边界不规则（参考项目的 edgeFbm）。
   *
   * 过渡宽度只给 1.8m（0.4 → 2.2）：给到 4m 会让"路肩"变成一大片土黄，
   * 而参考截图里土黄只占很小比例，画面主体是绿。这是"绿不够"的直接原因，
   * 第一版给 0.4~2.2 时路侧 2m 全是泥。
   */
  float edgeFbm = fpsFbm3(p * 0.34);
  float edgeCoord = distToRoad + (edgeFbm - 0.48) * 1.6;
  float grassMask = smoothstep(0.3, 1.6, edgeCoord);

  // 苔藓带：草与土交界那条深绿带。参考项目给 0.56 的混合强度
  float mossStrip = smoothstep(-0.2, 0.5, edgeCoord)
                  * (1.0 - smoothstep(0.5, 1.8, edgeCoord));

  vec3 groundAlb = mix(mudAlb, mix(screeMix, rockAlb, rockMask), grassMask);
  groundAlb = mix(groundAlb, mix(MOSS_DARK, MOSS_LIGHT, rockOutcrop), mossStrip * 0.56);

  /**
   * ---- 5.5 土径 ----
   *
   * 用户这一轮要求"路网合理"：柏油路在房区边缘收住之后，
   * "路通向远方"由 levelLayout.TRAILS 的土径承担（林径 + 村道 + 菜畦）。
   * 这里按"到径缘的有符号距离"混入踩实的土色：
   *
   * - 边缘用与路肩同一套 edgeFbm 扰动（幅度 0.9m，比路肩的 1.6m 小）：
   *   土径是被脚踩出来的，边界比推土机铺的路更毛糙、更窄；
   * - 内芯 94% 混土、留 6% 草色 —— 踩不死的那几根草比"纯土条"真实；
   * - 径面把落叶密度清掉（见下方 leafDensity 一行）：
   *   人来人往的小径不会积一层金叶，这是"有人走"的暗示。
   */
  float trailDist = fpsTrailDist(p);
  float trailEdge = trailDist + (edgeFbm - 0.48) * 0.9;
  float trailK = smoothstep(0.45, -0.15, trailEdge);
  vec3 trailAlb = mix(vec3(0.118, 0.098, 0.066), vec3(0.150, 0.132, 0.094),
                      fpsNoise2(p * 0.9 + vec2(2.2, -1.3)));
  trailAlb *= (0.82 + 0.36 * gravel);
  trailAlb *= (0.92 + 0.16 * fpsNoise2(p * 7.0));

  /**
   * ---- 6. 落叶层 ----
   *
   * 参考项目只把落叶放在草地区域，且路面留少量。
   * 我们反过来：落叶主要落在**草地靠路的一侧**，路面基本干净 ——
   * 军事基地有人打扫，路上不该铺满叶子。
   *
   * 密度必须控住：第一版给 「0.55 + 0.45*noise」，结果整片草地铺满金黄，
   * 与参考截图（绿色主导、金黄只是零星点缀）完全不符。
   * 现在降到 「0.18 + 0.30*noise」，只在部分区域成片，其余是散叶。
   */
  float leafDensity = grassMask * (0.18 + 0.30 * fpsNoise2(p * 0.42 + vec2(1.9, 0.0)));
  leafDensity *= 1.0 - trailK;
  groundAlb = goldenLeafLayer(p, groundAlb, leafDensity);
  groundAlb = mix(groundAlb, trailAlb, trailK * 0.94);

  albedo = groundAlb;

  /**
   * ---- 7. 粗糙度 ----
   *
   * 参考项目：泥土 0.84→0.46（湿处更光滑），草地 0.96→0.88，岩石 0.88→0.66。
   * 我们的取值区间基本一致，只是把"湿→光滑"的幅度收窄了一点，
   * 因为本项目是白天，水膜反射不如参考项目的阴雨天那么强。
   */
  float mudRough = mix(0.84, 0.56, wetness);
  mudRough = mix(mudRough, 0.72, smoothstep(0.55, 0.82, gravel));
  float grassRough = mix(0.96, 0.90, grassTone);
  float rockRough = mix(0.88, 0.72, rockOutcrop);
  rough = mix(mix(mudRough, rockRough, rockMask), grassRough, grassMask);
  /// 土径被踩实：比周围草地光滑（0.88），但仍远不如岩面
  rough = mix(rough, 0.88, trailK * 0.8);

  /**
   * ---- 8. 法线扰动 ----
   *
   * 参考项目把法线扰动分成三路再合成：
   *   - 泥层：贴图法线 + 车辙坡度 + 石粒梯度
   *   - 岩层：贴图法线 + 岩层梯度
   *   - 草层：贴图法线 + 起伏梯度
   * 我们没贴图，只保留**梯度**这一路（也就是参考项目里 「stoneGradX」 /
   * 「undX」 那些中心差分项）。原因是梯度是程序化能算出的唯一真实凹凸线索，
   * 而"把噪声当法线贴图用"只会得到均匀的磨砂感，没有结构。
   *
   * 三路分别对应三个尺度：
   *   - 大：地形的缓起伏（这里地面是平的，只给极小的呼吸感）
   *   - 中：土包与碎石（1.5 米级）
   *   - 小：颗粒（10 厘米级）
   */
  float e = 0.08;
  float g1x = fpsNoise2(p * 0.55 + vec2(e, 0.0)) - fpsNoise2(p * 0.55 - vec2(e, 0.0));
  float g1z = fpsNoise2(p * 0.55 + vec2(0.0, e)) - fpsNoise2(p * 0.55 - vec2(0.0, e));
  float g2x = fpsNoise2(p * 4.2 + vec2(e, 0.0)) - fpsNoise2(p * 4.2 - vec2(e, 0.0));
  float g2z = fpsNoise2(p * 4.2 + vec2(0.0, e)) - fpsNoise2(p * 4.2 - vec2(0.0, e));
  float g3x = fpsNoise2(p * 13.0 + vec2(e, 0.0)) - fpsNoise2(p * 13.0 - vec2(e, 0.0));
  float g3z = fpsNoise2(p * 13.0 + vec2(0.0, e)) - fpsNoise2(p * 13.0 - vec2(0.0, e));

  /**
   * 各路权重是"材质差异"的体现，不是随手给的：
   * - 草地：只有中等尺度的起伏（草丛成团），颗粒项几乎为 0（草叶不产生法线）
   * - 泥地：碎石颗粒最明显
   * - 岩石：大尺度走向 + 颗粒都有
   */
  float nMix = mix(mix(2.2, 1.0, gravel), 0.6, grassMask);
  vec3 perturb = vec3(
    (g1x * 1.2 + g2x * nMix + g3x * (1.0 - grassMask) * 1.4) * 0.55,
    0.0,
    (g1z * 1.2 + g2z * nMix + g3z * (1.0 - grassMask) * 1.4) * 0.55
  );
  /// 土径是踩实的平面：凹凸收敛（不然脚边的小径像条搓衣板）
  perturb *= 1.0 - 0.45 * trailK;
  normal = normalize(baseN + perturb);
}
`,Zr=`
/**
 * 路面配色（线性空间）。
 *
 * ## 为什么"中性灰"渲出来是土黄
 *
 * 第一版这四色给的是近中性（PAVE_BASE 0.098/0.100/0.098），
 * 按直觉"水泥就是中性灰"，实测却是 rgb(119,109,86) —— 明显土黄。
 *
 * 原因：albedo 不是像素值，它还要乘上入射光。本项目白天化的太阳和
 * 天空 IBL 都是**暖调**（见 GameConfig.world 的 sunColor 与 skyHorizon），
 * 中性 albedo 反射暖光，结果必然偏黄。地面草地之所以看着是青绿，
 * 是因为它的 albedo（0.058,0.104,0.078）蓝通道本来就高于直觉值。
 *
 * 所以路面要做到视觉中性，albedo 必须**反向偏蓝**。
 * 实测染色比 r:g:b ≈ 1.09 : 1 : 0.79，这里按 1/1.09 与 1/0.79 反算，
 * 再往青灰方向多给一点（参考截图的铺装是冷调），取 b/g ≈ 1.22。
 *
 * 以后若改了太阳色温或天空色，这四个数值必须重新标定 ——
 * 它们不是"水泥的真实颜色"，而是"在这套光照下看着像水泥的颜色"。
 */
const vec3 PAVE_BASE   = vec3(0.092, 0.100, 0.122);   // 水泥灰（反比补偿暖光 → 偏青）
const vec3 PAVE_WORN   = vec3(0.139, 0.148, 0.177);   // 磨白处
const vec3 PAVE_DARK   = vec3(0.055, 0.060, 0.075);   // 裂缝/积灰
const vec3 PAVE_STONE  = vec3(0.165, 0.172, 0.199);   // 露出的碎石

/**
 * 路面着色。
 *
 * 参数 roadInset 是"到最近路缘的内缩量"（由 fpsRoadInset 从
 * ROAD_BANDS 生成）—— 用来在路缘处轻微加深：真实路面靠边的地方
 * 积灰更多，而且这个暗边能让"路"和"路肩"在不看贴图的情况下也能
 * 分辨出来。
 *
 * 注意：本文件所有模板字符串内的注释**禁止出现反引号**，
 * 否则会提前闭合模板（本项目已踩过 4 次，esbuild 报的是
 * "Expected ";" but found ..."，位置指向注释里的英文单词，极易误判）。
 */
void fpsRoadShade(
  vec3 wp, vec3 V, vec3 baseN, float viewDist, float roadInset,
  out vec3 albedo, out float rough, out vec3 normal
) {
  vec2 p = wp.xz;

  /// ---- 1. 基色：双极 + 大尺度浇筑斑驳 ----
  float pavePatch = fpsFbm3(p * 0.09 + vec2(3.1, -1.4));
  vec3 col = mix(PAVE_BASE, PAVE_WORN, smoothstep(0.36, 0.72, pavePatch));

  /// ---- 2. 碎石 ----
  /**
   * 两级频率叠加。参考项目用 3.8 / 9.5，我们照搬但把混合强度提到 0.5：
   * 水泥本身比土更均匀，如果不给足够的碎石颗粒，
   * 路面会变成一块毫无细节的灰板 —— 尤其在无贴图的情况下。
   */
  float gravel = smoothstep(0.58, 0.82, fpsNoise2(p * 3.8 + vec2(1.7, -2.3))) * 0.62
               + smoothstep(0.62, 0.86, fpsNoise2(p * 9.5 - vec2(4.1, 2.9))) * 0.38;
  col = mix(col, PAVE_STONE, smoothstep(0.44, 0.78, gravel) * 0.50);

  /// ---- 3. 裂缝 ----
  /**
   * 用低频噪声取窄阈值带当作裂缝。
   *
   * 关键是**不要用平滑梯度**：裂缝必须是"几乎没有过渡"的细线，
   * 所以两个 smoothstep 的区间都很窄（0.485→0.500）。
   * 给宽了会变成一片模糊的暗斑，看起来像污渍而不是裂缝。
   */
  float crackNoise = fpsFbm3(p * 0.28 + vec2(-2.4, 5.7));
  float crack = smoothstep(0.485, 0.500, crackNoise) * (1.0 - smoothstep(0.512, 0.528, crackNoise));
  col = mix(col, PAVE_DARK, crack * 0.72);

  /// ---- 4. 路缘积灰 ----
  /**
   * 路缘 0.9m 内渐暗。参考项目用 vAttr.x（横向坐标）做这件事，
   * 我们传入路缘内缩量（roadInset，≥0 = 路面内）。
   */
  float edgeDirt = 1.0 - smoothstep(0.0, 0.9, roadInset);
  col *= (1.0 - edgeDirt * 0.22);

  /// ---- 5. 细颗粒（近处才有意义）----
  float fine = fpsNoise2(p * 26.0);
  col *= (0.94 + 0.12 * fine);

  albedo = col;

  /**
   * 粗糙度。
   *
   * 水泥白天是干的：0.82 左右。裂缝处更粗糙（积灰、吸水），给 0.95。
   * 磨白处反而光滑一点（0.68）—— 被轮胎/鞋底磨平了。
   * 这个"磨白处更光滑"的关系是参考项目里 capillaryRim 的用法，
   * 它让路面上那些亮的地方同时有一点反光，看起来才是硬的。
   */
  rough = mix(mix(0.82, 0.68, smoothstep(0.36, 0.72, pavePatch)), 0.95, crack);
  rough = mix(rough, 0.74, smoothstep(0.44, 0.78, gravel) * 0.4);

  /**
   * 法线。
   *
   * 只有三路：碎石颗粒、裂缝边缘、以及裂缝两侧的微小下沉。
   * 不加大尺度起伏 —— 水泥路是平的，给了就会像搓衣板。
   */
  float e = 0.06;
  float gx1 = fpsNoise2(p * 4.8 + vec2(e, 0.0)) - fpsNoise2(p * 4.8 - vec2(e, 0.0));
  float gz1 = fpsNoise2(p * 4.8 + vec2(0.0, e)) - fpsNoise2(p * 4.8 - vec2(0.0, e));
  float gx2 = fpsNoise2(p * 15.0 + vec2(e, 0.0)) - fpsNoise2(p * 15.0 - vec2(e, 0.0));
  float gz2 = fpsNoise2(p * 15.0 + vec2(0.0, e)) - fpsNoise2(p * 15.0 - vec2(0.0, e));

  /// 裂缝边缘：用噪声梯度方向把法线往裂缝两侧推，得到"下陷"感
  float crackGX = (fpsFbm3(p * 0.28 + vec2(0.3, 0.0)) - fpsFbm3(p * 0.28 - vec2(0.3, 0.0))) * crack * 3.0;
  float crackGZ = (fpsFbm3(p * 0.28 + vec2(0.0, 0.3)) - fpsFbm3(p * 0.28 - vec2(0.0, 0.3))) * crack * 3.0;

  vec3 perturb = vec3(
    (gx1 * 1.1 + gx2 * 0.9 + crackGX) * 0.42,
    0.0,
    (gz1 * 1.1 + gz2 * 0.9 + crackGZ) * 0.42
  );
  normal = normalize(baseN + perturb);
}
`;function kn(n,t={}){const e=t.mode??"ground",s=t.fadeNear??30,o=t.fadeFar??90,a={value:0},i={value:0},r={value:0},c={value:new B(.6,.68,.8)},l={value:new B(.2,.3,.5)},h=t.hideIndoors?Zo():null,d=h?jo:"",f=h?`/// 室内（footprint 内且低于屋顶）—— 地面就在里面，雨雪都进不来
          float indoorK = insideBuilding(vGroundWorld) ? 1.0 : 0.0;`:"float indoorK = 0.0;",u=e==="road"?Zr:Xr,g=e==="road"?`
            // 路缘内缩量由 levelLayout.ROAD_BANDS 生成（见 fpsRoadInset）
            float roadInset = fpsRoadInset(vGroundWorld.xz);
            fpsRoadShade(vGroundWorld, V, normalize(vGroundNormalW), fViewDist,
                         roadInset, alb, rgh, nrm);`:`
            fpsGroundShade(vGroundWorld, V, normalize(vGroundNormalW), fViewDist, alb, rgh, nrm);`,m=e==="road"?"smoothstep(0.34, 0.54, pn) * flatness * uWet":"smoothstep(0.62, 0.78, pn) * flatness * uWet";return n.onBeforeCompile=p=>{p.uniforms.uSnow=a,p.uniforms.uWet=i,p.uniforms.uWetTime=r,p.uniforms.uWetSky=c,p.uniforms.uWetSkyTop=l,h&&(p.uniforms.uOccluder={value:h.boxes},p.uniforms.uOccluderTop={value:h.tops}),p.vertexShader=p.vertexShader.replace("#include <common>",`#include <common>
        varying vec3 vGroundWorld;
        varying vec3 vGroundNormalW;`).replace("#include <begin_vertex>",`#include <begin_vertex>
        vGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        // 世界空间法线：地面是旋转过的平面，几何法线在物体空间是 +Z，
        // 直接拿 normal 会得到"朝上"之外的结果，必须过 normalMatrix 再转世界。
        vGroundNormalW = normalize(mat3(modelMatrix) * objectNormal);`),p.fragmentShader=p.fragmentShader.replace("#include <common>",`#include <common>
        varying vec3 vGroundWorld;
        varying vec3 vGroundNormalW;
        /**
         * 三段注入之间的中转量。
         *
         * 必须是**片元级全局变量**而不是局部变量：color_fragment、
         * roughnessmap_fragment、normal_fragment_maps 是三段独立的
         * 顶层语句块，块内声明的变量出了块就没了。
         * 声明必须放在所有使用点之前，所以统一挂在 common 上。
         */
        float gEnvRough = 0.9;
        vec3 gEnvNormal = vec3(0.0, 1.0, 0.0);
        float gEnvHasDetail = 0.0;
        /** 季节积雪 0~1（由 SceneManager.setSeason 写入） */
        uniform float uSnow;
        /** 雨天湿地：湿润度 / 涟漪时间 / 被反射的天空色 */
        uniform float uWet;
        uniform float uWetTime;
        uniform vec3 uWetSky;
        uniform vec3 uWetSkyTop;
        /**
         * 湿地通道的片元级中转量。
         *
         * 与 gEnvRough 同理必须挂在全局：积水的高光补光在
         * dithering_fragment（最后一段）才加，而它算在
         * color_fragment 里 —— 中间隔着 roughness/normal 两段注入，
         * 局部变量活不过去。
         */
        float gWetPuddle = 0.0;
        /** 水面波脊 −1.7~1.7（有符号：峰亮谷暗，在 dithering 里直接加） */
        float gWetCrest = 0.0;
        /** 落点闪光 0~1.2（水花溅起的一瞬，恒为正） */
        float gWetSparkle = 0.0;
        ${d}
        ${qo}
        ${Vr}
        ${Kr}
        ${$r}
        ${u}`).replace("#include <color_fragment>",`#include <color_fragment>
        {
          /**
           * 细节淡出。
           *
           * 远处（>fadeFar）直接用材质的 color 兜底，而不是继续算：
           * 这套着色约 25 次噪声采样/像素，在 72m 外那些像素只占几个像素面积，
           * 全额计算纯属浪费；更关键的是高频噪声在远处会产生"爬雪花"。
           */
          /**
           * 视距必须在**片元**里算，不能在顶点里算完插值过来。
           *
           * 顶点方案只在网格足够密时成立：地形是 160x160 段（0.75m 一格）没问题，
           * 但路面是 PlaneGeometry(w, d) —— **只有 4 个顶点**的长条。一条 40m 长的
           * 路段，插值出来的"距离"在整个表面上都是 20~30m，而那片像素其实离相机
           * 只有 2m。后果是路面永远拿不到近场效果：雨点涟漪的 26m 淡出闸门恒为 0，
           * 整段水花代码一次都没执行（排查了两轮才定位到，用"把湿地块涂洋红"
           * 确认块本身在跑，再逐项排查闸门）。
           */
          float fViewDist = distance(vGroundWorld, cameraPosition);

          float detailFade = smoothstep(${o.toFixed(1)}, ${s.toFixed(1)}, fViewDist);

          if (detailFade > 0.004) {
            vec3 V = normalize(cameraPosition - vGroundWorld);
            vec3 alb; float rgh; vec3 nrm;
            ${g}

            // 远处淡出回材质本色（避免"远端突然换了一套配色"）
            diffuseColor.rgb = mix(diffuseColor.rgb, alb, detailFade);

            gEnvRough = rgh;
            gEnvNormal = normalize(mix(normalize(vGroundNormalW), nrm, detailFade));
            gEnvHasDetail = 1.0;
          } else {
            gEnvHasDetail = 0.0;
          }

          /**
           * ---- 季节积雪 ----
           *
           * 刻意放在 detailFade 判断**之外**：远处地面没有程序化细节
           * （只显示材质兜底色），但雪必须一起白 —— 否则中景会出现
           * 一条"近处白、远处绿"的硬接缝，比不下雪还假。
           *
           * 三层调制：
           * 1. 坡度 —— 陡坡挂不住雪（山丘侧壁会露出草/岩）；
           * 2. 双频噪声 —— 雪被风吹成厚薄斑块，不是一整块白布；
           * 3. 亮色也在两档之间随噪声插值 —— 迎光的雪面更亮，
           *    背风处略暗（单色白会像塑料）。
           *
           * 雪的反照率给 0.52~0.88 线性：真实新雪约 0.8，但我们的太阳
           * 是暖调且曝光有上限，直接给 0.9 会整屏过曝、丢失颗粒边界。
           */
          ${f}

          if (uSnow > 0.001) {
            vec3 nW = normalize(vGroundNormalW);
            float slopeK = smoothstep(0.55, 0.92, nW.y);
            float pn = fpsNoise2(vGroundWorld.xz * 0.33) * 0.62
                     + fpsNoise2(vGroundWorld.xz * 1.65) * 0.38;
            float cover = uSnow * slopeK * mix(0.70, 1.0, smoothstep(0.28, 0.66, pn));
            /// 室内地板不积雪（沿用同一份 indoorK）
            cover *= 1.0 - indoorK;
            vec3 snowAlb = mix(
              vec3(0.515, 0.555, 0.615),
              vec3(0.800, 0.830, 0.880),
              smoothstep(0.18, 0.80, pn)
            );
            diffuseColor.rgb = mix(diffuseColor.rgb, snowAlb, cover);
            /// 雪面比土地/草地都光滑（微晶表层），但仍是漫反射为主
            gEnvRough = mix(gEnvRough, 0.62, cover);
            gEnvHasDetail = 1.0;
          }

          /**
           * ---- 雨天湿地与积水（用户："下雨的时候地面有积水，有反光"）----
           *
           * 移植思路来自参考项目 track_ground.js 的积水段（第 780~850 行）：
           * 1. **水膜压暗**：湿反照率约为干的 0.6 —— 水把入射光折射进表层，
           *    漫反射被吸收掉一部分，这是"湿了会变黑"的物理原因；
           * 2. **积水遮罩**：低频噪声 + 只认平缓地面（陡坡存不住水）；
           * 3. **粗糙度下探到 0.035**：让 scene.environment 的 IBL 变成近镜面反射
           *    —— 这一步是真的"反光"，天空会在水面上出现，而且随视角移动；
           * 4. **雨点涟漪**：静态镜面太假，用哈希格环做落点水花（见
           *    RAIN_RIPPLE_GLSL 的注释，第一版用噪声被用户判为"没有水花"）；
           * 5. 掠射角的菲涅尔天空补光（在 dithering_fragment 里加，
           *    见下方 gWetPuddle）。
           *
           * 与雪的关系：uWet 由上层按 (1 - snowCover) 预乘过，
           * 所以雪地和湿地永远不会同时生效（雪盖住地面就没有水面）。
           */
          if (uWet > 0.001) {
            vec3 nW = normalize(vGroundNormalW);
            /// 只有平缓处积水：0.55 以下（约 33° 坡）存不住水
            float flatness = smoothstep(0.55, 0.92, nW.y);
            float pn = fpsNoise2(vGroundWorld.xz * 0.26) * 0.60
                     + fpsNoise2(vGroundWorld.xz * 0.93) * 0.40;
            /// 阈值按模式分（路面成片、草地只积在低洼），见 puddleExpr 的注释
            /**
             * 室内没有积水也没有涟漪：雨打在屋顶上，屋里地面是干的。
             *
             * 两个都要乘 —— 只压 puddle 的话，室内地面仍会因为 damp
             * 变暗变光滑（像刚拖过地），而雪和雨都已经"进不来"了，
             * 只有地面是湿的会很违和。
             */
            float puddle = ${m} * (1.0 - indoorK);
            /// 湿（不积水）的程度：地面整体都潮，只是没有水面
            float damp = uWet * mix(0.42, 1.0, flatness) * (1.0 - indoorK);
            diffuseColor.rgb *= mix(1.0, 0.62, damp);

            if (puddle > 0.01) {
              /// 水底：吸光的深灰蓝（不是纯黑，纯黑在暗环境里跟阴影糊在一起）
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.038, 0.045, 0.050), puddle * 0.90);

              /**
               * 雨点涟漪。
               *
               * 只有**积水**才起水花：湿但没积水的路面只有水膜，雨点砸上去
               * 溅不起来（那是"潮"，不是"泡在水里"）。所以这里乘 puddle，
               * 不乘 damp —— 乘 damp 会让整片湿路都在抖。
               *
               * 时间用 uWetTime（视觉时钟），冻结时钟时涟漪必须静止，
               * 否则验收脚本的"开/关积水"差分会被涟漪本身污染。
               */
              vec4 rip = fpsRainRipples(vGroundWorld.xz, uWetTime, fViewDist);
              gEnvNormal = normalize(gEnvNormal + vec3(rip.x, 0.0, rip.y) * puddle);
              gWetCrest = rip.z * puddle;
              gWetSparkle = rip.w * puddle;

              gEnvRough = mix(gEnvRough, 0.035, puddle);
              gWetPuddle = puddle;
            } else {
              /// 只是潮：整片更光滑一点，但还不至于照出天空
              gEnvRough = mix(gEnvRough, gEnvRough * 0.62, damp);
            }
            gEnvHasDetail = 1.0;
          }
        }`).replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
        if (gEnvHasDetail > 0.5) roughnessFactor = clamp(gEnvRough, 0.04, 1.0);`).replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
        if (gEnvHasDetail > 0.5) {
          normal = normalize((viewMatrix * vec4(gEnvNormal, 0.0)).xyz);
        }`).replace("#include <dithering_fragment>",`#include <dithering_fragment>
        if (gWetPuddle > 0.01) {
          vec3 vWet = normalize(cameraPosition - vGroundWorld);
          /// 法线带涟漪微扰：完全平的水面反射是一块纯色，加起伏才有碎光
          vec3 nWet = normalize(gEnvNormal);
          float ndv = clamp(dot(nWet, vWet), 0.0, 1.0);
          float wetFres = pow(1.0 - ndv, 4.0);
          /**
           * 反射方向决定看到天空的哪一段：俯视（R 朝上）→ 中天（暗蓝）；
           * 掠射（R 贴地平线）→ 地平线（亮）。这一步是"水"与"白斑"的分界线，
           * 少了它整个水面同亮度，眼睛立刻读成雪/漆。
           */
          vec3 R = reflect(-vWet, nWet);
          vec3 skyRefl = mix(uWetSky, uWetSkyTop, smoothstep(0.05, 0.62, clamp(R.y, 0.0, 1.0)));
          /**
           * 云影。
           *
           * 只有一个"平均天空色"时，积水在掠射角会变成一片**均匀的白**
           * ——实拍看起来像铺了一地白漆/残雪。真实水面照出的是带云的天，
           * 亮暗斑驳。把反射方向投影成"天空 uv"取一次低频噪声，
           * 得到的就是随视角滑动的云影，几乎不花钱。
           */
          float skyUv = 1.6 / max(0.30, R.y + 0.40);
          float cloudK = fpsNoise2(R.xz * skyUv + vec2(3.1, 7.7));
          skyRefl *= 0.70 + 0.42 * cloudK;
          /// 水底：极暗的蓝绿（俯视时看得见，掠射时被天空盖住）
          vec3 waterBody = vec3(0.034, 0.043, 0.047);
          vec3 reflCol = mix(waterBody, skyRefl, 0.28 + 0.60 * wetFres);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, reflCol, gWetPuddle * (0.50 + 0.34 * wetFres));

          /**
           * 水花碎光。
           *
           * 涟漪的环顶把天光**反到眼睛里**那一瞬是"白色小亮点"，
           * 这是"雨在水面上"最直接的证据 —— 只有法线扰动没有亮度的话，
           * 环看起来像水在呼吸，不像有东西在砸。
           *
           * 之所以能在这里直接加：dithering_fragment 已经过了
           * tone mapping 与色彩空间转换（见 meshphysical 的片元尾部顺序），
           * gl_FragColor 此刻是 0~1 的显示值，加一个 0.05~0.15 就是
           * "亮 13~38 级"，正好是小亮点而不是过曝块。
           *
           * 幅度必须随 wetFres 走：正面俯视时水面本来就在反射中天（暗），
           * 一个恒定亮度的点会像贴在玻璃上的贴纸。
           */
          /**
           * 波脊分两笔写：峰抬亮、谷压暗，但**幅度不对称**（亮 0.46 / 暗 0.29）。
           *
           * 对称写会让整片水面看起来像刻上去的黑白线条（实拍第一版就是这样，
           * 因为水面本来就暗，再往下压 0.2 就顶到底了，谷变成一条纯黑色描边）。
           * 真实水面的波谷只是"反射方向偏了一点"，不会比水体本身黑多少。
           */
          float crestK = 0.46 + 0.26 * wetFres;
          gl_FragColor.rgb += vec3(0.62, 0.72, 0.88) * max(gWetCrest, 0.0) * crestK;
          gl_FragColor.rgb *= 1.0 - clamp(-gWetCrest, 0.0, 1.0) * crestK * 0.62;
          gl_FragColor.rgb += vec3(0.86, 0.92, 1.00) * gWetSparkle * (0.12 + 0.16 * wetFres);
        }`)},n.customProgramCacheKey=()=>`groundShader-${e}-${s}-${o}-${h?"in":"out"}`,n.needsUpdate=!0,{setSnow(p){a.value=Math.min(1,Math.max(0,p))},setWetness(p){i.value=Math.min(1,Math.max(0,p))},setWetTime(p){r.value=p%3600},setSkyTint(p,w){c.value.set(p[0],p[1],p[2]),l.value.set(w[0],w[1],w[2])}}}function jr(n,t){const e=At,s=Math.round(e/.94),o=t(new Nt(e,e,s,s));{const d=o.attributes.position;for(let f=0;f<d.count;f++){const u=d.getX(f),g=-d.getY(f);d.setZ(f,Tt(u,g))}d.needsUpdate=!0,o.computeVertexNormals()}const a=t(new O({color:6649678,roughness:.94,metalness:0})),i=kn(a,{fadeNear:55,fadeFar:130,hideIndoors:!0}),r=new H(o,a);r.rotation.x=-Math.PI/2,r.receiveShadow=!0,n.add(r);const c=t(new O({color:6053976,roughness:.85,polygonOffset:!0,polygonOffsetFactor:-2,polygonOffsetUnits:-4})),l=kn(c,{mode:"road",fadeNear:55,fadeFar:130});for(const d of yi){const f=t(new Nt(d.width,d.depth)),u=new H(f,c);u.rotation.x=-Math.PI/2,u.position.set(d.cx,bi,d.cz),u.receiveShadow=!0,n.add(u)}const h=Yr({radius:900,segments:200,flatRadius:At/2+2});return t(h.mesh.geometry),t(h.mesh.material),n.add(h.mesh),{groundSnow:i,roadSnow:l}}const qr=4,Qr=new Set(["wall","roof","concrete","default"]);class Jr{constructor(t,e,s){this.scene=t,this.track=e,this.patchRoofSnow=s}boxGroups=[];tintFallbacks=new Map;lampMat=null;glassMat=null;build(){const t=this.buildMaterialSet();this.lampMat=t.lamp;const e=new Map;for(const s of le){const o=s.variant??"default",a=s.tint,i=a===void 0?t[o]??t.default:this.tintFallback(o,a),r=s.shadow!==!1,c=o+"|"+(a===void 0?"d":a.toString(16))+"|"+(r?"1":"0");let l=e.get(c);l||(l={key:o,tint:a,mat:i,castShadow:r,boxes:[]},e.set(c,l)),l.boxes.push(s)}for(const s of e.values()){const o=[];for(const r of s.boxes){const c=r.hx*2,l=r.hy*2,h=r.hz*2,d=new Q(c,l,h);d.translate(r.x,r.y,r.z),Qr.has(s.key)&&t0(d.getAttribute("uv"),c,l,h,qr),o.push(d)}const a=ns(o,!1);for(const r of o)r.dispose();if(!a)continue;a.computeBoundingSphere();const i=new H(this.track(a),s.mat);i.castShadow=s.castShadow,i.receiveShadow=!0,i.name="boxes-"+s.key+(s.castShadow?"":"-noshadow"),this.scene.add(i),this.boxGroups.push({key:s.key,tint:s.tint,mesh:i,boxes:s.boxes.length})}}buildMaterialSet(){const t=this.track(new O({color:5659480,roughness:.95}));return this.patchRoofSnow(t),{wall:this.track(new O({color:9209208,roughness:.88,metalness:.03})),roof:t,doorFrame:this.track(new O({color:6252136,roughness:.6,metalness:.4})),windowSill:this.track(new O({color:2767426,roughness:.25,metalness:.5})),ladder:this.track(new O({color:12159534,roughness:.5,metalness:.6})),concrete:this.track(new O({color:10131084,roughness:.95})),trim:this.track(new O({color:16052453,roughness:.55,metalness:.02})),lamp:this.track(new O({color:3814186,roughness:.5,metalness:.3,emissive:16758888,emissiveIntensity:0})),default:this.track(new O({color:8025708,roughness:.9}))}}tintFallback(t,e){const s=t+"|"+e.toString(16),o=this.tintFallbacks.get(s);if(o)return o;const a=this.track(new O({color:e,roughness:t==="wall"||t==="default"?.9:.95,metalness:.02}));return t==="roof"&&this.patchRoofSnow(a),this.tintFallbacks.set(s,a),a}buildWindows(){if(xn.length===0)return;const t=[],e=new Ua,s=new re;for(const r of xn){const c=new Nt(r.w,r.h),l=r.nx===1?Math.PI/2:r.nx===-1?-Math.PI/2:r.nz===1?0:Math.PI;e.set(0,l,0),s.setFromEuler(e),c.applyQuaternion(s),c.translate(r.x,r.y,r.z),t.push(c)}const o=ns(t,!1);for(const r of t)r.dispose();if(!o)return;const a=this.track(new O({color:12572898,roughness:.06,metalness:0,transparent:!0,opacity:.2,depthWrite:!1,side:lt,envMapIntensity:1.3,emissive:16756832,emissiveIntensity:0}));this.glassMat=a;const i=new H(this.track(o),a);i.name="window-glass",i.castShadow=!1,i.receiveShadow=!1,this.scene.add(i)}applyTextures(t){const e=new Map,s=r=>{let c=e.get(r);return c||(c=t.createPlasterMaterial(r),Es(c,{kind:"concrete"}),e.set(r,c)),c},o=new Map,a=r=>{let c=o.get(r);return c||(c=t.createRoofMaterial(r),this.patchRoofSnow(c),Es(c,{kind:"concrete"}),o.set(r,c)),c},i=t.createPlasterMaterial(10131084);Es(i,{kind:"concrete"});for(const r of this.boxGroups){let c=null;r.key==="wall"||r.key==="default"?c=s(r.tint??15394004):r.key==="roof"?c=a(r.tint??5659480):r.key==="concrete"&&(c=i),c&&(r.mesh.material=c)}}dispose(){this.boxGroups.length=0}}function t0(n,t,e,s,o){const a=c=>Math.max(c/o,.05),i=[a(s),a(s),a(t),a(t),a(t),a(t)],r=[a(e),a(e),a(s),a(s),a(e),a(e)];for(let c=0;c<6;c++){const l=c*4;for(let h=0;h<4;h++){const d=l+h;n.setXY(d,n.getX(d)*i[c],n.getY(d)*r[c])}}n.needsUpdate=!0}const e0=120,s0=700;function Ot(n,t){t.setRGB(n[0],n[1],n[2],"srgb-linear")}const Rn=20;function En(n,t,e){const s=e??{};s.sunDir=li(n.elevation,n.azimuth);const o=Math.max(0,n.elevation),a=o>=Rn?0:1-o/Rn,i=Math.max(0,1-o/26),r=1-.35*a,c=t.sunTransmission;s.sunColor=[n.sunColor[0]*c,n.sunColor[1]*c,n.sunColor[2]*c*r],s.sunIntensity=n.sunIntensity*c;const l=n.ambientIntensity*t.ambientBoost;s.hemiSky=[n.skyAmbient[0]*l,n.skyAmbient[1]*l,n.skyAmbient[2]*l*(1-.18*a)],s.hemiGround=[n.groundAmbient[0]*l,n.groundAmbient[1]*l,n.groundAmbient[2]*l],s.hemiIntensity=1,s.fogNear=e0*n.fogScale*t.fogDensity,s.fogFar=s0*n.fogScale*t.fogDensity;const h=t.fogTintAmount*(1-.8*n.starAmount);s.fogColor=[n.fogColor[0]*(1-h)+t.fogTint[0]*h,n.fogColor[1]*(1-h)+t.fogTint[1]*h,n.fogColor[2]*(1-h)+t.fogTint[2]*h];const d=t.fogTintAmount*.55,f=w=>[w[0]*(1-d)+s.fogColor[0]*d,w[1]*(1-d)+s.fogColor[1]*d,w[2]*(1-d)+s.fogColor[2]*d];s.skyZenith=f(n.zenith),s.skyMid=f(n.mid),s.skyHorizon=f(n.horizon);const u=.42+.58*Math.min(1,n.sunIntensity/4);s.cloudBright=[t.cloudBright[0]*n.sunColor[0]*u,t.cloudBright[1]*n.sunColor[1]*u,t.cloudBright[2]*n.sunColor[2]*u*r];const g=.7+.3*n.sunIntensity/4,m=.6*a;s.cloudDark=[t.cloudDark[0]*g*(1-m)+n.zenith[0]*2.4*m,t.cloudDark[1]*g*(1-m)+n.zenith[1]*2.4*m,t.cloudDark[2]*g*(1-m)+n.zenith[2]*2.4*m];const p=1-.85*n.starAmount;return s.cloudBright=[s.cloudBright[0]*p,s.cloudBright[1]*p,s.cloudBright[2]*p],s.cloudDark=[s.cloudDark[0]*p,s.cloudDark[1]*p,s.cloudDark[2]*p],s.cloudCoverage=t.cloudCoverage*(1-.7*n.starAmount),s.cloudStreak=i*(.55+.45*t.cloudCoverage)*(1-.6*t.fogTintAmount),s.exposure=n.exposure,s.bloomStrength=(.28+.68*i)*(1-.3*t.fogTintAmount),s.rainDensity=t.rainDensity,s.rainOpacity=t.rainOpacity,s.wetness=t.wetness,s.tyndallColor=[t.tyndallTint[0]*n.sunColor[0],t.tyndallTint[1]*n.sunColor[1],t.tyndallTint[2]*n.sunColor[2]*r],s.tyndallStrength=t.tyndallStrength*1.35*(1-.85*n.starAmount),s.gradeShadowTint=[...n.gradeShadowTint],s.gradeHighlightTint=[...n.gradeHighlightTint],s.gradeSaturation=n.gradeSaturation,s.starAmount=n.starAmount,s.label=`${n.label} · ${t.label}`,s}const o0=1.5,n0=2.5;class a0{constructor(t,e){this.scene=t,this.sky=e,this.buildLighting()}hemiLight=null;sunLight=null;fillLight=null;groundSnow=null;roadSnow=null;vegetation=null;groundCover=null;ivy=null;streetLamps=null;lampMat=null;glassMat=null;roofSnowUniform={value:0};season=po[ln];timeTarget=hn[Ro];timeCurrent=ps(this.timeTarget);timeFrom=ps(this.timeTarget);timeT=1;timeKeySrcName=Ro;weatherTarget=un[Eo];weatherCurrent=ms(this.weatherTarget);weatherFrom=ms(this.weatherTarget);weatherT=1;weatherKeySrcName=Eo;env=En(this.timeCurrent,this.weatherCurrent);weatherSpeed=.8;timeSpeed=.32;timeEaseLinear=!1;exposureScale=1;skyTmp={zenith:new Z,mid:new Z,horizon:new Z,cloudLit:new Z,cloudDark:new Z,sunTint:new Z,coverage:.5,streak:0,starAmount:0};sunDirTmp=new B(0,1,0);attachGround(t,e){this.groundSnow=t,this.roadSnow=e,this.applyWetness()}attachLamps(t,e){this.lampMat=t,this.glassMat=e}attachNature(t){this.vegetation=t.vegetation,this.groundCover=t.groundCover,this.ivy=t.ivy,this.streetLamps=t.streetLamps,this.applySeasonFields()}refresh(){this.applyEnvironment()}buildLighting(){const{scene:t}=this,e=new Jn(q.world.skyMid,7038037,q.world.hemiIntensity);t.add(e);const s=new Co(16773330,q.world.sunIntensity);s.position.copy(Qo),s.castShadow=!0,s.shadow.camera.near=1,s.shadow.camera.far=280;const o=At*.62;s.shadow.camera.left=-o,s.shadow.camera.right=o,s.shadow.camera.top=o,s.shadow.camera.bottom=-o,s.shadow.mapSize.set(4096,4096),s.shadow.bias=-.0031,s.shadow.normalBias=.116,t.add(s),t.add(s.target),s.target.position.set(0,0,0);const a=new Co(12440808,.5);a.position.set(-40,26,-34),t.add(a),this.hemiLight=e,this.sunLight=s,this.fillLight=a,this.applyEnvironment()}setTimeOfDay(t,e=!1){const s=hn[t];if(!s){console.warn(`[EnvironmentSystem] 未知时间档位: ${t}`);return}!e&&this.timeT<1&&this.timeKeySrcName===t||((e||this.timeT>=1)&&this.timeSpeed<1/5&&(this.timeSpeed=1/n0,this.timeEaseLinear=!1),this.timeFrom=ps(this.timeCurrent),this.timeTarget=ps(s),this.timeKeySrcName=t,this.timeT=e?1:0,e&&(dn(this.timeTarget,this.timeTarget,1,this.timeCurrent),this.applyEnvironment()))}setWeather(t,e=!1){const s=un[t];if(!s){console.warn(`[EnvironmentSystem] 未知天气档位: ${t}`);return}!e&&this.weatherT<1&&this.weatherKeySrcName===t||((e||this.weatherT>=1)&&this.weatherSpeed<1/3&&(this.weatherSpeed=1/o0),this.weatherFrom=ms(this.weatherCurrent),this.weatherTarget=ms(s),this.weatherKeySrcName=t,this.weatherT=e?1:0,e&&(fn(this.weatherTarget,this.weatherTarget,1,this.weatherCurrent),this.applyEnvironment()))}setTransitionSeconds(t,e){this.setWeatherTransitionSeconds(t),this.setTimeTransitionSeconds(e)}setWeatherTransitionSeconds(t){this.weatherSpeed=t>0?1/t:.8}get transitionSeconds(){return{weather:this.weatherSpeed>0?1/this.weatherSpeed:0,time:this.timeSpeed>0?1/this.timeSpeed:0,timeEaseLinear:this.timeEaseLinear}}setTimeTransitionSeconds(t,e="smooth"){this.timeSpeed=t>0?1/t:.32,this.timeEaseLinear=e==="linear"}get weatherKeySrc(){return this.weatherKeySrcName}get timeKeySrc(){return this.timeKeySrcName}get weatherLabel(){return this.env.label}get timeLabel(){return this.timeCurrent.label}get currentWeather(){return this.env}get currentTime(){return this.timeCurrent}get weatherTransitioning(){return this.weatherT<1}get timeTransitioning(){return this.timeT<1}get weatherExposure(){return this.exposureScale}setSeason(t){this.season=po[t]??po[ln],this.applySeasonFields(),this.applyEnvironment()}applySeasonFields(){const t=this.season;this.groundSnow?.setSnow(t.snowCover),this.roadSnow?.setSnow(t.snowCover*t.roadSnowScale),this.groundCover?.setSeason(t.groundCoverTint,t.groundCoverSnow,t.flowers),this.vegetation?.setSeason(t.foliageTint,t.foliageKeep,t.accent),this.ivy?.setSeason(t.foliageTint,t.foliageKeep.broadleaf),this.roofSnowUniform.value=t.snowCover*.92}get seasonInfo(){const t=this.season;return{key:t.key,snowCover:t.snowCover,roadSnow:t.snowCover*t.roadSnowScale,groundCoverSnow:t.groundCoverSnow,foliageKeep:t.foliageKeep,foliageTint:t.foliageTint,accent:this.vegetation?.seasonState.accent??{color:null,start:1,amount:0}}}patchRoofSnow(t){const e=t.onBeforeCompile,s=this.roofSnowUniform;t.onBeforeCompile=(o,a)=>{e?.call(t,o,a),o.uniforms.uRoofSnow=s,o.vertexShader=o.vertexShader.replace("#include <common>",`#include <common>
          varying vec3 vRoofNrmW;`).replace("#include <begin_vertex>",`#include <begin_vertex>
          vRoofNrmW = normalize(mat3(modelMatrix) * objectNormal);`),o.fragmentShader=o.fragmentShader.replace("#include <common>",`#include <common>
          varying vec3 vRoofNrmW;
          uniform float uRoofSnow;`).replace("#include <dithering_fragment>",`{
            float upK = clamp(vRoofNrmW.y, 0.0, 1.0);
            /// 0.32→0.78：坡屋顶（y≈0.5~0.7）挂薄雪，立面完全不挂
            float snowK = uRoofSnow * smoothstep(0.32, 0.78, upK);
            if (snowK > 0.001) {
              /**
               * 保留 25% 原亮度再叠雪色：纯 mix 到常数会让屋顶变成
               * 一块不受光的白板，暗面与背面也一样亮。
               */
              vec3 snowTone = vec3(0.62, 0.66, 0.72);
              gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 0.25 + snowTone, snowK);
            }
          }
          #include <dithering_fragment>`)},t.needsUpdate=!0}setShadowQuality(t){const e=this.sunLight;if(e){if(t<=0){e.castShadow=!1;return}e.shadow.map&&e.shadow.mapSize.x!==t&&(e.shadow.map.dispose(),e.shadow.map=null),e.shadow.mapSize.set(t,t),e.castShadow=!0,e.shadow.needsUpdate=!0}}tick(t){let e=!1;if(this.timeT<1){this.timeT=Math.min(1,this.timeT+t*this.timeSpeed);const s=this.timeT,o=this.timeEaseLinear?s:s*s*(3-2*s);dn(this.timeFrom,this.timeTarget,o,this.timeCurrent),e=!0}if(this.weatherT<1){this.weatherT=Math.min(1,this.weatherT+t*this.weatherSpeed);const s=this.weatherT;fn(this.weatherFrom,this.weatherTarget,s*s*(3-2*s),this.weatherCurrent),e=!0}e&&this.applyEnvironment()}applyEnvironment(){const t=this.env;En(this.timeCurrent,this.weatherCurrent,this.env),hi(t,this.season),this.writeEnvironment(t)}writeEnvironment(t){const{scene:e}=this;e.fog instanceof Bo&&(Ot(t.fogColor,e.fog.color),e.fog.near=t.fogNear,e.fog.far=t.fogFar),Ot(t.skyHorizon,e.background);const s=this.sky.dome;if(s){Ot(t.skyZenith,this.skyTmp.zenith),Ot(t.skyMid,this.skyTmp.mid),Ot(t.skyHorizon,this.skyTmp.horizon),Ot(t.cloudBright,this.skyTmp.cloudLit),Ot(t.cloudDark,this.skyTmp.cloudDark),Ot(t.sunColor,this.skyTmp.sunTint),this.skyTmp.coverage=t.cloudCoverage,this.skyTmp.streak=t.cloudStreak,this.skyTmp.starAmount=t.starAmount,s.applyParams(this.skyTmp);const[i,r,c]=t.sunDir;this.sunDirTmp.set(i,r,c),s.setSunDirection(this.sunDirTmp)}if(this.hemiLight&&(Ot(t.hemiSky,this.hemiLight.color),Ot(t.hemiGround,this.hemiLight.groundColor),this.hemiLight.intensity=t.hemiIntensity),this.sunLight){Ot(t.sunColor,this.sunLight.color),this.sunLight.intensity=t.sunIntensity;const[i,r,c]=t.sunDir;this.sunLight.position.set(i*yo,r*yo,c*yo)}if(this.fillLight){const i=t.sunIntensity>3.5?.26:.44;this.fillLight.intensity=i*(1-.7*t.starAmount)}this.exposureScale=t.exposure,e.environmentIntensity=this.sky.envBaseIntensity*(1-.06*(1-t.starAmount))*(1-.95*t.starAmount),this.applyWetness();const o=t.sunDir[1],a=Math.min(1,Math.max(0,(.42-o)/.28));this.lampMat&&(this.lampMat.emissiveIntensity=3*a),this.glassMat&&(this.glassMat.emissiveIntensity=2*a),this.streetLamps?.setNight(a)}applyWetness(){const t=this.env.wetness*(1-this.season.snowCover);this.groundSnow?.setWetness(t),this.roadSnow?.setWetness(t),this.groundSnow?.setSkyTint(this.env.skyHorizon,this.env.skyMid),this.roadSnow?.setSkyTint(this.env.skyHorizon,this.env.skyMid)}get wetnessInfo(){return{weather:this.env.wetness,applied:this.env.wetness*(1-this.season.snowCover),snowCover:this.season.snowCover}}get envInfo(){const t=this.env;return{label:t.label,sunDir:[t.sunDir[0],t.sunDir[1],t.sunDir[2]],sunColor:[t.sunColor[0],t.sunColor[1],t.sunColor[2]],sunIntensity:t.sunIntensity,hemiSky:[t.hemiSky[0],t.hemiSky[1],t.hemiSky[2]]}}get shadowInfo(){const t=this.sunLight;return{shadowMapSize:t?.shadow.mapSize.x??0,shadowOn:t?.castShadow??!1}}}class Je{constructor(t){this.assets=t,this.scene=new is,this.scene.background=new Z(q.world.skyHorizon),this.scene.fog=new Bo(q.world.fogColor,q.world.fogNear,q.world.fogFar),this.sky=new Nr(this.scene,this.trackFn),this.env=new a0(this.scene,this.sky);const e=jr(this.scene,this.trackFn);this.groundSnow=e.groundSnow,this.roadSnow=e.roadSnow,this.env.attachGround(this.groundSnow,this.roadSnow),this.level=new Jr(this.scene,this.trackFn,s=>this.env.patchRoofSnow(s)),this.level.build(),this.env.attachLamps(this.level.lampMat,null),this.level.buildWindows(),this.env.attachLamps(this.level.lampMat,this.level.glassMat),this.env.refresh(),this.buildVegetation()}scene;disposables=[];sky;level;env;groundSnow=null;roadSnow=null;vegetation=null;groundCover=null;ivy=null;football=null;streetLamps=null;rain=null;leaves=null;windScale=1;leafStyle=Qe;trackFn=t=>this.track(t);track(t){return this.disposables.push(t),t}bakeEnvironment(t){this.sky.bakeEnvironment(t)}syncSky(t,e){this.sky.sync(t,e)}updateSky(t){this.sky.setTime(t)}updateWeather(t,e,s){this.env.tick(e);const o=this.env.currentWeather;this.rain?.update(t,s,o.rainDensity,o.rainOpacity),this.groundSnow?.setWetTime(t),this.roadSnow?.setWetTime(t);const a=(.62+(o.sunIntensity-1.8)*.22)*(1-.6*o.starAmount);this.leaves?.update(t,s,Math.max(.2,a)),this.vegetation?.updateWind(t),this.vegetation?.setSun(o.sunDir,o.sunColor,o.sunIntensity),this.groundCover?.update(t,{sunDir:o.sunDir,sunColor:o.sunColor,sunIntensity:o.sunIntensity},s.position.x,s.position.z)}setTimeOfDay(t,e=!1){this.env.setTimeOfDay(t,e)}setWeather(t,e=!1){this.env.setWeather(t,e)}setTransitionSeconds(t,e){this.env.setTransitionSeconds(t,e)}setWeatherTransitionSeconds(t){this.env.setWeatherTransitionSeconds(t)}setTimeTransitionSeconds(t,e="smooth"){this.env.setTimeTransitionSeconds(t,e)}get transitionSeconds(){return this.env.transitionSeconds}get weatherKeySrc(){return this.env.weatherKeySrc}get timeKeySrc(){return this.env.timeKeySrc}get weatherLabel(){return this.env.weatherLabel}get timeLabel(){return this.env.timeLabel}get currentWeather(){return this.env.currentWeather}get currentTime(){return this.env.currentTime}get weatherTransitioning(){return this.env.weatherTransitioning}get timeTransitioning(){return this.env.timeTransitioning}get weatherExposure(){return this.env.weatherExposure}tickEnvironment(t){this.env.tick(t)}setSeason(t){this.env.setSeason(t)}get seasonInfo(){return this.env.seasonInfo}setShadowQuality(t){this.env.setShadowQuality(t)}get envInfo(){return this.env.envInfo}get wetnessInfo(){return this.env.wetnessInfo}get rainField(){return this.rain}get leafField(){return this.leaves}get ivyInfo(){return this.ivy?.stats??null}setLeafStyle(t){this.leafStyle=t,this.leaves?.setStyle(t)}setVegetationDensity(t){this.groundCover?.setDensity(t)}get qualityInfo(){return{...this.env.shadowInfo,groundCover:this.groundCover?.densityInfo??null}}setWindScale(t){this.windScale=t;const e=Je.WIND_DIR;this.leaves?.setWind(t,e.x,e.y),this.groundCover?.setWindScale(t,e.x,e.y),this.vegetation?.setWind(t,e.x,e.y),this.rain?.setWind(t,e.x,e.y)}static WIND_DIR=new vt(.94,.34).normalize();get groundCoverInfo(){return this.groundCover?{plants:this.groundCover.plantCount,drawCalls:this.groundCover.drawCalls,slots:this.groundCover.slotInfo}:{plants:0,drawCalls:0,slots:[]}}get groundCoverAttached(){return this.groundCover!==null&&this.groundCover.root.parent===this.scene}get windInfo(){return{scale:this.windScale,dir:[Je.WIND_DIR.x,Je.WIND_DIR.y],rain:this.rain?.windInfo??null,leaves:this.leaves?.windInfo??null,trees:this.vegetation?.windInfo??null,cover:this.groundCover?.windInfo??null,trunkCoherence:this.vegetation?.windCoherence??null}}buildVegetation(){this.vegetation=new qi,this.scene.add(this.vegetation.root),this.groundCover=new bt,this.scene.add(this.groundCover.root),this.ivy=new fr,this.scene.add(this.ivy.root),this.football=new wr,this.scene.add(this.football.root),this.streetLamps=new Sr,this.scene.add(this.streetLamps.root),this.env.attachNature({vegetation:this.vegetation,groundCover:this.groundCover,ivy:this.ivy,streetLamps:this.streetLamps}),this.rain=new Pr,this.scene.add(this.rain.root),this.leaves=new Rr,this.leaves.setStyle(this.leafStyle),this.scene.add(this.leaves.root),this.setWindScale(this.windScale)}applyTextures(t){this.level.applyTextures(t)}async tryLoadModels(){this.assets&&this.assets}dispose(){for(const t of this.disposables)t.dispose();this.disposables.length=0,this.level.dispose(),this.groundCover?.dispose(),this.groundCover=null,this.ivy?.dispose(),this.ivy=null,this.football?.dispose(),this.football=null,this.streetLamps?.dispose(),this.streetLamps=null,this.sky.dispose(),this.scene.clear()}}const i0={contrast:.35,saturation:1.18,shadowTint:new B(.9,.99,1.1),highlightTint:new B(1.06,1.03,.98),splitLow:.14,splitHigh:.74,vignette:.28,grain:.012};function r0(n){return new Po({uniforms:{tDiffuse:{value:null},toneMappingExposure:{value:1},uContrast:{value:n.contrast},uSaturation:{value:n.saturation},uShadowTint:{value:n.shadowTint.clone()},uHighlightTint:{value:n.highlightTint.clone()},uSplitLow:{value:n.splitLow},uSplitHigh:{value:n.splitHigh},uVignette:{value:n.vignette},uGrain:{value:n.grain},uTime:{value:0}},vertexShader:`
      precision highp float;

      uniform mat4 modelViewMatrix;
      uniform mat4 projectionMatrix;

      attribute vec3 position;
      attribute vec2 uv;

      varying vec2 vUv;

      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,fragmentShader:`
      precision highp float;

      uniform sampler2D tDiffuse;
      uniform float uContrast;
      uniform float uSaturation;
      uniform vec3 uShadowTint;
      uniform vec3 uHighlightTint;
      uniform float uSplitLow;
      uniform float uSplitHigh;
      uniform float uVignette;
      uniform float uGrain;
      uniform float uTime;
      varying vec2 vUv;

      /// 直接复用 Three 的实现，公式与直出路径逐字一致。
      /// 手抄公式是上一次画面变暗的根因，别改回手写。
      ///
      /// 注意：tonemapping_pars_fragment **自己就声明了**
      /// 「uniform float toneMappingExposure;」，所以这里不能再声明一次
      /// （会报 'toneMappingExposure' : redefinition，整段编译失败）。
      /// 上层 uniforms 里同名的那个 uniform 直接喂给 chunk 就行。
      #include <tonemapping_pars_fragment>
      #include <colorspace_pars_fragment>

      void main() {
        vec3 col = texture2D(tDiffuse, vUv).rgb;

        /// ---- 0. tone mapping（ACES，Stephen Hill 拟合）----
        /// 输入是线性 HDR，可能远大于 1；这一步把它压进 0~1。
        col = ACESFilmicToneMapping(col);

        /// ---- 1. 轻微 S 曲线（拉开中间调）----
        vec3 sCurve = col * col * (3.0 - 2.0 * col);
        col = mix(col, sCurve, uContrast);

        /// ---- 2. 分离色调 ----
        /**
         * 用感知亮度做权重。
         *
         * 系数 (0.2126, 0.7152, 0.0722) 是 Rec.709 的亮度权重 ——
         * 必须用它而不是 (r+g+b)/3，因为人眼对绿色最敏感：
         * 等权平均会把"亮绿色"误判成中等亮度，导致草地拿不到高光色调。
         */
        float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 tint = mix(uShadowTint, uHighlightTint, smoothstep(uSplitLow, uSplitHigh, lum));
        col *= tint;

        /// ---- 3. 饱和度回复 ----
        float lum2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(vec3(lum2), col, uSaturation);

        /// ---- 3.5 胶片颗粒 ----
        /**
         * 逐像素哈希噪声，uTime 让图案随时间翻滚（静止的颗粒看起来像坏点）。
         * 亮度调制 (1 - 0.55*lum)：暗部颗粒明显、高光干净 —— 真实胶片
         * 的颗粒在阴影里最可见。幅度 0.012 ≈ 3/255，肉眼"有感"但不刺眼。
         */
        float gr = fract(
          sin(dot(vUv * vec2(1937.0, 1213.0) + fract(uTime * 0.617), vec2(127.1, 311.7)))
          * 43758.5453
        );
        col += (gr - 0.5) * uGrain * (1.0 - 0.55 * lum2);

        /// ---- 4. 暗角 ----
        /**
         * 用 uv 到中心的**椭圆**距离（不是圆形），
         * 否则 16:9 画面上暗角会变成上下被切掉的形状。
         */
        vec2 d = vUv - 0.5;
        d.x *= 1.15;
        float rad = length(d) * 1.42;
        col *= 1.0 - smoothstep(0.50, 1.02, rad) * uVignette;

        /// ---- 5. sRGB 编码（OETF）----
        /// RT 是线性值，屏幕要 sRGB。这一步不能省，
        /// 否则整幅画面被当线性显示 = 严重偏暗（就是 p50 30 那个 bug）。
        gl_FragColor = sRGBTransferOETF(vec4(clamp(col, 0.0, 1.0), 1.0));
      }
    `,depthTest:!1,depthWrite:!1})}const Ln=`
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`,c0=`
precision highp float;

uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec2 uSunScreen;
uniform vec3 uColor;
uniform float uStrength;
uniform float uAspect;
uniform float uNear;
uniform float uFar;

varying vec2 vUv;

/**
 * IGN 抖动（Interleaved Gradient Noise）。
 *
 * 三个魔数 0.06711056 / 0.00583715 / 52.9829189 是 Jimenez 2014 给的，
 * 性质是"相邻像素的返回值互不相关，但整体分布均匀"。
 * 用它偏移每条射线的起点，28 个采样点的条带伪影就变成细噪点 ——
 * 视觉上干净得多，而且不需要额外一张噪声贴图。
 */
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

/**
 * 深度 → 线性视空间距离。
 *
 * 保留这一手是因为"光柱该多浓"必须跟距离相关：
 * 近处的空气只有几米厚，远处的空气有上百米，散射量差两个数量级。
 * 用「mix(0.14, 1.0, smoothstep(8,48,z))」就够了 —— 不需要精确的
 * 比尔-朗伯积分，那个在游戏里看不出差别，还更容易暴露"柱状分层"。
 */
float linearDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

void main() {
  vec3 base = texture2D(tScene, vUv).rgb;

  /// 太阳不在画面内 / 强度为 0 → 直接返回原值（不要写 discard，会把深度也丢了）
  if (uStrength < 0.004) {
    gl_FragColor = vec4(base, 1.0);
    return;
  }

  /**
   * 径向采样。
   *
   * rayDelta 是指向太阳的步长（28 步走完 84% 的路程）。
   * 不走到 100% 是刻意的：太阳本体所在的那几个像素本来就很亮，
   * 采样进去会把光柱的源头烧成一个白斑。
   */
  vec2 delta = (uSunScreen - vUv) * (1.0 / 28.0) * 0.84;
  vec2 uv = vUv + delta * ign(gl_FragCoord.xy);

  float accum = 0.0;
  /**
   * 衰减系数。参考项目给 0.946，这里压到 0.938。
   *
   * 用户原话"太阳的光线太明显，不具有真实感"。0.946 时第 28 个采样点
   * 仍有 0.946^28 ≈ 0.21 的权重 —— 光柱能一路拉到屏幕对角，
   * 变成两条"探照灯"。0.938 让远处只剩 0.17，配合下面收窄的 falloff，
   * 光柱集中在太阳附近一段，才是肉眼在云缝里看到的样子。
   */
  float decay = 1.0;
  for (int i = 0; i < 28; i++) {
    uv += delta;
    vec2 cuv = clamp(uv, vec2(0.002), vec2(0.998));

    /**
     * 「开阔度」判据：只看**足够远**的像素。
     *
     * 光柱只存在于中远距离的空气中；近处（< 8m）是玩家脚下的地面，
     * 那里的亮度不该被当成"透过来的阳光"。这也是参考项目
     * 「skyOpen = smoothstep(0.962, 0.9985, sd)」 的用意：
     * 它用深度接近 1（远裁剪面）来筛"天空/远景"像素。
     */
    float sd = texture2D(tDepth, cuv).r;
    float skyOpen = smoothstep(0.968, 0.9992, sd);

    vec3 sc = texture2D(tScene, cuv).rgb;
    /// 亮度权重偏绿（人眼最敏感），只有"亮"的远处像素才算透光点
    float lum = dot(sc, vec3(0.25, 0.55, 0.20));
    float bright = smoothstep(0.22, 0.78, lum) * skyOpen;

    accum += bright * decay;
    decay *= 0.938;
  }
  accum /= 28.0;

  /**
   * 从太阳出发的衰减。
   *
   * 「distFromLight」 用椭圆距离（x 乘 1.38）—— 屏幕是 16:9，
   * 不拉宽 x 的话光柱在水平方向会伸得太远，看起来像横向条带。
   *
   * ## 这里**不能乘 aspect**
   *
   * 第一版写成 「* vec2(1.38, 1.0) * uAspect「，结果光柱一个像素都不出现。
   * 原因：vUv 已经是归一化 [0,1] 坐标，(1,0.5) 这个位置的两个轴
   * 在屏幕上代表 1280px 与 360px 的**物理不等距** ——
   * 如果目标是把椭圆拉成"屏幕上看起来是圆"，该乘 aspect 的是 y 轴
   * （或除以 x），而且顺序应当是「vec2(aspect*1.38, 1.0)」归一化后再说。
   *
   * 乘上 aspect（1.78）之后，整个 uv 空间的距离被整体放大 1.78 倍，
   * 「distFromLight「 的典型值从 0.3~1.0 变成 0.5~1.8，
   * 而 falloff 的衰减区间是 (1.55, 0.03) —— 于是绝大多数像素直接落到 0，
   * 光柱被"算没了"。而且**不留任何报错**，只能靠读回浮点画面才发现。
   *
   * 现在用固定的 1.38/1.0（与参考项目一致），它在 16:9 下正好
   * 把椭圆压成视觉上的圆。不改分辨率就不用管 aspect。
   */
  float distFromLight = length((vUv - uSunScreen) * vec2(1.38, 1.0));
  /**
   * 衰减半径从 1.55 收到 1.25（用户："光线太明显，不具有真实感"）。
   *
   * 1.55 覆盖了几乎整条对角线，于是光柱铺满全屏、把远处的山和房子
   * 一起糊成白雾。1.25 让光柱集中在太阳周边约 2/3 屏的范围内，
   * 边缘自然散掉；起点 0.06 而不是 0.03，避免太阳本体那几像素
   * 被叠成一个死白的圆斑。
   */
  float falloff = smoothstep(1.25, 0.06, distFromLight) * smoothstep(0.06, 0.62, vUv.y);

  /**
   * 距离调制：远处的空气厚，散射多。
   * 近处几乎为 0，避免"光柱糊在脸上"。
   */
  float linZ = linearDepth(texture2D(tDepth, vUv).r);
  float depthScat = mix(0.10, 1.0, smoothstep(8.0, 52.0, linZ));

  /**
   * 色温偏移：tone mapping 会压高光，所以这里要**略微过头**地给暖色，
   * ACES 压完之后才是自然的一点金黄。给 1.12 / 1.04 / 0.90 是试出来的
   * （给 1.0/0.95/0.85 压完后几乎看不出色偏）。
   */
  vec3 tint = uColor * vec3(1.12, 1.04, 0.90);

  /**
   * 总增益 1.55 → 1.05。
   *
   * 1.55 是"演示效果"时代的数字：一开 tyndall 就满屏光柱，
   * 截图好看但一眼假。真实丁达尔光是**薄薄一层**——
   * 亮度叠加在 base 上应当只有 10~30%，靠 bloom 把它晕开才像空气。
   * 与 decay / falloff 的收窄是同一件事的三个面，三个一起调才有
   * "有光柱但不抢戏"的结果（只调这一个会把光柱调成一条灰带）。
   */
  vec3 col = base + tint * accum * falloff * depthScat * uStrength * 1.05;
  gl_FragColor = vec4(col, 1.0);
}
`;class l0 extends ta{tmp=null;copyQuad=null;copyScene=null;copyCam=null;copyMat=null;constructor(){const t=new Po({uniforms:{tScene:{value:null},tDepth:{value:null},uSunScreen:{value:new vt(.5,.7)},uColor:{value:new Z(1,1,1)},uStrength:{value:0},uAspect:{value:1.7777777777777777},uNear:{value:.1},uFar:{value:1e3}},vertexShader:Ln,fragmentShader:c0,depthTest:!1,depthWrite:!1});super(t),this.needsSwap=!0}params={strength:0,color:new Z(1,1,1),sunScreen:new vt(.5,.7),sunVisible:!1};setParams(t){this.params=t}setCameraParams(t,e,s){const o=this.material.uniforms;o.uNear.value=t,o.uFar.value=e,o.uAspect.value=s}setSize(t,e){this.tmp?this.tmp.setSize(t,e):this.tmp=new ea(t,e,{type:Ho,minFilter:jt,magFilter:jt,depthBuffer:!1,stencilBuffer:!1,colorSpace:ne}),this.copyScene||(this.copyMat=new Po({uniforms:{tSrc:{value:null}},vertexShader:Ln,fragmentShader:`
          precision highp float;
          uniform sampler2D tSrc;
          varying vec2 vUv;
          void main() { gl_FragColor = texture2D(tSrc, vUv); }
        `,depthTest:!1,depthWrite:!1}),this.copyScene=new is,this.copyQuad=new H(new Nt(2,2),this.copyMat),this.copyQuad.frustumCulled=!1,this.copyScene.add(this.copyQuad),this.copyCam=new Ya(-1,1,1,-1,0,1))}render(t,e,s,o,a){const i=this.material.uniforms;i.tScene.value=s.texture;const r=s.depthTexture;if(i.tDepth.value=r,i.uStrength.value=r&&this.params.sunVisible?this.params.strength:0,i.uColor.value.copy(this.params.color),i.uSunScreen.value.copy(this.params.sunScreen),i.uStrength.value<.004){this.blit(t,s.texture,e);return}const c=this.fsQuad,l=t.getRenderTarget();t.setRenderTarget(this.tmp),t.clear(),c.render(t),t.setRenderTarget(l),this.blit(t,this.tmp.texture,e)}blit(t,e,s){if(!this.copyScene||!this.copyMat)return;this.copyMat.uniforms.tSrc.value=e;const o=t.getRenderTarget(),a=t.autoClear;t.setRenderTarget(s),t.autoClear=!1,t.render(this.copyScene,this.copyCam),t.autoClear=a,t.setRenderTarget(o)}dispose(){this.tmp?.dispose(),this.tmp=null,this.copyMat?.dispose(),super.dispose()}}class h0{renderer;resizeObserver=null;composer=null;gradePass=null;volumetricPass=null;bloomPass=null;constructor(t){this.renderer=new Ka({canvas:t,antialias:q.renderer.antialias,powerPreference:"high-performance"}),this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,q.renderer.maxPixelRatio)),this.renderer.toneMapping=$a,this.renderer.toneMappingExposure=q.renderer.exposure,this.renderer.outputColorSpace=_t,this.renderer.shadowMap.enabled=!0,this.renderer.shadowMap.type=Va,this.renderer.autoClear=!1}container=null;resizeCb=null;pixelRatioCap=q.renderer.maxPixelRatio;setPixelRatioCap(t){if(t===this.pixelRatioCap||(this.pixelRatioCap=t,!this.container))return;const e=this.container.clientWidth||1,s=this.container.clientHeight||1;this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,t)),this.renderer.setSize(e,s,!1),this.composer?.setSize(e,s),this.resizeCb?.(e,s)}setPixelatedLook(t){this.renderer.domElement.style.imageRendering=t?"pixelated":""}setVolumetricEnabled(t){this.volumetricPass&&(this.volumetricPass.enabled=t)}get volumetricPassEnabled(){return this.volumetricPass?.enabled??!1}get perfInfo(){const t=this.renderer.getContext();return{calls:this.renderer.info.render.calls,triangles:this.renderer.info.render.triangles,geometries:this.renderer.info.memory.geometries,textures:this.renderer.info.memory.textures,programs:this.renderer.info.programs?.length??0,pixelRatio:this.renderer.getPixelRatio(),bufferWidth:t?.drawingBufferWidth??0,bufferHeight:t?.drawingBufferHeight??0}}async measureFramePasses(t=3){const e=this.renderer;e.info.autoReset=!1;const s=e.info.render.calls,o=e.info.render.triangles;await new Promise(r=>{let c=0;const l=()=>{if(++c>=t)return r();requestAnimationFrame(l)};requestAnimationFrame(l)});const a=Math.round((e.info.render.calls-s)/t),i=Math.round((e.info.render.triangles-o)/t);return e.info.autoReset=!0,{callsPerFrame:a,trisPerFrame:i}}attachResize(t,e){this.container=t,this.resizeCb=e;const s=()=>{const o=t.clientWidth||1,a=t.clientHeight||1;this.renderer.setSize(o,a,!1),this.composer&&this.composer.setSize(o,a),e(o,a)};s(),this.resizeObserver=new ResizeObserver(s),this.resizeObserver.observe(t)}ensureComposer(t,e){if(this.composer){const l=this.composer.passes[0];l instanceof cn&&(l.camera=e,l.scene=t);return}const s=this.renderer.getSize(new vt),o=this.renderer.getPixelRatio(),a=new ea(Math.max(1,Math.floor(s.x*o)),Math.max(1,Math.floor(s.y*o)),{type:Ho,minFilter:jt,magFilter:jt,depthBuffer:!0,stencilBuffer:!1,colorSpace:ne,depthTexture:new Xa(Math.max(1,Math.floor(s.x*o)),Math.max(1,Math.floor(s.y*o)),Za)}),i=a.depthTexture;i&&(i.format=ja),this.composer=new qa(this.renderer,a);const r=this.composer.renderTarget2;r.depthTexture&&(r.depthTexture.image.width=a.width,r.depthTexture.image.height=a.height,r.depthTexture.needsUpdate=!0),this.composer.addPass(new cn(t,e)),this.volumetricPass=new l0,this.composer.addPass(this.volumetricPass),this.bloomPass=new Qa(new vt(s.x,s.y),.2,.45,1.35),this.composer.addPass(this.bloomPass);const c=r0(i0);this.gradePass=new ta(c),this.gradePass.renderToScreen=!0,this.composer.addPass(this.gradePass)}render(t,e){if(this.ensureComposer(t,e),this.gradePass){const s=this.gradePass.material.uniforms;s.toneMappingExposure&&(s.toneMappingExposure.value=this.renderer.toneMappingExposure),s.uTime&&(s.uTime.value=performance.now()*.001)}if(this.volumetricPass&&e instanceof Hs){const s=this.renderer.getSize(new vt);this.volumetricPass.setCameraParams(e.near,e.far,s.y>0?s.x/s.y:16/9)}this.composer.render()}setVolumetric(t){this.volumetricPass&&this.volumetricPass.setParams(t??{strength:0,color:new Z(1,1,1),sunScreen:new vt(.5,.7),sunVisible:!1})}setBloom(t){this.bloomPass&&(this.bloomPass.strength=t)}setExposure(t){this.renderer.toneMappingExposure=t}setGradeTints(t,e){if(!this.gradePass)return;const s=this.gradePass.material.uniforms,o=s.uShadowTint?.value,a=s.uHighlightTint?.value;o&&o.copy(t),a&&a.copy(e)}setGradeSaturation(t){if(!this.gradePass)return;const e=this.gradePass.material.uniforms;e.uSaturation&&(e.uSaturation.value=t)}dispose(){this.resizeObserver?.disconnect(),this.resizeObserver=null,this.composer?.dispose(),this.composer=null,this.gradePass=null,this.volumetricPass=null,this.bloomPass=null,this.renderer.dispose()}}const u0=["idle","walk","jog","sprint","jump","sit","crouch","relax"],d0={idle:"Idle",walk:"Walk",jog:"Jog",sprint:"Sprint",jump:"Jump",sit:"Sit",crouch:"Crouch",relax:"Relax"},f0=.4,p0=1.8,m0=5.6,g0=1.6/32,at=n=>n*g0,w0=.15,v0=at(12)-w0,x0={S:"#c8956f",s:"#b07d5b",H:"#3b2a1d",h:"#2b1f15",W:"#f2f2f2",D:"#3d4a8f",N:"#a86c4c",M:"#7d4a37",T:"#2f9d9a",t:"#248581",P:"#3f3f9e",p:"#323282",G:"#5c5c5c",g:"#464646"},y0=["HHHHHHHH","HHHHHHHH","HSSSSSSH","SSSSSSSS","SWDSSDWS","SSSNNSSS","SSMMMMSS","SSSSSSSS"],M0=["HHHHHHHH","HHHHHHHH","HHHHHHHH","SHHHHHHS","SSSSSSSS","SSSSSSSS","SSSSSSSS","SSSSSSSS"],b0=["HHHHHHHH","HHHHHHHH","HHHHHHHH","HHHHHHHH","HHHHHHHH","SSSSSSSS","SSSSSSSS","SSSSSSSS"],Qt=(n,t,e)=>Array.from({length:t},()=>e.repeat(n)),Dn=["TTTTTTTT","TTTTTTTT","TTTTTTTT","TTTTTTTT","TTTTTTTT","TTTTTTTT","TTTTTTTT","TTTTTTTT","TTTTTTTT","tTTTTTTt","TTTTTTTT","TTTTTTTT"],S0=Qt(4,12,"T").map((n,t)=>t===2?"tTTT":n),z0=["TTTT","TTTT","TTTT","TTTT","SSSS","sSSS","SSSS","SSSS","SSSS","SSSS","SSSS","sSSS"],T0=["PPPP","PPPP","PPPP","PPPP","PPPP","pPPP","PPPP","PPPP","PPPP","GGGG","GGGG","gggg"];function C0(n){const t=n.length,e=n[0]?.length??0,s=document.createElement("canvas");s.width=Math.max(1,e),s.height=Math.max(1,t);const o=s.getContext("2d");if(o)for(let i=0;i<t;i++){const r=n[i]??"";for(let c=0;c<e;c++)o.fillStyle=x0[r[c]??""]??"#ff00ff",o.fillRect(c,i,1,1)}const a=new Kt(s);return a.magFilter=ae,a.minFilter=ae,a.generateMipmaps=!1,a.colorSpace=_t,a}const Mo={legL:0,legR:0,legLZ:0,legRZ:0,armL:0,armR:0,armLZ:-.06,armRZ:.06,torsoLean:0,torsoDrop:0,bodyY:0,bodyTilt:0,headTilt:0},P0=["legL","legR","legLZ","legRZ","armL","armR","armLZ","armRZ","torsoLean","torsoDrop","bodyY","bodyTilt","headTilt"];class A0{root=new pt;ready=!1;posture;torso;head;legL;legR;armL;armR;facing=0;last=new B;hasLast=!1;speed=0;state="idle";phase=0;clock=0;pose={...Mo};target={...Mo};resources=[];measuredHeight=1.6;footOffset=0;headTop=1.6;constructor(){this.root.name="player-model",this.root.visible=!1}load(){return this.ready||(this.build(),this.ready=!0),!0}build(){const t=(I,C,A)=>{const _=new Q(I,C,A);return this.resources.push(_),_},e=I=>{const C=C0(I);this.resources.push(C);const A=new O({map:C,roughness:.95,metalness:0});return this.resources.push(A),A},s=(I,C)=>{const A=new H(I,C);return A.castShadow=!0,A.receiveShadow=!0,A},o=new pt;o.name="posture",this.posture=o,this.root.add(o);const a=t(at(4),at(12),at(4)),i=e(T0),r=e(Qt(4,4,"P")),c=e(Qt(4,4,"g")),l=[i,i,r,c,i,i],h=I=>{const C=new pt;C.position.set(I,at(12),0);const A=s(a,l);return A.position.y=-at(6),C.add(A),o.add(C),C};this.legL=h(-at(2)),this.legR=h(at(2));const d=new pt;d.position.set(0,at(12),0),this.torso=d,o.add(d);const f=t(at(8),at(12),at(4)),u=e(Dn),g=e(Dn),m=e(S0),p=e(Qt(8,4,"T")),w=e(Qt(8,4,"t")),v=s(f,[m,m,p,w,g,u]);v.position.y=at(6),d.add(v);const x=t(at(4),at(12),at(4)),y=e(z0),M=e(Qt(4,4,"T")),S=e(Qt(4,4,"S")),b=[y,y,M,S,y,y],z=I=>{const C=new pt;C.position.set(I,at(12),0);const A=s(x,b);return A.position.y=-at(6),C.add(A),d.add(C),C};this.armL=z(-at(6)),this.armR=z(at(6));const T=new pt;T.position.set(0,at(12),0),this.head=T,d.add(T);const L=t(at(8),at(8),at(8)),k=e(y0),D=e(M0),E=e(b0),P=e(Qt(8,8,"H")),R=e(Qt(8,8,"S")),F=s(L,[D,D,P,R,E,k]);F.position.y=at(4),T.add(F),this.measuredHeight=at(32),this.footOffset=0,this.headTop=at(32)}get loaded(){return this.ready}get info(){return{ready:this.ready,measuredHeight:this.measuredHeight,footOffset:this.footOffset,headTop:this.headTop,clips:u0.map(t=>d0[t]),hasMixer:!1,state:this.state}}update(t,e,s,o){if(!this.ready)return;this.hasLast||(this.last.copy(t),this.hasLast=!0);const a=t.x-this.last.x,i=t.z-this.last.z,r=Math.hypot(a,i),c=s>1e-4?r/s:0;this.speed+=(c-this.speed)*Math.min(1,s*10),this.last.copy(t),this.root.position.set(t.x,t.y,t.z);const l=r>1e-5?Math.atan2(-a,-i):null;let d=(this.speed>.5&&l!==null?l:e)-this.facing;for(;d>Math.PI;)d-=Math.PI*2;for(;d<-Math.PI;)d+=Math.PI*2;const f=this.speed>.5?11:5.5;this.facing+=d*Math.min(1,s*f),this.root.rotation.y=this.facing;const u=this.pickState(o);if(this.state=u,this.clock+=s,u==="walk"||u==="jog"||u==="sprint"){const p=u==="walk"?1.5:u==="sprint"?2.2:1.9,w=Math.min(4.5,Math.max(.8,this.speed/p));this.phase+=w*Math.PI*2*s}this.computeTarget(u);const g=s>1e-4?1-Math.exp(-s*14):0;for(const p of P0)this.pose[p]+=(this.target[p]-this.pose[p])*g;this.legL.rotation.x=this.pose.legL,this.legR.rotation.x=this.pose.legR,this.legL.rotation.z=this.pose.legLZ,this.legR.rotation.z=this.pose.legRZ,this.armL.rotation.x=this.pose.armL,this.armR.rotation.x=this.pose.armR,this.armL.rotation.z=this.pose.armLZ,this.armR.rotation.z=this.pose.armRZ,this.torso.rotation.x=this.pose.torsoLean,this.torso.position.y=at(12)+this.pose.torsoDrop,this.head.rotation.x=this.pose.headTilt,this.posture.rotation.x=this.pose.bodyTilt;let m=0;if(u==="walk"||u==="jog"||u==="sprint"){const p=u==="walk"?.03:u==="jog"?.045:.055;m=Math.abs(Math.sin(this.phase))*p}this.posture.position.y=this.pose.bodyY+m}pickState(t){if(t.airborne)return"jump";if(t.sitting)return"sit";const e=this.speed;return t.sprinting&&e>=p0?e>=m0?"sprint":"jog":e>=f0?"walk":t.relaxing?"relax":t.crouching?"crouch":"idle"}computeTarget(t){const e=this.target;Object.assign(e,Mo);const s=Math.sin(this.phase);switch(t){case"walk":e.legL=s*.62,e.legR=-s*.62,e.armL=-s*.45,e.armR=s*.45,e.torsoLean=-.06+Math.sin(this.phase*2)*.015;break;case"jog":e.legL=s*.85,e.legR=-s*.85,e.armL=-s*.7,e.armR=s*.7,e.torsoLean=-.16;break;case"sprint":e.legL=s*1,e.legR=-s*1,e.armL=-s*.9,e.armR=s*.9,e.torsoLean=-.24;break;case"jump":e.legL=.28,e.legR=-.32,e.armL=-.35,e.armR=-.4,e.torsoLean=-.08,e.headTilt=.05;break;case"crouch":e.torsoDrop=-.2,e.torsoLean=-.26,e.headTilt=.2,e.armL=.15,e.armR=.15;break;case"sit":e.bodyY=-v0,e.legL=1.5,e.legR=1.5,e.legLZ=-.07,e.legRZ=.07,e.armL=.55,e.armR=.55,e.armLZ=-.16,e.armRZ=.16,e.torsoLean=-.03;break;case"relax":e.bodyTilt=Math.PI/2,e.bodyY=.16,e.armLZ=-.45,e.armRZ=.45,e.legLZ=-.12,e.legRZ=.12,e.headTilt=.15;break;default:{const o=Math.sin(this.clock*1.4);e.armL=.03+o*.025,e.armR=.03-o*.025,e.torsoLean=-.015+Math.sin(this.clock*1.1)*.008,e.headTilt=Math.sin(this.clock*.6)*.02;break}}}setVisible(t){this.root.visible=t&&this.ready}dispose(){for(const t of this.resources)t.dispose();this.resources.length=0,this.root.clear(),this.ready=!1}}class ye{constructor(t){this.deps=t}model=null;thirdPerson=!1;relaxing=!1;tmpFeet=new B;static TPP_BACK=2.9;static TPP_SHOULDER=.72;static TPP_HEAD_GAP=.32;load(){const t=new A0;this.model=t,this.deps.scene.add(t.root),t.load(),t.setVisible(this.thirdPerson)}dispose(){this.model&&(this.deps.scene.remove(this.model.root),this.model.dispose(),this.model=null)}get info(){const t=this.model?.info;return{present:!!this.model,ready:this.model?.loaded??!1,thirdPerson:this.thirdPerson,measuredHeight:t?.measuredHeight??0,footOffset:t?.footOffset??0,clips:t?.clips??[],hasMixer:t?.hasMixer??!1,state:t?.state??"none"}}update(t){const e=this.model;if(!e)return;const{input:s,playerController:o,cameraController:a,chairs:i}=this.deps;s.consumeViewEdge()&&(this.thirdPerson=!this.thirdPerson,e.setVisible(this.thirdPerson)),s.consumeRelaxEdge()&&(this.relaxing=!this.relaxing),this.movingNow()&&(this.relaxing=!1);const r=o.pose,c=a.camera,l=o.seated?i.anchor:null,h=l?this.tmpFeet.set(l.ground.x,l.ground.y+.3,l.ground.z):this.tmpFeet.set(r?.x??c.position.x,r?.y??0,r?.z??c.position.z);if(e.update(h,a.yaw,t,{sprinting:s.isDown("sprint"),airborne:!l&&!(r?.grounded??!0),sitting:!!l,crouching:!l&&s.isDown("crouch"),relaxing:!l&&this.relaxing}),!this.thirdPerson)return;const d=!l&&s.isDown("crouch"),f=l?h.y+1.35:h.y+e.info.headTop*(d?.72:1),u=a.yaw,g=Math.cos(u),m=-Math.sin(u);c.position.x+=Math.sin(u)*ye.TPP_BACK+g*ye.TPP_SHOULDER,c.position.z+=Math.cos(u)*ye.TPP_BACK+m*ye.TPP_SHOULDER,c.position.y=f+ye.TPP_HEAD_GAP}movingNow(){const t=this.deps.input.moveAxes();return t.x!==0||t.z!==0}}class k0{constructor(t){this.world=t}weatherCycler=new pn(ui,Eo);timeCycler=new pn(di,Ro);autoWeather=!0;autoTime=!0;setWeather(t,e=!1){this.autoWeather=!1,this.world.setWeather(t,e),this.weatherCycler.reset(t)}setTimeOfDay(t,e=!1){this.autoTime=!1,this.world.setTimeOfDay(t,e),this.timeCycler.reset(t)}setAutoWeather(t){this.autoWeather=t,t&&this.weatherCycler.reset(this.world.weatherKeySrc)}setAutoTime(t){this.autoTime=t,t&&this.timeCycler.reset(this.world.timeKeySrc)}setWeatherDwellScale(t){this.weatherCycler.setDwellScale(t)}setTimeDwellScale(t){this.timeCycler.setDwellScale(t)}applySettings(t){this.weatherCycler.setDwellScale(t.weatherDwellScale),this.timeCycler.setDwellScale(t.timeDwellScale),this.wireAutoTransitions(),t.autoWeather?(this.world.setWeather(t.weatherKey,!0),this.setAutoWeather(!0)):(this.autoWeather=!1,this.world.setWeather(t.weatherKey,!0),this.weatherCycler.reset(t.weatherKey)),t.autoTime?(this.world.setTimeOfDay(t.timeKey,!0),this.setAutoTime(!0)):(this.autoTime=!1,this.world.setTimeOfDay(t.timeKey,!0),this.timeCycler.reset(t.timeKey))}get autoWeatherEnabled(){return this.autoWeather}get autoTimeEnabled(){return this.autoTime}get weatherCycleInfo(){return{current:this.weatherCycler.currentKey,next:this.weatherCycler.nextKey,remaining:this.weatherCycler.remaining,dwell:this.weatherCycler.dwell,auto:this.autoWeather,switches:this.weatherCycler.switchCount,label:this.world.weatherLabel,time:{current:this.timeCycler.currentKey,next:this.timeCycler.nextKey,remaining:this.timeCycler.remaining,dwell:this.timeCycler.dwell,auto:this.autoTime,switches:this.timeCycler.switchCount}}}tick(t,e,s=!1){const o={weather:null,time:null};if(!e||s)return o;let a=null,i=null;if(this.autoWeather){const r=this.weatherCycler.tick(t);r&&(this.world.setWeather(r),this.world.setWeatherTransitionSeconds(Math.max(4,this.weatherCycler.dwell*.6)),a=r)}if(this.autoTime){const r=this.timeCycler.tick(t);r&&(this.world.setTimeOfDay(r),this.world.setTimeTransitionSeconds(this.timeCycler.dwell,"linear"),i=r)}return{weather:a,time:i}}advanceWeatherFor(t){const e={weather:[],time:[]},s=.25;let o=t;for(;o>1e-6;){const a=Math.min(s,o);o-=a;const i=this.tick(a,!0);i.weather&&e.weather.push(i.weather),i.time&&e.time.push(i.time)}return e}wireAutoTransitions(){const t=this.timeCycler.dwell,e=this.weatherCycler.dwell;this.world.setTimeTransitionSeconds(t,"linear"),this.world.setWeatherTransitionSeconds(Math.max(4,e*.6))}}class R0{sunWorld=new B;sunProjected=new B;sunDirTmp=new B;volumetricParams={strength:0,color:new Z(1,1,1),sunScreen:new vt(.5,.7),sunVisible:!1};sunVisibility=0;update(t,e,s){if(e.tyndallStrength<.01){this.sunVisibility=0,s.setVolumetric(null);return}const[o,a,i]=e.sunDir;this.sunWorld.copy(t.position).add(this.sunDirTmp.set(o,a,i).multiplyScalar(300)),this.sunProjected.copy(this.sunWorld).project(t);const r=Math.max(Math.abs(this.sunProjected.x),Math.abs(this.sunProjected.y)),c=Math.min(1,Math.max(0,(2.4-r)/1.4)),l=this.sunProjected.z<1?c*c*(3-2*c):0;this.sunVisibility=l,this.volumetricParams.sunScreen.set(this.sunProjected.x*.5+.5,this.sunProjected.y*.5+.5),this.volumetricParams.sunVisible=l>.004,this.volumetricParams.strength=e.tyndallStrength*l,this.volumetricParams.color.setRGB(e.tyndallColor[0],e.tyndallColor[1],e.tyndallColor[2],ne),s.setVolumetric(this.volumetricParams)}get info(){return{visibility:this.sunVisibility,strength:this.volumetricParams.strength}}}class E0{camera;pivot=new B(0,0,0);radius=46;height=22;angle=Math.PI*.25;orbitSpeed=.05;constructor(){this.camera=new Hs(q.camera.fov,16/9,q.camera.near,q.camera.far)}setAspect(t,e){this.camera.aspect=t/Math.max(e,1),this.camera.updateProjectionMatrix()}update(t){this.angle+=this.orbitSpeed*t,this.camera.position.set(this.pivot.x+Math.cos(this.angle)*this.radius,this.pivot.y+this.height,this.pivot.z+Math.sin(this.angle)*this.radius),this.camera.lookAt(this.pivot)}dispose(){}}const In=Math.PI/2-.01;class L0{camera;yaw=0;pitch=0;settings={sensitivity:.0022,invertY:!1,fov:72};forward=new B(0,0,-1);constructor(t,e){this.camera=new Hs(this.settings.fov,16/9,t,e),this.camera.rotation.order="YXZ"}setAspect(t,e){this.camera.aspect=t/Math.max(e,1),this.camera.updateProjectionMatrix()}applyLook(t,e){this.yaw-=t*this.settings.sensitivity,this.pitch-=(this.settings.invertY?-1:1)*e*this.settings.sensitivity,this.pitch=Math.min(In,Math.max(-In,this.pitch)),this.yaw>Math.PI&&(this.yaw-=Math.PI*2),this.yaw<-Math.PI&&(this.yaw+=Math.PI*2)}setPosition(t,e,s){this.camera.position.set(t,e,s)}applySettings(t){t.sensitivity!==void 0&&(this.settings.sensitivity=Math.min(.012,Math.max(4e-4,t.sensitivity))),t.invertY!==void 0&&(this.settings.invertY=t.invertY),t.fov!==void 0&&(this.settings.fov=Math.min(100,Math.max(40,t.fov)),this.syncFov())}syncFov(){Math.abs(this.camera.fov-this.settings.fov)<=.001||(this.camera.fov=this.settings.fov,this.camera.updateProjectionMatrix())}getSettings(){return{...this.settings}}update(t=0){this.camera.rotation.set(this.pitch,this.yaw,0),this.forward.set(-Math.sin(this.yaw),0,-Math.cos(this.yaw)),Math.abs(this.camera.fov-this.settings.fov)>.001&&this.syncFov()}}const We={forward:["KeyW","ArrowUp"],back:["KeyS","ArrowDown"],left:["KeyA","ArrowLeft"],right:["KeyD","ArrowRight"],jump:["Space"],sprint:["ShiftLeft","ShiftRight"],use:["KeyE"],view:["KeyV"],crouch:["KeyC","ControlLeft","ControlRight","KeyZ"],relax:["KeyG"],photo:["KeyP"]};class D0{pressed=new Set;lookDeltaX=0;lookDeltaY=0;usePending=!1;viewPending=!1;relaxPending=!1;photoPending=!1;wheelAccum=0;jumpPending=!1;pointerLocked=!1;canvas=null;pointerLockDenied=!1;onPointerLockChange=null;keyDownHandler=t=>{t.code==="Space"&&this.pointerLocked&&t.preventDefault(),!t.repeat&&We.use.includes(t.code)&&(this.usePending=!0),!t.repeat&&We.jump.includes(t.code)&&(this.jumpPending=!0),!t.repeat&&We.view.includes(t.code)&&(this.viewPending=!0),!t.repeat&&We.relax.includes(t.code)&&(this.relaxPending=!0),!t.repeat&&We.photo.includes(t.code)&&(this.photoPending=!0),this.pressed.add(t.code)};keyUpHandler=t=>this.pressed.delete(t.code);mouseMoveHandler=t=>{this.pointerLocked&&(this.lookDeltaX+=t.movementX,this.lookDeltaY+=t.movementY)};contextMenuHandler=t=>{this.pointerLocked&&t.preventDefault()};blurHandler=()=>this.clearHeld();lockChangeHandler=()=>{this.pointerLocked=document.pointerLockElement===this.canvas,this.pointerLocked||this.clearHeld(),this.onPointerLockChange?.(this.pointerLocked)};wheelHandler=t=>{this.wheelAccum+=t.deltaY};attach(t){this.canvas=t,window.addEventListener("keydown",this.keyDownHandler),window.addEventListener("keyup",this.keyUpHandler),window.addEventListener("mousemove",this.mouseMoveHandler),window.addEventListener("blur",this.blurHandler),window.addEventListener("wheel",this.wheelHandler,{passive:!0}),document.addEventListener("pointerlockchange",this.lockChangeHandler),document.addEventListener("contextmenu",this.contextMenuHandler)}detach(){window.removeEventListener("keydown",this.keyDownHandler),window.removeEventListener("keyup",this.keyUpHandler),window.removeEventListener("mousemove",this.mouseMoveHandler),window.removeEventListener("blur",this.blurHandler),window.removeEventListener("wheel",this.wheelHandler),document.removeEventListener("pointerlockchange",this.lockChangeHandler),document.removeEventListener("contextmenu",this.contextMenuHandler),this.canvas=null,this.clearHeld(),this.pointerLocked=!1}isDown(t){for(const e of We[t])if(this.pressed.has(e))return!0;return!1}lookDeltaOut={x:0,y:0};consumeLookDelta(){const t=this.lookDeltaOut;return t.x=this.lookDeltaX,t.y=this.lookDeltaY,this.lookDeltaX=0,this.lookDeltaY=0,t}moveAxesOut={x:0,z:0};moveAxes(){const t=this.moveAxesOut;return t.x=(this.isDown("right")?1:0)-(this.isDown("left")?1:0),t.z=(this.isDown("back")?1:0)-(this.isDown("forward")?1:0),t}jumpPressed(){return this.isDown("jump")}consumeRelaxEdge(){const t=this.relaxPending;return this.relaxPending=!1,t}consumePhotoEdge(){const t=this.photoPending;return this.photoPending=!1,t}consumeWheel(){const t=this.wheelAccum;return this.wheelAccum=0,t}consumeViewEdge(){const t=this.viewPending;return this.viewPending=!1,t}consumeUse(){const t=this.usePending;return this.usePending=!1,t}consumeJumpEdge(){const t=this.jumpPending;return this.jumpPending=!1,t}sprintHeld(){return this.isDown("sprint")}get locked(){return this.pointerLocked}async requestPointerLock(){if(!this.canvas||this.pointerLocked)return this.pointerLocked;try{return await this.canvas.requestPointerLock(),this.pointerLockDenied=!1,!0}catch{return this.pointerLockDenied=!0,!1}}releasePointerLock(){document.pointerLockElement===this.canvas&&document.exitPointerLock()}clearHeld(){this.pressed.clear(),this.usePending=!1,this.jumpPending=!1,this.photoPending=!1,this.wheelAccum=0,this.lookDeltaX=0,this.lookDeltaY=0}}const Yt={WORLD:1,PLAYER:2,ENEMY:4,PLAYER_RAY:8,ENEMY_RAY:16,INTERACTABLE:32,TRIGGER:64};function Us(n,t){return(n&65535)<<16|t&65535}const Fe=Us(Yt.WORLD,65535),I0=Us(Yt.PLAYER,Yt.WORLD|Yt.ENEMY),Wn=Us(Yt.WORLD|Yt.ENEMY,Yt.WORLD|Yt.ENEMY),W0=Us(Yt.PLAYER_RAY,Yt.WORLD);function F0(){const n=Math.round(At/1.67),t=At/n,e=new Float32Array((n+1)*(n+1)*3);for(let a=0;a<=n;a++)for(let i=0;i<=n;i++){const r=-150+i*t,c=-150+a*t,l=(a*(n+1)+i)*3;e[l]=r,e[l+1]=Tt(r,c),e[l+2]=c}const s=new Uint32Array(n*n*6);let o=0;for(let a=0;a<n;a++)for(let i=0;i<n;i++){const r=a*(n+1)+i,c=r+1,l=r+(n+1),h=l+1;s[o++]=r,s[o++]=l,s[o++]=c,s[o++]=c,s[o++]=l,s[o++]=h}return{verts:e,indices:s}}const ts=.3,es=.55,_0=.55,G0=.45;function Fn(n){const t=n/2;return{x:0,y:Math.sin(t),z:0,w:Math.cos(t)}}class Jo{world;controller;playerBody=null;playerCollider=null;groundColliderHandle=-1;doorBodies=[];queryRay=new fi({x:0,y:0,z:0},{x:0,y:0,z:-1});rayHitOut={x:0,y:0,z:0,nx:0,ny:1,nz:0,distance:0,ground:!1,colliderHandle:-1};constructor(t){this.world=t,this.controller=t.createCharacterController(.02),this.controller.setUp({x:0,y:1,z:0}),this.controller.enableSnapToGround(.3),this.controller.setSlideEnabled(!0),this.controller.setMaxSlopeClimbAngle(50*Math.PI/180),this.controller.setMinSlopeSlideAngle(35*Math.PI/180),this.controller.setApplyImpulsesToDynamicBodies(!0),this.controller.setCharacterMass(80),this.controller.enableAutostep(G0,.2,!0),this.buildStaticLevel(),this.buildDoorColliders(),this.spawnPlayer(),this.world.step()}static async create(){const t=Reflect.get(mn,"init");typeof t=="function"&&await t.call(mn);const e=new pi({x:0,y:-19.6,z:0});return e.timestep=q.sim.fixedDt,new Jo(e)}buildStaticLevel(){for(const i of le){if(i.climb||i.visual)continue;const r=this.world.createRigidBody(pe.fixed().setTranslation(i.x,i.y,i.z));this.world.createCollider(me.cuboid(i.hx,i.hy,i.hz).setCollisionGroups(Fe).setFriction(.8),r)}const t=this.world.createRigidBody(pe.fixed().setTranslation(0,0,0)),e=F0(),s=this.world.createCollider(me.trimesh(e.verts,e.indices).setCollisionGroups(Fe).setFriction(.9),t);this.groundColliderHandle=s.handle;const o=At/2,a=[[0,-o-.25,o+.5,.25],[0,o+.25,o+.5,.25],[-o-.25,0,.25,o+.5],[o+.25,0,.25,o+.5]];for(const[i,r,c,l]of a){const h=this.world.createRigidBody(pe.fixed().setTranslation(i,10,r));this.world.createCollider(me.cuboid(c,10,l).setCollisionGroups(Fe),h)}this.buildTreeColliders()}buildDoorColliders(){for(const t of Is)for(const e of[0,1]){const s=la(t,e,0),o=this.world.createRigidBody(pe.kinematicPositionBased().setTranslation(s.x,t.baseY+t.height/2,s.z).setRotation(Fn(s.yaw)));this.world.createCollider(me.cuboid(t.width/4,t.height/2,Yo/2).setCollisionGroups(Fe).setFriction(.5),o),this.doorBodies.push(o)}}setDoorPose(t,e,s,o,a,i){const r=this.doorBodies[t*2+e];r&&(r.setNextKinematicTranslation({x:s,y:o,z:a}),r.setNextKinematicRotation(Fn(i)))}buildTreeColliders(){for(const t of Ws){const e=this.world.createRigidBody(pe.fixed().setTranslation(t.x,t.y+1.5,t.z));this.world.createCollider(me.cylinder(1.5,t.trunkR).setCollisionGroups(Fe).setFriction(.7),e)}}spawnPlayer(){const t=this.world.createRigidBody(pe.kinematicPositionBased().setTranslation(ee.x,ee.y+es+ts,ee.z)),e=this.world.createCollider(me.capsule(es,ts).setCollisionGroups(I0),t);this.playerBody=t,this.playerCollider=e}tmpDesired={x:0,y:0,z:0};tmpMoveResult={dx:0,dy:0,dz:0,grounded:!0,nx:0,nz:0,hit:!1};tmpPos={x:0,y:0,z:0};movePlayer(t){const e=this.tmpMoveResult;if(e.hit=!1,e.nx=0,e.nz=0,!this.playerBody||!this.playerCollider)return e.dx=e.dy=e.dz=0,e.grounded=!0,e;this.tmpDesired.x=t.x,this.tmpDesired.y=t.y,this.tmpDesired.z=t.z,this.controller.computeColliderMovement(this.playerCollider,this.tmpDesired,void 0,Wn);const s=this.controller.computedMovement();e.dx=s.x,e.dy=s.y,e.dz=s.z,e.grounded=this.controller.computedGrounded();const o=this.controller.numComputedCollisions();let a=-1/0;for(let r=0;r<o;r++){const c=this.controller.computedCollision(r);if(!c)continue;const l=c.normal1;if(Math.abs(l.y)>.7)continue;const h=l.x*l.x+l.z*l.z;if(h<1e-6)continue;const d=-(l.x*t.x+l.z*t.z);if(d>a){a=d;const f=1/Math.sqrt(h);e.nx=l.x*f,e.nz=l.z*f,e.hit=!0}}const i=this.playerBody.translation();return this.tmpPos.x=i.x+s.x,this.tmpPos.y=i.y+s.y,this.tmpPos.z=i.z+s.z,this.playerBody.setNextKinematicTranslation(this.tmpPos),this.world.step(),e}playerPosition(){const t=this.playerBody?.translation();return t?(this.tmpPos.x=t.x,this.tmpPos.y=t.y,this.tmpPos.z=t.z,this.tmpPos):(this.tmpPos.x=ee.x,this.tmpPos.y=1,this.tmpPos.z=ee.z,this.tmpPos)}teleportPlayer(t,e,s){this.playerBody&&this.playerBody.setTranslation({x:t,y:e,z:s},!0)}resetPlayer(){this.playerBody&&this.playerBody.setTranslation({x:ee.x,y:ee.y+es+ts,z:ee.z},!0)}addStaticBox(t,e,s,o,a,i){const r=this.world.createRigidBody(pe.fixed().setTranslation(t,e,s));this.world.createCollider(me.cuboid(o,a,i).setCollisionGroups(Fe).setFriction(.8),r)}raycast(t,e,s){const o=this.queryRay;o.origin.x=t.x,o.origin.y=t.y,o.origin.z=t.z,o.dir.x=e.x,o.dir.y=e.y,o.dir.z=e.z;const a=this.world.castRayAndGetNormal(o,s,!0,void 0,W0);if(!a)return null;const i=this.rayHitOut,r=a.timeOfImpact;return i.x=t.x+e.x*r,i.y=t.y+e.y*r,i.z=t.z+e.z*r,i.nx=a.normal.x,i.ny=a.normal.y,i.nz=a.normal.z,i.distance=r,i.colliderHandle=a.collider.handle,i.ground=a.collider.handle===this.groundColliderHandle,i}static MOVEMENT_QUERY_GROUPS=Wn;static LAYER=Yt;dispose(){this.world.removeCharacterController(this.controller),this.playerCollider=null,this.playerBody=null,this.world.free()}}const N0=[],_n={author:"工作区自带资源包（来源待补充）",source:"D:/fps/游戏模型",license:"待确认（内部使用）",downloaded:"2026-12-02"},Da=[{id:"ground_grass",base:"assets/textures/pbr/grass/",diffuse:"diffuse.webp",normal:"normal.webp",roughness:"roughness.webp",ao:"ao.webp",credits:_n},{id:"wall_block",base:"assets/textures/pbr/block/",diffuse:"diffuse.webp",normal:"normal.webp",roughness:"roughness.webp",ao:"ao.webp",credits:_n}];function O0(n){return Da.find(t=>t.id===n)}class H0{loader=new Ja;cache=new Map;loaded=new Set;textures=new Set;geometries=new Set;materials=new Set;async loadModel(t){const e=N0.find(s=>s.id===t);return e?this.loadPath(e):(console.warn(`[AssetManager] 清单未登记模型 "${t}"，将使用程序化几何回退`),null)}loadPath(t){const e=this.cache.get(t.path);if(e)return e;const s=this.loader.loadAsync(t.path).then(o=>{const a=o.scene;a.traverse(c=>{const l=c;if(l.isMesh){l.geometry&&this.geometries.add(l.geometry);const h=Array.isArray(l.material)?l.material:[l.material];for(const d of h){if(!d)continue;this.materials.add(d);const f=d;f.map&&(this.textures.add(f.map),this.geometries.add(f.map))}l.castShadow=!0,l.receiveShadow=!0}});const i=new ti().setFromObject(a),r={scene:a,asset:t,bounds:i,animations:o.animations??[]};return this.loaded.add(r),r}).catch(o=>(console.error(`[AssetManager] 模型加载失败 "${t.path}":`,o),null));return this.cache.set(t.path,s),s}instantiate(t){return ei(t.scene)}dispose(){for(const t of this.textures)t.dispose();for(const t of this.geometries)t.dispose();for(const t of this.materials)t.dispose();this.textures.clear(),this.geometries.clear(),this.materials.clear(),this.loaded.clear(),this.cache.clear()}}const B0=5.6,U0=["assets/audio/steps/walk_01.wav","assets/audio/steps/walk_02.wav","assets/audio/steps/walk_03.wav","assets/audio/steps/walk_04.wav","assets/audio/steps/walk_05.wav","assets/audio/steps/walk_06.wav"],Y0=["assets/audio/steps/run_01.wav","assets/audio/steps/run_02.wav","assets/audio/steps/run_03.wav","assets/audio/steps/run_04.wav","assets/audio/steps/run_05.wav","assets/audio/steps/run_06.wav"];class K0{ctx=null;master=null;mix=null;clips={walk:[],run:[]};lastIndex={walk:-1,run:-1};travel=0;ready=!1;failed=!1;volume=1;muted=!1;async loadStepAudio(){if(!(this.ready||this.failed))try{const t=window.AudioContext??window.webkitAudioContext;if(!t)throw new Error("AudioContext 不可用");const e=new t;this.ctx=e;const s=e.createGain();s.gain.value=this.muted?0:this.volume*q.audio.masterVolume,s.connect(e.destination),this.master=s;const o=e.createGain();o.gain.value=.55,o.connect(s);const a=e.createGain();a.gain.value=.8,a.connect(s),this.mix={walk:o,run:a},await Promise.all([this.loadClips(e,U0,"walk"),this.loadClips(e,Y0,"run")]),this.ready=this.clips.walk.length>0||this.clips.run.length>0,this.ready||console.warn("[AudioManager] 脚步音频全部加载失败，静音运行")}catch(t){this.failed=!0,console.warn("[AudioManager] 音频初始化失败（不影响游玩）:",t)}}async loadClips(t,e,s){const o=await Promise.all(e.map(async a=>{try{const i=await fetch(a);if(!i.ok)throw new Error(`HTTP ${i.status}`);const r=await i.arrayBuffer(),c=await t.decodeAudioData(r);return{buffer:c,duration:c.duration}}catch(i){return console.warn(`[AudioManager] 切片加载失败 ${a}:`,i),null}}));this.clips[s]=o.filter(a=>a!==null)}async unlock(){if(this.ctx&&this.ctx.state==="suspended")try{await this.ctx.resume()}catch(t){console.warn("[AudioManager] resume 失败:",t)}}get isReady(){return this.ready}updateFootsteps(t,e,s,o){if(!this.ready||!this.ctx)return;const a=Math.hypot(t,e);if(!o){this.travel=0;return}if(a<1e-4)return;this.travel+=a;const i=s>B0,r=i?q.audio.runStride:q.audio.walkStride;this.travel<r||(this.travel-=r,this.playStep(i?"run":"walk"))}playStep(t){if(!this.ctx||!this.mix)return;const e=this.clips[t];if(e.length===0)return;let s=Math.floor(Math.random()*e.length);e.length>1&&s===this.lastIndex[t]&&(s=(s+1)%e.length),this.lastIndex[t]=s;const o=e[s],a=this.ctx.createBufferSource();a.buffer=o.buffer;const i=q.audio.stepPitchJitter;a.playbackRate.value=1+(Math.random()*2-1)*i,a.connect(this.mix[t]),a.start(),a.onended=()=>{try{a.disconnect()}catch{}}}setVolume(t){this.volume=Math.min(1,Math.max(0,t)),this.applyGain()}getVolume(){return this.volume}setMuted(t){this.muted=t,this.applyGain()}applyGain(){if(!this.master||!this.ctx)return;const t=this.muted?0:this.volume*q.audio.masterVolume;if(this.ctx.state!=="running"){this.master.gain.value=t;return}this.master.gain.setTargetAtTime(t,this.ctx.currentTime,.02)}resetTravel(){this.travel=0}dispose(){this.clips={walk:[],run:[]},this.ready=!1,this.mix=null,this.master=null,this.ctx&&(this.ctx.close().catch(()=>{}),this.ctx=null)}}const $0=19.6,V0=6.4,X0=4.4,Z0=7,j0=42,Gn=10,q0=10,bo=2.6,Q0=3.2;class J0{constructor(t){this.physics=t}vy=0;vx=0;vz=0;wasGrounded=!0;coyoteTimer=0;ladder=null;mounting=!1;feetY(){return this.physics.playerPosition().y-es-ts}nearestLadder(){const t=this.physics.playerPosition(),e=this.feetY();let s=null,o=1/0;for(const a of vn){if(Math.abs(t.x-a.x)>a.hx||Math.abs(t.z-a.z)>a.hz||e<a.bottomY-.5||e>a.topY+.5)continue;const i=Math.abs(e-a.bottomY);i<o&&(o=i,s=a)}return s}get isClimbing(){return this.ladder!==null}get nearLadder(){return this.ladder===null&&this.nearestLadder()!==null}requestClimb(){if(this.mounting||this.ladder)return!1;const t=this.nearestLadder();return t?(this.ladder=t,this.mounting=!1,this.vx=this.vy=this.vz=0,!0):!1}releaseClimb(){const t=this.ladder;if(!t||this.mounting)return!1;const e=this.feetY(),s=Math.abs(e-t.topY)<=Math.abs(e-t.bottomY);return this.mountX=t.exitX,this.mountZ=t.exitZ,this.mountY=s?t.topY:t.bottomY,this.mounting=!0,!0}update(t,e){if(t<=0)return this.pose();if(this.ladder)return this.climbStep(t),this.pose();const s=this.wasGrounded;this.coyoteTimer=s?.12:Math.max(0,this.coyoteTimer-t);const o=(e.sprint?Z0:X0)*Math.min(1,Math.hypot(e.dirX,e.dirZ)),a=Math.hypot(e.dirX,e.dirZ),i=a>.001?e.dirX/Math.max(a,1)*o:0,r=a>.001?e.dirZ/Math.max(a,1)*o:0,c=s?j0:Gn;if(a>.001)this.vx=bs(this.vx,i,c*t),this.vz=bs(this.vz,r,c*t);else{const u=(s?q0:Gn)*t;this.vx=bs(this.vx,0,u),this.vz=bs(this.vz,0,u)}e.wantJump&&(s||this.coyoteTimer>0)?(this.vy=V0,this.coyoteTimer=0):s&&this.vy<=0?this.vy=0:(this.vy-=$0*t,this.vy<-50&&(this.vy=-50));const l=this.vx*t,h=this.vz*t,d=s&&this.vy<=0?0:this.vy*t,f=this.physics.movePlayer({x:l,y:d,z:h});if(f.hit){const u=this.vx*f.nx+this.vz*f.nz;u<0&&(this.vx-=u*f.nx,this.vz-=u*f.nz)}return f.grounded&&this.vy<0&&(this.vy=0),this.wasGrounded=f.grounded,this.pose()}lastIntent={dirX:0,dirZ:0,climbY:0};mountX=0;mountZ=0;mountY=0;climbStep(t){const e=this.ladder;if(!e)return;const s=this.physics.playerPosition(),o=es+ts;if(this.mounting){const d=this.mountX-s.x,f=this.mountZ-s.z,u=Math.hypot(d,f),g=Q0*t,m=this.feetY(),p=this.mountY-m,w=Math.sign(p)*Math.min(Math.abs(p),g);if(u<=g||u<1e-4)this.physics.teleportPlayer(this.mountX,this.mountY+o,this.mountZ),this.ladder=null,this.mounting=!1,this.vx=this.vy=this.vz=0,this.wasGrounded=!0;else{const v=g/u;this.physics.teleportPlayer(s.x+d*v,m+w+o,s.z+f*v)}return}const a=e.x-e.dirX*.3,i=e.z-e.dirZ*.3;let r=s.x,c=s.z;const l=this.lastIntent.climbY;let h=this.feetY();if(l!==0){const d=Math.min(1,bo*t/Math.max(1e-6,Math.hypot(a-s.x,i-s.z)));r+=(a-s.x)*d,c+=(i-s.z)*d,h+=l>0?bo*t:-bo*t}if(h<e.bottomY){const d=this.segmentAcross(e,e.bottomY,"down");d?(this.ladder=d,h=d.topY):h=e.bottomY}else if(h>e.topY){const d=this.segmentAcross(e,e.topY,"up");d?(this.ladder=d,h=d.bottomY):h=e.topY}this.physics.teleportPlayer(r,h+o,c)}segmentAcross(t,e,s){for(const o of vn)if(o!==t&&!(Math.abs(o.x-t.x)>.02||Math.abs(o.z-t.z)>.02)&&!(Math.abs(o.dirX-t.dirX)>.02||Math.abs(o.dirZ-t.dirZ)>.02)){if(s==="up"){if(Math.abs(o.bottomY-e)<.02&&o.topY>e+.1)return o}else if(Math.abs(o.topY-e)<.02&&o.bottomY<e-.1)return o}return null}setIntent(t){this.lastIntent.dirX=t.dirX,this.lastIntent.dirZ=t.dirZ,this.lastIntent.climbY=t.climbY??0}poseOut={x:0,y:0,z:0,eyeX:0,eyeY:0,eyeZ:0,grounded:!0,climbing:!1};pose(){const t=this.physics.playerPosition(),e=this.poseOut;return e.x=t.x,e.y=t.y-.85,e.z=t.z,e.eyeX=t.x,e.eyeY=t.y+_0,e.eyeZ=t.z,e.grounded=this.wasGrounded||this.ladder!==null,e.climbing=this.ladder!==null,e}reset(){this.physics.resetPlayer(),this.resetMotion()}resetMotion(){this.vx=this.vy=this.vz=0,this.coyoteTimer=0,this.ladder=null,this.mounting=!1}}function bs(n,t,e){const s=t-n;return Math.abs(s)<=e?t:n+Math.sign(s)*e}const So=q.sim.fixedDt,Nn=q.sim.maxSubsteps;class tn{constructor(t,e,s,o){this.input=t,this.camera=e,this.motor=s,this.audio=o}pose=null;smoothEyeY=null;seatAnchor=null;static CROUCH_EYE_DROP=.55;frozen=!1;intent={dirX:0,dirZ:0,wantJump:!1,sprint:!1};minFrameMove=1/0;diagWindowStart=0;onUseAction=null;update(t,e){const s=this.input.consumeLookDelta();if((s.x!==0||s.y!==0)&&this.camera.applyLook(s.x,s.y),this.camera.update(0),this.seatAnchor){if(this.input.consumeUse()&&!this.frozen&&this.onUseAction?.(),!this.seatAnchor)return;this.intent.dirX=0,this.intent.dirZ=0,this.intent.wantJump=!1,this.intent.sprint=!1,this.intent.climbY=0,this.motor.setIntent(this.intent);const p=Math.min(Math.max(t,0),So);p>1e-6&&(this.pose=this.motor.update(p,this.intent)),this.camera.setPosition(this.seatAnchor.x,this.seatAnchor.y,this.seatAnchor.z);return}if(this.frozen){this.input.consumeUse(),this.intent.dirX=0,this.intent.dirZ=0,this.intent.wantJump=!1,this.intent.sprint=!1,this.intent.climbY=0,this.motor.setIntent(this.intent);const m=Math.min(Math.max(t,0),So);m>1e-6&&(this.pose=this.motor.update(m,this.intent)),this.pose&&this.camera.setPosition(this.pose.eyeX,this.pose.eyeY,this.pose.eyeZ);return}const o=this.input.moveAxes();let a=0,i=0;if(o.x!==0||o.z!==0){const m=this.camera.forward,p=-m.z,w=m.x;a=m.x*-o.z+p*o.x,i=m.z*-o.z+w*o.x;const v=Math.hypot(a,i);v>1&&(a/=v,i/=v)}this.intent.dirX=a,this.intent.dirZ=i,this.intent.sprint=this.input.sprintHeld(),this.intent.climbY=-o.z;const r=this.input.consumeJumpEdge(),c=this.input.consumeUse(),l=c&&!this.motor.isClimbing?this.onUseAction?.()??!1:!1;let h=!1;(r||c&&!l)&&(h=this.motor.isClimbing?this.motor.releaseClimb():this.motor.requestClimb()),this.intent.wantJump=this.input.jumpPressed()&&!h,this.motor.setIntent(this.intent);const d=this.camera.camera.position.x,f=this.camera.camera.position.z;let u=Math.max(t,0),g=0;do{const m=Math.min(u,So);this.pose=this.motor.update(m,this.intent),u-=m,g++}while(u>1e-6&&g<Nn);if(g>=Nn&&(u=0),this.pose){const m=this.input.isDown("crouch")?tn.CROUCH_EYE_DROP:0,p=this.pose.eyeY-m;if(this.smoothEyeY===null||t<=0)this.smoothEyeY=p;else{const M=1-Math.exp(-18*t);this.smoothEyeY+=(p-this.smoothEyeY)*M}this.camera.setPosition(this.pose.eyeX,this.smoothEyeY,this.pose.eyeZ);const w=this.camera.camera.position.x-d,v=this.camera.camera.position.z-f,x=Math.hypot(w,v);(a!==0||i!==0)&&(e-this.diagWindowStart>1e3?(this.diagWindowStart=e,this.minFrameMove=x):x<this.minFrameMove&&(this.minFrameMove=x)),this.audio?.updateFootsteps(w,v,t>1e-6?x/t:0,this.pose.grounded)}}setSeated(t){t?(this.seatAnchor={x:t.x,y:t.y,z:t.z},this.camera.yaw=t.yaw,this.camera.pitch=-.05):this.seatAnchor=null,this.smoothEyeY=null}get seated(){return this.seatAnchor!==null}setFrozen(t){this.frozen=t,t||(this.smoothEyeY=null)}get isFrozen(){return this.frozen}reset(){this.seatAnchor=null,this.motor.reset(),this.smoothEyeY=null,this.minFrameMove=1/0,this.audio?.resetTravel()}get nearLadder(){return this.motor.nearLadder}}const tc=2.6,ec=.55,sc=new B(0,1,0);function oc(n){return n*n*(3-2*n)}function nc(){const n=[],t=Yo,e=(o,a,i,r,c=t)=>{const l=new Q(i,r,c);l.translate(o,a,0),n.push(l)};e(.04,.5,.08,1),e(.96,.5,.08,1),e(.5,.955,1,.09),e(.5,.15,1,.3),e(.5,.35,.96,.06),e(.9,.5,.035,.055,t+.1);const s=ns(n,!1);for(const o of n)o.dispose();if(!s)throw new Error("DoorSystem: 门板几何合并失败");return s}function ac(){const n=new Nt(.84,.53);return n.translate(.5,.645,0),n}class ic{constructor(t,e){this.physics=e,this.root.name="doors",this.woodGeo=nc(),this.glassGeo=ac(),this.woodMat=new O({color:6113588,roughness:.72,metalness:.02}),this.glassMat=new O({color:12572898,roughness:.06,metalness:0,transparent:!0,opacity:.24,depthWrite:!1,side:lt,envMapIntensity:1.3});const s=Is.length*2;this.wood=new ot(this.woodGeo,this.woodMat,s),this.glass=new ot(this.glassGeo,this.glassMat,s);for(const o of[this.wood,this.glass])o.instanceMatrix.setUsage(si),o.frustumCulled=!1,this.root.add(o);this.wood.castShadow=!0,this.wood.receiveShadow=!0,this.glass.castShadow=!1,Is.forEach((o,a)=>{this.states.push({def:o,t:0,target:0}),this.apply(a)}),t.add(this.root)}root=new pt;states=[];wood;glass;woodGeo;glassGeo;woodMat;glassMat;matrix=new Gt;quat=new re;pos=new B;scale=new B;nearestIndex=-1;get count(){return this.states.length}get prompt(){return this.nearestIndex<0?null:{near:!0,open:this.states[this.nearestIndex].target===1}}get debugList(){return this.states.map((t,e)=>({index:e,building:t.def.building,side:t.def.side,x:t.def.hingeX,z:t.def.hingeZ,open:t.target===1}))}update(t){const e=t/ec;for(let s=0;s<this.states.length;s++){const o=this.states[s];o.t!==o.target&&(o.t+=(o.target>o.t?1:-1)*e,o.t=Math.max(0,Math.min(1,o.t)),this.apply(s))}this.nearestIndex=this.findNearest()}tryToggle(){const t=this.findNearest();return this.nearestIndex=t,t<0?!1:(this.setOpen(t,this.states[t].target===0),!0)}setOpen(t,e,s=!1){const o=this.states[t];o&&(o.target=e?1:0,s&&(o.t=o.target,this.apply(t)))}findNearest(){if(this.states.length===0)return-1;const t=this.physics.playerPosition(),e=t.x,s=t.y,o=t.z;let a=-1,i=tc;for(let r=0;r<this.states.length;r++){const c=this.states[r].def;if(Math.abs(s-(c.baseY+1))>2.2)continue;const l=Ti(c,0),h=Math.hypot(l.x-e,l.z-o);h<i&&(i=h,a=r)}return a}apply(t){const e=this.states[t],s=e.def,o=oc(e.t);for(const a of[0,1]){const i=la(s,a,o);this.pos.set(i.hingeX,s.baseY+.02,i.hingeZ),this.quat.setFromAxisAngle(sc,i.yaw),this.scale.set(i.width,s.height,1),this.matrix.compose(this.pos,this.quat,this.scale);const r=t*2+a;this.wood.setMatrixAt(r,this.matrix),this.glass.setMatrixAt(r,this.matrix),this.physics.setDoorPose(t,a,i.x,s.baseY+s.height/2,i.z,i.yaw)}this.wood.instanceMatrix.needsUpdate=!0,this.glass.instanceMatrix.needsUpdate=!0}dispose(){this.root.removeFromParent(),this.wood.dispose(),this.glass.dispose(),this.woodGeo.dispose(),this.glassGeo.dispose(),this.woodMat.dispose(),this.glassMat.dispose(),this.states.length=0}}const we=.45,rc=.62,cc=2.4,se=1.7,lc=[{x:-5.15,z:28,yaw:Math.PI/2+.03},{x:5.15,z:28.5,yaw:-Math.PI/2-.03},{x:-5.15,z:22.5,yaw:Math.PI/2+.02},{x:-5.15,z:17,yaw:Math.PI/2-.03},{x:-5.15,z:37,yaw:Math.PI/2+.04},{x:5.15,z:24,yaw:-Math.PI/2-.02},{x:5.15,z:18.5,yaw:-Math.PI/2+.03},{x:5.15,z:37.5,yaw:-Math.PI/2-.04}];function hc(){const n=[],t=(s,o,a,i)=>{s.translate(o,a,i),n.push(s)};for(const s of[-se/2+.09,se/2-.09])for(const o of[-.16,.16])t(new Q(.06,we,.06),s,we/2,o);for(const s of[-.14,0,.14])t(new Q(se,.045,.115),0,we,s);for(const s of[-se/2+.09,se/2-.09])t(new Q(.06,.5,.06),s,we+.25,-.2);t(new Q(se-.06,.09,.035),0,we+.4,-.2),t(new Q(se-.06,.07,.035),0,we+.23,-.2);const e=ns(n,!1);for(const s of n)s.dispose();if(!e)throw new Error("StreetChairField: 长椅几何合并失败");return e}class uc{constructor(t,e,s){this.playerPos=s,this.root.name="street-benches",this.geo=hc(),this.mat=new O({color:9072466,roughness:.85,metalness:0});const o=new ot(this.geo,this.mat,this.benches.length);o.name="street-bench-instances",o.castShadow=!0,o.receiveShadow=!0;const a=new Gt,i=new re,r=new B(0,1,0),c=new B,l=new B(1,1,1);this.benches.forEach((h,d)=>{const f=Tt(h.x,h.z);this.groundY[d]=f,c.set(h.x,f,h.z),i.setFromAxisAngle(r,h.yaw),a.compose(c,i,l),o.setMatrixAt(d,a),e.addStaticBox(h.x,f+.5,h.z,.24,.5,se/2)}),o.instanceMatrix.needsUpdate=!0,this.root.add(o),t.add(this.root)}root=new pt;geo;mat;benches=lc;groundY=[];seatedIndex=-1;nearestIndex(){const t=this.playerPos();if(!t)return-1;let e=-1,s=cc;for(let o=0;o<this.benches.length;o++){const a=this.benches[o],i=Math.hypot(a.x-t.x,a.z-t.z);i<s&&(s=i,e=o)}return e}tryUse(){if(this.seatedIndex>=0)return this.stand(),!0;const t=this.nearestIndex();return t<0?!1:(this.seatedIndex=t,!0)}stand(){this.seatedIndex=-1}get seated(){return this.seatedIndex>=0}get anchor(){if(this.seatedIndex<0)return null;const t=this.benches[this.seatedIndex],e=this.groundY[this.seatedIndex],s=Math.sin(t.yaw),o=Math.cos(t.yaw);return{eye:{x:t.x+s*.06,y:e+we+rc,z:t.z+o*.06},yaw:t.yaw+Math.PI,ground:{x:t.x,y:e,z:t.z}}}get prompt(){return this.seatedIndex>=0?"stand":this.nearestIndex()>=0?"sit":null}get info(){return{count:this.benches.length,seated:this.seatedIndex>=0,benches:this.benches.map(t=>({x:t.x,z:t.z,yaw:t.yaw}))}}sitAt(t){return t<0||t>=this.benches.length?!1:(this.seatedIndex=t,!0)}dispose(){this.root.removeFromParent(),this.geo.dispose(),this.mat.dispose()}}class dc{loader=new oi;sets=new Map;pending=new Map;textures=new Set;materials=new Set;anisotropy=1;constructor(t=1){this.anisotropy=Math.max(1,Math.min(8,t))}async preloadAll(){await Promise.all(Da.map(t=>this.loadSet(t)))}loadSet(t){const e=this.pending.get(t.id);if(e)return e;const s=(a,i)=>new Promise(r=>{this.loader.load(t.base+a,c=>{c.wrapS=oe,c.wrapT=oe,c.colorSpace=i,c.anisotropy=this.anisotropy,this.textures.add(c),r(c)},void 0,c=>{console.error(`[TextureManager] 贴图加载失败 ${t.base}${a}:`,c),r(null)})}),o=(async()=>{const[a,i,r,c]=await Promise.all([s(t.diffuse,_t),t.normal?s(t.normal,ne):Promise.resolve(null),t.roughness?s(t.roughness,ne):Promise.resolve(null),t.ao?s(t.ao,ne):Promise.resolve(null)]);if(!a)return null;const l={map:a,normalMap:i??void 0,roughnessMap:r??void 0,aoMap:c??void 0};return this.sets.set(t.id,l),l})();return this.pending.set(t.id,o),o}createMaterial(t,e={}){if(!O0(t))return null;const o=this.sets.get(t);if(!o)return null;const a=new O({map:o.map,normalMap:o.normalMap,roughnessMap:o.roughnessMap,aoMap:o.aoMap,color:e.tint??16777215,roughness:e.roughness??1,metalness:e.metalness??0});return o.normalMap&&(a.normalScale=new vt(.7,.7)),this.materials.add(a),a}getTexture(t){return this.sets.get(t)?.map??null}has(t){return this.sets.has(t)}plasterTex=null;createPlasterMaterial(t){if(!this.plasterTex){const s=this.createNoiseTexture(256,{base:233,amplitude:9,scale:5,octaves:4});s.colorSpace=_t,this.plasterTex=s}const e=new O({map:this.plasterTex,color:t,roughness:.92,metalness:0});return this.materials.add(e),e}roofTex=null;createRoofMaterial(t){if(!this.roofTex){const c=document.createElement("canvas");c.width=256,c.height=256;const l=c.getContext("2d");if(!l)throw new Error("2D context unavailable");l.fillStyle="rgb(232, 232, 232)",l.fillRect(0,0,256,256);for(let d=0;d<8;d++){const f=d*32,u=d%2*(32/2);for(let g=0;g<8;g++){const m=238+Math.round((Math.random()-.5)*14),p=g*32+u,w=v=>{const x=l.createLinearGradient(0,f,0,f+32);x.addColorStop(0,`rgb(${m+5}, ${m+5}, ${m+5})`),x.addColorStop(.8,`rgb(${m}, ${m}, ${m})`),x.addColorStop(1,`rgb(${m-30}, ${m-30}, ${m-30})`),l.fillStyle=x,l.fillRect(v,f,32,32),l.fillStyle="rgba(110, 110, 110, 0.5)",l.fillRect(v,f,1.5,32)};w(p),p+32>256&&w(p-256)}l.fillStyle="rgba(100, 100, 100, 0.55)",l.fillRect(0,f,256,1.5)}for(let d=0;d<1600;d++){const f=Math.random()*256,u=Math.random()*256;l.fillStyle=Math.random()<.5?"rgba(0,0,0,0.05)":"rgba(255,255,255,0.05)",l.fillRect(f,u,1.5,1.5)}const h=new Kt(c);h.wrapS=oe,h.wrapT=oe,h.colorSpace=_t,h.anisotropy=this.anisotropy,this.textures.add(h),this.roofTex=h}const e=new O({map:this.roofTex,color:t,roughness:.95,metalness:0});return this.materials.add(e),e}createNoiseTexture(t=256,e={}){const s=e.base??128,o=e.amplitude??40,a=e.scale??8,i=e.octaves??4,r=document.createElement("canvas");r.width=t,r.height=t;const c=r.getContext("2d");if(!c)throw new Error("2D context unavailable");const l=[];for(let g=0;g<i;g++){const m=Math.max(2,a*Math.pow(2,g)),p=[];for(let w=0;w<=m;w++){const v=[];for(let x=0;x<=m;x++)v.push(Math.random());p.push(v)}l.push(p)}const h=g=>g*g*(3-2*g),d=(g,m,p,w)=>{const v=p*m,x=w*m,y=Math.floor(v)%m,M=Math.floor(x)%m,S=(y+1)%m,b=(M+1)%m,z=h(v-Math.floor(v)),T=h(x-Math.floor(x)),L=g[M][y]*(1-z)+g[M][S]*z,k=g[b][y]*(1-z)+g[b][S]*z;return L*(1-T)+k*T},f=c.createImageData(t,t);for(let g=0;g<t;g++)for(let m=0;m<t;m++){const p=m/t,w=g/t;let v=0,x=1,y=0;for(let b=0;b<i;b++){const z=Math.max(2,a*Math.pow(2,b));v+=d(l[b],z,p,w)*x,y+=x,x*=.5}v=v/y;const M=Math.max(0,Math.min(255,s+(v-.5)*2*o)),S=(g*t+m)*4;f.data[S]=M,f.data[S+1]=M,f.data[S+2]=M,f.data[S+3]=255}c.putImageData(f,0,0);const u=new Kt(r);return u.wrapS=oe,u.wrapT=oe,u.colorSpace=ne,u.anisotropy=this.anisotropy,this.textures.add(u),u}dispose(){for(const t of this.materials)t.dispose();for(const t of this.textures)t.dispose();this.materials.clear(),this.textures.clear(),this.sets.clear(),this.pending.clear()}}const fc={frame:10185727,swirlA:[.42,.12,.96],swirlB:[.12,.5,1]},pc={frame:16763274,swirlA:[1,.62,.32],swirlB:[1,.32,.52]};let ss=null;function zo(){if(ss)return ss;const n=128,t=document.createElement("canvas");t.width=t.height=n;const e=t.getContext("2d"),s=e.createRadialGradient(n/2,n/2,0,n/2,n/2,n/2);s.addColorStop(0,"rgba(255,255,255,1)"),s.addColorStop(.25,"rgba(255,255,255,0.55)"),s.addColorStop(.6,"rgba(255,255,255,0.14)"),s.addColorStop(1,"rgba(255,255,255,0)"),e.fillStyle=s,e.fillRect(0,0,n,n);const o=new Kt(t);return o.colorSpace=_t,ss=o,o}let Ue=null,Ye=null;function mc(){if(Ue&&Ye)return{color:Ue,emissive:Ye};const n=16,t=document.createElement("canvas"),e=document.createElement("canvas");t.width=t.height=n,e.width=e.height=n;const s=t.getContext("2d"),o=e.getContext("2d");let a=2654435761;const i=()=>(a=a*1664525+1013904223>>>0,a/4294967296);s.fillStyle="#17111f",s.fillRect(0,0,n,n),o.fillStyle="#000000",o.fillRect(0,0,n,n);for(let c=0;c<n;c++)for(let l=0;l<n;l++){const h=i();h<.55||(s.fillStyle=h>.9?"#3d2e5a":h>.72?"#2a2040":"#21182f",s.fillRect(l,c,1,1))}for(let c=0;c<12;c++){const l=Math.floor(i()*n),h=Math.floor(i()*n);s.fillStyle="#b7a6ff",s.fillRect(l,h,1,1),o.fillStyle="#ffffff",o.fillRect(l,h,1,1)}const r=c=>{const l=new Kt(c);return l.magFilter=ae,l.minFilter=ae,l.generateMipmaps=!1,l.colorSpace=_t,l};return Ue=r(t),Ye=r(e),{color:Ue,emissive:Ye}}const gc=`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`,wc=`
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    vec2 grid = vec2(12.0, 18.0);
    vec2 id = floor(vUv * grid);
    vec2 cell = (id + 0.5) / grid;
    vec2 p = cell - 0.5;

    /// 动画按 6fps 阶梯推进：保留 MC 的"帧动画"手感
    float t = floor(uTime * 6.0) / 6.0;

    float r = length(p * vec2(1.0, 0.72)) * 2.0;
    float a = atan(p.y, p.x);
    float swirl = sin(a * 3.0 + r * 7.0 - t * 2.2) * 0.5 + 0.5;
    float swirl2 = sin(a * 5.0 - r * 5.0 + t * 1.4) * 0.5 + 0.5;
    float n = hash(id + vec2(floor(t * 4.0), 0.0));
    float spark = step(0.94, hash(id + vec2(0.0, floor(t * 8.0))));
    float core = 1.0 - smoothstep(0.0, 1.1, r);

    vec3 col = mix(uColorA, uColorB, clamp(swirl * 0.65 + swirl2 * 0.35, 0.0, 1.0));
    col *= 0.5 + 0.55 * n + 0.5 * core;
    col += vec3(1.0) * spark * 1.3;

    gl_FragColor = vec4(col, 0.95);
  }
`;function Ia(n,t={}){const{baseY:e=0,flip:s=!1,radius:o=1.7,groundGlow:a=!0}=t,i=new pt;i.name="portal-gate",i.position.y=e,s&&(i.rotation.y=Math.PI);const r=o/1.7;r!==1&&i.scale.setScalar(r);const c=[],l=.35,h=6,d=9,f=h*l/2,u=d*l,g=l,m=g+u/2,p=[];for(let W=0;W<=d+1;W++){const G=l/2+W*l;p.push({x:-f-l/2,y:G}),p.push({x:f+l/2,y:G})}for(let W=0;W<h;W++){const G=-f+l/2+W*l;p.push({x:G,y:l/2}),p.push({x:G,y:g+u+l/2})}const w=mc(),v=new Q(l,l,l),x=new O({map:w.color,emissiveMap:w.emissive,emissive:new Z(n.frame),emissiveIntensity:.9,roughness:.82,metalness:.15}),y=new ot(v,x,p.length);y.name="portal-frame",y.castShadow=!1,y.receiveShadow=!1;const M=new Gt,S=new Z;p.forEach((W,G)=>{M.makeTranslation(W.x,W.y,0),y.setMatrixAt(G,M);const N=.78+G*37%23/23*.22;S.setRGB(N,N,N),y.setColorAt(G,S)}),y.instanceMatrix.needsUpdate=!0,y.instanceColor&&(y.instanceColor.needsUpdate=!0),i.add(y),c.push(v,x);const b=new Nt(f*2,u),z=new Se({uniforms:{uTime:{value:0},uColorA:{value:new B(...n.swirlA)},uColorB:{value:new B(...n.swirlB)}},vertexShader:gc,fragmentShader:wc,transparent:!0,depthWrite:!1,side:lt}),T=new H(b,z);T.name="portal-surface",T.position.set(0,m,.02),i.add(T),c.push(b,z);const L=new Ht({map:zo(),color:n.frame,transparent:!0,opacity:.42,blending:Dt,depthWrite:!1}),k=new Bt(L);k.position.set(0,m,.08),k.scale.set(5.2,6.4,1),i.add(k),c.push(L);const D=new Ls(n.frame,16,16,2);if(D.position.set(0,m,.7),i.add(D),a){const W=new Vt({map:zo(),color:n.frame,transparent:!0,opacity:.42,blending:Dt,depthWrite:!1}),G=new Nt(5.4,5.4),N=new H(G,W);N.rotation.x=-Math.PI/2,N.position.set(0,.03,.35),i.add(N),c.push(G,W)}const E=36,P=new It,R=new Float32Array(E*3),F=new Float32Array(E*3);let I=5370206;const C=()=>(I=I*1664525+1013904223>>>0,I/4294967296);for(let W=0;W<E;W++)F[W*3]=(C()-.5)*3.1,F[W*3+1]=C(),F[W*3+2]=.08+C()*.55,R[W*3]=F[W*3],R[W*3+1]=.2+C()*3.7,R[W*3+2]=F[W*3+2];P.setAttribute("position",new ft(R,3));const A=new Ao({map:zo(),color:n.frame,size:.11,transparent:!0,opacity:.9,blending:Dt,depthWrite:!1,sizeAttenuation:!0}),_=new ko(P,A);return _.frustumCulled=!1,i.add(_),c.push(P,A),{group:i,update(W){z.uniforms.uTime.value=W;const G=.5+.5*Math.sin(W*2);x.emissiveIntensity=.72+.34*G,L.opacity=.34+.14*G,D.intensity=13+6*G;const N=P.getAttribute("position");for(let U=0;U<E;U++){const Y=F[U*3+1],$=(W*.22+Y)%1;N.setX(U,F[U*3]+Math.sin(W*.9+Y*23)*.1),N.setY(U,.2+$*3.9),N.setZ(U,F[U*3+2])}N.needsUpdate=!0},dispose(){for(const W of c)W.dispose()}}}function vc(){ss?.dispose(),ss=null,Ue?.dispose(),Ue=null,Ye?.dispose(),Ye=null}const X=3.5,St=-2.9,xc=46,yc=70,Ss=16,te=[4.5,-16.5,-37.5],qe=1.5;function V(n){return 2.2*Math.sin((n-20)*.035)}function j(n){const t=et.clamp((n+58)/82,0,1);return 7.2*Math.pow(t,1.18)}function zs(n,t){const o=V(t)-X-.1-n,a=et.clamp(o/(xc-(X+.1)),0,1),i=j(t)-.12;return i+(St-.05-i)*a}function ge(n,t){const s=V(t)+X+.3,o=et.clamp((n-s)/(yc-(X+.3)),0,1);return j(t)+1.15+.6*o}const it=20,J=-52,xt=13,ze=2.3,Mc=26,bc=1.35,On=2.55,Sc=1.85,Hn=2,ht={x:V(J)+xt,z:J},ut={x:V(it)+xt,z:it};function Ce(n){const t=et.clamp(n/Math.PI,0,1),e=t*t*(3-2*t);return et.lerp(Xt(J),j(J),e)}function en(n){const t=et.clamp(n/Math.PI,0,1),e=t*t*(3-2*t);return et.lerp(Xt(it),j(it),e)}function Oe(n){return V(n)+Mc}function Xt(n){return j(n)+bc}function ve(n,t){const e=(o,a,i)=>{const r=et.clamp((i-o)/(a-o),0,1);return r*r*(3-2*r)};if(n==="bottom"){const o=(Math.PI-t)/Math.PI;return et.lerp(X,ze,e(0,.22,o))}const s=t/Math.PI;return et.lerp(ze,X,e(.78,1,s))}function Ns(n,t,e){const s=n==="top"?ut:ht,o=n==="top"?1:-1;return{x:s.x+Math.cos(t)*e,y:(n==="top"?en:Ce)(t),z:s.z+o*Math.sin(t)*e}}const zc=Ce(Math.PI/2),Wt={x:ht.x,z:ht.z-xt-4.9,y:zc-.005,radius:4.6,walkRadius:3.9,openingHalf:.46};function Wa(){return{x:Wt.x,y:Wt.y,z:Wt.z}}const sn=60,Zt=(n,t,e)=>{const s=et.clamp((e-n)/(t-n),0,1);return s*s*(3-2*s)};function Pe(n,t){const e=V(t),s=j(t),o=e-X-.1;if(n<o){const r=et.clamp((o-n)/(46-(X+.1)),0,1),c=s-.12;return c+(St-.05-c)*r}const a=e+X+.78;if(n<=a)return s;const i=et.clamp((n-a)/(70-a),0,1);return s+1.15+.6*i}function Os(n,t,e,s,o){const a=n==="top"?en:Ce,i=a(e),r=ve(n,e),c=xt-r-.1,l=xt+r;let h;if(t<=c){const f=1-Zt(c-6.5,c,t);h=et.lerp(a(Math.PI/2),i,Zt(1.5,c,t))+.05+.5*f}else if(t<=l+.45)h=i-.03;else{const f=Zt(l+.45,l+7.5,t);h=et.lerp(i-.03,o(s,e,t),f)}const d=1-Zt(0,.16,Math.min(e,Math.PI-e));if(d>0){const f=n==="top"?it:J;h=et.lerp(h,Pe(s,f),d)}return h}function Ts(n,t){const e=n-ut.x,s=t-ut.z;if(s<-.001)return null;const o=Math.hypot(e,s);if(o>sn)return null;const a=Math.atan2(Math.max(s,0),e);return Os("top",o,a,n,i=>Pe(i,it))}function To(n,t){const e=n-ht.x,s=ht.z-t;if(s<-.001)return null;const o=Math.hypot(e,s);if(o>sn)return null;const a=Math.atan2(Math.max(s,0),e);return Os("bottom",o,a,n,(i,r,c)=>{const l=Zt(.26,.72,Math.sin(r)),h=et.lerp(Pe(i,J),St-.7,l),d=(1-Zt(.55,.82,Math.abs(r-Math.PI/2)))*(1-Zt(21,26,c));return et.lerp(h,Ce(r)-.1,d)})}function Bn(n,t,e){const o=(n==="top"?ut:ht).x+t*Math.cos(e);return n==="top"?Os("top",t,e,o,a=>Pe(a,it)):Os("bottom",t,e,o,(a,i,r)=>{const c=Zt(.26,.72,Math.sin(i)),l=et.lerp(Pe(a,J),St-.7,c),h=(1-Zt(.55,.82,Math.abs(i-Math.PI/2)))*(1-Zt(21,26,r));return et.lerp(l,Ce(i)-.1,h)})}function Tc(n,t){return Math.hypot(n-Wt.x,t-Wt.z)<=Wt.walkRadius+.001}function Cc(){const n=[];for(let a=it;a>J+1e-6;a-=1)n.push({x:V(a),y:j(a),z:a,halfW:On});n.push({x:V(J),y:j(J),z:J,halfW:On});const t=44;for(let a=1;a<=t;a++){const i=Math.PI*(1-a/t),r=Ns("bottom",i,xt);n.push({x:r.x,y:r.y,z:r.z,halfW:Hn})}for(let a=J+1;a<=it-1e-6;a+=1)n.push({x:Oe(a),y:Xt(a),z:a,halfW:Sc});for(let a=1;a<t;a++){const i=Math.PI*a/t,r=Ns("top",i,xt);n.push({x:r.x,y:r.y,z:r.z,halfW:Hn})}const e=n.length,s=[];let o=0;for(let a=0;a<e;a++){const i=n[a],r=n[(a-1+e)%e],c=n[(a+1)%e],l=c.x-r.x,h=c.z-r.z,d=Math.hypot(l,h)||1,f=-h/d,u=l/d;if(a>0){const g=n[a-1];o+=Math.hypot(i.x-g.x,i.z-g.z)}s.push({...i,rx:f,rz:u,s:o})}return s}const Ut=Cc(),Pc=(()=>{const n=Ut[Ut.length-1],t=Ut[0];return n.s+Math.hypot(t.x-n.x,t.z-n.z)})();function Ac(n,t){const e=Ut.length;let s=1/0,o=null;for(let a=0;a<e;a++){const i=Ut[a],r=Ut[(a+1)%e],c=i.x,l=i.z,h=r.x,d=r.z,f=h-c,u=d-l,g=f*f+u*u;let m=g>1e-9?((n-c)*f+(t-l)*u)/g:0;m=et.clamp(m,0,1);const p=c+f*m,w=l+u*m,v=n-p,x=t-w,y=v*v+x*x;if(y<s){s=y;const M=i.rx+(r.rx-i.rx)*m,S=i.rz+(r.rz-i.rz)*m,b=Math.hypot(M,S)||1,z=M/b,T=S/b,L=v*z+x*T,k=Math.hypot(f,u);o={px:p,py:i.y+(r.y-i.y)*m,pz:w,nx:z,nz:T,off:L,halfW:i.halfW+(r.halfW-i.halfW)*m,s:i.s+k*m}}}return o}function Cs(n,t){const e=Ac(n,t);if(Math.abs(e.off)<=e.halfW+1e-4)return{x:n,z:t,y:e.py};if(Tc(n,t))return{x:n,z:t,y:Wt.y};const o=et.clamp(e.off,-e.halfW,e.halfW);return{x:e.px+e.nx*o,z:e.pz+e.nz*o,y:e.py}}function kc(n,t=0){const e=Pc;let s=(n%e+e)%e;const o=Ut.length;let a=0;for(let T=0;T<o;T++){const L=Ut[T],k=Ut[(T+1)%o],D=L.s,E=T===o-1?e:k.s;if(s>=D&&s<=E){a=T;break}}const i=Ut[a],r=Ut[(a+1)%o],c=i.s,l=a===o-1?e:r.s,h=l>c?(s-c)/(l-c):0,d=i.x+(r.x-i.x)*h,f=i.z+(r.z-i.z)*h,u=i.y+(r.y-i.y)*h,g=i.rx+(r.rx-i.rx)*h,m=i.rz+(r.rz-i.rz)*h,p=Math.hypot(g,m)||1,w=g/p,v=m/p,x=v,y=-w,M=Math.atan2(-x,-y),S=d+w*t,b=f+v*t,z=Math.abs(Math.hypot(S-Wt.x,b-Wt.z))<=Wt.walkRadius?Wt.y:u;return{x:S,y:u,z:b,groundY:z,yaw:M}}function Un(n){let t=n>>>0;return()=>{t|=0,t=t+1831565813|0;let e=Math.imul(t^t>>>15,1|t);return e=e+Math.imul(e^e>>>7,61|e)^e,((e^e>>>14)>>>0)/4294967296}}const Rc=[{root:[.018,.055,.028],mid:[.055,.16,.062],tip:[.12,.29,.1]},{root:[.028,.062,.026],mid:[.1,.2,.068],tip:[.2,.32,.11]},{root:[.048,.058,.024],mid:[.16,.19,.06],tip:[.34,.3,.11]}],Yn=[[[.58,.32,.86],[.72,.4,.8],[.46,.3,.88]],[[.88,.9,.86],[.82,.88,.9],[.94,.92,.84]],[[.88,.72,.24],[.92,.8,.3],[.84,.64,.2]]],Kn=[[[.58,.32,.86],[.72,.4,.8],[.46,.3,.88]],[[.9,.92,.88],[.84,.9,.92],[.96,.94,.86]],[[.9,.74,.25],[.94,.82,.32],[.86,.66,.2]],[[.92,.38,.5],[.96,.56,.64],[.84,.28,.42]],[[.95,.52,.22],[.98,.66,.3],[.88,.4,.16]],[[.36,.56,.92],[.5,.68,.96],[.28,.44,.82]]],Ec=`
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
varying float vPlantH;
varying float vPlantPhase;
varying float vPlantRand;
varying vec3 vPlantWorld;
`,Lc=`
float plantT = uv.x;
#ifdef USE_INSTANCING
  vec3 plantInst = instanceMatrix[3].xyz;
#else
  vec3 plantInst = vec3(0.0);
#endif
float plantRand = fract(sin(dot(plantInst.xz, vec2(12.9898, 78.233))) * 43758.5453);
float plantPhase = plantInst.x * 0.24 + plantInst.z * 0.21
                 + sin(plantInst.x * 0.07 + plantInst.z * 0.052) * 1.7
                 + uv.y * 6.2831853;
float gust = 0.72 + 0.28 * sin(uTime * 0.9 + plantPhase * 0.18);
float flutter = sin(uTime * 2.4 + plantPhase) * 0.72
              + sin(uTime * 5.3 + plantPhase * 2.3) * 0.28;
float bladeAmp = 0.8 + 0.4 * fract(uv.y * 7.31 + 0.17);
float wind = (flutter + 0.42) * gust * uWindStrength * plantT * plantT * bladeAmp;
transformed.x += uWindDir.x * wind;
transformed.z += uWindDir.y * wind;
vPlantH = plantT;
vPlantPhase = uv.y;
vPlantRand = plantRand;
vec4 plantWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  plantWorld = instanceMatrix * plantWorld;
#endif
vPlantWorld = (modelMatrix * plantWorld).xyz;
`,Dc=`
uniform vec3 uSunDirW;
uniform vec3 uSunColorK;
uniform vec3 uSeasonTint;
uniform float uFadeNear;
uniform float uFadeFar;
uniform float uSelfGlow;
uniform float uColorShift;
varying float vPlantH;
varying float vPlantPhase;
varying float vPlantRand;
varying vec3 vPlantWorld;
`,Ic=`
{
  float micro = 0.92 + 0.16 * fract(vPlantPhase * 13.7 + vPlantRand * 31.7);
  diffuseColor.rgb *= micro;
  float patchA = sin(vPlantWorld.x * 0.16 + sin(vPlantWorld.z * 0.11) * 2.1);
  float patchB = sin(vPlantWorld.z * 0.13 + sin(vPlantWorld.x * 0.07) * 1.7);
  float patchMix = patchA * patchB * 0.5 + 0.5;
  diffuseColor.rgb *= mix(0.62, 1.0, 0.35 + 0.65 * vPlantH);
  vec3 hueCool = vec3(0.90, 1.04, 0.98);
  vec3 hueWarm = vec3(1.12, 1.02, 0.72);
  /// 草/叶用冷暖偏移做层次；花海材质调低 uColorShift，保住紫/粉/蓝的花色
  diffuseColor.rgb *= mix(vec3(1.0), mix(hueCool, hueWarm, vPlantRand), uColorShift);
  diffuseColor.rgb *= mix(
    vec3(1.0),
    mix(vec3(0.90, 0.98, 1.02), vec3(1.10, 1.02, 0.82), patchMix),
    uColorShift
  );
  diffuseColor.rgb *= uSeasonTint;
}
`,Wc=`
{
  vec3 plantView = normalize(cameraPosition - vPlantWorld);
  float backlight = pow(clamp(dot(plantView, -normalize(uSunDirW)), 0.0, 1.0), 4.0);
  float thin = 0.30 + 0.70 * vPlantH;
  totalEmissiveRadiance += diffuseColor.rgb * uSunColorK * (backlight * thin);
  /// 花海 / 薰衣草专用：在黄昏的低角度太阳下补一点自发光，颜色才不会被阴影吃掉
  totalEmissiveRadiance += diffuseColor.rgb * uSelfGlow;
}
`,Fc=`
{
  float plantFade = 1.0 - smoothstep(uFadeNear, uFadeFar, distance(vPlantWorld, cameraPosition));
  if (plantFade < 0.02) discard;
  gl_FragColor = vec4(outgoingLight, diffuseColor.a * plantFade);
}
`;class _c{root=new pt;disposables=[];wind={dir:new vt(.86,.5).normalize(),strength:.075,time:0};season={tint:new B(1,1,1),keep:1,accentColor:new B,accentStart:1,accentAmount:0};sun={dir:new B(-.82,.26,-.5).normalize(),colorK:new B(.42,.25,.15)};uTime={value:0};uWindDir={value:new vt(.86,.5).normalize()};uWindStrength={value:.11};uSeasonTint={value:new B(.96,.95,.88)};uSunDirW={value:new B(-.82,.26,-.5).normalize()};uSunColorK={value:new B(.4,.24,.14)};uFadeNear={value:46};uFadeFar={value:64};constructor(){this.root.name="seaside-vegetation",this.buildTrees(),this.buildShrubsAndBougainvillea(),this.buildGroundCover()}track(t){return this.disposables.push(t),t}update(t){this.uTime.value=t,this.wind.time=t,this.wind.strength=.075*(.95+.28*Math.sin(t*.42));const e=.86+.3*Math.sin(t*.5+.6);this.uWindStrength.value=.11*e}dispose(){for(const t of this.disposables)t.dispose();this.root.clear()}buildTrees(){const t=[],e=(o,a,i,r,c,l,h,d=0)=>{const f=V(o)+a;t.push({species:i,variant:r,x:f,y:ge(f,o)-.08,z:o,scale:c,rotY:l,tint:h,blossom:d})},s=(o,a,i,r,c,l,h)=>{const d=V(o)+a;t.push({species:i,variant:r,x:d,y:zs(d,o)-.1,z:o,scale:c,rotY:l,tint:h})};e(10.5,17.5,"broadleaf",0,.66,.8,.42),e(-12.5,15.8,"broadleaf",2,.56,2.1,.62),e(-28,12,"birch",1,.62,1.3,.5),e(-33.5,13.2,"broadleaf",1,.64,4,.4),e(-46,10.2,"broadleaf",0,.52,3.1,.55),e(-51,16.5,"birch",0,.58,.4,.5),s(2,-19,"broadleaf",1,.52,1.9,.45),s(-16,-19.5,"broadleaf",0,.58,5.2,.55),s(-33,-18.5,"birch",2,.5,2.6,.5),s(-44,-20.5,"broadleaf",2,.5,.9,.4),e(13.5,31.2,"broadleaf",1,.62,1.4,.5),e(-5.5,32.4,"birch",0,.56,2.8,.45),e(-25.5,31,"broadleaf",0,.66,4.2,.58),e(-44.5,32.6,"broadleaf",2,.56,.6,.42),e(-8,20.8,"broadleaf",2,.58,2.2,.48),e(-29.5,21.2,"birch",2,.54,.9,.5),e(-46.5,20.6,"broadleaf",1,.52,3.6,.45),e(-4.2,16.6,"broadleaf",1,.62,2.4,.5),e(-10.4,10.8,"birch",2,.5,1.1,.46),e(-26.6,17,"broadleaf",0,.58,3.3,.54),e(-33.2,9.6,"birch",1,.48,5,.48),e(13.6,12.6,"broadleaf",2,.58,1.8,.46),e(14.8,20.2,"birch",0,.48,2.6,.44);{const o=[[ut.x-2.4,ut.z+7.9,"broadleaf",0,.76,.8,.46],[ut.x+5.6,ut.z+5.2,"birch",1,.58,2,.52],[ut.x-7.2,ut.z+4.6,"broadleaf",1,.5,4.1,.4]];for(const[i,r,c,l,h,d,f]of o){const u=Ts(i,r);u!==null&&t.push({species:c,variant:l,x:i,y:u-.08,z:r,scale:h,rotY:d,tint:f})}for(const[i,r,c,l]of[[.55,21,"broadleaf",.62],[1.05,23,"birch",.56],[1.55,24,"broadleaf",.68],[2.05,22,"broadleaf",.6],[2.6,20,"birch",.54]]){const h=ut.x+r*Math.cos(i),d=ut.z+r*Math.sin(i),f=Ts(h,d);f!==null&&t.push({species:c,variant:Math.floor(i*3)%3,x:h,y:f-.08,z:d,scale:l,rotY:i*2.3,tint:.46})}const a=[[ht.x+1.2,ht.z-4.8,"broadleaf",2,.62,1.1,.48],[ht.x-4.6,ht.z-3.2,"birch",0,.46,3.2,.5]];for(const[i,r,c,l,h,d,f]of a){const u=To(i,r);u!==null&&t.push({species:c,variant:l,x:i,y:u-.08,z:r,scale:h,rotY:d,tint:f})}}this.buildTreeGroup(t)}buildShrubsAndBougainvillea(){const t=[],e=Un(99282957),s=(c,l,h,d,f=0,u=0)=>{const g=V(c)+l,m=l<0?zs(g,c)-.06:ge(g,c)-.06;t.push({species:"broadleaf",variant:u,x:g,y:m,z:c,scale:h,rotY:e()*Math.PI*2,tint:d,blossom:f})};s(-6.5,5,.3,.5,2,2),s(-10,5.6,.36,.42,2,0),s(-13.5,5.2,.32,.55,2,2),s(-17.2,6.2,.28,.5,2,1),s(-20.5,5.4,.24,.46,2,0),s(-30,5.4,.2,.4,2,2);{const c=[[18.4,4.25,.24,.5,2],[15,4.05,.3,.46,0],[11.6,4.35,.26,.54,1],[8,4.1,.28,.48,2],[1.4,4.2,.26,.5,1],[-2,4.05,.3,.44,2],[-5.6,4.3,.27,.52,0],[-9,4.1,.3,.46,1],[-12.6,4.25,.25,.5,2],[-14.6,4.35,.22,.54,0],[-19.2,4.15,.28,.48,2],[-22.8,4.3,.25,.52,1],[-26.4,4.05,.3,.44,0],[-30,4.2,.26,.5,2],[-33.4,4.1,.28,.46,1],[-35.6,4.35,.22,.52,0],[-40.2,4.15,.27,.5,2],[-43.6,4.3,.24,.46,0],[-47,4.05,.3,.52,1],[-50,4.25,.24,.48,2]];for(const[h,d,f,u,g]of c){const m=V(h)+d;t.push({species:"broadleaf",variant:g,x:m,y:ge(m,h)-.16,z:h,scale:f,rotY:e()*Math.PI*2,tint:u,blossom:2})}const l=[[15.2,3.18,.15,.42],[8.2,3.22,.14,.46],[-2.2,3.16,.16,.42],[-9.2,3.2,.15,.44],[-22.9,3.18,.15,.46],[-30.1,3.22,.14,.42],[-43.8,3.18,.15,.46]];for(const[h,d,f,u]of l){const g=V(h)+d,m=j(h)+.82;t.push({species:"broadleaf",variant:Math.floor(e()*3),x:g,y:m,z:h,scale:f,rotY:e()*Math.PI*2,tint:u,blossom:2})}}const o=[16,12.5,-1.5,-3.5,-24,-26,-27.5,-36,-41,-45,-48];for(const c of o)s(c+(e()-.5)*1.2,5.2+e()*2.2,.1+e()*.06,.3+e()*.5,0,Math.floor(e()*3));for(let c=18;c>=-50;c-=3.6){const l=c+(e()-.5)*1.6;s(l,-(5.3+e()*2.4),.1+e()*.055,.28+e()*.5,0,Math.floor(e()*3))}for(let c=16;c>=-50;c-=6.2){const l=c+(e()-.5)*1.2,h=e()<.28?2:0;s(l,26+ze+.78+e()*.9,.07+e()*.045,.32+e()*.45,h,Math.floor(e()*3))}for(let c=15;c>=-49;c-=4.4){const l=c+(e()-.5)*1.4;s(l,22.5+e()*.8,.095+e()*.05,.3+e()*.4,0,Math.floor(e()*3))}const a=(c,l,h,d,f=0,u=0,g=!1)=>{!g&&l<16&&te.some(m=>Math.abs(c-(m+.55))<1.6)||s(c,l,h,d,f,u)},i=[[-2.4,8.8,.15,2],[8.4,9.4,.15,0],[-1.6,12.2,.18,0],[8,13,.17,2],[1.2,15.4,.16,0],[5.6,15.8,.15,2],[-3.2,10.6,.16,2],[-4,14,.19,0],[-6.4,9.4,.14,0],[-6.8,12.6,.2,2],[-8.6,16.2,.17,0],[-10.6,10.2,.16,2],[-11.4,13.4,.19,0],[-12.4,9,.14,0],[-12.8,15,.18,2],[-5.2,18.2,.16,0],[-9.2,18.8,.15,2],[-13.8,10,.15,0],[-22.2,11.8,.16,2],[-14.2,14.8,.17,0],[-21.8,16,.18,0],[-18.2,18.8,.16,2],[-23.4,10.4,.16,2],[-24.2,13.8,.18,0],[-26,9.2,.14,0],[-26.8,12.2,.2,2],[-28.6,15.8,.17,0],[-30.4,10.6,.15,0],[-31.4,13.6,.2,2],[-32.8,9.4,.14,0],[-33.2,16.2,.17,0],[-25.2,17.6,.16,0],[-29.8,18.2,.16,2],[-34.8,11.2,.15,0],[-43,12.4,.16,2],[-35,15.6,.17,0],[-42.8,16.4,.16,0],[-44.2,9.2,.16,2],[-45.8,12.4,.18,0],[-46.6,15.8,.17,0],[-47.6,10.2,.14,2],[-48.8,13.6,.18,0],[-49.6,17.2,.16,2],[-45,18.4,.15,0],[9.8,9.2,.15,0],[10.8,12.2,.19,2],[12,15.6,.17,0],[13.8,8.8,.13,0],[14.4,13.2,.18,2],[15.6,17.2,.16,0],[17.2,10.4,.15,0],[18.2,14,.18,2]];for(const[c,l,h,d]of i)a(c,l,h,.3+e()*.42,d,Math.floor(e()*3));for(let c=18;c>=-50;c-=4.7){const l=c+(e()-.5)*1.1,h=e()<.24?2:0;a(l,19.4+e()*2.5,.1+e()*.12,.3+e()*.42,h,Math.floor(e()*3),!0)}const r=(c,l,h,d,f,u)=>{const g=c==="top"?ut:ht,m=c==="top"?1:-1,p=g.x+h*Math.cos(l),w=g.z+m*h*Math.sin(l),v=(c==="top"?Ts(p,w):To(p,w))??0;t.push({species:"broadleaf",variant:Math.floor(e()*3),x:p,y:v-.06,z:w,scale:d,rotY:e()*Math.PI*2,tint:f,blossom:u})};for(let c=0;c<10;c++){const l=.3+c/9*(Math.PI-.6),h=5.6+c%3*1.5;r("top",l,h,.1+e()*.06,.32+e()*.4,e()<.25?2:0),r("bottom",l,h,.1+e()*.055,.32+e()*.4,e()<.3?2:0)}this.buildTreeGroup(t)}buildTreeGroup(t){const e=new Map;for(const u of t){const g=`${u.species}-${u.variant}`,m=e.get(g);m?m.push(u):e.set(g,[u])}const s={},o={},a={},i={},r=u=>{if(s[u])return;const g=this.track(xe(u));s[u]=g;const m=this.track(new O({vertexColors:!0,roughness:.9,metalness:0}));Ra(m,this.wind),o[u]=m;const p=this.track(new O({roughness:.84,metalness:0}));Ne(p,g,Ge[u],u,this.season,this.wind,this.sun),a[u]=p,i[u]=this.track(Ea(g,u,this.wind))},c=new Gt,l=new re,h=new B,d=new B,f=new B(0,1,0);for(const[u,g]of e){const m=g[0];r(m.species);const p=m.species==="birch"?ka(m.variant):Aa(m.variant),w=this.track(p.trunk),v=this.track(p.cards),x=g.length,y=new Float32Array(x),M=new Float32Array(x);g.forEach((z,T)=>{y[T]=z.tint,M[T]=z.blossom??0}),v.setAttribute("aFoliageTint",new Ke(y,1)),v.setAttribute("aBlossom",new Ke(M,1));const S=new ot(w,o[m.species],x),b=new ot(v,a[m.species],x);S.name=`seaside-trunk-${u}`,b.name=`seaside-crown-${u}`,g.forEach((z,T)=>{h.set(z.x,z.y,z.z),l.setFromAxisAngle(f,z.rotY),d.setScalar(z.scale),c.compose(h,l,d),S.setMatrixAt(T,c),b.setMatrixAt(T,c)}),S.instanceMatrix.needsUpdate=!0,b.instanceMatrix.needsUpdate=!0,S.castShadow=!0,S.receiveShadow=!0,b.castShadow=!0,b.customDepthMaterial=i[m.species],this.root.add(S,b)}}createGroundMaterial(t=0,e=1){const s=new O({vertexColors:!0,roughness:.88,metalness:0,side:lt,transparent:!0,depthWrite:!0});return s.onBeforeCompile=o=>{o.uniforms.uTime=this.uTime,o.uniforms.uWindDir=this.uWindDir,o.uniforms.uWindStrength=this.uWindStrength,o.uniforms.uSeasonTint=this.uSeasonTint,o.uniforms.uSunDirW=this.uSunDirW,o.uniforms.uSunColorK=this.uSunColorK,o.uniforms.uFadeNear=this.uFadeNear,o.uniforms.uFadeFar=this.uFadeFar,o.uniforms.uSelfGlow={value:t},o.uniforms.uColorShift={value:e},o.vertexShader=o.vertexShader.replace("#include <common>",`#include <common>
${Ec}`).replace("#include <begin_vertex>",`#include <begin_vertex>
${Lc}`),o.fragmentShader=o.fragmentShader.replace("#include <common>",`#include <common>
${Dc}`).replace("#include <color_fragment>",`#include <color_fragment>
${Ic}`).replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
${Wc}`).replace("#include <opaque_fragment>",Fc)},s.customProgramCacheKey=()=>"seaside-plant-standard",s}applyGrassPalette(t,e){const s=t.getAttribute("color"),o=t.getAttribute("uv"),a=s.array;for(let i=0;i<s.count;i++){const r=o.getX(i);let c;if(r<.5){const l=r/.5;c=[0,1,2].map(h=>e.root[h]+(e.mid[h]-e.root[h])*l)}else{const l=(r-.5)/.5;c=[0,1,2].map(h=>e.mid[h]+(e.tip[h]-e.mid[h])*l)}a[i*3]=c[0],a[i*3+1]=c[1],a[i*3+2]=c[2]}s.needsUpdate=!0}buildGroundCover(){const t=this.track(this.createGroundMaterial()),e=this.track(this.createGroundMaterial(.22,.15)),s=Un(27221),o=(u,g,m,p,w,v=!1,x=!1)=>{const y=[];let M=0;for(;y.length<u&&M++<u*12;){const S=J+1+s()*70,b=x?1:v||s()<.62?-1:1,z=g+s()*(m-g);if(b>0&&z<X+5.6&&te.some(k=>Math.abs(S-k)<1.5))continue;const T=V(S)+b*z,L=b<0?zs(T,S):ge(T,S);y.push({x:T,y:L+.02,z:S,rot:s()*Math.PI*2,scale:p+s()*(w-p)})}return y},a=(u,g,m,p,w)=>{const v=[];let x=0;for(;v.length<u&&x++<u*14;){const y=J+2+s()*67,M=g+s()*(m-g);if(M<16&&te.some(z=>Math.abs(y-(z+.55))<1.5))continue;const S=V(y)+M,b=ge(S,y);v.push({x:S,y:b+.02,z:y,rot:s()*Math.PI*2,scale:p+s()*(w-p)})}return v},i=(u,g)=>{const m=u-V(g);return Math.abs(g-3)<5.55&&Math.abs(m-11.5)<3.9||Math.abs(g+18)<4.4&&Math.abs(m-12.7)<3.3||Math.abs(g+39)<4.4&&Math.abs(m-13.9)<3.3},r=(u,g)=>g<17&&te.some(m=>Math.abs(u-(m+.55))<1.5),c=(u,g,m,p,w,v)=>{const x=[];let y=0;for(;x.length<u&&y++<u*25;){const M=-51+s()*70,S=g+s()*(m-g),b=V(M)+S;if(v&&!v(b,M,S))continue;const z=S<0?zs(b,M):ge(b,M);x.push({x:b,y:z+.02,z:M,rot:s()*Math.PI*2,scale:p+s()*(w-p)})}return x},l=(u,g,m)=>{for(let p=0;p<m;p++){const w=g.filter((y,M)=>M%m===p);if(w.length===0)continue;const v=this.track(Jt(ks(1)));this.applyGrassPalette(v,Rc[p]);const x=new ot(v,t,w.length);x.name=`seaside-cover-${u}-${p}`,this.fillInstances(x,w),x.receiveShadow=!0,x.frustumCulled=!1,this.root.add(x)}};l("grass-low",[...o(1500,X+.4,X+6.2,.3,.52,!0),...o(820,X+.66,X+3.8,.28,.5,!1,!0)],3),l("grass-mid",[...o(1e3,X+1.5,X+8.5,.55,.82,!0),...o(460,X+.8,X+4.2,.52,.78,!1,!0)],3),l("grass-tall",[...o(430,X+.55,X+2.6,.78,1.08,!0),...o(90,X+.66,X+1.9,.74,.98,!1,!0)],3);for(let u=0;u<3;u++){const g=[...o(16,X+.7,X+4.4,.72,1.02,!0),...o(12,X+.75,X+3.2,.68,.95,!1,!0),...a(12,8.6,19.6,.62,.92)],m=this.track(Jt(ie(Yn[u]))),p=new ot(m,e,g.length);p.name=`seaside-cover-flower-${u}`,this.fillInstances(p,g),p.receiveShadow=!0,p.frustumCulled=!1,this.root.add(p)}{const u=[...o(60,X+2.2,X+7.5,.72,1,!0),...o(30,X+1.2,X+3.6,.68,.95,!1,!0),...c(180,29.3,33,.78,1.12)],g=this.track(Jt(tr(1))),m=new ot(g,e,u.length);m.name="seaside-cover-lavender",this.fillInstances(m,u),m.castShadow=!0,m.receiveShadow=!0,m.frustumCulled=!1,this.root.add(m)}const h=(u,g,m,p,w,v)=>{const x=[],y=u==="top"?ut:ht,M=u==="top"?1:-1;for(let S=0;S<g;S++){const b=.14+s()*(Math.PI-.28),z=m+s()*(p-m),T=y.x+z*Math.cos(b),L=y.z+M*z*Math.sin(b),k=(u==="top"?Ts(T,L):To(T,L))??0;x.push({x:T,y:k+.02,z:L,rot:s()*Math.PI*2,scale:w+s()*(v-w)})}return x};l("loop-top-garden",h("top",440,1.5,9.2,.32,.62),3),l("loop-bottom-garden",h("bottom",380,1.5,9.2,.32,.62),3),l("loop-top-shoulder",h("top",520,16.5,26,.34,.66),3);const d=[...c(900,4.8,22.8,.8,1.2,(u,g,m)=>!i(u,g)&&!r(g,m)),...c(850,29.2,33,.85,1.25),...c(650,-16,-4.8,.85,1.25),...h("top",220,1.5,9.2,.8,1.15),...h("bottom",220,1.5,9.2,.8,1.15),...h("top",100,17,25,.8,1.15)],f=Kn.length;for(let u=0;u<f;u++){const g=d.filter((w,v)=>v%f===u);if(g.length===0)continue;const m=this.track(Jt(Ji(Kn[u],1))),p=new ot(m,e,g.length);p.name=`seaside-meadow-${u}`,p.receiveShadow=!0,p.frustumCulled=!1,this.fillInstances(p,g),this.root.add(p)}l("yard-lawn",a(1150,8.2,21.8,.26,.6),3),l("yard-tall",a(260,8.4,21.4,.55,.86),3);{const u=[];for(let g=0;g<380;g++){const m=-50+s()*67,p=26+ze+.5+s()*1.9,w=V(m)+p,v=ge(w,m);u.push({x:w,y:v+.02,z:m,rot:s()*Math.PI*2,scale:.3+s()*.22})}l("loop-lane-low",u,3)}for(let u=0;u<3;u++){const g=[...h("top",9,2,9,.7,.95),...h("bottom",9,2,9,.7,.95),...h("top",6,17.5,25,.7,.95)],m=this.track(Jt(ie(Yn[u]))),p=new ot(m,e,g.length);p.name=`seaside-cover-loop-flower-${u}`,this.fillInstances(p,g),p.receiveShadow=!0,p.frustumCulled=!1,this.root.add(p)}}fillInstances(t,e){const s=new Gt,o=new re,a=new B,i=new B,r=new B(0,1,0);e.forEach((l,h)=>{a.set(l.x,l.y,l.z),o.setFromAxisAngle(r,l.rot),i.setScalar(l.scale),s.compose(a,o,i),t.setMatrixAt(h,s)}),t.instanceMatrix.needsUpdate=!0;const c=t.geometry.boundingSphere;c&&(c.radius*=1.6)}}function $e(n){let t=n>>>0;return()=>{t|=0,t=t+1831565813|0;let e=Math.imul(t^t>>>15,1|t);return e=e+Math.imul(e^e>>>7,61|e)^e,((e^e>>>14)>>>0)/4294967296}}function he(n,t){const e=document.createElement("canvas");e.width=e.height=n;const s=e.getContext("2d");t(s,n);const o=new Kt(e);return o.colorSpace=_t,o.wrapS=o.wrapT=oe,o.anisotropy=4,o}function Gc(){return he(256,(n,t)=>{const e=$e(20928);n.fillStyle="#f2ede4",n.fillRect(0,0,t,t);for(let o=0;o<2800;o++){const a=e()*t,i=e()*t,r=e()>.5;n.fillStyle=r?`rgba(96,76,54,${.03+e()*.07})`:`rgba(255,252,244,${.05+e()*.09})`;const c=.8+e()*2.4;n.fillRect(a,i,c,c)}const s=n.createLinearGradient(0,t*.72,0,t);s.addColorStop(0,"rgba(74,56,38,0)"),s.addColorStop(1,"rgba(74,56,38,0.26)"),n.fillStyle=s,n.fillRect(0,0,t,t);for(let o=0;o<14;o++){const a=e()*t,i=1.5+e()*4,r=t*(.2+e()*.5),c=n.createLinearGradient(0,0,0,r);c.addColorStop(0,"rgba(88,68,48,0.16)"),c.addColorStop(1,"rgba(88,68,48,0)"),n.fillStyle=c,n.fillRect(a,0,i,r)}})}function Nc(){return he(256,(n,t)=>{const o=t/6,a=t/4;n.fillStyle="#3d2f27",n.fillRect(0,0,t,t);for(let i=0;i<4;i++){const r=i*a,c=i%2===0?0:o*.5;for(let l=-1;l<=6;l++){const h=l*o+c,d=n.createLinearGradient(h,0,h+o,0);d.addColorStop(0,"#5a463b"),d.addColorStop(.28,"#e9d9c6"),d.addColorStop(.52,"#d2bca8"),d.addColorStop(.82,"#9b8371"),d.addColorStop(1,"#4a3930"),n.fillStyle=d,n.fillRect(h+1.2,r+1,o-2.4,a-1.5),n.fillStyle="rgba(24,14,9,0.42)",n.beginPath(),n.ellipse(h+o/2,r+a-1,o*.48,a*.2,0,0,Math.PI*2),n.fill(),n.fillStyle="rgba(255,246,232,0.22)",n.fillRect(h+o*.3,r+a*.12,o*.1,a*.6)}}})}function Oc(){return he(256,(n,t)=>{const e=$e(22286);n.fillStyle="#4a3f35",n.fillRect(0,0,t,t);const s=5,o=t/s,a=(i,r,c,l)=>{const h=158+Math.floor(e()*74),d=h,f=Math.floor(h*.93),u=Math.floor(h*.84);n.fillStyle=`rgb(${d},${f},${u})`;const g=4,m=i+2,p=r+2,w=c-4,v=l-4;n.beginPath(),n.moveTo(m+g,p),n.lineTo(m+w-g,p),n.quadraticCurveTo(m+w,p,m+w,p+g),n.lineTo(m+w,p+v-g),n.quadraticCurveTo(m+w,p+v,m+w-g,p+v),n.lineTo(m+g,p+v),n.quadraticCurveTo(m,p+v,m,p+v-g),n.lineTo(m,p+g),n.quadraticCurveTo(m,p,m+g,p),n.closePath(),n.fill(),n.fillStyle="rgba(255,246,230,0.16)",n.fillRect(m+3,p+2,w-6,2.5),n.fillStyle="rgba(10,6,4,0.28)",n.fillRect(m+2,p+v-3.5,w-4,3.5);for(let x=0;x<10;x++)n.fillStyle=e()>.5?"rgba(40,30,22,0.16)":"rgba(255,250,236,0.12)",n.fillRect(m+e()*(w-4),p+e()*(v-4),1.5+e()*2,1.5+e()*2)};for(let i=0;i<s;i++){const r=i*o;let c=-e()*30;for(;c<t;){const l=36+e()*48;a(c,r,l,o),c+l>t&&a(c-t,r,l,o),c+=l}}})}function Hc(){return he(256,(n,t)=>{const e=$e(42490);n.fillStyle="#c8c2b8",n.fillRect(0,0,t,t);for(let s=0;s<26;s++){const o=e()*t,a=e()*t,i=14+e()*40,r=n.createRadialGradient(o,a,0,o,a,i),c=e()>.45;r.addColorStop(0,c?"rgba(70,62,54,0.16)":"rgba(255,250,240,0.14)"),r.addColorStop(1,"rgba(0,0,0,0)"),n.fillStyle=r,n.fillRect(o-i,a-i,i*2,i*2)}for(let s=0;s<4200;s++){const o=e()>.42;n.fillStyle=o?`rgba(52,46,40,${.08+e()*.16})`:`rgba(250,244,230,${.08+e()*.2})`;const a=.8+e()*2.2;n.fillRect(e()*t,e()*t,a,a)}n.strokeStyle="rgba(38,32,26,0.42)",n.lineWidth=1.3;for(let s=0;s<5;s++){let o=e()*t,a=e()*t;n.beginPath(),n.moveTo(o,a);for(let i=0;i<6;i++)o+=(e()-.5)*46,a+=10+e()*26,n.lineTo(o,a);n.stroke()}})}function Bc(){return he(256,(n,t)=>{const e=$e(20497);n.fillStyle="#cfcabd",n.fillRect(0,0,t,t);for(let s=0;s<60;s++){const o=e()*t,a=e()*t,i=10+e()*34,r=n.createRadialGradient(o,a,0,o,a,i),c=e();r.addColorStop(0,c<.4?"rgba(58,82,44,0.34)":c<.75?"rgba(86,66,44,0.30)":"rgba(240,232,206,0.24)"),r.addColorStop(1,"rgba(0,0,0,0)"),n.fillStyle=r,n.fillRect(o-i,a-i,i*2,i*2)}for(let s=0;s<900;s++)n.fillStyle=e()>.5?"rgba(40,34,24,0.3)":"rgba(236,230,208,0.3)",n.fillRect(e()*t,e()*t,1+e()*2.5,1+e()*2.5)})}function Uc(){return he(256,(n,t)=>{const e=$e(27221);n.fillStyle="#e2dfcd",n.fillRect(0,0,t,t);for(let s=0;s<72;s++){const o=e()*t,a=e()*t,i=12+e()*38,r=n.createRadialGradient(o,a,0,o,a,i),c=e();r.addColorStop(0,c<.45?"rgba(64,88,48,0.30)":c<.8?"rgba(46,66,38,0.26)":"rgba(245,236,190,0.22)"),r.addColorStop(1,"rgba(0,0,0,0)"),n.fillStyle=r,n.fillRect(o-i,a-i,i*2,i*2)}for(let s=0;s<1400;s++){const o=e()*t,a=e()*t,i=2+e()*4;n.strokeStyle=e()>.45?`rgba(42,62,32,${.16+e()*.2})`:`rgba(214,214,160,${.12+e()*.16})`,n.lineWidth=1,n.beginPath(),n.moveTo(o,a),n.lineTo(o+(e()-.5)*2.4,a-i),n.stroke()}})}function Yc(){return he(128,(n,t)=>{const e=$e(13);n.fillStyle="#d8c4a6",n.fillRect(0,0,t,t);const s=5,o=t/s;for(let a=0;a<s;a++){const i=a*o,r=.86+e()*.24;n.fillStyle=`rgba(${Math.floor(120*r)},${Math.floor(92*r)},${Math.floor(64*r)},0.34)`,n.fillRect(i,0,o,t),n.fillStyle="rgba(28,18,10,0.65)",n.fillRect(i,0,2,t),n.fillStyle="rgba(255,242,220,0.16)",n.fillRect(i+2,0,1.5,t);for(let c=0;c<9;c++){n.strokeStyle=`rgba(70,48,28,${.1+e()*.16})`,n.lineWidth=1;const l=i+4+e()*(o-8);n.beginPath(),n.moveTo(l,e()*t*.5),n.bezierCurveTo(l+(e()-.5)*6,t*.4,l+(e()-.5)*6,t*.7,l,t*(.6+e()*.4)),n.stroke()}}for(let a=0;a<4;a++)n.strokeStyle="rgba(60,38,20,0.35)",n.lineWidth=1.2,n.beginPath(),n.ellipse(e()*t,e()*t,3+e()*2,5+e()*3,0,0,Math.PI*2),n.stroke()})}function Kc(){return he(128,(n,t)=>{n.fillStyle="#efe4cf",n.fillRect(0,0,t,t),n.fillStyle="#bf4636";for(let o=0;o<t;o+=52)n.fillRect(o,0,26,t);const s=n.createLinearGradient(0,0,0,t);s.addColorStop(0,"rgba(255,248,232,0.20)"),s.addColorStop(.55,"rgba(0,0,0,0)"),s.addColorStop(1,"rgba(30,16,10,0.28)"),n.fillStyle=s,n.fillRect(0,0,t,t)})}function $c(){const n=Gc(),t=Nc(),e=Oc(),s=Hc(),o=Bc(),a=Uc(),i=Yc(),r=Kc();return{stucco:n,roofTile:t,stone:e,asphalt:s,soil:o,grass:a,wood:i,awning:r,all:[n,t,e,s,o,a,i,r]}}function $n(n,t=1,e=1){const s=n.length,o=new Float32Array(s*2*3),a=new Float32Array(s*2*2),i=[];let r=0;for(let l=0;l<s;l++){const h=n[l];if(o.set([h.lx,h.ly,h.lz,h.rx,h.ry,h.rz],l*6),l<s-1){const d=l*2;i.push(d,d+1,d+2,d+1,d+3,d+2)}if(a.set([0,r*e,t,r*e],l*4),l>0){const d=n[l-1],f=(d.lx+d.rx)/2-(h.lx+h.rx)/2,u=(d.ly+d.ry)/2-(h.ly+h.ry)/2,g=(d.lz+d.rz)/2-(h.lz+h.rz)/2;r+=Math.hypot(f,u,g)}}const c=new It;return c.setAttribute("position",new ft(o,3)),c.setAttribute("uv",new ft(a,2)),c.setIndex(i),c.computeVertexNormals(),c}function Vn(n="rgba(255,255,255,1)",t="rgba(255,255,255,0.35)"){const s=document.createElement("canvas");s.width=s.height=128;const o=s.getContext("2d"),a=o.createRadialGradient(128/2,128/2,0,128/2,128/2,128/2);a.addColorStop(0,n),a.addColorStop(.4,t),a.addColorStop(1,"rgba(255,255,255,0)"),o.fillStyle=a,o.fillRect(0,0,128,128);const i=new Kt(s);return i.colorSpace=_t,i}function _e(n){let t=n>>>0;return()=>{t|=0,t=t+1831565813|0;let e=Math.imul(t^t>>>15,1|t);return e=e+Math.imul(e^e>>>7,61|e)^e,((e^e>>>14)>>>0)/4294967296}}class Vc{constructor(t){this.camera=t;const e=this.scene;e.background=new Z(726052),e.fog=new Bo(2371658,60,320),this.glowTex=Vn(),this.textures.push(this.glowTex),this.stx=$c(),this.textures.push(...this.stx.all),this.skyMat=new Se({side:Oo,depthWrite:!1,uniforms:{uTime:{value:0}},vertexShader:`
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,fragmentShader:`
        uniform float uTime;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.05, 1.0);
          // 线性空间的黄昏：天顶深靛蓝 → 中段蓝紫 → 地平线珊瑚粉
          vec3 top = vec3(0.015, 0.030, 0.085);
          vec3 mid = vec3(0.055, 0.095, 0.200);
          vec3 hor = vec3(0.560, 0.230, 0.150);
          vec3 col = mix(hor, mid, smoothstep(0.0, 0.14, h));
          col = mix(col, top, smoothstep(0.10, 0.62, h));
          // 西边（-X）那一侧的地平线余晖更亮：太阳刚落到海那边
          float west = clamp(-d.x * 0.5 + 0.5, 0.0, 1.0);
          float band = pow(1.0 - clamp(abs(h) * 1.02, 0.0, 1.0), 9.0);
          col += vec3(0.62, 0.22, 0.10) * band * (0.35 + 0.65 * west);
          // 地平线上方一条薄薄的粉紫云带
          float cloud = sin(d.x * 9.0 + d.z * 4.0 + uTime * 0.01) * 0.5 + 0.5;
          col += vec3(0.28, 0.10, 0.10) * smoothstep(0.03, 0.10, h) * (1.0 - smoothstep(0.10, 0.22, h)) * cloud * 0.55;
          gl_FragColor = vec4(col, 1.0);
        }
      `});const s=new H(new Lt(520,32,16),this.skyMat);e.add(s),this.disposables.push(s.geometry,this.skyMat);{const l=_e(20903),h=520,d=new Float32Array(h*3);for(let g=0;g<h;g++){const m=l()*Math.PI*2,p=Math.asin(.08+l()*.9),w=480;d[g*3]=Math.cos(p)*Math.cos(m)*w,d[g*3+1]=Math.sin(p)*w,d[g*3+2]=Math.cos(p)*Math.sin(m)*w}const f=new It;f.setAttribute("position",new ft(d,3));const u=new Ao({color:13623551,size:1.5,sizeAttenuation:!1,transparent:!0,opacity:.75,depthWrite:!1,fog:!1});e.add(new ko(f,u)),this.disposables.push(f,u)}const o=new Jn(7177412,3483162,1.15);e.add(o);const a=new Co(16752752,1.35);a.position.set(-70,22,-50),a.castShadow=!0,a.shadow.mapSize.set(1024,1024),a.shadow.camera.left=-45,a.shadow.camera.right=45,a.shadow.camera.top=45,a.shadow.camera.bottom=-45,a.shadow.camera.near=1,a.shadow.camera.far=220,a.shadow.bias=-6e-4,e.add(a),e.add(a.target),a.target.position.set(0,0,-10);const i=new ni(2964838,.55);e.add(i),this.seaMat=new Se({uniforms:{uTime:{value:0}},vertexShader:`
        uniform float uTime;
        varying vec3 vW;

        // 与片元一致的波场（高度+梯度）：偏平缓的长涌浪，避免碎成密集条纹
        vec3 waveField(vec2 p, float t, float fine) {
          vec3 r = vec3(0.0);
          vec2 d; float k, ph; float a, warp;
          // 主涌浪
          d = normalize(vec2(0.92, 0.40)); k = 0.14; a = 0.60;
          ph = dot(p, d) * k - t * 0.78;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          // 斜交长涌
          d = normalize(vec2(0.34, -0.94)); k = 0.23; a = 0.32;
          ph = dot(p, d) * k - t * 0.62 + 2.1;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          // 域扭曲风浪
          d = normalize(vec2(1.0, 0.52)); k = 0.55; a = 0.11 * (0.22 + 0.78 * fine);
          warp = sin(dot(p, vec2(-0.30, 0.42)) * 0.72 + t * 0.24) * 1.35;
          ph = dot(p, d) * k - t * 1.12 + warp;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          // 中频起伏
          d = normalize(vec2(0.22, 1.0)); k = 1.25; a = 0.045 * fine;
          warp = sin(dot(p, vec2(0.55, 0.21)) * 1.05 - t * 0.42) * 1.2;
          ph = dot(p, d) * k - t * 1.72 + warp;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          return r;
        }

        float islandDist(vec2 p) {
          vec2 b = vec2(max(abs(p.x - 8.0) - 26.0, 0.0), max(abs(p.y + 14.0) - 42.0, 0.0));
          float d = length(b);
          d = min(d, length(p - vec2(13.0, 20.0)) - 27.0);
          d = min(d, length(p - vec2(11.7, -52.0)) - 23.0);
          return max(d, 0.0);
        }

        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          float dIsl = islandDist(w.xz);
          // 靠岸处把起伏收掉，避免波面插进沙滩/礁石
          float atten = smoothstep(9.0, 24.0, dIsl);
          vec3 wf = waveField(w.xz, uTime, 1.0);
          w.y += wf.x * atten;
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,fragmentShader:`
        uniform float uTime;
        varying vec3 vW;

        vec3 waveField(vec2 p, float t, float fine) {
          vec3 r = vec3(0.0);
          vec2 d; float k, ph; float a, warp;
          d = normalize(vec2(0.92, 0.40)); k = 0.14; a = 0.60;
          ph = dot(p, d) * k - t * 0.78;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          d = normalize(vec2(0.34, -0.94)); k = 0.23; a = 0.32;
          ph = dot(p, d) * k - t * 0.62 + 2.1;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          d = normalize(vec2(1.0, 0.52)); k = 0.55; a = 0.11 * (0.22 + 0.78 * fine);
          warp = sin(dot(p, vec2(-0.30, 0.42)) * 0.72 + t * 0.24) * 1.35;
          ph = dot(p, d) * k - t * 1.12 + warp;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          d = normalize(vec2(0.22, 1.0)); k = 1.25; a = 0.045 * fine;
          warp = sin(dot(p, vec2(0.55, 0.21)) * 1.05 - t * 0.42) * 1.2;
          ph = dot(p, d) * k - t * 1.72 + warp;
          r.x += a * sin(ph); r.yz += a * k * d * cos(ph);
          return r;
        }

        float islandDist(vec2 p) {
          vec2 b = vec2(max(abs(p.x - 8.0) - 26.0, 0.0), max(abs(p.y + 14.0) - 42.0, 0.0));
          float d = length(b);
          d = min(d, length(p - vec2(13.0, 20.0)) - 27.0);
          d = min(d, length(p - vec2(11.7, -52.0)) - 23.0);
          return max(d, 0.0);
        }

        void main() {
          float t = uTime;
          vec2 p = vW.xz;
          float dist = length(cameraPosition - vW);
          // 近处保留细碎反光，远处收成平缓的大涌浪
          float fineFade = 1.0 - smoothstep(45.0, 300.0, dist);

          // ---- 波场：高度 h 与水平梯度 grad ----
          vec3 wf = waveField(p, t, fineFade);
          float h = wf.x;
          vec2 grad = wf.yz;
          // 很轻的细波扰动法线，提供水面的流动细光，不要压过大涌浪的形体
          {
            vec2 d1 = normalize(vec2(0.74, 0.67));
            float ph1 = dot(p, d1) * 3.6 - t * 3.1 + sin(dot(p, vec2(-0.9, 0.7)) * 1.1 + t * 0.8) * 0.8;
            grad += d1 * 3.6 * 0.010 * fineFade * cos(ph1);
            vec2 d2 = normalize(vec2(-0.42, 0.91));
            float ph2 = dot(p, d2) * 5.4 - t * 4.2 + sin(dot(p, vec2(0.8, 1.1)) * 0.95 - t * 0.65) * 0.9;
            grad += d2 * 5.4 * 0.007 * fineFade * cos(ph2);
          }

          float nStr = 0.64 + 0.42 * fineFade;
          vec3 N = normalize(vec3(-grad.x * nStr, 1.0, -grad.y * nStr));
          vec3 V = normalize(cameraPosition - vW);
          float nv = clamp(dot(N, V), 0.0, 1.0);

          // ---- 环岛岸线距离（米）：岛外为正，岸边为 0 ----
          float dIsl = islandDist(p);
          float shoreDist = max(dIsl - 9.0, 0.0);
          float theta = atan(p.y + 13.0, p.x + 1.0);
          float shallow = 1.0 - smoothstep(6.0, 58.0, shoreDist);
          float veryShallow = 1.0 - smoothstep(0.0, 12.0, shoreDist);

          // ---- 海水本体色：外海沉稳靛蓝 → 中段蓝青 → 近岸柔和的青绿 ----
          vec3 deepC = vec3(0.0035, 0.017, 0.055);
          vec3 midC  = vec3(0.012, 0.052, 0.125);
          vec3 shalC = vec3(0.024, 0.102, 0.116);
          vec3 body = mix(deepC, midC, 0.28 + 0.52 * (1.0 - smoothstep(40.0, 320.0, shoreDist)));
          body = mix(body, shalC, shallow * (0.30 + 0.24 * veryShallow));
          // 波谷略暗、迎光波峰略亮
          body *= 0.88 + 0.20 * clamp(h * 0.42 + 0.5, 0.0, 1.0);

          // ---- 天空反射色（按反射仰角：地平线暖橙粉 → 高空深蓝紫）----
          vec3 R = reflect(-V, N);
          float ry = clamp(R.y, 0.0, 1.0);
          vec3 skyRef = mix(vec3(0.62, 0.29, 0.19), vec3(0.30, 0.15, 0.26), smoothstep(0.0, 0.13, ry));
          skyRef = mix(skyRef, vec3(0.075, 0.085, 0.20), smoothstep(0.11, 0.42, ry));
          skyRef = mix(skyRef, vec3(0.012, 0.028, 0.075), smoothstep(0.40, 0.88, ry));

          // 菲涅尔：掠射角强反射；贴岸俯视处压一档，让青绿本体色透出来
          float nearShoreCut = mix(0.55, 1.0, 1.0 - smoothstep(0.0, 24.0, shoreDist));
          float fres = (0.04 + 0.96 * pow(1.0 - nv, 5.0)) * 0.92 * nearShoreCut;
          vec3 col = mix(body, skyRef, clamp(fres, 0.0, 1.0));

          // 浪峰透光：迎光面泛一点青绿
          float crestLit = smoothstep(0.18, 0.72, h) * (0.3 + 0.7 * fineFade);
          col += vec3(0.045, 0.135, 0.115) * crestLit * 0.22;

          // ---- 落日反光：一条暖金色的碎光带，随时间粼粼闪动 ----
          vec3 sunDir = normalize(vec3(-0.82, 0.17, -0.52));
          float sd = max(dot(R, sunDir), 0.0);
          float sp1 = sin(p.x * 3.3 + p.y * 2.7 + t * 2.1) * sin(p.y * 2.2 - p.x * 1.3 - t * 1.6);
          float sp2 = sin(p.x * 6.7 - t * 2.6) * sin(p.y * 5.9 + t * 2.0);
          float sparkle = clamp(0.55 + 0.30 * sp1 + 0.15 * sp2, 0.0, 1.0);
          col += vec3(1.0, 0.66, 0.34) * pow(sd, 190.0) * 3.4 * mix(0.5, 1.0, fineFade) * sparkle;
          col += vec3(0.95, 0.47, 0.23) * pow(sd, 28.0) * 0.30 * sparkle;
          col += vec3(1.0, 0.76, 0.50) * pow(sd, 5.0) * 0.075;

          // ---- 浪尖白沫：只在较高波峰上零星拉丝，保持海面干净 ----
          float crest = smoothstep(0.56, 1.08, h);
          float streak = 0.25 + 0.75 * smoothstep(0.2, 0.9,
            sin(p.x * 0.36 + p.y * 1.45 + sin(p.y * 0.45 + t * 0.5) * 1.6) * 0.5 + 0.5);
          float caps = crest * streak * (0.25 + 0.75 * fineFade);
          col += vec3(0.62, 0.68, 0.73) * caps * 0.30;

          // ---- 环岛岸线：贴岸细白洗刷 + 两道向岸推进的柔和碎浪带 ----
          float angN = sin(theta * 9.0 + t * 0.28) * 0.5 + sin(theta * 19.0 - 1.1) * 0.5;
          float wash = 0.55 + 0.45 * sin(t * 1.15 + theta * 8.0 + sin(theta * 3.5) * 1.8);
          float edgeFoam = (1.0 - smoothstep(0.0, 1.9 + 0.8 * wash, shoreDist)) * (0.55 + 0.45 * wash);
          float bandA = smoothstep(0.78, 0.985, sin(shoreDist * 0.82 + t * 1.05 + angN * 1.5 + sin(theta * 4.5) * 0.6));
          float bandB = smoothstep(0.84, 0.995, sin(shoreDist * 0.58 + t * 0.82 + 2.3 + angN * 1.0));
          float washMask = 1.0 - smoothstep(2.0, 34.0, shoreDist);
          float breakers = (bandA * 0.46 + bandB * 0.32) * washMask;
          float porous = 0.4 + 0.6 * smoothstep(0.3, 0.82, sin(p.x * 1.55 + p.y * 1.95 + t * 0.9) * 0.5 + 0.5);
          float shoreFoam = clamp(edgeFoam * 0.95 + breakers * porous, 0.0, 0.9);
          col = mix(col, vec3(0.74, 0.80, 0.84), shoreFoam * 0.76);

          // ---- 远处海面融入黄昏雾气 ----
          float haze = smoothstep(220.0, 1300.0, dist);
          col = mix(col, vec3(0.36, 0.17, 0.15), haze * 0.62);

          gl_FragColor = vec4(col, 1.0);
        }
      `});const r=new H(new Nt(2600,2600,260,260),this.seaMat);r.rotation.x=-Math.PI/2,r.position.set(18,St,-22),r.frustumCulled=!1,e.add(r),this.disposables.push(r.geometry,this.seaMat),this.buildFarCoast(),this.buildMoon(),this.buildLighthouse(),this.buildGulls(),this.buildRoad(),this.buildLoopRoad(),this.buildGround(),this.buildLoopPaths(),this.buildLookout(),this.buildWallAndFence(),this.buildGateways(),this.buildGuardrail(),this.buildHouses(),this.veg=new _c,this.scene.add(this.veg.root),this.buildLamps(),this.buildProps();{const h=new Nt(.14,.075),d=new Vt({color:14831722,side:lt,transparent:!0,opacity:.95});this.petals=new ot(h,d,120),this.petals.frustumCulled=!1;const f=_e(45217);for(let u=0;u<120;u++)this.petalSeed.push({x:(f()-.5)*16,z:19-f()*69,y:.5+f()*8,vy:.25+f()*.45,sway:.4+f()*.8,rot:f()*Math.PI*2,speed:.4+f()*1.2});e.add(this.petals),this.disposables.push(h,d)}const c=Wa();this.gate=Ia(pc,{baseY:c.y,radius:1.7}),this.gate.group.position.x=c.x,this.gate.group.position.z=c.z,this.scene.add(this.gate.group),this.resetPose()}scene=new is;gate;disposables=[];textures=[];x=0;z=Ss;groundY=j(Ss);bobPhase=0;bobAmp=0;veg;petals;petalSeed=[];lighthouseBeam=null;lighthouseLampMat=null;lighthouseGlowMat=null;gulls=[];seaMat;skyMat;lampGlowMats=[];lampLights=[];glowTex;stx;resetPose(){this.z=Ss,this.x=V(Ss)+.55;const t=Cs(this.x,this.z);this.x=t.x,this.z=t.z,this.groundY=t.y,this.bobPhase=0,this.bobAmp=0,this.camera.yaw=.02,this.camera.pitch=-.07,this.applyCamera()}applyCamera(){this.camera.update(0);const t=this.groundY+1.65+Math.sin(this.bobPhase)*this.bobAmp;this.camera.setPosition(this.x,t,this.z)}update(t,e,s){const o=Math.min(Math.max(t,0),.05),a=s.consumeLookDelta();(a.x!==0||a.y!==0)&&this.camera.applyLook(a.x,a.y);const i=s.moveAxes();let r=0,c=0;if(i.x!==0||i.z!==0){const f=this.camera.forward,u=-f.z,g=f.x;r=f.x*-i.z+u*i.x,c=f.z*-i.z+g*i.x;const m=Math.hypot(r,c);m>1&&(r/=m,c/=m)}const l=r!==0||c!==0,h=s.sprintHeld()?5.2:3.1;if(l){const f=this.x+r*h*o,u=this.z+c*h*o,g=Cs(f,u);this.x=g.x,this.z=g.z,this.groundY=g.y,this.bobPhase+=o*(s.sprintHeld()?11:8),this.bobAmp=et.lerp(this.bobAmp,.035,.12)}else this.bobAmp=et.lerp(this.bobAmp,0,.15);if(this.applyCamera(),this.skyMat.uniforms.uTime.value=e,this.seaMat.uniforms.uTime.value=e,this.gate.update(e),this.veg.update(e),this.lighthouseBeam&&(this.lighthouseBeam.rotation.y=e*.32),this.lighthouseLampMat){const f=.75+.25*Math.sin(e*1.6);this.lighthouseLampMat.color.setRGB(1*f,.74*f,.38*f)}this.lighthouseGlowMat&&(this.lighthouseGlowMat.opacity=.5+.12*Math.sin(e*1.6));for(const f of this.gulls){const u=e*f.speed+f.phase;f.sprite.position.set(f.cx+Math.cos(u)*f.radius,f.height+Math.sin(e*.6+f.phase)*1.4,f.cz+Math.sin(u)*f.radius);const g=.35+.65*Math.abs(Math.sin(e*4.4+f.phase*3));f.sprite.scale.set(2.6,1.5*g,1)}for(let f=0;f<this.lampLights.length;f++){const u=.92+.08*Math.sin(e*(3.1+f*.7)+f*1.9);this.lampLights[f].intensity=this.lampLights[f].userData.base*u}for(let f=0;f<this.lampGlowMats.length;f++){const u=.92+.08*Math.sin(e*(3.1+f*.7)+f*1.9);this.lampGlowMats[f].opacity=.62*u}const d=new ue;for(let f=0;f<this.petalSeed.length;f++){const u=this.petalSeed[f],g=9.5,m=(e*u.vy+u.rot)%g,p=j(u.z)+g-m,w=V(u.z)+u.x+Math.sin(e*u.speed+u.sway*5)*.9;d.position.set(w,Math.max(p,j(u.z)+.04),u.z),d.rotation.set(e*u.speed+u.rot,u.rot,Math.sin(e*2+u.rot)*.8),d.updateMatrix(),this.petals.setMatrixAt(f,d.matrix)}this.petals.instanceMatrix.needsUpdate=!0}debugSetPose(t,e,s,o){const a=et.clamp(t,J+.5,it-.5),i=Cs(V(a)+e,a);this.x=i.x,this.z=i.z,this.groundY=i.y,this.camera.yaw=s,this.camera.pitch=o,this.bobAmp=0,this.applyCamera()}debugSetLoopPose(t,e,s,o=-.05){const a=kc(t,e),i=Cs(a.x,a.z);this.x=i.x,this.z=i.z,this.groundY=i.y,this.camera.yaw=s??a.yaw,this.camera.pitch=o,this.bobAmp=0,this.applyCamera()}get pose(){return{x:this.x,y:this.groundY+1.65,z:this.z,yaw:this.camera.yaw,pitch:this.camera.pitch}}dispose(){for(const t of this.disposables)t.dispose();for(const t of this.textures)t.dispose();this.gate.dispose(),this.veg.dispose(),this.scene.clear()}buildRoad(){{const t=new Q(.16,.02,1.9),e=new O({color:14070906,roughness:.9}),s=20,o=new ot(t,e,s),a=new ue;for(let i=0;i<s;i++){const r=18-i*3.6;a.position.set(V(r)-.9,j(r)+.04,r),a.rotation.y=Math.atan2(V(r-.5)-V(r+.5),-1),a.updateMatrix(),o.setMatrixAt(i,a.matrix)}this.scene.add(o),this.disposables.push(t,e)}{const t=new O({color:3814704,roughness:.62,metalness:.5}),e=new de(.46,20),s=new de(.4,16),o=new O({color:1709844,roughness:.9});this.disposables.push(t,o,e,s);for(const[r,c]of[[7.5,-1.3],[-22.5,1.1]]){const l=j(r+.5)-j(r-.5),h=V(r)+c,d=j(r)+.05,f=new H(e,t);f.rotation.x=-Math.PI/2-Math.atan(l),f.position.set(h,d,r),f.receiveShadow=!0;const u=new H(s,o);u.rotation.copy(f.rotation),u.position.set(h,d+.008,r),this.scene.add(f,u);for(const g of[0,Math.PI/2]){const m=new H(new Q(.72,.02,.06),t);m.position.set(h,d+.015,r),m.rotation.set(-Math.atan(l),g,0),this.scene.add(m)}}const a=new Q(.34,.03,.62),i=new Q(.3,.035,.045);for(const r of[12,-3,-20,-42]){const c=j(r+.5)-j(r-.5),l=V(r)+X-.36,h=j(r)+.035,d=new H(a,t);d.position.set(l,h,r),d.rotation.x=-Math.atan(c),this.scene.add(d);for(let f=0;f<4;f++){const u=new H(i,o);u.position.set(l,h+.008,r-.21+f*.14),u.rotation.x=-Math.atan(c),this.scene.add(u)}}}}buildLoopRoad(){const t=new O({color:11639680,map:this.stx.asphalt,roughness:.82,metalness:.05,side:lt}),e=new O({color:14201210,map:this.stx.stucco,roughness:.8,side:lt});this.disposables.push(t,e);const s=[];for(let i=it;i>J+1e-6;i-=1)s.push({x:V(i),y:j(i)+.02,z:i,nx:1,nz:0,hw:X});const o=64;for(let i=0;i<=o;i++){const r=Math.PI*(1-i/o),c=Ns("bottom",r,xt);s.push({x:c.x,y:c.y+.02,z:c.z,nx:-Math.cos(r),nz:Math.sin(r),hw:ve("bottom",r)})}for(let i=J+1;i<it-1e-6;i+=1)s.push({x:Oe(i),y:Xt(i)+.02,z:i,nx:-1,nz:0,hw:ze});for(let i=0;i<=o;i++){const r=Math.PI*i/o,c=Ns("top",r,xt);s.push({x:c.x,y:c.y+.02,z:c.z,nx:-Math.cos(r),nz:-Math.sin(r),hw:ve("top",r)})}const a=(i,r,c,l,h,d)=>{const f=s.length,u=new Float32Array(f*2*3),g=new Float32Array(f*2*2),m=[];let p=0;for(let x=0;x<f;x++){const y=s[x],M=i(y.hw),S=r(y.hw),b=y.x+y.nx*M,z=y.z+y.nz*M,T=y.x+y.nx*S,L=y.z+y.nz*S;if(u.set([b,y.y+c,z,T,y.y+c,L],x*6),x>0){const k=s[x-1];p+=Math.hypot(y.x-k.x,y.z-k.z)}if(g.set([0,p*d,h,p*d],x*4),x<f-1){const k=x*2;m.push(k,k+1,k+2,k+1,k+3,k+2)}}const w=new It;w.setAttribute("position",new ft(u,3)),w.setAttribute("uv",new ft(g,2)),w.setIndex(m),w.computeVertexNormals();const v=new H(w,l);v.receiveShadow=!0,this.scene.add(v)};a(i=>-i,i=>i,0,t,2.2,.3),a(i=>-(i+.15),i=>-(i-.28),.065,e,1,1.4),a(i=>i-.28,i=>i+.15,.065,e,1,1.4)}buildGround(){const i=Math.round(156)+1,r=Math.round(216/1)+1,c=(k,D)=>{const E=Math.max(Math.abs(k-8)-26,0),P=Math.max(Math.abs(D+14)-42,0);let R=Math.hypot(E,P);const F=Math.hypot(k-ut.x,D-ut.z)-27;F<R&&(R=F);const I=Math.hypot(k-ht.x,D-ht.z)-23;return I<R&&(R=I),Math.max(R,0)},l=(k,D)=>{if(D>it){const E=k-ut.x,P=D-ut.z,R=Math.hypot(E,P);return R<=sn?Bn("top",R,Math.atan2(P,E)):Pe(k,it)}if(D<J){const E=k-ht.x,P=ht.z-D,R=Math.hypot(E,P);return Bn("bottom",R,Math.atan2(P,E))}return Pe(k,D)},h=(k,D)=>{const E=l(k,D),P=c(k,D),R=1-et.smoothstep(P,0,16);return et.lerp(St-3.4,E,R)},d=new Float32Array(i*r*3),f=new Float32Array(i*r*3),u=new Float32Array(i*r*2),g=new Z(5663549),m=new Z(6584904),p=new Z(5005112),w=new Z(5392186),v=new Z(8022608),x=new Z,y=(k,D)=>{const E=Math.sin(k*12.9898+D*78.233)*43758.5453;return E-Math.floor(E)},M=(k,D)=>.5+.25*Math.sin(k*.23+D*.11)+.25*Math.sin(k*.07-D*.19+1.3);for(let k=0;k<r;k++){const D=-132+k*1,E=et.clamp(D,J,it),P=V(E);for(let R=0;R<i;R++){const F=-56+R*1,I=h(F,D),C=k*i+R;d.set([F,I,D],C*3),u.set([F/3.2,D/3.2],C*2);let A=!1,_=!1;if(D>it){const N=Math.atan2(D-ut.z,F-ut.x),U=Math.hypot(F-ut.x,D-ut.z),Y=ve("top",N);A=U>xt-Y-.25&&U<xt+Y+.5,_=U<=xt-Y-.25}else if(D<J){const N=Math.atan2(ht.z-D,F-ht.x),U=Math.hypot(F-ht.x,ht.z-D),Y=ve("bottom",N);A=U>xt-Y-.25&&U<xt+Y+.5,_=U<=xt-Y-.25}else F>P-3.9&&F<P+4.1&&(A=!0);A?x.copy(w):_?x.copy(m):F<P-3.9&&D>=J&&D<=it?x.copy(p):x.copy(g);const W=c(F,D);if(W>1||I<St+.65){const N=Math.max(et.smoothstep(W,2,13),1-et.smoothstep(I,St-.3,St+.65));x.lerp(v,et.clamp(N,0,1))}const G=.86+.2*M(F,D)+.08*(y(F,D)-.5);f.set([x.r*G,x.g*G,x.b*G],C*3)}}const S=new Uint32Array((i-1)*(r-1)*6);let b=0;for(let k=0;k<r-1;k++)for(let D=0;D<i-1;D++){const E=k*i+D,P=E+1,R=E+i,F=R+1;S[b++]=E,S[b++]=R,S[b++]=P,S[b++]=P,S[b++]=R,S[b++]=F}const z=new It;z.setAttribute("position",new ft(d,3)),z.setAttribute("color",new ft(f,3)),z.setAttribute("uv",new ft(u,2)),z.setIndex(new ft(S,1)),z.computeVertexNormals();const T=new O({color:16777215,map:this.stx.grass,vertexColors:!0,roughness:1}),L=new H(z,T);L.receiveShadow=!0,this.scene.add(L),this.disposables.push(z,T)}buildLoopPaths(){const t=new O({color:11837833,map:this.stx.stone,roughness:.95}),e=new O({color:14272942,roughness:.72});this.disposables.push(t,e);const s=ze,o=(f,u,g,m=!0)=>{if(g.length===0)return;const p=new ot(f,u,g.length);g.forEach((w,v)=>p.setMatrixAt(v,w)),p.instanceMatrix.needsUpdate=!0,p.castShadow=m,p.receiveShadow=!0,this.scene.add(p),this.disposables.push(f)},a=(f,u,g,m,p=0)=>{const w=new ue;return w.position.set(f,u,g),w.rotation.order="YXZ",w.rotation.set(p,m,0),w.updateMatrix(),w.matrix.clone()},i=new O({color:11837833,map:this.stx.stone,roughness:.95,side:lt}),r=new O({color:14272942,roughness:.72,side:lt});this.disposables.push(i,r);const c=(f,u,g,m,p)=>{if(f.length<2)return;const w=[],v=[];let x=0;for(let E=0;E<f.length;E++){const P=f[E],R=f[Math.max(0,E-1)],F=f[Math.min(f.length-1,E+1)];let I=F.x-R.x,C=F.z-R.z;const A=Math.hypot(I,C)||1;I/=A,C/=A;const _=-C,W=I;E>0&&(x+=Math.hypot(P.x-f[E-1].x,P.z-f[E-1].z)),v.push([_,W]),w.push([P.x-_*u,P.y+g,P.z-W*u,P.x+_*u,P.y+g,P.z+W*u,P.x+_*u,P.y+m,P.z+W*u,P.x-_*u,P.y+m,P.z-W*u])}const y=[],M=[],S=[],b=[],z=(E,P,R,F,I,C,A,_,W)=>{const G=y.length/3;y.push(...E,...P,...R,...F),M.push(...I,...C,...A,..._),S.push(...W,...W,...W,...W),b.push(G,G+1,G+2,G,G+2,G+3)},T=(E,P)=>[E[P*3],E[P*3+1],E[P*3+2]];let L=0;for(let E=0;E<w.length-1;E++){const P=w[E],R=w[E+1];L=E*.75;const F=L*.5,I=(L+.75)*.5,C=g*.85,A=m*.85,_=v[E],W=v[E+1];for(let G=0;G<2;G++){const N=(G+2)%4,U=G===0?-1:1,Y=[U*(_[0]+W[0])/2,0,U*(_[1]+W[1])/2],$=Math.hypot(Y[0],Y[2])||1;Y[0]/=$,Y[2]/=$,z(T(P,G),T(R,G),T(R,N),T(P,N),[F,C],[I,C],[I,A],[F,A],Y)}z(T(P,3),T(R,3),T(R,2),T(P,2),[F,0],[I,0],[I,u*1.2],[F,u*1.2],[0,1,0]),z(T(P,0),T(P,1),T(R,1),T(R,0),[F,0],[F,u*1.2],[I,u*1.2],[I,0],[0,-1,0])}for(const[E,P]of[[w[0],!0],[w[w.length-1],!1]]){const R=[T(E,0),T(E,1),T(E,2),T(E,3)];P||R.reverse(),z(R[0],R[1],R[2],R[3],[0,0],[u*2,0],[u*2,1],[0,1],[0,0,P?1:-1])}const k=new It;k.setAttribute("position",new wt(y,3)),k.setAttribute("uv",new wt(M,2)),k.setAttribute("normal",new wt(S,3)),k.setIndex(b);const D=new H(k,p);D.castShadow=!1,D.receiveShadow=!0,this.scene.add(D),this.disposables.push(k)};{const f=[],u=[];for(let g=it;g>=J-1e-6;g-=1){const m=Xt(g),p=Oe(g);f.push({x:p-s-.36,y:m,z:g}),u.push({x:p+s+.36,y:m,z:g})}c(f,.17,-.04,.74,i),c(f,.23,.735,.83,r),c(u,.13,-.02,.42,i),c(u,.18,.405,.48,r)}const l=[],h=[],d=[];for(let f=it;f>=J-1e-6;f-=9){const u=Oe(f)-s-.36,g=Xt(f);l.push(a(u,g+.42,f,0)),h.push(a(u,g+.94,f,0)),d.push(a(u,g+1.05,f,0))}for(let f=it;f>=J-1e-6;f-=it-J){const u=Oe(f)+s+.36,g=Xt(f);l.push(a(u,g+.36,f,0)),h.push(a(u,g+.78,f,0)),d.push(a(u,g+.9,f,0))}o(new Q(.5,.96,.5),t,l),o(new Q(.62,.1,.62),e,h),o(new Lt(.1,8,6),e,d);for(const f of["top","bottom"]){const u=f==="top"?1:-1,g=f==="top"?en:Ce,m=f==="top"?ut.x:ht.x,p=f==="top"?ut.z:ht.z;for(const w of[-1,1]){const v=[];f==="bottom"&&w===1?(v.push([.025,Math.PI/2-.145]),v.push([Math.PI/2+.145,Math.PI-.025])):v.push([.025,Math.PI-.025]);for(const[x,y]of v){const M=[],S=Math.max(8,Math.ceil((y-x)/Math.PI*84));for(let b=0;b<=S;b++){const z=x+(y-x)*b/S,T=xt+w*(ve(f,z)+.36);M.push({x:m+Math.cos(z)*T,y:g(z),z:p+u*Math.sin(z)*T})}c(M,.17,-.04,.74,i),c(M,.23,.735,.83,r)}}}}buildLookout(){const t=new O({color:11049606,map:this.stx.stone,roughness:.95}),e=new O({color:14272942,roughness:.72}),s=new O({color:13482910,map:this.stx.stucco,roughness:.9,side:lt}),o=new O({color:2369067,roughness:.5,metalness:.55}),a=new Vt({color:new Z(16760944).multiplyScalar(2.4)});this.disposables.push(t,e,s,o,a);const{x:i,y:r,z:c,radius:l}=Wt,h=new H(new de(l,30),s);h.rotation.x=-Math.PI/2,h.position.set(i,r,c),h.receiveShadow=!0,this.scene.add(h);const d=new H(new uo(l-.06,.1,6,30),e);d.rotation.x=Math.PI/2,d.position.set(i,r+.01,c),this.scene.add(d);{const b=xt+ve("bottom",Math.PI/2)-.25,z=20.6,T=.55,L=5,k=22,D=[],E=[],P=[];for(let I=0;I<=L;I++){const C=b+(z-b)*I/L;for(let A=0;A<=k;A++){const _=Math.PI/2-T+T*2*A/k,W=ht.x+Math.cos(_)*C,G=ht.z-Math.sin(_)*C;D.push(W,Ce(_)-.012,G),E.push(W/2.5,G/2.5)}}for(let I=0;I<L;I++)for(let C=0;C<k;C++){const A=I*(k+1)+C,_=A+1,W=A+k+1,G=W+1;P.push(A,_,W,_,G,W)}const R=new It;R.setAttribute("position",new wt(D,3)),R.setAttribute("uv",new wt(E,2)),R.setIndex(P),R.computeVertexNormals();const F=new H(R,s);F.receiveShadow=!0,this.scene.add(F),this.disposables.push(R)}const f=new H(new st(l+.08,l+.85,8.5,22),t);f.position.set(i,r-.12-4.25,c),f.castShadow=!0,f.receiveShadow=!0,this.scene.add(f);const u=l-.16,g=Wt.openingHalf,m=Math.ceil(Math.PI*2/.115),p=[],w=[],v=new ue;for(let b=0;b<m;b++){const z=-Math.PI+(b+.5)/m*Math.PI*2;if(Math.abs(z)<g)continue;const T=i+Math.sin(z)*u,L=c+Math.cos(z)*u,k=Math.cos(z),D=-Math.sin(z),E=Math.atan2(k,D);v.rotation.set(0,E,0),v.position.set(T,r+.38,L),v.updateMatrix(),p.push(v.matrix.clone()),v.position.set(T,r+.8,L),v.updateMatrix(),w.push(v.matrix.clone())}const x=new Q(.32,.76,1.05),y=new Q(.44,.09,1.09),M=new ot(x,t,p.length);p.forEach((b,z)=>M.setMatrixAt(z,b)),M.castShadow=!0,M.receiveShadow=!0;const S=new ot(y,e,w.length);w.forEach((b,z)=>S.setMatrixAt(z,b)),S.castShadow=!0,this.scene.add(M,S),this.disposables.push(x,y);for(const b of[-1,1]){const z=b*(g+.04),T=i+Math.sin(z)*u,L=c+Math.cos(z)*u,k=new H(new Q(.56,1.5,.56),t);k.position.set(T,r+.72,L),k.castShadow=!0,this.scene.add(k);const D=new H(new Q(.68,.1,.68),e);D.position.set(T,r+1.5,L),this.scene.add(D);const E=new H(new Lt(.11,8,6),e);E.position.set(T,r+1.62,L),this.scene.add(E);const P=new H(new Q(.16,.22,.16),a);P.position.set(T,r+1.76,L),this.scene.add(P);const R=new H(new qt(.18,.11,6),o);R.position.set(T,r+1.93,L),this.scene.add(R);const F=new Ht({map:this.glowTex,color:16757596,transparent:!0,opacity:.55,blending:Dt,depthWrite:!1}),I=new Bt(F);I.scale.setScalar(2),I.position.set(T,r+1.78,L),this.disposables.push(F),this.scene.add(I)}for(const b of[-1.05,1.05]){const z=i+Math.sin(b)*(l-.72),T=c+Math.cos(b)*(l-.72),L=new H(new st(.05,.07,1,8),o);L.position.set(z,r+.5,T),L.castShadow=!0,this.scene.add(L);const k=new H(new Lt(.12,8,6),a);k.position.set(z,r+1.06,T),this.scene.add(k);const D=new H(new qt(.16,.1,8),o);D.position.set(z,r+1.2,T),this.scene.add(D);const E=new Ht({map:this.glowTex,color:16757596,transparent:!0,opacity:.5,blending:Dt,depthWrite:!1}),P=new Bt(E);P.scale.setScalar(1.7),P.position.set(z,r+1.06,T),this.disposables.push(E),this.scene.add(P)}this.spawnBench(i+2.75,r,c-.15,Math.PI),this.spawnBench(i-2.75,r,c-.15,Math.PI)}buildWallAndFence(){const t=new O({color:11837833,map:this.stx.stone,roughness:.95}),e=new O({color:13680033,map:this.stx.stone,roughness:.9}),s=new O({color:14272942,roughness:.72}),o=new O({color:15260870,roughness:.55,metalness:.25}),a=new O({color:11886398,roughness:.82}),i=new O({vertexColors:!0,roughness:.86,side:lt});this.disposables.push(t,e,s,o,a,i);{const l=new O({color:10127475,map:this.stx.stone,roughness:1,side:lt}),h=te.slice().sort((u,g)=>g-u),d=[];let f=it;for(const u of h)d.push([f,u+qe]),f=u-qe;d.push([f,J]);for(const[u,g]of d){const m=[],p=[];for(let w=u;w>g;w-=2)p.push(w);p.push(g);for(const w of p){const v=V(w),x=j(w),y=v+X+.05;m.push({lx:y,ly:x-.3,lz:w,rx:y,ry:x+1.3,rz:w})}this.scene.add(new H($n(m,.9,.36),l))}this.disposables.push(l)}const r=(l,h=0)=>te.some(d=>Math.abs(l-d)<qe-h);{const l=new O({color:11837833,map:this.stx.stone,roughness:.95,side:lt}),h=new O({color:14272942,roughness:.72,side:lt});this.disposables.push(l,h);const d=(m,p,w,v,x,y)=>{const M=Math.max(2,Math.ceil((m-p)/.75)),S=[];for(let P=0;P<=M;P++){const R=et.lerp(m,p,P/M),F=V(R)+X+.36,I=j(R);S.push([F-w,I+v,R,F+w,I+v,R,F+w,I+x,R,F-w,I+x,R])}const b=[],z=[],T=[],L=[],k=(P,R,F,I,C,A,_,W,G)=>{const N=b.length/3;b.push(...P,...R,...F,...I),z.push(...C,...A,..._,...W),T.push(...G,...G,...G,...G),L.push(N,N+1,N+2,N,N+2,N+3)};for(let P=0;P<M;P++){const R=S[P],F=S[P+1],I=(W,G)=>[W[G*3],W[G*3+1],W[G*3+2]],C=R[2],A=F[2],_=[[0,3,-1],[1,2,1]];for(const[W,G,N]of _){const U=I(R,W),Y=I(R,G),$=I(F,G),nt=I(F,W),rt=[C*.5,U[1]*.85],yt=[C*.5,Y[1]*.85],mt=[A*.5,$[1]*.85],zt=[A*.5,nt[1]*.85];N<0?k(U,Y,$,nt,rt,yt,mt,zt,[N,0,0]):k(U,nt,$,Y,rt,zt,mt,yt,[N,0,0])}{const W=I(R,3)[0],G=I(R,2)[0];k(I(R,3),I(F,3),I(F,2),I(R,2),[C*.5,W*1.1],[A*.5,W*1.1],[A*.5,G*1.1],[C*.5,G*1.1],[0,1,0])}k(I(R,0),I(R,1),I(F,1),I(F,0),[C*.5,0],[C*.5,.8],[A*.5,.8],[A*.5,0],[0,-1,0])}for(const[P,R]of[[S[0],!0],[S[S.length-1],!1]]){const F=C=>[P[C*3],P[C*3+1],P[C*3+2]],I=R?[F(0),F(1),F(2),F(3)]:[F(3),F(2),F(1),F(0)];k(I[0],I[1],I[2],I[3],[0,0],[.8,0],[.8,1],[0,1],[0,0,R?1:-1])}const D=new It;D.setAttribute("position",new wt(b,3)),D.setAttribute("uv",new wt(z,2)),D.setAttribute("normal",new wt(T,3)),D.setIndex(L);const E=new H(D,y);E.castShadow=!0,E.receiveShadow=!0,this.scene.add(E),this.disposables.push(D)},f=te.slice().sort((m,p)=>p-m),u=[];let g=it;for(const m of f)u.push([g,m+qe]),g=m-qe;u.push([g,J]);for(const[m,p]of u)d(m,p,.42,-.32,1.17,l),d(m,p,.49,1.12,1.25,h)}const c=[];for(let l=24;l>=J;l-=6){if(l>it||l<J||te.some(f=>Math.abs(l-f)<1.9))continue;const h=V(l),d=j(l);c.push({x:h+X+.42,y:d+.85,z:l,ground:d})}{const l=new Q(.72,1.7,.72),h=new ot(l,e,c.length),d=new Q(.88,.12,.88),f=new ot(d,s,c.length),u=new Q(.74,.1,.74),g=new ot(u,s,c.length),m=new Q(.86,.24,.86),p=new ot(m,s,c.length),w=new Lt(.11,8,6),v=new ot(w,s,c.length),x=new ue;c.forEach((y,M)=>{x.position.set(y.x,y.y,y.z),x.rotation.set(0,0,0),x.updateMatrix(),h.setMatrixAt(M,x.matrix),x.position.set(y.x,y.y+.9,y.z),x.updateMatrix(),f.setMatrixAt(M,x.matrix),x.position.set(y.x,y.y+1,y.z),x.updateMatrix(),g.setMatrixAt(M,x.matrix),x.position.set(y.x,y.ground+.1,y.z),x.updateMatrix(),p.setMatrixAt(M,x.matrix),x.position.set(y.x,y.y+1.14,y.z),x.updateMatrix(),v.setMatrixAt(M,x.matrix)}),h.castShadow=!0,this.scene.add(h,f,g,p,v),this.disposables.push(l,d,u,m,w)}{const h=[[[.58,.32,.86],[.72,.4,.8],[.46,.3,.88]],[[.88,.72,.24],[.92,.8,.3],[.84,.64,.2]],[[.86,.24,.32],[.92,.4,.38],[.8,.2,.28]]].map(p=>Jt(ie(p)));this.disposables.push(...h);const d=new st(.2,.13,.28,10),f=new st(.22,.21,.06,10),u=new O({color:1972758,roughness:.6,metalness:.3}),g=new Vt({color:new Z(16760944).multiplyScalar(2.2)});this.disposables.push(d,f,u,g);const m=_e(37031);c.forEach((p,w)=>{const v=p.y+1.14;if(w%2===0){const x=new H(d,a);x.position.set(p.x,v+.18,p.z),x.castShadow=!0;const y=new H(f,a);y.position.set(p.x,v+.31,p.z);const M=new H(h[w%h.length],i);M.scale.setScalar(.34+m()*.05),M.position.set(p.x,v+.3,p.z),M.rotation.y=m()*Math.PI*2,this.scene.add(x,y,M)}else{const x=new H(new Q(.16,.1,.16),u);x.position.set(p.x,v+.05,p.z);const y=new H(new Q(.17,.24,.17),g);y.position.set(p.x,v+.24,p.z);const M=new H(new qt(.19,.12,6),u);M.position.set(p.x,v+.42,p.z);const S=new Ht({map:this.glowTex,color:16757596,transparent:!0,opacity:.5,blending:Dt,depthWrite:!1}),b=new Bt(S);b.scale.setScalar(1.9),b.position.set(p.x,v+.26,p.z),this.disposables.push(S),this.scene.add(x,y,M,b)}})}{const l=[],h=[],d=new ue;for(let p=24;p>J+1e-6;p-=3){if(p-1.5>it-2.1||r(p-1.5,.01))continue;const w=V(p-1.5),v=j(p-1.5)+1.22,x=V(p-2.5)-V(p-.5),y=Math.atan2(x,2);for(let S=0;S<5;S++){const b=p-.25-S*.62;d.position.set(V(b)+X+.42,j(b)+1.62,b),d.rotation.set(0,y,0),d.updateMatrix(),l.push(d.matrix.clone())}d.position.set(w+X+.42,v+.5,p-1.5),d.rotation.order="YXZ";const M=-Math.atan((j(p-.5)-j(p-2.5))/2);d.rotation.set(M,y,0),d.updateMatrix(),h.push(d.matrix.clone())}const f=new Q(.05,.78,.05),u=new ot(f,o,l.length);l.forEach((p,w)=>u.setMatrixAt(w,p));const g=new Q(.06,.06,3.05),m=new ot(g,o,h.length);h.forEach((p,w)=>m.setMatrixAt(w,p)),this.scene.add(u,m),this.disposables.push(f,g)}}buildGateways(){const t=new O({color:11837833,map:this.stx.stone,roughness:.95}),e=new O({color:13680033,map:this.stx.stone,roughness:.9}),s=new O({color:14272942,roughness:.72}),o=new O({color:13482910,map:this.stx.stucco,roughness:.93}),a=new O({color:8219221,map:this.stx.stone,roughness:.95}),i=new O({color:2303274,roughness:.5,metalness:.55}),r=new Vt({color:new Z(16760944).multiplyScalar(2.2)}),c=new O({color:3495498,roughness:.6,metalness:.3}),l=new O({color:11680300,roughness:.6});this.disposables.push(t,e,s,o,a,i,r,c,l);const h=[{z:3,w:9.5,d:6.2},{z:-18,w:7.2,d:5},{z:-39,w:7.2,d:5}],d=(f,u,g,m,p,w,v,x=0,y=0)=>{const M=new H(new Q(f,u,g),m);return M.position.set(p,w,v),M.rotation.set(y,x,0),M.castShadow=!0,M.receiveShadow=!0,this.scene.add(M),M};te.forEach((f,u)=>{const g=V(f),m=j(f),p=m+1.15,w=g+X+.42,v=2,x=g+X-.5,y=6,M=1.15/y,S=.34;for(let b=0;b<y;b++){const z=(b+1)*M;d(S+.05,z,v,t,x+b*S+S/2,m+z/2,f)}d(.55,.5,v,t,x+y*S+.27,p-.25,f);for(const b of[-1,1]){const z=f+b*(v/2+.12);d(y*S+1,1.34,.24,t,x+(y*S+.55)/2-.05,m+.67,z),d(y*S+1.08,.09,.32,s,x+(y*S+.55)/2-.05,m+1.38,z)}for(const b of[-1,1]){const z=f+b*1.3;d(.56,2.3,.56,e,w,m+.95,z),d(.7,.22,.7,s,w,m+.1,z),d(.72,.12,.72,s,w,m+2.12,z),d(.62,.08,.62,s,w,m+2.22,z);const T=new H(new Lt(.11,8,6),s);T.position.set(w,m+2.36,z),this.scene.add(T);const L=new H(new Q(.18,.1,.18),i);L.position.set(w,m+2.44,z);const k=new H(new Q(.19,.26,.19),r);k.position.set(w,m+2.64,z);const D=new H(new qt(.21,.13,6),i);D.position.set(w,m+2.83,z);const E=new Ht({map:this.glowTex,color:16757596,transparent:!0,opacity:.52,blending:Dt,depthWrite:!1}),P=new Bt(E);P.scale.setScalar(2.1),P.position.set(w,m+2.66,z),this.disposables.push(E),this.scene.add(L,k,D,P)}{const b=f+1.3,z=w-.5;d(.2,.32,.38,c,z,m+1.15,b),d(.04,.15,.05,l,z-.12,m+1.23,b+.12),d(.02,.035,.26,i,z-.105,m+1.23,b)}{const b=h[u],z=V(b.z)+11.5+u*1.2,T=b.z+b.w*.22,L=x+y*S+.5,k=z-b.d/2-.85,D=Math.max(.5,k-L),E=(L+k)/2,P=(f+T)/2,R=p+.03;d(D,.08,1.9,o,E,R,P);for(const I of[-1,1])d(D,.1,.12,a,E,R+.01,P+I*.98);const F=Math.floor(D/1.1);for(let I=1;I<=F;I++)d(.04,.015,1.88,a,L+D*I/(F+1),R+.045,P)}})}buildGuardrail(){const t=new O({color:9080726,roughness:.45,metalness:.65});this.disposables.push(t);const e=(r,c)=>{const l=[];for(let d=it;d>=J-1e-6;d-=2){const f=V(d)-X-.28,u=j(d)+r;l.push({lx:f,ly:u+c,lz:d,rx:f+.09,ry:u,rz:d})}const h=new H($n(l),t);h.castShadow=!0,this.scene.add(h)};e(.68,.16),e(.42,.05);const s=[];for(let r=it;r>=J-1e-6;r-=2.6)s.push(r);const o=new Q(.09,.82,.09),a=new ot(o,t,s.length),i=new ue;s.forEach((r,c)=>{i.position.set(V(r)-X-.3,j(r)+.41,r),i.updateMatrix(),a.setMatrixAt(c,i.matrix)}),a.castShadow=!0,this.scene.add(a),this.disposables.push(o)}buildHouses(){const t=_e(18961),e=[14864294,14469024,13810063],s=[11027754,10108710,11554864];for(let o=0;o<3;o++){const a=3-o*21,i=V(a)+11.5+o*1.2,r=j(a)+1.15,c=this.buildHouse({w:o===0?9.5:7.2,h:o===0?6.4:4.2,d:o===0?6.2:5,wall:e[o],roof:s[o],seed:256+o*7,balcony:o===0,chimney:o===0||o===1,shutters:o!==2,shutterColor:o===0?3957332:8017206,awning:o===1,pergola:o===2},t);c.position.set(i,r,a),c.rotation.y=-Math.PI/2,this.scene.add(c)}}buildHouse(t,e){const s=new pt,o=new O({color:t.wall,map:this.stx.stucco,roughness:.92}),a=new O({color:t.roof,map:this.stx.roofTile,roughness:.86}),i=new O({color:15919832,roughness:.7}),r=new O({color:11049606,map:this.stx.stone,roughness:.95}),c=new O({color:2300692,roughness:.9}),l=new O({color:4862488,emissive:16756821,emissiveIntensity:1.9,roughness:.6}),h=new O({color:9069112,emissive:16761466,emissiveIntensity:.55,roughness:.9}),d=new O({color:9067060,map:this.stx.wood,roughness:.82}),f=new O({color:5913122,map:this.stx.wood,roughness:.85}),u=new O({color:t.shutterColor??3957332,map:this.stx.wood,roughness:.85}),g=new O({color:2303274,roughness:.5,metalness:.55}),m=new O({color:14201434,roughness:.35,metalness:.85}),p=new O({color:5208634,roughness:.9}),w=new O({color:11819066,roughness:.85}),v=new O({vertexColors:!0,roughness:.86,side:lt}),x=new O({map:this.stx.awning,roughness:.8,side:lt});this.disposables.push(o,a,i,r,c,l,h,d,f,u,g,m,p,w,v,x);const y=(C,A,_,W,G,N,U,Y,$=0,nt=0,rt=0,yt=!0)=>{const mt=new H(new Q(A,_,W),G);return mt.position.set(N,U,Y),mt.rotation.set($,nt,rt),mt.castShadow=yt,mt.receiveShadow=!0,C.add(mt),mt};y(s,t.w+.26,.55,t.d+.26,r,0,.275,0);const M=y(s,t.w,t.h-.5,t.d,o,0,.5+(t.h-.5)/2,0);M.receiveShadow=!0;const S=t.h>5?2:1,b=t.h*.52;S===2&&y(s,t.w+.14,.14,t.d+.14,i,0,b,0);for(const C of[1,-1])for(const A of[1,-1])y(s,.3,t.h,.3,i,C*(t.w/2-.02),t.h/2,A*(t.d/2-.02));y(s,t.w+.36,.16,t.d+.36,i,0,t.h-.02,0),y(s,t.w+.56,.09,t.d+.56,i,0,t.h+.09,0);const z=t.h*.34,T=.58,L=new qt(1,1,4);L.rotateY(Math.PI/4),L.scale((t.w/2+T)*Math.SQRT2,z,(t.d/2+T)*Math.SQRT2);{const C=L.getAttribute("uv");for(let A=0;A<C.count;A++)C.setXY(A,C.getX(A)*3,C.getY(A)*2);C.needsUpdate=!0,L.computeVertexNormals()}const k=new H(L,a);k.position.y=t.h+z/2-.02,k.castShadow=!0,k.receiveShadow=!0,s.add(k);{const C=new H(new st(.07,.11,.42,8),w);C.position.y=t.h+z+.16;const A=new H(new Lt(.13,8,6),w);A.position.y=t.h+z+.42,s.add(C,A)}const D=(C,A,_,W,G)=>{const N=new pt;if(y(N,C+.22,A+.22,.14,i,0,0,.02),y(N,C,A,.06,_?l:c,0,0,.1,0,0,0,!1),y(N,.055,A,.05,i,0,0,.135,0,0,0,!1),y(N,C,.055,.05,i,0,A*.14,.135,0,0,0,!1),y(N,C+.36,.1,.28,i,0,-A/2-.17,.12),_&&y(N,C-.08,A*.34,.02,h,0,-A/2+A*.17,.116,0,0,0,!1),W)for(const U of[-1,1]){y(N,.4,A+.06,.07,u,U*(C/2+.34),0,.04);for(const Y of[-A*.28,0,A*.28])y(N,.3,.035,.02,f,U*(C/2+.34),Y,.085,0,0,0,!1)}return G&&(y(N,C+.12,.16,.24,f,0,-A/2-.3,.2),y(N,C-.02,.14,.2,p,0,-A/2-.19,.2,0,0,0,!1)),N},E=t.d/2,P=Math.max(2,Math.round(t.w/3.2)),R=t.w*.22,F=.96,I=1.25;for(let C=0;C<S;C++){const A=S===1?1.62:C===0?1.5:b+1.45,_=Math.max(2,Math.round(t.w/3.6));for(let W=0;W<_;W++){const G=-t.w/2+t.w/(_+1)*(W+1),N=e()>.55,U=D(.9,1.2,N,!!t.shutters,!1);U.rotation.y=Math.PI,U.position.set(G,A,-E),s.add(U)}}for(let C=0;C<S;C++){const A=S===1?1.62:C===0?1.5:b+1.45;for(let _=0;_<P;_++){const W=-t.w/2+t.w/(P+1)*(_+1);if(C===0&&Math.abs(W-R)<1.35||C===1&&t.balcony&&_===Math.floor(P/2))continue;const G=e()>.42,N=D(F,I,G,!!t.shutters,C===0&&e()>.35);N.position.set(W,A,E),s.add(N)}}if(t.balcony){const C=-t.w/2+t.w/(P+1)*(Math.floor(P/2)+1),A=b+1.32;y(s,1.5,2.25,.14,i,C,A,E+.02),y(s,1.2,2,.06,l,C,A,E+.1,0,0,0,!1),y(s,.06,2,.05,i,C,A,E+.135,0,0,0,!1),y(s,1.2,.06,.05,i,C,A+.25,E+.135,0,0,0,!1),y(s,1.12,.62,.02,h,C,A-.62,E+.118,0,0,0,!1)}for(const C of[1,-1])for(let A=0;A<S;A++){const _=S===1?1.62:A===0?1.5:b+1.45;for(const W of[-.22,.22]){const G=e()>.5,N=D(.9,1.2,G,!1,!1);N.rotation.y=C*Math.PI/2,N.position.set(C*(t.w/2),_,W*t.d),s.add(N)}}{const A=new pt;A.position.set(R,.55,E),s.add(A),y(A,1.5,2.42,.16,r,0,1.21,.02);const _=new H(new ai(.5,.74,18,1,0,Math.PI),r);_.position.set(0,1.94,.106),A.add(_),y(A,1,1.94,.1,d,0,.97,.14);const W=new H(new de(.5,18,0,Math.PI),d);W.position.set(0,1.94,.192),A.add(W);const G=new H(new de(.34,14,0,Math.PI),l);G.position.set(0,1.94,.2),A.add(G),y(A,.05,.34,.03,i,0,2.1,.21,0,0,0,!1);const N=new H(new Lt(.05,8,6),m);N.position.set(.36,1.02,.2),A.add(N),y(A,.82,.05,.03,g,0,1.55,.195,0,0,0,!1),y(A,.82,.05,.03,g,0,.42,.195,0,0,0,!1),y(A,.05,.05,.36,g,-.95,2.18,.14),y(A,.2,.05,.2,g,-.95,2.06,.32),y(A,.15,.24,.15,c,-.95,1.92,.32),y(A,.1,.18,.1,l,-.95,1.92,.33,0,0,0,!1);const U=new H(new qt(.15,.11,4),g);U.position.set(-.95,2.07,.32),U.rotation.y=Math.PI/4,A.add(U);const Y=new Ht({map:this.glowTex,color:16757596,transparent:!0,opacity:.55,blending:Dt,depthWrite:!1}),$=new Bt(Y);$.scale.setScalar(1.7),$.position.set(-.95,1.92,.4),A.add($),this.disposables.push(Y),y(s,1.55,.36,.62,r,R,.3,E+.42),y(s,1.85,.16,.95,r,R,.08,E+.56)}if(t.balcony){const C=b,A=1.55,_=E+A/2;y(s,t.w*.86,.18,A,i,0,C,_);for(const Y of[-t.w*.3,0,t.w*.3])y(s,.16,.34,.5,i,Y,C-.24,E+.22);y(s,t.w*.88,.1,.1,i,0,C-.08,E+A);const W=E+A-.08,G=C+1.02;y(s,t.w*.84,.09,.14,i,0,G,W),y(s,t.w*.84,.06,.1,i,0,C+.14,W,0,0,0,!1);const N=13;for(let Y=0;Y<N;Y++){const $=-t.w*.4+t.w*.8*Y/(N-1),nt=new H(new st(.045,.065,.82,6),i);if(nt.position.set($,C+.55,W),s.add(nt),Y>0&&Y<N-1){const rt=new H(new Lt(.075,6,5),i);rt.position.set($,C+.5,W),rt.scale.set(1,1.5,1),s.add(rt)}}for(const Y of[-1,1]){y(s,.12,.09,A-.1,i,Y*t.w*.42,G,_);for(let $=0;$<3;$++){const nt=new H(new st(.045,.06,.82,6),i);nt.position.set(Y*t.w*.42,C+.55,E+.3+$*.42),s.add(nt)}}for(const Y of[-1,1]){const $=Y*t.w*.39,nt=E+A-.16,rt=new H(new st(.1,.125,2.5,10),i);rt.position.set($,C+1.25,nt),rt.castShadow=!0,s.add(rt),y(s,.34,.14,.34,i,$,C+.16,nt),y(s,.34,.14,.34,i,$,C+2.44,nt)}const U=y(s,t.w*.88,.14,A+.3,a,0,C+2.62,_+.08,.14,0,0);U.receiveShadow=!0,y(s,t.w*.9,.08,.14,i,0,C+2.54,E+A+.22);for(const Y of[-t.w*.24,0,t.w*.24])y(s,.12,.14,A+.1,f,Y,C+2.48,_+.06)}if(t.awning){const C=P,A=-t.w/2+t.w/(C+1)*1,_=1.62,W=2.15,G=y(s,W,.05,1.3,x,A,_+.98,E+.5,.46,0,0);G.castShadow=!0,y(s,W,.22,.05,x,A,_+.68,E+1.08);for(const N of[-1,1])y(s,.04,.04,1.45,g,A+N*(W/2-.06),_+.72,E+.52,.62,0,0)}if(t.pergola){const C=R-1.75,A=E+.9;for(const N of[-1,1])y(s,.13,2.35,.13,f,C+N*.95,1.17,A);y(s,2.3,.12,.12,f,C,2.38,A),y(s,.12,.12,1.05,f,C-.95,2.38,E+.45),y(s,.12,.12,1.05,f,C+.95,2.38,E+.45);for(let N=0;N<5;N++){const U=C-.9+N*.45;y(s,.08,.09,1.25,f,U,2.5,E+.5,.06,0,0)}const _=Jt(ie([[.74,.3,.62],[.86,.42,.64],[.58,.28,.72]]));this.disposables.push(_);const W=new H(_,v);W.scale.setScalar(.62),W.position.set(C-.8,2.5,A+.1);const G=new H(_,v);G.scale.setScalar(.5),G.rotation.y=2.1,G.position.set(C+.7,2.55,A),s.add(W,G)}if(t.chimney){const C=t.h+z*.56;y(s,.62,1.7,.62,o,t.w*.26,C,-t.d*.12),y(s,.82,.12,.82,i,t.w*.26,C+.9,-t.d*.12);for(const A of[-1,1]){const _=new H(new st(.1,.13,.36,8),w);_.position.set(t.w*.26+A*.16,C+1.14,-t.d*.12),_.castShadow=!0,s.add(_)}}return s}spawnLamp(t,e,s,o,a,i,r,c,l,h,d){const f=t+o*1.25,u=s+a-.62,g=new H(new st(.17,.27,1.1,10),r);g.position.set(t,s+.1,e),g.castShadow=!0,this.scene.add(g);const m=new H(new st(.15,.17,.12,10),r);m.position.set(t,s+.6,e),this.scene.add(m);const p=new H(new st(.06,.095,a-.6,8),r);p.position.set(t,s+.6+(a-.6)/2,e),p.castShadow=!0,this.scene.add(p);const w=new H(new st(.11,.11,.09,10),r);w.position.set(t,s+a-.05,e),this.scene.add(w);const v=new H(new uo(.62,.042,6,12,Math.PI*.5),r);v.position.set(t,s+a-.62,e),v.rotation.y=o===1?0:Math.PI,v.castShadow=!0,this.scene.add(v);const x=Math.max(.2,Math.abs(f-(t+o*.62))),y=new H(new st(.04,.04,x,6),r);y.rotation.z=Math.PI/2,y.position.set(t+o*(.62+x/2),u,e),this.scene.add(y);const M=new H(new qt(.36,.24,10),r);M.position.set(f,u+.2,e),this.scene.add(M);const S=new H(new st(.025,.04,.16,6),r);S.position.set(f,u+.4,e),this.scene.add(S);const b=new H(new Lt(.2,10,8),c);b.scale.set(1.3,.8,1),b.position.set(f,u,e),this.scene.add(b);const z=new Ht({map:this.glowTex,color:16757596,transparent:!0,opacity:.62,blending:Dt,depthWrite:!1}),T=new Bt(z);if(T.scale.setScalar(4.6),T.position.set(f,u,e),this.scene.add(T),this.lampGlowMats.push(z),d){const k=new Ls(16754002,1,24,2);k.position.set(f,u-.15,e),k.userData.base=42,k.intensity=42,this.scene.add(k),this.lampLights.push(k)}const L=new H(l,h);L.rotation.x=-Math.PI/2-Math.atan(i),L.position.set(f,s+.09,e),this.scene.add(L)}buildLamps(){const t=new O({color:3881532,roughness:.6,metalness:.5}),e=new Vt({color:new Z(16761975).multiplyScalar(3.2)});this.disposables.push(t,e);const s=[{z:8,side:-1},{z:-8,side:-1},{z:-24,side:-1},{z:-40,side:-1},{z:-6,side:1}],o=new de(5.2,28),a=Vn("rgba(255,200,130,0.95)","rgba(255,170,90,0.35)");this.textures.push(a);const i=new Vt({map:a,color:16756832,transparent:!0,opacity:.42,blending:Dt,depthWrite:!1});this.disposables.push(o,i);const r=5.6;for(const c of s){const l=c.z,h=V(l),d=j(l),f=h+c.side*(X-.18),u=c.side===-1?1:-1,g=j(l+.5)-j(l-.5);this.spawnLamp(f,l,d,u,r,g,t,e,o,i,!0)}for(const c of[12,-10,-32]){const l=Oe(c)-(ze-.2),h=Xt(c)+.02,d=Xt(c+.5)-Xt(c-.5);this.spawnLamp(l,c,h,1,4.9,d,t,e,o,i,!0)}}spawnBench(t,e,s,o){const a=new O({color:9067060,map:this.stx.wood,roughness:.82}),i=new O({color:2369067,roughness:.5,metalness:.55});this.disposables.push(a,i);const r=new pt;r.position.set(t,e,s),r.rotation.y=o;const c=(l,h,d,f,u,g,m,p=0)=>{const w=new H(new Q(l,h,d),f);w.position.set(u,g,m),w.rotation.x=p,w.castShadow=!0,w.receiveShadow=!0,r.add(w)};for(const l of[-1,1])c(.08,.48,.56,i,l*.82,.24,0),c(.08,.56,.08,i,l*.82,.72,-.3,-.14),c(.08,.05,.56,i,l*.82,.62,0);for(let l=0;l<3;l++)c(1.8,.055,.14,a,0,.5,-.18+l*.18);c(1.8,.16,.055,a,0,.78,-.315,-.14),c(1.8,.16,.055,a,0,.98,-.345,-.14),this.scene.add(r)}buildProps(){const t=new O({color:11819066,roughness:.85}),e=new O({color:3812382,roughness:1}),s=new O({vertexColors:!0,roughness:.86,side:lt});this.disposables.push(t,e,s);{const d=V(9.2)+X+1.35,f=j(9.2)+1.15;this.spawnBench(d,f,9.2,-Math.PI/2)}const a=[[[.86,.24,.32],[.92,.42,.4],[.8,.2,.28]],[[.88,.72,.24],[.92,.8,.3],[.84,.64,.2]],[[.6,.36,.86],[.74,.44,.82],[.5,.32,.88]]].map(h=>Jt(ie(h)));this.disposables.push(...a);const i=new st(.3,.2,.46,12),r=new uo(.3,.045,6,14),c=new de(.27,12);[{z:1,off:4.35,y:j(1)+1.15,s:.62},{z:-2.2,off:4.35,y:j(-2.2)+1.15,s:.55},{z:-34,off:4.3,y:j(-34)+1.15,s:.58},{z:-39.5,off:4.3,y:j(-39.5)+1.15,s:.5}].forEach((h,d)=>{const f=V(h.z)+h.off,u=new H(i,t);u.position.set(f,h.y+.23,h.z),u.castShadow=!0,u.receiveShadow=!0;const g=new H(r,t);g.rotation.x=Math.PI/2,g.position.set(f,h.y+.45,h.z);const m=new H(c,e);m.rotation.x=-Math.PI/2,m.position.set(f,h.y+.44,h.z);const p=new H(a[d%a.length],s);p.scale.setScalar(h.s),p.position.set(f,h.y+.42,h.z),p.rotation.y=d*1.7+.4,this.scene.add(u,g,m,p)})}buildMoon(){const e=document.createElement("canvas");e.width=e.height=64;const s=e.getContext("2d");s.clearRect(0,0,64,64),s.fillStyle="#fff2c4",s.beginPath(),s.arc(32,32,21,0,Math.PI*2),s.fill(),s.globalCompositeOperation="destination-out",s.beginPath(),s.arc(43,23,20,0,Math.PI*2),s.fill(),s.globalCompositeOperation="source-over";const o=new Kt(e);o.colorSpace=_t,o.magFilter=ae,o.minFilter=ae,o.generateMipmaps=!1,this.textures.push(o);const a=new Ht({map:o,color:16773320,transparent:!0,opacity:.95,depthWrite:!1,fog:!1}),i=new Bt(a);i.position.set(-155,118,-250),i.scale.set(30,30,1),this.scene.add(i),this.disposables.push(a);const r=new Ht({map:this.glowTex,color:16767400,transparent:!0,opacity:.2,blending:Dt,depthWrite:!1,fog:!1}),c=new Bt(r);c.position.set(-155,118,-251),c.scale.set(95,95,1),this.scene.add(c),this.disposables.push(r)}buildLighthouse(){const s=St+3.15,o=new O({color:2764598,roughness:1,fog:!1}),a=new O({color:2571052,roughness:1,fog:!1}),i=new O({color:15327700,roughness:.85,fog:!1}),r=new O({color:10172979,roughness:.85,fog:!1}),c=new O({color:2237997,roughness:.6,metalness:.35,fog:!1});this.disposables.push(o,a,i,r,c);const l=new H(new st(6.4,12.5,5.4,14,2),o);l.position.set(-105,St-.15,-195),this.scene.add(l),this.disposables.push(l.geometry);const h=new ii(1,0),d=_e(287);for(let E=0;E<5;E++){const P=new H(h,o),R=d()*Math.PI*2,F=8+d()*4;P.position.set(-105+Math.cos(R)*F,St-.5+d()*1.4,-195+Math.sin(R)*F),P.scale.set(1.2+d()*1.5,.8+d(),1.1+d()*1.4),P.rotation.set(d(),d()*6,d()),this.scene.add(P)}this.disposables.push(h);const f=new H(new st(6.2,6.6,.6,14),a);f.position.set(-105,St+2.85,-195),this.scene.add(f),this.disposables.push(f.geometry);const u=13,g=new H(new st(1.55,2.4,u,12),i);g.position.set(-105,s+u/2,-195),g.castShadow=!0,g.receiveShadow=!0,this.scene.add(g),this.disposables.push(g.geometry);for(const E of[3.6,8.4]){const P=2.4+-.8499999999999999*(E/u)+.03,R=new H(new st(P-.05,P,1.25,12,1,!0),r);R.position.set(-105,s+E,-195),this.scene.add(R),this.disposables.push(R.geometry)}const m=new H(new st(2.15,2.15,.32,12),c);m.position.set(-105,s+u+.16,-195),this.scene.add(m),this.disposables.push(m.geometry);const p=new Vt({color:16759134,fog:!1,toneMapped:!1}),w=new H(new st(1.25,1.25,1.75,10),p);w.position.set(-105,s+u+1.2,-195),this.scene.add(w),this.lighthouseLampMat=p,this.disposables.push(w.geometry,p);for(let E=0;E<6;E++){const P=E/6*Math.PI*2,R=new H(new Q(.16,1.9,.16),c);R.position.set(-105+Math.cos(P)*1.36,s+u+1.2,-195+Math.sin(P)*1.36),this.scene.add(R),this.disposables.push(R.geometry)}const v=new H(new qt(1.95,1.6,12),r);v.position.set(-105,s+u+2.9,-195),v.castShadow=!0,this.scene.add(v),this.disposables.push(v.geometry);const x=new H(new Lt(.22,8,6),c);x.position.set(-105,s+u+3.85,-195),this.scene.add(x),this.disposables.push(x.geometry);const y=s+u+1.2,M=new pt;M.position.set(-105,y,-195),this.scene.add(M),this.lighthouseBeam=M;const S=new Se({uniforms:{uColor:{value:new Z(16765322)}},vertexShader:`
        varying float vBeamT;
        void main() {
          vBeamT = clamp((position.y + 31.0) / 62.0, 0.0, 1.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,fragmentShader:`
        uniform vec3 uColor;
        varying float vBeamT;
        void main() {
          float fade = pow(vBeamT, 1.5);
          gl_FragColor = vec4(uColor * fade, fade * 0.12);
        }
      `,transparent:!0,blending:Dt,depthWrite:!1,side:lt,fog:!1}),b=new qt(5.5,62,14,1,!0),z=new H(b,S);z.rotation.z=Math.PI/2,z.position.x=31,M.add(z);const T=new H(b,S);T.rotation.z=-Math.PI/2,T.position.x=-31,M.add(T),this.disposables.push(b,S);const L=new Ht({map:this.glowTex,color:16761466,transparent:!0,opacity:.55,blending:Dt,depthWrite:!1,fog:!1}),k=new Bt(L);k.position.set(-105,y,-195),k.scale.set(18,18,1),this.scene.add(k),this.lighthouseGlowMat=L,this.disposables.push(L);const D=new Ls(16757852,24,55,2);D.position.set(-105,y,-195),this.scene.add(D)}buildGulls(){const t=document.createElement("canvas");t.width=32,t.height=16;const e=t.getContext("2d");e.clearRect(0,0,32,16),e.fillStyle="#f2ead8";for(const[i,r]of[[2,7],[5,6],[8,5],[11,4],[14,5],[17,5],[20,4],[23,5],[26,6],[29,7]])e.fillRect(i,r,3,2);const s=new Kt(t);s.colorSpace=_t,s.magFilter=ae,s.minFilter=ae,s.generateMipmaps=!1,this.textures.push(s);const o=new Ht({map:s,color:15919832,transparent:!0,opacity:.9,depthWrite:!1,fog:!1}),a=[{cx:-42,cz:-66,r:15,speed:.19,phase:.2,height:24},{cx:-75,cz:-86,r:20,speed:.14,phase:2,height:30},{cx:-32,cz:-96,r:17,speed:.16,phase:3.4,height:27},{cx:-58,cz:-40,r:22,speed:.12,phase:5.1,height:32},{cx:-88,cz:-110,r:16,speed:.17,phase:4.3,height:36},{cx:-20,cz:-72,r:14,speed:.21,phase:1.2,height:22}];for(const i of a){const r=new Bt(o);r.position.set(i.cx+Math.cos(i.phase)*i.r,i.height,i.cz+Math.sin(i.phase)*i.r),r.scale.set(2.6,1.5,1),r.material.rotation=0,this.scene.add(r),this.gulls.push({sprite:r,cx:i.cx,cz:i.cz,radius:i.r,speed:i.speed,phase:i.phase,height:i.height})}this.disposables.push(o)}buildFarCoast(){const t=new ri,e=[[-420,0],[-400,5],[-370,9],[-340,7],[-310,12],[-280,10],[-250,15],[-220,11],[-190,8],[-160,10],[-130,6],[-100,7],[-70,4],[-40,5],[-10,2],[10,0]];t.moveTo(e[0][0],-3);for(const[f,u]of e)t.lineTo(f,St+u);t.lineTo(10,-3),t.closePath();const s=new ci(t),o=new Vt({color:793130,fog:!1}),a=new H(s,o);a.position.set(-10,0,-240),this.scene.add(a),this.disposables.push(s,o);const i=_e(3870),r=70,c=new Float32Array(r*3),l=new Float32Array(r*3);for(let f=0;f<r;f++){const u=-395+i()*350;c[f*3]=u+-10,c[f*3+1]=St+.4+i()*1.6+(i()>.7?i()*2.5:0),c[f*3+2]=-239+i()*2;const g=i();l[f*3]=1,l[f*3+1]=.62+g*.2,l[f*3+2]=.32+i()*.2}const h=new It;h.setAttribute("position",new ft(c,3)),h.setAttribute("color",new ft(l,3));const d=new Ao({size:2.2,sizeAttenuation:!1,vertexColors:!0,transparent:!0,opacity:.95,depthWrite:!1,fog:!1});this.scene.add(new ko(h,d)),this.disposables.push(h,d)}}const Xc=2.4,Zc=4.8,jc=7.5;class qc{constructor(t,e,s,o){this.container=t,this.onSwitch=o,this.originPos=s,this.seasidePos=Wa(),this.originGate=Ia(fc,{baseY:s.y,radius:1.7}),this.originGate.group.position.x=s.x,this.originGate.group.position.z=s.z,e.add(this.originGate.group);const a=window.getComputedStyle(t);this.prevContainerPosition=t.style.position,a.position==="static"&&(t.style.position="relative");const i=document.createElement("div");i.setAttribute("data-portal-overlay",""),Object.assign(i.style,{position:"absolute",inset:"0",background:"#05070d",opacity:"0",pointerEvents:"none",transition:"none",zIndex:"30"}),t.appendChild(i),this.overlay=i,this.armed=!0}activeScene="origin";fade=0;prompt=null;originGate;originPos;seasidePos;overlay;prevContainerPosition;enabled=!0;phase="idle";pending=null;armed=!1;update(t,e,s){if(!this.enabled){this.phase!=="idle"&&this.forceCancel(),this.overlay.style.opacity!=="0"&&(this.overlay.style.opacity="0"),this.prompt=null;return}this.originGate.update(e);const o=Math.min(Math.max(t,0),.05),a=this.activeScene==="origin"?this.originPos:this.seasidePos,i=Math.hypot(s.x-a.x,s.z-a.z);if(this.phase==="idle")this.prompt=i<jc?this.activeScene==="origin"?"时空门 · 通往海边黄昏":"时空门 · 返回村庄":null,this.armed?i<Xc&&(this.phase="out",this.pending=this.activeScene==="origin"?"seaside":"origin",this.prompt=null):i>Zc&&(this.armed=!0);else if(this.phase==="out"){if(this.fade=Math.min(1,this.fade+o*2.4),this.fade>=1){const r=this.pending??"origin";this.pending=null,this.activeScene=r,this.armed=!1,this.phase="in",this.onSwitch(r)}}else this.fade=Math.max(0,this.fade-o*1.6),this.fade<=0&&(this.phase="idle");this.overlay.style.opacity=this.fade.toFixed(3)}setEnabled(t){this.enabled!==t&&(this.enabled=t,this.originGate.group.visible=t,this.forceCancel(),this.armed=!1,!t&&this.activeScene!=="origin"&&(this.activeScene="origin",this.onSwitch("origin")))}forceScene(t){this.forceCancel(),this.activeScene=t,this.onSwitch(t)}reset(t="origin",e=!0){this.forceCancel(),this.activeScene!==t&&(this.activeScene=t,e&&this.onSwitch(t)),this.armed=!1}forceCancel(){this.phase="idle",this.pending=null,this.fade=0,this.prompt=null,this.overlay.style.opacity="0"}dispose(){this.originGate.group.removeFromParent(),this.originGate.dispose(),this.overlay.remove(),this.container.style.position=this.prevContainerPosition}}const Qc={x:0,y:0,z:22};class Jc{sceneManager;cameraRig;cameraController;input;physics;assets;textures;audio;motor;playerController;doorSystem;chairs;renderer=null;envDirector;thirdPersonView;volumetric=new R0;useFpsCamera=!1;freeCamera=null;portalSystem=null;seaside=null;originReturn=null;userPixelCap=q.renderer.maxPixelRatio;userVolumetric=!0;userPortalEnabled=!0;constructor(t){this.physics=t,this.assets=new H0,this.textures=new dc(4),this.audio=new K0,this.sceneManager=new Je(this.assets),this.cameraRig=new E0,this.cameraController=new L0(q.camera.near,q.camera.far),this.input=new D0,this.motor=new J0(t),this.playerController=new tn(this.input,this.cameraController,this.motor,this.audio),this.doorSystem=new ic(this.sceneManager.scene,t),this.chairs=new uc(this.sceneManager.scene,t,()=>this.playerPosNow()),this.playerController.onUseAction=()=>this.doorSystem.tryToggle()?!0:this.chairs.tryUse()?(this.syncSeat(),!0):!1,this.envDirector=new k0(this.sceneManager),this.thirdPersonView=new ye({scene:this.sceneManager.scene,input:this.input,playerController:this.playerController,cameraController:this.cameraController,chairs:this.chairs})}get doorPrompt(){return this.doorSystem.prompt}get chairPrompt(){return this.chairs.prompt}photoMode=!1;photoFovBefore=72;get photoModeEnabled(){return this.photoMode}setPhotoMode(t){t!==this.photoMode&&(this.photoMode=t,this.playerController.setFrozen(t),t?this.photoFovBefore=this.cameraController.settings.fov:this.cameraController.settings.fov=this.photoFovBefore)}get chairInfo(){return this.chairs.info}playerPosNow(){const t=this.playerController.pose;if(t)return t;const e=this.physics.playerPosition();return{x:e.x,y:e.y-.85,z:e.z}}syncSeat(){const t=this.chairs.anchor;t?this.playerController.setSeated({x:t.eye.x,y:t.eye.y,z:t.eye.z,yaw:t.yaw}):this.playerController.setSeated(null)}setDoorOpen(t,e,s=!1){this.doorSystem.setOpen(t,e,s)}attach(t,e){this.renderer=new h0(t),this.renderer.attachResize(e,(s,o)=>{this.cameraRig.setAspect(s,o),this.cameraController.setAspect(s,o)}),this.input.attach(t),this.portalSystem?.dispose(),this.portalSystem=new qc(e,this.sceneManager.scene,Qc,s=>this.onPortalSwitch(s)),this.portalSystem.setEnabled(this.userPortalEnabled)}applyPortalEnabled(t){this.seaside&&(this.seaside.gate.group.visible=t),this.portalSystem?.setEnabled(t)}get activeScene(){return this.portalSystem?.activeScene??"origin"}get portalPrompt(){return!this.portalSystem||this.portalSystem.activeScene!=="origin"?null:this.portalSystem.prompt}onPortalSwitch(t){if(this.photoMode&&this.setPhotoMode(!1),t==="seaside"){const e=this.physics.playerPosition();this.originReturn={cx:e.x,cy:e.y,cz:e.z,yaw:this.cameraController.yaw,pitch:this.cameraController.pitch},this.seaside||(this.seaside=new Vc(this.cameraController)),this.seaside.resetPose(),this.renderer?.setVolumetricEnabled(!1),this.renderer?.setPixelatedLook(!1),this.renderer?.setPixelRatioCap(this.userPixelCap)}else{this.renderer?.setPixelatedLook(!1),this.renderer?.setVolumetricEnabled(this.userVolumetric),this.renderer?.setPixelRatioCap(this.userPixelCap);const e=this.originReturn;e&&(this.physics.teleportPlayer(e.cx,e.cy,e.cz),this.motor.resetMotion(),this.cameraController.yaw=e.yaw,this.cameraController.pitch=e.pitch,this.originReturn=null)}this.input.consumeLookDelta()}async loadLevelAssets(){await this.textures.preloadAll(),this.sceneManager.applyTextures(this.textures),this.renderer&&this.sceneManager.bakeEnvironment(this.renderer.renderer),this.thirdPersonView.load()}get playerModelInfo(){return this.thirdPersonView.info}unlockAudio(){this.audio.unlock()}update(t,e){const s=this.clockFreeze??t.nowMs/1e3,o=this.portalSystem;if(o&&o.activeScene==="seaside"){this.photoMode&&this.setPhotoMode(!1),e===fe.Playing?(this.seaside.update(t.delta,s,this.input),o.update(t.delta,s,this.cameraController.camera.position)):e===fe.Paused?this.input.consumeLookDelta():this.cameraRig.update(t.delta);return}const a=this.activeCamera();switch(this.sceneManager.syncSky(a.position.x,a.position.z),this.sceneManager.updateSky(s),this.sceneManager.updateWeather(s,this.clockFreeze===null?t.delta:0,a),this.envDirector.tick(t.delta,e===fe.Playing,this.clockFreeze!==null),e){case fe.Menu:case fe.Loading:this.cameraRig.update(t.delta);break;case fe.Playing:if(this.chairs.seated!==this.playerController.seated&&this.syncSeat(),this.input.consumePhotoEdge()&&this.setPhotoMode(!this.photoMode),this.photoMode){const i=this.input.consumeWheel();i!==0&&(this.cameraController.settings.fov=Math.min(85,Math.max(24,this.cameraController.settings.fov+i*.03)))}this.doorSystem.update(t.delta),this.playerController.update(t.delta,t.nowMs),this.thirdPersonView.update(t.delta),o&&o.update(t.delta,s,this.cameraController.camera.position);break;case fe.Paused:this.photoMode&&this.setPhotoMode(!1),this.input.consumeLookDelta();break}}activeCamera(){return this.freeCamera?this.freeCamera:this.useFpsCamera?this.cameraController.camera:this.cameraRig.camera}render(){if(!this.renderer)return;if(this.portalSystem?.activeScene==="seaside"&&this.seaside){this.renderer.setExposure(1.08),this.gradeShadow.set(1,1,1),this.gradeHighlight.set(1,1,1),this.renderer.setGradeTints(this.gradeShadow,this.gradeHighlight),this.renderer.setGradeSaturation(1.14),this.renderer.setBloom(.42);const s=this.freeCamera??this.cameraController.camera;this.renderer.render(this.seaside.scene,s);return}const t=this.sceneManager.currentWeather;this.renderer.setExposure(q.renderer.exposure*t.exposure),this.gradeShadow.set(t.gradeShadowTint[0],t.gradeShadowTint[1],t.gradeShadowTint[2]),this.gradeHighlight.set(t.gradeHighlightTint[0],t.gradeHighlightTint[1],t.gradeHighlightTint[2]),this.renderer.setGradeTints(this.gradeShadow,this.gradeHighlight),this.renderer.setGradeSaturation(t.gradeSaturation),this.renderer.setBloom(t.bloomStrength);const e=this.activeCamera();this.volumetric.update(e,t,this.renderer),this.renderer.render(this.sceneManager.scene,e)}get volumetricInfo(){return this.volumetric.info}setWeather(t,e=!1){this.envDirector.setWeather(t,e)}setTimeOfDay(t,e=!1){this.envDirector.setTimeOfDay(t,e)}setAutoWeather(t){this.envDirector.setAutoWeather(t)}setAutoTime(t){this.envDirector.setAutoTime(t)}setWeatherDwellScale(t){this.envDirector.setWeatherDwellScale(t)}setTimeDwellScale(t){this.envDirector.setTimeDwellScale(t)}get autoWeatherEnabled(){return this.envDirector.autoWeatherEnabled}get autoTimeEnabled(){return this.envDirector.autoTimeEnabled}get weatherCycleInfo(){return this.envDirector.weatherCycleInfo}advanceWeatherFor(t){return this.envDirector.advanceWeatherFor(t)}applySettings(t){this.audio.setVolume(t.volume),this.cameraController.applySettings({sensitivity:t.sensitivity,invertY:t.invertY,fov:t.fov}),this.userPixelCap=t.pixelRatioCap,this.userVolumetric=t.volumetric,this.portalSystem?.activeScene==="seaside"?(this.renderer?.setPixelatedLook(!1),this.renderer?.setPixelRatioCap(t.pixelRatioCap),this.renderer?.setVolumetricEnabled(!1)):(this.renderer?.setPixelRatioCap(t.pixelRatioCap),this.renderer?.setVolumetricEnabled(t.volumetric)),this.sceneManager.setShadowQuality(t.shadowMapSize),this.sceneManager.setVegetationDensity(t.vegetationDensity),this.userPortalEnabled=t.portalEnabled,this.applyPortalEnabled(t.portalEnabled),this.envDirector.applySettings({autoWeather:t.autoWeather,weatherKey:t.weatherKey,weatherDwellScale:t.weatherDwellScale,autoTime:t.autoTime,timeKey:t.timeKey,timeDwellScale:t.timeDwellScale}),this.sceneManager.setWindScale(t.windScale),this.sceneManager.setSeason(t.seasonKey),this.sceneManager.setLeafStyle(t.leafStyle)}get perfInfo(){const t=this.renderer;return t?{...t.perfInfo,volumetricOn:t.volumetricPassEnabled}:null}measureFramePasses(t=3){return this.renderer?.measureFramePasses(t)??Promise.resolve({callsPerFrame:-1,trisPerFrame:-1})}gradeShadow=new B(.9,.99,1.1);gradeHighlight=new B(1.06,1.03,.98);setFreeCamera(t,e){this.freeCamera||(this.freeCamera=new Hs(q.camera.fov,16/9,q.camera.near,q.camera.far)),this.freeCamera.position.set(t[0],t[1],t[2]),this.freeCamera.lookAt(e[0],e[1],e[2]),this.freeCamera.updateMatrixWorld(!0)}clearFreeCamera(){this.freeCamera=null}clockFreeze=null;freezeClock(t){this.clockFreeze=t}setActiveCamera(t){this.useFpsCamera=t}resetPortal(){this.portalSystem?.reset("origin")}debugEnterScene(t){this.portalSystem?.forceScene(t)}debugSetSeasidePose(t,e,s,o){this.seaside?.debugSetPose(t,e,s,o)}debugSetSeasideLoopPose(t,e,s,o){this.seaside?.debugSetLoopPose(t,e,s,o)}get portalInfo(){return{activeScene:this.activeScene,fade:this.portalSystem?.fade??0,prompt:this.portalPrompt,seasidePose:this.seaside?this.seaside.pose:null}}dispose(){this.portalSystem?.dispose(),this.portalSystem=null,this.thirdPersonView.dispose(),this.seaside?.dispose(),this.seaside=null,this.input.detach(),this.cameraRig.dispose(),this.renderer?.dispose(),this.renderer=null,vc(),this.chairs.dispose(),this.doorSystem.dispose(),this.sceneManager.dispose(),this.textures.dispose(),this.audio.dispose(),this.assets.dispose(),this.physics.dispose()}}async function nl(){const n=await Jo.create();return new Jc(n)}export{Jc as Game,q as GameConfig,nl as createGame};
