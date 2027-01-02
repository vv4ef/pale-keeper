const $ = id => document.getElementById(id);
async function main(){
const { THREE, OutlineEffect } = window.__three;
const hyp=(x,y)=>Math.sqrt(x*x+y*y);
const stage=$('stage');
const renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));
stage.appendChild(renderer.domElement);
const outline=new OutlineEffect(renderer,{defaultThickness:.0028,defaultColor:[.14,.12,.18]});
const scene=new THREE.Scene(); scene.background=new THREE.Color(0xc3e8e4);
scene.fog=new THREE.Fog(0xc3e8e4,38,205);
const camera=new THREE.PerspectiveCamera(42,1,.5,230);
const VIEW={dist:12,min:7,max:21,pitch:.43,low:.31};
const cam={dist:VIEW.dist,goal:VIEW.dist,yaw:0,yawGoal:0};
const zoom=d=>{cam.goal=Math.max(VIEW.min,Math.min(VIEW.max,d));};
function resetView(){cam.goal=VIEW.dist;cam.yaw=Math.atan2(Math.sin(cam.yaw),Math.cos(cam.yaw));cam.yawGoal=0;}
function resize(){const w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.fov=w<h?54:42;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();
const hemi=new THREE.HemisphereLight(0xfff8e8,0x7f8fb0,1.5);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xfff0d0,1.8);sun.position.set(-6,10,5);scene.add(sun);

// three-step toon ramp
const ramp=new THREE.DataTexture(new Uint8Array([110,110,110,255,190,190,190,255,255,255,255,255]),3,1);
ramp.minFilter=ramp.magFilter=THREE.NearestFilter;ramp.needsUpdate=true;
// ================= SURFACES: code-painted detail =================
// Each kind of surface is a small repeating picture painted at start-up. Toon materials sample it by position,
// so no mesh needs texture coordinates and merged scenery keeps its single draw call. A kind can sit on a
// material (userData.surf) or, once meshes are merged, on each vertex (the `surf` attribute).
const SURF={grass:1,dirt:2,cobble:3,plank:4,bark:5,masonry:6,plaster:7,shingle:8,thatch:9,leaf:10,rock:11,cloth:12,leather:13,hair:14,metal:15};
const SURF_KINDS=Object.keys(SURF);
// how many world units one repeat of each picture covers
const SURF_SPAN={grass:11,dirt:7,cobble:3.4,plank:1.8,bark:1.4,masonry:2,plaster:3,shingle:1.6,thatch:1.6,leaf:1.8,rock:1.4,cloth:.55,leather:.45,hair:.45,metal:.5};
// small surfaces need more contrast to read from the game's camera
const SURF_BOOST={cloth:1.4,leather:1.4,hair:1.4,plaster:1.25};
// colours that always mean the same thing
const SURF_OF=new Map(Object.entries({plank:[0x9a6a45,0x6d4634,0x6d4a35,0x8a5c3d],bark:[0x8a5340,0x80553f],masonry:[0xaab0bd,0xb4b9c6],rock:[0x9aa6b4,0xa4abb8],
 plaster:[0xf3e3c3,0xf6e2bd,0xf2d3c0,0xe4ecd2,0xdfe6f2,0xf7ead0],thatch:[0xd9a94e],leaf:[0x3f7f55,0x6f9d55,0x6fbf6a,0x78b24a],grass:[0x92cc55,0x7fb852,0x76b25c,0x5f9a78],dirt:[0xc9a46a,0xd8b988,0x7a5238]})
 .flatMap(([kind,list])=>list.map(c=>[c,SURF[kind]])));
const surfaced=(kind,m)=>{m.userData.surf=SURF[kind];return m;};
const SURF_STRENGTH=1.4;
const surfUniforms={uSurfMap:{value:null},uSurfMix:{value:SURF_STRENGTH},uSurfScale:{value:Array.from({length:16},(_,i)=>i&&SURF_KINDS[i-1]?1/SURF_SPAN[SURF_KINDS[i-1]]:0)}};
THREE.MeshToonMaterial.prototype.customProgramCacheKey=()=>'surfaced';
THREE.MeshToonMaterial.prototype.onBeforeCompile=function(shader){
 Object.assign(shader.uniforms,surfUniforms,{uSurf:{value:this.userData.surf||0}});
 shader.vertexShader=shader.vertexShader
  .replace('#include <common>','#include <common>\nattribute float surf;uniform float uSurf;varying float vSurf;varying vec3 vSurfP;varying vec3 vSurfN;')
  .replace('#include <fog_vertex>',`#include <fog_vertex>
{vec4 sp=vec4(position,1.0);vec3 sn=normal;
#ifdef USE_INSTANCING
sp=instanceMatrix*sp;sn=mat3(instanceMatrix)*sn;
#endif
vSurfP=sp.xyz;vSurfN=sn;vSurf=max(surf,uSurf);}`);
 shader.fragmentShader=shader.fragmentShader
  .replace('#include <common>','#include <common>\nuniform highp sampler2DArray uSurfMap;uniform float uSurfMix;uniform float uSurfScale[16];varying float vSurf;varying vec3 vSurfP;varying vec3 vSurfN;')
  .replace('#include <color_fragment>',`#include <color_fragment>
if(vSurf>.5&&uSurfMix>0.){int k=int(vSurf+.5);float layer=float(k-1);vec3 sn=abs(normalize(vSurfN)),sp=vSurfP*uSurfScale[k],dx=dFdx(sp),dy=dFdy(sp),t=vec3(0.);
 // roof courses run level across the slope; everything else is projected from three sides
 if(k==${SURF.shingle}||k==${SURF.thatch}){bool side=sn.x>sn.z;t=textureGrad(uSurfMap,vec3(side?sp.z:sp.x,-sp.y,layer),vec2(side?dx.z:dx.x,-dx.y),vec2(side?dy.z:dy.x,-dy.y)).rgb;}
 else{vec3 w=sn*sn;w*=w;w/=w.x+w.y+w.z;w=max(w-.04,0.);w/=w.x+w.y+w.z;
  // a flat face shows one side, so it costs one read
  if(w.x>0.)t+=textureGrad(uSurfMap,vec3(sp.z,-sp.y,layer),vec2(dx.z,-dx.y),vec2(dy.z,-dy.y)).rgb*w.x;
  if(w.y>0.)t+=textureGrad(uSurfMap,vec3(sp.xz,layer),dx.xz,dy.xz).rgb*w.y;
  if(w.z>0.)t+=textureGrad(uSurfMap,vec3(sp.x,-sp.y,layer),vec2(dx.x,-dx.y),vec2(dy.x,-dy.y)).rgb*w.z;}
 diffuseColor.rgb*=1.+(t*2.-1.)*uSurfMix;}`);};

// ---- the painting: mid grey leaves a colour as it is, lighter brightens it, darker deepens it
const shade=(v,warm=0,a=1)=>`rgba(${128+v+warm|0},${128+v|0},${128+v-warm|0},${a})`;
// draws at a point, and again across any edge it spills over, so each picture repeats cleanly
const tiled=(g,x,y,r,draw)=>{for(const dx of x<r?[0,256]:x>256-r?[0,-256]:[0])for(const dy of y<r?[0,256]:y>256-r?[0,-256]:[0]){g.save();g.translate(x+dx,y+dy);draw();g.restore();}};
const scatterOn=(g,R,n,r,draw)=>{for(let i=0;i<n;i++){const x=R(0,256),y=R(0,256),s=[R(),R(),R(),R(),R()];tiled(g,x,y,r,()=>draw(s,i));}};
const mix=(a,b,k)=>a+(b-a)*k;
const path=(g,pts,close)=>{g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1]));if(close)g.closePath();};
const ovalAt=(g,x,y,rx,ry,rot=0)=>{g.beginPath();g.ellipse(x,y,rx,ry,rot,0,7);};
// soft round washes of lighter and darker colour
// flat hard-edged patches
const patchesOf=(g,R,n,r,v,warm)=>scatterOn(g,R,n,r*1.4,s=>{g.fillStyle=shade(mix(-v,v,s[0]),mix(-warm,warm,s[1]));const pts=[];for(let k=0;k<7;k++){const a=k/7*6.283,d=r*mix(.5,1.3,(s[2]*9+k*.37*(1+s[3]))%1);pts.push([Math.cos(a)*d,Math.sin(a)*d*.7]);}path(g,pts,true);g.fill();});
// courses of blocks or tiles: calls draw(x,y,w,h,random) for each, wrapping at the edges
const courses=(g,R,rows,w0,w1,draw,bottomUp)=>{const h=256/rows;for(let n=0;n<rows;n++){const row=bottomUp?rows-1-n:n,widths=[];let left=256;while(left>w1){const w=R(w0,w1)|0;widths.push(w);left-=w;}widths.push(left);
 if(left<w0&&widths.length>1){const last=widths.pop();widths[widths.length-1]+=last;}
 let x=(row%2)*w0/2+R(0,14);const y=row*h;for(const w of widths){const s=[R(),R(),R()];for(const dx of [-256,0])for(const dy of [-256,0,256]){if(x+dx+w<0||x+dx>256||y+dy+h+14<0||y+dy>256)continue;draw(x+dx,y+dy,w,h,s);}x+=w;}}};

// crisp shapes and clean dark lines, to sit with the figures' ink outlines
const BRUSH={
  grass(g,R){patchesOf(g,R,58,24,12,5);scatterOn(g,R,64,34,s=>{const light=s[0]>.72;g.fillStyle=shade(light?30:-34,light?10:-8);const n=1+(s[3]*3|0);for(let t=0;t<n;t++){g.save();g.translate(t*(9+s[4]*7)-n*5,(t%2)*(5+s[2]*9));const h=mix(5,11,(s[1]*(t+3))%1);for(let i=-1;i<=1;i++){path(g,[[i*2.6-1.5,3],[i*4.5+(s[2]-.5)*3,-h*(i?.7:1)],[i*2.6+1.5,3]],true);g.fill();}g.restore();}});},
  dirt(g,R){patchesOf(g,R,44,24,11,5);scatterOn(g,R,40,16,s=>{const r=mix(2.4,6.5,s[0]*s[0]),pts=[];for(let k=0;k<6;k++){const a=k/6*6.283+s[1]*3,d=r*mix(.7,1.25,(s[2]*7+k*.41*(1+s[3]))%1);pts.push([Math.cos(a)*d,Math.sin(a)*d*.65]);}path(g,pts.map(q=>[q[0],q[1]+2.2]),true);g.fillStyle=shade(-42);g.fill();path(g,pts,true);g.fillStyle=shade(22,3);g.fill();});scatterOn(g,R,90,4,s=>{g.fillStyle=shade(s[0]>.5?22:-28,2);ovalAt(g,0,0,1.2+s[1],1.1);g.fill();});},
  cobble(g,R){g.fillStyle=shade(-48,-4);g.fillRect(0,0,256,256);const c=256/6;for(let j=0;j<6;j++)for(let i=0;i<6;i++){const x=(i+(j%2)*.5)*c+R(-3,3)+c/4,y=j*c+c/2+R(-2,2),v=R(-6,20),w=R(-5,7),pts=[];for(let k=0;k<7;k++){const a=k/7*6.283,d=c*R(.4,.52);pts.push([Math.cos(a)*d,Math.sin(a)*d*.92]);}
    tiled(g,(x+256)%256,y,c,()=>{path(g,pts,true);g.fillStyle=shade(v-8,w);g.fill();g.save();g.clip();g.fillStyle=shade(v+16,w);g.fillRect(-c,-c,c*2,c*.94);g.restore();path(g,pts,true);g.strokeStyle=shade(-52);g.lineWidth=2.5;g.stroke();});}},
  plank(g,R){const h=32;for(let j=0;j<8;j++){const v=(j%2?9:-7)+R(-4,4);g.fillStyle=shade(v,3);g.fillRect(0,j*h,256,h);for(let k=0;k<2;k++){const y=j*h+R(9,h-7),x=R(0,256),len=R(50,130);g.strokeStyle=shade(v-36,0);g.lineWidth=1.8;for(const dx of [-256,0]){g.beginPath();g.moveTo(x+dx,y);g.quadraticCurveTo(x+dx+len/2,y+R(-4,4),x+dx+len,y);g.stroke();}}
      g.fillStyle=shade(-62);g.fillRect(0,j*h,256,3.5);g.fillStyle=shade(34,5);g.fillRect(0,j*h+3.5,256,2);const x=R(8,240);g.fillStyle=shade(-58);g.fillRect(x,j*h,3,h);for(const y of [9,h-7]){ovalAt(g,x+8,j*h+y,2.2,2.2);g.fill();}}},
  bark(g,R){patchesOf(g,R,18,30,9,3);scatterOn(g,R,55,80,s=>{const len=mix(36,130,s[0]),w=mix(2,6,s[1]),light=s[2]>.68;g.fillStyle=shade(light?28:-46,light?6:0);path(g,[[0,-len/2],[w,(s[3]-.5)*len*.3],[(s[4]-.5)*5,len/2],[-w*.4,(s[3]-.5)*len*.3]],true);g.fill();});},
  masonry(g,R){g.fillStyle=shade(-52,-3);g.fillRect(0,0,256,256);courses(g,R,6,50,96,(x,y,w,h,s)=>{const v=mix(-9,14,s[0]),t=mix(-4,5,s[1]);g.fillStyle=shade(v,t);g.fillRect(x+2,y+2,w-4,h-4);g.fillStyle=shade(v+28,t);g.fillRect(x+2,y+2,w-4,4);g.fillStyle=shade(v-22,t);g.fillRect(x+2,y+h-8,w-4,6);if(s[2]>.7){g.strokeStyle=shade(-46);g.lineWidth=1.8;path(g,[[x+w*.6,y+3],[x+w*.52,y+h*.45],[x+w*.62,y+h*.62]]);g.stroke();}});},
  plaster(g,R){patchesOf(g,R,12,40,6,4);scatterOn(g,R,5,56,s=>{g.strokeStyle=shade(-40,2);g.lineWidth=1.8;path(g,[[0,0],[mix(-6,8,s[0]),mix(8,16,s[1])],[mix(-14,6,s[2]),mix(20,32,s[3])],[mix(-8,14,s[4]),mix(34,48,s[0])]]);g.stroke();});
    scatterOn(g,R,3,54,s=>{for(let i=0;i<3;i++){const x=(i===2?11:i*22)-18,y=i===2?12:0;g.fillStyle=shade(-20,12);g.strokeStyle=shade(-46,4);g.lineWidth=2;g.beginPath();g.roundRect(x,y,20,10,2);g.fill();g.stroke();}});},
  shingle(g,R){courses(g,R,8,38,46,(x,y,w,h,s)=>{const v=mix(-12,14,s[0]);const tile=()=>{g.beginPath();g.moveTo(x,y);g.lineTo(x+w,y);g.lineTo(x+w,y+h-5);g.quadraticCurveTo(x+w/2,y+h+15,x,y+h-5);g.closePath();};tile();g.fillStyle=shade(v,3);g.fill();g.save();tile();g.clip();g.fillStyle=shade(v-24,2);g.fillRect(x,y,w,h*.38);g.restore();tile();g.strokeStyle=shade(-58);g.lineWidth=3;g.stroke();},true);},
  thatch(g,R){const h=256/5;for(let j=0;j<5;j++){const y=j*h;g.fillStyle=shade(j%2?5:-3,5);g.fillRect(0,y,256,h);for(let i=0;i<46;i++){const x=R(0,256),len=R(h*.4,h*.85),lean=R(-5,5);tiled(g,x,(y+R(2,h*.2))%256,len,()=>{g.strokeStyle=shade(R()>.65?30:-36,6);g.lineWidth=2;path(g,[[0,0],[lean,len]]);g.stroke();});}}
    for(let j=0;j<5;j++){for(const dy of [0,256]){const y=j*h+dy,pts=[];for(let x=0;x<=256;x+=16)pts.push([x,y+((x/16)%2?-2:7)]);g.strokeStyle=shade(-55,2);g.lineWidth=4;path(g,pts);g.stroke();}}},
  leaf(g,R){g.fillStyle=shade(-14,-4);g.fillRect(0,0,256,256);scatterOn(g,R,210,20,s=>{const rx=mix(10,17,s[0]),v=mix(-12,30,s[1]),w=mix(-4,9,s[2]);g.rotate(mix(-1,1,s[3])+1.57*(s[4]>.5?1:.4));g.beginPath();g.moveTo(-rx,0);g.quadraticCurveTo(0,-rx*.8,rx,0);g.quadraticCurveTo(0,rx*.8,-rx,0);g.fillStyle=shade(v,w);g.fill();g.strokeStyle=shade(v-34,0);g.lineWidth=1.8;g.stroke();});},
  rock(g,R){patchesOf(g,R,36,28,20,4);scatterOn(g,R,20,44,s=>{const pts=[[0,0],[mix(9,22,s[0]),mix(-8,8,s[1])],[mix(22,38,s[2]),mix(-2,20,s[3])]];g.strokeStyle=shade(-46);g.lineWidth=2.5;path(g,pts);g.stroke();g.strokeStyle=shade(30);g.lineWidth=2;g.translate(0,3);path(g,pts);g.stroke();});},
  cloth(g,R){scatterOn(g,R,20,100,s=>{const len=mix(60,180,s[0]),w=mix(6,15,s[1]),light=s[2]>.62;g.fillStyle=shade(light?18:-28);path(g,[[0,-len/2],[w,len/2],[-w*.5,len/2]],true);g.fill();});
    g.strokeStyle=shade(38,4);g.lineWidth=3;g.setLineDash([9,7]);for(const y of [60,188]){path(g,[[0,y],[256,y]]);g.stroke();}g.setLineDash([]);},
  leather(g,R){patchesOf(g,R,22,30,12,5);for(const x of [64,192]){g.strokeStyle=shade(-56);g.lineWidth=4;path(g,[[x,0],[x,256]]);g.stroke();g.strokeStyle=shade(44,8);g.lineWidth=3;g.setLineDash([10,8]);for(const d of [-11,11]){path(g,[[x+d,0],[x+d,256]]);g.stroke();}g.setLineDash([]);}
    scatterOn(g,R,14,36,s=>{g.strokeStyle=shade(-42);g.lineWidth=2;path(g,[[0,0],[mix(8,18,s[0]),mix(-8,8,s[1])],[mix(22,34,s[2]),mix(-4,8,s[3])]]);g.stroke();});},
  hair(g,R){scatterOn(g,R,70,100,s=>{const len=mix(60,170,s[0]);g.strokeStyle=shade(-36);g.lineWidth=mix(1.5,3,s[1]);g.beginPath();g.moveTo(0,-len/2);g.quadraticCurveTo((s[2]-.5)*24,0,(s[3]-.5)*10,len/2);g.stroke();});
    const top=[],low=[];for(let i=0;i<=16;i++){const x=i*16,j=i%2?12:0;top.push([x,74+j+(i%4===1?-14:0)]);low.unshift([x,94+j*.4+(i%4===3?18:0)]);}g.fillStyle=shade(52,5);path(g,top.concat(low),true);g.fill();},
 // plate: slanted bands of shine, a seam and its rivets
 metal(g,R){for(const [x,w,v] of [[20,34,30],[70,10,44],[128,56,-22],[200,20,26],[228,8,-34]]){g.fillStyle=shade(v,0);for(const dx of [-256,0,256])path(g,[[x+dx,0],[x+w+dx,0],[x+w+dx-96,256],[x+dx-96,256]],true),g.fill();}
    g.fillStyle=shade(-48);g.fillRect(0,186,256,4);g.fillStyle=shade(36);g.fillRect(0,190,256,2);for(let x=16;x<256;x+=48){g.fillStyle=shade(-50);ovalAt(g,x,172,5,5);g.fill();g.fillStyle=shade(46);ovalAt(g,x-1.4,170.6,2,2);g.fill();}
    scatterOn(g,R,14,30,q=>{g.strokeStyle=shade(q[0]>.5?40:-40);g.lineWidth=1.4;path(g,[[0,0],[mix(10,24,q[1]),mix(-9,-3,q[2])]]);g.stroke();});}};

function paintSurfaces(data=new Uint8Array(256*256*4*SURF_KINDS.length)){
 const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d',{willReadFrequently:true});
 SURF_KINDS.forEach((kind,i)=>{let n=4111+i*977;const R=(a=0,b=1)=>{n=(n*16807)%2147483647;return a+(b-a)*n/2147483647;};
  g.setTransform(1,0,0,1,0,0);g.fillStyle='rgb(128,128,128)';g.fillRect(0,0,256,256);g.lineCap=g.lineJoin='round';g.setLineDash([]);BRUSH[kind](g,R);
  const px=g.getImageData(0,0,256,256).data,k=SURF_BOOST[kind];if(k)for(let j=0;j<px.length;j+=4)for(let c=0;c<3;c++)px[j+c]=Math.max(0,Math.min(255,128+(px[j+c]-128)*k));
  data.set(px,i*256*256*4);});
 return data;}
const surfTex=new THREE.DataArrayTexture(paintSurfaces(),256,256,SURF_KINDS.length);
surfTex.wrapS=surfTex.wrapT=THREE.RepeatWrapping;surfTex.magFilter=THREE.LinearFilter;surfTex.minFilter=THREE.LinearMipmapLinearFilter;surfTex.generateMipmaps=true;surfTex.anisotropy=4;surfTex.needsUpdate=true;
surfUniforms.uSurfMap.value=surfTex;

const toon=(color,line=true)=>{const m=new THREE.MeshToonMaterial({color,gradientMap:ramp});if(!line)m.userData.outlineParameters={visible:false};if(SURF_OF.has(color))m.userData.surf=SURF_OF.get(color);return m;};
const flat=(color,opacity=1,add=false,map=null)=>{const m=new THREE.MeshBasicMaterial({color,map,transparent:true,opacity,depthWrite:false,side:THREE.DoubleSide,blending:add?THREE.AdditiveBlending:THREE.NormalBlending});m.userData.outlineParameters={visible:false};return m;};
const mesh=(g,m,x=0,y=0,z=0,p=scene)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);p.add(o);return o;};

function canvasTex(draw){const c=document.createElement('canvas');c.width=c.height=256;draw(c.getContext('2d'));const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
const softTex=canvasTex(g=>{const r=g.createRadialGradient(128,128,10,128,128,126);r.addColorStop(0,'rgba(255,255,255,1)');r.addColorStop(.6,'rgba(255,255,255,.75)');r.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=r;g.fillRect(0,0,256,256);});
const runeTex=canvasTex(g=>{g.strokeStyle='#fff';g.translate(128,128);for(const [r,w] of [[120,8],[100,3],[46,4]]){g.lineWidth=w;g.beginPath();g.arc(0,0,r,0,7);g.stroke();}g.lineWidth=4;g.beginPath();for(let k=0;k<=7;k++){const a=k*3*Math.PI*2/7;g.lineTo(Math.cos(a)*98,Math.sin(a)*98);}g.stroke();});

// ================= WORLD REGISTRIES =================
const BOUND=80,KR=.42,FR=.48,clampB=v=>Math.max(-BOUND+.5,Math.min(BOUND-.5,v));
const SAFE={x:0,z:40,r:20};                       // Oakhaven: enemies never spawn or enter
const SPAWN={x:0,z:49,facing:Math.PI};            // facing north, up the cobbled path
const inSafe=(x,z,pad=0)=>hyp(x-SAFE.x,z-SAFE.z)<SAFE.r+pad;
const LAKE={x:-56,z:-10,radius:a=>21+Math.sin(a*3+1)*1.8+Math.sin(a*5)*1.1+Math.cos(a*2)*2};
const DOCK={x0:-48,x1:-30,z:-2,half:1.35};
const WOODS={x0:-34,x1:20,z0:-74,z1:-18,clearings:[{x:-14,z:-34,r:9},{x:6,z:-57,r:9},{x:-20,z:-60,r:6}]};
const RUINS={x:37,z:-47,r:17};
const CAMPS=[
 {name:'West meadow camp',x:-22,z:14,n:3,tier:1},{name:'East meadow camp',x:30,z:12,n:3,tier:1,mix:['sprout','warden','blossom']},
 {name:'Glade camp',x:-14,z:-34,n:4,tier:2,mix:['sprout','warden','shell','blossom']},{name:'Deepwood camp',x:6,z:-57,n:3,tier:3,mix:['sprout','shell','blossom']},
 {name:'Broken road camp',x:22,z:-28,n:3,tier:2,mix:['sprout','blossom','shell']},{name:'Far field camp',x:56,z:-14,n:4,tier:3,mix:['warden','shell','shell','blossom']},
 {name:'Elder courtyard',x:37,z:-49,n:2,tier:3,elder:true}];
// four pale lanterns stand dark in the bare parts of the map: lighting them helps the keeper mend
const PALE=[{id:'ember',x:-26.5,z:72,puzzle:'ember'},{id:'shy',x:70,z:25,puzzle:'shy'},{id:'bowls',x:71,z:-70,puzzle:'bowls'},{id:'plates',x:-67,z:-69,puzzle:'plates'}];
const paleLit=new Set(),paleSeen=new Set(),MEND=.006,MEND_DELAY=4;
const darkNear=(h,r)=>{let best=null,d=r;for(const L of PALE){if(paleLit.has(L.id))continue;const e=hyp(h.x-L.x,h.z-L.z);if(e<d){d=e;best=L;}}return best;};
const REGIONS=[
 {name:'Oakhaven',test:(x,z)=>inSafe(x,z)},
 {name:'Fernhollow',test:(x,z)=>hyp(x-50,z-50)<18},
 {name:'Silverpond Lake',test:(x,z)=>hyp(x-LAKE.x,z-LAKE.z)<31},
 {name:'Northern Ruins',test:(x,z)=>hyp(x-RUINS.x,z-RUINS.z)<RUINS.r+4},
 {name:'Whispering Woods',test:(x,z)=>x>WOODS.x0&&x<WOODS.x1&&z>WOODS.z0&&z<WOODS.z1}];

const PATHS=[
 {pts:[[0,50],[0,30],[0,17],[-2,5]],w:3.4,stone:true},
 {pts:[[-2,5],[-13,0],[-23,-3],[-30,-2]],w:2.4},
 {pts:[[-2,5],[-8,-12],[-12,-30],[-6,-44],[4,-55],[6,-58]],w:2.2},
 {pts:[[-2,5],[8,-9],[18,-24],[28,-36],[36,-45]],w:2.4},
 {pts:[[3,40],[18,34],[34,22],[44,4],[50,-10],[46,-28],[38,-44]],w:2},
 {pts:[[-3,42],[-18,36],[-23,22],[-22,14],[-23,-3]],w:1.9},
 {pts:[[34,22],[38,31],[43,39],[47,45],[49,47.5]],w:2.2}];
for(const p of PATHS){const c=new THREE.CatmullRomCurve3(p.pts.map(q=>new THREE.Vector3(q[0],0,q[1])));p.line=c.getSpacedPoints(Math.ceil(c.getLength()/1.1)).map(v=>[v.x,v.z]);}
function pathDist(x,z){let best=999;for(const p of PATHS)for(const q of p.line){const d=(x-q[0])**2+(z-q[1])**2;if(d<best)best=d;}return Math.sqrt(best);}
const lakeDist=(x,z)=>hyp(x-LAKE.x,z-LAKE.z)-LAKE.radius(Math.atan2(z-LAKE.z,x-LAKE.x));

// ================= COLLISION GRID =================
const CELL=4,PAD=1.2,grid=new Map(),obstacles=[],blobs=[];
const cellKey=(i,j)=>(i+64)*256+(j+64);
function addObstacle(x,z,r){const o={x,z,r};obstacles.push(o);const R=r+PAD;
 for(let i=Math.floor((x-R)/CELL);i<=Math.floor((x+R)/CELL);i++)for(let j=Math.floor((z-R)/CELL);j<=Math.floor((z+R)/CELL);j++){const k=cellKey(i,j);let a=grid.get(k);if(!a)grid.set(k,a=[]);a.push(o);}return o;}
// only the circles sharing the actor's cell are ever tested
function pushOut(p,rad){const list=grid.get(cellKey(Math.floor(p.x/CELL),Math.floor(p.z/CELL)));
 if(list)for(let n=0;n<list.length;n++){const o=list[n],dx=p.x-o.x,dz=p.z-o.z,m=o.r+rad,d2=dx*dx+dz*dz;if(d2<m*m){const d=Math.sqrt(d2);p.x=o.x+(d?dx/d:1)*m;p.z=o.z+(d?dz/d:0)*m;}}
 p.x=clampB(p.x);p.z=clampB(p.z);}
const onDock=(x,z)=>x>DOCK.x0+.25&&x<DOCK.x1+1&&Math.abs(z-DOCK.z)<DOCK.half-.15;
const walkable=(x,z)=>(x-LAKE.x)*(x-LAKE.x)+(z-LAKE.z)*(z-LAKE.z)>729||lakeDist(x,z)>.3||onDock(x,z);
// keep actors out of the lake, sliding along the shore where possible
function dryStep(p,px,pz){if(walkable(p.x,p.z))return;if(walkable(p.x,pz))p.z=pz;else if(walkable(px,p.z))p.x=px;else{p.x=px;p.z=pz;}}

// ================= TERRAIN =================
let seed=7;const rnd=(a=0,b=1)=>{seed=(seed*16807)%2147483647;return a+(b-a)*seed/2147483647;};
const dummy=new THREE.Object3D(),camPos=new THREE.Vector3(SPAWN.x,0,SPAWN.z),tint=new THREE.Color();
const floorQuad=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
const noLine=m=>{m.userData.outlineParameters={visible:false};return m;};
const paint=color=>{const m=noLine(new THREE.MeshToonMaterial({color,gradientMap:ramp}));if(SURF_OF.has(color))m.userData.surf=SURF_OF.get(color);return m;};
// ================= SKY AND LAKE: painted to match the inked ground =================
// one set of uniforms, shared, so that a change of hour reaches the sky, the lake and the fountain together
const paintUni={uTime:{value:0},uDetail:{value:1},uStars:{value:0},
 ...Object.fromEntries(['Horizon','Top','Cloud','Shade','Orb','Mid','Shallow','Deep','Foam'].map(k=>['u'+k,{value:new THREE.Color()}])),
 uSun:{value:new THREE.Vector3(0,1,0)},uMoon:{value:new THREE.Vector3(0,1,0)},uClouds:{value:null},uRipple:{value:null}};
const canvasOf=(w,h,draw)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,w,h);let n=977;draw(g,(a=0,b=1)=>{n=(n*16807)%2147483647;return a+(b-a)*n/2147483647;});return new THREE.CanvasTexture(c);};
// a strip of sky all the way round: red is cloud, green its shaded belly, blue the ink line about it
paintUni.uClouds.value=canvasOf(2048,256,(g,R)=>{
 const cloud=(x,base,r)=>{const k=4+(R()*3|0),puffs=[];for(let i=0;i<k;i++){const t=i/(k-1)-.5,m=1-Math.abs(t)*1.1;puffs.push([t*r*3.6+R(-.2,.2)*r,-r*m*R(.5,.8),r*m*R(.85,1.1)+r*.15]);}
  for(const dx of [-2048,0,2048]){g.save();g.translate(x+dx,base);g.scale(.45,1);g.beginPath();g.rect(-r*6,-r*4,r*12,r*4+3);g.clip();
   const body=grow=>{g.beginPath();for(const [px,py,q] of puffs){g.moveTo(px+q+grow,py);g.arc(px,py,q+grow,0,7);}g.rect(-r*1.8-grow,-r*.4-grow,r*3.6+grow*2,r*.4+grow);};
   body(4);g.fillStyle='#00f';g.fill();body(0);g.fillStyle='#f00';g.fill();
   body(0);g.clip();g.fillStyle='#ff0';g.beginPath();g.rect(-r*6,-r*.22,r*12,r);for(const [px,,q] of puffs){g.moveTo(px+q*.55,-r*.2);g.arc(px,-r*.2,q*.55,0,7);}g.fill();g.restore();}};
 const base=[194,152,178,128,201,142,170];for(let i=0;i<24;i++)cloud(i*2048/24+R(-28,28),base[i%base.length]+R(-6,6),R(11,23));
 for(let i=0;i<16;i++)cloud(R(0,2048),R(70,110),R(4,7));});
paintUni.uClouds.value.wrapS=THREE.RepeatWrapping;paintUni.uClouds.value.minFilter=THREE.LinearFilter;paintUni.uClouds.value.generateMipmaps=false;
// ripples for the lake: red light strokes, green dark ones, blue dots that catch the sun
paintUni.uRipple.value=canvasOf(256,256,(g,R)=>{g.globalCompositeOperation='lighter';
 const strokes=(n,colour,l0,l1,h0,h1,up)=>{for(let i=0;i<n;i++){const x=R(0,256),y=R(0,256),l=R(l0,l1),h=R(h0,h1)*up;tiled(g,x,y,l,()=>{g.beginPath();g.moveTo(-l,0);g.quadraticCurveTo(0,-h*2,l,0);g.quadraticCurveTo(0,-h*.6,-l,0);g.fillStyle=colour;g.fill();});}};
 strokes(24,'#f00',9,22,3,5,1);strokes(18,'#0f0',12,28,3,6,-1);
 scatterOn(g,R,46,5,q=>{g.fillStyle='#00f';ovalAt(g,0,0,2+q[0]*2.4,1.6+q[1]);g.fill();});});
paintUni.uRipple.value.wrapS=paintUni.uRipple.value.wrapT=THREE.RepeatWrapping;
const EDGE='float edge(float v,float at){float w=fwidth(v)*.7+1e-4;return smoothstep(at-w,at+w,v);}';
const paintMat=(vertexShader,fragmentShader,extra={})=>noLine(new THREE.ShaderMaterial({vertexShader,fragmentShader,uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...paintUni},...extra}));
// a flat surface in the world, handing on its own position and the fog
const flatVert=`attribute float shore;varying float vShore;varying vec2 vLocal;varying vec3 vWorld;
#include <fog_pars_vertex>
void main(){vShore=shore;vLocal=position.xz;vec4 w=modelMatrix*vec4(position,1.0);vWorld=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`;
const flatFrag=body=>`uniform float uTime,uDetail,uStars;uniform vec3 uTop,uCloud,uOrb,uMid,uShallow,uDeep,uFoam,uSun,uMoon;uniform sampler2D uClouds,uRipple;
varying float vShore;varying vec2 vLocal;varying vec3 vWorld;
#include <fog_pars_fragment>
${EDGE}
void main(){float t=uTime;vec2 p=vWorld.xz;
${body}
gl_FragColor=vec4(col,1.0);
#include <colorspace_fragment>
#include <fog_fragment>
}`;
const lakeMat=paintMat(flatVert,flatFrag(`float ang=atan(vLocal.y,vLocal.x);
 // flat bands of colour, deeper further out, with edges that shift
 float d=vShore+sin(p.x*.55+t*.5)*.24+sin(p.y*.7-t*.4)*.2+sin(ang*19.)*.14;
 vec3 col=uShallow;col=mix(col,uMid,edge(d,2.2));col=mix(col,mix(uMid,uDeep,.55),edge(d,5.8));col=mix(col,uDeep,edge(d,11.));
 vec3 pale=mix(uShallow,uFoam,.75);
 if(uDetail>.5){
  // the clouds, mirrored
  vec3 v=normalize(vWorld-cameraPosition);float el=degrees(asin(clamp(-v.y,0.,1.)));
  // wide and low, shaken sideways and cut into slices, as a reflection on a moving surface breaks up
  vec3 c=texture2D(uClouds,vec2(atan(v.x,v.z)/6.2831853*1.3+t*.0012+sin(el*4.6+t*1.7)*.0045+sin(el*11.-t*2.3)*.002,(el-7.)/15.)).rgb;
  float slice=edge(sin(el*7.5-t*1.4),-.25);
  col=mix(col,mix(col,uCloud,.46),edge(c.r,.5)*slice*edge(d,1.4));
  // light and dark strokes sliding across each other
  float lit=texture2D(uRipple,p/9.+vec2(t*.013,t*.005)).r,dim=texture2D(uRipple,p/13.+vec2(-t*.009,t*.008)+.37).g;
  col=mix(col,uDeep*.72,edge(dim,.5)*.38);col=mix(col,pale,edge(lit,.5)*.6);
  // a road of glints under the sun by day and the moon by night
  vec2 to=normalize(v.xz);float road=mix(smoothstep(.9,.995,dot(to,normalize(uSun.xz))),smoothstep(.93,.997,dot(to,normalize(uMoon.xz))),uStars);
  float dots=max(texture2D(uRipple,p/4.+vec2(t*.021,t*.004)).b,texture2D(uRipple,p/5.3-vec2(t*.006,t*.017)).b);
  float twinkle=edge(dots,.5)*step(.15,sin(t*5.+p.x*4.1+p.y*6.7));
  vec3 glint=mix(mix(uOrb,vec3(1.0),.5),vec3(.85,.9,1.0),uStars);
  col=mix(col,glint,road*edge(lit,.5)*.6);col=mix(col,glint,twinkle*clamp(road+uStars*.25,0.,1.));
 }
 // the shore: a broken line that breathes in and out, a foam rim, and ink where it meets the sand
 float ring=(1.0-edge(abs(d-1.15-.3*sin(t*1.3+ang*5.)),.1))*step(-.2,sin(ang*31.+t*.6));
 float rim=1.0-edge(vShore+sin(ang*47.+t*2.)*.07,.42);
 col=mix(col,pale,max(ring*.9,rim));col=mix(col,uDeep*.5,1.0-edge(vShore,.06));`),{fog:true});
// the fountain's basins: rings spreading from where each stream lands
const poolMat=paintMat(flatVert,flatFrag(`float r=length(vLocal);vec3 col=mix(uMid,uShallow,edge(r,1.15));
 if(vWorld.y>1.0){col=mix(uShallow,uFoam,(1.0-edge(abs(fract(r*3.6-t*1.1)-.5),.13))*.7);col=mix(col,uDeep*.55,edge(r,.66));}
 else{for(int i=0;i<5;i++){float a=float(i)*1.2566371;float q=distance(vLocal,vec2(cos(a),sin(a))*1.3);
   col=mix(col,uFoam,(1.0-edge(abs(fract(q*2.7-t*1.3)-.5),.13))*(1.0-smoothstep(.2,.66,q))*.85);col=mix(col,uFoam,1.0-edge(q,.14));}
  col=mix(col,uFoam,edge(r+.035*sin(atan(vLocal.y,vLocal.x)*17.+t*3.),1.62));col=mix(col,uDeep*.55,edge(r,1.71));}`),{fog:true});
const streamMat=paintMat(`varying vec2 vUv;
#include <fog_pars_vertex>
void main(){vUv=uv;vec4 mvPosition=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mvPosition;
#include <fog_vertex>
}`,`uniform float uTime;uniform vec3 uShallow,uFoam;varying vec2 vUv;
#include <fog_pars_fragment>
void main(){float dash=step(.5,fract(vUv.x*3.5-uTime*2.4+sin(vUv.y*6.2831853)*.12));
gl_FragColor=vec4(mix(uShallow,uFoam,.25+dash*.75),(.62+dash*.33)*smoothstep(0.0,.06,vUv.x));
#include <colorspace_fragment>
#include <fog_fragment>
}`,{fog:true,transparent:true,depthWrite:false});
// joins shaped pieces, keeping their picture coordinates
function pieces(list){const pos=[],uv=[];for(const geo of list){const g=geo.index?geo.toNonIndexed():geo;for(const v of g.attributes.position.array)pos.push(v);for(const v of g.attributes.uv.array)uv.push(v);g.dispose();}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));return g;}
// the sky itself, always at the back: it turns with the camera and never comes any closer
const skyDome=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),paintMat(`varying vec3 vDir;
void main(){vDir=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.0);gl_Position=vec4(p.xy,p.w*.999999,p.w);}`,
`uniform float uTime,uStars;uniform vec3 uHorizon,uTop,uCloud,uShade,uOrb,uSun,uMoon;uniform sampler2D uClouds;varying vec3 vDir;
${EDGE}
void main(){vec3 d=normalize(vDir);float el=degrees(asin(clamp(d.y,-1.0,1.0))),az=atan(d.x,d.z)/6.2831853,day=1.0-uStars;
 // the foot of the sky is the colour of the haze, so that far hills fade into it without a seam
 vec3 col=mix(uHorizon,uTop,smoothstep(.6,10.0,el));
 float a=degrees(acos(clamp(dot(d,uSun),-1.0,1.0)));
 col=mix(col,uOrb,smoothstep(12.0,0.0,a)*.45*day);col=mix(col,uOrb,(1.0-edge(a,1.9))*day);col=mix(col,vec3(1.0),(1.0-edge(a,1.25))*day*.75);
 float m=degrees(acos(clamp(dot(d,uMoon),-1.0,1.0))),bite=degrees(acos(clamp(dot(d,normalize(uMoon+vec3(.017,.014,.017))),-1.0,1.0)));
 col=mix(col,vec3(.3,.4,.75),smoothstep(8.0,0.0,m)*.28*uStars);col=mix(col,vec3(.88,.87,.76),(1.0-edge(m,1.7))*edge(bite,1.45)*uStars);
 // two banks of cloud, the further one smaller, paler and slower
 for(int i=0;i<2;i++){bool far=i==0;
  vec3 c=texture2D(uClouds,far?vec2(az*2.0+.37+uTime*.0012,(el+2.0)/20.0*1.7-.16):vec2(az+uTime*.0018,(el+2.0)/20.0)).rgb;
  float fade=(far?.55:1.0)*smoothstep(.1,1.2,el),body=edge(c.r,.5),belly=edge(c.g,.5)*body,ink=edge(c.b,.5)*(1.0-body);
  col=mix(col,uCloud,body*fade);col=mix(col,uShade,belly*fade);col=mix(col,uTop*.45,ink*fade*.45);}
 gl_FragColor=vec4(col,1.0);
#include <colorspace_fragment>
}`,{side:THREE.BackSide,depthWrite:false}));
skyDome.frustumCulled=false;skyDome.renderOrder=1000;skyDome.userData.sky=true;
function sheet(size,color,y){const m=mesh(new THREE.PlaneGeometry(size,size),paint(color),0,y,0);m.rotation.x=-Math.PI/2;return m;}
const statics=[],worldFrom=scene.children.length;
sheet(420,0x7fb852,-.04);sheet(162,0x92cc55,0);
// instanced scatter, split into map chunks so off-screen scenery is culled
const CHUNK=64;
function scatter(geo,mat,items,place,refs){const cells=new Map();
 for(let i=0;i<items.length;i++){const it=items[i],size=place.chunk||CHUNK,k=Math.floor(it.x/size)*100+Math.floor(it.z/size);let a=cells.get(k);if(!a)cells.set(k,a=[]);a.push(it);}
 const made=[];
 for(const list of cells.values()){const per=place.per||1,im=new THREE.InstancedMesh(geo,mat,list.length*per);
  for(let i=0;i<list.length;i++)for(let j=0;j<per;j++){dummy.position.set(0,0,0);dummy.rotation.set(0,0,0);dummy.scale.set(1,1,1);const col=place(dummy,list[i],j);dummy.updateMatrix();im.setMatrixAt(i*per+j,dummy.matrix);if(col!==undefined)im.setColorAt(i*per+j,tint.setHex(col));}
  if(refs)for(let i=0;i<list.length;i++)refs(list[i],im,i*per);
  im.computeBoundingBox();im.computeBoundingSphere();scene.add(im);made.push(im);}
 return made;}
// small scenery that the quality preset may stop drawing beyond a distance
const clutter=[];
const patches=[];for(let i=0;i<900;i++)patches.push({x:rnd(-90,90),z:rnd(-90,90),s:rnd(4,10),c:i%2?0xc6e56a:0x5fa84a,y:.004+(i%40)*.00008});
const patchMat=flat(0xffffff,.45,false,softTex);
scatter(floorQuad,patchMat,patches,(d,p)=>{d.position.set(p.x,p.y,p.z);d.scale.set(p.s,1,p.s);return p.c;});

// ---- trails: flat ribbons with rounded ends, flush with the meadow
{const pos=[],idx=[];let n=0;
 const disc=(x,z,r)=>{const c=n;pos.push(x,.022,z);n++;for(let k=0;k<=10;k++){const a=k/10*Math.PI*2;pos.push(x+Math.cos(a)*r,.022,z-Math.sin(a)*r);n++;if(k)idx.push(c,n-2,n-1);}};
 for(const p of PATHS)for(let i=0;i<p.line.length;i++)disc(p.line[i][0],p.line[i][1],p.w/2*(1+Math.sin(i*1.7)*.07));
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();
 mesh(g,paint(0xc9a46a),0,0,0);
 const flags=[];for(const p of PATHS)for(let i=0;i<p.line.length;i++){const [x,z]=p.line[i];if(p.stone||hyp(x-RUINS.x,z-RUINS.z)<RUINS.r+6)for(let j=0;j<3;j++)flags.push({x:x+rnd(-1,1)*p.w*.34,z:z+rnd(-.5,.5),r:rnd(0,6),s:rnd(.34,.55)});}
 clutter.push(...scatter(new THREE.CircleGeometry(1,6).rotateX(-Math.PI/2),surfaced('rock',paint(0xffffff)),flags,(d,f)=>{d.position.set(f.x,.028+(f.s%.01)*.2,f.z);d.rotation.y=f.r;d.scale.set(f.s,1,f.s*.8);return f.s>.45?0xb9bcc4:0xa6a9b5;}));}

// ---- Silverpond: sand, the painted surface, and what grows round it
{const shape=(k,y,mat,order=0)=>{const pos=[0,y,0],idx=[];for(let i=0;i<=96;i++){const a=i/96*Math.PI*2,r=LAKE.radius(a)+k;pos.push(Math.cos(a)*r,y,Math.sin(a)*r);if(i)idx.push(0,i+1,i);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();const m=mesh(g,mat,LAKE.x,0,LAKE.z);m.renderOrder=order;return m;};
 shape(2.2,.012,surfaced('dirt',paint(0xe8d39a)));
 // each vertex knows how far it is from the shore, which is all the painting needs
 {const pos=[],shore=[],N=128,OVER=.2;for(let i=0;i<N;i++){const a=i/N*Math.PI*2,b=(i+1)/N*Math.PI*2,ra=LAKE.radius(a),rb=LAKE.radius(b);
   pos.push(0,0,0,Math.cos(b)*(rb+OVER),0,Math.sin(b)*(rb+OVER),Math.cos(a)*(ra+OVER),0,Math.sin(a)*(ra+OVER));shore.push(LAKE.radius((a+b)/2),-OVER,-OVER);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('shore',new THREE.Float32BufferAttribute(shore,1));mesh(g,lakeMat,LAKE.x,.034,LAKE.z);}
 const reeds=[],pads=[],pebbles=[];
 for(let i=0;i<150;i++){const a=rnd(Math.PI*.55,Math.PI*1.75)+(i%5===0?rnd(1,2.6):0),r=LAKE.radius(a)+rnd(-1.4,.4),x=LAKE.x+Math.cos(a)*r,z=LAKE.z+Math.sin(a)*r;if(Math.abs(z-DOCK.z)>4||x<DOCK.x0-8)reeds.push({x,z,h:rnd(.7,1.4)});}
 for(let i=0;i<60;i++){const a=rnd(Math.PI*.4,Math.PI*1.8),r=LAKE.radius(a)-rnd(2,6),x=LAKE.x+Math.cos(a)*r,z=LAKE.z+Math.sin(a)*r;pads.push({x,z,s:rnd(.35,.7),r:rnd(0,6)});}
 for(let i=0;i<130;i++){const a=i/130*Math.PI*2,r=LAKE.radius(a)+rnd(.2,1.6),x=LAKE.x+Math.cos(a)*r,z=LAKE.z+Math.sin(a)*r;if(!(x>-40&&Math.abs(z-DOCK.z)<3))pebbles.push({x,z,s:rnd(.2,.55),r:rnd(0,6)});}
 clutter.push(...scatter(new THREE.ConeGeometry(.05,1,5),toon(0x6f9a46,false),reeds,Object.assign((d,p,j)=>{d.position.set(p.x+(j-1)*.14,p.h*.5-j*.08,p.z+(j%2)*.12);d.scale.set(1,p.h-j*.18,1);d.rotation.z=(j-1)*.12;},{per:3})));
 clutter.push(...scatter(new THREE.CircleGeometry(1,14,.3,5.6).rotateX(-Math.PI/2),surfaced('leaf',paint(0x58a85a)),pads,(d,p)=>{d.position.set(p.x,.052,p.z);d.rotation.y=p.r;d.scale.set(p.s,1,p.s);}));
 clutter.push(...scatter(new THREE.DodecahedronGeometry(.6,0),toon(0xa4abb8),pebbles,(d,p)=>{d.position.set(p.x,p.s*.18,p.z);d.rotation.y=p.r;d.scale.set(p.s*1.3,p.s*.7,p.s);}));
 for(const p of pebbles)if(p.s>.4)addObstacle(p.x,p.z,p.s*.5);}
// ---- fishing dock
{const wood=toon(0x9a6a45),post=toon(0x6d4a35),len=DOCK.x1-DOCK.x0;
 for(let x=DOCK.x0+.3;x<DOCK.x1+.6;x+=.62)mesh(new THREE.BoxGeometry(.56,.1,DOCK.half*2),wood,x,.035,DOCK.z);
 for(let x=DOCK.x0+.2;x<=DOCK.x1-1;x+=len/5)for(const s of [-1,1]){mesh(new THREE.CylinderGeometry(.13,.15,.75,8),post,x,.3,DOCK.z+s*(DOCK.half+.05));}
 mesh(new THREE.CylinderGeometry(.22,.22,.4,10),post,DOCK.x0+.7,.3,DOCK.z-.8);addObstacle(DOCK.x0+.7,DOCK.z-.8,.22);}
function animateWater(t){paintUni.uTime.value=t%3600;}

// ================= WOODS, MEADOW TREES, RUINS =================
const trees=[],pines=[],rocks=[];
function clearOf(x,z,pad){if(hyp(x-50,z-50)<19||inSafe(x,z,5)||pathDist(x,z)<2.6+pad||lakeDist(x,z)<4)return false;
 for(const c of CAMPS)if(hyp(x-c.x,z-c.z)<7.5)return false;
 for(const c of WOODS.clearings)if(hyp(x-c.x,z-c.z)<c.r)return false;
 if(hyp(x-RUINS.x,z-RUINS.z)<RUINS.r-3)return false;if(x>-2&&x<18&&z>8&&z<30)return false;return true;}
function plant(n,x0,x1,z0,z1,pineShare){for(let tries=0,made=0;made<n&&tries<n*30;tries++){const x=rnd(x0,x1),z=rnd(z0,z1);if(!clearOf(x,z,.4))continue;
  if(trees.some(t=>(t.x-x)**2+(t.z-z)**2<9)||pines.some(t=>(t.x-x)**2+(t.z-z)**2<7))continue;
  const s=rnd(.85,1.35);if(rnd()<pineShare)pines.push({x,z,s});else trees.push({x,z,s,pink:rnd()<.28});made++;}}
plant(190,WOODS.x0,WOODS.x1,WOODS.z0,WOODS.z1,.62);
plant(170,-78,78,-78,78,.2);plant(45,18,62,-72,-24,.5);
const lobes=[[0,2.1,0,1.05],[.7,1.7,.2,.76],[-.68,1.75,.1,.78],[0,2.8,-.1,.72]];
const crownGeo=new THREE.IcosahedronGeometry(1,1),trunkGeo=new THREE.CylinderGeometry(.18,.3,1.6,7),canopy=[];
scatter(crownGeo,surfaced('leaf',toon(0xffffff)),trees,Object.assign((d,t,i)=>{const l=lobes[i];d.position.set(t.x+l[0]*t.s,l[1]*t.s,t.z+l[2]*t.s);d.scale.setScalar(l[3]*t.s);return t.pink?0xf7bfa8:0x78b24a;},{per:4}),(t,im,base)=>canopy.push({im,base,t,k:1,pine:false}));
const tiers=[[1.7,1.25,1.5],[2.55,.98,1.35],[3.35,.7,1.2]];
scatter(new THREE.ConeGeometry(1,1,8),toon(0x3f7f55),pines,Object.assign((d,t,i)=>{const l=tiers[i];d.position.set(t.x,l[0]*t.s,t.z);d.scale.set(l[1]*t.s,l[2]*t.s,l[1]*t.s);},{per:3}),(t,im,base)=>canopy.push({im,base,t,k:1,pine:true}));
const allTrees=trees.concat(pines);
scatter(trunkGeo,toon(0x8a5340),allTrees,(d,t)=>{d.position.set(t.x,.8*t.s,t.z);d.scale.setScalar(t.s);});
for(const t of allTrees){addObstacle(t.x,t.z,.5*t.s);blobs.push({x:t.x,z:t.z,s:2.9*t.s});}
for(let tries=0;rocks.length<120&&tries<3000;tries++){const x=rnd(-77,77),z=rnd(-77,77);if(!clearOf(x,z,.2))continue;rocks.push({x,z,sx:rnd(.6,1.5),sy:rnd(.4,.9),sz:rnd(.6,1.3),r:rnd(0,7)});}
scatter(new THREE.DodecahedronGeometry(.5,0),toon(0x9aa6b4),rocks,(d,o)=>{d.position.set(o.x,.18,o.z);d.scale.set(o.sx,o.sy,o.sz);d.rotation.y=o.r;});
for(const o of rocks){const r=.46*Math.max(o.sx,o.sz);addObstacle(o.x,o.z,r);blobs.push({x:o.x,z:o.z,s:r*3.4});}
// ---- ruins: archways, broken pillars, fallen logs, moss
const logs=[],pillars=[];
const ruinsFrom=scene.children.length;
{const stone=toon(0xb4b9c6),moss=toon(0x6f9d55,false),bark=toon(0x80553f),cut=surfaced('plank',toon(0xd8b184,false));
 const pillar=(x,z,h)=>{mesh(new THREE.CylinderGeometry(.52,.6,h,8),stone,x,h/2,z);mesh(new THREE.BoxGeometry(1.35,.28,1.35),stone,x,.14,z);mesh(new THREE.SphereGeometry(.56,8,5),moss,x,h,z).scale.y=.32;addObstacle(x,z,.68);blobs.push({x,z,s:2.4});pillars.push({x,z});};
 for(const [x,z,turn] of [[31,-37,.7],[46,-52,-.5],[29,-55,1.3]]){const dx=Math.cos(turn)*1.9,dz=-Math.sin(turn)*1.9;pillar(x+dx,z+dz,3);pillar(x-dx,z-dz,3);
  const arc=mesh(new THREE.TorusGeometry(1.9,.34,6,14,Math.PI),stone,x,3,z);arc.rotation.y=turn;const top=mesh(new THREE.TorusGeometry(1.9,.14,5,14,Math.PI*.55),moss,x,3.3,z);top.rotation.set(0,turn,.5);}
 for(const [x,z,h] of [[45,-40,1.4],[47,-45,2.2],[27,-46,.9],[35,-60,1.7],[42,-62,.8],[30,-42,.6]])pillar(x,z,h);
 for(const [x,z,a] of [[40,-37,.4],[-20,-42,2.1],[12,-46,1.1],[-6,-66,.2],[50,-58,2.6],[-28,-24,1.5]]){const g=new THREE.Group();g.position.set(x,.34,z);g.rotation.y=a;scene.add(g);
  const log=mesh(new THREE.CylinderGeometry(.34,.4,3.4,9),bark,0,0,0,g);log.rotation.z=Math.PI/2;for(const s of [-1,1]){const e=mesh(new THREE.CircleGeometry(s<0?.4:.34,9),cut,s*1.71,0,0,g);e.rotation.y=s*Math.PI/2;}
  mesh(new THREE.SphereGeometry(.4,8,5),moss,.5,.22,0,g).scale.set(1.6,.4,.9);
  for(let i=-1;i<=1;i++)addObstacle(x+Math.cos(a)*i*1.15,z-Math.sin(a)*i*1.15,.45);blobs.push({x,z,s:3});logs.push({x,z});}
 const mossy=[];for(let i=0;i<90;i++){const a=rnd(0,7),r=Math.sqrt(rnd())*RUINS.r;mossy.push({x:RUINS.x+Math.cos(a)*r,z:RUINS.z+Math.sin(a)*r,s:rnd(.4,.9),r:rnd(0,6)});}
 clutter.push(...scatter(new THREE.CircleGeometry(1,6).rotateX(-Math.PI/2),surfaced('rock',paint(0xffffff)),mossy,(d,f)=>{d.position.set(f.x,.015+f.s*.006,f.z);d.rotation.y=f.r;d.scale.set(f.s,1,f.s);return f.s>.65?0x9fa6ae:0x78a85a;}));}

castFrom(ruinsFrom);
// ---- grass and wildflowers, dense beside trails, camps and clearings
{const tufts=[],blooms=[];
 const patchAt=(x,z,n,spread,flowers)=>{for(let i=0;i<n;i++){const a=rnd(0,7),r=Math.sqrt(rnd())*spread,px=x+Math.cos(a)*r,pz=z+Math.sin(a)*r;if(lakeDist(px,pz)<2.4||pathDist(px,pz)<1.5||hyp(px-SAFE.x,pz-SAFE.z)<13)continue;
   tufts.push({x:px,z:pz,a:rnd(0,6.3),t:rnd(-.35,.35)});if(i<flowers)blooms.push({x:px+rnd(-.4,.4),z:pz+rnd(-.4,.4),c:[0xffffff,0xffd36b,0xf4a8c8,0xb9a4ff][blooms.length/5%4|0]});}};
 for(const p of PATHS)for(let i=2;i<p.line.length;i+=5){const s=(i%10<5?1:-1)*(p.w/2+1.4);patchAt(p.line[i][0]+s,p.line[i][1]+rnd(-1,1),22,2,3);}
 for(const c of CAMPS)for(let i=0;i<6;i++){const a=i+c.x;patchAt(c.x+Math.cos(a)*6,c.z+Math.sin(a)*6,30,2.4,4);}
 for(const c of WOODS.clearings)for(let i=0;i<7;i++){const a=i*.9;patchAt(c.x+Math.cos(a)*c.r*.7,c.z+Math.sin(a)*c.r*.7,26,2.2,5);}
 for(let i=0;i<260;i++)patchAt(rnd(-78,78),rnd(-78,78),6,1.6,1);
 clutter.push(...scatter(new THREE.ConeGeometry(.05,.3,3),toon(0x5d9c3c,false),tufts,(d,p)=>{d.position.set(p.x,.13,p.z);d.rotation.set(0,p.a,p.t);}));
 clutter.push(...scatter(new THREE.IcosahedronGeometry(.075,0),toon(0xffffff,false),blooms,(d,p)=>{d.position.set(p.x,.16,p.z);return p.c;}));}

// ================= BOUNDARY: dense treeline and rolling hills =================
{const wall=[];for(let ring=0;ring<4;ring++){const half=82+ring*4.6;for(let v=-half;v<half;v+=3.5-ring*.1)for(const [x,z] of [[v,-half],[half,v],[-v,half],[-half,-v]])wall.push({x:x+rnd(-1.3,1.3),z:z+rnd(-1.3,1.3),s:rnd(1.2,2)+ring*.12,c:[0x6ba34c,0x5c9448,0x4f8650,0x7aad55][wall.length%4]});}
 scatter(new THREE.IcosahedronGeometry(1,0),surfaced('leaf',toon(0xffffff,false)),wall,Object.assign((d,t,i)=>{const l=lobes[i];d.position.set(t.x+l[0]*t.s,l[1]*t.s*.8,t.z+l[2]*t.s);d.scale.setScalar(l[3]*t.s*1.25);return t.c;},{per:3,chunk:96}));
 const hills=[];for(let i=0;i<70;i++){const a=i/70*Math.PI*2+rnd(-.04,.04),r=(i%2?128:165)+rnd(-8,10);hills.push({x:Math.cos(a)*r,z:Math.sin(a)*r,w:rnd(20,34),h:(i%2?9:19)+rnd(-3,5),c:i%2?0x76b25c:0x5f9a78});}
 for(const h of hills)mesh(new THREE.IcosahedronGeometry(1,1),paint(h.c),h.x,-1,h.z).scale.set(h.w,h.h,h.w);}

for(const o of scene.children.slice(worldFrom))if(!statics.includes(o))statics.push(o);
scene.add(skyDome);
const shadow=(s,p)=>{const m=mesh(new THREE.PlaneGeometry(s,s),flat(0x1d3a20,.45,false,softTex),0,.04,0,p);m.rotation.x=-Math.PI/2;return m;};
// soft blob shadows, filled in once the town has added its footprints
function buildShadows(){scatter(floorQuad,flat(0x1d3a20,.42,false,softTex),blobs,(d,b)=>{d.position.set(b.x,.038,b.z);d.scale.set(b.s,1,b.s);});}

// canopies and roofs that would block the view shrink out of the way
const tall=[];
function blocking(x,z,side,reach){const sy=Math.sin(cam.yaw),cy=Math.cos(cam.yaw),dx=x-camPos.x,dz=z-camPos.z,along=dx*sy+dz*cy;return along>.8&&along<reach+3&&Math.abs(dx*cy-dz*sy)<side;}
function clearView(dt,reach){const k=Math.min(1,dt*9);
 for(let n=0;n<canopy.length;n++){const c=canopy[n],t=c.t;if(c.k===1&&Math.abs(t.x-camPos.x)+Math.abs(t.z-camPos.z)>40)continue;
  const goal=blocking(t.x,t.z,3.2,reach)?.16:1;if(c.k===goal)continue;c.k+=(goal-c.k)*k;if(Math.abs(goal-c.k)<.01)c.k=goal;
  const count=c.pine?3:4;for(let i=0;i<count;i++){if(c.pine){const l=tiers[i];dummy.position.set(t.x,l[0]*t.s*(.45+.55*c.k),t.z);dummy.scale.set(l[1]*t.s*c.k,l[2]*t.s*c.k,l[1]*t.s*c.k);}else{const l=lobes[i];dummy.position.set(t.x+l[0]*t.s*c.k,l[1]*t.s,t.z+l[2]*t.s*c.k);dummy.scale.setScalar(l[3]*t.s*c.k);}
   dummy.rotation.set(0,0,0);dummy.updateMatrix();c.im.setMatrixAt(c.base+i,dummy.matrix);}
  c.im.instanceMatrix.needsUpdate=true;}
 for(let n=0;n<tall.length;n++){const b=tall[n],goal=blocking(b.x,b.z,b.side,reach)?.3:1;b.group.scale.y+=(goal-b.group.scale.y)*k;
  // the windmill hub rides down with the tower and shrinks evenly, so its sails never skew
  if(b.hub){b.hub.position.y=b.hubY*b.group.scale.y;b.hub.scale.setScalar(b.group.scale.y);}}}

// the keeper: an articulated anime-proportioned rig built from procedural geometry
const INK=[.2,.15,.3];
function inked(m,thickness=.0018){m.userData.outlineParameters={thickness,color:INK,alpha:1};return m;}
const sided=m=>{m.side=THREE.DoubleSide;return m;};
function pivot(parent,x=0,y=0,z=0){const g=new THREE.Group();g.position.set(x,y,z);parent.add(g);return g;}
// a limb segment hanging from its joint, with a ball at the joint so bends never open a gap
function limb(parent,r0,r1,len,mat,joint=true){mesh(new THREE.CylinderGeometry(r0,r1,len,12),mat,0,-len/2,0,parent);if(joint)mesh(new THREE.SphereGeometry(r0,12,8),mat,0,0,0,parent);}
function ring(parent,r,tube,mat,y){const m=mesh(new THREE.TorusGeometry(r,tube,6,20),mat,0,y,0,parent);m.rotation.x=Math.PI/2;return m;}
const lathe=(profile,seg=18)=>new THREE.LatheGeometry(profile.map(p=>new THREE.Vector2(p[0],p[1])),seg);
// curved cloth panel hanging from y=0, bowed around the body
function panelGeo(top,bottom,len,bow){const g=new THREE.PlaneGeometry(1,len,8,5),p=g.attributes.position;g.translate(0,-len/2,0);
 for(let i=0;i<p.count;i++){const u=p.getX(i),v=-p.getY(i)/len,w=top+(bottom-top)*v;p.setXYZ(i,u*w,p.getY(i),-bow*(u*u*4)+Math.sin(u*Math.PI*3)*.012*v);}
 g.computeVertexNormals();return g;}
// tapered, flattened lock of hair swept along a curve
function lockGeo(pts,r,flatten=.45){const curve=new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(p[0],p[1],p[2]))),S=14,R=8,g=new THREE.TubeGeometry(curve,S,r,R,false),p=g.attributes.position,c=new THREE.Vector3(),v=new THREE.Vector3();
 for(let i=0;i<=S;i++){const u=i/S,k=Math.max(.04,1-Math.pow(u,1.7));curve.getPointAt(u,c);for(let j=0;j<=R;j++){const n=i*(R+1)+j;v.fromBufferAttribute(p,n).sub(c);v.z*=flatten;v.multiplyScalar(k).add(c);p.setXYZ(n,v.x,v.y,v.z);}}
 g.computeVertexNormals();return g;}
// egg-shaped head that narrows to a soft chin
function sculpt(g){const p=g.attributes.position;for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i);const t=Math.max(0,-y/.2);
  x*=1-.46*Math.pow(t,1.7);if(z<0)z*=1-.35*t;else z*=1-.12*t*t;p.setXYZ(i,x,y*1.04,z*.95);}g.computeVertexNormals();return g;}
function faceTexture(o={}){const c=document.createElement('canvas'),small=!!o.top;c.width=c.height=small?256:512;const g=c.getContext('2d');if(small)g.scale(.5,.5);g.lineCap='round';const eyes=o.iris||['#0c1650','#1d4a9c','#5ef0ff'];
 for(const s of [-1,1]){const x=256+s*98,y=284;
  g.save();g.beginPath();g.ellipse(x,y,48,54,0,0,7);g.fillStyle='#fdfbff';g.fill();g.clip();
  const iris=g.createLinearGradient(0,y-44,0,y+52);iris.addColorStop(0,eyes[0]);iris.addColorStop(.45,eyes[1]);iris.addColorStop(1,eyes[2]);
  g.fillStyle=iris;g.beginPath();g.ellipse(x-s*4,y+4,37,50,0,0,7);g.fill();
  g.fillStyle='#08103a';g.beginPath();g.ellipse(x-s*4,y+2,15,24,0,0,7);g.fill();
  g.fillStyle='#fff';g.beginPath();g.ellipse(x-18,y-18,13,16,-.4,0,7);g.fill();g.beginPath();g.arc(x+14,y+26,6,0,7);g.fill();g.restore();
  g.strokeStyle='#1c1233';g.lineWidth=17;g.beginPath();g.moveTo(x-s*48,y-26);g.quadraticCurveTo(x,y-72,x+s*55,y-30);g.stroke();
  g.lineWidth=8;g.beginPath();g.moveTo(x+s*50,y-34);g.lineTo(x+s*66,y-48);g.stroke();
  g.lineWidth=4;g.strokeStyle='#8a5a70';g.beginPath();g.moveTo(x-22,y+55);g.quadraticCurveTo(x,y+61,x+24,y+53);g.stroke();
  g.strokeStyle='#5b4a78';g.lineWidth=7;g.beginPath();g.moveTo(x-s*40,y-86);g.quadraticCurveTo(x+s*6,y-108,x+s*50,y-90);g.stroke();}
 g.strokeStyle='#d89a88';g.lineWidth=6;g.beginPath();g.moveTo(262,350);g.lineTo(254,362);g.stroke();
 g.strokeStyle='#a8465c';g.lineWidth=7;g.beginPath();g.moveTo(232,402);g.quadraticCurveTo(256,416,280,402);g.stroke();
 g.fillStyle='rgba(255,120,140,.28)';for(const x of [128,384]){g.beginPath();g.ellipse(x,356,34,15,0,0,7);g.fill();}
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=4;return t;}

function makeKeeper(){
 const root=new THREE.Group(),body=new THREE.Group();root.add(body);shadow(1.4,root);
 const materials={primary:inked(toon(0xece8fa)),trim:toon(0xe9b949,false),dark:inked(toon(0x35305c)),gem:toon(0x7fe9ff,false)};
 materials.gem.emissive.set(0x49cfe8);
 const {primary,trim,dark,gem}=materials;surfaced('cloth',primary);surfaced('cloth',dark);
 const cloth=surfaced('cloth',sided(toon(0x6f58b0,false))),mantle=surfaced('cloth',sided(toon(0x8a73cc,false))),coat=surfaced('cloth',sided(toon(0xdcd6f4,false))),skin=toon(0xffdcc8,false),hair=surfaced('hair',sided(inked(toon(0xf3efff),.0014))),under=surfaced('hair',sided(toon(0xab9fd6,false))),leather=surfaced('leather',inked(toon(0x6b4352)));
 const hips=pivot(body,0,1.06,0),torso=pivot(hips,0,0,0);
 // legs: thigh, knee pivot, cuffed traveler boot
 const legs=[-1,1].map(s=>{const hip=pivot(hips,s*.105,0,0);limb(hip,.095,.072,.5,dark);const knee=pivot(hip,0,-.5,0);limb(knee,.072,.055,.46,dark);mesh(new THREE.SphereGeometry(.084,14,10),dark,0,.01,0,knee);
  mesh(lathe([[.07,-.06],[.092,.01],[.108,.07],[.085,.08]]),primary,0,0,0,knee);ring(knee,.108,.012,trim,.07);
  mesh(new THREE.CylinderGeometry(.086,.07,.3,12),leather,0,-.36,0,knee);mesh(lathe([[.082,-.03],[.108,.03],[.1,.055],[.084,.04]]),leather,0,-.23,0,knee);ring(knee,.108,.01,trim,-.2);
  const foot=mesh(new THREE.CapsuleGeometry(.068,.11,4,10),leather,0,-.5,.055,knee);foot.rotation.x=Math.PI/2;foot.scale.set(1,1,.8);
  mesh(new THREE.BoxGeometry(.13,.025,.25),dark,0,-.548,.055,knee);return {hip,knee};});
 // pelvis, waist and chest
 const oval=(m,z)=>{m.scale.z=z;return m;};
 oval(mesh(lathe([[.001,-.1],[.14,-.07],[.165,.03],[.125,.12]]),dark,0,0,0,hips),.72);
 oval(mesh(lathe([[.13,.04],[.112,.17],[.145,.3],[.19,.43],[.185,.52],[.12,.6],[.055,.64]]),primary,0,0,0,torso),.7);
 for(const s of [-1,1]){const lapel=mesh(new THREE.BoxGeometry(.028,.34,.014),trim,s*.052,.4,.128,torso);lapel.rotation.set(-.12,0,-s*.24);
  const strap=mesh(new THREE.BoxGeometry(.03,.3,.012),dark,0,.25,.108,torso);strap.rotation.z=s*.75;}
 // sash, satchel and the hip vision diamond
 oval(mesh(new THREE.CylinderGeometry(.132,.152,.1,20),cloth,0,.1,0,torso),.76);
 oval(ring(torso,.143,.012,trim,.15),.76);oval(ring(torso,.156,.012,trim,.05),.76);
 const bag=pivot(torso,.19,-.02,.04);bag.rotation.z=.15;mesh(new THREE.BoxGeometry(.11,.13,.09),leather,0,0,0,bag);mesh(new THREE.BoxGeometry(.116,.05,.096),dark,0,.05,0,bag);mesh(new THREE.SphereGeometry(.016,8,6),trim,0,.025,.052,bag);
 const vision=pivot(torso,-.13,.03,.115);vision.rotation.y=-.6;const stone=mesh(new THREE.OctahedronGeometry(.05),gem,0,0,0,vision);stone.scale.set(.85,1.3,.55);const frame=mesh(new THREE.TorusGeometry(.058,.011,4,4),trim,0,0,0,vision);frame.scale.y=1.3;
 // short pleated tunic under split, uneven coat tails
 const pleats=lathe([[.21,-.26],[.17,-.1],[.14,.06]],32),pp=pleats.attributes.position;
 for(let i=0;i<pp.count;i++){const a=Math.atan2(pp.getX(i),pp.getZ(i)),k=1+Math.sin(a*12)*.08*Math.max(0,-pp.getY(i)*3);pp.setX(i,pp.getX(i)*k);pp.setZ(i,pp.getZ(i)*k*.85);}pleats.computeVertexNormals();
 mesh(pleats,sided(toon(0x574790,false)),0,0,0,hips);
 const tails=[[Math.PI,.62,.17,.27],[2.25,.56,.14,.22],[-2.25,.46,.14,.21],[1.25,.42,.12,.17],[-1.25,.3,.12,.16]].map(([a,len,top,bottom],i)=>{
  const turn=pivot(hips);turn.rotation.y=a;const flap=pivot(turn,0,.05,.135);const geo=panelGeo(top,bottom,len,.04);mesh(geo,coat,0,0,0,flap);
  mesh(panelGeo(bottom*.985,bottom*1.01,.035,.04),trim,0,-len+.028,.006,flap);return {flap,back:Math.max(0,-Math.cos(a)),phase:i*1.7};});
 // shoulders: capelet, folded cowl and empty armour mounts
 const mounts={shoulderL:pivot(torso,.22,.56,0),shoulderR:pivot(torso,-.22,.56,0),cape:pivot(torso,0,.56,-.15)};
 oval(mesh(lathe([[.255,.44],[.225,.5],[.155,.585],[.08,.64]],26),mantle,0,0,0,torso),.78);materials.cloth=cloth;materials.mantle=mantle;
 oval(ring(torso,.254,.01,trim,.442),.78);
 const cowl=mesh(new THREE.TorusGeometry(.105,.042,8,20),cloth,0,.635,-.025,torso);cowl.rotation.x=Math.PI/2+.28;
 const hood=mesh(new THREE.SphereGeometry(.13,14,10),cloth,0,.56,-.14,torso);hood.scale.set(1.15,.75,.55);
 mesh(new THREE.OctahedronGeometry(.032),gem,0,.565,.19,torso);
 mesh(new THREE.CylinderGeometry(.048,.055,.13,12),skin,0,.67,0,torso);
 // two-panel split cape, three hinged lengths each
 const cape=[-1,1].map(s=>{const segs=[];let parent=pivot(mounts.cape,s*.105,0,-.02);parent.rotation.y=-s*.16;
  for(let i=0;i<3;i++){const seg=i?pivot(parent,0,-.27,0):pivot(parent);mesh(panelGeo(.17+i*.035,.205+i*.035,.285,-.025),cloth,0,0,0,seg);
   if(i===2)mesh(panelGeo(.275,.28,.04,-.025),trim,0,-.255,-.006,seg);segs.push(seg);parent=seg;}return {segs,side:s};});
 // arms: shoulder and elbow pivots, flared gauntlets, hand pivot
 const arms=[-1,1].map(s=>{const shoulder=pivot(torso,s*.2,.5,0);limb(shoulder,.062,.048,.29,primary);ring(shoulder,.056,.01,trim,-.1);
  const elbow=pivot(shoulder,0,-.29,0);limb(elbow,.048,.04,.25,primary);mesh(lathe([[.044,-.25],[.058,-.17],[.088,-.08],[.07,-.07]]),dark,0,0,0,elbow);ring(elbow,.086,.01,trim,-.082);
  const hand=pivot(elbow,0,-.27,0);mesh(new THREE.SphereGeometry(.048,12,10),dark,0,-.01,0,hand).scale.set(.9,1.1,1);return {shoulder,elbow,hand};});
 // lantern staff in a socket on the right hand, so other weapons can drop in
 const weaponSocket=pivot(arms[0].hand,0,-.01,.02),staff=pivot(weaponSocket);
 const wood=inked(toon(0x4a3550),.0016);
 mesh(new THREE.CylinderGeometry(.024,.018,1.55,10),wood,0,-.02,0,staff);
 const spike=mesh(new THREE.ConeGeometry(.032,.13,8),trim,0,-.86,0,staff);spike.rotation.x=Math.PI;
 for(const y of [-.78,-.14,.14,.68,.75])ring(staff,.029,.009,trim,y);
 const cradle=mesh(new THREE.TorusGeometry(.145,.026,8,28,Math.PI*1.5),trim,0,.9,0,staff);cradle.rotation.z=Math.PI*.75;
 for(const s of [-1,1]){const tip=mesh(new THREE.ConeGeometry(.022,.09,8),trim,s*.104,1.027,0,staff);tip.rotation.z=s*.7;}
 const lantern=pivot(staff,0,.91,0),core=mesh(new THREE.OctahedronGeometry(.072),new THREE.MeshBasicMaterial({color:0xffe08a}),0,0,0,lantern);core.scale.y=1.4;
 const glow=mesh(new THREE.PlaneGeometry(.66,.66),flat(0xffc04d,.55,true,softTex),0,0,0,lantern);glow.renderOrder=3;
 // head, painted face
 const head=pivot(torso,0,.89,0);
 mesh(sculpt(new THREE.SphereGeometry(.2,32,24)),skin,0,0,0,head);
 const fg=sculpt(new THREE.SphereGeometry(.2015,32,24,Math.PI/2-1.15,2.3)),fp=fg.attributes.position,uv=fg.attributes.uv;
 for(let i=0;i<fp.count;i++)uv.setXY(i,.5+fp.getX(i)/.38,.5+fp.getY(i)/.41);
 {const m=flat(0xffffff,1,false,faceTexture());m.side=THREE.FrontSide;mesh(fg,m,0,0,0,head).renderOrder=1;}
 // hair: shell, crown tufts, swept bangs, cheek locks
 const shell=(g,m,y,z,part='crown')=>{const o=mesh(g,m,0,y,z,head);o.userData.hairPart=part;return o;};
 shell(new THREE.SphereGeometry(.222,26,16,0,Math.PI*2,0,Math.PI*.34),hair,.012,-.008).rotation.x=-.12;
 shell(new THREE.SphereGeometry(.218,26,18,Math.PI*.82,Math.PI*1.36,Math.PI*.22,Math.PI*.5),hair,.005,-.008);
 shell(new THREE.SphereGeometry(.208,22,12,Math.PI*1.05,Math.PI*.9,Math.PI*.55,Math.PI*.24),under,0,-.012,'tail');
 const lock=(pts,r,m=hair,f,part='fringe')=>{const o=mesh(lockGeo(pts,r,f),m,0,0,0,head);o.userData.hairPart=part;return o;};
 for(const [a,b,c,r] of [[[.04,.22,.06],[-.06,.19,.19],[-.17,.035,.165],.062],[[.06,.215,.07],[.02,.17,.215],[-.055,.055,.205],.05],[[.05,.22,.07],[.11,.175,.19],[.14,.045,.175],.055],[[-.04,.21,.08],[-.13,.15,.17],[-.19,-.02,.11],.045],[[.08,.205,.06],[.17,.13,.14],[.2,-.03,.08],.046]])lock([a,b,c],r);
 for(const s of [-1,1]){lock([[s*.16,.1,.1],[s*.205,-.04,.115],[s*.175,-.17,.125],[s*.19,-.31,.11]],.042);lock([[s*.18,.08,-.03],[s*.225,-.08,-.02],[s*.19,-.21,-.04]],.055,under);}
 for(let i=0;i<9;i++){const a=Math.PI*.55+i/8*Math.PI*.9,x=Math.sin(a),z=Math.cos(a);lock([[x*.07,.23,z*.08],[x*.22,.12,z*.23],[x*.23,-.07,z*.22],[x*.19,-.17-(i%2)*.05,z*.2]],.062,i%3===1?under:hair,.7,'tail');}
 lock([[-.02,.215,0],[.03,.285,-.03],[.12,.27,-.09]],.032,hair,undefined,'crown');
 // ribbon-tied ponytail, five hinged lengths
 const tie=pivot(head,0,.09,-.215);const band=mesh(new THREE.TorusGeometry(.052,.022,8,16),cloth,0,0,0,tie);band.rotation.x=.6;
 for(const s of [-1,1]){const bow=mesh(new THREE.ConeGeometry(.045,.12,4),cloth,s*.075,.015,0,tie);bow.rotation.z=s*Math.PI/2;bow.scale.z=.35;}
 const pony=[];let link=tie;for(let i=0;i<5;i++){const seg=i?pivot(link,0,-.13,0):pivot(link);const r0=[.055,.082,.072,.054,.034][i],r1=[.082,.072,.054,.034,.004][i];
  const m=mesh(new THREE.CylinderGeometry(r0,r1,.15,10),i%2?under:hair,0,-.068,0,seg);m.scale.z=.68;m.userData.hairPart='tail';pony.push(seg);link=seg;}
 // crescent circlet ornament
 const circlet=mesh(new THREE.TorusGeometry(.212,.009,6,30,Math.PI*1.1),trim,0,.085,0,head);circlet.rotation.set(Math.PI/2-.25,0,-Math.PI*.05);
 const moon=mesh(new THREE.TorusGeometry(.055,.014,6,20,Math.PI*1.35),trim,.15,.2,.1,head);moon.rotation.set(-.2,.6,-.35);
 mesh(new THREE.OctahedronGeometry(.022),gem,.15,.2,.1,head);
 scene.add(root);
 return {root,body,hips,torso,head,legs,arms,tails,cape,pony,weaponSocket,lantern,core,glow,materials,mounts};
}
const hero=makeKeeper();
hero.root.position.set(SPAWN.x,0,SPAWN.z);hero.root.rotation.y=SPAWN.facing;

// ---- posing: each frame writes joint targets, then eases every joint toward them
const J={lean:0,hipY:1,tx:2,ty:3,tz:4,hx:5,hy:6,rsx:7,rsz:8,rex:9,lsx:10,lsz:11,lex:12,rtx:13,rkx:14,ltx:15,lkx:16,wx:17,wz:18};
const want=new Float32Array(19),have=new Float32Array(19);
const motion={prev:new THREE.Vector3(SPAWN.x,0,SPAWN.z),speed:0,cape:.1,capeV:0,tail:.15,tailV:0,spin:0,sway:0,facing:SPAWN.facing};
const ease=(a,b,k)=>a+(b-a)*k;
function poseHero(dt,running){
 const h=hero.root,t=clock;want.fill(0);let rate=16,spin=0,lift=0;
 // staff held upright by default
 want[J.rsx]=-.18;want[J.rsz]=-.2;want[J.rex]=-.55;want[J.lsz]=.14;want[J.lex]=-.18;want[J.wx]=.73;want[J.wz]=.2;
 const breathe=Math.sin(t*2.2);
 if(over){rate=7;want[J.hipY]=-.47;want[J.ltx]=-1.5;want[J.lkx]=1.52;want[J.rtx]=.05;want[J.rkx]=1.55;want[J.tx]=.48;want[J.tz]=.08;want[J.hx]=.45;
  want[J.rsx]=-.75;want[J.rex]=-.5;want[J.wx]=.77;want[J.lsx]=-.25;want[J.lsz]=.3;want[J.lex]=-.4;}
 else if(storm>0){const k=1.7-storm;spin=k*22;lift=.5*Math.sin(Math.min(1,k/1.7)*Math.PI);
  want[J.rsx]=-.15;want[J.rsz]=-1.45;want[J.rex]=0;want[J.wx]=.15;want[J.wz]=1.45;want[J.lsz]=1.25;want[J.lex]=-.15;want[J.rtx]=-.35;want[J.rkx]=.8;want[J.ltx]=.15;want[J.lkx]=.45;want[J.hx]=-.1;}
 else if(dashT>0||galeT>0){rate=28;want[J.lean]=.5;want[J.hipY]=-.14;want[J.tx]=.25;want[J.hx]=-.45;want[J.rtx]=-1;want[J.rkx]=1.35;want[J.ltx]=.45;want[J.lkx]=1.1;
  want[J.rsx]=.7;want[J.rex]=-.5;want[J.wx]=1.4;want[J.lsx]=.95;want[J.lex]=-.45;}
 else{
  if(running){const p=t*11,s=Math.sin(p),c=Math.cos(p);want[J.lean]=.14;want[J.tx]=.08;want[J.ty]=s*.13;want[J.hx]=-.1;want[J.hipY]=Math.abs(c)*.07-.05;
   want[J.rtx]=-s*.8-.1;want[J.rkx]=.2+Math.max(0,c)*1.3;want[J.ltx]=s*.8-.1;want[J.lkx]=.2+Math.max(0,-c)*1.3;
   want[J.lsx]=-s*.75;want[J.lex]=-.75;want[J.rsx]=-.25+s*.22;want[J.rex]=-.75;want[J.wx]=1.15-s*.15;}
  else{want[J.hipY]=breathe*.008;want[J.tx]=breathe*.02;want[J.hx]=-breathe*.018;want[J.hy]=Math.sin(t*.55)*.14;want[J.lsz]=.14+breathe*.025;want[J.rtx]=.03;want[J.ltx]=-.04;want[J.lkx]=.06;}
  if(swing>0){rate=32;const k=1-Math.max(0,swing)/swingDur;
   want[J.rtx]=-.45;want[J.rkx]=.55;want[J.ltx]=.35;want[J.lkx]=.35;want[J.hipY]=-.07;
   if(step===2){spin=out(k)*Math.PI*2;want[J.rsx]=-.25;want[J.rsz]=-1.45;want[J.rex]=0;want[J.wx]=2.9;want[J.wz]=0;want[J.lsz]=1.1;want[J.tx]=.18;want[J.ty]=-.35;}
   else{const m=step===1?-1:1,wind=k<.3,j=wind?0:out((k-.3)/.7);
    want[J.ty]=m*(wind?-.85:-.85+j*1.6);want[J.tx]=wind?-.05:.18;want[J.hy]=-want[J.ty]*.55;
    const from=m>0?-1.35:.65,to=m>0?.65:-1.35;
    want[J.rsx]=wind?-1.15:-1.35;want[J.rsz]=ease(from,to,j);want[J.rex]=wind?-.7:-.15;want[J.wx]=wind?2.2:2.75;want[J.wz]=0;
    want[J.lsx]=.4*m;want[J.lsz]=.6;want[J.lex]=-.7;}}
 }
 if(sneaking()&&!over&&!(storm>0)&&!(dashT>0)){want[J.hipY]-=.17;want[J.tx]+=.24;want[J.hx]-=.2;want[J.rtx]-=.28;want[J.ltx]-=.28;want[J.rkx]+=.55;want[J.lkx]+=.55;}
 if(spellPose>0&&!over){rate=24;want[J.rsx]=-2.1;want[J.rsz]=-.35;want[J.rex]=-.2;want[J.wx]=2.1;want[J.lsx]=-.9;want[J.lsz]=.5;want[J.tx]=-.08;}
 const k=1-Math.exp(-rate*dt);for(let i=0;i<19;i++)have[i]+=(want[i]-have[i])*k;
 const [R,L]=hero.arms,[legR,legL]=hero.legs;
 hero.body.rotation.set(have[J.lean],spin,0);hero.body.position.y=lift;
 hero.hips.position.y=1.06+have[J.hipY];
 hero.torso.rotation.set(have[J.tx],have[J.ty],have[J.tz]);hero.torso.scale.z=1+(running||over?0:breathe*.012);
 hero.head.rotation.set(have[J.hx],have[J.hy],0);
 R.shoulder.rotation.set(have[J.rsx],0,have[J.rsz]);R.elbow.rotation.x=have[J.rex];
 L.shoulder.rotation.set(have[J.lsx],0,have[J.lsz]);L.elbow.rotation.x=have[J.lex];
 legR.hip.rotation.x=have[J.rtx];legR.knee.rotation.x=have[J.rkx];legL.hip.rotation.x=have[J.ltx];legL.knee.rotation.x=have[J.lkx];
 hero.weaponSocket.rotation.set(have[J.wx],0,have[J.wz]);
 // cloth and hair trail the real movement, on damped springs
 if(dt>.004){const dx=h.position.x-motion.prev.x,dz=h.position.z-motion.prev.z;
  motion.speed=ease(motion.speed,Math.min(2.4,hyp(dx,dz)/dt/5),Math.min(1,dt*12));
  const facing=h.rotation.y+spin,turn=Math.atan2(Math.sin(facing-motion.facing),Math.cos(facing-motion.facing))/dt;motion.facing=facing;
  motion.sway=ease(motion.sway,Math.max(-.5,Math.min(.5,turn*.035)),Math.min(1,dt*8));
  motion.spin=ease(motion.spin,storm>0?1:swing>0&&step===2?.7:0,Math.min(1,dt*7));}
 motion.prev.copy(h.position);
 const trail=.1+motion.speed*.75+motion.spin*1.15;
 motion.capeV+=((trail-motion.cape)*55-motion.capeV*9)*dt;motion.cape+=motion.capeV*dt;
 motion.tailV+=((.2+motion.speed*.85+motion.spin*1.25-motion.tail)*42-motion.tailV*7)*dt;motion.tail+=motion.tailV*dt;
 for(const c of hero.cape){c.segs[0].rotation.set(motion.cape*.55-(over?0:have[J.tx])+.04+Math.sin(t*1.9+c.side)*.025,0,c.side*(.02+motion.spin*.35)+motion.sway*.4);
  c.segs[1].rotation.x=motion.cape*.3+Math.sin(t*3.1+c.side*2)*(.035+motion.speed*.09);c.segs[2].rotation.x=motion.cape*.22+Math.sin(t*3.6+c.side*3)*(.045+motion.speed*.12);}
 for(let i=0;i<hero.pony.length;i++){const s=hero.pony[i];s.rotation.x=(i?motion.tail*.2:motion.tail*.55+.3-have[J.hx])+Math.sin(t*2.6-i*.8)*(.025+motion.speed*.07);s.rotation.z=motion.sway*(.15+i*.06)+Math.sin(t*1.7-i*.6)*.025;}
 for(const tail of hero.tails)tail.flap.rotation.x=-(.12+motion.speed*(.15+tail.back*.55)+motion.spin*1.2+(over?.75:0)+Math.max(0,-have[J.rtx],-have[J.ltx])*(1-tail.back)*.35+Math.sin(t*2.8+tail.phase)*(.02+motion.speed*.08));
 hero.lantern.position.y=.91+Math.sin(t*3)*.014;hero.core.rotation.y=t*1.4;
 const lit=spellSlots.includes('tornado')?'tornado':spellSlots.find(Boolean),key=lit&&SPELLS[lit].key,left=key?cd[key]:0,ready=left>0?0:1;
 hero.glow.material.opacity=ready?.55:.12;
 hero.materials.gem.emissiveIntensity=ready?.85+Math.sin(t*4)*.15:.08+.3*(1-left/CD[key]);
}

// ================= LANTERNS =================
// one shared build: flame r .07, pane r .12, iron ribs and caps r .17-.19, then an additive halo
const lampSpots=[],lampGlass=noLine(new THREE.MeshBasicMaterial({color:0xffd977,transparent:true,opacity:.34,depthWrite:false})),
 lampHalo=new THREE.PointsMaterial({color:0xffd977,size:1.15,map:softTex,transparent:true,opacity:.2,depthWrite:false,blending:THREE.AdditiveBlending});
lampHalo.userData.outlineParameters={visible:false};
// marks the solid parts of everything a block adds to the scene as sun-shadow casters
function castFrom(start){for(let i=start;i<scene.children.length;i++)statics.push(scene.children[i]);
 for(let i=start;i<scene.children.length;i++)scene.children[i].traverse(o=>{if(o.isMesh&&!o.isInstancedMesh&&o.material.isMeshToonMaterial&&!o.material.transparent)o.castShadow=true;});}
function joined(list){const pos=[],nor=[];for(const [geo,x,y,z] of list){const g=geo.index?geo.toNonIndexed():geo.clone();g.translate(x,y,z);
  for(const v of g.attributes.position.array)pos.push(v);for(const v of g.attributes.normal.array)nor.push(v);g.dispose();}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));return g;}
// lamps are given by the underside of the arm they hang from
function buildLanterns(flameMat){
 const rib=new THREE.BoxGeometry(.032,.32,.032),base=new THREE.CylinderGeometry(.19,.15,.055,8),roof=new THREE.CylinderGeometry(.045,.2,.11,8),
  link=new THREE.TorusGeometry(.046,.014,6,12),flame=new THREE.OctahedronGeometry(.07).scale(1,1.45,1),pane=new THREE.CylinderGeometry(.12,.12,.28,8,1,true);
 const iron=[],flames=[],panes=[],halo=[];
 for(const [x,arm,z] of lampSpots){const y=arm-.34;
  for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;iron.push([rib,x+Math.cos(a)*.165,y,z+Math.sin(a)*.165]);}
  iron.push([base,x,y-.175,z],[roof,x,y+.2,z],[link,x,y+.29,z]);
  flames.push([flame,x,y-.02,z]);panes.push([pane,x,y,z]);halo.push(x,y,z);}
 mesh(joined(iron),toon(0x4a3550,false)).castShadow=false;mesh(joined(flames),flameMat);
 mesh(joined(panes),lampGlass).renderOrder=2;
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(halo,3));const points=new THREE.Points(g,lampHalo);points.renderOrder=3;scene.add(points);
 for(const geo of [rib,base,roof,link,flame,pane])geo.dispose();}

// ================= OAKHAVEN =================
const LANDMARK={forge:{x:-12,z:42},fountain:{x:-5,z:38},herbStall:{x:9,z:35},market:{x:9.5,z:45},mill:{x:7,z:16},cottages:[]};
const spinners=[],lit=noLine(new THREE.MeshBasicMaterial({color:0xffd977})); // windows and lanterns, brightened after dark
const oakFrom=scene.children.length;
{const plaster=toon(0xf3e3c3),timber=toon(0x6d4634),thatch=toon(0xd9a94e),rock=toon(0xaab0bd),wood=toon(0x9a6a45),dark=toon(0x4a3550);
 const box=(w,h,d,m,x,y,z,p)=>mesh(new THREE.BoxGeometry(w,h,d),m,x,y,z,p);
 const group=(x,z,face)=>{const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=face;scene.add(g);return g;};
 // cobbled plaza
 const plaza=mesh(new THREE.CircleGeometry(12.5,48),surfaced('cobble',noLine(new THREE.MeshToonMaterial({color:0xbdb4b6,gradientMap:ramp}))),SAFE.x,.03,SAFE.z);plaza.rotation.x=-Math.PI/2;
 // timber and thatch cottages
 const roofShape=new THREE.Shape();roofShape.moveTo(-2.35,0);roofShape.lineTo(0,2.1);roofShape.lineTo(2.35,0);roofShape.closePath();
 const roofGeo=new THREE.ExtrudeGeometry(roofShape,{depth:5.6,bevelEnabled:false});roofGeo.translate(0,0,-2.8);
 for(const [x,z] of [[-15,31],[15,31],[-15,50],[15,49],[8,57]]){LANDMARK.cottages.push({x,z});const face=Math.atan2(SAFE.x-x,SAFE.z-z),g=group(x,z,face);
  box(4.8,2.5,3.6,plaster,0,1.25,0,g);box(5,.22,3.8,rock,0,.11,0,g);
  for(const sx of [-.9,.9])box(.16,2.48,.12,timber,sx,1.24,1.81,g);for(const sx of [-2.4,2.4])for(const sz of [-1.8,1.8])box(.22,2.48,.22,timber,sx,1.24,sz,g);box(4.95,.18,.14,timber,0,2.45,1.81,g);box(4.95,.12,.13,timber,0,1.35,1.81,g);
  for(const s of [-1,1]){const brace=box(.12,1.45,.1,timber,s*1.65,1.9,1.828,g);brace.rotation.z=s*.9;box(.8,.7,.1,timber,s*1.65,.95,1.83,g);box(.62,.52,.1,lit,s*1.65,.95,1.86,g);box(.06,.52,.11,timber,s*1.65,.95,1.87,g);box(.1,.7,.8,timber,s*2.4,1.3,0,g);box(.11,.52,.62,lit,s*2.43,1.3,0,g);}
  box(1,1.7,.14,timber,0,.85,1.865,g);mesh(new THREE.SphereGeometry(.06,8,6),thatch,.3,.85,1.965,g);
  const roof=mesh(roofGeo,thatch,0,2.5,0,g);roof.rotation.y=Math.PI/2;roof.scale.x=1.05;box(5.8,.2,.3,timber,0,4.62,0,g);box(.55,1.6,.55,rock,1.5,3.9,-.7,g);
  const ax=Math.cos(face),az=-Math.sin(face);for(const s of [-1.2,1.2])addObstacle(x+ax*s,z+az*s,2);blobs.push({x,z,s:8.6});tall.push({group:g,x,z,side:3.6});}
 // windmill: the landmark
 {const g=group(7,16,-.15),tower=new THREE.Group();g.add(tower);mesh(new THREE.CylinderGeometry(1.35,2.3,7,10),plaster,0,3.5,0,tower);mesh(new THREE.CylinderGeometry(2.36,2.4,.5,10),rock,0,.25,0,tower);
  for(const y of [2.6,5])mesh(new THREE.CylinderGeometry(2.33-y*.14,2.33-y*.14,.18,10),timber,0,y,0,tower);
  mesh(new THREE.ConeGeometry(1.8,1.8,10),surfaced('shingle',toon(0xb65b4d)),0,7.9,0,tower);box(.9,1.5,.2,timber,0,.75,2.14,tower);box(.6,.6,.2,lit,0,4,1.83,tower);
  const hub=new THREE.Group();hub.position.set(0,6.7,1.95);g.add(hub);mesh(new THREE.CylinderGeometry(.3,.3,.8,10),dark,0,0,-.2,hub).rotation.x=Math.PI/2;
  for(let i=0;i<4;i++){const arm=new THREE.Group();arm.rotation.z=i*Math.PI/2;hub.add(arm);box(.18,4.6,.14,wood,0,2.3,0,arm);box(1.05,3.3,.06,surfaced('cloth',toon(0xfff1d6)),.6,2.8,0,arm);for(let k=0;k<5;k++)box(1.15,.09,.1,wood,.58,1.25+k*.77,.042,arm);}
  spinners.push(hub);tall.push({group:tower,x:7,z:16,side:3.6,hub,hubY:6.7});addObstacle(7,16,2.4);blobs.push({x:7,z:16,s:7.5});}
 // fountain
 {const {x,z}=LANDMARK.fountain;mesh(new THREE.CylinderGeometry(2,2.15,.55,20),rock,x,.27,z);mesh(pieces([new THREE.CircleGeometry(1.75,40).rotateX(-Math.PI/2).translate(0,.57,0),new THREE.CircleGeometry(.72,28).rotateX(-Math.PI/2).translate(0,2.056,0)]),poolMat,x,0,z);
  mesh(new THREE.CylinderGeometry(.25,.4,1.5,10),rock,x,1.1,z);mesh(new THREE.CylinderGeometry(.85,.4,.3,14),rock,x,1.9,z);
  mesh(new THREE.SphereGeometry(.22,10,8),rock,x,2.2,z);mesh(pieces([0,1,2,3,4].map(i=>{const a=i*Math.PI*.4,at=(r,y)=>new THREE.Vector3(Math.cos(a)*r,y,Math.sin(a)*r);return new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(at(.7,2.06),at(1.18,2.55),at(1.3,.58)),20,.055,6);})),streamMat,x,0,z);
  addObstacle(x,z,2.2);blobs.push({x,z,s:6});}
 // market stalls with striped awnings
 const stripes=(a,b)=>canvasTex(g=>{for(let i=0;i<8;i++){g.fillStyle=i%2?a:b;g.fillRect(i*32,0,32,256);}});
 const stall=(x,z,face,a,b,goods)=>{const g=group(x,z,face);box(2.6,.85,1,wood,0,.43,0,g);box(2.75,.1,1.15,timber,0,.9,0,g);
  for(const sx of [-1.25,1.25])for(const sz of [-.55,.55])box(.1,2.3,.1,timber,sx,1.15,sz,g);
  const top=box(3,.12,1.9,surfaced('cloth',noLine(new THREE.MeshToonMaterial({map:stripes(a,b),gradientMap:ramp}))),0,2.32,.15,g);top.rotation.x=.22;
  for(let i=0;i<6;i++)mesh(new THREE.IcosahedronGeometry(.16,0),toon(goods[i%goods.length],false),-1+i*.4,1.07,(i%2)*.25-.1,g);
  const ax=Math.cos(face),az=-Math.sin(face);for(const s of [-.8,.8])addObstacle(x+ax*s,z+az*s,.85);blobs.push({x,z,s:4.4});return g;};
 const herbStall=stall(LANDMARK.herbStall.x,LANDMARK.herbStall.z,-.9,'#fff4df','#5aa56b',[0x6f9d55,0x9ccf6a,0xb9a4ff]);
 for(let i=0;i<7;i++){mesh(new THREE.ConeGeometry(.1,.42,6),surfaced('leaf',toon(i%2?0x6f9d55:0xa7884a,false)),-1.05+i*.35,1.95,.55,herbStall).rotation.x=Math.PI;}
 stall(LANDMARK.market.x,LANDMARK.market.z,-2.1,'#fff4df','#d4605c',[0xf2a23c,0xd4605c,0xffd36b]);
 // forge and anvil
 {const {x,z}=LANDMARK.forge;box(2,1.5,1.6,rock,x,.75,z);box(.9,.6,.1,noLine(new THREE.MeshBasicMaterial({color:0xff8a2e})),x,.7,z+.83);box(.7,2.2,.7,rock,x-.5,2.4,z-.3);
  box(.5,.55,.45,timber,x+2,.28,z+.6);box(.95,.22,.4,dark,x+2,.68,z+.6);mesh(new THREE.ConeGeometry(.14,.45,8),dark,x+2.66,.69,z+.6).rotation.z=-Math.PI/2;
  addObstacle(x,z,1.25);addObstacle(x+2,z+.6,.5);blobs.push({x,z,s:4},{x:x+2,z:z+.6,s:1.7});}
 // noticeboard
 {const x=5,z=42;for(const s of [-.7,.7])box(.14,1.9,.14,timber,x+s,.95,z);box(1.7,1.05,.12,wood,x,1.45,z);box(1.95,.16,.3,thatch,x,2.08,z);
  for(let i=0;i<4;i++)box(.3,.36,.03,toon(0xfff4df,false),x-.52+i*.35,1.45+(i%2)*.12,z+.08).rotation.z=(i-1.5)*.08;addObstacle(x-.45,z,.45);addObstacle(x+.45,z,.45);blobs.push({x,z,s:2.6});}
 // lantern posts and fences
 for(const [x,z] of [[-3,28],[3,28],[-10,34],[11,40],[-8,50],[6,51],[3,14],[-3,14]]){box(.14,2.3,.14,timber,x,1.15,z);box(.72,.1,.1,timber,x+.3,2.23,z);lampSpots.push([x+.58,2.18,z]);addObstacle(x,z,.22);blobs.push({x,z,s:1.1});}
 const posts=[],rails=[];
 for(const [a0,a1] of [[.35,1.1],[2.05,2.75],[3.55,4.35],[5.05,5.9]])for(let a=a0;a<a1;a+=.11){const x=SAFE.x+Math.cos(a)*18.6,z=SAFE.z+Math.sin(a)*18.6;if(pathDist(x,z)<2.6)continue;posts.push({x,z});const nx=SAFE.x+Math.cos(a+.11)*18.6,nz=SAFE.z+Math.sin(a+.11)*18.6;if(a+.11<a1&&pathDist(nx,nz)>2.6)rails.push({x:(x+nx)/2,z:(z+nz)/2,r:-Math.atan2(nz-z,nx-x),l:hyp(nx-x,nz-z)});}
 scatter(new THREE.BoxGeometry(.18,1,.18),wood,posts,(d,p)=>{d.position.set(p.x,.5,p.z);});
 scatter(new THREE.BoxGeometry(1,.1,.08),wood,rails,Object.assign((d,p,i)=>{d.position.set(p.x,.42+i*.36,p.z);d.rotation.y=p.r;d.scale.x=p.l;},{per:2}));
 for(const p of posts)addObstacle(p.x,p.z,.3);for(const p of rails){addObstacle(p.x,p.z,.3);blobs.push({x:p.x,z:p.z,s:1.2});}}

castFrom(oakFrom);
// ================= SHARED FIGURE: the keeper's build, dressed for anyone =================
// Parts that share a joint are merged into one mesh with painted vertex colours, so a village costs few draw calls
const FIG_MATS={};
function figMat(key){return FIG_MATS[key]||(FIG_MATS[key]=(()=>{const m=new THREE.MeshToonMaterial({vertexColors:true,gradientMap:ramp,side:key.startsWith('sheet')?THREE.DoubleSide:THREE.FrontSide});
 if(key.endsWith('ink'))inked(m,.0017);else m.userData.outlineParameters={visible:false};return m;})());}
function bake(root){const nodes=[];root.traverse(o=>nodes.push(o));
 for(const node of nodes){const sets=new Map();
  for(const o of node.children){const m=o.material;if(!o.isMesh||o.isInstancedMesh||o.children.length||!m.isMeshToonMaterial||m.map||m.transparent||m.emissive.getHex())continue;
   const op=m.userData.outlineParameters,key=(m.side===THREE.DoubleSide?'sheet-':'solid-')+(op&&op.visible===false?'plain':'ink');(sets.get(key)||sets.set(key,[]).get(key)).push(o);}
  for(const [key,list] of sets){const pos=[],nor=[],col=[],srf=[];
   for(const o of list){const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();o.updateMatrix();g.applyMatrix4(o.matrix);const p=g.attributes.position.array,n=g.attributes.normal.array,c=o.material.color;
    for(let i=0;i<p.length;i+=3){pos.push(p[i],p[i+1],p[i+2]);nor.push(n[i],n[i+1],n[i+2]);col.push(c.r,c.g,c.b);srf.push(o.material.userData.surf||0);}g.dispose();o.removeFromParent();}
   const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));g.setAttribute('surf',new THREE.Float32BufferAttribute(srf,1));
   node.add(new THREE.Mesh(g,figMat(key)));}}
 return root;}

// headwear families: every one hides the crown and swaps fringe and tail for the tucked set
const HAT_STYLE={straw:'brimHat',cap:'brimHat',hood:'openCrown',scarf:'openCrown'};
function showHair(figure,hatStyle){for(const g of figure.hair.full)g.visible=!hatStyle;for(const g of figure.hair.tucked)g.visible=!!hatStyle;}
// a closed, double-walled cap: inner surface, rim lip and outer surface, so it never shows inside-out
function capShell(outer,thick,theta,phiStart=0,phiLength=Math.PI*2,from=.004){const pts=[],N=8,inner=outer-thick;
 for(let i=0;i<=N;i++){const a=from+(theta-from)*i/N;pts.push(new THREE.Vector2(Math.sin(a)*inner,Math.cos(a)*inner));}
 for(let i=N;i>=0;i--){const a=from+(theta-from)*i/N;pts.push(new THREE.Vector2(Math.sin(a)*outer,Math.cos(a)*outer));}
 pts.push(pts[0].clone());return new THREE.LatheGeometry(pts,26,phiStart,phiLength);}
// a hood: a closed crown, then sides that drop behind the face
function hood(outer,material,parent,y,z){const g=new THREE.Group();g.position.set(0,y,z);parent.add(g);
 mesh(capShell(outer,.015,Math.PI*.32),material,0,0,0,g);mesh(capShell(outer,.015,Math.PI*.68,Math.PI*.3,Math.PI*1.4,Math.PI*.31),material,0,0,0,g);g.rotation.x=-.16;return g;}
function makeFigure(o){
 const root=new THREE.Group(),body=new THREE.Group();root.add(body);shadow(1.35,root);scene.add(root);
 const wide=o.wide||1,woven=m=>surfaced('cloth',m),T=c=>woven(toon(c)),P=c=>woven(toon(c,false)),S=c=>woven(sided(toon(c))),SP=c=>woven(sided(toon(c,false)));
 const skin=toon(o.skin||0xffdcc8,false),top=T(o.top),trim=toon(o.trim,false),pants=T(o.pants||0x3b3150),leather=surfaced('leather',toon(o.boots||0x6b4352)),accent=S(o.accent||o.top),hair=surfaced('hair',sided(toon(o.hair))),under=surfaced('hair',sided(toon(new THREE.Color(o.hair).multiplyScalar(.72).getHex(),false))),dark=T(0x35305c);
 const hips=pivot(body,0,1.06,0),torso=pivot(hips);
 const legs=[-1,1].map(s=>{const hip=pivot(hips,s*.105,0,0);limb(hip,.095,.072,.5,pants);const knee=pivot(hip,0,-.5,0);limb(knee,.072,.055,.46,pants);mesh(new THREE.SphereGeometry(.084,12,8),pants,0,.01,0,knee);
  mesh(new THREE.CylinderGeometry(.086,.07,.3,12),leather,0,-.36,0,knee);mesh(lathe([[.082,-.03],[.108,.03],[.1,.055],[.084,.04]]),leather,0,-.23,0,knee);ring(knee,.108,.01,trim,-.2);
  const foot=mesh(new THREE.CapsuleGeometry(.068,.11,4,10),leather,0,-.5,.055,knee);foot.rotation.x=Math.PI/2;foot.scale.set(1,1,.8);mesh(new THREE.BoxGeometry(.13,.025,.25),dark,0,-.548,.055,knee);return {hip,knee};});
 const oval=(m,z)=>{m.scale.z=z;return m;};
 oval(mesh(lathe([[.001,-.1],[.14,-.07],[.165,.03],[.125,.12]]),pants,0,0,0,hips),.72).scale.x=wide;
 const chest=oval(mesh(lathe([[.13,.04],[.112,.17],[.145,.3],[.19,.43],[.185,.52],[.12,.6],[.055,.64]]),top,0,0,0,torso),.7);chest.scale.x=wide;
 for(const s of [-1,1]){const lapel=mesh(new THREE.BoxGeometry(.028,.34,.014),trim,s*.052,.4,.132,torso);lapel.rotation.set(-.12,0,-s*.24);}
 // sash and belt pouch, as the keeper wears them
 oval(mesh(new THREE.CylinderGeometry(.134,.154,.1,20),accent,0,.1,0,torso),.76).scale.x=wide;
 ring(torso,.133,.011,trim,.15).scale.set(wide,.74,1);ring(torso,.155,.012,trim,.05).scale.set(wide,.76,1);
 const bag=pivot(torso,.19*wide,-.02,.04);bag.rotation.z=.15;mesh(new THREE.BoxGeometry(.11,.13,.09),leather,0,0,0,bag);mesh(new THREE.BoxGeometry(.116,.05,.096),dark,0,.05,0,bag);mesh(new THREE.SphereGeometry(.016,8,6),trim,0,.025,.052,bag);
 const tails=[];
 const skirt=(rows,flare,mat)=>{const g=lathe(rows,28),p=g.attributes.position;for(let i=0;i<p.count;i++){const a=Math.atan2(p.getX(i),p.getZ(i)),k=1+Math.sin(a*10)*flare*Math.max(0,-p.getY(i));p.setXYZ(i,p.getX(i)*k*wide,p.getY(i),p.getZ(i)*k*.85);}g.computeVertexNormals();return mesh(g,mat,0,0,0,hips);};
 if(o.outfit==='dress'){skirt([[.36,-.74],[.3,-.5],[.2,-.2],[.14,.08]],.09,accent);skirt([[.368,-.76],[.364,-.72]],.09,SP(o.trim));}
 else if(o.outfit==='robe'){skirt([[.3,-.9],[.24,-.5],[.18,-.1],[.14,.08]],.05,S(o.top));skirt([[.306,-.92],[.303,-.87]],.05,SP(o.trim));}
 else{skirt([[.21,-.24],[.17,-.1],[.14,.06]],.16,accent);
  if(o.outfit==='coat')for(const [a,len,t0,b0] of [[Math.PI,.55,.17,.25],[2.25,.48,.13,.2],[-2.25,.42,.13,.19]]){const turn=pivot(hips);turn.rotation.y=a;const flap=pivot(turn,0,.05,.135*wide);
    mesh(panelGeo(t0,b0,len,.04),S(o.top),0,0,0,flap);mesh(panelGeo(b0*.985,b0*1.01,.035,.04),SP(o.trim),0,-len+.028,.006,flap);tails.push(flap);}}
 if(o.apron){const a=mesh(panelGeo(.2,.3,.62,-.03),S(o.apron),0,.14,.17,torso);a.rotation.x=-.04;mesh(new THREE.BoxGeometry(.2,.17,.02),P(o.apron),0,.3,.14,torso);}
 if(o.cape){oval(mesh(lathe([[.255,.44],[.225,.5],[.155,.585],[.08,.64]],22),S(o.cape),0,0,0,torso),.78).scale.x=wide;ring(torso,.254,.01,trim,.442).scale.set(wide,.78,1);
  mesh(new THREE.OctahedronGeometry(.032),trim,0,.565,.19,torso);}
 mesh(new THREE.CylinderGeometry(.048,.055,.13,12),skin,0,.67,0,torso);
 const sleeve=o.bare?skin:top;
 const arms=[-1,1].map(s=>{const shoulder=pivot(torso,s*.2*wide,.5,0);limb(shoulder,.062,.048,.29,top);ring(shoulder,.056,.01,trim,-.1);
  const elbow=pivot(shoulder,0,-.29,0);limb(elbow,.048,.04,.25,sleeve);mesh(lathe([[.044,-.25],[.056,-.18],[.072,-.1],[.058,-.09]]),leather,0,0,0,elbow);
  const hand=pivot(elbow,0,-.27,0);mesh(new THREE.SphereGeometry(.048,12,10),skin,0,-.01,0,hand).scale.set(.9,1.1,1);return {shoulder,elbow,hand};});
 const head=pivot(torso,0,.89,0);
 mesh(sculpt(new THREE.SphereGeometry(.2,26,20)),skin,0,0,0,head);
 const fg=sculpt(new THREE.SphereGeometry(.2015,26,20,Math.PI/2-1.15,2.3)),fp=fg.attributes.position,uv=fg.attributes.uv;
 for(let i=0;i<fp.count;i++)uv.setXY(i,.5+fp.getX(i)/.38,.5+fp.getY(i)/.41);
 {const m=flat(0xffffff,1,false,faceTexture(o));m.side=THREE.FrontSide;mesh(fg,m,0,0,0,head).renderOrder=1;}
 const style=o.style||'short',worn=o.hat?HAT_STYLE[o.hat]:null,parts={full:[],tucked:[]};
 let into=head;const lock=(pts,r,m=hair,f)=>mesh(lockGeo(pts,r,f),m,0,0,0,into);
 // parts are separate groups only where they must be switched at run time (the follower)
 const part=(set,name)=>{if(!o.splitHair){into=head;return;}into=new THREE.Group();into.userData.hairPart=name;head.add(into);parts[set].push(into);};
 if(style!=='bald'){
  if(!worn){
   part('full','crown');mesh(new THREE.SphereGeometry(.222,22,12,0,Math.PI*2,0,Math.PI*.34),hair,0,.012,-.008,into).rotation.x=-.12;
   mesh(new THREE.SphereGeometry(.218,22,14,Math.PI*.82,Math.PI*1.36,Math.PI*.22,Math.PI*.5),hair,0,.005,-.008,into);
   part('full','fringe');
   for(const [a,b,c,r] of [[[.04,.22,.06],[-.06,.19,.19],[-.17,.035,.165],.06],[[.06,.215,.07],[.02,.17,.215],[-.055,.065,.205],.048],[[.05,.22,.07],[.11,.175,.19],[.15,.05,.17],.052]])lock([a,b,c],r);
   for(const s of [-1,1])lock([[s*.16,.1,.1],[s*.208,-.01,.09],[s*.19,style==='short'?-.1:-.2,.1]],.04);
   part('full','tail');
   const long=style==='long'?-.3:style==='bob'?-.17:-.08;
   for(let i=0;i<7;i++){const a=Math.PI*.58+i/6*Math.PI*.84,x=Math.sin(a),z=Math.cos(a);lock([[x*.07,.23,z*.08],[x*.22,.12,z*.23],[x*.23,-.04,z*.22],[x*.19,long-(i%2)*.04,z*.2]],.062,i%3===1?under:hair,.7);}
   if(style==='bun'){mesh(new THREE.SphereGeometry(.1,12,10),hair,0,.13,-.2,into);ring(into,.07,.018,trim,.13).position.z=-.16;}
   if(style==='braid'){for(let i=0;i<6;i++)mesh(new THREE.SphereGeometry(.07-i*.007,10,8),i%2?under:hair,.02*(i%2?1:-1),-.08-i*.095,-.21-i*.006,into);mesh(new THREE.ConeGeometry(.045,.1,8),trim,0,-.66,-.245,into).rotation.x=Math.PI;}
  }
  if(worn||o.splitHair){
   part('tucked','fringe');
   mesh(new THREE.SphereGeometry(.205,26,10,Math.PI*.08,Math.PI*.84,0,Math.PI*.345),hair,0,.004,-.002,into);
   for(const [x,dx,y] of [[-.115,-.02,.07],[-.07,-.014,.083],[-.022,-.012,.076],[.028,.014,.086],[.078,.018,.078],[.122,.018,.066]])lock([[x*.8,.15,.135],[x,.105,.181],[x+dx,y,Math.sqrt(.042-(x+dx)*(x+dx)-y*y*.4)]],.031,hair,.4);
   for(const s of [-1,1])lock([[s*.165,.125,.095],[s*.19,.01,.088],[s*.172,-.1,.09]],.028);
   part('tucked','tail');
   mesh(new THREE.SphereGeometry(.212,26,12,Math.PI*.84,Math.PI*1.32,Math.PI*.3,Math.PI*.4),hair,0,.005,-.006,into);
   const drop=style==='long'?-.24:style==='bob'?-.17:-.14;
   for(let i=0;i<7;i++){const a=Math.PI*.6+i/6*Math.PI*.8,x=Math.sin(a),z=Math.cos(a);lock([[x*.185,.02,z*.19],[x*.19,-.07,z*.195],[x*.16,drop-(i%2)*.025,z*.17]],.036,i%3===1?under:hair,.6);}
   if(worn&&style==='bun')mesh(new THREE.SphereGeometry(.075,12,10),hair,0,-.06,-.205,into);
   if(worn&&style==='braid'){for(let i=0;i<5;i++)mesh(new THREE.SphereGeometry(.06-i*.007,10,8),i%2?under:hair,.018*(i%2?1:-1),-.11-i*.09,-.2-i*.006,into);}
  }
 }
 else for(const s of [-1,1])lock([[s*.19,.03,.03],[s*.2,-.04,-.04],[s*.17,-.08,-.1]],.04);
 into=head;
 if(o.beard){const beard=P(o.beard);for(const [x,l,r] of [[0,-.33,.075],[-.07,-.27,.055],[.07,-.27,.055]])lock([[x*1.3,-.11,.155],[x*1.1,-.19,.17],[x*.6,l,.12]],r,beard,.6);lock([[-.07,-.1,.175],[0,-.085,.2],[.07,-.1,.175]],.022,beard);}
 if(o.hat==='straw'){const h=surfaced('thatch',S(o.hatColor||0xd9b56a));mesh(lathe([[.001,.212],[.11,.202],[.186,.148],[.195,.034],[.29,.004],[.372,-.02],[.38,0],[.3,.025],[.21,.05],[.2,.16],[.12,.22],[.001,.23]],22),h,0,.11,0,head);ring(head,.212,.022,trim,.17);}
 else if(o.hat==='cap'){const h=S(o.hatColor||o.accent||o.top);mesh(capShell(.245,.016,Math.PI*.36),h,0,.02,-.005,head).rotation.x=-.15;mesh(new THREE.BoxGeometry(.2,.025,.12),h,0,.125,.215,head).rotation.x=.18;}
 else if(o.hat==='hood'){const h=S(o.hatColor||o.cape||o.top);hood(.272,h,head,.008,-.012);mesh(new THREE.ConeGeometry(.09,.2,8),h,0,.11,-.27,head).rotation.x=-2;}
 else if(o.hat==='scarf'){const h=S(o.hatColor||o.accent);mesh(capShell(.248,.016,Math.PI*.38),h,0,.012,-.01,head).rotation.x=-.3;for(const s of [-1,1])mesh(new THREE.ConeGeometry(.045,.18,4),h,s*.05,-.02,-.24,head).rotation.set(2.6,0,s*.4);}
 bake(root);if(o.size)root.scale.setScalar(o.size);
 return {root,body,hips,torso,head,legs,arms,tails,hair:parts,phase:Math.random()*6,gait:Math.random()*6,look:0,lookT:1,want:new Float32Array(18),have:new Float32Array(18),speed:0,px:0,pz:0,fresh:true};}

// ---- posing: fill want[], then ease toward it; the hips follow whichever foot is lowest, so nobody floats or sinks
const Q={lean:0,tx:1,ty:2,hx:3,hy:4,rsx:5,rsz:6,rex:7,lsx:8,lsz:9,lex:10,rt:11,rk:12,lt:13,lk:14,lift:15,wx:16,wz:17};
function standPose(F,t){const w=F.want,b=Math.sin(t*2.1+F.phase);w.fill(0);
 w[Q.rsz]=-.12-b*.012;w[Q.lsz]=.12+b*.012;w[Q.rex]=w[Q.lex]=-.16;w[Q.rk]=w[Q.lk]=.05;w[Q.rt]=-.02;w[Q.lt]=-.02;w[Q.tx]=b*.012;w[Q.wx]=.55;return w;}
function measureSpeed(F,dt){const p=F.root.position,d=hyp(p.x-F.px,p.z-F.pz),raw=F.fresh||d>1.2?0:d/dt;F.fresh=false;F.px=p.x;F.pz=p.z;
 F.speed+=(raw-F.speed)*Math.min(1,dt*10);return d>1.2?0:d;}
// the stride is driven by ground covered, so feet keep pace whether strolling or sprinting
function gaitPose(F,moved){const w=F.want,size=F.root.scale.x,v=F.speed/size,run=Math.max(0,Math.min(1,(v-2.4)/2.2)),stride=(1.35+run*1.25)*size;
 F.gait+=moved/stride*Math.PI*2;const s=Math.sin(F.gait),c=Math.cos(F.gait),A=(.46+run*.36)*Math.min(1,v/1.4);
 w[Q.lean]=.03+run*.17;w[Q.ty]=s*(.06+run*.08);w[Q.hx]=-.02-run*.1;
 w[Q.rt]=-s*A-run*.1;w[Q.lt]=s*A-run*.1;
 w[Q.rk]=.08+run*.2+Math.max(0,c)*(.8+run*.4);w[Q.lk]=.08+run*.2+Math.max(0,-c)*(.8+run*.4);
 w[Q.rsx]=s*A*(.75+run*.25);w[Q.lsx]=-s*A*(.75+run*.25);w[Q.rex]=w[Q.lex]=-.28-run*.95;w[Q.lift]=run*Math.abs(c)*.08;}
function applyPose(F,dt,rate){const w=F.want,h=F.have,k=1-Math.exp(-rate*dt);for(let i=0;i<18;i++)h[i]+=(w[i]-h[i])*k;
 const [R,L]=F.arms,[a,b]=F.legs;
 F.body.rotation.x=h[Q.lean];F.torso.rotation.set(h[Q.tx],h[Q.ty],0);F.head.rotation.x=h[Q.hx];F.head.rotation.y=h[Q.hy];
 R.shoulder.rotation.set(h[Q.rsx],0,h[Q.rsz]);R.elbow.rotation.x=h[Q.rex];L.shoulder.rotation.set(h[Q.lsx],0,h[Q.lsz]);L.elbow.rotation.x=h[Q.lex];
 a.hip.rotation.x=h[Q.rt];a.knee.rotation.x=h[Q.rk];b.hip.rotation.x=h[Q.lt];b.knee.rotation.x=h[Q.lk];
 const reach=(t,k)=>.5*Math.cos(t)+.56*Math.cos(t+k);
 F.hips.position.y=Math.max(.2,reach(h[Q.rt],h[Q.rk]),reach(h[Q.lt],h[Q.lk]))+h[Q.lift];
 for(let i=0;i<F.tails.length;i++)F.tails[i].rotation.x=-(.12+Math.min(1,F.speed/5)*(i?.3:.7)+Math.max(0,-h[Q.rt],-h[Q.lt])*(i?.3:0)+Math.sin(clock*2.8+i*1.7)*.025);}
// ================= TOWNSFOLK =================
// held things are made once per person and only shown while in use
function makeProp(kind){const g=new THREE.Group(),wood=surfaced('plank',toon(0x8a5a3c)),iron=surfaced('metal',toon(0x9aa3b8)),straw=surfaced('thatch',toon(0xd9b56a));
 if(kind==='broom'){mesh(new THREE.CylinderGeometry(.018,.018,1.25,6),wood,0,-.2,0,g);mesh(new THREE.ConeGeometry(.12,.3,8),straw,0,-.94,0,g);}
 else if(kind==='hammer'){mesh(new THREE.CylinderGeometry(.022,.022,.42,6),wood,0,-.14,0,g);mesh(new THREE.BoxGeometry(.09,.1,.2),iron,0,-.36,0,g);}
 else if(kind==='hatchet'){mesh(new THREE.CylinderGeometry(.022,.022,.5,6),wood,0,-.17,0,g);mesh(new THREE.BoxGeometry(.04,.13,.17),iron,0,-.38,.07,g);}
 else if(kind==='book'){mesh(new THREE.BoxGeometry(.24,.03,.18),toon(0x8f4b45),0,-.04,.05,g);mesh(new THREE.BoxGeometry(.22,.02,.16),toon(0xfff4df,false),0,-.015,.05,g);}
 else if(kind==='basket'){mesh(new THREE.CylinderGeometry(.14,.1,.14,12),straw,0,-.14,0,g);ring(g,.11,.014,wood,-.07).rotation.x=0;for(let i=0;i<3;i++)mesh(new THREE.IcosahedronGeometry(.055,0),toon([0xf2a23c,0x9ccf6a,0xd4605c][i],false),-.06+i*.06,-.06,0,g);}
 else if(kind==='ladle'){mesh(new THREE.CylinderGeometry(.016,.016,.55,6),wood,0,-.2,0,g);mesh(new THREE.SphereGeometry(.06,8,6),iron,0,-.48,0,g);}
 return bake(g);}
function holdProp(v,kind){if(v.held===kind)return;v.held=kind;for(const k in v.props)v.props[k].visible=false;if(!kind)return;
 let g=v.props[kind];if(!g){g=v.props[kind]=makeProp(kind);v.p.arms[0].hand.add(g);}g.visible=true;}
// one pose per pastime; t is the person's own clock so neighbours never move in step
function actPose(F,act,t){const w=standPose(F,t);
 if(act==='sweep'){const s=Math.sin(t*2.6);w[Q.tx]=.28;w[Q.ty]=s*.35;w[Q.rsx]=-.55+s*.2;w[Q.rex]=-.5;w[Q.lsx]=-.85+s*.2;w[Q.lex]=-.8;w[Q.lsz]=-.25;w[Q.wx]=.75;w[Q.hx]=.2;}
 else if(act==='hammer'||act==='chop'){const u=(t*1.15)%1,up=u<.6?u/.6:u<.74?1-(u-.6)/.14:0;w[Q.rsx]=-.55-up*1.7;w[Q.rex]=-.5-up*.5;w[Q.tx]=.32-up*.3;w[Q.lsx]=act==='chop'?-.5-up*1.3:-.5;w[Q.lex]=-.8;w[Q.rt]=-.3;w[Q.rk]=.4;w[Q.lt]=.28;w[Q.lk]=.3;w[Q.wx]=2.3;w[Q.hx]=.22;}
 else if(act==='garden'){const s=Math.sin(t*3.2);w[Q.rt]=-1.5;w[Q.rk]=1.5;w[Q.lt]=.05;w[Q.lk]=1.57;w[Q.tx]=.5;w[Q.rsx]=-.95+s*.2;w[Q.rex]=-.25;w[Q.lsx]=-.6-s*.12;w[Q.lex]=-.8;w[Q.hx]=.2;}
 else if(act==='sit'||act==='read'){w[Q.rt]=-1.52;w[Q.rk]=1.45;w[Q.lt]=-1.48;w[Q.lk]=1.38;w[Q.rsx]=w[Q.lsx]=-.5;w[Q.rex]=w[Q.lex]=-.85;w[Q.tx]=.05;
  if(act==='read'){w[Q.rsx]=w[Q.lsx]=-.75;w[Q.rex]=w[Q.lex]=-1.15;w[Q.rsz]=.14;w[Q.lsz]=-.14;w[Q.hx]=.35;w[Q.wx]=1.2;}else w[Q.hx]=Math.sin(t*.7)*.1;}
 else if(act==='stir'){w[Q.rsx]=-.95+Math.sin(t*3)*.18;w[Q.rsz]=-.18+Math.cos(t*3)*.18;w[Q.rex]=-.75;w[Q.lsx]=-.3;w[Q.lex]=-1.1;w[Q.tx]=.18;w[Q.wx]=.9;w[Q.hx]=.28;}
 else if(act==='chat'){const a=Math.max(0,Math.sin(t*1.3)),b=Math.max(0,Math.sin(t*.9+2));w[Q.rsx]=-.25-a*.7;w[Q.rex]=-.5-a*.8+Math.sin(t*5)*a*.2;w[Q.lsx]=-b*.4;w[Q.lex]=-.2-b*.9;w[Q.hx]=Math.sin(t*3.1)*.06*a;w[Q.ty]=Math.sin(t*.6)*.12;}
 else if(act==='hang'){const s=Math.sin(t*1.8);w[Q.rsx]=-2.35+s*.25;w[Q.lsx]=-2.35-s*.25;w[Q.rex]=w[Q.lex]=-.3;w[Q.hx]=-.25;}
 else if(act==='wave'){w[Q.rsx]=-.3;w[Q.rsz]=-2.45+Math.sin(t*8)*.25;w[Q.rex]=-.5;}
 else if(act==='carry'){w[Q.rsx]=-.55;w[Q.rex]=-1.05;w[Q.wx]=.55;}
 else{w[Q.hx]=Math.sin(t*.8)*.05;w[Q.tx]+=Math.sin(t*.45)*.025;}
 return w;}
const ACT_PROP={sweep:'broom',hammer:'hammer',chop:'hatchet',read:'book',stir:'ladle',carry:'basket'};
function makeResident(v){v.p=makeFigure(v.look);v.props={};v.held=null;v.g=v.p.root;v.lx=v.lz=v.jam=0;v.phase=Math.random()*6|0;v.t=Math.random()*9;v.pause=0;v.say=2+Math.random()*9;v.saying=0;v.stuck=0;v.wave=0;v.greet=0;v.took=0;v.leg=-1;v.path=null;v.hop=0;v.retried=false;return v;}

const SPECIALISTS=[
 {name:'Bram',role:'Blacksmith',icon:'M3 7h18v3c-3 0-5 1-6 3v3h3v4H6v-4h3v-3C8 11 6 10 3 10z',x:-9.2,z:44.2,face:1.9,act:'hammer',aim:[-10,42.6],
  look:{skin:0xe9b896,top:0x8f4b45,accent:0x5a3a46,trim:0xe9b949,hair:0x4b2e2a,style:'short',wide:1.2,apron:0x8a5a3c,bare:true,beard:0x4b2e2a,iris:['#3a1c10','#8a4a22','#e8a25a'],size:1.04},
  lines:['Careful of the anvil, it bites back. Ha! Kidding. Mostly.','That crescent on your staff is good work. Not mine, which is the only fault I find.','Bring Gold to the forge and we will talk about something sharper.']},
 {name:'Wren',role:'Herbalist',icon:'M12 21c-1-6 1-11 8-15 1 8-2 13-8 15zm-1-3C5 17 3 13 4 8c5 1 8 4 7 10z',x:7.2,z:36.6,face:-.9,act:'stir',
  look:{top:0x4f8a6b,accent:0x3f7058,trim:0xfff1d0,hair:0xc46a3c,style:'braid',outfit:'dress',apron:0xf3e3c3,hat:'straw',iris:['#10301c','#2f7a4a','#a8ffb0']},
  lines:['Mind the drying racks. Three days of mint hang up there.','The herbs by the fallen logs glow when they are ready. The sprouts think they are snacks.','Gather what you can. I will find a use for every leaf.']},
 {name:'Iolen',role:'Arcanist Elder',icon:'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z',x:-7.6,z:39.6,face:1.3,act:'read',
  look:{skin:0xf1cdb8,top:0x5b4a9c,accent:0x473880,trim:0x8ff3ff,hair:0xeeeaf6,style:'long',outfit:'robe',cape:0x7a66c0,beard:0xeeeaf6,iris:['#241050','#6a48c8','#d8c0ff'],size:1.03},
  lines:['The mill turns, so the valley still breathes. Keep it at your back to find home.','Something old and green sits in the northern courtyard. It has grown a crown.','Your lantern sings when the storm is gathered. Listen for it.']}];
for(const s of SPECIALISTS){makeResident(s);s.p.root.position.set(s.x,0,s.z);s.p.root.rotation.y=s.aim?Math.atan2(s.aim[0]-s.x,s.aim[1]-s.z):s.face;}

// each entry in a round is [x, z, pastime, seconds, face-x, face-z]
const VILLAGERS=[
 {name:'Pim',look:{top:0xd8894a,accent:0x8a5a3c,trim:0x6d4634,pants:0x55435e,hair:0x2f2638,style:'short',outfit:'tunic',hat:'cap',hatColor:0x6d4634,size:.93},pace:1.6,
  says:['Mill is quick today!','Smells like bread.','Lovely lantern.'],lines:['I spotted nine sprouts by the glade once. Then I ran.','The dock is the best seat in the valley.'],
  round:[[-3,45,'sweep',9],[2.5,33,'idle',3],[6,39,'carry',2],[2,47.5,'chat',6,3.2,48],[-9,35,'sweep',7]]},
 {name:'Tansy',look:{skin:0xf6cfae,top:0x6a8fd0,accent:0x5576b4,trim:0xfff1d0,hair:0xf0c46a,style:'bun',outfit:'dress',apron:0xfff1d0},pace:1.25,
  says:['Fresh peaches!','Hello, keeper!','What a sky.'],lines:['Stay on the trails and you will not get lost.','Wren trades gossip for herbs. It is a fair deal.'],
  round:[[7.8,44,'carry',8,9.5,45],[3.2,48,'chat',7,2,47.5],[-4,35.5,'idle',4,-5,38],[6,34,'carry',5,9,35]]},
 {name:'Odo',look:{skin:0xc98f68,top:0x7a9a52,accent:0x5d7a3e,trim:0xe9b949,pants:0x5d4a38,hair:0x8a6a55,style:'short',outfit:'coat',hat:'straw',hatColor:0xb98a52,wide:1.08},pace:1.15,
  says:['Fence needs mending.','Fine evening.','Watch the ruins.'],lines:['Those arches were here before the village. The moss too, I think.','If a sprout turns amber, get out of its road.'],
  round:[[-1,26,'hammer',8,-3,26],[-4,49,'idle',5],[-9,35,'chop',6,-10,34],[1.5,42,'idle',3]]}];
VILLAGERS.forEach(v=>{makeResident(v);v.goal=0;v.p.root.position.set(v.round[0][0],0,v.round[0][1]);v.left=v.round[0][3]*(.3+Math.random());v.state='act';});

// ---- Fernhollow's people: each with a trade, a wardrobe and a round of their own
const HOLLOW={x:50,z:50,r:17};
const NEIGHBOURS=[
 {name:'Maren',role:'Weaver',look:{skin:0xf3c6a2,top:0xa8577e,accent:0x86436a,trim:0xffd9a0,hair:0x5a2f2a,style:'bun',outfit:'dress',hat:'scarf',hatColor:0xe9b949},pace:1.2,
  says:['Dry at last.','Mind the sheets.','Blue, I think.'],feast:'Your herbs took the dye beautifully.',lines:['I dye with bramble skins. Do not tell Hew, he wanted them for pie.','Every blanket in Fernhollow started on my loom.'],
  round:[[55,55.6,'hang',9,55,57],[52.6,47.6,'chat',7,53.8,47],[46.6,54,'sit',10,50,50],[55,55.6,'hang',7,55,57]]},
 {name:'Cob',role:'Woodcutter',look:{skin:0xd9a074,top:0x9a5a3c,accent:0x6b4352,trim:0xf0d9a0,pants:0x4a5068,hair:0x3b2a24,style:'short',outfit:'tunic',beard:0x3b2a24,hat:'cap',hatColor:0x3f6a58,wide:1.18,bare:true,size:1.07},pace:1.35,
  says:['Good dry ash, this.','Heads up!','Stack it high.'],feast:'I squared those boards myself. Sit on them gently.',lines:['Fallen branches do me fine. I leave the living trees be.','A keeper with a lit staff never gets lost at dusk. Handy, that.'],
  round:[[42.6,49.6,'chop',12,41.4,49.4],[46,45.5,'carry',2],[53,53,'carry',4,50,50],[46.8,47.4,'idle',4,50,50]]},
 {name:'Lissa',role:'Gardener',look:{skin:0xb97e5a,top:0x5f9a6a,accent:0x4a7a54,trim:0xfff1d0,pants:0x6b5448,hair:0x2a1f2e,style:'braid',outfit:'tunic',apron:0xc9a06a,hat:'straw'},pace:1.3,
  says:['Grow, you.','Beans are up!','Slugs again.'],feast:'Every bean the slugs missed went in the pot.',lines:['Sprouts are cousins of nothing in my beds, whatever Orla says.','Plant after the mill bell and the roots take faster.'],
  round:[[55.6,46.2,'garden',11,56.6,45.4],[57,48.6,'garden',8,58,48],[50.6,52.2,'idle',3,50,50],[53.2,47.4,'chat',6,52.4,47.8]]},
 {name:'Hew',role:'Baker',look:{skin:0xf0c2a0,top:0xe8dcc4,accent:0xb65b4d,trim:0xb65b4d,pants:0x5a5068,hair:0x8a5a3c,style:'bald',outfit:'tunic',apron:0xfff6e4,beard:0x8a5a3c,wide:1.28},pace:1.05,
  says:['Crust is singing.','Ten loaves!','Hot, hot.'],feast:'Two loaves a bench. Do not argue with the baker.',lines:['Come by at dawn. The first loaf goes to whoever is up.','Cob brings the ash, I bring the bread. Fair trade.'],
  round:[[43.8,56,'stir',12,42.6,56.6],[47.4,53.8,'carry',4,50,50],[48,47,'chat',6,46.8,47.4],[43.8,56,'stir',9,42.6,56.6]]},
 {name:'Orla',role:'Storyteller',look:{skin:0xe8bd9e,top:0x6a5a8c,accent:0x4f426e,trim:0xf0d9ff,hair:0xd8d2e4,style:'bob',outfit:'robe',cape:0x8a5a7a,size:.94},pace:.85,
  says:['Once, long ago...','Sit a while.','Mm. Yes.'],feast:'You see? Nobody sits alone at sunset now.',lines:['Before the lantern keepers, the valley went dark at sunset. People sang to find each other.','The old courtyard was a garden once. Whatever grew there never stopped.'],
  round:[[53.8,47,'read',16,50,50],[50,53,'idle',4,50,50],[46.6,54,'sit',12,50,50]]},
 {name:'Nib',role:'Errand runner',look:{skin:0xd29a72,top:0xe07a4f,accent:0x3f7f8c,trim:0xfff1d0,pants:0x3f5478,hair:0x6b3f34,style:'short',outfit:'tunic',size:.72},pace:3.6,
  says:['Race you!','Found a beetle!','Coming through!'],feast:'I ran round the table eleven times!',lines:['I can run around the whole village before Hew says bread.','Is your spirit friend ticklish?'],
  round:[[47,45,'idle',1.5],[55,51,'wave',1.5],[49,57,'idle',1],[44,51,'garden',3],[52.6,46,'idle',1]]},
 {name:'Sela',role:'Fletcher',look:{skin:0x9a664a,top:0x3f6a8c,accent:0x34546e,trim:0xf0b954,pants:0x4a3f52,hair:0x1f1a28,style:'long',outfit:'coat',cape:0x5a8a6a},pace:1.55,
  says:['Straight grain.','Nearly true.','Good feather.'],feast:'Good light to fletch by. I could stay out here all night.',lines:['Bram sells the bows. I only make the arrows fly straight.','Your companion holds a shaft well. Better than most.'],
  round:[[45.2,43.8,'hammer',10,44.4,42.8],[49.4,46.6,'idle',3,50,50],[58,53,'carry',4,59,54],[45.2,43.8,'sit',7,50,50]]},
 {name:'Dunn',role:'Lamplighter',look:{skin:0xe2ab82,top:0x56607a,accent:0xd9a441,trim:0xffd977,pants:0x343a52,hair:0xa8642f,style:'short',outfit:'coat',hat:'hood',hatColor:0x56607a,size:1.02},pace:1.4,
  says:['Wick is trimmed.','Light by dusk.','All lit.'],feast:'Two strings more to light. My favourite part of the day.',lines:['Eight lamps, every evening. You carry a finer one than any of mine.','If the far road goes dim, follow the chimney smoke home.'],
  round:[[44.5,45.5,'hang',4,44,44.8],[56,44.8,'hang',4,56.6,44.2],[57.5,55,'hang',4,58.2,55.6],[44,56.5,'idle',3,50,50],[50.8,47.8,'chat',6,50,50]]}];
for(const v of NEIGHBOURS){makeResident(v);v.goal=0;v.p.root.position.set(v.round[0][0],0,v.round[0][1]);v.left=v.round[0][3]*(.3+Math.random());v.state='act';v.local=true;VILLAGERS.push(v);}

const turnFigure=(p,a,dt,rate)=>{const d=a-p.root.rotation.y;p.root.rotation.y+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*rate);};
// ---- routes: a short grid search around the fountain, the well and the walls, worked out once per errand
const STEP_=.55,HEADS=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
const clearLine=(a,b,c,d)=>{const n=Math.ceil(hyp(c-a,d-b)/.25);for(let i=1;i<n;i++)if(blockedAt(a+(c-a)*i/n,b+(d-b)*i/n,.33))return false;return true;};
function route(fx,fz,tx,tz,spare=7){if(clearLine(fx,fz,tx,tz))return [[tx,tz]];
 const x0=Math.min(fx,tx)-spare,z0=Math.min(fz,tz)-spare,W=Math.ceil((Math.abs(tx-fx)+spare*2)/STEP_)+1,H=Math.ceil((Math.abs(tz-fz)+spare*2)/STEP_)+1,N=W*H;
 const cost=new Float32Array(N).fill(1e9),from=new Int32Array(N).fill(-1),done=new Uint8Array(N);
 const start=Math.round((fz-z0)/STEP_)*W+Math.round((fx-x0)/STEP_),gi=Math.round((tx-x0)/STEP_),gj=Math.round((tz-z0)/STEP_),goal=gj*W+gi;
 const open=[start];cost[start]=0;const rest=c=>hyp(c%W-gi,(c/W|0)-gj);
 while(open.length){let best=0;for(let k=1;k<open.length;k++)if(cost[open[k]]+rest(open[k])<cost[open[best]]+rest(open[best]))best=k;
  const c=open[best];open[best]=open[open.length-1];open.pop();if(c===goal)break;if(done[c])continue;done[c]=1;const i=c%W,j=c/W|0;
  for(const [di,dj] of HEADS){const a=i+di,b=j+dj;if(a<0||b<0||a>=W||b>=H)continue;const n=b*W+a;if(done[n])continue;const g=cost[c]+(di&&dj?1.414:1);
   if(g>=cost[n]||(n!==goal&&blockedAt(x0+a*STEP_,z0+b*STEP_,.36)))continue;cost[n]=g;from[n]=c;open.push(n);}}
 if(from[goal]<0)return [[tx,tz]];
 const cells=[[tx,tz]];for(let c=from[goal];c>=0&&c!==start;c=from[c])cells.push([x0+(c%W)*STEP_,z0+(c/W|0)*STEP_]);cells.reverse();
 // keep only the corners that matter
 const path=[];let ax=fx,az=fz;for(let i=0;i<cells.length;){let j=cells.length-1;while(j>i&&!clearLine(ax,az,cells[j][0],cells[j][1]))j--;path.push(cells[j]);[ax,az]=cells[j];i=j+1;}
 return path;}
// a chosen spot that falls inside a wall or a post is shifted to the nearest open ground
function freeSpot(spot){for(let r=0;r<=1.6;r+=.2)for(let k=0;k<12;k++){const x=spot[0]+Math.sin(k*.5236)*r,z=spot[1]+Math.cos(k*.5236)*r;if(!blockedAt(x,z,.36)){spot[0]=x;spot[1]=z;return;}}}

function updateResident(v,dt){const p=v.p,q=p.root.position,h=hero.root.position,dk=hyp(q.x-h.x,q.z-h.z),close=dk<2.8&&!over;
 // far out of sight, a townsperson only thinks every fourth frame
 if(dk>60){v.lag=(v.lag||0)+dt;if((v.tick=(v.tick||0)+1)%4)return;dt=Math.min(.1,v.lag);v.lag=0;}else v.lag=0;v.t+=dt;
 if(v.state==='act'&&v.pause<=0){const s=v.round[v.goal];if(hyp(s[0]-q.x,s[1]-q.z)>.7){v.state='walk';v.leg=-1;v.took=0;}}
 p.root.visible=dk<52;let act='idle',walking=false;
 const spot=v.round[v.goal];
 if(v.pause>0){v.pause-=dt;}
 else if(close&&v.state==='walk'){}
 else if(v.state==='walk'){if(v.leg!==v.goal){freeSpot(spot);v.leg=v.goal;v.path=v.scheduled||v.shopkeeper?townRoute(q.x,q.z,spot[0],spot[1]):spot.length>6?[...route(q.x,q.z,spot[6],spot[7]),[spot[0],spot[1]]]:route(q.x,q.z,spot[0],spot[1]);v.hop=0;if(!v.retried){v.took=0;v.limit=hyp(spot[0]-q.x,spot[1]-q.z)/v.pace*2+12;}}
  const dx=spot[0]-q.x,dz=spot[1]-q.z,d=hyp(dx,dz);let next=v.path[v.hop];if(v.hop<v.path.length-1&&hyp(next[0]-q.x,next[1]-q.z)<.35)next=v.path[++v.hop];
  v.took+=dt;if(d<.3){v.state='act';v.left=spot[3]*(.8+Math.random()*.5);v.stuck=0;v.leg=-1;v.retried=false;}
  else{const px=q.x,pz=q.z,a=walkFoe(v,next[0],next[1],v.pace,dt);pushOut(q,.34);dryStep(q,px,pz);turnFigure(p,a,dt,9);walking=true;
   v.stuck=hyp(q.x-px,q.z-pz)<v.pace*dt*.45?v.stuck+dt:Math.max(0,v.stuck-dt*.3);
   // boxed in: give up on this errand and try the next
   if(v.stuck>1.5&&!v.retried){v.retried=true;v.leg=-1;v.stuck=0;}
   if(v.stuck>3.5||v.took>v.limit){v.stuck=v.took=0;v.goal=(v.goal+1)%v.round.length;v.leg=-1;v.retried=false;}}}
 else{act=spot[2];if(spot.length>4&&hyp(spot[0]-q.x,spot[1]-q.z)<.8)turnFigure(p,Math.atan2(spot[4]-q.x,spot[5]-q.z),dt,5);
  if((v.left-=dt)<=0){v.goal=(v.goal+1)%v.round.length;v.state='walk';v.took=0;}}
 q.y=standHeight(q.x,q.z);syncStall(v);
 // people notice the keeper: they turn their heads, and wave on first meeting
 if(close){if(!v.greet){v.greet=1;v.wave=1.6;}}else if(dk>7)v.greet=0;
 if(v.wave>0)v.wave-=dt;
 const seated=act==='sit'||act==='read'||act==='garden';
 if(talking&&talking.who===v){act=seated?act:'chat';walking=false;}
 else if(close&&!seated&&v.wave>0){act='wave';turnFigure(p,Math.atan2(h.x-q.x,h.z-q.z),dt,6);}
 animateResident(v,act,walking,dt,close?Math.atan2(h.x-q.x,h.z-q.z):null);
 v.say-=dt;if(v.say<=0){v.saying=3;v.line=v.says[Math.random()*v.says.length|0];v.say=10+Math.random()*9;}v.saying=Math.max(0,v.saying-dt);}
function animateResident(v,act,walking,dt,toward){const p=v.p;if(!p.root.visible||!(dt>0)){p.fresh=true;return;}
 const moved=measureSpeed(p,dt),going=walking||p.speed>.25;
 if(going){standPose(p,v.t);gaitPose(p,moved);if(act==='carry'||v.held==='basket'&&v.round[v.goal][2]==='carry'){p.want[Q.rsx]=-.5;p.want[Q.rex]=-1.05;}}
 else actPose(p,act,v.t);
 holdProp(v,going?(v.round&&v.round[v.goal][2]==='carry'?'basket':null):ACT_PROP[act]||null);
 p.lookT-=dt;if(p.lookT<=0){p.lookT=2+Math.random()*3.5;p.look=(Math.random()-.5)*1.1;}
 let gaze=going?0:p.look;if(toward!==null){const d=toward-p.root.rotation.y,a=Math.atan2(Math.sin(d),Math.cos(d));if(Math.abs(a)<1.5)gaze=a*.85;}
 p.want[Q.hy]=gaze;applyPose(p,dt,going?16:8);
 p.torso.scale.z=1+Math.sin(v.t*2+p.phase)*.012;
 // a held tool rides the grip at the angle its pastime wants
 if(v.held&&v.props[v.held])v.props[v.held].rotation.x=v.held==='basket'?-(p.have[Q.rsx]+p.have[Q.rex]):v.held==='book'?-(p.have[Q.rsx]+p.have[Q.rex]):p.have[Q.wx]-.55;}
const RESIDENTS=[...SPECIALISTS,...VILLAGERS];
function updateTown(dt){
 for(let i=0;i<spinners.length;i++)spinners[i].rotation.z-=dt*.7;
 for(let i=0;i<SPECIALISTS.length;i++)updateResident(SPECIALISTS[i],dt);
 for(let i=0;i<VILLAGERS.length;i++)updateResident(VILLAGERS[i],dt);
 // neighbours give each other space
 for(let i=0;i<RESIDENTS.length;i++){const a=RESIDENTS[i];if(a.state!=='walk')continue;const q=a.p.root.position;for(let j=0;j<RESIDENTS.length;j++){const b=RESIDENTS[j];if(i===j||(b.state==='act'&&b.round[b.goal].length>6))continue;const r=b.p.root.position,dx=q.x-r.x,dz=q.z-r.z,d=hyp(dx,dz);
   if(d<.85&&d>0){const push=(.85-d)*Math.min(1,dt*8);q.x+=dx/d*push;q.z+=dz/d*push;}}}
 updateSmoke(dt);}

// ================= FERNHOLLOW =================
const smoke=[];
const fernFrom=scene.children.length;
{const rock=toon(0xaab0bd),timber=toon(0x6d4634),wood=toon(0x9a6a45),dark=toon(0x4a3550),cream=toon(0xfff1d6),soil=toon(0x7a5238),leaf=toon(0x6f9d55,false),path_=paint(0xd8b988);
 const box=(w,h,d,m,x,y,z,p)=>mesh(new THREE.BoxGeometry(w,h,d),m,x,y,z,p);
 const group=(x,z,face)=>{const g=new THREE.Group();g.position.set(x,0,z);g.rotation.y=face;scene.add(g);return g;};
 const green=mesh(new THREE.CircleGeometry(10.5,44),path_,HOLLOW.x,.026,HOLLOW.z);green.rotation.x=-Math.PI/2;
 const HOUSES=[ // angle round the green, width, wall, roof, shutters
  [0,4.6,0xf6e2bd,0x8a5aa8,0x5a9a8a],[52,5.2,0xf2d3c0,0xb65b4d,0x4f6aa8],[104,4.2,0xe4ecd2,0xd9a94e,0xa8577e],
  [156,4.8,0xf3e3c3,0x4f8a8c,0xc4603c],[200,4.2,0xdfe6f2,0xc9724a,0x5f8a4a],[312,4.8,0xf7ead0,0x6a7ab8,0xb65b4d]];
 HOUSES.forEach(([deg,w,wall,roofC,shut],n)=>{const a=deg*Math.PI/180,x=HOLLOW.x+Math.cos(a)*13.2,z=HOLLOW.z+Math.sin(a)*13.2,face=Math.atan2(HOLLOW.x-x,HOLLOW.z-z),g=group(x,z,face);
  const plaster=surfaced('plaster',toon(wall)),roofM=surfaced('shingle',toon(roofC)),shutter=surfaced('plank',toon(shut)),half=w/2,H=n%2?2.75:2.45;
  box(w,H,3.4,plaster,0,H/2,0,g);box(w+.2,.34,3.6,rock,0,.17,0,g);
  for(const sx of [-half,half])for(const sz of [-1.7,1.7])box(.18,H-.02,.18,timber,sx,H/2-.01,sz,g);box(w+.1,.16,.14,timber,0,H-.04,1.72,g);
  // arched entry, step and porch hood
  box(1,1.55,.12,shutter,0,.8,1.72,g);mesh(new THREE.CircleGeometry(.5,16,0,Math.PI),shutter,0,1.575,1.785,g);mesh(new THREE.TorusGeometry(.56,.07,8,18,Math.PI),timber,0,1.575,1.77,g);
  for(const s of [-1,1])box(.12,1.6,.16,timber,s*.56,.8,1.74,g);mesh(new THREE.SphereGeometry(.055,8,6),cream,.3,.85,1.82,g);box(1.4,.14,.55,rock,0,.07,2.05,g);
  for(const s of [-1,1]){const wx=s*(half*.62+.12);box(.82,.76,.08,timber,wx,1.35,1.72,g);box(.64,.58,.08,lit,wx,1.35,1.75,g);box(.06,.58,.1,timber,wx,1.35,1.76,g);box(.64,.05,.1,timber,wx,1.35,1.76,g);
   for(const t of [-1,1])box(.2,.66,.07,shutter,wx+t*.52,1.35,1.77,g);box(.9,.16,.24,wood,wx,.86,1.84,g);
   for(let i=0;i<4;i++){mesh(new THREE.IcosahedronGeometry(.09,0),leaf,wx-.3+i*.2,.98,1.86,g);mesh(new THREE.IcosahedronGeometry(.05,0),toon([0xffd36b,0xf48ac0,0xffffff,0xb9a4ff][(i+n)%4],false),wx-.26+i*.19,1.05,1.91,g);}
   box(.08,.7,.8,timber,s*half,1.35,0,g);box(.09,.54,.64,lit,s*(half+.02),1.35,0,g);}
  const shape=new THREE.Shape(),eave=2.25;shape.moveTo(-eave,0);shape.quadraticCurveTo(-.9,.55,0,2);shape.quadraticCurveTo(.9,.55,eave,0);shape.closePath();
  const geo=new THREE.ExtrudeGeometry(shape,{depth:w+.7,bevelEnabled:false});geo.translate(0,0,-(w+.7)/2);mesh(geo,roofM,0,H,0,g).rotation.y=Math.PI/2;
  box(w+.9,.16,.22,timber,0,H+2,0,g);for(const s of [-1,1])box(w+.8,.1,.12,timber,0,H+.02,s*2.22,g);
  mesh(new THREE.CircleGeometry(.24,14),lit,half+.36,H+.72,0,g).rotation.y=Math.PI/2;mesh(new THREE.CircleGeometry(.24,14),lit,-half-.36,H+.72,0,g).rotation.y=-Math.PI/2;
  const cx=(n%2?1:-1)*half*.55;box(.5,1.5,.5,rock,cx,H+1.45,-.7,g);box(.64,.14,.64,dark,cx,H+2.24,-.7,g);
  bake(g);
  const ax=Math.cos(face),az=-Math.sin(face);for(const s of [-half+1.3,0,half-1.3])addObstacle(x+ax*s,z+az*s,1.85);
  blobs.push({x,z,s:w*1.8});tall.push({group:g,x,z,side:3.4});
  if(n%2===0)smoke.push({x:x+ax*cx-Math.sin(face)*.7,y:H+2.4,z:z+az*cx-Math.cos(face)*.7,puffs:[]});});
 const prop=(x,z,face,r,shade,build)=>{const g=group(x,z,face);build(g);bake(g);if(r)addObstacle(x,z,r);if(shade)blobs.push({x,z,s:shade});return g;};
 // the well at the heart of the green
 prop(50,50,0,1.25,3.6,g=>{mesh(new THREE.CylinderGeometry(1,1.08,.7,14),rock,0,.35,0,g);ring(g,.98,.09,timber,.72);mesh(new THREE.CircleGeometry(.85,14),toon(0x3f6a8c),0,.715,0,g).rotation.x=-Math.PI/2;
  for(const s of [-.85,.85])box(.14,2,.14,timber,s,1,0,g);mesh(new THREE.ConeGeometry(1.35,.8,4),surfaced('shingle',toon(0x4f8a8c)),0,2.35,0,g).rotation.y=Math.PI/4;box(1.8,.1,.1,wood,0,1.6,0,g);mesh(new THREE.CylinderGeometry(.14,.11,.22,10),wood,.1,1.2,0,g);});
 // chopping block and woodpile
 prop(41.4,49.4,0,.5,1.6,g=>{mesh(new THREE.CylinderGeometry(.34,.4,.6,10),wood,0,.3,0,g);mesh(new THREE.CircleGeometry(.33,10),cream,0,.615,0,g).rotation.x=-Math.PI/2;});
 prop(40,48,.6,.9,2.6,g=>{for(let i=0;i<9;i++){const row=i<4?0:i<7?1:2,k=i-[0,4,7][row];mesh(new THREE.CylinderGeometry(.17,.17,1.1,8),wood,-.54+k*.36+row*.18,.17+row*.3,0,g).rotation.x=Math.PI/2;}});
 // garden beds
 for(const [x,z,f] of [[56.9,45.2,.4],[58.3,48,0]])prop(x,z,f,.55,0,g=>{box(1.5,.22,1,soil,0,.11,0,g);for(const s of [-1,1]){box(1.6,.24,.08,wood,0,.12,s*.52,g);box(.08,.24,1.04,wood,s*.78,.12,0,g);}
  for(let i=0;i<8;i++){const px=-.54+(i%4)*.36,pz=i<4?-.22:.24;mesh(new THREE.ConeGeometry(.12,.28,5),leaf,px,.34,pz,g);if(i%3===0)mesh(new THREE.IcosahedronGeometry(.07,0),toon(0xd4605c,false),px,.45,pz,g);}});
 // washing line
 prop(55,57,-.5,0,0,g=>{for(const s of [-1.5,1.5])box(.1,1.9,.1,timber,s,.95,0,g);box(3,.025,.025,dark,0,1.82,0,g);
  [[0xfff6e4,-.95,.8],[0x6a8fd0,-.1,.62],[0xe07a4f,.85,.7]].forEach(([c,x,h])=>mesh(new THREE.PlaneGeometry(.62,h),surfaced('cloth',sided(toon(c,false))),x,1.8-h/2,0,g));});
 for(const s of [-1.5,1.5])addObstacle(55+s*Math.cos(-.5),57-s*Math.sin(-.5),.18);
 // bread oven
 prop(42.6,56.6,1.2,.85,2.6,g=>{box(1.3,.55,1.2,rock,0,.27,0,g);mesh(new THREE.SphereGeometry(.68,14,8,0,Math.PI*2,0,Math.PI/2),surfaced('masonry',toon(0xc9825a)),0,.55,0,g);mesh(new THREE.CircleGeometry(.24,12,0,Math.PI),noLine(new THREE.MeshBasicMaterial({color:0xff8a2e})),0,.57,.685,g);box(.26,.7,.26,rock,0,1.45,-.2,g);});
 // fletcher's bench
 prop(44.4,42.8,.5,.55,1.8,g=>{box(1.3,.1,.62,wood,0,.72,0,g);for(const x of [-.55,.55])for(const z of [-.22,.22])box(.09,.72,.09,timber,x,.36,z,g);for(let i=0;i<4;i++){box(.9,.025,.025,cream,0,.79,-.18+i*.12,g);mesh(new THREE.ConeGeometry(.04,.1,4),toon(0x56607a,false),.48,.79,-.18+i*.12,g).rotation.z=-Math.PI/2;}});
 // benches: the two people sit on
 for(const [x,z] of [[53.8,47],[46.6,54]])prop(x,z,Math.atan2(50-x,50-z),0,1.6,g=>{box(1.3,.1,.42,wood,0,.5,-.06,g);for(const s of [-.55,.55])box(.12,.5,.4,timber,s,.25,-.06,g);box(1.3,.3,.08,wood,0,.92,-.34,g);for(const s of [-.55,.55])box(.08,.5,.08,timber,s,.74,-.37,g);});
 for(const [x,z] of [[45.2,43.8],[-7.6,39.6]])prop(x,z,0,0,.9,g=>{mesh(new THREE.CylinderGeometry(.24,.24,.09,12),wood,0,.46,0,g);mesh(new THREE.CylinderGeometry(.09,.13,.44,8),timber,0,.22,0,g);});
 // lamps, the village sign and flower tubs
 for(const [x,z] of [[44,44.8],[56.6,44.2],[58.2,55.6],[42.8,52.8],[52.6,60]]){prop(x,z,0,.2,1.1,g=>{box(.12,2.2,.12,timber,0,1.1,0,g);box(.66,.08,.08,timber,.27,2.15,0,g);});lampSpots.push([x+.52,2.11,z]);}
 const sign=prop(43.6,39.4,-2.5,.35,1.2,g=>{box(.14,1.3,.14,timber,0,.65,0,g);box(1.7,.52,.1,wood,0,1.55,0,g);box(1.85,.1,.2,timber,0,1.86,0,g);});
 {const c=document.createElement('canvas');c.width=512;c.height=152;const g=c.getContext('2d');g.fillStyle='#fff1d6';g.font='700 92px Fredoka,system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText('Fernhollow',256,80,490);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;const m=flat(0xffffff,1,false,t);m.side=THREE.FrontSide;
  mesh(new THREE.PlaneGeometry(1.55,.46),m,0,1.55,.056,sign);mesh(new THREE.PlaneGeometry(1.55,.46),m,0,1.55,-.056,sign).rotation.y=Math.PI;}
 for(const [x,z] of [[47,40.6],[54.6,58],[40.4,54]])prop(x,z,0,.34,1,g=>{mesh(new THREE.CylinderGeometry(.34,.26,.42,10),wood,0,.21,0,g);for(let i=0;i<7;i++){const a=i*.9;mesh(new THREE.IcosahedronGeometry(.13,0),leaf,Math.cos(a)*.18,.48,Math.sin(a)*.18,g);mesh(new THREE.IcosahedronGeometry(.065,0),toon([0xffd36b,0xf48ac0,0xffffff][i%3],false),Math.cos(a)*.22,.6,Math.sin(a)*.2,g);}});
}
castFrom(fernFrom);
// the sails turn every frame, so they cast no baked shadow
for(const s of spinners)s.traverse(o=>{o.castShadow=false;});
buildLanterns(lit);
// chimney smoke: a few puffs per chimney, reused for ever
{const puff=new THREE.IcosahedronGeometry(.13,1);for(const s of smoke)for(let i=0;i<4;i++){const m=mesh(puff,flat(0xf4f0fa,.25),s.x,s.y,s.z);m.userData.moves=true;s.puffs.push(m);}}
function updateSmoke(){const h=hero.root.position,on=hyp(h.x-HOLLOW.x,h.z-HOLLOW.z)<60;
 for(let i=0;i<smoke.length;i++){const s=smoke[i];for(let j=0;j<s.puffs.length;j++){const m=s.puffs[j];m.visible=on;if(!on)continue;const k=(clock*.22+j/4+i*.13)%1;
   m.position.set(s.x+k*k*.9,s.y+k*1.7,s.z+Math.sin(k*5+i)*.12);m.scale.setScalar(.5+k*1.1);m.material.opacity=.28*(1-k)*Math.min(1,k*6);}}}
buildShadows();

// ================= SPROUT CAMPS =================
const foes=[];
const blankFoe=(g,b,shade,skin,kind,rad)=>({g,b,skin,shade,kind,elder:false,size:1,rad,on:false,state:'idle',px:0,pz:0,t:0,hp:0,max:300,hit:0,dead:0,struck:false,v:new THREE.Vector3(),dir:new THREE.Vector3(),home:new THREE.Vector3(),camp:null,phase:0,cool:1,jam:0,lx:0,lz:0,girth:kind==='shell'?.82:kind==='blossom'?.72:rad});
function makeShellFoe(){const g=new THREE.Group(),b=new THREE.Group();g.add(b);const shade=shadow(1.6,g);
 const skin=surfaced('leather',toon(0x8a6f5c)),hide=surfaced('rock',inked(toon(0x8d94a6),.0022)),ridge=surfaced('rock',inked(toon(0xb9bfcc),.0018)),dark=toon(0x2b2233,false),glow=noLine(new THREE.MeshBasicMaterial({color:0xffb13d}));
 mesh(new THREE.SphereGeometry(.42,14,10),skin,0,.42,0,b).scale.set(1.1,.82,1.2);
 mesh(new THREE.SphereGeometry(.26,12,10),skin,0,.36,.68,b);for(const x of [-.11,.11]){mesh(new THREE.SphereGeometry(.065,8,6),dark,x,.42,.9,b);mesh(new THREE.BoxGeometry(.15,.04,.05),dark,x,.52,.9,b).rotation.z=x>0?.35:-.35;}
 for(const x of [-.34,.34])for(const z of [-.24,.24])mesh(new THREE.SphereGeometry(.13,8,6),skin,x,.12,z,b).scale.y=.8;
 const core=mesh(new THREE.OctahedronGeometry(.22),glow,0,.84,-.04,b);core.visible=false;
 const shellG=new THREE.Group();b.add(shellG);mesh(new THREE.SphereGeometry(.62,12,8,0,Math.PI*2,0,Math.PI*.55),hide,0,.42,-.08,shellG).scale.set(1.05,.95,1.1);
 for(const [x,y,z,r] of [[0,1.02,-.1,.19],[.32,.9,.05,.15],[-.32,.9,.05,.15],[.24,.86,-.4,.16],[-.24,.86,-.4,.16],[0,.74,-.62,.15]])mesh(new THREE.DodecahedronGeometry(r,0),ridge,x,y,z,shellG);
 const cracks=[[.14,1.14,.02,.6],[-.2,1.0,.24,-.9],[.02,.95,-.52,1.3]].map(([x,y,z,a])=>{const c=new THREE.Group();c.position.set(x,y,z);c.rotation.y=a;shellG.add(c);mesh(new THREE.BoxGeometry(.04,.05,.34),dark,0,0,0,c);mesh(new THREE.BoxGeometry(.22,.05,.035),dark,.08,-.01,.07,c).rotation.y=.6;c.visible=false;return c;});
 g.visible=false;scene.add(g);return Object.assign(blankFoe(g,b,shade,skin,'shell',.62),{shellG,core,cracks,shell:200,shellMax:200});}
function makeBlossomFoe(){const g=new THREE.Group(),b=new THREE.Group();g.add(b);const shade=shadow(1.35,g);
 const skin=surfaced('leaf',toon(0x6a9a58)),root=surfaced('bark',inked(toon(0x7a5a43),.0018)),vine=surfaced('bark',inked(toon(0x4f7f45),.0016)),petal=surfaced('leaf',sided(inked(toon(0xe8679c),.0016))),inner=surfaced('leaf',sided(toon(0xffb3cd,false))),thorn=toon(0xf3e3c3,false),leafM=toon(0xcbe85a),dark=toon(0x241530,false),amber=noLine(new THREE.MeshBasicMaterial({color:0xffc94a}));
 // a sprout-sized bulb on four curling roots
 mesh(new THREE.SphereGeometry(.43,18,14),skin,0,.52,0,b).scale.set(1,.92,.95);
 mesh(new THREE.SphereGeometry(.3,14,10),surfaced('leaf',toon(0x9cc46a)),0,.4,.19,b).scale.set(.95,.8,.75);
 for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;mesh(lockGeo([[Math.sin(a)*.18,.34,Math.cos(a)*.18],[Math.sin(a)*.42,.3,Math.cos(a)*.42],[Math.sin(a)*.52,.03,Math.cos(a)*.52],[Math.sin(a+.3)*.66,.05,Math.cos(a+.3)*.66]],.11,1),root,0,0,0,b);}
 for(const x of [-.14,.14]){mesh(new THREE.SphereGeometry(.082,10,8),dark,x,.6,.375,b);mesh(new THREE.SphereGeometry(.052,8,6),amber,x,.595,.435,b);mesh(new THREE.BoxGeometry(.19,.045,.06),dark,x,.7,.4,b).rotation.z=x>0?.42:-.42;}
 mesh(new THREE.BoxGeometry(.15,.035,.05),dark,0,.45,.42,b);for(const x of [-.045,.045])mesh(new THREE.ConeGeometry(.022,.07,4),thorn,x,.42,.43,b).rotation.x=Math.PI;
 // two bramble arms tipped with leaves
 const vines=[-1,1].map(s=>{const arm=new THREE.Group();arm.position.set(s*.38,.55,0);b.add(arm);mesh(lockGeo([[0,0,0],[s*.26,.08,.02],[s*.4,-.08,.14],[s*.42,-.2,.3]],.075,1),vine,0,0,0,arm);
  for(const [x,y,z] of [[.18,.13,0],[.34,.05,.08],[.42,-.06,.18]]){const t=mesh(new THREE.ConeGeometry(.028,.1,5),thorn,s*x,y,z,arm);t.rotation.z=-s*.6;}
  const l=mesh(new THREE.SphereGeometry(.13,8,6),leafM,s*.43,-.23,.34,arm);l.scale.set(.6,.28,1.25);l.rotation.y=s*.4;return arm;});
 // the bloom: a closed bud worn like a hood that opens to loose a bolt
 const head=new THREE.Group();head.position.set(0,.9,-.02);b.add(head);
 for(let i=0;i<5;i++){const a=i/5*6.283;const sepal=mesh(new THREE.ConeGeometry(.09,.36,4),leafM,Math.sin(a)*.27,0,Math.cos(a)*.27,head);sepal.rotation.set(Math.cos(a)*1.9,0,-Math.sin(a)*1.9);sepal.scale.z=.5;}
 mesh(new THREE.SphereGeometry(.17,12,8),noLine(new THREE.MeshBasicMaterial({color:0xffe27a})),0,.14,0,head);
 const petals=[];const cup=(r,len,mat,edge)=>{const geo=new THREE.PlaneGeometry(1,len,6,6),q=geo.attributes.position;geo.translate(0,len/2,0);
  for(let i=0;i<q.count;i++){const u=q.getX(i),v=q.getY(i)/len,wide=Math.max(.02,Math.sin(Math.PI*(.18+v*.82)))*edge;q.setXYZ(i,u*wide,q.getY(i),-u*u*.5*wide+Math.sin(v*Math.PI*.85)*.1-v*v*.12);}geo.computeVertexNormals();return geo;};
 for(let i=0;i<6;i++){const around=new THREE.Group();around.rotation.y=i/6*6.283;head.add(around);const q=new THREE.Group();q.position.set(0,0,.2);around.add(q);mesh(cup(.2,.56,petal,.36),petal,0,0,0,q);mesh(cup(.2,.44,inner,.24),inner,0,.02,-.012,q);
  mesh(new THREE.ConeGeometry(.025,.09,5),thorn,0,.55,.0,q);q.rotation.x=.25;petals.push(q);}
 const aura=mesh(new THREE.PlaneGeometry(1.9,1.9),flat(0xff5fb5,0,true,softTex),0,1.1,.1,b);
 g.visible=false;scene.add(g);return Object.assign(blankFoe(g,b,shade,skin,'blossom',.5),{petals,aura,vines,head});}
// A violet sprout with a lamp-like bud on a tall stalk. It hardly fights; it shields whoever does.
function makeWardenFoe(){const g=new THREE.Group(),b=new THREE.Group();g.add(b);const shade=shadow(1.3,g);
 const skin=surfaced('leaf',toon(0x8a6fc4)),pale=surfaced('leaf',toon(0xb59ae6)),leafM=surfaced('leaf',toon(0xcbe85a)),stem=surfaced('bark',inked(toon(0x5d7a45),.0016)),dark=toon(0x241530,false),amber=noLine(new THREE.MeshBasicMaterial({color:0xffe27a})),bud=noLine(new THREE.MeshBasicMaterial({color:0xe6d4ff}));
 mesh(new THREE.SphereGeometry(.42,14,12),skin,0,.46,0,b).scale.set(1,.98,.95);
 mesh(new THREE.SphereGeometry(.27,12,10),pale,0,.36,.2,b).scale.set(1,.8,.72);
 for(const x of [-.13,.13]){mesh(new THREE.SphereGeometry(.075,8,8),dark,x,.58,.365,b);mesh(new THREE.SphereGeometry(.03,6,6),amber,x*.96,.595,.432,b);}
 for(let i=0;i<6;i++){const a=i/6*6.283,l=mesh(new THREE.ConeGeometry(.11,.34,4),leafM,Math.sin(a)*.36,.72,Math.cos(a)*.36,b);l.rotation.set(Math.cos(a)*1.9,0,-Math.sin(a)*1.9);l.scale.z=.45;}
 const stalk=new THREE.Group();stalk.position.set(0,.82,-.05);b.add(stalk);
 mesh(new THREE.CylinderGeometry(.04,.065,.66,6),stem,0,.3,0,stalk);
 mesh(new THREE.SphereGeometry(.18,12,10),bud,0,.76,0,stalk).scale.y=1.2;
 for(let i=0;i<3;i++){const a=i/3*6.283,q=mesh(new THREE.ConeGeometry(.085,.32,4),pale,Math.sin(a)*.13,.65,Math.cos(a)*.13,stalk);q.rotation.set(Math.cos(a)*.6,0,-Math.sin(a)*.6);q.scale.z=.45;}
 // the ward lives in the world, so that it can sit on whoever it protects
 const wardFx=new THREE.Group(),dome=mesh(new THREE.SphereGeometry(1,20,14),flat(0xb98cff,.3),0,.5,0,wardFx),halo=mesh(new THREE.RingGeometry(.84,1,36).rotateX(-Math.PI/2),flat(0xe6d4ff,.9),0,.09,0,wardFx);
 const beads=new THREE.InstancedMesh(new THREE.SphereGeometry(.085,8,6),flat(0xe6d4ff,.95),9);beads.frustumCulled=false;
 wardFx.visible=beads.visible=g.visible=false;scene.add(wardFx,beads,g);
 return Object.assign(blankFoe(g,b,shade,skin,'warden',.48),{stalk,wardFx,dome,halo,beads,ward:null,next:null});}
function makeSprout(elder){const g=new THREE.Group(),b=new THREE.Group(),shape=new THREE.Group();g.add(b);b.add(shape);const shade=shadow(elder?3:1.2,g);
 const skin=surfaced('leaf',toon(elder?0x4f8a62:0x3fa27a));mesh(new THREE.SphereGeometry(.45,14,12),skin,0,.45,0,shape).scale.y=.9;
 const e=toon(elder?0xffe08a:0x1b2030,false);for(const x of [-.14,.14])mesh(new THREE.SphereGeometry(elder?.055:.07,8,8),e,x,.55,.41,shape);
 const leafM=surfaced('leaf',toon(0xcbe85a));for(const q of [-1,1]){const l=mesh(new THREE.SphereGeometry(.17,8,6),leafM,q*.15,.98,0,shape);l.scale.set(1.3,.35,.7);l.rotation.z=q*.6;}
 if(elder){shape.scale.set(2.5,1.95,2.2);const horn=surfaced('bark',toon(0x7a5a43)),moss=surfaced('leaf',toon(0x86b24f));
  for(const s of [-1,1]){const a=mesh(new THREE.CylinderGeometry(.035,.06,.55,6),horn,s*.3,1,-.05,shape);a.rotation.z=-s*.75;const t=mesh(new THREE.CylinderGeometry(.02,.035,.3,6),horn,s*.5,1.22,-.05,shape);t.rotation.z=s*.1;mesh(new THREE.SphereGeometry(.09,7,5),moss,s*.5,1.38,-.05,shape).scale.y=.6;}
  for(let i=0;i<7;i++){const a=i/7*6.28,l=mesh(new THREE.ConeGeometry(.07,.24,5),i%2?leafM:moss,Math.cos(a)*.26,.9,Math.sin(a)*.26,shape);l.rotation.set(Math.sin(a)*.5,0,-Math.cos(a)*.5);}}
 g.visible=false;scene.add(g);
 return {g,b,skin,shade,elder,size:elder?2.3:1,rad:elder?1.05:FR,on:false,state:'idle',px:0,pz:0,t:0,hp:0,max:elder?3000:380,hit:0,dead:0,struck:false,v:new THREE.Vector3(),dir:new THREE.Vector3(),home:new THREE.Vector3(),camp:null,phase:0};}
for(const c of CAMPS){c.members=[];c.timer=0;const n=c.n+(c.elder?1:0);
 for(let i=0;i<n;i++){const elder=!!c.elder&&i===0,kind=(c.mix&&c.mix[i])||'sprout',f=kind==='shell'?makeShellFoe():kind==='blossom'?makeBlossomFoe():kind==='warden'?makeWardenFoe():makeSprout(elder);f.camp=c;f.phase=foes.length;const a=i/n*6.28+c.x;
  f.home.set(c.x+(elder?0:Math.cos(a)*(c.elder?5:2.8)),0,c.z+(elder?0:Math.sin(a)*(c.elder?5:2.8)));pushOut(f.home,f.rad);foes.push(f);c.members.push(f);}}
function wake(f){if(f.ai)restoreFoe(f);f.wardBy=null;f.chill=0;f.hit=0;f.v.set(0,0,0);f.skin.emissive.setScalar(0);f.b.scale.set(1,1,1);f.b.position.y=0;f.mark=false;f.g.scale.setScalar(.01);f.g.position.copy(f.home);f.on=true;f.dead=0;f.hp=f.max;f.state='spawn';f.t=.6;}
for(const f of foes)wake(f);

// effect system: each effect is a mesh with a life and an update
const fx=[];
const fxMeshes=[],fxMats=new Map();let fxCap=140;
const fxKey=(add,map,vc)=>(add?'a':'n')+(map?map.uuid:'')+(vc?'v':'');
function fxm(color,opacity=1,add=false,map=null,vc=false){const k=fxKey(add,map,vc),free=fxMats.get(k),m=free&&free.pop();
 if(m){m.color.setHex(color);m.opacity=opacity;return m;}const n=flat(color,opacity,add,map);n.vertexColors=vc;n.userData.pool=k;return n;}
function freeFx(e){const m=e.m,mat=m.material;scene.remove(m);fxMeshes.push(m);const k=mat.userData.pool;if(!k){mat.dispose();return;}let a=fxMats.get(k);if(!a)fxMats.set(k,a=[]);a.push(mat);}
function trimFx(cap){while(fx.length>cap){let i=0;while(i<fx.length-1&&fx[i].rune)i++;freeFx(fx[i]);fx.splice(i,1);}}
function spawn(geo,mat,life,step,delay=0){trimFx(fxCap-1);let m=fxMeshes.pop();
 if(m){m.geometry=geo;m.material=mat;m.position.set(0,0,0);m.rotation.set(0,0,0);m.scale.set(1,1,1);m.renderOrder=0;scene.add(m);}else m=mesh(geo,mat);
 m.visible=false;fx.push({m,t:-delay,life,step});return m;}
const G={plane:new THREE.PlaneGeometry(1,1),arc:new THREE.RingGeometry(.72,1,40,1,0,Math.PI*1.25),full:new THREE.RingGeometry(.93,1,64),puff:new THREE.IcosahedronGeometry(.3,1)};
const out=k=>1-Math.pow(1-k,3);
const STORM_R=4;
function dropStormFx(){for(let i=fx.length-1;i>=0;i--)if(fx[i].rune){freeFx(fx[i]);fx.splice(i,1);}}
function decal(pos,size,color,life){spawn(G.plane,fxm(color,1,false,runeTex),life,(m,k,t)=>{m.position.set(pos.x,.07,pos.z);m.rotation.set(-Math.PI/2,0,t*1.5);m.scale.setScalar(size*(.4+.6*out(Math.min(1,k*5))));m.material.opacity=Math.min(1,(1-k)*8);});fx[fx.length-1].rune=true;}
function swipe(pos,dir,r,color,delay=0,sign=1){spawn(G.arc,fxm(color,1,true),.28,(m,k)=>{m.position.set(pos.x,.75,pos.z);m.rotation.set(-Math.PI/2,0,sign>0?dir-Math.PI*1.4+out(k)*2.4:dir+Math.PI*.15-out(k)*2.4);m.scale.setScalar(r*(.7+.4*out(k)));m.material.opacity=1-k*k;},delay);}
function shock(pos,r,color,delay=0){spawn(G.full,fxm(color,1,true),.45,(m,k)=>{m.position.set(pos.x,.12,pos.z);m.rotation.x=-Math.PI/2;m.scale.setScalar(.4+r*out(k));m.material.opacity=1-k;},delay);}
function dust(pos,n,spread){pos=pos.clone();for(let i=0;i<n;i++){const a=Math.random()*7,s=spread*(.5+Math.random()*.6),sz=.6+Math.random();spawn(G.puff,fxm(0xfff1d0,.7),.6+Math.random()*.4,(m,k)=>{m.position.set(pos.x+Math.cos(a)*s*out(k),.25+k*.6,pos.z+Math.sin(a)*s*out(k));m.scale.setScalar(sz*(.5+k));m.material.opacity=.7*(1-k);},Math.random()*.12);}}
// torn wind ribbons: tapered ends, ragged edges, a slight climb along each arc
function streakGeo(){const N=44,pos=[],col=[],idx=[],arc=1.6+Math.random()*2.6,climb=(Math.random()-.3)*.5;let up=0,dn=0;
 for(let i=0;i<=N;i++){const u=i/N,a=u*arc,taper=Math.pow(Math.sin(Math.PI*Math.pow(u,.7)),.8);
  up=up*.45+Math.random()*.55;dn=dn*.45+Math.random()*.55;
  const tear=Math.random()<.14?.25:1,y=u*climb,r=1+(Math.random()-.5)*.07;
  const hi=y+taper*(.04+up*up*.34)*tear,lo=y-taper*(.03+dn*dn*.2);
  for(const [h,alpha,out_] of [[lo,0,1],[y,1,1],[hi,.15,1.08]]){pos.push(Math.cos(a)*r*out_,h,-Math.sin(a)*r*out_);col.push(1,1,1,alpha*(.25+.75*u));}
  if(i<N){const b=i*3;for(const q of [0,1])idx.push(b+q,b+q+3,b+q+1,b+q+1,b+q+3,b+q+4);}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('color',new THREE.Float32BufferAttribute(col,4));g.setIndex(idx);return g;}
const streaks=Array.from({length:9},streakGeo),leaf=new THREE.TetrahedronGeometry(.13);
function vortex(pos,life){const cols=[0xfffbe8,0xffe2a0,0xffffff,0xc8f6ea,0xf2c46c];
 const fade=k=>Math.min(1,(1-k)*3.5),grow=t=>out(Math.min(1,t/.3));
 for(let i=0;i<46;i++){const h=(i%23+Math.random())/23,off=Math.random()*7,speed=9+Math.random()*9,wide=(.45+h*h*1.2+h*.6)*(.75+Math.random()*.5),tall=.6+Math.random()*1.1,tilt=(Math.random()-.5)*.35;
  const mat=fxm(cols[i%5],1,false,null,true);
  spawn(streaks[i%9],mat,life*(.8+Math.random()*.2),(m,k,t)=>{const g=grow(t);m.position.set(pos.x+Math.sin(t*6+h*4)*.3*h,.15+h*3.7*g,pos.z+Math.cos(t*5+h*4)*.3*h);
   m.rotation.set(tilt*Math.sin(t*5+off),off+t*speed,tilt*Math.cos(t*4+off));m.scale.set(wide*g,tall,wide*g);m.material.opacity=.9*fade(k);},h*.12);}
 for(let i=0;i<28;i++){const h=Math.random(),off=Math.random()*7,speed=6+Math.random()*6,rad=.7+h*2+Math.random()*.6;
  spawn(leaf,fxm(i%3?0xcbe85a:0xfff1d0,1),life,(m,k,t)=>{const a=off+t*speed,r=rad*grow(t)*(1+k*k*.7),y=(h*3.4+t*.7)%3.8;
   m.position.set(pos.x+Math.cos(a)*r,.2+y,pos.z-Math.sin(a)*r);m.rotation.set(t*11+off,t*7,off);m.scale.set(1.3,.35,.8);m.material.opacity=fade(k);},Math.random()*.25);}}
const nums=[],proj=new THREE.Vector3();
function number(pos,text,big,cls){const el=document.createElement('div');el.className='num'+(big?' big':'')+(cls?' '+cls:'');el.textContent=text;el.style.opacity=0;document.body.appendChild(el);nums.push({el,t:0,p:new THREE.Vector3(pos.x+(Math.random()-.5)*.6,cls==='xp'?2.3:1.5,pos.z)});}

// every sound is synthesized here; the context starts on the first press
let ac=null,master=null,noise=null,muted=false,lastHit=0;
try{muted=localStorage.getItem('paleKeeperMuted')==='1';}catch{}
const VOLUME_KEY='paleKeeperVolume',vol={master:1,effects:1,ambience:1};
try{const v=JSON.parse(localStorage.getItem(VOLUME_KEY));for(const k in vol)if(Number.isFinite(v?.[k]))vol[k]=Math.min(1,Math.max(0,v[k]));}catch{}
let sfxBus=null,ambBus=null;
const masterLevel=()=>muted||document.hidden?0:.5*vol.master;
function setVolume(k,v){if(!Object.hasOwn(vol,k)||!Number.isFinite(v))return;vol[k]=Math.min(1,Math.max(0,v));
 if(master){const t=ac.currentTime;master.gain.setTargetAtTime(masterLevel(),t,.03);sfxBus.gain.setTargetAtTime(vol.effects,t,.03);ambBus.gain.setTargetAtTime(vol.ambience,t,.03);}
 try{localStorage.setItem(VOLUME_KEY,JSON.stringify(vol));}catch{}}
// tips already shown or already learned; kept apart from the save so New Game can clear them
const TIPS_KEY='paleKeeperTips';
let tipsOn=true,tipsSeen=new Set(),tipsFresh=true,walked=0,tipNow=null,tipTick=0;const tipAge={};
try{const t=JSON.parse(localStorage.getItem(TIPS_KEY));if(t&&typeof t==='object'){tipsFresh=false;tipsOn=t.on!==false;if(Array.isArray(t.seen))tipsSeen=new Set(t.seen.filter(x=>typeof x==='string'));}}catch{}
function storeTips(){try{localStorage.setItem(TIPS_KEY,JSON.stringify({on:tipsOn,seen:[...tipsSeen]}));}catch{}}
function did(id){if(!tipsSeen.has(id)){tipsSeen.add(id);storeTips();}}
function unlock(){const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
 if(!ac){ac=new C();master=ac.createGain();master.gain.value=muted?0:.5*vol.master;sfxBus=ac.createGain();sfxBus.gain.value=vol.effects;sfxBus.connect(master);ambBus=ac.createGain();ambBus.gain.value=vol.ambience;ambBus.connect(master);const comp=ac.createDynamicsCompressor();comp.threshold.value=-10;comp.knee.value=8;comp.ratio.value=12;comp.attack.value=.003;comp.release.value=.2;
  const trim=ac.createGain();trim.gain.value=.85;master.connect(comp);comp.connect(trim);trim.connect(ac.destination);
  noise=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;}
 if(ac.state!=='running')ac.resume().then(startAmbience).catch(()=>{});else startAmbience();}
for(const t of ['pointerdown','pointerup','touchend','keydown'])addEventListener(t,unlock,true);
function env(peak,t,attack,len){const g=ac.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(peak,t+attack);g.gain.exponentialRampToValueAtTime(.0001,t+len);g.connect(sfxBus);return g;}
let wind=null;
function stopWind(){if(!wind)return;const w=wind;wind=null;w.out.disconnect();for(const n of w.nodes)try{n.stop();}catch{}}
function tone(type,f0,f1,len,peak,delay=0){f0*=pitchVar;f1*=pitchVar;const t=ac.currentTime+delay,o=ac.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+len);const g=env(peak,t,.008,len);o.connect(g);o.onended=()=>{o.disconnect();g.disconnect();};o.start(t);o.stop(t+len+.05);}
function hiss(kind,f0,f1,q,len,peak,attack=.01){f0*=pitchVar;f1*=pitchVar;const t=ac.currentTime,n=ac.createBufferSource(),f=ac.createBiquadFilter();n.buffer=noise;n.loop=true;f.type=kind;f.Q.value=q;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+len);n.connect(f);const out=env(peak,t,attack,len);f.connect(out);n.onended=()=>{n.disconnect();f.disconnect();out.disconnect();};n.start(t,Math.random());n.stop(t+len+.05);return {f,src:n,out};}
const SOUNDS={
 whoosh:()=>hiss('bandpass',500,2600,1.4,.2,.5,.05),
 thwack:()=>{tone('triangle',230,90,.12,.6);hiss('bandpass',900,500,4,.07,.5,.003);},
 gather:()=>{tone('sine',1046,1046,.22,.3);tone('sine',1568,1568,.35,.24,.07);},
 chime:()=>{const f=880*[1,1.125,1.25,1.5][Math.random()*4|0];tone('sine',f,f,.35,.25);tone('sine',f*2.01,f*2.01,.25,.12,.03);},
 wind:()=>{stopWind();const h=hiss('bandpass',300,900,1.2,1.8,.55,.35),lfo=ac.createOscillator(),g=ac.createGain();lfo.frequency.value=5;g.gain.value=220;lfo.connect(g);g.connect(h.f.frequency);lfo.start();lfo.stop(ac.currentTime+1.85);
  const mine=wind={out:h.out,nodes:[h.src,lfo]};h.src.onended=()=>{if(wind===mine)wind=null;};},
 thud:()=>{tone('sine',105,38,.3,.95);hiss('lowpass',260,90,.7,.22,.55,.004);},
 boom:()=>{tone('sine',120,32,.6,.9);hiss('lowpass',700,80,.7,.45,.6,.005);},
 pop:()=>{tone('sine',320,900,.11,.4);},
 bolt:()=>{tone('triangle',520,1500,.16,.28);hiss('bandpass',1800,3600,3,.18,.18,.01);},
 zap:()=>{tone('square',900,160,.12,.14);hiss('highpass',2400,1200,1,.14,.2,.003);},
 plop:()=>{tone('sine',420,150,.16,.34);},
 splash:()=>{hiss('bandpass',1400,400,.8,.4,.55,.006);tone('sine',300,90,.18,.3);},
 reel:()=>{tone('square',1250,1100,.04,.07);},
 catch:()=>{[659,880,988].forEach((f,i)=>tone('sine',f,f,.3,.24,i*.07));},
 golden:()=>{[784,988,1175,1568,1976].forEach((f,i)=>tone('sine',f,f,.6,.2,i*.07));},
 miss:()=>{tone('sine',330,180,.3,.22);},
 camp:()=>{tone('sine',150,60,.24,.7);hiss('lowpass',500,140,.8,.2,.4,.004);},
 sizzle:()=>{hiss('highpass',3200,5200,.7,.8,.22,.05);},
 meal:()=>{tone('sine',523,523,.2,.28);tone('sine',784,784,.3,.24,.09);},
 rustle:()=>{hiss('bandpass',2600,900,.9,.25,.25,.02);},
 coin:()=>{tone('square',1976,1976,.07,.08);tone('sine',2637,2637,.3,.2,.04);},
 trade:()=>{[523,659,784].forEach(f=>tone('triangle',f,f,.28,.14));tone('sine',1568,1568,.3,.14,.09);},
 buzz:()=>{tone('sawtooth',130,105,.22,.14);},
 clank:()=>{tone('square',310,170,.14,.16);tone('triangle',1240,1180,.4,.14);tone('sine',90,50,.2,.5);hiss('highpass',3000,1800,1,.1,.2,.003);},
 unlock:()=>{[523,659,784,1047,1319].forEach((f,i)=>tone('triangle',f,f,.5,.18,i*.08));},
 frost:()=>{hiss('highpass',5200,2200,.8,.5,.35,.01);[2093,2637,3136].forEach((f,i)=>tone('sine',f,f*.8,.4,.13,i*.04));},
 flare:()=>{tone('sawtooth',240,90,.35,.18);hiss('bandpass',500,1600,1,.45,.55,.05);},
 gust:()=>{hiss('bandpass',350,3200,1.2,.42,.8,.04);},
 levelup:()=>{[523,659,784,1047,1319,1568].forEach((f,i)=>tone('triangle',f,f,.45,.18,i*.06));hiss('highpass',3000,6000,.8,.5,.15,.1);},
 quest:()=>{[587,740,880].forEach((f,i)=>tone('sine',f,f,.35,.22,i*.09));},
 shellhit:()=>{tone('square',190,120,.08,.16);hiss('lowpass',900,300,1,.09,.35,.003);},
 crack:()=>{hiss('highpass',1800,500,.8,.3,.7,.002);tone('square',140,45,.3,.3);tone('triangle',900,200,.18,.22,.02);},
 petal:()=>{tone('sine',500,980,.8,.14);},
 ward:()=>{[392,587,784].forEach((f,i)=>tone('sine',f,f*1.02,.4,.12,i*.07));},
 ebolt:()=>{tone('sawtooth',620,240,.22,.1);},
 slamhit:()=>{tone('sine',90,30,.4,.85);hiss('lowpass',500,80,.7,.3,.5,.004);},
 roar:()=>{tone('sawtooth',120,55,1,.28);tone('sawtooth',183,70,.9,.18);hiss('lowpass',600,150,1.5,1,.45,.1);},
 stinger2:()=>{[220,262,330].forEach((f,i)=>tone('sawtooth',f,f,.6,.14,i*.12));tone('sine',70,35,.7,.7);},
 stinger3:()=>{[247,294,349,415].forEach((f,i)=>tone('sawtooth',f,f*.98,.7,.14,i*.1));tone('sine',60,30,.9,.8);},
 victory:()=>{[523,659,784,1047,784,1047,1319].forEach((f,i)=>tone('triangle',f,f,.6,.2,i*.11));},
 cork:()=>{tone('sine',260,1100,.07,.45);[880,1175,1480,1760].forEach((f,i)=>tone('sine',f,f,.3,.12,.09+i*.06));},
 crit:()=>{tone('triangle',260,80,.14,.55);tone('sine',1760,1720,.22,.2);tone('sine',2637,2600,.16,.1,.025);hiss('highpass',2600,1600,.8,.09,.3,.002);},
 armourhit:()=>{tone('square',240,150,.09,.14);tone('triangle',880,830,.22,.16);hiss('bandpass',2100,1300,3,.08,.3,.002);},
 dodge:()=>{hiss('bandpass',900,3600,.9,.17,.42,.02);tone('sine',300,520,.12,.1);},
 slip:()=>{hiss('highpass',4200,2600,.8,.12,.2,.02);},
 tell:()=>{tone('sine',740,1110,.16,.3);tone('triangle',370,555,.16,.12);},
 questTick:()=>{tone('sine',1319,1319,.16,.1);},
 questReady:()=>{[880,1175].forEach((f,i)=>tone('sine',f,f,.3,.16,i*.1));},
 questDone:()=>{[587,740,880,1175].forEach((f,i)=>tone('triangle',f,f,.35,.15,i*.08));},
 questFresh:()=>{[988,784,988].forEach((f,i)=>tone('sine',f,f,.22,.11,i*.09));},
 lantern:()=>{[523,784,1047,1568,2093].forEach((f,i)=>tone('sine',f,f,.9,.16,i*.11));hiss('highpass',3000,6500,.8,.7,.1,.2);},
 flit:()=>{tone('sine',880,1760,.18,.16);hiss('highpass',2600,5200,1,.2,.12,.02);},
 bowl0:()=>{tone('sine',523,523,.5,.3);},bowl1:()=>{tone('sine',659,659,.5,.3);},bowl2:()=>{tone('sine',784,784,.5,.3);}};
let pitchVar=1;
const VARIED=new Set(['quest','questTick','questReady','questDone','questFresh','whoosh','thwack','thud','crit','armourhit','dodge','slip','tell','shellhit','petal','ebolt']),lastSound={},MIN_GAP={questTick:.35,thwack:.05,crit:.07,armourhit:.07,shellhit:.06,tell:.2};
function sfx(name){if(!ac||muted||ac.state!=='running')return;const gap=MIN_GAP[name];if(gap){if(ac.currentTime-(lastSound[name]??-9)<gap)return;lastSound[name]=ac.currentTime;}
 pitchVar=VARIED.has(name)?1+(Math.random()*2-1)*.08:1;SOUNDS[name]();pitchVar=1;}
function setMuted(m){muted=m;if(master)master.gain.value=m?0:.5*vol.master;const b=$('mute');b.textContent=m?'Sound off':'Sound on';b.setAttribute('aria-pressed',String(m));try{localStorage.setItem('paleKeeperMuted',m?'1':'0');}catch{}}
setMuted(muted);
$('mute').addEventListener('click',e=>{setMuted(!muted);if(e.detail)e.currentTarget.blur();});

let shake=0,freeze=0,swing=0,swingDur=.3,storm=0,stormTick=0,clock=0,queued=false;
const WEAPONS={
 lantern:{name:'Lantern Staff',price:0,text:'Balanced reach with a warm glow.',dmg:1,reach:1,dot:.1,pace:1,crit:.2,boltDmg:1,boltRange:1,boltSpeed:1},
 greatblade:{name:'Iron Greatblade',breaker:true,price:180,text:'Heavy, wide cuts at a slower rhythm.',dmg:1.45,reach:1.1,dot:-.2,pace:1.25,crit:.2,boltDmg:1,boltRange:1,boltSpeed:1},
 sylvan:{name:'Sylvan Longstaff',price:240,text:'Antler wood that sends Spirit Bolt farther.',dmg:1.05,reach:1.1,dot:.1,pace:1,crit:.2,boltDmg:1.45,boltRange:1.35,boltSpeed:1.3},
 thornheart:{name:'Thornheart Staff',price:0,trophy:true,breaker:true,text:'The Elder Brute\'s living heart, set in thorn wood.',dmg:1.5,reach:1.25,dot:-.25,pace:1,crit:.3,boltDmg:1.5,boltRange:1.2,boltSpeed:1.15},
 huntbow:{name:'Ash Hunting Bow',price:90,allyOnly:true,text:'A companion\'s bow for hunting and ranged cover.',dmg:1,reach:1,dot:.1,pace:1,crit:.2,boltDmg:1,boltRange:1,boltSpeed:1},
 halberd:{name:'Sunforged Halberd',breaker:true,price:420,text:'Sweeping cleave with frequent criticals.',dmg:1.3,reach:1.35,dot:-.35,pace:1.1,crit:.34,boltDmg:1.1,boltRange:1,boltSpeed:1}};
const ARMOUR={
 traveler:{name:'Traveler Coat',hatStyle:'openCrown',price:0,text:'The keeper\'s own road clothes.',hp:100,guard:0,colors:{primary:0xece8fa,trim:0xe9b949,dark:0x35305c,gem:0x7fe9ff,glow:0x49cfe8,cloth:0x6f58b0,mantle:0x8a73cc}},
 moss:{name:'Moss-Ward Leather',hatStyle:'fullHelm',price:150,text:'Stitched leather layers in forest green.',hp:130,guard:.12,colors:{primary:0x6f9a58,trim:0xc08a4e,dark:0x4a3527,gem:0xb6f27a,glow:0x5aa838,cloth:0x3f6b45,mantle:0x8a5f3c}},
 silver:{name:'Silver Knight Mantle',hatStyle:'fullHelm',price:320,text:'Pale steel pauldrons over deep slate.',hp:170,guard:.22,colors:{primary:0xd9e1ee,trim:0x9fadc4,dark:0x343d54,gem:0x9fd4ff,glow:0x4a9ae0,cloth:0x46557a,mantle:0x7788a8}},
 suncrest:{name:'Suncrest Plate',hatStyle:'fullHelm',price:600,text:'Winged ivory and burnished gold.',hp:220,guard:.34,colors:{primary:0xfff4da,trim:0xf2b52e,dark:0x6b4a2a,gem:0xffe27a,glow:0xe8a020,cloth:0xb9803a,mantle:0xf6dfa6}}};
const SPELLS={
 tornado:{name:'Tornado',short:'Tornado',key:'storm',cd:5,price:0,text:'For crowds: a whirlwind around you with a crashing finisher.'},
 frost:{name:'Frost Nova',short:'Frost',key:'frost',cd:7,price:160,text:'To stop them: an ice ring that slows and breaks wind-ups.'},
 flare:{name:'Lantern Flare',short:'Flare',key:'flare',cd:6,price:220,text:'For the back line: a fireball that flies far and staggers a group.'},
 gale:{name:'Gale Dash',short:'Gale',key:'gale',cd:4.5,price:200,text:'To get there: rush through a front line, untouchable for a moment.'}};
const POTIONS={
 healthPotion:{name:'Health Potion',price:25,text:'Restores 60% of max HP. Works mid fight.'},
 windTonic:{name:'Wind Tonic',price:35,text:'30s of faster cooldowns and +20% speed.'},
 hunterDraught:{name:"Hunter's Draught",price:40,text:'30s of +25% critical chance.'}};
const BUNDLE={name:'Wood Bundle',price:30,wood:5,text:'Five Wood, enough for a camp with spares.'};
const SELL={hide:14,wood:3,herb:4,commonFish:5,silverFish:15,goldenFish:45,heartySkewer:16,grilledFish:8};
let gold=0,galeT=0,strikeSpell=false,byBolt=false;
const MAX_LEVEL=15,hero_={level:1,xp:0,kills:0},HPT=[1,1,1.25,1.55],DMT=[1,1,1.2,1.4];
const attackPower=()=>1+.04*(hero_.level-1),spellPower=()=>1+.05*(hero_.level-1);
const takenShare=()=>(1-ARMOUR[equipped.armour].guard)*(1-Math.min(.21,.015*(hero_.level-1)));
const equipped={weapon:'lantern',armour:'traveler'},owned={weapons:new Set(['lantern']),armour:new Set(['traveler']),spells:new Set(['tornado'])},spellSlots=['tornado',null];
const maxHp=()=>ARMOUR[equipped.armour].hp+10*(hero_.level-1);
const critChance=base=>base+(activeBuffs.focus>0?.25:0);
let hp=100,inv=0,dodge=0,dashT=0,over=false,combo=0,comboT=0,best=0,step=0,chainT=0;
const cd={swipe:0,dash:0,storm:0,frost:0,flare:0,gale:0},CD={swipe:.3,dash:1.2,storm:5,frost:7,flare:6,gale:4.5};
let casting=false,swipeRun=0,stormActive=false,stormRun=0;
// anything that interrupts a swipe bumps the run number, so its delayed hit never fires
function cancelSwipe(){swipeRun++;queued=false;swing=0;chainT=0;}
const queue=[];const after=(s,fn)=>queue.push({s,fn});
const live=f=>f.on&&!f.dead;
// sits a creature's lowest rest-pose point on the ground, using a wrapper the animation never touches
function seatFoe(f){if(f.seat)return f;const seat=new THREE.Group();while(f.b.children.length)seat.add(f.b.children[0]);f.b.add(seat);
 let low=Infinity;const at=new THREE.Matrix4(),box=new THREE.Box3();
 const visit=(o,parent)=>{o.updateMatrix();const m=parent.clone().multiply(o.matrix);if(o.isMesh&&!o.material.transparent){o.geometry.computeBoundingBox();low=Math.min(low,box.copy(o.geometry.boundingBox).applyMatrix4(m).min.y);}for(const c of o.children)visit(c,m);};
 visit(seat,at);f.feetOffsetY=Number.isFinite(low)?-low:0;seat.position.y=f.feetOffsetY;f.seat=seat;return f;}
const near=(c,r,fn)=>{for(let i=0;i<foes.length;i++){const f=foes[i];if(live(f)&&f.g.position.distanceTo(c)<r+f.rad-FR)fn(f);}for(const w of wildlife)if(live(w)&&w.g.position.distanceTo(c)<r+w.rad-FR)fn(w);};
const melee=(c,r,fn)=>{const shut=inSafe(c.x,c.z);near(c,r,f=>{if(!shut||f.beast)fn(f);});};
let byAlly=null;
function damage(f,amt,crit,from,push,stun=0,mult=1){if(!live(f))return;const heavy=amt>=170;amt=Math.round(amt*mult*(byAlly?1:power()));
 if(f.state==='spawn'){f.g.scale.setScalar(1);f.state='idle';}
 amt=Math.round(amt*(byAlly?1:strikeSpell?spellPower():attackPower()));
 if(f.beast){hurtBeast(f,amt,crit,from,push);return;}
 if(f.wardBy){const w=f.wardBy;if(w.ward===f&&live(w)){amt=Math.max(1,Math.round(amt*WARD_SHARE));if(clock-(f.wardTold??-9)>1.2){f.wardTold=clock;number(f.g.position,'Warded',false,'xp');}}else f.wardBy=null;}
 if(f.guard){amt=Math.round(f.guard(f,amt,heavy,from));if(!(amt>0)){if(f.boss&&f.hit<=0){f.hit=.12;number(f.g.position,'Shielded',false,'xp');}return;}
  if(f.boss){stun=0;push=0;}else if(f.state==='cracked'||f.state==='curl'||(f.kind==='blossom'&&f.state==='stun')||f.kind==='warden')stun=0;}
 f.hp-=amt;f.hit=.18;if(byAlly)f.ra=(f.ra||0)+amt;else f.rh=(f.rh||0)+amt;
 const weighty=crit||heavy||f.hp<=0;
 f.v.subVectors(f.g.position,from).setY(0).normalize().multiplyScalar(push?Math.sign(push)*Math.min(13,Math.abs(push)*Math.max(.7,Math.min(1.4,amt/110)))*(f.elder?.2:f.kind==='shell'?.55:1):0);
 flashOn(f);if(weighty){const s=f.hp<=0?STOP.kill:heavy?STOP.heavy:STOP.crit;f.stop=s;if(!strikeSpell){if(byAlly){if(byAlly.attackStyle==='melee')ally.stop=s;}else heroStop=s;}if(!byAlly)shake=Math.max(shake,heavy?.3:.18);}
 // the elder only staggers to the heaviest blows
 if(stun&&(!f.elder||heavy)){f.state='stun';f.t=f.elder?.3:stun;f.b.position.y=0;}
 else if(f.state==='idle')f.state='chase';
 number(f.g.position,crit?amt+'!':amt,crit);if(crit)sfx('crit');else if(!(f.kind==='shell'&&f.shell>0))sfx(f.elder?'armourhit':'thwack');if(!byAlly){combo++;comboT=3;best=Math.max(best,combo);}
 if(f.hp<=0){sfx('pop');flashOff(f);f.skin.emissive.setScalar(0);f.v.set(0,0,0);f.b.scale.set(1,1,1);f.b.position.y=0;f.dead=.3;dust(f.g.position,f.elder?16:6,f.elder?3:1);if(!(f.temp&&f.camp===bossCamp)){killDrops(f);dropCoins(f);}onKill(f);}}
function hurt(d,fx,fz){if(over||frozen()||inv>0||inSafe(hero.root.position.x,hero.root.position.z))return;if(dodge>0){if(clock-slipAt>.4){slipAt=clock;sfx('slip');}return;}cancelFishing();sfx(equipped.armour==='traveler'?'thud':'armourhit');d=Math.max(1,Math.round(d*takenShare()));hp=Math.max(0,hp-d);hurtAt=clock;inv=1;combo=0;shake=Math.max(shake,Math.min(.55,.22+d*.01));flashOn(hero);shove(heroPush,hero.root.position,fx,fz,Math.min(6,2.5+d*.15));number(hero.root.position,'-'+d,false);
 if(hp<.5){hp=0;over=true;cancelSwipe();casting=false;stormRun++;stormActive=false;stopWind();dropStormFx();storm=dashT=0;queue.length=0;target=null;
  closeTalk();resetBoss();resetPassThree();$('result').textContent='The lantern carries you home to Oakhaven. Best combo: '+best+'.';$('over').hidden=false;armAgain();}}
let againTimer=0;
function armAgain(){const b=$('again');clearTimeout(againTimer);b.disabled=true;againTimer=setTimeout(()=>{if(!over)return;b.disabled=false;b.focus();},500);}
function banner(text){const b=$('banner');b.textContent=text;b.classList.remove('show');void b.offsetWidth;b.classList.add('show');}
const distFrom=(f,x,z)=>hyp(f.g.position.x-x,f.g.position.z-z);
function updateCamps(dt){const h=hero.root.position;
 for(let n=0;n<CAMPS.length;n++){const c=CAMPS[n];let alive=0;for(let i=0;i<c.members.length;i++)if(c.members[i].on)alive++;c.alive=alive;
  const crownless=c.elder&&!c.members.some(f=>f.elder&&f.on);
  if(alive&&!crownless){c.timer=0;continue;}
  if(c.timer<=0)c.timer=c.elder?150:75;
  c.timer-=dt;if(c.timer<=0){ // never pop in on top of the keeper
   if(hyp(h.x-c.x,h.z-c.z)<24)c.timer=4;else for(let i=0;i<c.members.length;i++)if(!c.members[i].on)wake(c.members[i]);}}}
function updateFoes(dt){const h=hero.root.position,haven=inSafe(h.x,h.z);let attackers=0;for(let i=0;i<foes.length;i++){const f=foes[i];if(live(f)&&f.kind!=='warden'&&(f.state==='windup'||f.state==='lunge'))attackers++;}
 for(let i=0;i<foes.length;i++){const f=foes[i];if(!f.on)continue;
  const p=f.g.position,away=hyp(h.x-p.x,h.z-p.z);
  f.g.visible=away<55;
  if(f.stop>0){f.stop-=dt;continue;}
  if(!f.dead&&f.state!=='idle'&&!f.boss)aggro(f,dt);
  if(f.dead){f.dead-=dt;f.g.scale.setScalar(Math.max(.01,f.dead/.3));if(f.dead<=0){f.on=false;f.dead=0;f.g.visible=false;}continue;}
  if(away>45&&f.state==='idle')continue;              // distant camps rest
  if(f.ai){f.ai(f,dt);continue;}
  const px=p.x,pz=p.z;knock(p,f.v,dt,f.rad);
  if(f.state==='idle')noticeAlly(f);const q=quarry(f),safe=q===h&&haven;
  const dx=q.x-p.x,dz=q.z-p.z,d=hyp(dx,dz)||.001,sq=Math.sin(clock*4+f.phase)*.06,e=f.elder;
  let sx=1-sq*.5,sy=1+sq,glow=0,face=Math.atan2(dx,dz);const slow=f.chill>0?.45:1;if(f.chill>0)f.chill-=dt;f.t-=dt*slow;
  const strayed=distFrom(f,f.camp.x,f.camp.z)>(e?14:19);
  if(f.state!=='spawn'&&f.state!=='return'&&f.state!=='idle'&&(over||safe||strayed)){f.state='return';f.b.position.y=0;f.mark=false;}
  if(f.state!=='return'){f.near=1e9;f.stuck=0;}
  switch(f.state){
   case 'spawn':f.g.scale.setScalar(Math.max(.01,1-Math.max(0,f.t)/.6));if(f.t<=0){f.g.scale.setScalar(1);f.state='idle';}break;
   case 'idle':{const wx=f.home.x+Math.cos(clock*.35+f.phase*2)*1.6,wz=f.home.z+Math.sin(clock*.47+f.phase)*1.6;p.x+=(wx-p.x)*Math.min(1,dt*.8);p.z+=(wz-p.z)*Math.min(1,dt*.8);face=Math.atan2(wx-p.x,wz-p.z);
     if(!over&&!safe&&(d<(e?12:9)||f.hp<f.max)&&distFrom(f,f.camp.x,f.camp.z)<15)f.state='chase';}break;
   case 'return':{const hx=f.home.x-p.x,hz=f.home.z-p.z,hd=hyp(hx,hz);face=Math.atan2(hx,hz);
     if(hd<.6){f.state='idle';f.hp=f.max;f.b.position.y=0;break;}
     if(hd<f.near-.3){f.near=hd;f.stuck=0;}else f.stuck+=dt;
     // no progress: sidestep the obstacle, and as a last resort regrow at home
     if(f.stuck>4){wake(f);break;}
     const turn_=f.stuck>.6?(f.phase%2?1.35:-1.35)*(f.stuck>2.3?-1:1):0,go=Math.atan2(hx,hz)+turn_,sp=(e?3:3.6)*slow*dt;
     face=go;p.x+=Math.sin(go)*sp;p.z+=Math.cos(go)*sp;f.b.position.y=Math.abs(Math.sin(clock*9+f.phase))*.14;}break;
   case 'chase':{const reach=e?3.6:2.1;if(d>(e?2.6:1.5)){const sp=(e?2.1:2.7)*slow;p.x+=dx/d*sp*dt;p.z+=dz/d*sp*dt;f.b.position.y=Math.abs(Math.sin(clock*(e?6:9)+f.phase))*(e?.2:.14);}
     if(d<reach&&(e||attackers<3)){f.state='windup';f.t=e?1.15:WIND.sprout;f.b.position.y=0;f.dir.set(dx/d,0,dz/d);attackers++;}}break;
   case 'windup':{const k=1-Math.max(0,f.t)/(e?1.15:WIND.sprout);sx=1+.32*k;sy=1-.38*k;glow=k*.55;
     // the aim locks for the last third, so stepping aside works
     if(k<.65)f.dir.set(dx/d,0,dz/d);face=Math.atan2(f.dir.x,f.dir.z);
     if(f.t<=0){f.state='lunge';f.t=e?.42:.28;f.struck=f.struckAlly=false;}}break;
   case 'lunge':p.addScaledVector(f.dir,(e?11:9)*slow*dt);sx=.82;sy=1.25;f.b.position.y=(e?.8:.35)*Math.sin(Math.max(0,f.t)/(e?.42:.28)*Math.PI);face=f.g.rotation.y;
     if(!f.struck&&hyp(h.x-p.x,h.z-p.z)<(e?2:1.1)){f.struck=true;hurt(Math.round((e?22:11)*(f.dmgK||1)),p.x,p.z);}
     if(!f.struckAlly&&allyNear(p.x,p.z,e?2:1.1,(e?22:11)*(f.dmgK||1)))f.struckAlly=true;
     if(f.t<=0){if(e){shake=Math.max(shake,.4);shock(p,3.2,0xffc04d);dust(p,8,2.4);}f.state='recover';f.t=e?1.5:RECOVER.sprout;f.b.position.y=0;}break;
   default:if(f.t<=0)f.state='chase';}
  // the haven boundary holds against every kind of movement
  const sdx=p.x-SAFE.x,sdz=p.z-SAFE.z,sd=hyp(sdx,sdz),limit=SAFE.r+f.rad;if(sd<limit){p.x=SAFE.x+sdx/(sd||1)*limit;p.z=SAFE.z+sdz/(sd||1)*limit;}
  dryStep(p,px,pz);
  f.hit=Math.max(0,f.hit-dt);const hk=f.hit/.18;
  f.b.scale.set(sx+hk*.25,sy-hk*.25,sx+hk*.25);
  if(f.chill>0)f.skin.emissive.setRGB(.12+glow*.5,.42+glow*.3,.75);else f.skin.emissive.setRGB(glow,glow*.55,glow*.1);
  const turn=face-f.g.rotation.y;f.g.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*Math.min(1,dt*10);}}

function stormHit(f){const c=Math.random()<critChance(0),base=48+Math.random()*16|0;strikeSpell=true;damage(f,c?base*1.6:base,c,hero.root.position,-4,.4,WEAPONS[equipped.weapon].dmg);strikeSpell=false;}
function face(){let found=null,d=4;for(const f of foes){const x=f.g.position.distanceTo(hero.root.position)-f.rad+FR;if(live(f)&&x<d){d=x;found=f;}}if(found)hero.root.rotation.y=Math.atan2(found.g.position.x-hero.root.position.x,found.g.position.z-hero.root.position.z);}
function doSwipe(){if(over||frozen()||wheelOpen||!confirmEl.hidden||fishing)return;if(casting||stormActive||storm>0||dashT>0||galeT>0){bufSwipe=BUFFER;return;}if(cd.swipe>0){bufSwipe=BUFFER;return;}bufSwipe=0;did('swipe');
 step=chainT>0?(step+1)%3:0;const last3=step===2;const W=WEAPONS[equipped.weapon],R=W.reach;swingDur=(last3?.42:.3)*W.pace;swing=swingDur;cd.swipe=CD.swipe=(last3?.65:.3)*W.pace;chainT=last3?0:.95*W.pace;face();
 const pos=hero.root.position.clone(),a=hero.root.rotation.y,dir=a-Math.PI/2,sign=step===1?-1:1,run=swipeRun;
 after(.09*W.pace,()=>{if(run!==swipeRun)return;sfx('whoosh');if(last3){swipe(pos,dir,2.7*R,0xfff4c0);swipe(pos,dir+Math.PI,2.7*R,0xffa640);shock(pos,3*R,0xffd36b);}else{swipe(pos,dir,1.9*R,0xfff4c0,0,sign);swipe(pos,dir,1.45*R,0xffa640,.03,sign);}
  const fx0=Math.sin(a),fz0=Math.cos(a);let landed=false;
  melee(pos,(last3?2.9:2.4)*R,f=>{const x=f.g.position.x-pos.x,z=f.g.position.z-pos.z,d=hyp(x,z)||1;if(!last3&&(x*fx0+z*fz0)/d<W.dot)return;
   const c=Math.random()<critChance(W.crit),base=(last3?180:90)+Math.random()*20|0;damage(f,c?base*2:base,c,pos,last3?11:5,last3?.5:0,W.dmg);landed=true;});
  if(landed){shake=last3?.3:.1;dust(new THREE.Vector3(pos.x+fx0*1.3,0,pos.z+fz0*1.3),3,.6);}});}
const dashDir=new THREE.Vector3();
function doDash(){if(over||frozen()||wheelOpen||!confirmEl.hidden)return;if(casting||stormActive||storm>0||galeT>0||cd.dash>0){bufDash=BUFFER;return;}bufDash=0;heroStop=0;cancelFishing();did('dodge');
 cancelSwipe();
 readMove(dashDir);if(!dashDir.lengthSq())dashDir.set(Math.sin(hero.root.rotation.y),0,Math.cos(hero.root.rotation.y));dashDir.normalize();
 hero.root.rotation.y=Math.atan2(dashDir.x,dashDir.z);cd.dash=CD.dash;dashT=.18;dodge=DODGE_TIME;target=null;sfx('dodge');dust(hero.root.position,5,.8);}
function doStorm(){if(over||frozen()||casting||stormActive||storm>0||cd.storm>0||dashT>0||galeT>0)return;cancelFishing();stormActive=true;const run=stormRun;cd.storm=CD.storm;
 // the live position, so the rune and the whirlwind travel together
 const pos=hero.root.position;cancelSwipe();casting=true;
 // the rune's outer ring is drawn at the finisher's real radius
 decal(pos,STORM_R*2*128/120,0xff7a2e,2.3);
 // warning, then burst, then fade
 after(.35,()=>{if(run!==stormRun)return;casting=false;storm=1.7;stormTick=0;sfx('wind');spellVisual(()=>{vortex(pos,1.7);shock(pos,4,0xfff0b0);shock(pos,3,0xffa640,.1);dust(pos,14,2.6);});shake=.35;});
 after(2.05,()=>{if(run!==stormRun)return;stormActive=false;sfx('boom');spellVisual(()=>{swipe(pos,0,3.2,0xfff4c0);swipe(pos,Math.PI,3.2,0xffa640);shock(pos,4.5,0xffd36b);dust(pos,10,3);});strikeSpell=true;melee(pos,STORM_R,f=>damage(f,220,true,pos,11,.7,WEAPONS[equipped.weapon].dmg));strikeSpell=false;freeze=.09;shake=.5;});}
function restart(){calmCombat();clearTimeout(againTimer);cancelSwipe();casting=false;stormRun++;stormActive=false;
 motion.speed=motion.capeV=motion.tailV=motion.spin=motion.sway=0;motion.cape=.1;motion.tail=.15;want.fill(0);have.fill(0);bannered.clear();bannerClock=zoneT=0;resetPassThree();resetBoss();clearEnemyBolts();for(const f of foes)if(f.temp)dismiss(f);
 stopWind();closeTalk();queue.length=0;const bn=$('banner');bn.classList.remove('show');bn.textContent='';for(const e of fx)freeFx(e);fx.length=0;for(const n of nums)n.el.remove();nums.length=0;
 for(const f of foes)if(live(f)&&f.state!=='idle'&&f.state!=='spawn'){f.g.scale.setScalar(1);f.hp=f.max;f.state='return';f.near=1e9;f.stuck=0;f.b.position.y=0;f.skin.emissive.setScalar(0);f.hit=0;f.v.set(0,0,0);if(f.ai)restoreFoe(f);}
 hp=maxHp();for(const k in cd)cd[k]=0;inv=dodge=dashT=storm=swing=shake=freeze=combo=comboT=step=chainT=0;cd.swipe=cd.dash=cd.storm=0;queued=false;over=false;
 hero.root.position.set(SPAWN.x,0,SPAWN.z);hero.root.rotation.y=SPAWN.facing;camPos.copy(hero.root.position);motion.prev.copy(hero.root.position);motion.facing=SPAWN.facing;cam.yaw=cam.yawGoal=0;
 zone=pendingZone='Oakhaven';target=null;stick.set(0,0,0);for(const k in keys)keys[k]=false;$('over').hidden=true;$('again').blur();resetAlly();}

const keys={},stick=new THREE.Vector3();
function readMove(v){v.set((keys.d||keys.arrowright?1:0)-(keys.a||keys.arrowleft?1:0),0,(keys.s||keys.arrowdown?1:0)-(keys.w||keys.arrowup?1:0));if(!v.lengthSq())v.copy(stick);const s=Math.sin(cam.yaw),c=Math.cos(cam.yaw),x=v.x,z=v.z;v.set(x*c+z*s,0,z*c-x*s);return v;}
addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const k=e.key.toLowerCase();
 if(e.target&&(e.target.tagName==='TEXTAREA'||e.target.tagName==='INPUT')&&!(e.target.type==='range'&&k==='tab')){if(k==='escape')closeMenu();return;}
 if(k==='m'){if(!e.repeat)setMuted(!muted);return;}if(k==='0'){resetView();return;}if(over){if(k==='escape')closeConfirm();return;}
 if(!$('confirm').hidden){if(k==='escape')closeConfirm();return;}
 if(wheelOpen){if(k==='escape'){closeWheel();return;}if(k.startsWith('arrow')){e.preventDefault();pickWheel(wheelPick<0?0:(wheelPick+(k==='arrowleft'||k==='arrowup'?WHEEL.length-1:1))%WHEEL.length);return;}
  if(k==='enter'&&wheelPick>=0){e.preventDefault();const i=wheelPick;closeWheel();WHEEL[i].run();return;}}
 if(k==='escape'){closeTalk();closeMenu();cancelFishing();return;}
 if(k==='u'){if(!e.repeat&&!talking&&menu!=='quest')toggleAlly();return;}
 if(!menu&&!talking){if(k==='t'){if(!e.repeat)openWheel(true);return;}if(k==='g'){if(!e.repeat)quickPing();return;}if(k==='z'){if(!e.repeat)setStance();return;}}
 if(k==='tab'){if(over)return;e.preventDefault();if(menu||talking)stepFocus(menu?menuEl():talkEl,e.shiftKey?-1:1);else if(!e.repeat)toggleInventory();return;}
 if(k==='i'){e.preventDefault();if(!e.repeat)toggleInventory();return;}
 if(k==='j'){e.preventDefault();if(!e.repeat)toggleJournal();return;}
 if(k==='o'||k==='h'){e.preventDefault();if(!e.repeat)openSettings();return;}
 if(menu){if(k.startsWith('arrow')){e.preventDefault();stepFocus(menuEl(),k==='arrowleft'||k==='arrowup'?-1:1);}
  else if(!e.repeat&&((k==='e'&&menu!=='bag')||(k==='c'&&menu==='camp'))){e.preventDefault();closeMenu();}
  // the keeper can stroll away from a shop, which closes it
  else if(menu==='shop'&&'wasd'.includes(k)&&k.length===1)keys[k]=true;return;}
 if(fishing&&!talking&&(k===' '||k==='e'||(k==='enter'&&e.target===reelEl))){e.preventDefault();if(!e.repeat)fishPress();return;}
 keys[k]=true;
 if(talking){if(k==='e'&&!e.repeat){closeTalk();return;}if(k.startsWith('arrow'))e.preventDefault();return;}
 if(k==='e'){if(!e.repeat)interact();return;}
 if(k==='f'){if(!e.repeat)shootBolt(mouse.seen?cursorPoint(mouse.x,mouse.y):null);return;}
 if(k==='c'){if(!e.repeat)campButton();return;}
 if(k===' '){e.preventDefault();if(!e.repeat)doSwipe();}if(!e.repeat){if(k==='shift'||k==='k')doDash();if(k==='q'||k==='1')castSlot(0);if(k==='v'||k==='2')castSlot(1);if(k==='r')usePotion('healthPotion');}if(k.startsWith('arrow'))e.preventDefault();});
addEventListener('keyup',e=>{const k=e.key.toLowerCase();keys[k]=false;if(k==='t')releaseWheel();});
addEventListener('blur',()=>{rightTap=null;for(const k in keys)keys[k]=false;stick.set(0,0,0);ptr=null;fingers.clear();pinching=false;orbitX=null;});
let target=null,stall=0,ptr=null;const ray=new THREE.Raycaster(),ground=new THREE.Plane(new THREE.Vector3(0,1,0),0),ndc=new THREE.Vector2();
function setTarget(e,mark){const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),camera);const p=new THREE.Vector3();
 if(ray.ray.intersectPlane(ground,p)){p.x=clampB(p.x);p.z=clampB(p.z);target=p;stall=0;if(mark)shock(p,.7,0xffffff);}}
const CONTROLS={
 keys:[['Move','WASD, arrows or click'],['Swipe','Space, three presses chain'],['Dodge','Shift'],['Bolt','F or right-click'],['Spells','Q or 1, V or 2'],['Potion','R'],['Sneak','Hold X'],['Talk, fish, gather','E'],['Camp','C'],['Bag','I or Tab'],['Quests','J'],['Settings','O or H'],['Rook','Hold T for orders, G ping, Z stance, U gear'],['View','Wheel zooms, right-drag turns, 0 resets'],['Sound','M'],['Close a panel','Esc']],
 touch:[['Move','Tap the ground, or drag to steer'],['Sneak','Drag lightly, or use Sneak'],['Fight','Swipe, Dodge, Bolt and spells'],['Talk, fish, gather','Tap the prompt'],['Camp','Camp button'],['Bag and quests','Bag button'],['Rook','Orders and Gear on his card'],['View','Pinch to zoom']]};
function hints(touch){const list=$('keys');list.textContent='';for(const [k,v] of CONTROLS[touch?'touch':'keys']){const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=k;b.textContent=v;list.append(a,b);}
 $('overHint').textContent='Dodge as an enemy winds up, and keep a potion ready.';tipNow=null;
 // desktop readouts are display only: out of the tab order and hidden from assistive technology
 if(touch)$('acts').removeAttribute('aria-hidden');else $('acts').setAttribute('aria-hidden','true');
 for(const id of ['bSwipe','bDash','bBolt','bStorm','bSpell2'])$(id).tabIndex=touch?0:-1;}
function stepFocus(el,next){const list=[...el.querySelectorAll('button:not(:disabled),input[type=range]')].filter(b=>!b.hidden);if(!list.length)return;const at_=list.indexOf(document.activeElement);
 list[at_<0?(next>0?0:list.length-1):(at_+next+list.length)%list.length].focus();}
function touchMode(){document.body.classList.add('touch');hints(true);}
hints(false);if(matchMedia('(pointer:coarse)').matches)touchMode();
const cv=renderer.domElement;
const fingers=new Map();let pinch=0,pinching=false,orbitX=null,rightTap=null;
const spread=()=>{let ax=0,ay=0,n=0,d=0;for(const f of fingers.values()){if(n===0){ax=f.x;ay=f.y;}else if(n===1)d=hyp(f.x-ax,f.y-ay);n++;}return d;};
cv.addEventListener('contextmenu',e=>e.preventDefault());
cv.addEventListener('wheel',e=>{e.preventDefault();const unit=e.deltaMode===1?32:e.deltaMode===2?400:1;zoom(cam.goal*Math.exp(Math.max(-240,Math.min(240,e.deltaY*unit))*.0012));},{passive:false});
cv.addEventListener('pointerdown',e=>{
 if(e.pointerType==='mouse'&&document.body.classList.contains('touch')){document.body.classList.remove('touch');hints(false);}
 if(e.pointerType==='touch'){touchMode();fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});try{cv.setPointerCapture(e.pointerId);}catch{}
  // a second finger turns the gesture into a pinch: drop any tap or steering in progress
  if(fingers.size>1){pinching=true;ptr=null;stick.set(0,0,0);pinch=spread();return;}
  if(pinching)return;}
 else if(e.button===2){orbitX=e.clientX;rightTap={x:e.clientX,y:e.clientY,moved:false};try{cv.setPointerCapture(e.pointerId);}catch{}return;}
 else if(e.button!==0)return;
 if(over||menu||ptr||fishPress())return;
 cancelFishing();
 ptr={id:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',drag:false};try{cv.setPointerCapture(e.pointerId);}catch{}
 if(!ptr.touch)setTarget(e,true);});
cv.addEventListener('pointermove',e=>{
 const f=fingers.get(e.pointerId);if(f){f.x=e.clientX;f.y=e.clientY;}
 if(pinching){if(fingers.size>1){const d=spread();if(pinch>0&&d>0)zoom(cam.goal*pinch/d);pinch=d;}return;}
 if(e.pointerType==='mouse'){mouse.x=e.clientX;mouse.y=e.clientY;mouse.seen=true;if(rightTap&&hyp(e.clientX-rightTap.x,e.clientY-rightTap.y)>=6)rightTap.moved=true;}
 if(e.pointerType==='mouse'&&(e.buttons&2)){if(rightTap&&!rightTap.moved){orbitX=e.clientX;return;}if(orbitX!==null){cam.yawGoal-=(e.clientX-orbitX)*.007;}orbitX=e.clientX;return;}
 if(!ptr||e.pointerId!==ptr.id||over)return;const x=e.clientX-ptr.x,y=e.clientY-ptr.y;if(hyp(x,y)>14)ptr.drag=true;
 if(!ptr.drag)return;if(ptr.touch){target=null;const push=hyp(x,y);if(push>8)stick.set(x,0,y).normalize().multiplyScalar(push<46?.6:1);else stick.set(0,0,0);}else if(e.buttons&1)setTarget(e,false);});
const release=e=>{
 if(e.pointerType==='mouse'&&rightTap&&!(e.buttons&2)){if(e.type==='pointerup'&&e.button===2&&!rightTap.moved&&hyp(e.clientX-rightTap.x,e.clientY-rightTap.y)<6)shootBolt(cursorPoint(e.clientX,e.clientY));if(e.type!=='lostpointercapture')rightTap=null;}
 if(e.pointerType==='mouse'&&e.type==='lostpointercapture')rightTap=orbitX=null;
 if(e.pointerType==='mouse'&&!(e.buttons&2))orbitX=null;
 fingers.delete(e.pointerId);if(pinching){if(!fingers.size)pinching=false;else pinch=spread();return;}
 if(!ptr||e.pointerId!==ptr.id||(e.pointerType==='mouse'&&(e.buttons&1)))return;
 if(e.type==='pointerup'&&ptr.touch&&!ptr.drag&&!over)setTarget(e,true);ptr=null;stick.set(0,0,0);};
for(const t of ['pointerup','pointercancel','lostpointercapture'])cv.addEventListener(t,release);
const acts={swipe:$('bSwipe'),dash:$('bDash'),bolt:$('bBolt'),storm:$('bStorm'),spell2:$('bSpell2')},meter={};
for(const k in acts){meter[k]=acts[k].querySelector('i');const go={swipe:doSwipe,dash:doDash,bolt:()=>shootBolt(null),storm:()=>castSlot(0),spell2:()=>castSlot(1)}[k];
 // pointerdown so a second finger works while the first one steers
 acts[k].addEventListener('pointerdown',e=>{e.preventDefault();go();});
 acts[k].addEventListener('click',e=>{if(e.detail===0)go();});}
$('again').onclick=restart;
// a key still held from the fight must not repeat into the button
$('again').addEventListener('keydown',e=>{if(e.repeat)e.preventDefault();});

const move=new THREE.Vector3(),was=new THREE.Vector3(),glowQ=new THREE.Quaternion(),at=new THREE.Vector3();
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
const zoneEl=$('zone'),campEl=$('camp'),bagEl=$('bag'),comboEl=$('combo'),hintEl=$('hint');
function makeBar(cls){const el=document.createElement('div');el.className='life '+cls;el.hidden=true;const i=document.createElement('i');el.appendChild(i);document.body.appendChild(el);return {el,i};}
const heroBar=makeBar('mine'),foeBars=foes.map(f=>makeBar(f.elder?'boss':'theirs'));
function pin(el,v){at.copy(v).project(camera);el.style.visibility=at.z<1?'':'hidden';el.style.transform=`translate(${(at.x+1)/2*stage.clientWidth}px,${(1-at.y)/2*stage.clientHeight}px) translate(-50%,-50%)`;}
const headPos=new THREE.Vector3();
let lost=false;
renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;$('err').textContent='The graphics paused. They should come back in a moment; reload if they do not.';$('err').hidden=false;});
renderer.domElement.addEventListener('webglcontextrestored',()=>{lost=false;$('err').hidden=true;});
function settleFoe(f){const p=f.g.position;
 const haven=()=>{const dx=p.x-SAFE.x,dz=p.z-SAFE.z,d=hyp(dx,dz),limit=SAFE.r+f.rad;if(d<limit){p.x=SAFE.x+(d?dx/d:1)*limit;p.z=SAFE.z+(d?dz/d:0)*limit;}};
 haven();pushOut(p,f.boss?f.rad*.7:f.rad);dryStep(p,f.px,f.pz);haven();
 if(!walkable(p.x,p.z)){p.x=f.px;p.z=f.pz;}}
function separateFoes(){const h=hero.root.position;
 for(let i=0;i<foes.length;i++){const f=foes[i];f.px=f.g.position.x;f.pz=f.g.position.z;}
 for(let pass=0;pass<2;pass++){for(let i=0;i<foes.length;i++){const a=foes[i];if(!live(a)||!a.g.visible||a.state==='leap')continue;const p=a.g.position;
  for(let j=i+1;j<foes.length;j++){const c=foes[j];if(!live(c)||c.state==='leap')continue;const q=c.g.position,dx=q.x-p.x,dz=q.z-p.z,reach=(a.girth||a.rad)+(c.girth||c.rad);if(dx*dx+dz*dz>=reach*reach)continue;const d=Math.sqrt(dx*dx+dz*dz),o=reach-d;if(o>0){const nx=d?dx/d:1,nz=d?dz/d:0;p.x-=nx*o/2;p.z-=nz*o/2;q.x+=nx*o/2;q.z+=nz*o/2;settleFoe(c);}}
  const dx=p.x-h.x,dz=p.z-h.z,near=KR+a.rad;if(dx*dx+dz*dz<near*near){const d=Math.sqrt(dx*dx+dz*dz),o=near-d;p.x+=(d?dx/d:1)*o;p.z+=(d?dz/d:0)*o;}
  settleFoe(a);}}}
function separateVillagers(){const h=hero.root.position,gap=KR+.42;
 for(let i=0;i<RESIDENTS.length;i++){const q=RESIDENTS[i].p.root.position;let dx=q.x-h.x,dz=q.z-h.z,d=hyp(dx,dz);if(d>=gap)continue;
  const vx=q.x,vz=q.z,hx=h.x,hz=h.z,half=(gap-d)/2;q.x+=(d?dx/d:1)*half;q.z+=(d?dz/d:0)*half;pushOut(q,.42);dryStep(q,vx,vz);
  // the keeper takes whatever overlap the villager could not give up
  dx=h.x-q.x;dz=h.z-q.z;d=hyp(dx,dz);if(d<gap){h.x=q.x+(d?dx/d:-1)*gap;h.z=q.z+(d?dz/d:0)*gap;pushOut(h,KR);dryStep(h,hx,hz);}}}
function separate(){if(!frozen())separateFoes();if(!over)separateVillagers();}

// ================= GATHERING =================
const gain=(k,n=1)=>{resources[k]=Math.min(9999,resources[k]+n);};
const resources={wood:0,herb:0,rawMeat:0,hide:0,commonFish:0,silverFish:0,goldenFish:0,heartySkewer:0,grilledFish:0,healthPotion:0,windTonic:0,hunterDraught:0},RESOURCES=[];
{const bark=surfaced('bark',toon(0x9a6a45)),leaf=toon(0x6fbf6a,false),bud=noLine(new THREE.MeshBasicMaterial({color:0xc9fff0})),amber=noLine(new THREE.MeshBasicMaterial({color:0xffe08a}));
 const anchors=[];for(let i=4;i<pines.length;i+=9)anchors.push(pines[i]);for(let i=3;i<trees.length;i+=11)anchors.push(trees[i]);anchors.push(...logs,...pillars.filter((_,i)=>i%2===0));
 // two sure finds just outside the village
 anchors.unshift({x:-6,z:13},{x:7,z:8});
 for(const a of anchors){if(RESOURCES.length>=44)break;const type=RESOURCES.length%2?'herb':'wood',g=new THREE.Group();let x,z,ok=false;
  for(let k=0;k<10&&!ok;k++){const t=k*1.9+a.x;x=a.x+Math.cos(t)*1.9;z=a.z+Math.sin(t)*1.9;const q={x,z};pushOut(q,.6);x=q.x;z=q.z;ok=walkable(x,z)&&!inSafe(x,z);}
  if(!ok)continue;g.position.set(x,0,z);scene.add(g);
  if(type==='wood'){for(let i=0;i<3;i++){const s=mesh(new THREE.CylinderGeometry(.07,.085,.85,7),bark,0,.1+i*.07,(i-1)*.12,g);s.rotation.set(0,i*.5-.5,Math.PI/2);}mesh(new THREE.OctahedronGeometry(.07),amber,0,.48,0,g);}
  else{for(let i=0;i<6;i++){const s=mesh(new THREE.ConeGeometry(.08,.42,5),leaf,Math.cos(i)*.14,.19,Math.sin(i)*.14,g);s.rotation.set(Math.sin(i)*.55,0,-Math.cos(i)*.55);}for(let i=0;i<3;i++)mesh(new THREE.OctahedronGeometry(.065),bud,Math.cos(i*2.1)*.17,.46,Math.sin(i*2.1)*.17,g);}
  const glow=mesh(floorQuad,flat(type==='wood'?0xffd36b:0x8dffd9,.55,true,softTex),0,.05,0,g);glow.scale.set(1.7,1,1.7);
  RESOURCES.push({type,x,z,g,glow,away:0});}}
function collect(n){if(n.away>0)return;n.away=90;n.g.visible=false;gain(n.type);grantXp(minor(4));progress('gather',n.type,1,n);did('gather');sfx('gather');number(n.g.position,'+1 '+(n.type==='wood'?'Wood':'Herbs'),false);}
function updateResources(dt){const h=hero.root.position;for(let i=0;i<RESOURCES.length;i++){const n=RESOURCES[i];
 if(n.away>0){if(!frozen())n.away-=dt;if(n.away<=0)n.g.visible=true;continue;}
 n.pulse=.4+.25*Math.sin(clock*2.6+i);
 if(!over&&!frozen()&&Math.abs(h.x-n.x)<.85&&Math.abs(h.z-n.z)<.85)collect(n);}}

// ================= INTERACT =================
const offer={verb:'',label:'',who:null,node:null,x:0,z:0,r:0,found:false},lineNo=new Map();
function consider(d,r,verb,label,who,node,x,z){if(d<r&&d/r<offer.best){offer.best=d/r;offer.found=true;offer.verb=verb;offer.label=label;offer.who=who;offer.node=node;offer.x=x;offer.z=z;offer.r=r;}}
function findOffer(){const h=hero.root.position;offer.found=false;offer.best=1;
 consider(hyp(h.x-BOARD.x,h.z-BOARD.z),2.6,'Read','Noticeboard',null,null,BOARD.x,BOARD.z);
 for(let i=0;i<SPECIALISTS.length;i++){const s=SPECIALISTS[i];consider(hyp(h.x-s.x,h.z-s.z),2.8,hasBusiness(s.name)?'Talk':'Trade',hasBusiness(s.name)?s.name:s.role,s,null,s.x,s.z);}
 for(let i=0;i<VILLAGERS.length;i++){const v=VILLAGERS[i],q=v.p.root.position;consider(hyp(h.x-q.x,h.z-q.z),2.3,'Talk',v.name,v,null,q.x,q.z);}
 pale.offers(h);
 if(canFish())consider(onDock(h.x,h.z)?Math.abs(h.x-DOCK.x0):Math.max(0,lakeDist(h.x,h.z)),onDock(h.x,h.z)?12.5:3.3,'Fish','Silverpond',null,null,h.x,h.z);
 for(const c of campsites)consider(hyp(h.x-c.x,h.z-c.z),3.6,'Camp','',null,null,c.x,c.z);
 for(const n of loot)if(n.on&&!n.pull)consider(flatDistance(n.g.position,h),3.6,'Gather',LOOT_TYPES[n.type].name,null,n,n.g.position.x,n.g.position.z);
 for(const n of coins)if(n.on&&!n.pull)consider(flatDistance(n.g.position,h),3.6,'Gather','Coins',null,n,n.g.position.x,n.g.position.z);
 for(let i=0;i<RESOURCES.length;i++){const n=RESOURCES[i];if(n.away<=0)consider(hyp(h.x-n.x,h.z-n.z),2,'Gather',n.type==='wood'?'Branches':'Herbs',null,n,n.x,n.z);}}
let talking=null;const promptEl=$('prompt'),talkEl=$('talk');
function interact(){if(over||frozen()||fishing||casting||stormActive||storm>0||galeT>0)return;findOffer();if(!offer.found)return;
 if(offer.node){if(offer.node.lantern)pale.use(offer.node);else if(offer.node.body)offer.node.pull=true;else collect(offer.node);return;}
 if(offer.verb==='Fish'){castFish();return;}if(offer.verb==='Camp'){openMenu('camp');return;}
 if(offer.verb==='Trade'){openShop(offer.who);return;}
 if(offer.who&&offer.who.routine&&hasBusiness(offer.who.name)){openQuests('npc',offer.who);return;}
 if(offer.verb==='Read'){openBoard();return;}
 const who=offer.who,n=lineNo.get(who)||0;lineNo.set(who,n+1);
 talking={x:offer.x,z:offer.z,r:Math.min(offer.r,3),who};cancelSwipe();target=null;ptr=null;stick.set(0,0,0);for(const k in keys)keys[k]=false;
 $('talkName').textContent=who.name;$('talkRole').textContent=(who.role||'Villager')+(who.routine?' · '+who.routine:'');const said=who.feast&&quests.done.has('fern_supper')?[who.feast,...who.lines||[]]:who.lines;
 $('talkLine').textContent=who.local?said[n%said.length]:n%2?who.lines[(n>>1)%who.lines.length]:npcHint(who.name);
 if(who.p){const q=who.p.root.position;who.p.root.rotation.y=Math.atan2(hero.root.position.x-q.x,hero.root.position.z-q.z);hero.root.rotation.y=Math.atan2(q.x-hero.root.position.x,q.z-hero.root.position.z);if(who.pause!==undefined)who.pause=30;}
 talkEl.hidden=false;$('talkClose').focus();}
function closeTalk(){if(!talking)return;if(talking.who.pause!==undefined)talking.who.pause=1;talking=null;talkEl.hidden=true;$('talkClose').blur();}
$('talkClose').addEventListener('click',closeTalk);
talkEl.addEventListener('pointerdown',e=>{if(e.target===talkEl){e.preventDefault();closeTalk();}});
promptEl.addEventListener('pointerdown',e=>{e.preventDefault();interact();});
promptEl.addEventListener('click',e=>{if(e.detail===0)interact();});
let promptAt=-1;
function updatePrompt(){const h=hero.root.position;
 if(talking){if(hyp(h.x-talking.x,h.z-talking.z)>talking.r+1.2)closeTalk();if(!promptEl.hidden)promptEl.hidden=true;return;}
 if(clock-promptAt<.1&&clock>=promptAt&&!menu&&!fishing&&!over)return;promptAt=clock;
 findOffer();const show=offer.found&&!over&&!fishing&&!menu;if(promptEl.hidden===show)promptEl.hidden=!show;
 if(show){const t=(document.body.classList.contains('touch')?'':'E · ')+offer.verb+(offer.label?' · '+offer.label:'');if(promptEl.textContent!==t)promptEl.textContent=t;}}

// ================= BADGES, BUBBLES, ZONES =================
function floating(cls,html){const el=document.createElement('div');el.className=cls;el.hidden=true;el.innerHTML=html;document.body.appendChild(el);return el;}
for(const s of SPECIALISTS)s.badge=floating('badge','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+s.icon+'"/></svg>');
for(const v of VILLAGERS)v.bubble=floating('bubble','');
const spot=new THREE.Vector3();
function showAt(el,x,y,z,range){const h=hero.root.position;let ok=!over&&hyp(x-h.x,z-h.z)<range;
 if(ok){spot.set(x,y,z).project(camera);ok=spot.z<1&&Math.abs(spot.x)<1.05&&Math.abs(spot.y)<1.05;}
 if(el.hidden===ok)el.hidden=!ok;if(ok)el.style.transform=`translate(${(spot.x+1)/2*stage.clientWidth}px,${(1-spot.y)/2*stage.clientHeight}px) translate(-50%,-100%)`;}
function updateLabels(){for(let i=0;i<SPECIALISTS.length;i++){const s=SPECIALISTS[i];showAt(s.badge,s.x,2.55,s.z,34);}
 for(let i=0;i<VILLAGERS.length;i++){const v=VILLAGERS[i],q=v.p.root.position;if(v.saying>0){if(v.bubble.textContent!==v.line)v.bubble.textContent=v.line;showAt(v.bubble,q.x,2.45,q.z,18);}else if(!v.bubble.hidden)v.bubble.hidden=true;}}
let zone='Oakhaven',pendingZone='Oakhaven',zoneT=0,bannerClock=0;const bannered=new Map();
function updateZone(dt){const h=hero.root.position;let now='Open meadow';for(let i=0;i<REGIONS.length;i++)if(REGIONS[i].test(h.x,h.z)){now=REGIONS[i].name;break;}
 bannerClock+=dt;if(now!==pendingZone){pendingZone=now;zoneT=0;return;}zoneT+=dt;
 if(now!==zone&&zoneT>.8){zone=now;autosave('zone');if(now!=='Open meadow'&&bannerClock-(bannered.get(now)??-99)>15){bannered.set(now,bannerClock);banner(now);}}}
function campStatus(){const h=hero.root.position;if(inSafe(h.x,h.z))return 'Safe haven';let best=null,d=26;
 for(let i=0;i<CAMPS.length;i++){const c=CAMPS[i],n=hyp(h.x-c.x,h.z-c.z);if(n<d){d=n;best=c;}}
 if(!best)return 'No camps nearby';const name=best.name.replace(/ camp$/,'');if(best.alive)return name+' · '+best.alive+'/'+best.members.length;
 return best.timer>1?name+' · '+Math.ceil(best.timer)+'s':name+' cleared';}

// ================= MINIMAP =================
const mapEl=$('map'),mctx=mapEl.getContext('2d'),MS=4;
const base=document.createElement('canvas');base.width=base.height=160*MS;
{const g=base.getContext('2d'),px=v=>(v+80)*MS;g.fillStyle='#7fb34f';g.fillRect(0,0,base.width,base.height);
 const circle=(x,z,r,fill)=>{g.fillStyle=fill;g.beginPath();g.arc(px(x),px(z),r*MS,0,7);g.fill();};
 g.fillStyle='#4f8a55';g.fillRect(px(WOODS.x0),px(WOODS.z0),(WOODS.x1-WOODS.x0)*MS,(WOODS.z1-WOODS.z0)*MS);
 for(const c of WOODS.clearings)circle(c.x,c.z,c.r,'#a9d768');circle(RUINS.x,RUINS.z,RUINS.r,'#9aa3a8');
 circle(SAFE.x,SAFE.z,SAFE.r,'rgba(255,233,170,.55)');g.strokeStyle='#ffe08a';g.lineWidth=4;g.beginPath();g.arc(px(SAFE.x),px(SAFE.z),SAFE.r*MS,0,7);g.stroke();circle(SAFE.x,SAFE.z,12,'#cfc4bd');
 g.strokeStyle='#e3bd7d';g.lineCap=g.lineJoin='round';for(const p of PATHS){g.lineWidth=p.w*MS;g.beginPath();p.line.forEach((q,i)=>i?g.lineTo(px(q[0]),px(q[1])):g.moveTo(px(q[0]),px(q[1])));g.stroke();}
 g.fillStyle='#57c7df';g.beginPath();for(let i=0;i<=64;i++){const a=i/64*6.283,r=LAKE.radius(a);g[i?'lineTo':'moveTo'](px(LAKE.x+Math.cos(a)*r),px(LAKE.z+Math.sin(a)*r));}g.fill();
 g.fillStyle='#8a5c3d';g.fillRect(px(DOCK.x0),px(DOCK.z-DOCK.half),(DOCK.x1-DOCK.x0)*MS,DOCK.half*2*MS);
 g.fillStyle='#b65b4d';g.fillRect(px(5.5),px(14.5),12,12);
 circle(50,50,10.5,'#d8b988');for(const a of [0,52,104,156,200,312]){const r=a*Math.PI/180;g.fillStyle='#8a5aa8';g.fillRect(px(50+Math.cos(r)*13.2-1.8),px(50+Math.sin(r)*13.2-1.8),3.6*MS,3.6*MS);}}
let mapT=0;
function drawMap(dt){mapT-=dt;if(mapT>0)return;mapT=.08;
 const size=mapEl.width,c=size/2,S=c/38,h=hero.root.position,yaw=cam.yaw,cy=Math.cos(yaw),sy=Math.sin(yaw);
 mctx.setTransform(1,0,0,1,0,0);mctx.clearRect(0,0,size,size);mctx.save();mctx.beginPath();mctx.arc(c,c,c-2,0,7);mctx.clip();mctx.fillStyle='#4d7a3f';mctx.fillRect(0,0,size,size);
 mctx.translate(c,c);mctx.rotate(yaw);mctx.scale(S,S);mctx.translate(-h.x,-h.z);mctx.drawImage(base,-80,-80,160,160);mctx.restore();
 const dot=(x,z,r,fill,keep)=>{const dx=(x-h.x)*S,dz=(z-h.z)*S;let mx=dx*cy-dz*sy,my=dx*sy+dz*cy;const d=hyp(mx,my),lim=c-r-4;if(d>lim){if(!keep)return;mx*=lim/d;my*=lim/d;}
  mctx.fillStyle=fill;mctx.strokeStyle='#17122b';mctx.lineWidth=2;mctx.beginPath();mctx.arc(c+mx,c+my,r,0,7);mctx.fill();mctx.stroke();};
 for(let i=0;i<RESOURCES.length;i++){const n=RESOURCES[i];if(n.away<=0&&hyp(n.x-h.x,n.z-h.z)<22)dot(n.x,n.z,3,n.type==='wood'?'#ffd36b':'#8dffd9');}
 for(const w of wildlife)if(live(w)&&hyp(w.g.position.x-h.x,w.g.position.z-h.z)<18)dot(w.g.position.x,w.g.position.z,2.5,'#eef0d8');
 for(const L of PALE)if(paleSeen.has(L.id))dot(L.x,L.z,5,paleLit.has(L.id)?'#bff6ff':'#8d86b8');
 for(const k of campsites)dot(k.x,k.z,6,'#ffa531');
 for(let i=0;i<CAMPS.length;i++){const k=CAMPS[i];if(k.alive&&!k.elder)dot(k.x,k.z,6,'#ff6b55');}
 for(let i=0;i<SPECIALISTS.length;i++){const s=SPECIALISTS[i];dot(s.x,s.z,4.5,'#c7a4ff');}
 const court=CAMPS[CAMPS.length-1];if(live(boss)){const q=boss.g.position;dot(q.x,q.z,10,'#ffd36b',true);dot(q.x,q.z,5,'#c23a3a',true);}else if(court.alive)dot(court.x,court.z,6,'#ff6b55');
 drawObjective(dot);
 // north marker and the keeper's heading, both following the camera
 mctx.fillStyle='#fff';mctx.font='700 20px Fredoka,system-ui';mctx.textAlign='center';mctx.textBaseline='middle';mctx.strokeStyle='#17122b';mctx.lineWidth=5;
 mctx.strokeText('N',c+sy*(c-17),c-cy*(c-17));mctx.fillText('N',c+sy*(c-17),c-cy*(c-17));
 const a=hero.root.rotation.y,fx0=Math.sin(a),fz0=Math.cos(a);mctx.save();mctx.translate(c,c);mctx.rotate(Math.atan2(fx0*cy-fz0*sy,-(fx0*sy+fz0*cy)));
 mctx.fillStyle='#fff';mctx.lineWidth=3;mctx.beginPath();mctx.moveTo(0,-13);mctx.lineTo(9,10);mctx.lineTo(0,5);mctx.lineTo(-9,10);mctx.closePath();mctx.stroke();mctx.fill();mctx.restore();}

// static scenery keeps a fixed transform instead of rebuilding it every frame
{const actors=new Set([...smoke.flatMap(c=>c.puffs),hero.root,...foes.map(f=>f.g),...foes.flatMap(f=>f.wardFx?[f.wardFx,...f.wardFx.children]:[]),...SPECIALISTS.map(s=>s.p.root),...VILLAGERS.map(v=>v.p.root)]),moving=new Set([...spinners,...tall.map(b=>b.group)]);
 const fix=o=>{if(!moving.has(o)){o.updateMatrix();o.matrixAutoUpdate=false;}o.children.forEach(fix);};
 for(const o of scene.children)if(!actors.has(o)&&(o.isMesh||o.isGroup))fix(o);}
// ================= PASS THREE: SHARED STATE =================
const frozen=()=>!!talking||!!menu;
const activeBuffs={attack:0,haste:0,wind:0,focus:0};
const power=()=>activeBuffs.attack>0?1.3:1;
const touchUI=()=>document.body.classList.contains('touch');
const flatDistance=(a,b)=>hyp(a.x-b.x,a.z-b.z);
const tmpA=new THREE.Vector3(),tmpB=new THREE.Vector3(),aimV=new THREE.Vector3();
const blockedAt=(x,z,r)=>{const list=grid.get(cellKey(Math.floor(x/CELL),Math.floor(z/CELL)));if(list)for(let i=0;i<list.length;i++){const o=list[i];if((x-o.x)**2+(z-o.z)**2<(o.r+r)**2)return true;}return false;};
function removeObstacle(o){const i=obstacles.indexOf(o);if(i>=0)obstacles.splice(i,1);for(const a of grid.values()){const k=a.indexOf(o);if(k>=0)a.splice(k,1);}}
// a fight is on while any sprout close by is after the keeper
function threatened(){const h=hero.root.position;for(let i=0;i<foes.length;i++){const f=foes[i];if(live(f)&&(f.boss?f.engaged:f.state!=='idle'&&f.state!=='return'&&f.state!=='spawn')&&flatDistance(f.g.position,h)<16)return true;}return false;}
const noticeEl=$('notice');let noticeT=0;
function notice(text){noticeEl.textContent=text;noticeEl.hidden=false;noticeT=2.6;}

// ================= LOOT =================
const LOOT_TYPES={rawMeat:{color:0xff6f7d,name:'Raw Meat'},hide:{color:0xd9a066,name:'Hide'},wood:{color:0xffc14d,name:'Wood'},herb:{color:0x6dffb0,name:'Herbs'}};
const loot=[];
{const orb=new THREE.IcosahedronGeometry(.2,0),stick_=new THREE.CylinderGeometry(.06,.07,.5,6),mats={};
 for(const k in LOOT_TYPES){const m=toon(LOOT_TYPES[k].color);m.emissive.setHex(LOOT_TYPES[k].color);m.emissiveIntensity=.45;mats[k]=inked(m,.0016);}
 for(let i=0;i<48;i++){const g=new THREE.Group(),body=new THREE.Group();g.add(body);const main=mesh(orb,mats.wood,0,0,0,body),extra=mesh(stick_,mats.wood,0,0,0,body);extra.rotation.z=1.1;
  const halo=mesh(floorQuad,flat(0xffffff,.6,true,softTex),0,.06,0,g);halo.scale.set(1.4,1,1.4);shadow(.7,g);g.visible=false;scene.add(g);
  loot.push({g,body,main,extra,halo,mats,type:'wood',on:false,pull:false,age:0,vy:0});}}
function dropSpot(at,out_){let x=at.x,z=at.z,ok=false;for(let k=0;k<12&&!ok;k++){const a=Math.random()*6.28,r=.4+Math.random()*.9;x=clampB(at.x+Math.cos(a)*r);z=clampB(at.z+Math.sin(a)*r);ok=walkable(x,z)&&!blockedAt(x,z,.2);}
 // walk the drop back toward dry ground the keeper can reach
 if(!ok){x=at.x;z=at.z;const h=hero.root.position;for(let k=0;k<60&&!walkable(x,z);k++){x+=(h.x-x)*.08;z+=(h.z-z)*.08;}if(!walkable(x,z)){x=h.x;z=h.z;}}
 return out_.set(x,0,z);}
function dropLoot(at,type){let n=loot.find(o=>!o.on);
 if(!n){const oldest=list=>list.reduce((a,b)=>a.age>b.age?a:b),same=loot.filter(o=>o.type===type);
  if(same.length){oldest(same).count++;return;}
  // no pile of this kind to join: bank the oldest one before reusing it
  n=oldest(loot);gain(n.type,n.count);if(n.type==='wood'||n.type==='herb')progress('gather',n.type,n.count,n.g.position);}
 dropSpot(at,tmpA);const {x,z}=tmpA;
 n.type=type;n.count=1;n.on=true;n.pull=false;n.age=0;n.g.position.set(x,0,z);n.main.material=n.extra.material=n.mats[type];n.halo.material.color.setHex(LOOT_TYPES[type].color);n.extra.visible=type==='wood'||type==='rawMeat';n.g.visible=true;}
function takeLoot(n){n.on=false;n.pull=false;n.g.visible=false;gain(n.type,n.count);if(n.type==='wood'||n.type==='herb'){did('gather');progress('gather',n.type,n.count,n.g.position);}sfx('gather');number(n.g.position,'+'+n.count+' '+LOOT_TYPES[n.type].name,false);}
function updateLoot(dt){const h=hero.root.position;for(let i=0;i<loot.length;i++){const n=loot[i];if(!n.on)continue;n.age+=dt;const p=n.g.position,d=flatDistance(p,h);
 if(!n.pull&&!over&&n.age>.5&&d<2.4)n.pull=true;
 if(n.pull){const sp=(7+n.age*2)*dt;if(d<=Math.max(.55,sp)){takeLoot(n);continue;}p.x+=(h.x-p.x)/d*sp;p.z+=(h.z-p.z)/d*sp;}
 n.body.position.y=(n.pull?.8:.38)+Math.sin(clock*3+i)*.09;n.body.rotation.y=clock*1.6+i;
 if(n.age>150){n.on=false;n.g.visible=false;}}}
function killDrops(t){const p=t.g.position;
 if(t.beast){if(t.kind==='deer'){dropLoot(p,'rawMeat');dropLoot(p,'rawMeat');dropLoot(p,'hide');}else{dropLoot(p,'rawMeat');if(Math.random()<.4)dropLoot(p,'hide');}}
 else if(t.elder){for(const k of ['wood','wood','herb','herb'])dropLoot(p,k);}
 else dropLoot(p,Math.random()<.5?'wood':'herb');}

// ================= WILDLIFE =================
const wildlife=[];
function makeBeast(kind){const deer=kind==='deer',g=new THREE.Group(),body=new THREE.Group();g.add(body);
 const fur=surfaced('hair',inked(toon(deer?0xb87a4a:0xcdb08a),.0018)),pale=surfaced('hair',toon(0xfff1dc,false)),dark=toon(0x3b2b33,false),horn=inked(toon(0xe8d2a6),.0012),legs=[];
 const ball=(r,m,x,y,z,sx=1,sy=1,sz=1,p=body)=>{const o=mesh(new THREE.SphereGeometry(r,10,8),m,x,y,z,p);o.scale.set(sx,sy,sz);return o;};
 const leg=(x,y,z,len,r,m)=>{const p=new THREE.Group();p.position.set(x,y,z);body.add(p);mesh(new THREE.CylinderGeometry(r,r*.6,len,6),m,0,-len/2,0,p);legs.push(p);};
 let head;
 if(deer){ball(.34,fur,0,.98,0,.82,.86,1.55);ball(.17,pale,0,.9,-.44,1,1,.8);for(const [x,z] of [[-.17,.32],[.17,.32],[-.17,-.32],[.17,-.32]])leg(x,.9,z,.9,.065,fur);
  head=new THREE.Group();head.position.set(0,1.12,.42);body.add(head);const neck=mesh(new THREE.CylinderGeometry(.09,.13,.56,8),fur,0,.2,.08,head);neck.rotation.x=.42;
  ball(.17,fur,0,.5,.22,.9,.95,1.1,head);ball(.09,pale,0,.45,.4,1,.8,1.1,head);ball(.035,dark,0,.47,.5,1,1,1,head);
  for(const s of [-1,1]){ball(.03,dark,s*.11,.55,.34,1,1,1,head);ball(.07,fur,s*.18,.62,.15,1.4,.55,.7,head);
   const a=mesh(new THREE.CylinderGeometry(.018,.028,.42,5),horn,s*.12,.84,.13,head);a.rotation.z=-s*.45;const t=mesh(new THREE.CylinderGeometry(.012,.018,.2,5),horn,s*.2,.9,.19,head);t.rotation.set(.6,0,-s*.1);}}
 else{ball(.24,fur,0,.34,0,.9,.95,1.25);ball(.1,pale,0,.36,-.32);for(const [x,z] of [[-.12,.16],[.12,.16],[-.15,-.14],[.15,-.14]])leg(x,.26,z,.26,z<0?.07:.05,fur);
  head=new THREE.Group();head.position.set(0,.5,.24);body.add(head);ball(.15,fur,0,.04,.05,1,1,1,head);ball(.05,pale,0,0,.18,1.3,.9,1,head);
  for(const s of [-1,1]){ball(.025,dark,s*.085,.09,.16,1,1,1,head);const e=ball(.06,fur,s*.07,.33,-.02,.7,3,.45,head);e.rotation.z=-s*.18;}
  for(const [x,y,z] of [[.14,.45,.02],[-.17,.4,-.08],[.08,.52,-.16],[-.09,.5,.08]])ball(.045,dark,x,y,z,1,.6,1);}
 shadow(deer?1.6:.8,g);g.visible=false;scene.add(g);
 return {g,body,head,legs,fur,kind,beast:true,rad:deer?.55:.35,max:deer?260:90,hp:0,on:false,state:'respawn',t:0,hit:0,dead:0,v:new THREE.Vector3(),heading:Math.random()*6,home:new THREE.Vector3(),phase:Math.random()*6,badge:floating('alarm','!')};}
function wildSpot(out_){for(let k=0;k<200;k++){let x,z;const roll=Math.random();
  if(roll<.35){const c=WOODS.clearings[Math.random()*3|0];x=c.x+(Math.random()-.5)*c.r*2;z=c.z+(Math.random()-.5)*c.r*2;}
  else if(roll<.55){x=WOODS.x0+Math.random()*(WOODS.x1-WOODS.x0);z=WOODS.z0+Math.random()*(WOODS.z1-WOODS.z0);}
  else{x=(Math.random()*2-1)*74;z=(Math.random()*2-1)*74;if(Math.max(Math.abs(x),Math.abs(z))<34)continue;}
  if(inSafe(x,z,10)||hyp(x-50,z-50)<24||lakeDist(x,z)<3||blockedAt(x,z,1)||flatDistance({x,z},hero.root.position)<42||CAMPS.some(c=>hyp(x-c.x,z-c.z)<9))continue;out_.set(x,0,z);return true;}return false;}
function spawnBeast(w){w.chill=0;if(!wildSpot(w.home)){w.t=5;return;}w.g.position.copy(w.home);w.g.scale.setScalar(1);w.hp=w.max;w.on=true;w.dead=0;w.hit=0;w.state='graze';w.t=1+Math.random()*3;w.v.set(0,0,0);w.g.visible=true;}
for(let i=0;i<8;i++)wildlife.push(makeBeast('deer'));for(let i=0;i<10;i++)wildlife.push(makeBeast('hare'));
for(const w of wildlife)spawnBeast(w);
function retireBeast(w,seconds){w.on=false;w.dead=0;w.state='respawn';w.t=seconds;w.g.visible=false;w.badge.hidden=true;}
function startle(w){if(w.state==='graze'){w.state='alert';w.t=.4;sfx('rustle');}}
function hurtBeast(w,amt,crit,from,push){w.hp-=amt;w.hit=.18;w.v.subVectors(w.g.position,from).setY(0).normalize().multiplyScalar(push*.5);w.state='flee';w.t=0;
 number(w.g.position,crit?amt+'!':amt,crit);sfx(crit?'chime':'thwack');if(!byAlly){combo++;comboT=3;best=Math.max(best,combo);}
 if(w.hp<=0){sfx('pop');w.dead=.3;w.badge.hidden=true;dust(w.g.position,6,1);killDrops(w);onKill(w);}}
const TURNS=[0,.7,-.7,1.4,-1.4,2.2,-2.2,3.14];
const openGround=(x,z,r)=>!inSafe(x,z,1)&&walkable(x,z)&&Math.abs(x)<BOUND-1&&Math.abs(z)<BOUND-1&&!blockedAt(x,z,r);
function updateWildlife(dt){const h=hero.root.position,quiet=sneaking()?.45:moving?1:.6;
 for(let i=0;i<wildlife.length;i++){const w=wildlife[i];
  if(!w.on){w.t-=dt;if(w.t<=0){w.t=60+Math.random()*40;spawnBeast(w);if(!w.on)w.t=6;}continue;}
  if(w.dead){w.dead-=dt;w.g.scale.setScalar(Math.max(.01,w.dead/.3));if(w.dead<=0)retireBeast(w,60+Math.random()*40);continue;}
  const p=w.g.position,d=flatDistance(p,h),deer=w.kind==='deer';w.g.visible=d<55;
  if(d>45&&w.state==='graze')continue;
  const px=p.x,pz=p.z;p.addScaledVector(w.v,dt);w.v.multiplyScalar(Math.pow(.002,dt));w.t-=dt;w.hit=Math.max(0,w.hit-dt);
  let speed=0,face=w.heading;
  if(w.state==='graze'){if(!over&&d<(deer?9:7)*quiet)startle(w);
   else{if(w.t<=0){w.t=2+Math.random()*4;w.heading=flatDistance(p,w.home)>5?Math.atan2(w.home.x-p.x,w.home.z-p.z):Math.random()*6.28;w.walk=Math.random()<.5?1:0;}
    if(w.walk)speed=.8;face=w.heading;}}
  else if(w.state==='alert'){face=Math.atan2(h.x-p.x,h.z-p.z);if(w.t<=0){w.state='flee';w.t=0;}}
  else{speed=deer?5.6:5.3;const away=Math.atan2(p.x-h.x,p.z-h.z);
   for(let k=0;k<TURNS.length;k++){const a=away+TURNS[k];if(openGround(p.x+Math.sin(a)*1.6,p.z+Math.cos(a)*1.6,w.rad)){face=a;break;}}
   w.heading=face;if(d>34){retireBeast(w,45+Math.random()*30);continue;}if(d>22&&w.t<-3){w.state='graze';w.home.copy(p);w.t=1;}}
  if(w.chill>0){w.chill-=dt;speed*=.45;}
  if(speed){p.x+=Math.sin(face)*speed*dt;p.z+=Math.cos(face)*speed*dt;}
  pushOut(p,w.rad);
  {const dx=p.x-SAFE.x,dz=p.z-SAFE.z,sd=hyp(dx,dz),limit=SAFE.r+w.rad;if(sd<limit){p.x=SAFE.x+dx/(sd||1)*limit;p.z=SAFE.z+dz/(sd||1)*limit;}}
  dryStep(p,px,pz);
  {const dx=p.x-h.x,dz=p.z-h.z,near_=hyp(dx,dz),gap=KR+w.rad;if(near_<gap&&near_>0){p.x+=dx/near_*(gap-near_);p.z+=dz/near_*(gap-near_);pushOut(p,w.rad);dryStep(p,px,pz);
    const sx=p.x-SAFE.x,sz=p.z-SAFE.z,sd=hyp(sx,sz),limit=SAFE.r+w.rad;if(sd<limit){p.x=SAFE.x+sx/(sd||1)*limit;p.z=SAFE.z+sz/(sd||1)*limit;}}}
  const turn=face-w.g.rotation.y;w.g.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*Math.min(1,dt*9);
  w.phase+=dt*speed*(deer?2.2:2.6);const s=Math.sin(w.phase);
  if(deer){const amp=speed>2?.75:speed?.35:0;w.legs[0].rotation.x=s*amp;w.legs[3].rotation.x=s*amp;w.legs[1].rotation.x=-s*amp;w.legs[2].rotation.x=-s*amp;w.body.position.y=Math.abs(Math.cos(w.phase))*(speed>2?.14:0);
   w.head.rotation.x+=((w.state==='graze'&&!speed&&Math.sin(clock*.6+i)>-.2?1.25:0)-w.head.rotation.x)*Math.min(1,dt*5);}
  else{const hop=speed?Math.abs(s):0;w.body.position.y=hop*(speed>2?.42:.18);w.body.rotation.x=speed?-Math.cos(w.phase)*.2:0;for(let k=0;k<4;k++)w.legs[k].rotation.x=(k<2?-1:1)*hop*.8;
   w.head.rotation.x=w.state==='graze'&&!speed?.35+Math.sin(clock*5+i)*.06:0;}
  if(w.chill>0&&!w.hit)w.fur.emissive.setRGB(.1,.35,.65);else w.fur.emissive.setScalar(w.hit/.18*.9);}}

// ================= SNEAK =================
let sneakToggle=false,moving=false;
const sneaking=()=>!over&&(!!keys.x||sneakToggle||(stick.lengthSq()>.01&&stick.lengthSq()<.55));

// ================= SPIRIT BOLT =================
const bolts=[],mouse={x:0,y:0,seen:false};cd.bolt=0;CD.bolt=.5;
{const core=new THREE.IcosahedronGeometry(.17,1),shell=new THREE.IcosahedronGeometry(.3,1);
 for(let i=0;i<8;i++){const g=new THREE.Group();mesh(core,noLine(new THREE.MeshBasicMaterial({color:0xfff0a8})),0,0,0,g);mesh(shell,flat(0x5ff2ff,.55,true),0,0,0,g);
  const trail=mesh(new THREE.ConeGeometry(.17,1.1,8),flat(0x8ffcff,.45,true),0,0,-.6,g);trail.rotation.x=-Math.PI/2;g.visible=false;scene.add(g);
  bolts.push({g,on:false,x:0,z:0,dx:0,dz:1,left:0,ox:0,oy:0,oz:0,age:0});}}
function cursorPoint(cx,cy){const r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(ndc.set((cx-r.left)/r.width*2-1,-(cy-r.top)/r.height*2+1),camera);return ray.ray.intersectPlane(ground,aimV)?aimV:null;}
function assist(dir){const h=hero.root.position;let pick=null,score=.3;
 const look=t=>{if(!live(t))return;const x=t.g.position.x-h.x,z=t.g.position.z-h.z,d=hyp(x,z);if(d>16||d<.1)return;const off=Math.acos(Math.max(-1,Math.min(1,(x*dir.x+z*dir.z)/d)))*(t.kind==='warden'?.6:1);if(off<score){score=off;pick=t;}};
 foes.forEach(look);wildlife.forEach(look);if(pick)dir.set(pick.g.position.x-h.x,0,pick.g.position.z-h.z).normalize();}
function shootBolt(point){if(over||frozen()||cd.bolt>0)return false;const b=bolts.find(o=>!o.on);if(!b)return false;cancelFishing();
 const h=hero.root.position;if(point)tmpA.set(point.x-h.x,0,point.z-h.z);else tmpA.set(0,0,0);
 if(tmpA.lengthSq()<.04){tmpA.set(Math.sin(hero.root.rotation.y),0,Math.cos(hero.root.rotation.y));if(touchUI())assist(tmpA);}tmpA.normalize();
 // the bolt never interrupts a melee move, so it only turns the keeper when none is running
 if(!(storm>0)&&!casting&&!(swing>0)&&!(dashT>0))hero.root.rotation.y=Math.atan2(tmpA.x,tmpA.z);
 hero.glow.getWorldPosition(tmpB);b.ox=tmpB.x-h.x;b.oy=tmpB.y-1.1;b.oz=tmpB.z-h.z;b.x=h.x;b.z=h.z;const W=WEAPONS[equipped.weapon];b.dx=tmpA.x;b.dz=tmpA.z;b.haven=b.fromHaven=inSafe(h.x,h.z);b.range=b.left=18*W.boltRange;b.speed=26*W.boltSpeed;b.power=W.boltDmg;b.age=0;b.on=true;b.g.visible=true;b.g.position.copy(tmpB);b.g.rotation.y=Math.atan2(b.dx,b.dz);
 cd.bolt=CD.bolt;sfx('bolt');return true;}
function endBolt(b,sound){b.on=false;b.g.visible=false;tmpB.set(b.x,0,b.z);if(sound){sfx('zap');shock(tmpB,1.1,0x8ffcff);dust(tmpB,5,.7);}}
const boltHits=(t,b,r=.22)=>live(t)&&(t.g.position.x-b.x)**2+(t.g.position.z-b.z)**2<(t.rad+r)**2;
function updateBolts(dt){for(let i=0;i<bolts.length;i++){const b=bolts[i];if(!b.on)continue;b.age+=dt;
  const travel=b.speed*dt,steps=Math.max(1,Math.ceil(travel/.2)),step_=travel/steps;
  for(let s=0;s<steps&&b.on;s++){b.x+=b.dx*step_;b.z+=b.dz*step_;b.left-=step_;
   if(b.haven&&!inSafe(b.x,b.z))b.haven=false;
   if((!b.haven&&inSafe(b.x,b.z))||b.left<=0||Math.abs(b.x)>BOUND||Math.abs(b.z)>BOUND){endBolt(b,true);break;}
   let t=null;for(let k=0;k<foes.length&&!t&&!b.fromHaven;k++)if(boltHits(foes[k],b))t=foes[k];for(let k=0;k<wildlife.length&&!t;k++)if(boltHits(wildlife[k],b))t=wildlife[k];
   if(t){tmpB.set(b.x-b.dx,0,b.z-b.dz);const c=Math.random()<critChance(0);strikeSpell=byBolt=true;damage(t,(110+Math.random()*20|0)*(c?1.6:1),c,tmpB,5,0,b.power);strikeSpell=byBolt=false;endBolt(b,true);break;}
   if(b.range-b.left>.6&&blockedAt(b.x,b.z,.12))endBolt(b,true);}
  if(b.on){const k=Math.max(0,1-b.age*7);b.g.position.set(b.x+b.ox*k,1.1+b.oy*k,b.z+b.oz*k);b.g.children[1].scale.setScalar(1+Math.sin(clock*30)*.15);}}}

// ================= FISHING =================
let fishing=null;
const bobber=new THREE.Group();mesh(new THREE.SphereGeometry(.14,10,8),inked(toon(0xff5a4f)),0,.05,0,bobber);mesh(new THREE.SphereGeometry(.11,10,8),toon(0xfff4e0,false),0,.16,0,bobber);bobber.visible=false;scene.add(bobber);
const linePos=new Float32Array(20*3),lineGeo=new THREE.BufferGeometry();lineGeo.setAttribute('position',new THREE.BufferAttribute(linePos,3));
const fishLine=new THREE.Line(lineGeo,noLine(new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:.85})));fishLine.frustumCulled=false;fishLine.visible=false;scene.add(fishLine);
const ripples=[];for(let i=0;i<6;i++){const m=mesh(new THREE.RingGeometry(.82,1,24),flat(0xffffff,.8),0,.07,0);m.rotation.x=-Math.PI/2;m.visible=false;ripples.push({m,t:0,size:1,on:false});}
let rippleNext=0;function ripple(x,z,size){const r=ripples[rippleNext++%ripples.length];r.on=true;r.t=0;r.size=size;r.m.position.set(x,.07,z);r.m.visible=true;}
const biteEl=floating('alarm bite','!'),reelEl=$('reel'),reelMark=$('reelMark');
function canFish(){const h=hero.root.position;return !inSafe(h.x,h.z)&&((onDock(h.x,h.z)&&h.x<DOCK.x0+12)||(walkable(h.x,h.z)&&!onDock(h.x,h.z)&&lakeDist(h.x,h.z)<3.2));}
function castTarget(out_){const h=hero.root.position;
 if(onDock(h.x,h.z)){const side=Math.cos(cam.yaw)>=0?-1:1;out_.set(h.x-2.4,0,DOCK.z+side*(DOCK.half+2.2));for(let k=0;k<12&&lakeDist(out_.x,out_.z)>-1;k++)out_.x-=1;}
 else{const dx=LAKE.x-h.x,dz=LAKE.z-h.z,d=hyp(dx,dz)||1;let r=2;do{out_.set(h.x+dx/d*r,0,h.z+dz/d*r);r+=.4;}while(r<12&&(lakeDist(out_.x,out_.z)>-1.6||onDock(out_.x,out_.z)));}
 return out_;}
function castFish(){if(over||frozen()||fishing||casting||stormActive||storm>0||dashT>0||galeT>0||!canFish())return false;
 cancelSwipe();target=null;stick.set(0,0,0);for(const k in keys)if(k!=='x')keys[k]=false;
 const to=castTarget(new THREE.Vector3()),h=hero.root.position;hero.root.rotation.y=Math.atan2(to.x-h.x,to.z-h.z);
 fishing={state:'cast',t:0,to,mark:0,result:null};bobber.visible=true;fishLine.visible=true;sfx('plop');return true;}
function cancelFishing(keepRipples){if(!fishing)return;fishing=null;bobber.visible=false;fishLine.visible=false;biteEl.hidden=true;reelEl.hidden=true;if(keepRipples!==true)for(const r of ripples){r.on=false;r.m.visible=false;}}
// returns true when the press was used by the fishing game
function fishPress(){if(!fishing)return false;
 if(fishing.state==='bite'){fishing.state='reel';fishing.t=0;fishing.mark=0;fishing.tick=0;biteEl.hidden=true;reelEl.hidden=false;sfx('reel');return true;}
 if(fishing.state==='reel'){finishReel(Math.abs(fishing.mark-.5));return true;}return false;}
function finishReel(off){const type=off<=.04?'goldenFish':off<=.11?'silverFish':off<=.22?'commonFish':null;fishing.result=type;
 if(type){did('fish');gain(type);grantXp(type==='goldenFish'?60:type==='silverFish'?24:minor(14));progress('fish',type);sfx(type==='goldenFish'?'golden':'catch');number(hero.root.position,'+1 '+ITEMS[type].name,type==='goldenFish');ripple(fishing.to.x,fishing.to.z,1.6);}
 else{sfx('miss');notice('The fish slipped away.');ripple(fishing.to.x,fishing.to.z,1);}
 cancelFishing(true);return type;}
function updateFishing(dt){
 for(const r of ripples){if(!r.on)continue;r.t+=dt;const k=r.t/1.2;if(k>=1){r.on=false;r.m.visible=false;continue;}r.m.scale.setScalar(.15+k*r.size*1.3);r.m.material.opacity=.8*(1-k);}
 if(!fishing)return;const f=fishing,h=hero.root.position;f.t+=dt;
 hero.weaponSocket.getWorldPosition(tmpA);tmpA.y+=.9;
 if(f.state==='cast'){const k=Math.min(1,f.t/.55);bobber.position.set(h.x+(f.to.x-h.x)*k,(1-k)*tmpA.y+Math.sin(k*Math.PI)*1.6+.03*k,h.z+(f.to.z-h.z)*k);if(k>=1){f.state='wait';f.t=0;f.after=1.5+Math.random()*3;f.ring=0;sfx('plop');ripple(f.to.x,f.to.z,1);}}
 else if(f.state==='wait'){bobber.position.y=.03+Math.sin(clock*3)*.035;f.ring+=dt;if(f.ring>1.1){f.ring=0;ripple(f.to.x,f.to.z,.6);}if(f.t>f.after){f.state='bite';f.t=0;sfx('splash');ripple(f.to.x,f.to.z,1.4);ripple(f.to.x,f.to.z,.8);dust(f.to,8,.8);}}
 else if(f.state==='bite'){bobber.position.y=-.14+Math.sin(clock*24)*.04;if(f.t>1.2){finishReel(1);return;}}
 else{bobber.position.y=-.08+Math.sin(clock*18)*.07;f.mark=.5-.5*Math.cos(f.t*Math.PI*2/1.6);reelMark.style.left=f.mark*100+'%';f.tick+=dt;if(f.tick>.2){f.tick=0;sfx('reel');}if(f.t>4){finishReel(1);return;}}
 const b=bobber.position;for(let i=0;i<20;i++){const k=i/19,sag=Math.sin(k*Math.PI)*(f.state==='reel'?.15:.7);linePos[i*3]=tmpA.x+(b.x-tmpA.x)*k;linePos[i*3+1]=tmpA.y+(b.y+.2-tmpA.y)*k-sag;linePos[i*3+2]=tmpA.z+(b.z-tmpA.z)*k;}
 lineGeo.attributes.position.needsUpdate=true;
 if(f.state==='bite')showAt(biteEl,h.x,3.2,h.z,30);}
reelEl.addEventListener('pointerdown',e=>{e.preventDefault();fishPress();});

// ================= CAMPSITES =================
const campsites=[],campPool=[],lampPool=[];
{const rockM=toon(0x9aa0ad),logM=toon(0x80553f),canvasM=surfaced('cloth',inked(toon(0xe9dcc0))),trimM=surfaced('cloth',toon(0xc8604f)),roll=surfaced('cloth',toon(0x5b7fbf)),
  flames=[flat(0xff8a2e,.95),flat(0xffd34d,.95),flat(0xfff3b0,.95)],ember=noLine(new THREE.MeshBasicMaterial({color:0xffb347}));
 const tentShape=new THREE.Shape();tentShape.moveTo(-1,0);tentShape.lineTo(0,1.25);tentShape.lineTo(1,0);tentShape.closePath();
 const tentGeo=new THREE.ExtrudeGeometry(tentShape,{depth:1.7,bevelEnabled:false});tentGeo.translate(0,0,-.85);
 for(let n=0;n<3;n++){const fire=new THREE.Group(),tent=new THREE.Group();
  for(let i=0;i<9;i++){const a=i/9*6.28;mesh(new THREE.DodecahedronGeometry(.17,0),rockM,Math.cos(a)*.55,.1,Math.sin(a)*.55,fire);}
  for(let i=0;i<3;i++){const l=mesh(new THREE.CylinderGeometry(.08,.09,.8,6),logM,0,.12,0,fire);l.rotation.set(0,i*2.09,Math.PI/2);}
  const tongues=flames.map((m,i)=>{const c=mesh(new THREE.ConeGeometry(.3-i*.08,.85-i*.17,7),m,(i-1)*.08,.5-i*.05,(i%2)*.06,fire);return c;});
  const sparks=[];for(let i=0;i<8;i++)sparks.push(mesh(new THREE.OctahedronGeometry(.045),ember,0,0,0,fire));
  const smoke=[];for(let i=0;i<4;i++)smoke.push(mesh(new THREE.IcosahedronGeometry(.16,0),flat(0xcfd3dd,.4),0,0,0,fire));
  mesh(tentGeo,canvasM,0,0,0,tent);mesh(new THREE.CylinderGeometry(.05,.05,1.9,6),logM,0,1.26,0,tent).rotation.x=Math.PI/2;
  const flap=mesh(new THREE.CircleGeometry(.55,3),trimM,0,.3,-.87,tent);flap.rotation.set(0,Math.PI,Math.PI/2);
  mesh(new THREE.CylinderGeometry(.17,.17,.75,10),roll,1.25,.17,-.35,tent).rotation.x=Math.PI/2;
  shadow(1.8,fire);shadow(3.2,tent);fire.visible=tent.visible=false;scene.add(fire,tent);
  const light=new THREE.PointLight(0xff9a3c,0,13,1.5);light.position.set(0,-20,0);scene.add(light);
  lampPool.push({light,src:null,k:0});campPool.push({fire,tent,tongues,sparks,smoke,obstacles:[],x:0,z:0});}}
function spotFor(x,z,r,skip){if(hyp(x-50,z-50)<18+r||Math.abs(x)>BOUND-2||Math.abs(z)>BOUND-2||inSafe(x,z,r)||lakeDist(x,z)<r+.8||(x>DOCK.x0-2&&x<DOCK.x1+2&&Math.abs(z-DOCK.z)<DOCK.half+r+.6))return false;
 for(const L of PALE)if(hyp(x-L.x,z-L.z)<6+r)return false;
 for(const o of obstacles)if(!(skip&&skip.obstacles.includes(o))&&hyp(x-o.x,z-o.z)<o.r+r)return false;return true;}
function campNear(range){const h=hero.root.position;for(const c of campsites)if(hyp(h.x-c.x,h.z-c.z)<range)return c;return null;}
function craftCamp(){if(over||frozen()||fishing||casting||stormActive||storm>0||dashT>0)return false;
 if(resources.wood<3){notice('A camp takes 3 Wood.');sfx('miss');return false;}
 const h=hero.root.position,old=campsites.length>=3?campsites[0]:null;let place=null;
 for(const turn of [0,.6,-.6,1.2,-1.2]){const a=hero.root.rotation.y+turn,fx0=Math.sin(a),fz0=Math.cos(a),x=h.x+fx0*2,z=h.z+fz0*2,tx=h.x+fx0*4.3,tz=h.z+fz0*4.3;
  if(spotFor(x,z,.85,old)&&spotFor(tx,tz,1.2,old)&&!campsites.some(c=>c!==old&&hyp(c.x-x,c.z-z)<7)){place={x,z,tx,tz,a};break;}}
 if(!place){notice('No clear ground for a camp here.');sfx('miss');return false;}
 resources.wood-=3;
 if(old){campsites.shift();for(const o of old.obstacles)removeObstacle(o);if(ally.camp===old)backToFollow('that camp was packed up.');notice('Your oldest camp was packed up.');}else notice('Camp pitched.');
 const c=pitchCamp(place.x,place.z,place.a,old);c.by='keeper';did('camp');sfx('camp');dust(c.fire.position,10,1.6);progress('camp','any');saveGame();return true;}
function pitchCamp(x,z,a,c=campPool.find(p=>!campsites.includes(p))){c=c||campPool.find(p=>!campsites.includes(p));placeCamp(c,x,z,a);campsites.push(c);return c;}
function placeCamp(c,x,z,a){const tx=x+Math.sin(a)*2.3,tz=z+Math.cos(a)*2.3;c.x=x;c.z=z;c.a=a;
 c.fire.position.set(x,0,z);c.tent.position.set(tx,0,tz);c.tent.rotation.y=a;c.fire.visible=c.tent.visible=true;
 c.obstacles=[addObstacle(x,z,.62),addObstacle(tx,tz,1.05)];}
function updateCampsites(dt){const h=hero.root.position;
 for(const c of campsites){const near_=hyp(h.x-c.x,h.z-c.z)<55;c.fire.visible=c.tent.visible=near_;const t=clock+c.x;
  if(!near_)continue;
  for(let i=0;i<c.tongues.length;i++){const m=c.tongues[i];m.scale.set(1+Math.sin(t*9+i*2)*.12,1+Math.sin(t*13+i*3)*.24,1+Math.cos(t*8+i)*.12);m.rotation.z=Math.sin(t*7+i*2)*.13;}
  for(let i=0;i<c.sparks.length;i++){const k=(t*.55+i*.137)%1,m=c.sparks[i];m.position.set(Math.sin(i*2.4+t*2)*.3*k,.4+k*2,Math.cos(i*1.7+t*1.6)*.3*k);m.scale.setScalar(1-k);}
  for(let i=0;i<c.smoke.length;i++){const k=(t*.22+i*.25)%1,m=c.smoke[i];m.position.set(Math.sin(t+i)*.25*k+k*.5,1+k*2.4,Math.cos(t*.7+i)*.2*k);m.scale.setScalar(.5+k*1.4);m.material.opacity=.38*(1-k);}}
 if(!over&&campNear(3.6))hp=Math.min(maxHp(),hp+maxHp()*.05*dt);}

// ================= INVENTORY, CAMP MENU AND COOKING =================
const ITEMS={wood:{name:'Wood',text:'Three build a campsite.'},herb:{name:'Herbs',text:'Merchants buy these.'},rawMeat:{name:'Raw Meat',text:'Cook into a Hearty Skewer at a campfire.'},hide:{name:'Hide',text:'Fetches a good price from any merchant.'},
 commonFish:{name:'Common Fish',text:'Grills into 1 Grilled Fish.'},silverFish:{name:'Silver Fish',text:'Grills into 2 Grilled Fish.'},goldenFish:{name:'Golden Fish',text:'Grills into 4 Grilled Fish.'},
 heartySkewer:{name:'Hearty Skewer',text:'Heals 45. Attack +30% for 45s.',eat:true},grilledFish:{name:'Grilled Fish',text:'Heals 30. Speed +25% for 45s.',eat:true},
 healthPotion:{name:'Health Potion',text:POTIONS.healthPotion.text,drink:true},windTonic:{name:'Wind Tonic',text:POTIONS.windTonic.text,drink:true},hunterDraught:{name:"Hunter's Draught",text:POTIONS.hunterDraught.text,drink:true}};
let menu=null;const bagUI=$('bagUI'),campUI=$('campUI');
function closeMenu(){if(!menu)return;menu=null;shop=null;bagUI.hidden=campUI.hidden=shopUI.hidden=questUI.hidden=allyUI.hidden=true;$('saveUI').hidden=$('setUI').hidden=true;if(document.activeElement)document.activeElement.blur();}
const menuEl=()=>menu==='settings'?$('setUI'):menu==='save'?saveUI:menu==='ally'?allyUI:menu==='bag'?bagUI:menu==='camp'?campUI:menu==='quest'?questUI:shopUI,renderMenu=()=>(menu==='settings'?renderSettings:menu==='save'?renderSave:menu==='ally'?renderAlly:menu==='bag'?renderBag:menu==='camp'?renderCamp:menu==='quest'?renderQuests:renderShop)();
function openMenu(name,prepare){if(over||talking)return;bufSwipe=bufDash=0;cancelFishing();cancelSwipe();cancelSpells();target=null;ptr=null;stick.set(0,0,0);for(const k in keys)keys[k]=false;
 menu=name;dashT=0;menuDanger=threatened();bagUI.hidden=name!=='bag';campUI.hidden=name!=='camp';shopUI.hidden=name!=='shop';questUI.hidden=name!=='quest';allyUI.hidden=name!=='ally';$('saveUI').hidden=name!=='save';$('setUI').hidden=name!=='settings';closeWheel();if(prepare)prepare();
 renderMenu();const b=menuEl().querySelector('button:not(:disabled)');if(b)b.focus();}
function toggleInventory(){if(menu==='bag')closeMenu();else{closeTalk();closeMenu();openMenu('bag');}}
function eat(id){if(over||!resources[id]||!ITEMS[id].eat)return false;if(threatened()){notice('Too dangerous to eat with sprouts on you.');return false;}
 resources[id]--;if(id==='heartySkewer'){hp=Math.min(maxHp(),hp+45);activeBuffs.attack=45;}else{hp=Math.min(maxHp(),hp+30);activeBuffs.haste=45;}sfx('meal');const fed='+'+(id==='heartySkewer'?45:30)+' HP';if(menu==='bag'){renderBag();bagSay(ITEMS[id].name+' eaten: '+fed,true);}else number(hero.root.position,fed,false);saveGame();return true;}
function cookMeal(kind){const from={skewer:'rawMeat',common:'commonFish',silver:'silverFish',golden:'goldenFish'}[kind];if(over||!from||!resources[from]||!campNear(4))return false;
 if(threatened()){notice('Too dangerous to cook right now.');return false;}
 if(resources[kind==='skewer'?'heartySkewer':'grilledFish']+({common:1,silver:2,golden:4}[kind]||1)>9999){notice('You cannot carry any more meals.');return false;}
 resources[from]--;if(kind==='skewer')gain('heartySkewer');else gain('grilledFish',{common:1,silver:2,golden:4}[kind]);sfx('sizzle');grantXp(minor(8));progress('cook',kind==='skewer'?'skewer':'grilled');saveGame();return true;}
function restAtCamp(){if(over||!campNear(4))return false;if(threatened()){notice('No resting with sprouts this close.');return false;}
 calmCombat();hp=maxHp();setTimeOfDay((tod.index+1)%3);closeMenu();notice('Rested. '+TIMES[tod.index].name+' falls.');restPassed();progress('rest','any');saveGame();return true;}
function renderBag(){const list=$('bagList'),danger=threatened(),held=list.contains(document.activeElement)?{...document.activeElement.dataset}:null;list.textContent='';list.appendChild(characterSheet());
 for(const id in ITEMS){const it=ITEMS[id],row=document.createElement('div');row.className='item';row.innerHTML='<span><b></b><small></small></span><em></em>';
  row.querySelector('b').textContent=it.name;row.querySelector('small').textContent=it.text;row.querySelector('em').textContent='×'+resources[id];
  if(it.eat){const b=document.createElement('button');b.className='panel';b.textContent='Eat';b.dataset.eat=id;b.disabled=!resources[id]||danger;b.addEventListener('click',()=>eat(id));row.appendChild(b);}
  if(it.drink){const b=document.createElement('button');b.className='panel';b.textContent='Drink';b.dataset.drink=id;b.disabled=!resources[id];b.addEventListener('click',()=>usePotion(id));row.appendChild(b);}list.appendChild(row);}
 if(held){const key=held.eat?'eat':'drink';(list.querySelector('button[data-'+key+'="'+held[key]+'"]:not(:disabled)')||list.querySelector('button:not(:disabled)')||$('bagClose')).focus({preventScroll:true});}
 bagSay(danger?'Sprouts are after you. Meals are off until the fight ends.':'');}
const COOK=[['skewer','Hearty Skewer','rawMeat'],['common','Grill Common','commonFish'],['silver','Grill Silver ×2','silverFish'],['golden','Grill Golden ×4','goldenFish']];
for(const [kind] of COOK){const b=document.createElement('button');b.className='panel';b.dataset.cook=kind;b.addEventListener('click',()=>{if(cookMeal(kind)){renderCamp();(campUI.querySelector('button:not(:disabled)')||$('campClose')).focus();}});$('cookList').appendChild(b);}
function renderCamp(){const danger=threatened();
 for(const [kind,label,from] of COOK){const b=$('cookList').querySelector('[data-cook="'+kind+'"]');b.textContent=label+' ('+resources[from]+')';b.disabled=!resources[from]||danger;}
 $('rest').textContent='Rest until '+TIMES[(tod.index+1)%3].name;$('rest').disabled=danger;
 $('campWarn').textContent=danger?'Sprouts are after you. Cooking and resting are off.':'';}
$('rest').addEventListener('click',restAtCamp);$('bagClose').addEventListener('click',closeMenu);$('campClose').addEventListener('click',closeMenu);
for(const el of [bagUI,campUI])el.addEventListener('pointerdown',e=>{if(e.target===el){e.preventDefault();closeMenu();}});
function campButton(){if(menu==='camp'){closeMenu();return;}if(menu||talking)return;if(campNear(3.6))openMenu('camp');else craftCamp();}
$('bBag').addEventListener('click',e=>{toggleInventory();if(e.detail&&!menu)e.currentTarget.blur();});
$('bCamp').addEventListener('click',e=>{campButton();if(e.detail&&!menu)e.currentTarget.blur();});
$('bSneak').addEventListener('click',e=>{sneakToggle=!sneakToggle;e.currentTarget.blur();});

// ================= TIME OF DAY =================
const TIMES=[
 {name:'Morning',sky:0xc3e8e4,near:38,far:205,hemi:0xfff8e8,bounce:0x7f8fb0,hemiI:1.5,sun:0xfff0d0,sunI:1.8,dir:[-6,10,5],lamp:0xffd977,lake:0x6fdde6,ground:0xffffff,player:0,fire:4,stars:0,top:0x5ea6e6,cloud:0xffffff,shade:0xbcd9ee,orb:0xfff0b0,shallow:0x9cefe2,deep:0x2f9cc4,foam:0xffffff,sunAz:-.876,sunEl:7.5},
 {name:'Golden Dusk',sky:0xf3ad7e,near:34,far:185,hemi:0xffd9b4,bounce:0x6e5c8c,hemiI:1.25,sun:0xffa05a,sunI:1.7,dir:[-11,4.5,3],lamp:0xffdc7a,lake:0xd99fa8,ground:0xd9a98a,player:2.2,fire:6,stars:0,top:0x7560a8,cloud:0xffd2a2,shade:0xd5768c,orb:0xffc45e,shallow:0xf6c6a8,deep:0x8a68a0,foam:0xfff0dc,sunAz:-1.304,sunEl:5.6},
 {name:'Starry Night',sky:0x1d2752,near:30,far:170,hemi:0x9fb4f0,bounce:0x454d80,hemiI:1.15,sun:0xaec4ff,sunI:1.0,dir:[5,9,-3],lamp:0xfff0ad,lake:0x3f86b8,ground:0x45547e,player:4,fire:13,stars:1,top:0x0b1033,cloud:0x39487f,shade:0x27336a,orb:0xffc45e,shallow:0x5f9fc4,deep:0x234a80,foam:0xb4d4f4,sunAz:-1.304,sunEl:-5}];
const COLORS=['sky','hemi','bounce','sun','lamp','lake','ground','top','cloud','shade','orb','shallow','deep','foam'],NUMBERS=['near','far','hemiI','sunI','player','fire','stars','sunAz','sunEl'];
let routinesOn=false;
// the day runs by itself: seconds spent in each hour, and how long the light takes to turn
const DAY=[240,150,210],TURN=20,CLOCK_KEY='paleKeeperDayClock',HOURS=['Morning','Dusk','Night'],
 HOUR_NEWS=['Morning. Bram is back at his forge.','Dusk. The town is closing up.','Night falls. Pim takes the watch.'];
let clockOn=true;try{clockOn=localStorage.getItem(CLOCK_KEY)!=='0';}catch{}
const tod={index:0,k:1,t:0,span:2,cssK:1,from:{},to:{},fire:4};
const now_={};for(const k of COLORS){now_[k]=new THREE.Color(TIMES[0][k]);tod.from[k]=new THREE.Color();tod.to[k]=new THREE.Color();}for(const k of NUMBERS)now_[k]=TIMES[0][k];now_.dir=new THREE.Vector3(...TIMES[0].dir);tod.from.dir=new THREE.Vector3();tod.to.dir=new THREE.Vector3();
const playerLight=new THREE.PointLight(0xffc27a,0,11,1.4);scene.add(playerLight);
const starPos=new Float32Array(220*3);for(let i=0;i<220;i++){const a=Math.random()*6.283,r=200,y=4+Math.random()*73;starPos.set([Math.cos(a)*r,y,Math.sin(a)*r],i*3);}
const starGeo=new THREE.BufferGeometry();starGeo.setAttribute('position',new THREE.BufferAttribute(starPos,3));
const stars=new THREE.Points(starGeo,noLine(new THREE.PointsMaterial({color:0xffffff,size:2.2,sizeAttenuation:false,fog:false,transparent:true,opacity:0,depthWrite:false})));stars.visible=false;stars.frustumCulled=false;scene.add(stars);
// an orb in the sky, given the way round it sits and how high it is in degrees
const skyPoint=(v,az,el)=>{const e=el*Math.PI/180;v.set(Math.sin(az)*Math.cos(e),Math.sin(e),Math.cos(az)*Math.cos(e));};
function paintSky(){const u=paintUni;u.uStars.value=now_.stars;
 for(const [k,v] of [['Horizon','sky'],['Top','top'],['Cloud','cloud'],['Shade','shade'],['Orb','orb'],['Mid','lake'],['Shallow','shallow'],['Deep','deep'],['Foam','foam']])u['u'+k].value.copy(now_[v]);
 // the sun sits where the light comes from and sets as night falls; the moon climbs with the stars
 skyPoint(u.uSun.value,now_.sunAz,now_.sunEl);skyPoint(u.uMoon.value,2.111,1+6*now_.stars);}
function applyLight(){scene.background.copy(now_.sky);scene.fog.color.copy(now_.sky);scene.fog.near=now_.near;scene.fog.far=now_.far;
 hemi.color.copy(now_.hemi);hemi.groundColor.copy(now_.bounce);hemi.intensity=now_.hemiI;sun.color.copy(now_.sun);sun.intensity=now_.sunI;
 lit.color.copy(now_.lamp);lampGlass.color.copy(now_.lamp);lampHalo.color.copy(now_.lamp);lampHalo.opacity=.14+.46*now_.stars;paintSky();patchMat.color.copy(now_.ground);tod.fire=now_.fire;playerLight.intensity=now_.player;stars.material.opacity=now_.stars;stars.visible=now_.stars>.01;
 // the page colour behind the scene only needs a few steps, not one every frame
 if(tod.k>=1||Math.abs(tod.k-tod.cssK)>=.05){tod.cssK=tod.k;document.body.style.setProperty('--sky','#'+now_.sky.getHexString());}}
// by default townsfolk are placed at their new spots; the running clock has them walk there instead
function setTimeOfDay(which,instant,span=2,walk=false){const i=typeof which==='number'?((which%3)+3)%3:TIMES.findIndex(t=>t.name===which);if(i<0)return false;const t=TIMES[i];tod.index=i;tod.k=instant?1:0;tod.t=0;tod.span=span;$('hour').textContent=HOURS[i];
 for(const k of COLORS){tod.from[k].copy(now_[k]);tod.to[k].setHex(t[k]);if(instant)now_[k].setHex(t[k]);}
 for(const k of NUMBERS){tod.from[k]=now_[k];tod.to[k]=t[k];if(instant)now_[k]=t[k];}
 tod.from.dir.copy(now_.dir);tod.to.dir.set(...t.dir);if(instant)now_.dir.set(...t.dir);applyLight();if(routinesOn)applySchedules(!walk);return true;}
// held while a menu or a chat is open (the caller sees to that), after a fall, and during the boss fight
function tickClock(dt){if(!clockOn||over||(boss.engaged&&boss.on&&!boss.dead))return;if((tod.t+=dt)<DAY[tod.index])return;
 const next=(tod.index+1)%3;setTimeOfDay(next,false,TURN,true);notice(HOUR_NEWS[next]);}
function updateLight(dt){const h=hero.root.position;playerLight.position.set(h.x,3.4,h.z+.3);stars.position.set(camera.position.x,0,camera.position.z);
 if(tod.k>=1)return;tod.k=Math.min(1,tod.k+dt/tod.span);const k=tod.k*tod.k*(3-2*tod.k);
 for(const n of COLORS)now_[n].lerpColors(tod.from[n],tod.to[n],k);for(const n of NUMBERS)now_[n]=tod.from[n]+(tod.to[n]-tod.from[n])*k;now_.dir.lerpVectors(tod.from.dir,tod.to.dir,k);applyLight();}

// ================= HUD AND FRAME UPDATE =================
const buffsEl=$('buffs'),utilB={bolt:$('bBolt'),bag:$('bBag'),camp:$('bCamp'),sneak:$('bSneak')};
let menuDanger=false;
function updateHud(){
 const h='<i class="wood"></i>'+resources.wood+'<i class="herb"></i>'+resources.herb+'<i class="meat"></i>'+resources.rawMeat+'<i class="fish"></i>'+(resources.commonFish+resources.silverFish+resources.goldenFish);
 if(bagEl.dataset.v!==h){bagEl.dataset.v=h;bagEl.innerHTML=h;bagEl.setAttribute('aria-label','Wood '+resources.wood+', Herbs '+resources.herb+', Meat '+resources.rawMeat+', Fish '+(resources.commonFish+resources.silverFish+resources.goldenFish));}
 let b='';for(const k in activeBuffs)if(activeBuffs[k]>0)b+=(b?' · ':'')+{attack:'Attack ',haste:'Speed ',wind:'Tonic ',focus:'Crit '}[k]+Math.ceil(activeBuffs[k])+'s';
 if(buffsEl.textContent!==b){buffsEl.textContent=b;}buffsEl.hidden=!b;
 utilB.sneak.setAttribute('aria-pressed',String(sneakToggle));
 const label=campNear(3.6)?'Cook':'Camp';if(utilB.camp.textContent!==label)utilB.camp.textContent=label;
 if(menu==='bag'||menu==='camp'){const d=threatened();if(d!==menuDanger){menuDanger=d;renderMenu();}}}
function updatePassThree(dt,raw){
 if(noticeT>0&&(noticeT-=raw)<=0)noticeEl.hidden=true;
 if(!frozen()){for(const k in activeBuffs)activeBuffs[k]=Math.max(0,activeBuffs[k]-dt);
  updateWildlife(dt);updateBolts(dt);updateLoot(dt);updateFishing(dt);updateCampsites(dt);tickClock(dt);}
 updateLight(raw);updateFour(dt,raw);updateFive(dt);if((hudT-=raw)<=0){hudT=.1;updateHud();}}
let hudT=0;
function updateWildLabels(){for(const w of wildlife){if(w.on&&!w.dead&&w.state!=='graze'&&!(w.state==='flee'&&w.t<-1.2))showAt(w.badge,w.g.position.x,w.kind==='deer'?2.4:1.25,w.g.position.z,30);else if(!w.badge.hidden)w.badge.hidden=true;}}
function resetPassThree(){resetFour();cancelFishing();closeMenu();sneakToggle=false;for(const k in activeBuffs)activeBuffs[k]=0;cd.bolt=0;noticeT=0;noticeEl.hidden=true;
 for(const b of bolts){b.on=false;b.g.visible=false;}for(const n of loot)n.pull=false;}
// ================= PASS FOUR: COINS =================
const coins=[];
{const disc=new THREE.CylinderGeometry(.19,.19,.055,14),face=new THREE.TorusGeometry(.11,.018,5,14),
  gilt=inked(toon(0xffcf3f),.0011),rim=toon(0xfff0a0,false);gilt.emissive.setHex(0x8a5a00);rim.emissive.setHex(0x7a5c10);
 for(let i=0;i<64;i++){const g=new THREE.Group(),body=new THREE.Group();g.add(body);
  mesh(disc,gilt,0,0,0,body).rotation.x=Math.PI/2;for(const z of [-.032,.032])mesh(face,rim,0,0,z,body);
  const glint=mesh(floorQuad,flat(0xffd76a,.5,true,softTex),0,.07,0,g);glint.scale.set(1.1,1,1.1);g.visible=false;scene.add(g);
  coins.push({g,body,glint,value:1,on:false,pull:false,age:0});}}
function dropCoin(at,value){let n=coins.find(o=>!o.on);
 // a full pool never loses gold: the value joins the oldest coin
 if(!n){n=coins.reduce((a,b)=>a.age>b.age?a:b);n.value+=value;return;}
 dropSpot(at,tmpA);n.value=value;n.on=true;n.pull=false;n.age=0;n.g.position.set(tmpA.x,0,tmpA.z);n.g.visible=true;}
function dropCoins(f){const count=f.elder?8:2+(Math.random()<.5?1:0);for(let i=0;i<count;i++)dropCoin(f.g.position,f.elder?15:3+(Math.random()*3|0));}
function addGold(n){gold=Math.max(0,Math.min(999999,Math.floor(gold+n)));}
function takeCoin(n){n.on=false;n.pull=false;n.g.visible=false;addGold(n.value);sfx('coin');number(n.g.position,'+'+n.value+' Gold',false);}
function updateCoins(dt){const h=hero.root.position;for(let i=0;i<coins.length;i++){const n=coins[i];if(!n.on)continue;n.age+=dt;const p=n.g.position,d=flatDistance(p,h);
 if(!n.pull&&!over&&n.age>.45&&d<2.6)n.pull=true;
 if(n.pull){const sp=(8+n.age*2)*dt;if(d<=Math.max(.55,sp)){takeCoin(n);continue;}p.x+=(h.x-p.x)/d*sp;p.z+=(h.z-p.z)/d*sp;}
 n.body.position.y=(n.pull?.8:.34)+Math.abs(Math.sin(clock*2.4+i))*.14;n.body.rotation.y=clock*3+i;n.glint.material.opacity=.32+.22*Math.sin(clock*7+i*1.9);
 if(n.age>180){n.on=false;n.g.visible=false;}}}

// ================= WEAPON MESHES =================
const weaponRig={lantern:{group:hero.weaponSocket.children[0],glow:hero.lantern,tint:0xffc04d,size:1}};
{const grip=surfaced('leather',inked(toon(0x5a3a32),.0014)),gold_=surfaced('metal',inked(toon(0xf0bd4a),.0014));
 const make=(id,tint,size)=>{const group=new THREE.Group(),glow=new THREE.Group();group.add(glow);group.visible=false;hero.weaponSocket.add(group);weaponRig[id]={group,glow,tint,size};return weaponRig[id];};
 const plate=(shape,depth,mat,p)=>{const g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:.014,bevelSize:.016,bevelSegments:1});g.translate(0,0,-depth/2);return mesh(g,mat,0,0,0,p);};
 const shapeOf=pts=>{const s=new THREE.Shape();pts.forEach((q,i)=>i?s.lineTo(q[0],q[1]):s.moveTo(q[0],q[1]));s.closePath();return s;};
 // Iron Greatblade
 {const w=make('greatblade',0x9fd4ff,.55),g=w.group,iron=surfaced('metal',inked(toon(0xaeb9cc),.0017)),edge=toon(0xe8eefc,false);
  plate(shapeOf([[-.1,.2],[.1,.2],[.125,.95],[0,1.2],[-.125,.95]]),.03,iron,g);mesh(new THREE.BoxGeometry(.028,.78,.064),edge,0,.62,0,g);
  mesh(new THREE.BoxGeometry(.42,.07,.09),gold_,0,.17,0,g);for(const s of [-1,1])mesh(new THREE.SphereGeometry(.05,8,6),gold_,s*.22,.17,0,g);
  mesh(new THREE.CylinderGeometry(.032,.032,.34,8),grip,0,-.03,0,g);for(const y of [-.13,-.05,.03,.11])ring(g,.035,.008,gold_,y);mesh(new THREE.OctahedronGeometry(.065),gold_,0,-.24,0,g);w.glow.position.set(0,.17,0);}
 // Sylvan Longstaff
 {const w=make('sylvan',0x6dffb0,.8),g=w.group,wood=surfaced('bark',inked(toon(0x8a5f3c),.0016)),leafM=surfaced('leaf',toon(0x6fbf5a,false)),gem=toon(0x3fe08a,false);gem.emissive.setHex(0x1f9a5a);
  mesh(new THREE.CylinderGeometry(.028,.02,1.6,9),wood,0,0,0,g);
  const branch=pts=>mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(p[0],p[1],0))),12,.019,6,false),wood,0,0,0,g);
  for(const s of [-1,1]){branch([[0,.74],[s*.14,.86],[s*.18,1.02],[s*.1,1.15]]);branch([[s*.16,.93],[s*.27,.99],[s*.29,1.09]]);
   for(const [x,y] of [[.29,1.11],[.1,1.17],[.08,.78]]){const l=mesh(new THREE.SphereGeometry(.055,7,5),leafM,s*x,y,0,g);l.scale.set(.65,1.35,.35);l.rotation.z=-s*.7;}}
  mesh(new THREE.OctahedronGeometry(.085),gem,0,1.0,0,g).scale.y=1.7;for(const y of [-.6,0,.55])ring(g,.033,.01,leafM,y);w.glow.position.set(0,1,0);}
 // Sunforged Halberd
 {const w=make('halberd',0xff8a3d,.65),g=w.group,red=surfaced('metal',inked(toon(0xb8333f),.0016)),bright=surfaced('metal',inked(toon(0xffd35c),.0014));
  mesh(new THREE.CylinderGeometry(.027,.024,1.75,9),red,0,.05,0,g);for(const y of [-.8,-.2,.2,.62,.9])ring(g,.033,.012,bright,y);
  const s=new THREE.Shape();s.moveTo(.02,.66);s.quadraticCurveTo(.2,.7,.3,.56);s.quadraticCurveTo(.46,.86,.28,1.14);s.quadraticCurveTo(.2,1.0,.02,.98);s.closePath();plate(s,.024,bright,g);
  plate(shapeOf([[-.02,.72],[-.2,.82],[-.02,.92]]),.024,red,g);mesh(new THREE.ConeGeometry(.06,.34,6),bright,0,1.14,0,g);
  const tail=mesh(new THREE.ConeGeometry(.035,.14,6),bright,0,-.89,0,g);tail.rotation.x=Math.PI;w.glow.position.set(0,.82,0);}}
function mountWeapon(){const id=equipped.weapon;for(const k in weaponRig)weaponRig[k].group.visible=k===id;
 const w=weaponRig[id];w.glow.add(hero.glow);hero.glow.position.set(0,0,0);hero.glow.scale.setScalar(w.size);hero.glow.material.color.setHex(w.tint);}

// ================= ARMOUR ATTACHMENTS =================
const armourRig={traveler:[]};
{const M=hero.mounts;
 const make=id=>{const list=['shoulderL','shoulderR','cape'].map(k=>{const g=new THREE.Group();g.visible=false;M[k].add(g);return g;});armourRig[id]=list;return list;};
 const dome=(r,mat,p,x,y,sx,sy,sz)=>{const o=mesh(new THREE.SphereGeometry(r,14,9,0,Math.PI*2,0,Math.PI*.55),mat,x,y,0,p);o.scale.set(sx,sy,sz);return o;};
 const lame=(p,s,mat,x,y,r,tilt)=>{dome(r,mat,p,s*x,y,1.15,.7,1.1).rotation.z=-s*tilt;};
 // Moss-Ward Leather
 {const [l,r,c]=make('moss'),green=surfaced('leather',inked(toon(0x4f7f45),.0016)),hide=surfaced('leather',inked(toon(0x9a6a45),.0016)),stitch=toon(0xf0dcae,false);
  for(const [p,s] of [[l,1],[r,-1]]){lame(p,s,green,.0,.02,.115,.3);lame(p,s,hide,.04,-.03,.1,.55);lame(p,s,green,.07,-.085,.082,.75);
   for(let i=0;i<4;i++)mesh(new THREE.OctahedronGeometry(.012),stitch,s*(.02+i*.022),.095-i*.026,.065,p);}
  mesh(new THREE.OctahedronGeometry(.05),hide,.13,.01,.09,c);mesh(new THREE.OctahedronGeometry(.05),hide,-.13,.01,.09,c);}
 // Silver Knight Mantle
 {const [l,r,c]=make('silver'),steel=surfaced('metal',inked(toon(0xcfd8e6),.0018)),slate=surfaced('metal',inked(toon(0x4a566e),.0016)),bright=toon(0xf4f8ff,false);
  for(const [p,s] of [[l,1],[r,-1]]){dome(.14,steel,p,s*.02,.02,1.2,.85,1.15).rotation.z=-s*.3;lame(p,s,slate,.08,-.055,.105,.7);lame(p,s,steel,.11,-.11,.085,.9);
   const crest=mesh(new THREE.BoxGeometry(.2,.035,.028),bright,s*.04,.14,0,p);crest.rotation.z=-s*.3;}
  for(const s of [-1,1]){mesh(new THREE.TorusGeometry(.042,.013,6,14),bright,s*.13,.02,.3,c);mesh(new THREE.OctahedronGeometry(.022),slate,s*.13,.02,.3,c);}
  const collar=mesh(new THREE.TorusGeometry(.17,.03,6,18,Math.PI),steel,0,.06,.12,c);collar.rotation.x=-Math.PI/2;}
 // Suncrest Plate
 {const [l,r,c]=make('suncrest'),ivory=surfaced('metal',inked(toon(0xfff2d4),.0018)),gilt=surfaced('metal',inked(toon(0xf2b52e),.0016)),gem=toon(0xff7a5c,false),ray=toon(0xffd76a,false);gem.emissive.setHex(0x8a2410);ray.emissive.setHex(0x6a4500);
  for(const [p,s] of [[l,1],[r,-1]]){dome(.16,ivory,p,s*.03,.02,1.25,.85,1.2).rotation.z=-s*.25;lame(p,s,gilt,.1,-.055,.12,.7);
   for(let i=0;i<3;i++){const wing=mesh(new THREE.ConeGeometry(.045-i*.007,.26-i*.045,4),gilt,s*(.17+i*.035),.13-i*.055,-.02,p);wing.rotation.z=-s*(.65+i*.38);wing.scale.z=.4;}
   mesh(new THREE.OctahedronGeometry(.045),gem,s*.05,.13,.07,p);}
  for(let i=0;i<7;i++){const a=(i-3)*.34,q=mesh(new THREE.ConeGeometry(.028,.2,4),ray,Math.sin(a)*.24,.02+Math.cos(a)*.14,-.02,c);q.rotation.z=-a;q.scale.z=.35;}
  mesh(new THREE.OctahedronGeometry(.055),gem,0,.04,-.04,c);}}
function dressArmour(){const a=ARMOUR[equipped.armour],m=hero.materials;
 for(const k of ['primary','trim','dark','gem','cloth','mantle'])m[k].color.setHex(a.colors[k]);m.gem.emissive.setHex(a.colors.glow);
 for(const id in armourRig)for(const g of armourRig[id])g.visible=id===equipped.armour;}

// ================= EQUIP, BUY, SELL =================
const has=(table,id)=>Object.prototype.hasOwnProperty.call(table,id);
function changed(){saveGame();if(menu==='shop'){$('shopWarn').textContent='';renderShop();}else if(menu==='bag')renderBag();else if(menu==='ally')renderAlly();}
function equipWeapon(id){if(over||!owned.weapons.has(id)||WEAPONS[id].allyOnly)return false;reclaim('weapon',id);if(id!==equipped.weapon){cancelSwipe();equipped.weapon=id;mountWeapon();sfx('clank');}changed();return true;}
function equipArmour(id){if(over||!owned.armour.has(id))return false;reclaim('armour',id);if(id!==equipped.armour){
  // health keeps the same share of the bar, so swapping can never be used to heal
  const share=hp/maxHp();equipped.armour=id;hp=share*maxHp();dressArmour();sfx('clank');}changed();return true;}
// an item is only ever in one place, so wearing it takes it back first
function reclaim(slot,id){if(ally.gear[slot]===id){ally.gear[slot]=null;dressAlly();notice('You took it back from '+ally.name+'.');}}
function equipSpell(id,slot=2){const i=slot-1;if(over||!owned.spells.has(id)||(i!==0&&i!==1))return false;
 if(spellSlots[i]!==id){const other=1-i,prev=spellSlots[i];
  if(spellSlots[other]===id){if(other===0&&!prev)return false;spellSlots[other]=prev;}
  spellSlots[i]=id;cancelSpells();sfx('clank');}
 changed();return true;}
function catalogOf(id){return has(WEAPONS,id)&&!WEAPONS[id].trophy?['weapons',WEAPONS[id]]:has(ARMOUR,id)?['armour',ARMOUR[id]]:has(SPELLS,id)?['spells',SPELLS[id]]:has(POTIONS,id)?['potion',POTIONS[id]]:id==='woodBundle'?['bundle',BUNDLE]:null;}
function bagSay(text,good){const w=$('bagWarn');w.textContent=text;w.classList.toggle('good',!!good);}
function refuse(text){sfx('buzz');if(menu==='shop')$('shopWarn').textContent=text;else if(menu==='bag')bagSay(text);else notice(text);return false;}
function buyItem(id){if(over)return false;const found=catalogOf(id);if(!found)return false;const [kind,item]=found;
 if(owned[kind]&&owned[kind].has(id))return false;
 if(gold<item.price)return refuse('Not enough Gold. '+item.name+' costs '+item.price+'.');
 if((kind==='potion'&&resources[id]>=9999)||(kind==='bundle'&&resources.wood+item.wood>9999))return refuse('You cannot carry any more.');
 addGold(-item.price);
 if(kind==='potion')gain(id);else if(kind==='bundle')gain('wood',item.wood);else owned[kind].add(id);
 sfx(kind==='spells'?'unlock':'trade');
 // a first purchase of a spell fills an empty second slot
 if(kind==='spells'&&!spellSlots[1])spellSlots[1]=id;
 changed();progress('buy',id);return true;}
function sellItem(id,all){if(over||!has(SELL,id)||!resources[id])return 0;const n=all?resources[id]:1,pay=n*SELL[id];resources[id]-=n;addGold(pay);sfx('trade');changed();progress('sell',id,n);return pay;}

// ================= SHOP DRAWER =================
const shopUI=$('shopUI'),shopList=$('shopList');let shop=null,shopTab='buy';
const visits=new Map();
function openShop(who){const s=SPECIALISTS.find(o=>o.name===who||o.role===who||o===who);if(!s||over||talking)return false;
 openMenu('shop',()=>{shop=s;shopTab='buy';const n=visits.get(s)||0;visits.set(s,n+1);
  $('shopTitle').textContent=s.name+' · '+s.role;$('shopLine').textContent=n%2?s.lines[(n>>1)%s.lines.length]:npcHint(s.name);$('shopWarn').textContent='';});
 const h=hero.root.position,q=s.p.root;q.rotation.y=Math.atan2(h.x-s.x,h.z-s.z);
 // a shop opened from across the map stays open until the keeper moves off
 shop.from=Math.max(4.2,hyp(h.x-s.x,h.z-s.z)+1.6);return true;}
function closeShop(){if(menu==='shop')closeMenu();}
function checkShopRange(){if(menu!=='shop'||!shop)return;const h=hero.root.position;if(hyp(h.x-shop.x,h.z-shop.z)>shop.from)closeMenu();}
const pct=(v,label)=>v?label+' '+(v>0?'+':'−')+Math.round(Math.abs(v)*100)+'%':'';
function weaponDelta(id){const a=WEAPONS[id],b=WEAPONS[equipped.weapon];if(a.allyOnly)return 'For '+ally.name+' only';
 return [pct(a.dmg-b.dmg,'Damage'),pct(a.reach-b.reach,'Reach'),a.dot!==b.dot?(a.dot<b.dot?'Wider arc':'Narrower arc'):'',a.pace!==b.pace?(a.pace>b.pace?'Slower swing':'Faster swing'):'',
  pct(a.crit-b.crit,'Crit'),pct(a.boltDmg-b.boltDmg,'Bolt'),pct(a.boltRange-b.boltRange,'Bolt range'),pct(a.boltSpeed-b.boltSpeed,'Bolt speed')].filter(Boolean).join(' · ');}
function armourDelta(id){const a=ARMOUR[id],b=ARMOUR[equipped.armour],d=a.hp-b.hp;
 return [d?'Max HP '+(d>0?'+':'−')+Math.abs(d):'',a.guard!==b.guard?'Damage taken '+(a.guard>b.guard?'−':'+')+Math.round(Math.abs(a.guard-b.guard)*100)+'%':''].filter(Boolean).join(' · ');}
function row(name,text,delta,tag){const el=document.createElement('div');el.className='item';el.innerHTML='<span><b></b><small></small><small class="delta"></small></span>';
 el.querySelector('b').textContent=name;const s=el.querySelectorAll('small');s[0].textContent=text;s[1].textContent=delta||'';
 if(tag){const t=document.createElement('em');t.className='tag';t.textContent=tag;el.querySelector('b').appendChild(t);}shopList.appendChild(el);return el;}
function button(parent,key,label,fn,off){const b=document.createElement('button');b.className='panel';b.textContent=label;b.dataset.key=key;b.disabled=!!off;b.addEventListener('click',fn);parent.appendChild(b);return b;}
function heading(text){const h=document.createElement('h3');h.textContent=text;shopList.appendChild(h);}
function gearRows(table,kind,equip,delta){for(const id in table){const it=table[id],mine=owned[kind].has(id);if(it.trophy&&!mine)continue;const on=equipped[kind==='weapons'?'weapon':'armour']===id;
  const lent=ally.gear[kind==='weapons'?'weapon':'armour']===id,el=row(it.name,it.text,on?'':delta(id),on?'Equipped':lent?'With '+ally.name:mine?'Owned':'');
  if(!mine)button(el,'buy:'+id,'Buy '+it.price,()=>buyItem(id));else if(it.allyOnly){if(!lent)button(el,'lend:'+id,'Give',()=>allyGive('weapon',id));}else if(!on)button(el,'equip:'+id,'Equip',()=>equip(id));}}
function renderShop(){if(!shop)return;const focus=document.activeElement&&document.activeElement.dataset.key,top=shopList.scrollTop;shopList.textContent='';
 $('shopGold').textContent=gold;$('tabBuy').setAttribute('aria-pressed',String(shopTab==='buy'));$('tabSell').setAttribute('aria-pressed',String(shopTab==='sell'));
 if(shopTab==='sell'){for(const id in SELL){const n=resources[id],el=row(ITEMS[id].name+' ×'+n,SELL[id]+' Gold each','');
    button(el,'one:'+id,'Sell',()=>sellItem(id),!n);button(el,'all:'+id,n>1?'All '+n*SELL[id]:'All',()=>sellItem(id,true),!n);}}
 else if(shop.name==='Bram'){heading('Weapons');gearRows(WEAPONS,'weapons',equipWeapon,weaponDelta);heading('Armour');gearRows(ARMOUR,'armour',equipArmour,armourDelta);}
 else if(shop.name==='Iolen'){heading('Spells');for(const id in SPELLS){const it=SPELLS[id],mine=owned.spells.has(id),at_=spellSlots.indexOf(id);
    const el=row(it.name,it.text,'Cooldown '+it.cd+'s',at_>=0?'Slot '+(at_+1):mine?'Owned':'');
    if(!mine)button(el,'buy:'+id,'Buy '+it.price,()=>buyItem(id));
    else for(const s of [1,2])button(el,'slot'+s+':'+id,'Slot '+s,()=>equipSpell(id,s),at_===s-1||(s===2&&at_===0&&!spellSlots[1]));}}
 else{heading('Potions');for(const id in POTIONS){const it=POTIONS[id],el=row(it.name,it.text,'You carry '+resources[id]);button(el,'buy:'+id,'Buy '+it.price,()=>buyItem(id));}
  heading('Supplies');const el=row(BUNDLE.name,BUNDLE.text,'You carry '+resources.wood+' Wood');button(el,'buy:woodBundle','Buy '+BUNDLE.price,()=>buyItem('woodBundle'));}
 shopList.scrollTop=top;
 if(focus){const b=shopUI.querySelector('[data-key="'+focus+'"]:not(:disabled)')||$('shopClose');b.focus({preventScroll:true});}}
for(const [id,tab] of [['tabBuy','buy'],['tabSell','sell']])$(id).addEventListener('click',()=>{shopTab=tab;$('shopWarn').textContent='';shopList.scrollTop=0;renderShop();});
$('shopClose').addEventListener('click',closeMenu);
shopUI.addEventListener('pointerdown',e=>{if(e.target===shopUI){e.preventDefault();closeMenu();}});

// ================= POTIONS =================
const sip={healthPotion:0,windTonic:0,hunterDraught:0};
function usePotion(id){if(over||!has(POTIONS,id))return false;
 if(sip[id]>0)return refuse('Still sipping that one.');
 if(!resources[id])return refuse('No '+POTIONS[id].name+' left.');
 let text;
 if(id==='healthPotion'){if(Math.ceil(hp)>=maxHp())return refuse('Already at full health.');const gain=Math.min(maxHp()-hp,Math.round(maxHp()*.6));hp+=gain;text='+'+Math.round(gain)+' HP';}
 else if(id==='windTonic'){activeBuffs.wind=30;text='Swift winds';}
 else{activeBuffs.focus=30;text='Keen eye';}
 resources[id]--;sip[id]=.5;did('potion');sfx('cork');if(menu!=='bag')number(hero.root.position,text,false);shock(hero.root.position,1.2,id==='healthPotion'?0xff7a8a:id==='windTonic'?0x9ff5e0:0xffd36b);changed();if(menu==='bag')bagSay(POTIONS[id].name+': '+text,true);return true;}
$('bPotion').addEventListener('pointerdown',e=>{e.preventDefault();usePotion('healthPotion');});
$('bPotion').addEventListener('click',e=>{if(e.detail===0)usePotion('healthPotion');});

// ================= SPELLS =================
const spellRun={frost:0,flare:0,gale:0};
let spellPose=0,galeTrail=0;const galeDir=new THREE.Vector3(),galeHit=new Set();
const flares=[];
{const core=new THREE.IcosahedronGeometry(.3,1),shell=new THREE.IcosahedronGeometry(.52,1);
 for(let i=0;i<3;i++){const g=new THREE.Group();mesh(core,noLine(new THREE.MeshBasicMaterial({color:0xfff0b0})),0,0,0,g);
  mesh(shell,flat(0xff7a12,.78),0,0,0,g);mesh(floorQuad,flat(0xffa640,.45,true,softTex),0,-1.02,0,g).scale.set(2.6,1,2.6);
  const tail=mesh(new THREE.ConeGeometry(.34,1.5,8),flat(0xff6a1e,.5,true),0,0,-.9,g);tail.rotation.x=-Math.PI/2;g.visible=false;scene.add(g);
  flares.push({g,on:false,x:0,z:0,dx:0,dz:1,left:0});}}
const shardGeo=new THREE.ConeGeometry(.16,1,5);
function spellFx(){fx[fx.length-1].spell=true;}
// tags whatever effects fn creates so a cancel can remove them
function spellVisual(fn){const n=fx.length;fn();for(let i=n;i<fx.length;i++)fx[i].spell=true;}
function cancelSpells(){spellRun.frost++;spellRun.flare++;spellRun.gale++;stormRun++;
 if(stormActive||casting||storm>0||galeT>0)stopWind();
 stormActive=false;casting=false;storm=0;galeT=0;spellPose=0;galeHit.clear();dropStormFx();
 for(const f of flares){f.on=false;f.g.visible=false;}
 for(let i=fx.length-1;i>=0;i--)if(fx[i].spell){freeFx(fx[i]);fx.splice(i,1);}}
function spellHit(t,base,from,push,stun){const crit=Math.random()<critChance(.08);strikeSpell=true;damage(t,crit?base*1.6:base,crit,from,push,stun);strikeSpell=false;}
function frostNova(){const run=spellRun.frost;casting=true;spellPose=.45;
 after(.18,()=>{if(run!==spellRun.frost)return;casting=false;const pos=hero.root.position.clone();sfx('frost');shake=Math.max(shake,.25);
  for(const [r,color,delay] of [[5,0x8fd8ff,0],[3.6,0x4fb4f5,.07]]){spawn(G.full,fxm(color,1),.5,(m,k)=>{m.position.set(pos.x,.13,pos.z);m.rotation.x=-Math.PI/2;m.scale.setScalar(.4+r*out(k));m.material.opacity=1-k*k;},delay);spellFx();}
  for(let i=0;i<22;i++){const a=i/22*Math.PI*2+Math.random()*.2,r=i%2?3.9:2.4,tall=.7+Math.random()*.8;
   spawn(shardGeo,fxm(i%3?0xaee6ff:0xf2fcff,.95),.85,(m,k)=>{const rise=out(Math.min(1,k*4)),go=1.1+(r-1.1)*rise;m.position.set(pos.x+Math.cos(a)*go,tall*.45*rise,pos.z+Math.sin(a)*go);
    m.rotation.set(Math.sin(a)*.45,0,-Math.cos(a)*.45);m.scale.set(1,tall*rise,1);m.material.opacity=Math.min(1,(1-k)*2.6);},(i%2)*.05);spellFx();}
  melee(pos,5,t=>{t.chill=3.5;
   // lighter sprouts lose their windup; the elder only slows
   if(!t.beast&&!t.elder&&t.kind!=='blossom'&&(t.state==='windup'||t.state==='lunge')){t.state='stun';t.t=.9;t.b.position.y=0;}
   spellHit(t,120,pos,3,0);});});}
function lanternFlare(point){const run=spellRun.flare;casting=true;spellPose=.45;const h=hero.root.position;
 if(point)tmpA.set(point.x-h.x,0,point.z-h.z);else tmpA.set(0,0,0);
 if(tmpA.lengthSq()<.04){tmpA.set(Math.sin(hero.root.rotation.y),0,Math.cos(hero.root.rotation.y));assist(tmpA);}tmpA.normalize();
 const dx=tmpA.x,dz=tmpA.z;hero.root.rotation.y=Math.atan2(dx,dz);
 after(.2,()=>{if(run!==spellRun.flare)return;casting=false;const f=flares.find(o=>!o.on);if(!f)return;
  f.on=true;f.haven=f.fromHaven=inSafe(h.x,h.z);f.x=h.x+dx*.5;f.z=h.z+dz*.5;f.dx=dx;f.dz=dz;f.left=16;f.g.visible=true;f.g.position.set(f.x,1.1,f.z);f.g.rotation.y=Math.atan2(dx,dz);sfx('flare');});}
function detonate(f){f.on=false;f.g.visible=false;const pos=new THREE.Vector3(f.x,0,f.z);sfx('boom');shake=Math.max(shake,.35);freeze=Math.max(freeze,.05);
 shock(pos,3.4,0xffb347);spellFx();shock(pos,2.4,0xfff0b0,.06);spellFx();decal(pos,4.6,0xff7a2e,.6);fx[fx.length-1].rune=false;spellFx();
 for(let i=0;i<20;i++){const a=Math.random()*7,s=1+Math.random()*2.4;spawn(leaf,fxm(i%2?0xffd34d:0xff6a1e,1),.45+Math.random()*.35,(m,k,t)=>{m.position.set(pos.x+Math.cos(a)*s*out(k),.4+Math.sin(k*Math.PI)*1.3,pos.z+Math.sin(a)*s*out(k));m.rotation.set(t*9,t*7,0);m.material.opacity=1-k;});spellFx();}
 near(pos,3.2,t=>{if(!f.fromHaven||t.beast)spellHit(t,210,pos,9,.7);});}
function updateFlares(dt){for(let i=0;i<flares.length;i++){const f=flares[i];if(!f.on)continue;const steps=Math.max(1,Math.ceil(18*dt/.2)),go=18*dt/steps;
 for(let s=0;s<steps&&f.on;s++){f.x+=f.dx*go;f.z+=f.dz*go;f.left-=go;
  if(f.haven&&!inSafe(f.x,f.z))f.haven=false;
  let hit=f.left<=0||(!f.haven&&inSafe(f.x,f.z))||Math.abs(f.x)>BOUND||Math.abs(f.z)>BOUND||(f.left<15.3&&blockedAt(f.x,f.z,.2));
  for(let k=0;k<foes.length&&!hit&&!f.fromHaven;k++)hit=boltHits(foes[k],f,.5);for(let k=0;k<wildlife.length&&!hit;k++)hit=boltHits(wildlife[k],f,.5);
  if(hit)detonate(f);}
 if(f.on){f.g.position.set(f.x,1.1,f.z);f.g.children[1].scale.setScalar(1+Math.sin(clock*34)*.18);}}}
function galeDash(){readMove(galeDir);if(!galeDir.lengthSq())galeDir.set(Math.sin(hero.root.rotation.y),0,Math.cos(hero.root.rotation.y));galeDir.normalize();
 hero.root.rotation.y=Math.atan2(galeDir.x,galeDir.z);galeT=.34;galeTrail=0;galeHit.clear();dodge=Math.max(dodge,.55);target=null;sfx('gust');spellVisual(()=>dust(hero.root.position,8,1.4));}
function galeRibbon(){const p=hero.root.position,px=p.x,pz=p.z,yaw=Math.atan2(galeDir.x,galeDir.z);
 for(let i=0;i<3;i++){const mat=fxm([0xf4fffb,0xbdf0e2,0xffe9b8][i],.85,false,null,true);const spin=Math.random()*7,y=.35+i*.45+Math.random()*.2,wide=.55+Math.random()*.4;
  spawn(streaks[(Math.random()*9)|0],mat,.6,(m,k)=>{m.position.set(px,y+k*.35,pz);m.rotation.set(Math.PI/2.4*(i-1)*.3,yaw+spin+k*5,0);m.scale.set(wide*(1+k),.8,wide*(1+k));m.material.opacity=.85*(1-k);});spellFx();}}
function updateGale(dt){if(galeT<=0)return;galeT-=dt;const p=hero.root.position,steps=Math.max(1,Math.ceil(22*dt/.25)),go=22*dt/steps;
 for(let s=0;s<steps;s++){was.copy(p);p.addScaledVector(galeDir,go);pushOut(p,KR);dryStep(p,was.x,was.z);
  melee(p,1.9,t=>{if(galeHit.has(t))return;galeHit.add(t);spellHit(t,160,p,12,.4);freeze=Math.max(freeze,.04);shake=Math.max(shake,.2);});}
 galeTrail-=dt;if(galeTrail<=0){galeTrail=.055;galeRibbon();}
 if(galeT<=0){galeT=0;galeHit.clear();spellVisual(()=>dust(p,6,1.2));}}
const spellBusy=()=>casting||stormActive||storm>0||galeT>0||dashT>0;
function castSpell(which,point){const id=typeof which==='number'?spellSlots[which-1]:which;
 if(!has(SPELLS,id)||!owned.spells.has(id)||over||frozen()||spellBusy()||cd[SPELLS[id].key]>0)return false;
 if(id==='tornado'){doStorm();return stormActive;}
 cancelFishing();cancelSwipe();cd[SPELLS[id].key]=CD[SPELLS[id].key];did('spell');
 if(id==='frost')frostNova();else if(id==='flare')lanternFlare(point===undefined?(mouse.seen&&!touchUI()?cursorPoint(mouse.x,mouse.y):null):point);else galeDash();return true;}
function castSlot(i){if(!spellSlots[i]){if(!over&&!frozen())notice('Slot '+(i+1)+' is empty. Iolen teaches spells.');return false;}return castSpell(spellSlots[i]);}

// ================= PASS FOUR: HUD AND FRAME UPDATE =================
const hpFill=$('hpFill'),hpText=$('hpText'),goldText=$('goldText'),potionB=$('bPotion'),potionN=$('potionN'),hpMeter=$('hpBar');
const spellB=[$('bStorm'),$('bSpell2')];
function updateFour(dt,raw){
 for(const k in sip)sip[k]=Math.max(0,sip[k]-raw);
 if(!frozen()){updateGale(dt);updateFlares(dt);updateCoins(dt);spellPose=Math.max(0,spellPose-dt);}
 checkShopRange();
 const max=maxHp(),h=Math.ceil(hp)+' / '+max;if(hpText.textContent!==h){hpText.textContent=h;hpMeter.setAttribute('aria-valuenow',String(Math.ceil(hp)));hpMeter.setAttribute('aria-valuemax',String(max));}
 hpFill.style.width=Math.max(0,Math.min(100,hp/max*100))+'%';if(goldText.textContent!==String(gold))goldText.textContent=gold;
 const n=resources.healthPotion;if(potionN.textContent!=='×'+n){potionN.textContent='×'+n;potionB.setAttribute('aria-label','Drink Health Potion, '+n+' left');}
 potionB.classList.toggle('empty',!n);potionB.classList.toggle('sipping',sip.healthPotion>0);potionB.classList.toggle('ready',!!n&&Math.ceil(hp)<max);
 for(let i=0;i<2;i++){const el=spellB[i],id=spellSlots[i],it=id&&SPELLS[id],left=it?cd[it.key]:0,lbl=el.querySelector('.lbl'),secs_=el.querySelector('.secs'),name=it?it.short:'Empty';
  if(lbl.textContent!==name)lbl.textContent=name;const s=left>0?String(Math.ceil(left)):'';if(secs_.textContent!==s)secs_.textContent=s;
  el.classList.toggle('cooling',left>0);el.classList.toggle('empty',!it);el.querySelector('i').style.width=it?(1-left/CD[it.key])*100+'%':'0%';}}
function resetFour(){cancelSpells();for(const k in sip)sip[k]=0;for(const n of coins)n.pull=false;for(const t of foes)t.chill=0;for(const w of wildlife)w.chill=0;}
// ================= PASS FIVE: EXPERIENCE AND LEVELS =================
const xpNeed=l=>Math.round(60*Math.pow(l,1.45));
function grantXp(n){n=Math.round(n);if(!(n>0)||hero_.level>=MAX_LEVEL)return 0;
 hero_.xp+=n;number(hero.root.position,'+'+n+' XP',false,'xp');let ups=0;
 while(hero_.level<MAX_LEVEL&&hero_.xp>=xpNeed(hero_.level)){hero_.xp-=xpNeed(hero_.level);hero_.level++;ups++;}
 if(hero_.level>=MAX_LEVEL)hero_.xp=0;
 if(ups)levelUp();return n;}
function levelUp(){if(!over)hp=maxHp();const p=hero.root.position.clone();
 shock(p,3.6,0xffe27a);shock(p,2.4,0xffffff,.12);dust(p,12,2);
 for(let i=0;i<18;i++){const a=i/18*6.283,s=.5+Math.random()*1.3;spawn(leaf,fxm(i%2?0xffe27a:0x9ff5e0,1),.9,(m,k,t)=>{m.position.set(p.x+Math.cos(a)*s*out(k),.3+out(k)*2.8,p.z+Math.sin(a)*s*out(k));m.rotation.set(t*8,t*6,0);m.material.opacity=1-k*k;},Math.random()*.15);}
 sfx('levelup');banner('Level '+hero_.level+'!');saveGame();}
// small chores are worth less as the keeper grows, so they cannot carry a climb
const minor=n=>Math.max(1,Math.round(n*Math.max(.25,1-(hero_.level-1)*.09)));

// ================= SHARED FOE HELPERS =================
const ARENA={x:37,z:-47,r:12.5,leave:22};
const turnTo=(f,a,dt,rate=8)=>{const d=a-f.g.rotation.y;f.g.rotation.y+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*rate);};
// walk toward a point, sidestepping whatever stops progress
function walkFoe(f,tx,tz,speed,dt){const p=f.g.position,dx=tx-p.x,dz=tz-p.z,d=hyp(dx,dz)||.001;
 if(hyp(p.x-f.lx,p.z-f.lz)<speed*dt*.4)f.jam+=dt;else f.jam=Math.max(0,f.jam-dt*.5);f.lx=p.x;f.lz=p.z;
 let a=Math.atan2(dx,dz);if(f.jam>.35)a+=(f.phase%2?1.3:-1.3)*(f.jam>1.8?-1:1);if(f.jam>3.4)f.jam=0;
 const go=Math.min(speed*dt,d);p.x+=Math.sin(a)*go;p.z+=Math.cos(a)*go;return a;}
function settleOwn(f,px,pz){const p=f.g.position,dx=p.x-SAFE.x,dz=p.z-SAFE.z,d=hyp(dx,dz),limit=SAFE.r+f.rad;
 if(d<limit){p.x=SAFE.x+dx/(d||1)*limit;p.z=SAFE.z+dz/(d||1)*limit;}dryStep(p,px,pz);}
// what every non sprout foe does each frame; returns null when there is nothing more to decide
function foeFrame(f,dt,aggro){if(f.state==='idle')noticeAlly(f);const h=quarry(f),p=f.g.position,px=p.x,pz=p.z,haven=inSafe(h.x,h.z);
 knock(p,f.v,dt,f.rad);
 const slow=f.chill>0?.45:1;if(f.chill>0)f.chill-=dt;f.t-=dt*slow;f.hit=Math.max(0,f.hit-dt);
 const dx=h.x-p.x,dz=h.z-p.z,d=hyp(dx,dz)||.001;
 if(f.state==='spawn'){f.g.scale.setScalar(Math.max(.01,1-Math.max(0,f.t)/.6));if(f.t<=0){f.g.scale.setScalar(1);f.state='idle';}return null;}
 if(f.state!=='return'&&f.state!=='idle'&&(over||haven||distFrom(f,f.camp.x,f.camp.z)>18)){f.mark=false;f.state='return';f.near=1e9;f.stuck=0;f.b.position.y=0;}
 if(f.state==='return'){const hx=f.home.x-p.x,hz=f.home.z-p.z,hd=hyp(hx,hz);
  if(hd<.7){f.state='idle';f.hp=f.max;restoreFoe(f);}
  else{if(hd<f.near-.3){f.near=hd;f.stuck=0;}else f.stuck+=dt;if(f.stuck>5){wake(f);return null;}turnTo(f,walkFoe(f,f.home.x,f.home.z,3.2*slow,dt),dt);}
  settleOwn(f,px,pz);return null;}
 if(f.state==='idle'){const wx=f.home.x+Math.cos(clock*.3+f.phase*2)*1.4,wz=f.home.z+Math.sin(clock*.4+f.phase)*1.4;p.x+=(wx-p.x)*Math.min(1,dt*.7);p.z+=(wz-p.z)*Math.min(1,dt*.7);
  turnTo(f,Math.atan2(wx-p.x,wz-p.z),dt,3);
  if(!over&&!haven&&(d<aggro||f.hp<f.max)&&distFrom(f,f.camp.x,f.camp.z)<16){f.state='chase';f.cool=Math.max(f.cool,.5);}
  settleOwn(f,px,pz);return null;}
 return {p,px,pz,dx,dz,d,slow,haven,q:h};}
function tintFoe(f,glow){const k=f.hit/.18;f.b.scale.setScalar(1+k*.12);
 if(f.chill>0)f.skin.emissive.setRGB(.12,.4,.75);else f.skin.emissive.setRGB(glow[0],glow[1],glow[2]);}
const NO_GLOW=[0,0,0],glowTmp=[0,0,0];
const glowOf=(r,g,b)=>{glowTmp[0]=r;glowTmp[1]=g;glowTmp[2]=b;return glowTmp;};
function restoreFoe(f){f.cool=1+Math.random();f.jam=0;f.lx=f.lz=0;
 if(f.kind==='shell'){f.shell=f.shellMax;f.shellG.visible=true;f.shellG.rotation.x=0;for(const c of f.cracks)c.visible=false;f.core.visible=false;}
 if(f.kind==='blossom'){for(const q of f.petals)q.rotation.x=.25;f.aura.material.opacity=0;}
 if(f.kind==='warden'){dropWard(f);f.stalk.rotation.set(0,0,0);}
 if(f.boss)bossReset(f);}

// ================= PEBBLE SHELL =================
function shellAI(f,dt){const s=foeFrame(f,dt,9);if(!s){tintFoe(f,NO_GLOW);f.shellG.position.y=0;f.shellG.rotation.x=0;if(f.state!=='spawn')f.b.position.y=0;return;}
 const {p,px,pz,dx,dz,d,slow,q}=s;let glow=NO_GLOW;f.core.visible=f.shell<=0;f.shellG.rotation.x=0;
 switch(f.state){
  case 'chase':if(d>1.9){turnTo(f,walkFoe(f,q.x,q.z,1.9*slow,dt),dt);f.b.position.y=Math.abs(Math.sin(clock*7+f.phase))*.07;}else turnTo(f,Math.atan2(dx,dz),dt);
   f.cool-=dt;if(d<5&&f.cool<=0){f.state='windup';f.t=WIND.shell;f.b.position.y=0;}break;
  case 'windup':{const k=1-Math.max(0,f.t)/WIND.shell;turnTo(f,Math.atan2(dx,dz),dt,k<.7?7:0);glow=glowOf(k*.8,k*.45,.05);f.shellG.rotation.x=-k*.25;
    if(f.t<=0){f.state='lunge';f.t=.55;f.struck=f.struckAlly=false;f.dir.set(Math.sin(f.g.rotation.y),0,Math.cos(f.g.rotation.y));}}break;
  case 'lunge':p.addScaledVector(f.dir,8.5*slow*dt);f.shellG.rotation.x=(.55-f.t)*18;
   if(!f.struck&&hyp(hero.root.position.x-p.x,hero.root.position.z-p.z)<1.4){f.struck=true;hurt(Math.round(16*f.dmgK),p.x,p.z);}
   if(!f.struckAlly&&allyNear(p.x,p.z,1.4,16*f.dmgK))f.struckAlly=true;
   if(f.t<=0){f.state='recover';f.t=RECOVER.shell;f.cool=1.2;dust(p,5,1);}break;
  case 'cracked':glow=glowOf(.9,.35+Math.sin(clock*16)*.2,0);f.b.position.y=0;if(f.t<=0){f.state='curl';f.t=2;}break;
  case 'curl':f.b.position.y=-.12;if(f.t<=0){f.shell=f.shellMax*.5;f.shellG.visible=true;for(const c of f.cracks)c.visible=false;f.state='chase';f.cool=1;f.b.position.y=0;sfx('clank');}break;
  default:if(f.t<=0)f.state='chase';}
 settleOwn(f,px,pz);tintFoe(f,glow);}
// returns the health damage that gets through
function shellGuard(f,amt,heavy,from){
 if(f.state==='curl')return amt*.35;
 if(f.shell<=0)return amt*1.6;
 const fx0=Math.sin(f.g.rotation.y),fz0=Math.cos(f.g.rotation.y),vx=from.x-f.g.position.x,vz=from.z-f.g.position.z,front=(vx*fx0+vz*fz0)/(hyp(vx,vz)||1)>.3;
 const breaker=heavy||!!(byAlly?byAlly.breaker:WEAPONS[equipped.weapon].breaker);
 const [plate,through]=strikeSpell?[1.3,.25]:!front?[breaker?1.25:1,.45]:breaker?[1.25,.35]:[.35,.12];
 f.shell-=amt*plate;sfx('shellhit');const left=f.shell/f.shellMax;f.cracks.forEach((c,i)=>c.visible=left<.75-i*.25);
 dust(f.g.position,2,.7);
 if(f.shell<=0){f.shell=0;f.state='cracked';f.t=4;f.shellG.visible=false;f.core.visible=true;sfx('crack');shake=Math.max(shake,.25);freeze=Math.max(freeze,.06);
  number(f.g.position,'Cracked!',true);const o=f.g.position.clone();
  for(let i=0;i<9;i++){const a=i/9*6.283;spawn(rockGeo,fxm(0x9aa0ad,1),.7,(m,k,t)=>{m.position.set(o.x+Math.cos(a)*1.6*out(k),.5+Math.sin(k*Math.PI)*1.1,o.z+Math.sin(a)*1.6*out(k));m.scale.setScalar(1.4-k);m.rotation.set(t*9+i,t*7,0);m.material.opacity=1-k*k;});}}
 return amt*through;}
const rockGeo=new THREE.DodecahedronGeometry(.17,0);

// ================= THORN BLOSSOM AND ENEMY BOLTS =================
const ebolts=[];
{const core=new THREE.IcosahedronGeometry(.16,1),shell=new THREE.IcosahedronGeometry(.3,1),m=noLine(new THREE.MeshBasicMaterial({color:0xfff0fa})),skin=flat(0xff4fa8,.75);
 for(let i=0;i<24;i++){const g=new THREE.Group();mesh(core,m,0,0,0,g);mesh(shell,skin,0,0,0,g);mesh(floorQuad,flat(0xff6fbf,.5,true,softTex),0,-.82,0,g).scale.set(1.3,1,1.3);g.visible=false;scene.add(g);
  ebolts.push({g,on:false,x:0,z:0,dx:0,dz:1,life:0,dmg:0,slipped:false});}}
function fireEnemyBolt(x,z,a,dmg){const b=ebolts.find(o=>!o.on);if(!b)return false;b.on=true;b.x=x;b.z=z;b.dx=Math.sin(a);b.dz=Math.cos(a);b.life=2.6;b.dmg=dmg;b.slipped=false;b.g.visible=true;b.g.position.set(x,.85,z);return true;}
function clearEnemyBolts(){for(const b of ebolts){b.on=false;b.g.visible=false;}}
function updateEnemyBolts(dt){const h=hero.root.position;for(let i=0;i<ebolts.length;i++){const b=ebolts[i];if(!b.on)continue;b.life-=dt;
  const steps=Math.max(1,Math.ceil(7.5*dt/.2)),go=7.5*dt/steps;
  for(let s=0;s<steps&&b.on;s++){b.x+=b.dx*go;b.z+=b.dz*go;
   if(b.life<=0||inSafe(b.x,b.z)||blockedAt(b.x,b.z,.14)){b.on=false;break;}
   if(!over&&hyp(h.x-b.x,h.z-b.z)<KR+.26){
    if(dodge>0){if(!b.slipped){b.slipped=true;cd.dash=Math.min(cd.dash,.2);number(h,'Slipped!',false,'xp');}}
    else{hurt(b.dmg,b.x-b.dx,b.z-b.dz);b.on=false;}}
   if(b.on&&allyNear(b.x,b.z,.66,b.dmg))b.on=false;}
  b.g.visible=b.on;if(b.on){b.g.position.set(b.x,.85,b.z);b.g.children[1].scale.setScalar(1+Math.sin(clock*22+i)*.15);}}}
function blossomAI(f,dt){const s=foeFrame(f,dt,12);if(!s){tintFoe(f,NO_GLOW);for(const q of f.petals)q.rotation.x=.25;f.aura.material.opacity=0;return;}
 const {p,px,pz,dx,dz,d,slow}=s,aim=Math.atan2(dx,dz),h=s.q;let glow=NO_GLOW,open=.25,shine=0;
 switch(f.state){
  case 'chase':turnTo(f,aim,dt,6);
   if(d<6.5)walkFoe(f,p.x-dx,p.z-dz,2.5*slow,dt);else if(d>11)walkFoe(f,h.x,h.z,2.3*slow,dt);else walkFoe(f,p.x+dz/d*(f.phase%2?1:-1),p.z-dx/d*(f.phase%2?1:-1),.9*slow,dt);
   f.cool-=dt*slow;if(f.cool<=0&&d<14){f.state='windup';f.t=WIND.blossom;sfx('petal');}break;
  case 'windup':{const k=1-Math.max(0,f.t)/WIND.blossom;turnTo(f,aim,dt,k<.65?9:0);open=.25+k*1.1;shine=.25+k*.65;glow=glowOf(k*.9,k*.15,k*.5);
    if(f.t<=0){const a=f.g.rotation.y,list=f.camp.tier>=3?[-.28,0,.28]:[0];for(const off of list)fireEnemyBolt(p.x+Math.sin(a)*.6,p.z+Math.cos(a)*.6,a+off,Math.round(10*f.dmgK));sfx('ebolt');f.state='recover';f.t=RECOVER.blossom;}}break;
  case 'stun':glow=glowOf(.25,.25,.5);if(f.t<=0){f.state='chase';f.cool=1.2;}break;
  default:if(f.t<=0){f.state='chase';f.cool=1.6;}}
 for(const q of f.petals)q.rotation.x+=(open-q.rotation.x)*Math.min(1,dt*10);f.aura.material.opacity=shine;
 const reach=f.state==='windup'?-.9:0;for(let i=0;i<2;i++){const v=f.vines[i];v.rotation.z=(i?1:-1)*(Math.sin(clock*2.4+f.phase+i)*.14-reach*.5);v.rotation.y=(i?-1:1)*Math.sin(clock*1.7+f.phase)*.18;}f.head.rotation.z=Math.sin(clock*1.9+f.phase)*.08;f.head.rotation.x=f.state==='windup'?.38:0;
 settleOwn(f,px,pz);tintFoe(f,glow);}
function blossomGuard(f,amt,heavy){if(f.state==='windup'&&(strikeSpell||heavy)){f.state='stun';f.t=1.2;number(f.g.position,'Disrupted!',false,'xp');}return amt;}

// ================= BUD WARDEN =================
const WARD_SHARE=.25,WARD_REACH=14;
function dropWard(f,pause){const t=f.ward;if(t&&t.wardBy===f)t.wardBy=null;f.ward=null;f.next=null;if(pause!==undefined)f.cool=Math.max(f.cool,pause);}
const wardable=(f,t)=>t!==f&&live(t)&&t.kind!=='warden'&&!t.boss&&!t.wardBy&&t.state!=='spawn'&&t.state!=='return'&&distFrom(t,f.g.position.x,f.g.position.z)<WARD_REACH-3;
// the friend closest to the keeper: the one the keeper is most likely to be hitting
function wardPick(f){const h=hero.root.position;let best=null,d=1e9;for(const t of f.camp.members){if(!wardable(f,t))continue;const e=flatDistance(t.g.position,h);if(e<d){d=e;best=t;}}return best;}
function wardenAI(f,dt){const s=foeFrame(f,dt,11);if(!s){dropWard(f);tintFoe(f,NO_GLOW);f.stalk.rotation.set(0,0,0);return;}
 const {p,px,pz,dx,dz,d,slow,q}=s,aim=Math.atan2(dx,dz);let glow=NO_GLOW,lean=0;
 const held=f.ward;if(held&&(!live(held)||held.wardBy!==f||held.state==='return'||distFrom(held,p.x,p.z)>WARD_REACH))dropWard(f,1.2);
 switch(f.state){
  case 'chase':{turnTo(f,aim,dt,6);const t=f.ward;
    // back off when crowded; otherwise keep the friend between itself and the keeper
    if(d<4.5)walkFoe(f,p.x-dx,p.z-dz,2.3*slow,dt);
    else if(t){const tx=t.g.position.x-q.x,tz=t.g.position.z-q.z,td=hyp(tx,tz)||1,gx=t.g.position.x+tx/td*3,gz=t.g.position.z+tz/td*3;if(hyp(gx-p.x,gz-p.z)>.6)walkFoe(f,gx,gz,2*slow,dt);}
    else if(d>10)walkFoe(f,q.x,q.z,2.1*slow,dt);
    if(!t&&(f.cool-=dt*slow)<=0){const next=wardPick(f);
     if(next||d<12){f.next=next;f.state='windup';f.t=WIND.warden;}else f.cool=.5;}}break;
  case 'windup':{const k=1-Math.max(0,f.t)/WIND.warden,n=f.next;turnTo(f,n?Math.atan2(n.g.position.x-p.x,n.g.position.z-p.z):aim,dt,8);glow=glowOf(k*.5,k*.3,k*.9);lean=-k*.5;
    if(f.t<=0){if(n){if(wardable(f,n)){f.ward=n;n.wardBy=f;if(d<18)sfx('ward');}}
      // with no friend left to shield, it spits a weak bolt
      else{const a=f.g.rotation.y;fireEnemyBolt(p.x+Math.sin(a)*.6,p.z+Math.cos(a)*.6,a,Math.round(8*f.dmgK));sfx('ebolt');}
      f.next=null;f.state='recover';f.t=RECOVER.warden;}}break;
  case 'stun':glow=glowOf(.25,.25,.5);lean=.9;if(f.t<=0){f.state='chase';f.cool=.8;}break;
  default:if(f.t<=0){f.state='chase';f.cool=f.ward?0:2.4;}}
 f.stalk.rotation.x+=(lean-f.stalk.rotation.x)*Math.min(1,dt*8);f.stalk.rotation.z=Math.sin(clock*2.1+f.phase)*.1;
 settleOwn(f,px,pz);tintFoe(f,glow);}
function wardenGuard(f,amt){const hush=byBolt?1.5:strikeSpell?5:byAlly?(ally.stance==='aggressive'?3:1.5):1.5;
 if(f.ward){number(f.g.position,'Ward broken!',false,'xp');sfx('shellhit');}
 if(!byAlly)did('ward');
 dropWard(f);f.b.position.y=0;f.t=f.state==='stun'?Math.max(f.t,hush):hush;f.state='stun';return amt;}
// the bubble on the friend and the string of lights back to the warden
const wardM=new THREE.Matrix4();
function drawWards(){for(let i=0;i<foes.length;i++){const f=foes[i];if(f.kind!=='warden')continue;
 if(!live(f)&&(f.ward||f.next))dropWard(f);
 const t=f.ward,show=!!t&&live(t)&&t.wardBy===f&&f.g.visible&&!over;
 f.wardFx.visible=f.beads.visible=show;if(!show)continue;
 const p=t.g.position,w=f.g.position,r=Math.max(1,t.rad*1.75)*(1+Math.sin(clock*5)*.04),top=.5+r*.9;
 f.wardFx.position.set(p.x,0,p.z);f.dome.scale.setScalar(r);f.halo.scale.set(r*1.08,1,r*1.08);
 for(let n=0;n<9;n++){const k=(n/9+clock*.55)%1,arc=Math.sin(k*Math.PI),s=.65+arc*.55;
  wardM.makeScale(s,s,s).setPosition(w.x+(p.x-w.x)*k,2.3+(top-2.3)*k+arc*.7,w.z+(p.z-w.z)*k);f.beads.setMatrixAt(n,wardM);}
 f.beads.instanceMatrix.needsUpdate=true;}}

// ================= ELDER BRUTE =================
const boss=foes.find(f=>f.elder);
boss.boss=true;boss.max=boss.hp=6000;boss.rad=1.2;boss.ai=bossAI;boss.guard=bossGuard;
const bossAura=mesh(new THREE.RingGeometry(1.35,1.75,40),flat(0x8dff7a,.55),0,.09,0,boss.g);bossAura.rotation.x=-Math.PI/2;
{const horn=surfaced('bark',inked(toon(0x5a3f33),.0018)),gem=noLine(new THREE.MeshBasicMaterial({color:0xfff0a0}));
 for(const s of [-1,1]){const spike=mesh(new THREE.ConeGeometry(.2,.8,6),horn,s*.95,1.35,-.25,boss.b);spike.rotation.z=-s*.8;}
 mesh(new THREE.OctahedronGeometry(.16),gem,0,2.25,.35,boss.b).scale.y=1.6;}
// floor telegraphs, all pooled
const rings=[],waves=[];
for(let i=0;i<14;i++){const g=new THREE.Group(),fill=mesh(new THREE.CircleGeometry(1,32),flat(0xff6a3d,.3),0,0,0,g),rim=mesh(new THREE.RingGeometry(.9,1,40),flat(0xffd34d,.95),0,.01,0,g);
 fill.rotation.x=rim.rotation.x=-Math.PI/2;g.visible=false;scene.add(g);rings.push({g,fill,on:false,x:0,z:0,r:1,t:0,delay:1,dmg:0});}
for(let i=0;i<5;i++){const m=mesh(new THREE.RingGeometry(.93,1,64),flat(0xffc04d,.9),0,.13,0);m.rotation.x=-Math.PI/2;m.visible=false;waves.push({m,on:false,x:0,z:0,r:1,delay:0,max:9,dmg:0,hit:false});}
const lineMark=mesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),flat(0xff5a3d,.4),0,.1,0);lineMark.visible=false;
const arcMark=mesh(new THREE.RingGeometry(.25,1,32,1,Math.PI*.5-1.75,3.5).rotateX(-Math.PI/2),flat(0xff8a3d,.38),0,.11,0);arcMark.visible=false;
function ringHazard(x,z,r,delay,dmg,tied=false){const o=rings.find(o=>!o.on);if(!o)return;o.tied=tied;o.on=true;o.x=x;o.z=z;o.r=r;o.t=0;o.delay=delay;o.dmg=dmg;o.g.position.set(x,.1,z);o.g.scale.set(r,1,r);o.g.visible=true;}
function waveHazard(x,z,delay,max,dmg){const o=waves.find(o=>!o.on);if(!o)return;o.on=true;o.x=x;o.z=z;o.r=1;o.delay=delay;o.max=max;o.dmg=dmg;o.hit=false;o.m.position.set(x,.13,z);o.m.visible=false;}
function clearHazards(){for(const o of rings){o.on=false;o.g.visible=false;}for(const o of waves){o.on=false;o.m.visible=false;}lineMark.visible=arcMark.visible=false;}
function updateHazards(dt){const h=hero.root.position;
 for(let i=0;i<rings.length;i++){const o=rings[i];if(!o.on)continue;o.t+=o.tied?dt*boss.slow:dt;const k=Math.min(1,o.t/o.delay);o.fill.scale.setScalar(.15+.85*k);o.fill.material.opacity=.18+.3*k;
  if(k>=1){o.on=false;o.g.visible=false;const at_=new THREE.Vector3(o.x,0,o.z);sfx('slamhit');shock(at_,o.r*1.1,0xffa640);dust(at_,7,o.r*.8);shake=Math.max(shake,.25);
   if(hyp(h.x-o.x,h.z-o.z)<o.r+KR*.5)hurt(o.dmg,o.x,o.z);allyNear(o.x,o.z,o.r+KR*.5,o.dmg);}}
 for(let i=0;i<waves.length;i++){const o=waves[i];if(!o.on)continue;if(o.delay>0){o.delay-=dt;continue;}o.r+=7.5*dt;o.m.visible=true;o.m.scale.setScalar(o.r);o.m.material.opacity=Math.min(.9,(o.max-o.r)/2);
  if(!o.hit&&Math.abs(hyp(h.x-o.x,h.z-o.z)-o.r)<.55){o.hit=true;hurt(o.dmg,o.x,o.z);}
  if(Math.abs(hyp(ally.g.position.x-o.x,ally.g.position.z-o.z)-o.r)<.55)hurtAlly(o.dmg,o.x,o.z);
  if(o.r>=o.max){o.on=false;o.m.visible=false;}}}
// reinforcements sleep until the Elder calls
const bossCamp={name:'Elder reinforcements',x:ARENA.x,z:ARENA.z,tier:3,members:[],temp:true};
function addFoe(f,camp,x,z){f.camp=camp;f.phase=foes.length;f.home.set(x,0,z);pushOut(f.home,f.rad);foes.push(f);foeBars.push(makeBar(f.kind==='shell'||f.kind==='blossom'?'theirs':'theirs'));return f;}
function buildFoe(kind){const f=kind==='shell'?makeShellFoe():kind==='blossom'?makeBlossomFoe():kind==='warden'?makeWardenFoe():makeSprout(false);armFoe(f,3);f.temp=true;return seatFoe(f);}
function armFoe(f,tier){f.dmgK=DMT[tier];if(f.kind==='shell'){f.max=Math.round(320*HPT[tier]);f.shellMax=Math.round(200*HPT[tier]);f.ai=shellAI;f.guard=shellGuard;}
 else if(f.kind==='blossom'){f.max=Math.round(250*HPT[tier]);f.ai=blossomAI;f.guard=blossomGuard;}
 else if(f.kind==='warden'){f.max=Math.round(330*HPT[tier]);f.ai=wardenAI;f.guard=wardenGuard;}else f.max=Math.round(400*HPT[tier]);
 restoreFoe(f);}
for(const f of foes)if(!f.boss){armFoe(f,f.camp.tier);f.hp=f.max;}
boss.dmgK=1;restoreFoe(boss);
const adds=['sprout','sprout','blossom','shell'].map((k,i)=>addFoe(buildFoe(k),bossCamp,ARENA.x+Math.cos(i*1.57)*7,ARENA.z+Math.sin(i*1.57)*7));
function dismiss(f){f.on=false;f.dead=0;f.state='idle';f.g.visible=false;}
function summon(){const free=adds.filter(f=>!f.on);if(free.length<2)return;for(let i=0;i<2;i++){const f=free.splice(Math.random()*free.length|0,1)[0];wake(f);const a=Math.random()*6.283;f.home.set(boss.g.position.x+Math.cos(a)*4,0,boss.g.position.z+Math.sin(a)*4);
  const dx=f.home.x-ARENA.x,dz=f.home.z-ARENA.z,d=hyp(dx,dz);if(d>10){f.home.x=ARENA.x+dx/d*10;f.home.z=ARENA.z+dz/d*10;}pushOut(f.home,f.rad);f.g.position.copy(f.home);dust(f.g.position,8,1.2);}sfx('rustle');}
function clearEncounter(){clearHazards();clearEnemyBolts();for(const f of adds)dismiss(f);}
function bossReset(f){f.jam=0;f.lx=f.lz=0;f.trail=0;f.slow=1;f.phase_=1;f.engaged=false;f.pending=0;f.invuln=0;f.combo=0;f.sumT=0;f.cool=1;bossAura.material.color.setHex(0x8dff7a);f.b.rotation.x=0;}
// back to sleep at full strength
function resetBoss(){clearEncounter();if(!boss.on||boss.dead)return;boss.hp=boss.max;boss.state='idle';boss.chill=0;boss.v.set(0,0,0);boss.g.position.copy(boss.home);boss.g.scale.setScalar(1);boss.b.position.y=0;boss.skin.emissive.setScalar(0);bossReset(boss);}
function engage(){if(boss.engaged||over||!boss.on||boss.dead)return;boss.engaged=true;boss.g.scale.setScalar(1);boss.state='roar';boss.t=boss.invuln=1.6;sfx('roar');shake=Math.max(shake,.35);banner('The Elder Brute');}
function bossGuard(f,amt){const h=hero.root.position;
 // blows from outside the courtyard fight never land
 if(hyp(h.x-ARENA.x,h.z-ARENA.z)>ARENA.leave)return 0;
 if(!f.engaged){engage();return 0;}
 if(f.invuln>0||f.pending)return 0;
 if(f.state==='exhaust')amt*=1.4;
 const gate=f.phase_===1?.66:f.phase_===2?.33:0,floor=Math.ceil(f.max*gate);
 if(gate&&f.hp-amt<=floor){amt=f.hp-floor;f.pending=f.phase_+1;}
 return amt;}
function turnPhase(f){f.phase_=f.pending;f.pending=0;f.state='roar';f.t=f.invuln=2.2;f.combo=0;f.sumT=0;f.b.position.y=0;clearHazards();clearEnemyBolts();
 bossAura.material.color.setHex(f.phase_===2?0xffa63d:0xff4f5e);sfx(f.phase_===2?'stinger2':'stinger3');shake=.55;shock(f.g.position,7,f.phase_===2?0xffa63d:0xff4f5e);banner('Phase '+(f.phase_===2?'II':'III'));}
function bossAttack(f,d,dx,dz){const P=f.phase_,k=P===3?.72:P===2?.85:1,p=f.g.position,h=hero.root.position;
 const roll=Math.random(),pick=f.force||(P===1?(d<4.4&&roll<.45?'sweep':'slam'):P===2?(roll<.28?'charge':roll<.54?'rocks':d<4.4&&roll<.74?'sweep':'slam'):(roll<.18?'charge':roll<.36?'rocks':'chain'));f.force=null;
 if(pick==='chain'){f.combo=3;slam(f,dx,dz,d,.85);return;}
 if(pick==='slam'){f.combo=1;slam(f,dx,dz,d,1.25*k);return;}
 if(pick==='sweep'){f.state='sweep';f.t=f.span=.95*k;f.g.rotation.y=Math.atan2(dx,dz);arcMark.position.set(p.x,.11,p.z);arcMark.rotation.y=f.g.rotation.y+Math.PI;arcMark.scale.setScalar(4.6);arcMark.visible=true;return;}
 if(pick==='charge'){f.state='aim';f.t=f.span=1.05*k;f.dir.set(dx/d,0,dz/d);f.g.rotation.y=Math.atan2(dx,dz);lineMark.position.set(p.x+f.dir.x*7,.1,p.z+f.dir.z*7);lineMark.rotation.y=f.g.rotation.y;lineMark.scale.set(2.8,1,14);lineMark.visible=true;return;}
 f.state='cast';f.t=1.2;sfx('roar');for(let i=0;i<5;i++){const a=Math.random()*6.283,r=i?1.6+Math.random()*3:0;let x=h.x+Math.cos(a)*r,z=h.z+Math.sin(a)*r;const e=hyp(x-ARENA.x,z-ARENA.z);if(e>ARENA.r){x=ARENA.x+(x-ARENA.x)/e*ARENA.r;z=ARENA.z+(z-ARENA.z)/e*ARENA.r;}ringHazard(x,z,1.9,1.25+i*.2,22);}}
function slam(f,dx,dz,d,wind){const p=f.g.position,reach=Math.min(d,3.4);f.state='slam';f.t=f.span=wind;f.sx=p.x+dx/d*reach;f.sz=p.z+dz/d*reach;f.g.rotation.y=Math.atan2(dx,dz);ringHazard(f.sx,f.sz,3.2,wind,26,true);}
function bossAI(f,dt){const h=hero.root.position,p=f.g.position,px=p.x,pz=p.z,far=hyp(h.x-ARENA.x,h.z-ARENA.z);
 const slow=f.slow=f.chill>0?.72:1;if(f.chill>0)f.chill-=dt;f.t-=dt*(f.state==='roar'?1:slow);f.hit=Math.max(0,f.hit-dt);f.invuln=Math.max(0,f.invuln-dt);f.v.set(0,0,0);
 if(f.state==='spawn'){f.g.scale.setScalar(Math.max(.01,1-Math.max(0,f.t)/.6));if(f.t<=0){f.g.scale.setScalar(1);f.state='idle';}return;}
 const dx=h.x-p.x,dz=h.z-p.z,d=hyp(dx,dz)||.001,aim=Math.atan2(dx,dz);let glow=NO_GLOW,sy=1,sx=1;
 bossAura.rotation.z=clock*.8;
 if(!f.engaged){f.state='idle';f.b.position.y=0;if(d<16)turnTo(f,aim,dt,2);if(!over&&far<13)engage();tintFoe(f,glow);return;}
 if(over||far>ARENA.leave){resetBoss();return;}
 if(f.phase_>1)f.sumT-=dt;
 if(f.pending&&f.state!=='roar')turnPhase(f);
 switch(f.state){
  case 'roar':{const w=Math.sin(clock*26)*.05;sx=1.1+w;sy=1.12-w;glow=glowOf(.5,.25,.05);turnTo(f,aim,dt,3);if(f.t<=0){f.state='chase';f.cool=.5;if(f.phase_>1&&f.sumT<=0){summon();f.sumT=28;}}}break;
  case 'chase':if(d>3){turnTo(f,walkFoe(f,h.x,h.z,(f.phase_===3?3.1:f.phase_===2?2.7:2.2)*slow,dt),dt);f.b.position.y=Math.abs(Math.sin(clock*6))*.16;}else{turnTo(f,aim,dt);f.b.position.y=0;}
   f.cool-=dt;
   // wedged against a pillar: leap clear instead of grinding on it
   if(f.jam>1.4){f.jam=0;f.state='leap';f.t=f.span=.8;f.sx=h.x;f.sz=h.z;f.ox=p.x;f.oz=p.z;const ex=f.sx-ARENA.x,ez=f.sz-ARENA.z,e=hyp(ex,ez);if(e>ARENA.r-1){f.sx=ARENA.x+ex/e*(ARENA.r-1);f.sz=ARENA.z+ez/e*(ARENA.r-1);}ringHazard(f.sx,f.sz,2.8,.8,20,true);break;}
   if(f.cool<=0){if(f.phase_>1&&f.sumT<=0&&!adds.some(a=>a.on)){summon();f.sumT=28;}if(d<9||f.phase_>1){f.b.position.y=0;bossAttack(f,d,dx,dz);}}break;
  case 'slam':{const k=1-Math.max(0,f.t)/f.span;sx=1+.22*k;sy=1-.3*k;f.b.position.y=k>.6?Math.sin((k-.6)/.4*Math.PI)*1.1:0;glow=glowOf(k*.9,k*.4,.05);
    if(f.t<=0){f.b.position.y=0;const P=f.phase_;waveHazard(f.sx,f.sz,0,9,16);if(P===3)waveHazard(f.sx,f.sz,.45,10,14);
     if(--f.combo>0){const ex=h.x-p.x,ez=h.z-p.z,e=hyp(ex,ez)||.001;slam(f,ex,ez,e,.72);}
     else if(P===3){f.state='exhaust';f.t=3.2;}else{f.state='recover';f.t=P===2?1.2:1.5;}}}break;
  case 'sweep':{const k=1-Math.max(0,f.t)/f.span;sx=1+.18*k;glow=glowOf(k*.9,k*.3,.05);
    if(f.t<=0){arcMark.visible=false;sfx('whoosh');swipe(p,f.g.rotation.y-Math.PI/2,4.6,0xffa640);let off=aim-f.g.rotation.y;off=Math.abs(Math.atan2(Math.sin(off),Math.cos(off)));if(d<4.8&&off<1.8)hurt(20,p.x,p.z);{const a=ally.g.position;let o_=Math.atan2(a.x-p.x,a.z-p.z)-f.g.rotation.y;if(Math.abs(Math.atan2(Math.sin(o_),Math.cos(o_)))<1.8)allyNear(p.x,p.z,4.8,20);}f.state='recover';f.t=f.phase_===3?.8:1.3;}}break;
  case 'aim':{const k=1-Math.max(0,f.t)/f.span;sx=1+.2*k;sy=1-.22*k;glow=glowOf(k,k*.2,0);if(f.t<=0){f.state='lunge';f.t=.9;f.struck=false;lineMark.visible=false;sfx('gust');}}break;
  case 'lunge':{for(let i=0;i<4;i++){p.addScaledVector(f.dir,15*slow*dt/4);pushOut(p,f.rad*.7);}sx=.86;sy=1.2;f.trail-=dt;if(f.trail<=0){f.trail=.09;dust(p,1,.6);}
    if(!f.struck&&hyp(h.x-p.x,h.z-p.z)<2.1){f.struck=true;hurt(28,p.x,p.z);}
    allyNear(p.x,p.z,2.1,28);
    if(f.t<=0||hyp(p.x-ARENA.x,p.z-ARENA.z)>=ARENA.r-.1){f.state='recover';f.t=f.phase_===3?1:1.6;shake=Math.max(shake,.3);dust(p,8,1.8);}}break;
  case 'leap':{const k=Math.min(1,1-f.t/f.span);p.set(f.ox+(f.sx-f.ox)*k,0,f.oz+(f.sz-f.oz)*k);f.b.position.y=Math.sin(k*Math.PI)*3.5;if(k>=1){f.b.position.y=0;f.state='recover';f.t=1;}}break;
  case 'cast':sy=1+.1*Math.sin(clock*14);glow=glowOf(.45,.3,0);if(f.t<=0){f.state='recover';f.t=f.phase_===3?.8:1.2;}break;
  case 'exhaust':sy=.82+Math.sin(clock*6)*.04;sx=1.12;glow=glowOf(.05,.2,.45);if(f.t<=0){f.state='chase';f.cool=.4;}break;
  default:if(f.t<=0){f.state='chase';f.cool=f.phase_===3?.35:.8;}}
 {const ex=p.x-ARENA.x,ez=p.z-ARENA.z,e=hyp(ex,ez);if(e>ARENA.r){p.x=ARENA.x+ex/e*ARENA.r;p.z=ARENA.z+ez/e*ARENA.r;}}
 if(f.state!=='leap'){pushOut(p,f.rad*.7);dryStep(p,px,pz);}
 const k=f.hit/.18;f.b.scale.set(sx+k*.06,sy-k*.06,sx+k*.06);
 if(f.invuln>0)f.skin.emissive.setScalar(.35+Math.sin(clock*18)*.2);else if(f.chill>0)f.skin.emissive.setRGB(.1,.35,.65);else f.skin.emissive.setRGB(glow[0],glow[1],glow[2]);}
function bossDown(){clearEncounter();boss.engaged=false;const p=boss.g.position.clone(),first=!owned.weapons.has('thornheart');
 sfx('victory');shake=.6;freeze=Math.max(freeze,.12);banner('The Elder Brute falls!');
 for(let i=0;i<3;i++){shock(p,4+i*2.5,[0xffe27a,0x9ff5e0,0xffffff][i],i*.18);}dust(p,20,4);
 for(let i=0;i<14;i++)dropCoin(p,15);
 hero_.kills++;if(first){owned.weapons.add('thornheart');notice('Trophy won: Thornheart Staff. Equip it at Bram.');}else addGold(150);
 grantXp(600);progress('boss','elder');saveGame();}

// ================= TROPHY WEAPON =================
{const w=new THREE.Group(),glow=new THREE.Group(),wood=surfaced('bark',inked(toon(0x3f5a3a),.0018)),thorn=toon(0xd8b05a,false),heart=toon(0xff5a7a,false);heart.emissive.setHex(0xa01838);w.add(glow);
 mesh(new THREE.CylinderGeometry(.032,.022,1.65,8),wood,0,0,0,w);for(let i=0;i<9;i++){const t=mesh(new THREE.ConeGeometry(.018,.12,5),thorn,Math.cos(i*2.4)*.045,-.55+i*.15,Math.sin(i*2.4)*.045,w);t.rotation.set(Math.sin(i*2.4)*1.2,0,-Math.cos(i*2.4)*1.2);}
 for(const s of [-1,1]){const c=mesh(new THREE.TorusGeometry(.19,.03,6,18,Math.PI*1.1),wood,s*.02,1.0,0,w);c.rotation.z=s>0?-Math.PI*.55:Math.PI*.45;}
 mesh(new THREE.OctahedronGeometry(.12),heart,0,1.02,0,w).scale.y=1.4;glow.position.set(0,1.02,0);w.visible=false;hero.weaponSocket.add(w);weaponRig.thornheart={group:w,glow,tint:0xff6a8a,size:.9};}

// ================= KILLS, CLEARS AND REWARDS =================
const KILL_XP={sprout:14,shell:30,blossom:26,warden:28,deer:18,hare:10};
function onKill(f){
 if(f.beast){grantXp(minor(KILL_XP[f.kind]));progress('hunt',f.kind,1,f.g.position);return;}
 if(f.boss){bossDown();return;}
 if(f.temp){if(f.camp!==bossCamp){grantXp(minor(KILL_XP[f.kind||'sprout']));progress('defeat',f.kind||'sprout',1,f.g.position);}return;}
 const tier=f.camp.tier||1,fade=Math.max(.35,1-Math.max(0,hero_.level-tier*3)*.1);
 grantXp(KILL_XP[f.kind||'sprout']*(1+(tier-1)*.3)*fade);progress('defeat',f.kind||'sprout',1,f.g.position);
 const m=f.camp.members;if(m.length&&m.every(o=>o===f||!live(o))){grantXp(30*tier*fade);progress('clear',f.camp.name);}}

// ================= NOTICEBOARD QUESTS =================
const BOARD={x:5,z:42};
const campAt=name=>CAMPS.find(c=>c.name===name);
const nearestOf=(list,pos)=>{const h=hero.root.position;let best=null,d=1e9;for(const o of list){const q=pos(o);if(!q)continue;const e=hyp(q.x-h.x,q.z-h.z);if(e<d){d=e;best=q;}}return best;};
const nodeAt=type=>nearestOf(RESOURCES,n=>n.type===type&&n.away<=0?n:null);
const beastAt=()=>nearestOf(wildlife,w=>live(w)?w.g.position:null);
const kindAt=kind=>nearestOf(CAMPS,c=>c.members.some(f=>f.kind===kind&&live(f))?c:null);
const liveCamp=()=>nearestOf(CAMPS,c=>!c.elder&&c.members.some(live)?c:null);
const lakeSpot={x:DOCK.x0+2,z:DOCK.z};
// ================= QUESTS AND BOUNTIES =================
// Plain data only. Objective types are the events progress() receives, plus 'deliver', which is read from the pack.
const ob=(type,target,count,label,extra)=>Object.assign({type,target,count,label},extra);
const pay=(gold,xp,items={},gear)=>gear?{gold,xp,items,gear}:{gold,xp,items};
const board=(id,title,kind,needs,zone,text,objectives,rewards,refresh)=>({id,title,kind,giver:'board',turnIn:'board',zone,text,needs,objectives,rewards,refresh});
const npcJob=(id,title,kind,giver,turnIn,needs,zone,text,objectives,rewards,refresh)=>({id,title,kind,giver,turnIn,zone,text,needs,objectives,rewards,refresh});
const QUEST_CONFIG=[
 board('ch1','The West Meadow','quest',[],'Open meadow','Sprouts have settled west of the plaza. Clear their camp.',[ob('clear','West meadow camp',1,'Camp cleared')],pay(40,60,{healthPotion:2})),
 board('ch2','Stocking the Stores','quest',['ch1'],'Whispering Woods','The village stores run low. Gather kindling and leaves from the valley.',[ob('gather','wood',4,'Wood'),ob('gather','herb',3,'Herbs')],pay(40,70,{healthPotion:1})),
 board('ch3','A Hunter\'s Supper','quest',['ch2'],'Open meadow','Bring down game, then cook a meal at a campfire.',[ob('hunt','any',2,'Animals hunted'),ob('cook','any',1,'Meals cooked')],pay(60,90,{hunterDraught:1})),
 board('ch4','Silverpond Gold','quest',['ch3'],'Silverpond Lake','Fill a basket at the lake, and land one rare Golden Fish.',[ob('fish','any',3,'Fish caught'),ob('fish','goldenFish',1,'Golden Fish')],pay(110,130,{healthPotion:2})),
 board('ch5','Night Under Canvas','quest',['ch4'],'Open meadow','Pitch a field camp and rest beside its fire.',[ob('camp','any',1,'Camp pitched'),ob('rest','any',1,'Rested')],pay(50,90,{windTonic:2,wood:3})),
 board('ch6','Shells and Petals','quest',['ch5'],'Northern Ruins','Crack two Pebble Shells and cut down two Thorn Blossoms at the far camps.',[ob('defeat','shell',2,'Pebble Shells'),ob('defeat','blossom',2,'Thorn Blossoms')],pay(100,190,{},['armour','moss'])),
 board('ch7','The Northern Road','quest',['ch6'],'Northern Ruins','Open the road north: clear the Glade and the Broken road.',[ob('clear','Glade camp',1,'Glade camp'),ob('clear','Broken road camp',1,'Broken road camp')],pay(130,240,{healthPotion:2,hunterDraught:1})),
 board('ch8','The Elder\'s Crown','quest',['ch7'],'Northern Ruins','The Elder Brute holds the ruined courtyard. Bring it down.',[ob('boss','elder',1,'Elder Brute defeated')],pay(300,450,{healthPotion:3})),
 board('b_sweep','Camp Sweep','bounty',['ch1'],'Open meadow','Clear any two camps.',[ob('clear','any',2,'Camps cleared')],pay(110,140,{healthPotion:1}),{mode:'rests',count:3}),
 board('b_larder','Full Larder','bounty',['ch1'],'Silverpond Lake','Hunt three animals and catch two fish.',[ob('hunt','any',3,'Animals hunted'),ob('fish','any',2,'Fish caught')],pay(100,130,{hunterDraught:1}),{mode:'seconds',count:240}),
 board('b_shell','Shellbreaker','bounty',['ch6'],'Northern Ruins','Defeat three Pebble Shells.',[ob('defeat','shell',3,'Pebble Shells')],pay(120,150,{windTonic:1}),{mode:'seconds',count:240}),
 board('b_thorn','Thorn Cutting','bounty',['ch6'],'Northern Ruins','Defeat three Thorn Blossoms.',[ob('defeat','blossom',3,'Thorn Blossoms')],pay(120,150,{healthPotion:1}),{mode:'seconds',count:240}),
 board('b_grudge','Old Grudge','bounty',['ch8'],'Northern Ruins','The Elder Brute has risen again. Put it down.',[ob('boss','elder',1,'Elder Brute defeated')],pay(200,250,{healthPotion:2}),{mode:'rests',count:3}),
 // ---- townsfolk
 npcJob('wren_rack','Leaves for the Rack','quest','wren','wren',[],'Whispering Woods','The drying racks are bare. Bring back leaves and kindling from the Woods.',[ob('gather','herb',3,'Woods herbs',{zone:'woods'}),ob('gather','wood',3,'Woods branches',{zone:'woods'})],pay(35,60,{healthPotion:1})),
 npcJob('bram_hides','Bellows Leather','quest','bram','bram',['wren_rack'],'Open meadow','My bellows have split. Hunt for hides and bring two to the forge.',[ob('hunt','any',2,'Animals hunted'),ob('deliver','hide',2,'Hides to hand over')],pay(80,80,{windTonic:1})),
 npcJob('tansy_supper','Supper for the Fisher','quest','tansy','odo',[],'Silverpond Lake','Odo forgets to eat. Catch fish at Silverpond, grill one and take it to him.',[ob('fish','any',2,'Fish caught'),ob('cook','grilled',1,'Grilled at a camp'),ob('deliver','grilledFish',1,'Grilled Fish for Odo')],pay(60,80,{healthPotion:1})),
 npcJob('iolen_watch','The Northern Watch','quest','iolen','iolen',['ch1'],'Northern Ruins','Stock a potion from Wren, then thin whatever prowls near the ruins.',[ob('buy','healthPotion',1,'Potion bought'),ob('defeat','any',3,'Foes near the ruins',{zone:'ruins'})],pay(90,140,{hunterDraught:1})),
 npcJob('wren_order','Standing Herb Order','bounty','wren','wren',['wren_rack'],'Whispering Woods','Five fresh bundles of herbs, as often as you can spare them.',[ob('gather','herb',5,'Herbs gathered'),ob('deliver','herb',5,'Herbs to hand over')],pay(45,50),{mode:'rests',count:3}),
 npcJob('iolen_patrol','Quiet the Courtyard','bounty','iolen','iolen',['iolen_watch'],'Northern Ruins','Keep the ruins quiet. Four foes, then come and tell me.',[ob('defeat','any',4,'Foes near the ruins',{zone:'ruins'})],pay(85,120,{healthPotion:1}),{mode:'seconds',count:300}),
 // ---- Fernhollow: four tasks that end in a supper on the green
 npcJob('fern_lamps','Lights for the Green','quest','dunn','dunn',[],'Fernhollow','Lamps all round the edge and a dark green in the middle. Bring timber for the posts and herbs for the wicks.',[ob('gather','herb',2,'Herbs for wicks'),ob('deliver','wood',4,'Wood for the posts')],pay(45,70,{healthPotion:1})),
 npcJob('fern_table','A Long Table','quest','hew','hew',['fern_lamps'],'Fernhollow','A supper wants a table, and a table wants a full pot. Boards for the one, game for the other.',[ob('hunt','any',2,'Animals hunted'),ob('deliver','wood',5,'Wood for the boards')],pay(70,90,{hunterDraught:1})),
 npcJob('fern_flags','Blue, I Think','quest','maren','maren',['fern_lamps'],'Whispering Woods','The green needs colour. I dye with what grows in the Woods, so bring me a good armful.',[ob('gather','herb',4,'Woods herbs',{zone:'woods'}),ob('deliver','herb',4,'Herbs for dye')],pay(60,90,{windTonic:1})),
 npcJob('fern_supper','The Lantern Supper','quest','orla','orla',['fern_table','fern_flags'],'Fernhollow','The valley used to sing at sunset, so nobody sat alone. Make the East meadow safe and cook for the table, and we will do it again.',[ob('clear','East meadow camp',1,'East meadow cleared'),ob('cook','any',2,'Meals cooked at a camp')],pay(150,220,{healthPotion:2,windTonic:1}))];
const QUEST_BY=Object.fromEntries(QUEST_CONFIG.map(q=>[q.id,q])),CHAPTERS=QUEST_CONFIG.filter(q=>/^ch\d$/.test(q.id));
const GIVER_NAME={board:'the noticeboard',bram:'Bram',wren:'Wren',iolen:'Iolen',pim:'Pim',tansy:'Tansy',odo:'Odo',dunn:'Dunn',hew:'Hew',maren:'Maren',orla:'Orla'};
const quests={active:{},done:new Set(),cool:{},pinned:null,finished:0,rev:0};
const chapterCount=()=>CHAPTERS.reduce((n,q)=>n+(quests.done.has(q.id)?1:0),0);
const needsLeft=q=>q.needs.filter(id=>!quests.done.has(id));
const have_=(q,i)=>{const o=q.objectives[i];return o.type==='deliver'?Math.min(o.count,resources[o.target]):quests.active[q.id]?quests.active[q.id][i]:0;};
const filled=q=>q.objectives.every((o,i)=>have_(q,i)>=o.count);
function statusOf(id){const q=QUEST_BY[id];if(!q)return null;if(quests.active[id])return filled(q)?'ready':'active';
 if(quests.cool[id]>0)return 'cooling';if(quests.done.has(id)&&q.kind==='quest')return 'done';return needsLeft(q).length?'locked':'available';}
function coolText(q){const left=quests.cool[q.id];return q.refresh.mode==='rests'?'Returns after '+left+(left===1?' more rest':' more rests'):'Returns in '+Math.floor(left/60)+':'+String(Math.ceil(left)%60).padStart(2,'0');}
const refreshText=r=>r.mode==='rests'?'Repeats after '+r.count+' rests':'Repeats every '+Math.round(r.count/60)+' min';
function rewardText(r){const parts=[r.gold+' Gold',r.xp+' XP'];for(const k in r.items)parts.push(r.items[k]+' × '+ITEMS[k].name);if(r.gear){const item=ARMOUR[r.gear[1]];parts.push(owned[r.gear[0]].has(r.gear[1])?Math.round(item.price/2)+' bonus Gold':item.name);}return parts.join(', ');}
const inRuins=p=>hyp(p.x-RUINS.x,p.z-RUINS.z)<RUINS.r+13,inWoods=p=>p.x>WOODS.x0-3&&p.x<WOODS.x1+3&&p.z>WOODS.z0-3&&p.z<WOODS.z1+3;
const ZONE_TEST={ruins:inRuins,woods:inWoods};
// the one place objective counts ever change
function progress(type,target,n=1,at){let moved=false,finished=null;
 for(const id in quests.active){const q=QUEST_BY[id],counts=quests.active[id],was=filled(q);
  for(let i=0;i<q.objectives.length;i++){const o=q.objectives[i];if(o.type!==type||(o.target!=='any'&&o.target!==target)||counts[i]>=o.count)continue;
   if(o.zone&&!(at&&ZONE_TEST[o.zone](at)))continue;counts[i]=Math.min(o.count,counts[i]+n);moved=true;}
  if(!was&&filled(q))finished=q;}
 if(!moved)return false;quests.rev++;
 if(finished){sfx('questReady');notice(finished.title+': return to '+GIVER_NAME[finished.turnIn]+'.');}else sfx('questTick');
 saveGame();return true;}
function acceptQuest(id){if(over||statusOf(id)!=='available')return false;const q=QUEST_BY[id];did('board');quests.active[id]=q.objectives.map(()=>0);quests.rev++;
 if(!quests.pinned||!quests.active[quests.pinned])quests.pinned=id;sfx('quest');
 // deeds that already stand are credited at once
 q.objectives.forEach((o,i)=>{if(o.type==='clear'&&o.target!=='any'){const c=campAt(o.target);if(c&&!c.members.some(f=>f.on&&!f.dead))quests.active[id][i]=o.count;}else if(o.type==='boss'&&q.id==='ch8'&&hero_.kills>0)quests.active[id][i]=o.count;});
 saveGame();return true;}
let turnInError='';
function turnInQuest(id){turnInError='';if(over||statusOf(id)!=='ready')return false;const q=QUEST_BY[id],r=q.rewards;
 // work out the whole exchange first, so a full pack can never swallow a reward
 const after={};for(const o of q.objectives)if(o.type==='deliver')after[o.target]=(after[o.target]??resources[o.target])-o.count;
 for(const k in r.items){const total=(after[k]??resources[k])+r.items[k];if(total>9999){turnInError='Your pack cannot hold more '+ITEMS[k].name+'. Make space, then turn in.';return false;}after[k]=total;}
 for(const k in after)resources[k]=after[k];addGold(r.gold);
 const text=rewardText(r);if(r.gear){const [kind,gear]=r.gear;if(owned[kind].has(gear))addGold(Math.round(ARMOUR[gear].price/2));else owned[kind].add(gear);}
 delete quests.active[id];if(q.kind==='quest')quests.done.add(id);else quests.cool[id]=q.refresh.count;quests.finished++;quests.rev++;feast.announce(id);
 if(quests.pinned===id)quests.pinned=Object.keys(quests.active)[0]||null;sfx('questDone');grantXp(r.xp);saveGame();return text;}
function pinQuest(id){if(!quests.active[id])return false;quests.pinned=quests.pinned===id?null:id;quests.rev++;saveGame();return true;}
function refreshed(id){delete quests.cool[id];quests.rev++;sfx('questFresh');notice(QUEST_BY[id].title+' is available again.');autosave('bounty');}
function restPassed(){for(const id in quests.cool)if(QUEST_BY[id].refresh.mode==='rests'&&--quests.cool[id]<=0)refreshed(id);}
function coolTick(dt){for(const id in quests.cool)if(QUEST_BY[id].refresh.mode==='seconds'&&(quests.cool[id]-=dt)<=0)refreshed(id);}

// ---- save shape: plain JSON, unknown ids dropped, counts clamped
function questData(){const active={};for(const id in quests.active)active[id]=[...quests.active[id]];const cool={};for(const id in quests.cool)cool[id]=Math.ceil(quests.cool[id]);
 return {active,done:[...quests.done],cool,pinned:quests.pinned,finished:quests.finished};}
const OLD_BOUNTIES=['b_sweep','b_larder','b_shell','b_thorn','b_grudge'];
function questClean(raw){const o=objOf(raw),out={active:{},done:[],cool:{},pinned:null,finished:0};
 // a save from before quests were data: one noticeboard task at a time
 if('stage' in o||'status' in o){const stage=whole(o.stage,8),bounty=whole(o.bounty,99999);for(let i=0;i<stage;i++)out.done.push('ch'+(i+1));out.finished=stage+bounty;
  if(o.status==='active'||o.status==='claim'){const q=QUEST_BY[stage<8?'ch'+(stage+1):OLD_BOUNTIES[bounty%5]],c=listOf(o.counts);out.active[q.id]=q.objectives.map((g,i)=>o.status==='claim'?g.count:whole(c[i],g.count));out.pinned=q.id;}return out;}
 for(const id of listOf(o.done))if(typeof id==='string'&&has(QUEST_BY,id)&&QUEST_BY[id].kind==='quest'&&!out.done.includes(id))out.done.push(id);
 for(const [id,c] of Object.entries(objOf(o.active))){if(!has(QUEST_BY,id)||out.done.includes(id)||!Array.isArray(c))continue;out.active[id]=QUEST_BY[id].objectives.map((g,i)=>whole(c[i],g.count));}
 for(const [id,v] of Object.entries(objOf(o.cool))){const q=has(QUEST_BY,id)?QUEST_BY[id]:null;if(!q||q.kind!=='bounty'||out.active[id])continue;const left=whole(v,q.refresh.count);if(left>0)out.cool[id]=left;}
 out.pinned=typeof o.pinned==='string'&&has(out.active,o.pinned)?o.pinned:Object.keys(out.active)[0]||null;out.finished=whole(o.finished,999999);return out;}
function loadQuests(d){const o=questClean(d);quests.active=o.active;quests.done=new Set(o.done);quests.cool=o.cool;quests.pinned=o.pinned;quests.finished=o.finished;quests.rev++;}

// ---- where things are
const residentBy=id=>RESIDENTS.find(v=>v.name.toLowerCase()===id);
const giverPos=id=>id==='board'?BOARD:residentBy(id).p.root.position;
// until the first task is turned in, the game points the way (only while tips are on)
const newcomer=()=>tipsOn&&!quests.done.size&&!quests.finished,firstSteps=()=>newcomer()&&!Object.keys(quests.active).length;
function objectiveSpot(){const id=quests.pinned,q=id&&QUEST_BY[id];if(!q||!quests.active[id])return firstSteps()?BOARD:null;if(filled(q))return giverPos(q.turnIn);
 const o=q.objectives.find((g,i)=>have_(q,i)<g.count);
 if(o.type==='gather')return o.zone==='woods'?nearestOf(RESOURCES,n=>n.type===o.target&&n.away<=0&&inWoods(n)?n:null):nodeAt(o.target);
 if(o.type==='hunt'||(o.type==='deliver'&&o.target==='hide'))return beastAt();
 if(o.type==='fish')return lakeSpot;if(o.type==='deliver'&&(o.target==='herb'||o.target==='wood'))return nodeAt(o.target);
 if(o.type==='cook'||o.type==='rest'||o.type==='deliver')return nearestOf(campsites,c=>c);
 if(o.type==='clear')return o.target==='any'?liveCamp():campAt(o.target);if(o.type==='boss')return ARENA;
 if(o.type==='buy')return giverPos('wren');
 if(o.type==='defeat')return o.zone==='ruins'?RUINS:kindAt(o.target);return null;}

// ---- the panel: noticeboard, journal and townsfolk share it
const questUI=$('questUI'),questMsg=$('questMsg'),questList=$('questBody');
const view={mode:'journal',who:null};
const GREET={bram:['Steel is warm. What do you need?','Mind the sparks.','Off the anvil for now, but I can still help.'],wren:['Morning! The racks are hungry.','Dusk is the best time to draw from the fountain.','Quiet voices. The herbs are sleeping.'],
 iolen:['The pages stir when you pass.','The light turns gold, and so do my notes.','The mill keeps turning. So must we.'],pim:['All clear on my side.','Gates are fine. Mostly.','I am awake. Completely awake.'],
 tansy:['Fresh today!','Last of the peaches.','Come by in the morning.'],odo:['Quiet. They are biting.','A fair basket today.','The lake will keep till morning.'],dunn:['I trim before noon.','Time to light up.','All lit. Mostly.'],
 hew:['First loaf is yours.','The oven is still hot.','Bread rises while we sleep.'],maren:['A dry day. Good.','This light ruins my blues.','I dye by candle now.'],orla:['Sit a while.','This is the hour for stories.','Once, long ago...']};
const el_=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
function entry(q,status,at){const box=el_('div','','q'+(status==='ready'?' ready':'')),head=el_('b',q.title);
 if(q.kind==='bounty')head.appendChild(el_('em','Bounty','tag'));if(quests.pinned===q.id)head.appendChild(el_('em','Pinned','tag'));box.appendChild(head);
 const where=view.mode==='npc'?q.zone:q.zone+' · '+(status==='ready'||status==='active'?'Turn in: '+GIVER_NAME[q.turnIn]:'From '+GIVER_NAME[q.giver]);box.appendChild(el_('small',where));
 if(status!=='done'){box.appendChild(el_('p',q.text));
  q.objectives.forEach((o,i)=>{const row=el_('div','','item');row.append(el_('span',o.label),el_('em',(status==='available'||status==='locked'||status==='cooling'?0:have_(q,i))+' / '+o.count));box.appendChild(row);});
  box.appendChild(el_('small','Reward: '+rewardText(q.rewards)+(q.refresh?' · '+refreshText(q.refresh):'')));}
 if(status==='locked')box.appendChild(el_('small','Needs: '+needsLeft(q).map(id=>QUEST_BY[id].title).join(', '),'warn'));
 if(status==='cooling')box.appendChild(el_('small',coolText(q),'warn'));
 const foot=el_('div','','acts_');const act=(key,label,fn,off)=>{const b=button(foot,key+':'+q.id,label,fn,off);return b;};
 if(status==='available'&&q.giver===at)act('accept','Accept',()=>{if(acceptQuest(q.id)){questMsg.textContent=statusOf(q.id)==='ready'?'Already done. Turn it in.':'Accepted.';renderQuests();}});
 if(status==='ready'&&q.turnIn===at)act('turnin','Turn In',()=>{const got=turnInQuest(q.id);questMsg.textContent=got?'Received: '+got+'.':turnInError;renderQuests();});
 if(status==='ready'||status==='active')act('pin',quests.pinned===q.id?'Unpin':'Pin',()=>{pinQuest(q.id);renderQuests();});
 if(foot.childNodes.length)box.appendChild(foot);return box;}
const GROUPS=[['ready','Ready to turn in'],['active','In progress'],['available','Available'],['cooling','Refreshing'],['locked','Locked'],['done','Completed']];
function renderQuests(){const focus=document.activeElement&&document.activeElement.dataset.key,top=questList.scrollTop,mode=view.mode,who=view.who,at=mode==='board'?'board':mode==='npc'?who.name.toLowerCase():null;
 $('questTitle').textContent=mode==='board'?'Oakhaven Noticeboard':mode==='npc'?who.name:'Quests and Bounties';
 $('questChain').textContent=mode==='npc'?who.role+' · '+who.routine:chapterCount()+' of '+CHAPTERS.length+' story chapters · '+quests.finished+' tasks finished';
 $('questText').textContent=mode==='npc'?view.line:mode==='board'?'Story and bounties are posted here.':'Accept tasks at the board or from townsfolk. Pin one to follow it.';
 $('questShop').hidden=!(mode==='npc'&&who.shopkeeper);questList.textContent='';
 const mine=QUEST_CONFIG.filter(q=>mode==='journal'||q.giver===at||q.turnIn===at);let shown=0;
 for(const [key,label] of GROUPS){
  // townsfolk and the board list only what is theirs to hand out or take back right now
  const list=mine.filter(q=>{const s=statusOf(q.id);if(s!==key)return false;if(mode!=='journal'&&s!=='ready'&&q.giver!==at)return s==='active';return !(mode==='npc'&&(s==='locked'||s==='done'));});
  if(!list.length)continue;questList.appendChild(el_('h3',label));for(const q of list){questList.appendChild(entry(q,key,at));shown++;}}
 if(!shown)questList.appendChild(el_('p',mode==='npc'?'Nothing to ask of you just now.':'No tasks yet.'));
 questList.scrollTop=top;
 if(focus){const b=questUI.querySelector('[data-key="'+focus+'"]:not(:disabled)')||$('questClose');b.focus({preventScroll:true});}}
function openQuests(mode,who){if(over||talking)return false;if(mode==='journal')did('journal');if(menu)closeMenu();closeWheel();
 openMenu('quest',()=>{view.mode=mode;view.who=who||null;questMsg.textContent='';questList.scrollTop=0;
  if(who){const away=who.shopkeeper&&who.round[0]&&!SPOT_HOME[who.name].includes(who.spotIds&&who.spotIds[0]);
   view.line=(GREET[who.name.toLowerCase()]||['Hello.','Evening.','Late, is it not?'])[tod.index]+(away?' (The shop stays open to you.)':'');}});return true;}
const SPOT_HOME={Bram:['forge.anvil','forge.front'],Wren:['herb.stall','herb.side'],Iolen:['fountain.north','board.side']};
const openBoard=()=>openQuests('board'),toggleJournal=()=>{if(menu==='quest'&&view.mode==='journal')closeMenu();else{closeTalk();openQuests('journal');}};
// a townsperson with something to hand out, take back or talk over opens the panel; otherwise the usual chat or shop
const hasBusiness=name=>{const id=name.toLowerCase();return QUEST_CONFIG.some(q=>{const s=statusOf(q.id);return (q.giver===id&&(s==='available'||s==='active'||s==='ready'||s==='cooling'))||(q.turnIn===id&&(s==='ready'||s==='active'));});};
$('questClose').addEventListener('click',closeMenu);
$('questShop').addEventListener('click',()=>{const who=view.who;closeMenu();openShop(who);});
$('bQuests').addEventListener('click',()=>openQuests('journal'));

// ---- markers over givers: one pooled mesh each, never batched, never casting
const MARK_GEO={new:new THREE.OctahedronGeometry(.16).scale(1,1.5,1),ready:new THREE.TorusGeometry(.17,.05,8,20),busy:new THREE.SphereGeometry(.08,8,6)};
const markMat=color=>noLine(new THREE.MeshBasicMaterial({color,transparent:true,opacity:.95,depthWrite:false,fog:false}));
const MARK_MAT={new:markMat(0xffd257),ready:markMat(0x8ff6e6),busy:markMat(0xc9c2e8)};
const markers=['board','bram','wren','iolen','pim','tansy','odo','dunn','hew','maren','orla'].map(id=>{const m=new THREE.Mesh(MARK_GEO.new,MARK_MAT.new);m.visible=false;m.renderOrder=6;scene.add(m);return {id,m,state:null,at:null};});
let markT=0;
function markState(id){let busy=false,fresh=false;for(let i=0;i<QUEST_CONFIG.length;i++){const q=QUEST_CONFIG[i];if(q.giver!==id&&q.turnIn!==id)continue;const s=statusOf(q.id);
  if(s==='ready'&&q.turnIn===id)return 'ready';if(s==='available'&&q.giver===id)fresh=true;else if(s==='active'&&q.turnIn===id)busy=true;}
 return fresh?'new':busy?'busy':null;}
function updateMarkers(raw){if((markT-=raw)<=0){markT=.25;for(let i=0;i<markers.length;i++){const k=markers[i];k.state=markState(k.id);k.at=giverPos(k.id);if(k.state){k.m.geometry=MARK_GEO[k.state];k.m.material=MARK_MAT[k.state];}}}
 const h=hero.root.position,calm=comfort==='full'?1:comfort==='reduced'?.4:0;
 for(let i=0;i<markers.length;i++){const k=markers[i],m=k.m,p=k.at;m.visible=!!k.state&&!over&&hyp(p.x-h.x,p.z-h.z)<42;if(!m.visible)continue;
  m.position.set(p.x,(k.id==='board'?2.9:3.4)+Math.sin(clock*2+i)*.06*calm,p.z);m.rotation.y=k.state==='ready'?cam.yaw:clock*1.2;m.scale.setScalar(1+Math.sin(clock*2.4+i)*.07*calm);}}
// where the familiar may glance when nothing else has its attention
function questGlance(h){const id=quests.pinned,q=id&&quests.active[id]&&QUEST_BY[id];if(!q)return null;const p=giverPos(filled(q)?q.turnIn:q.giver);return hyp(p.x-h.x,p.z-h.z)<12?p:null;}

// ================= DAILY ROUTINES =================
// Spots are described relative to the landmark they belong to, so moving a prop moves everyone who uses it.
const AT=(mark,dx,dz,act,secs,faceX,faceZ)=>({mark,dx,dz,act,secs,face:[faceX??0,faceZ??0]});
const SPOTS={
 'forge.anvil':AT('forge',2.8,2.2,'hammer',14,2,.6),'forge.front':AT('forge',.6,2.6,'idle',6),
 'herb.stall':AT('herbStall',-1.8,1.6,'stir',14),'herb.side':AT('herbStall',-2.3,-1.4,'garden',8),
 'market.stall':AT('market',-1.8,-.9,'carry',9),'market.front':AT('market',-2.9,1.2,'chat',7,-4,2),
 'fountain.west':AT('fountain',-3.3,.2,'idle',6),'fountain.south':AT('fountain',.4,3.3,'stir',9),'fountain.east':AT('fountain',3.3,-.6,'sweep',9),'fountain.north':AT('fountain',-.6,-3.3,'read',14),
 'board.side':AT('board',-1.9,1.5,'read',16),'mill.foot':AT('mill',-3.4,2.6,'idle',9),
 'gate.north':AT('haven',0,-16.5,'idle',5,0,-22),'gate.east':AT('haven',14.5,-1,'idle',5,20,-1),'gate.west':AT('haven',-13.5,-3,'idle',5,-20,-4),
 'hearth.nw':AT('cottageNW',3.3,1.2,'idle',40,6,2),'hearth.ne':AT('cottageNE',-3.3,1.2,'idle',30,-6,2),'hearth.sw':AT('cottageSW',3.2,-1.6,'idle',30,6,-3),'hearth.se':AT('cottageSE',-3.2,-1.4,'idle',30,-6,-3),
 'dock.end':AT('dockEnd',1.4,0,'idle',14,-6,0),'dock.mid':AT('dockEnd',7,0,'stir',8,7,-3),'dock.foot':AT('dockFoot',1.3,0,'idle',8,-3,0)};
const MARKS={forge:LANDMARK.forge,herbStall:LANDMARK.herbStall,market:LANDMARK.market,fountain:LANDMARK.fountain,board:BOARD,mill:LANDMARK.mill,haven:SAFE,
 cottageNW:LANDMARK.cottages[0],cottageNE:LANDMARK.cottages[1],cottageSW:LANDMARK.cottages[2],cottageSE:LANDMARK.cottages[3],dockEnd:{x:DOCK.x0,z:DOCK.z},dockFoot:{x:DOCK.x1,z:DOCK.z}};
// packages are weighed from the last to the first: the latest one that fits the hour and has a free spot wins
const M=[0],D=[1],N=[2],ANY=[0,1,2];
const pack=(when,label,...spots)=>({when,label,spots});
const SCHEDULES={
 Bram:[pack(ANY,'At the forge','forge.anvil'),pack(D,'Cooling the tools','forge.front','fountain.west','forge.anvil'),pack(N,'Resting by his hearth','hearth.nw')],
 Wren:[pack(ANY,'Tending her stall','herb.stall'),pack(D,'Drawing from the fountain','fountain.south','herb.side','herb.stall'),pack(N,'Home for the night','hearth.se')],
 Iolen:[pack(ANY,'Reading by the fountain','fountain.north'),pack(D,'Studying the noticeboard','board.side'),pack(N,'Watching the mill turn','mill.foot')],
 Pim:[pack(ANY,'On patrol','gate.north','gate.east','gate.west'),pack(D,'Evening rounds','gate.west','fountain.east','gate.north'),pack(N,'Standing the night watch','gate.north','gate.east')],
 Tansy:[pack(ANY,'Minding the market','market.stall','market.front'),pack(D,'Closing up','market.front','fountain.east','market.stall'),pack(N,'Home for the night','hearth.ne')],
 Odo:[pack(ANY,'Fishing off the dock','dock.end','dock.mid','dock.foot'),pack(D,'Selling the catch','market.front','mill.foot'),pack(N,'Resting by his door','hearth.sw')]};
const spotCache={},claimed=new Set(),SCHEDULED=[];
function spotAt(id){let s=spotCache[id];if(!s){const d=SPOTS[id],m=MARKS[d.mark],p=[m.x+d.dx,m.z+d.dz];
  // a spot that lands inside a prop slides to the nearest open ground
  if(!walkable(p[0],p[1])||blockedAt(p[0],p[1],.36))freeSpot(p);
  s=spotCache[id]=[p[0],p[1],d.act,d.secs,m.x+d.face[0],m.z+d.face[1]];}return s;}
const usable=id=>!claimed.has(id)&&walkable(spotAt(id)[0],spotAt(id)[1]);
function choosePackage(list,time){for(let i=list.length-1;i>=0;i--){const p=list[i];if(!p.when.includes(time))continue;const spots=p.spots.filter(usable);if(spots.length)return {label:p.label,spots};}
 // everything taken: any free spot at all, and failing that stay where you are
 for(const p of list){const spots=p.spots.filter(usable);if(spots.length)return {label:p.label,spots};}return null;}
// the pier is only reachable from its landward end, so any trip on or off it goes through that point
function townRoute(fx,fz,tx,tz){const a=onDock(fx,fz),b=onDock(tx,tz);if(a&&b)return [[tx,tz]];const gx=DOCK.x1+1.3,gz=DOCK.z;
 if(b)return [...route(fx,fz,gx,gz),[tx,tz]];if(a)return [[gx,gz],...route(gx,gz,tx,tz)];return route(fx,fz,tx,tz);}
const DOCK_Y=.085,standHeight=(x,z)=>onDock(x,z)?DOCK_Y:0;
function applySchedules(snap){claimed.clear();let turn=0;gatherNeighbours(snap);
 for(const v of SCHEDULED){const choice=choosePackage(SCHEDULES[v.name],tod.index),q=v.p.root.position;
  if(!choice){v.round=[[q.x,q.z,'idle',20]];v.routine='Taking a breather';}
  else{for(const id of choice.spots)claimed.add(id);v.round=choice.spots.map(id=>spotAt(id).slice());v.routine=choice.label;v.spotIds=choice.spots;}
  v.goal=0;v.leg=-1;v.path=null;v.stuck=v.took=0;v.retried=false;v.pause=0;v.saying=0;
  if(snap){const s=v.round[0];q.set(s[0],standHeight(s[0],s[1]),s[1]);v.state='act';v.left=s[3];v.p.fresh=true;v.g.rotation.y=s.length>4?Math.atan2(s[4]-s[0],s[5]-s[1]):v.g.rotation.y;syncStall(v);}
  else{v.state='walk';v.pause=.4+turn++*.9+Math.random();}}}
// shopkeepers carry their shop with them
function syncStall(v){if(v.shopkeeper){v.x=v.p.root.position.x;v.z=v.p.root.position.z;}}
for(const s of SPECIALISTS){s.shopkeeper=true;s.pace=1.2;s.says=[''];s.say=1e9;SCHEDULED.push(s);}
for(const v of VILLAGERS)if(!v.local){v.scheduled=true;SCHEDULED.push(v);}
// the last two numbers are where to step in from, behind the bench, so nobody walks along a row of sitters
const SEAT=(x,z)=>[x,z,'sit',40,x,55.6,x,z<55.6?z-.8:z+.8];
const SUPPER={Orla:[[47.4,55.6,'chat',20,50.4,55.6]],Maren:[SEAT(49.2,54.65)],Hew:[SEAT(50.4,54.65)],Sela:[SEAT(51.6,54.65)],
 Cob:[SEAT(49.2,56.55)],Lissa:[SEAT(50.4,56.55)],Dunn:[SEAT(51.6,56.55)],
 Nib:[[53.6,54.6,'wave',3,50.4,55.6],[50.4,58.2,'idle',2,50.4,55.6],[47.6,53.6,'idle',2,50.4,55.6]]};
for(const v of NEIGHBOURS){v.usual=v.round;v.routine='Fernhollow';}
function gatherNeighbours(snap){const evening=quests.done.has('fern_supper')&&tod.index>0;let turn=0;
 for(const v of NEIGHBOURS){const round=evening?SUPPER[v.name]:v.usual;v.routine=evening?'At the supper':'Fernhollow';
  if(v.round===round)continue;v.round=round;v.goal=0;v.leg=-1;v.path=null;v.stuck=v.took=0;v.retried=false;
  if(snap){const s=round[0],q=v.p.root.position;q.set(s[0],0,s[1]);v.state='act';v.left=s[3];v.pause=0;v.p.fresh=true;if(s.length>4)v.p.root.rotation.y=Math.atan2(s[4]-s[0],s[5]-s[1]);}
  else{v.state='walk';v.pause=.4+turn++*.7+Math.random();}}}
routinesOn=true;applySchedules(true);

// ================= DIALOGUE THAT FOLLOWS THE STORY =================
const HINTS=['Read the board by the path. The west meadow needs a keeper.','Branches by the trees, herbs by the fallen logs. The board is asking.','Supper wants game and a fire. Press C once you carry 3 Wood.','The golden ones sit dead centre of the reel. Silverpond is west.','Pitch a camp away from the village and rest a while.','Shells crack to heavy weapons, spells, or a strike from behind. Blossoms hate being interrupted.','Clear the north road first. The Elder Brute hears everything from there.','The Elder Brute is stirring in the courtyard. Carry potions, and dash through its shockwaves.'];
const ELDER_LINES=['The roots in the north grow restless. Begin with small deeds.','Every task you finish, the Brute feels. Keep on.','You gather strength well. The courtyard will ask all of it.','Silver water, golden scales. Patience will serve you against the Elder.','Rest is a weapon too. Remember that in the ruins.','Its children have learned new tricks: hard shells and sharp petals.','Only the road stands between you and the crown of thorns.','It is time. When it roars, stand back. When it pants, strike.'];
function npcHint(name){const stage=chapterCount();if(hero_.kills>0&&stage>=CHAPTERS.length-1)return name==='Iolen'?'The Brute fell by your lantern. It will rise again, smaller in our fears.':'Is it true? The Elder Brute, gone! The board still has work for you.';
 const i=Math.min(stage,HINTS.length-1);return name==='Iolen'?ELDER_LINES[i]:HINTS[i];}

// ================= PASS FIVE: TRACKER, BOSS BAR AND FRAME UPDATE =================
const lvText=$('lvText'),xpFill=$('xpFill'),trackEl=$('tracker'),trackName=$('trackName'),trackGoal=$('trackGoal'),bossUI=$('bossUI'),bossFill=$('bossFill'),bossPhaseEl=$('bossPhase');
function drawObjective(dot){dot(ally.g.position.x,ally.g.position.z,4,'#63e0f0',true);const t=objectiveSpot();if(t){dot(t.x,t.z,8,'#fff2a0',true);dot(t.x,t.z,3,'#2b2448',true);}
 for(const f of foes)if(f.on&&!f.dead&&f.kind&&f.g.visible&&hyp(f.g.position.x-hero.root.position.x,f.g.position.z-hero.root.position.z)<24)dot(f.g.position.x,f.g.position.z,3.5,f.kind==='shell'?'#c8ccd8':f.kind==='warden'?'#b98cff':'#ff7ac0');}
function updateFive(dt){
 if(!frozen()){updateEnemyBolts(dt);updateHazards(dt);}
 const lv='Lv '+hero_.level;if(lvText.textContent!==lv)lvText.textContent=lv;
 xpFill.style.width=(hero_.level>=MAX_LEVEL?100:hero_.xp/xpNeed(hero_.level)*100)+'%';
 updateTracker(dt);
 const show=boss.engaged&&boss.on&&!boss.dead&&!over&&!frozen();if(bossUI.hidden===show){bossUI.hidden=!show;document.body.classList.toggle('bossfight',show);}
 if(show){bossFill.style.width=boss.hp/boss.max*100+'%';const t=['Phase I','Phase II','Phase III'][boss.phase_-1]+(boss.invuln>0?' · shielded':boss.state==='exhaust'?' · exhausted':'');if(bossPhaseEl.textContent!==t)bossPhaseEl.textContent=t;}
}
let trackRev=-1,trackT=0;
function updateTracker(dt){if(!frozen())coolTick(dt);if((trackT-=dt)>0&&trackRev===quests.rev)return;trackT=.2;trackRev=quests.rev;
 const id=quests.pinned,q=id&&quests.active[id]?QUEST_BY[id]:null,on=(!!q||firstSteps())&&!over;if(trackEl.hidden===on)trackEl.hidden=!on;if(!on)return;
 const title=q?q.title:'Welcome to Oakhaven',goal=!q?'Read the noticeboard':filled(q)?'Turn in: '+GIVER_NAME[q.turnIn]:q.objectives.map((o,i)=>o.label+' '+have_(q,i)+'/'+o.count).join(' · ');
 if(trackName.textContent!==title)trackName.textContent=title;if(trackGoal.textContent!==goal)trackGoal.textContent=goal;}
// ================= TIPS, FIRST STEPS AND SETTINGS =================
// One short tip at a time, shown when it is useful and retired once the player has done the thing.
const foeNear=r=>{const h=hero.root.position;for(let i=0;i<foes.length;i++){const f=foes[i];if(live(f)&&!f.boss&&hyp(f.g.position.x-h.x,f.g.position.z-h.z)<r)return true;}return false;};
const nodeNear=r=>{const h=hero.root.position;for(let i=0;i<RESOURCES.length;i++){const n=RESOURCES[i];if(n.away<=0&&hyp(n.x-h.x,n.z-h.z)<r)return true;}return false;};
// earlier entries win: fighting first, then the basics, then everything else as it comes up
const TIPS=[
 {id:'potion',when:()=>resources.healthPotion>0&&hp<maxHp()*.55,keys:'Press R to drink a Health Potion.',touch:'Tap the bottle to drink a Health Potion.'},
 {id:'ward',when:()=>foes.some(f=>f.kind==='warden'&&f.ward&&live(f)&&flatDistance(f.g.position,hero.root.position)<18),keys:'A Bud Warden is shielding its friend. Strike the Warden. Spells hush it longest.',touch:'A Bud Warden is shielding its friend. Strike the Warden. Spells hush it longest.'},
 {id:'swipe',when:()=>foeNear(11),keys:'Space swipes. Three presses make a chain.',touch:'Tap Swipe. Three taps make a chain.'},
 {id:'dodge',when:()=>foeNear(9),keys:'Shift dodges. Use it as an enemy winds up.',touch:'Tap Dodge as an enemy winds up.'},
 {id:'spell',when:()=>!!spellSlots[0]&&foeNear(9),keys:()=>'Q casts '+SPELLS[spellSlots[0]].short+' when they crowd you.',touch:()=>'Tap '+SPELLS[spellSlots[0]].short+' when they crowd you.'},
 {id:'move',when:()=>true,keys:'Walk with WASD, or click the ground.',touch:'Tap the ground to walk, or drag to steer.'},
 {id:'board',when:firstSteps,keys:'Your first task is on the noticeboard. Follow the gold marker.',touch:'Your first task is on the noticeboard. Follow the gold marker.'},
 {id:'journal',when:()=>Object.keys(quests.active).length>0,keys:'J lists your quests.',touch:'Bag, then Quests, lists your tasks.'},
 {id:'fish',when:()=>canFish(),keys:'E casts. At the !, press again, then stop the marker in the middle.',touch:'Tap the prompt to cast. At the !, tap, then tap again with the marker in the middle.'},
 {id:'gather',when:()=>nodeNear(5),keys:'Press E beside branches or herbs to gather them.',touch:'Walk up to branches or herbs, then tap the prompt.'},
 {id:'camp',when:()=>resources.wood>=3&&!campsites.length&&!inSafe(hero.root.position.x,hero.root.position.z)&&!threatened(),keys:'You have wood for a camp. Press C.',touch:'You have wood for a camp. Tap Camp.'},
 {id:'rook',when:()=>hero_.xp>0||hero_.level>1,keys:'Rook takes orders. Hold T to choose one.',touch:'Tap Orders on Rook\u2019s card to direct him.'},
 {id:'lantern',when:()=>!!darkNear(hero.root.position,24),keys:'A dark lantern is close. Press E beside it to learn what it needs.',touch:'A dark lantern is close. Tap the prompt beside it to learn what it needs.'},
 {id:'pale',when:()=>!paleLit.size&&hero_.level>=2&&!threatened(),keys:'Old lanterns stand dark at the far edges of the map. Lighting one helps you mend.',touch:'Old lanterns stand dark at the far edges of the map. Lighting one helps you mend.'}];
const TIP_LIFE=16;
function updateTips(raw){const hush=!tipsOn||over||frozen()||!!fishing;
 if(!hush&&(tipTick-=raw)<=0){tipTick=.2;let next=null;for(const t of TIPS)if(!tipsSeen.has(t.id)&&t.when()){next=t;break;}
  if(next!==tipNow){tipNow=next;if(next){const s=next[document.body.classList.contains('touch')?'touch':'keys'];hintEl.textContent=typeof s==='function'?s():s;}}}
 // a tip that has been readable long enough is retired even if it was not followed
 if(!hush&&tipNow&&(tipAge[tipNow.id]=(tipAge[tipNow.id]||0)+raw)>TIP_LIFE){did(tipNow.id);tipNow=null;}
 const gone=hush||!tipNow||tipsSeen.has(tipNow.id);if(hintEl.classList.contains('gone')!==gone)hintEl.classList.toggle('gone',gone);}

// an arrow at the screen edge while the first task is out of view
const guideEl=$('guide');let guideTick=0,guideAt=null;
function updateGuide(raw){if((guideTick-=raw)<=0){guideTick=.25;guideAt=newcomer()?objectiveSpot():null;}
 const t=guideAt,h=hero.root.position;let show=!!t&&!over&&!frozen()&&hyp(t.x-h.x,t.z-h.z)>6;
 if(show){spot.set(t.x,1.5,t.z).project(camera);show=!(spot.z<1&&Math.abs(spot.x)<.8&&Math.abs(spot.y)<.7);}
 if(guideEl.hidden===show)guideEl.hidden=!show;if(!show)return;
 const dx=t.x-h.x,dz=t.z-h.z,a=Math.atan2(dx*Math.cos(cam.yaw)-dz*Math.sin(cam.yaw),-dx*Math.sin(cam.yaw)-dz*Math.cos(cam.yaw));
 guideEl.style.transform=`translate(${stage.clientWidth*(.5+.34*Math.sin(a))}px,${stage.clientHeight*(.42-.18*Math.cos(a))}px) translate(-50%,-50%) rotate(${a}rad)`;}

const SLIDERS={master:$('volMaster'),effects:$('volEffects'),ambience:$('volAmbience')};
function renderSettings(){for(const k in SLIDERS){const el=SLIDERS[k],v=Math.round(vol[k]*100);el.value=String(v);el.nextElementSibling.textContent=v+'%';}
 $('dayClock').textContent='Day clock: '+(clockOn?'Running':'Held');$('dayClock').setAttribute('aria-pressed',String(clockOn));
 $('tips').textContent='Tips: '+(tipsOn?'On':'Off');$('tips').setAttribute('aria-pressed',String(tipsOn));}
function openSettings(){if(over||talking)return false;if(menu==='settings'){closeMenu();return true;}closeWheel();if(menu)closeMenu();openMenu('settings');return true;}
function setTips(on){tipsOn=!!on;tipNow=null;guideTick=0;quests.rev++;storeTips();renderSettings();}
function resetTips(on=tipsOn){tipsSeen.clear();walked=0;for(const k in tipAge)delete tipAge[k];setTips(on);}
for(const k in SLIDERS){const el=SLIDERS[k];el.addEventListener('input',()=>{setVolume(k,el.value/100);el.nextElementSibling.textContent=el.value+'%';});
 // a sample, so the new level can be heard
 el.addEventListener('change',()=>sfx('trade'));}
$('bSettings').addEventListener('click',e=>{openSettings();if(e.detail&&!menu)e.currentTarget.blur();});
$('bagSettings').addEventListener('click',openSettings);
$('setClose').addEventListener('click',closeMenu);$('setSaves').addEventListener('click',openSaves);
function setClock(on){clockOn=!!on;try{localStorage.setItem(CLOCK_KEY,clockOn?'1':'0');}catch{}renderSettings();}
$('dayClock').addEventListener('click',()=>setClock(!clockOn));
$('tips').addEventListener('click',()=>setTips(!tipsOn));
$('tipsAgain').addEventListener('click',()=>{resetTips(true);closeMenu();});

const mendRate=()=>+(MEND*paleLit.size*100).toFixed(1)+'%';
function characterSheet(){const W=WEAPONS[equipped.weapon],el=document.createElement('div');el.id='sheetStats';
 const rows=[['Level',hero_.level+(hero_.level>=MAX_LEVEL?' (max)':' · '+hero_.xp+' / '+xpNeed(hero_.level)+' XP')],['Max HP',maxHp()],['Attack','×'+(W.dmg*attackPower()).toFixed(2)],['Damage blocked',Math.round((1-takenShare())*100)+'%'],['Spell power','×'+spellPower().toFixed(2)],['Crit',Math.round(critChance(W.crit)*100)+'%'],['Weapon',W.name],['Armour',ARMOUR[equipped.armour].name],['Pale lanterns',paleLit.size+' of '+PALE.length]];
 if(paleLit.size)rows.push(['Mending',mendRate()+' a second']);
 for(const [k,v] of rows){const a=document.createElement('span'),b=document.createElement('b');a.textContent=k;b.textContent=v;el.append(a,b);}return el;}

// ================= COMPANIONS: SHOULDER FAMILIAR =================
const famTo=new THREE.Vector3(),famSeek=new THREE.Vector3();
const familiar=(()=>{const root=new THREE.Group(),body=new THREE.Group();root.add(body);scene.add(root);
 const fur=surfaced('hair',inked(toon(0x6fe3d2),.0016)),pale=toon(0xf2fffb,false),dark=noLine(new THREE.MeshBasicMaterial({color:0x1d2450}));
 fur.emissive.setHex(0x1b8f86);
 mesh(new THREE.SphereGeometry(.19,16,12),fur,0,0,0,body).scale.set(1,.82,1);
 const core=mesh(new THREE.SphereGeometry(.085,10,8),noLine(new THREE.MeshBasicMaterial({color:0xfff6b8})),0,-.035,.125,body);
 for(const s of [-1,1]){mesh(new THREE.SphereGeometry(.03,8,6),dark,s*.072,.04,.165,body).scale.y=1.35;
  const ear=mesh(new THREE.ConeGeometry(.055,.17,4),fur,s*.11,.17,-.01,body);ear.rotation.z=-s*.55;}
 mesh(new THREE.SphereGeometry(.09,8,6),pale,0,-.1,.04,body).scale.set(1.2,.5,1.1);
 const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:softTex,color:0x9ffff0,transparent:true,opacity:.35,depthWrite:false,blending:THREE.AdditiveBlending}));
 halo.material.userData.outlineParameters={visible:false};halo.scale.setScalar(.85);root.add(halo);
 // the tail: four tapered diamonds on nested joints, stepping up and back in a zig-zag
 const tail=[],diamond=new THREE.OctahedronGeometry(.5,0),bolt=inked(toon(0xffe27a),.0014);bolt.emissive.setHex(0x8a6200);
 let link=pivot(body,0,.02,-.14);
 for(let i=0;i<4;i++){const joint=i?pivot(link,0,0,-.17):link,w=.15-i*.024;mesh(diamond,bolt,0,0,-.09,joint).scale.set(w,w*.55,.25);tail.push(joint);link=joint;}
 // a tiny night light, left out on touch devices to spare the shader
 let light=null;if(!matchMedia('(pointer:coarse)').matches){light=new THREE.PointLight(0x9ffff0,0,3.2,1.6);root.add(light);}
 root.position.set(SPAWN.x+.6,1.8,SPAWN.z+.5);
 return {root,body,core,halo,tail,light,fur,dim:0,flat:0,prev:new THREE.Vector3().copy(root.position),look:null,lookT:0,chimeAt:-9,zoneAt:-9,zone:'Oakhaven',chimes:0};})();
// short notes through master; each node disconnects itself when it ends
function chime(kind){if(!ac||muted||ac.state!=='running')return false;
 const at=kind==='zone'?'zoneAt':'chimeAt';if(clock-familiar[at]<(kind==='zone'?8:.3))return false;familiar[at]=clock;familiar.chimes++;
 const notes=kind==='zone'?[1319,1760,2093]:kind==='down'?[660,440]:[1568,2349];
 notes.forEach((f,i)=>blip(sfxBus,'sine',f,f,.3,.07,i*.085));return true;}
function familiarCue(h){let best=null,d=10;
 for(let i=0;i<foes.length;i++){const f=foes[i];if(!live(f)||f.state==='idle'&&!f.boss||f.boss&&!f.engaged)continue;const e=flatDistance(f.g.position,h);if(e<d){d=e;best=f.g.position;}}
 if(best){familiarThreat=true;return best;}familiarThreat=false;d=6;let node=null;
 for(let i=0;i<RESOURCES.length;i++){const n=RESOURCES[i];if(n.away>0)continue;const e=hyp(n.x-h.x,n.z-h.z);if(e<d){d=e;node=n;}}
 for(let i=0;i<loot.length;i++){const n=loot[i];if(!n.on||n.type!=='herb')continue;const e=flatDistance(n.g.position,h);if(e<d){d=e;node=n.g.position;}}
 return node||darkNear(h,32)||questGlance(h);}
let familiarThreat=false;
function updateFamiliar(dt){if(!(dt>0))return;const F=familiar,h=hero.root.position,a=hero.root.rotation.y,fx0=Math.sin(a),fz0=Math.cos(a);
 if((F.lookT-=dt)<=0){F.lookT=.25;F.look=familiarCue(h);F.zone=zone;}
 const hush=sneaking()||(familiarThreat&&threatened())||boss.engaged,camp=!moving&&!hush?campNear(3.6):null;
 if(camp){const t=clock*.55;famTo.set(camp.x+Math.cos(t)*1.25,1.15+Math.sin(clock*1.7)*.22,camp.z+Math.sin(t)*1.25);}
 else{famTo.set(h.x-fx0*.5-fz0*.68,(hush?1.3:1.95)+Math.sin(clock*2.3)*.1,h.z-fz0*.5+fx0*.68);
  if(F.look){const dx=F.look.x-h.x,dz=F.look.z-h.z,d=hyp(dx,dz)||1;famTo.x+=dx/d*.28;famTo.z+=dz/d*.28;}}
 const p=F.root.position;if(p.distanceToSquared(famTo)>144)p.copy(famTo);else p.lerp(famTo,1-Math.exp(-6*dt));
 const speed=hyp(p.x-F.prev.x,p.z-F.prev.z)/dt;F.prev.copy(p);
 let face=a;if(F.look)face=Math.atan2(F.look.x-p.x,F.look.z-p.z);else if(camp)face=Math.atan2(camp.x-p.x,camp.z-p.z);
 if(F.alert>0){F.alert-=dt;const q=F.alertAt;if(q&&live(q))face=Math.atan2(q.g.position.x-p.x,q.g.position.z-p.z);else F.alert=Math.min(F.alert,.3);}
 const turn=face-F.root.rotation.y;F.root.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-(F.alert>0?14:7)*dt));
 F.flat+=((dashT>0||galeT>0?1:Math.min(1,Math.max(0,speed-3)/4))-F.flat)*(1-Math.exp(-8*dt));
 F.dim+=((hush?1:0)-F.dim)*(1-Math.exp(-5*dt));
 const bend=1-F.flat*.75;for(let i=0;i<F.tail.length;i++){const s=F.tail[i];s.rotation.x=(i?(i%2?-1.7:1.7):1.15)*bend+Math.sin(clock*(4+F.flat*5)-i*1.1)*(.2-F.flat*.1);s.rotation.y=(i?0:.35)+Math.sin(clock*2.6-i*.8)*.16;}
 const night=now_.stars,glow=(1-F.dim*.65);
 F.body.rotation.x=F.flat*.25;F.body.scale.setScalar(1-F.dim*.12);
 F.halo.material.opacity=(.2+night*.16+Math.sin(clock*3.1)*.04)*glow;F.halo.scale.setScalar(.8+night*.45);
 F.fur.emissiveIntensity=(.55+night*.6)*glow;F.core.scale.setScalar(1+Math.sin(clock*4)*.1-F.dim*.3);
 if(F.light)F.light.intensity=night*3*glow;
 familiarTint(F);
 F.root.visible=!over;}

// ================= COMPANIONS: FOLLOWER =================
// one config per follower: a specialist is a new entry with other numbers, colours and multipliers
const ALLY_ROSTER={
 allrounder:{name:'Rook',role:'All-rounder',
  palette:{cloth:0x3f7f8c,accent:0x2f5f72,pants:0x3d3a5c,cape:0x5aa0a0,trim:0xf0b954,hair:0x6b3f34,skin:0xe2ab82},
  base:{hp:130,atk:58,def:.08,speed:5.9},
  roles:{hp:1,combat:1,gather:1,hunt:1,camp:1},
  kit:{name:'Trail Spear',style:'melee',mult:1,range:2,cooldown:1.05}}};
// how each weapon behaves in a follower's grip; staffs cast, the bow shoots, the rest swing
const ALLY_STYLE={
 lantern:{style:'spell',mult:1.5,range:8,cooldown:1.7,shot:0xfff0a8},
 sylvan:{style:'spell',mult:2,range:10,cooldown:1.6,shot:0x8dffb8},
 thornheart:{style:'spell',mult:2.6,range:9,cooldown:1.5,shot:0xff7a9a},
 greatblade:{style:'melee',mult:2.4,range:2.3,cooldown:1.55,breaker:true},
 halberd:{style:'melee',mult:2.1,range:2.7,cooldown:1.3,breaker:true},
 huntbow:{style:'bow',mult:1.55,range:11,cooldown:1.35,shot:0xf4e3bd}};
const ORDERS={follow:'Follow',stay:'Stay',camp:'Make camp',wood:'Gather wood',herb:'Gather herbs',hunt:'Hunt'};
const STANCES=['aggressive','defensive','passive'],STANCE_NAME={aggressive:'Aggressive',defensive:'Defensive',passive:'Passive'};
const STANCE_SHORT={aggressive:'hunts the back line',defensive:'guards you',passive:'mends you and stays out of fights'};
const STANCE_JOB={aggressive:'Goes for Bud Wardens and Thorn Blossoms first. Hits harder and takes more.',defensive:'Meets whatever is coming at you, draws foes off and breaks wind-ups. Takes less.',passive:'Never fights. Stays close and slowly mends your health.'};
const GATHER_CAP=8,SEARCH=30,LEASH=32,HUNT_TIME=45,DOWN_TIME=14;

function makeAlly(cfg){
 const P=cfg.palette,person=makeFigure({skin:P.skin,top:P.cloth,accent:P.accent,trim:P.trim,hair:P.hair,pants:P.pants,cape:P.cape,style:'short',outfit:'coat',splitHair:true,iris:['#10283a','#1f7a78','#9ffff0']});
 const sockets={handR:pivot(person.arms[0].hand,0,-.01,.02),handL:pivot(person.arms[1].hand,0,-.01,.02),back:pivot(person.torso,0,.55,-.16),chest:pivot(person.torso,0,.3,0),head:pivot(person.head,0,0,0),shoulders:pivot(person.torso,0,.52,0)};
 for(const k in sockets)sockets[k].name=k;
 person.root.position.set(SPAWN.x+1.4,0,SPAWN.z+.6);person.root.rotation.y=SPAWN.facing;
 return {cfg,person,sockets,g:person.root,name:cfg.name,gear:{weapon:null,armour:null},stats:{},
  order:'follow',stance:'defensive',phase:0,jam:0,lx:0,lz:0,hp:1,hit:0,hurtT:0,down:0,revive:0,walking:false,pace:0,beat:0,
  node:null,prefer:null,prey:null,work:0,cool:0,swing:0,target:null,calm:0,fighting:false,task:'Following',
  post:new THREE.Vector3(),camp:null,spot:null,got:0,timer:0,stuck:0,near:1e9,goalKey:null,skip:new Set(),warps:0,px:0,pz:0};}
const ALLY_ID='allrounder',ally=makeAlly(ALLY_ROSTER[ALLY_ID]);

// ---- visible gear: each look is built once, then swapped into its socket
const allyLooks={},allyWorn={};
function weaponLook(id){const g=new THREE.Group();
 if(!id){mesh(new THREE.CylinderGeometry(.022,.022,1.5,8),surfaced('plank',inked(toon(0x7a5238),.0014)),0,.1,0,g);mesh(new THREE.ConeGeometry(.05,.22,6),surfaced('metal',inked(toon(0xc9d3e6),.0014)),0,.96,0,g);ring(g,.03,.01,toon(0xf0b954,false),.82);}
 else if(id==='huntbow'){const wood=inked(toon(0x9a6a45),.0014),arc=mesh(new THREE.TorusGeometry(.42,.024,6,24,Math.PI),wood,0,0,0,g);arc.rotation.set(0,-Math.PI/2,-Math.PI/2);
  mesh(new THREE.CylinderGeometry(.006,.006,.84,4),toon(0xf4e3bd,false),0,0,0,g);mesh(new THREE.CylinderGeometry(.035,.035,.14,8),toon(0x5a3a32,false),0,0,.42,g);g.children.forEach(o=>o.position.z-=.42);}
 else{const copy=weaponRig[id].group.clone(true),drop=[];copy.visible=true;copy.traverse(o=>{if(o.material===hero.glow.material)drop.push(o);});for(const o of drop)o.removeFromParent();g.add(copy);}
 return g;}
function armourLook(id){const c=ARMOUR[id].colors,rank=['traveler','moss','silver','suncrest'].indexOf(id),plate=surfaced(rank<2?'leather':'metal',inked(toon(c.primary),.0016)),trim=toon(c.trim,false),cloth=surfaced('cloth',sided(toon(c.cloth,false)));
 const head=new THREE.Group(),shoulders=new THREE.Group(),chest=new THREE.Group(),back=new THREE.Group();
 if(rank===0){hood(.228,cloth,head,.012,-.012);}
 else{mesh(capShell(.224,.0154,Math.PI*.44),plate,0,.01,-.008,head).rotation.x=-.2;ring(head,.218,.018,trim,.072);
  if(rank===1)mesh(new THREE.ConeGeometry(.04,.16,4),trim,0,.27,-.02,head);
  if(rank===2)mesh(new THREE.BoxGeometry(.035,.09,.3),trim,0,.24,-.02,head);
  if(rank===3)for(const s of [-1,1]){const w=mesh(new THREE.ConeGeometry(.045,.28,4),trim,s*.21,.17,-.02,head);w.rotation.z=-s*.7;w.scale.z=.4;}}
 for(const s of [-1,1]){const d=mesh(new THREE.SphereGeometry(.09+rank*.018,12,8,0,Math.PI*2,0,Math.PI*.55),rank?plate:cloth,s*.23,0,0,shoulders);d.scale.set(1.2,.75,1.15);d.rotation.z=-s*.3;
  if(rank>1)mesh(new THREE.OctahedronGeometry(.035),trim,s*.29,.06+rank*.012,0,shoulders);}
 if(rank){mesh(new THREE.CylinderGeometry(.2,.155,.34,14),plate,0,.04,0,chest).scale.z=.76;ring(chest,.165,.018,trim,-.13).scale.y=.76;mesh(new THREE.OctahedronGeometry(.05),trim,0,.1,.165,chest);}
 else{const strap=mesh(new THREE.BoxGeometry(.05,.5,.02),trim,0,.05,.14,chest);strap.rotation.z=.6;}
 mesh(panelGeo(.34,.46+rank*.04,.55+rank*.12,-.05),cloth,0,.02,0,back);
 for(const g of [head,shoulders,chest,back])bake(g);head.scale.setScalar(1.17);chest.scale.set(1.04,1.04,1.04);
 return {head,shoulders,chest,back};}
function wear(socket,group){const old=allyWorn[socket];if(old===group)return;if(old)old.removeFromParent();if(group)ally.sockets[socket].add(group);allyWorn[socket]=group;}
const lookFor=(key,make)=>allyLooks[key]||(allyLooks[key]=make());
// one bundle for everything the fight needs; gear and keeper level are its only inputs
function allyStats(){const c=ally.cfg,w=ally.gear.weapon?ALLY_STYLE[ally.gear.weapon]:c.kit,a=ARMOUR[ally.gear.armour||'traveler'],s=ally.stats,l=hero_.level-1;
 s.hp=Math.round((c.base.hp+a.hp-100)*c.roles.hp+10*l);s.atk=Math.round(c.base.atk*w.mult*c.roles.combat*(1+.04*l));
 s.def=Math.min(.5,c.base.def+a.guard);s.range=w.range;s.cooldown=w.cooldown;s.attackStyle=w.style;s.breaker=!!w.breaker;s.shot=w.shot||0;s.level=hero_.level;return s;}
function dressAlly(){const share=ally.stats.hp?ally.hp/ally.stats.hp:1;
 const id=ally.gear.weapon,bow=id==='huntbow',look=lookFor('w:'+(id||'spear'),()=>weaponLook(id));
 wear('handR',null);wear('handL',null);wear(bow?'handL':'handR',look);
 const set=ally.gear.armour||'traveler',arm=lookFor('a:'+set,()=>armourLook(set));for(const k of ['head','shoulders','chest','back'])wear(k,arm[k]);
 showHair(ally.person,arm.head.children.length?ARMOUR[set].hatStyle:null);if(ally.skins){flashOff(ally);ally.skins=null;}
 allyStats();ally.hp=Math.min(ally.stats.hp,share*ally.stats.hp);}

// ---- gear transfer: the keeper still owns every item, a slot only records where it is
const SLOT_TABLE={weapon:['weapons',WEAPONS],armour:['armour',ARMOUR]};
function allyGive(slot,id){const t=SLOT_TABLE[slot];if(over||!t||!owned[t[0]].has(id)||equipped[slot]===id)return false;
 ally.gear[slot]=id;dressAlly();sfx('clank');changed();return true;}
function allyTake(slot){if(over||!SLOT_TABLE[slot]||!ally.gear[slot])return false;ally.gear[slot]=null;dressAlly();sfx('clank');changed();return true;}

// ---- shots for bow and staff
const allyShots=[];
{const rod=new THREE.CylinderGeometry(.018,.018,.55,5).rotateX(Math.PI/2),tip=new THREE.ConeGeometry(.05,.14,5).rotateX(Math.PI/2),orb=new THREE.IcosahedronGeometry(.16,1);
 for(let i=0;i<6;i++){const g=new THREE.Group(),wood=noLine(new THREE.MeshBasicMaterial({color:0xf4e3bd})),arrow=new THREE.Group(),skin=flat(0xffffff,.85,true),magic=mesh(orb,skin,0,0,0,g);
  mesh(rod,wood,0,0,0,arrow);mesh(tip,wood,0,0,.32,arrow);g.add(arrow);g.visible=false;scene.add(g);allyShots.push({g,arrow,magic,skin,on:false,x:0,z:0,dx:0,dz:1,left:0,beast:false,amt:0});}}
let allyFrom=new THREE.Vector3();
// breaking a wind-up is the guard's own trick, on a short rest of its own
const checkable=t=>ally.stance==='defensive'&&!(ally.checkT>0)&&t.state==='windup'&&!t.boss&&!t.beast&&t.kind!=='warden';
function allyStrike(t,amt){const crit=Math.random()<.1,check=checkable(t);byAlly=ally.stats;damage(t,(crit?amt*1.5:amt)*(ally.stance==='aggressive'?1.1:1),crit,allyFrom,ally.stats.breaker?6:3,check?.9:0);byAlly=null;
 if(check){ally.checkT=4;if(live(t))number(t.g.position,'Stopped!',false,'xp');}}
function allyShoot(t){const b=allyShots.find(o=>!o.on);if(!b)return;const p=ally.g.position,dx=t.g.position.x-p.x,dz=t.g.position.z-p.z,d=hyp(dx,dz)||1,magic=ally.stats.attackStyle==='spell';
 b.on=true;b.x=p.x;b.z=p.z;b.dx=dx/d;b.dz=dz/d;b.left=ally.stats.range+4;b.beast=!!t.beast;b.amt=ally.stats.atk;b.g.visible=true;b.g.position.set(p.x,1.15,p.z);b.g.rotation.y=Math.atan2(dx,dz);
 b.magic.visible=magic;b.arrow.visible=!magic;b.skin.color.setHex(ally.stats.shot);sfx(magic?'bolt':'whoosh');}
function updateAllyShots(dt){for(let i=0;i<allyShots.length;i++){const b=allyShots[i];if(!b.on)continue;const travel=20*dt,steps=Math.max(1,Math.ceil(travel/.2)),go=travel/steps;
  for(let s=0;s<steps&&b.on;s++){b.x+=b.dx*go;b.z+=b.dz*go;b.left-=go;
   if(b.left<=0||inSafe(b.x,b.z)||(b.left<ally.stats.range+3.4&&blockedAt(b.x,b.z,.1))){b.on=false;break;}
   // a hunting shot only ever finds animals, a fighting shot only monsters
   const list=b.beast?wildlife:foes;for(let k=0;k<list.length;k++){const t=list[k];if(t.boss&&!t.engaged)continue;if(boltHits(t,b)){allyFrom.set(b.x-b.dx,0,b.z-b.dz);allyStrike(t,b.amt);b.on=false;break;}}}
  b.g.visible=b.on;if(b.on)b.g.position.set(b.x,1.15,b.z);}}

// ---- what enemies may do to the follower
const allyUp=()=>!ally.down&&!inSafe(ally.g.position.x,ally.g.position.z);
function quarry(f){const h=hero.root.position;if(!f.mark)return h;
 const a=ally.g.position;if(!allyUp()||flatDistance(f.g.position,a)>16){f.mark=false;return h;}return a;}
// who a roused monster goes for: nearness, recent harm and the follower's stance, with hysteresis
const STANCE_DRAW={aggressive:.05,defensive:.25,passive:-.4};
function aggro(f,dt){const fade=Math.pow(.75,dt);f.rh=(f.rh||0)*fade;f.ra=(f.ra||0)*fade;
 if((f.think=(f.think||0)-dt)>0)return;f.think=.35;
 if(!allyUp()){f.mark=false;return;}
 const p=f.g.position,dh=flatDistance(p,hero.root.position),da=flatDistance(p,ally.g.position);if(da>16){f.mark=false;return;}
 let onHero=0,onAlly=0;for(let i=0;i<foes.length;i++){const o=foes[i];if(o!==f&&live(o)&&!o.boss&&o.state!=='idle'&&o.state!=='return'){if(o.mark)onAlly++;else onHero++;}}
 const sh=1/(1+dh*.25)+f.rh/f.max*2.5+.15-onHero*AGGRO.spread,sa=1/(1+da*.25)+f.ra/f.max*2.5+STANCE_DRAW[ally.stance]-onAlly*AGGRO.spread;
 const mine=f.mark?sa:sh,other=f.mark?sh:sa;
 if(other>mine+Math.abs(mine)*AGGRO.margin+.05&&clock-(f.swapAt??-9)>AGGRO.hold){f.mark=!f.mark;f.swapAt=clock;}}
// an idle monster notices a follower who wanders close while the keeper is farther off
function noticeAlly(f){if(f.mark||over||!allyUp())return;const d=flatDistance(f.g.position,ally.g.position);if(d<5.5&&d<flatDistance(f.g.position,hero.root.position)&&distFrom(f,f.camp.x,f.camp.z)<15)f.mark=true;}
function hurtAlly(d,fx,fz){if(over||frozen()||!allyUp()||ally.hurtT>0)return false;
 d=Math.max(1,Math.round(d*(1-Math.min(.6,ally.stats.def+(ally.stance==='defensive'?.2:0)))*(ally.stance==='aggressive'?1.1:1)));ally.hp-=d;ally.hurtT=.8;ally.hit=.25;flashOn(ally);shove(allyPush,ally.g.position,fx,fz,Math.min(6,2.5+d*.15));sfx(ally.gear.armour&&ally.gear.armour!=='traveler'?'armourhit':'thwack');number(ally.g.position,'-'+d,false);
 if(ally.hp<=0){ally.hp=0;ally.down=DOWN_TIME;ally.revive=0;ally.fighting=false;ally.target=null;ally.work=0;for(const f of foes)f.mark=false;chime('down');notice(ally.name+' is down. Stand close to help them up.');saveGame();}
 return true;}
const allyNear=(x,z,r,d)=>hyp(ally.g.position.x-x,ally.g.position.z-z)<r&&hurtAlly(d,x,z);

// ---- movement
function safeBeside(){const h=hero.root.position,a=hero.root.rotation.y;
 for(const r of [1.6,2.4,1,3.2])for(const off of [2.4,-2.4,Math.PI,1.6,-1.6,.8,-.8,0]){const x=clampB(h.x+Math.sin(a+off)*r),z=clampB(h.z+Math.cos(a+off)*r);if(walkable(x,z)&&!blockedAt(x,z,.42))return [x,z];}
 return [h.x,h.z];}
function catchUp(){const p=ally.g.position,[x,z]=safeBeside();if(p.distanceTo(hero.root.position)<50)dust(p,5,.8);p.set(x,0,z);dust(p,6,.9);ally.stuck=0;ally.near=1e9;ally.jam=0;ally.warps++;}
// walks toward a point and reports whether it has arrived; progress is watched per goal
function allyWalk(x,z,reach,speed,dt,key){const p=ally.g.position,d=hyp(x-p.x,z-p.z);
 if(key!==ally.goalKey){ally.goalKey=key;ally.near=d;ally.stuck=0;ally.path=null;}
 if(d<=reach){ally.stuck=0;ally.near=d;ally.path=null;return true;}
 let gx=x,gz=z,path=ally.path;
 if(path){const end=path[path.length-1];if(hyp(end[0]-x,end[1]-z)>1.5)path=ally.path=null;
  else{while(path.length>1&&hyp(path[0][0]-p.x,path[0][1]-p.z)<.4)path.shift();[gx,gz]=path[0];}}
 if(!path){if(d<ally.near-.3){ally.near=d;ally.stuck=0;}else ally.stuck+=dt;
  // held up with something solid in between: work out the way round it, once
  if(ally.stuck>.7&&!clearLine(p.x,p.z,x,z)){const found=route(p.x,p.z,x,z,14);if(found.length>1){ally.path=found;ally.stuck=0;[gx,gz]=found[0];}}}
 ally.px=p.x;ally.pz=p.z;let heading;
 // on a route, steer straight for the next corner, as narrow as the villagers the routes were made for
 if(ally.path){const way=hyp(gx-p.x,gz-p.z)||1,go=Math.min(speed*dt,way);heading=Math.atan2(gx-p.x,gz-p.z);p.x+=(gx-p.x)/way*go;p.z+=(gz-p.z)/way*go;ally.jam=0;}
 else heading=walkFoe(ally,gx,gz,speed,dt);
 turnTo(ally,heading,dt,12);pushOut(p,ally.path?.34:.4);dryStep(p,ally.px,ally.pz);ally.moving=true;
 // on a detour the distance to the goal can grow, so only a real halt counts against it
 if(ally.path){ally.stuck=hyp(p.x-ally.px,p.z-ally.pz)<speed*dt*.4?ally.stuck+dt:Math.max(0,ally.stuck-dt);if(ally.stuck>2.5){ally.path=null;ally.near=d;}}
 return false;}
const faceAlly=(x,z,dt)=>turnTo(ally,Math.atan2(x-ally.g.position.x,z-ally.g.position.z),dt,10);

// ---- orders
function clearTask(){ally.node=ally.prey=ally.camp=ally.spot=ally.path=null;ally.work=ally.got=ally.stuck=0;ally.near=1e9;ally.goalKey=null;ally.timer=0;ally.skip.clear();}
function setOrder(order,extra){if(over||!ORDERS[order])return false;did('rook');
 clearTask();ally.order=order;ally.post.copy(ally.g.position);if(order==='hunt'){ally.timer=HUNT_TIME;ally.prey=extra||null;}
 else if(order==='wood'||order==='herb')ally.node=extra||null;else if(order==='camp')ally.spot=extra||null;
 chime('order');notice(ally.name+': '+ORDERS[order]);allyHudKey='';saveGame();return true;}
function setStance(s){const next=STANCES.includes(s)?s:STANCES[(STANCES.indexOf(ally.stance)+1)%3];ally.stance=next;ally.target=null;chime('order');notice(ally.name+' is now '+STANCE_NAME[next]+': '+STANCE_SHORT[next]+'.');allyHudKey='';saveGame();return next;}
function backToFollow(say){const was=ally.order;clearTask();ally.order='follow';if(say)notice(ally.name+': '+say);allyHudKey='';if(was==='wood'||was==='herb'||was==='hunt')saveGame();}
function nearestNode(type){const h=hero.root.position,p=ally.g.position;let best=null,d=1e9;
 for(let i=0;i<RESOURCES.length;i++){const n=RESOURCES[i];if(n.type!==type||n.away>0||ally.skip.has(n)||hyp(n.x-h.x,n.z-h.z)>SEARCH)continue;const e=hyp(n.x-p.x,n.z-p.z);if(e<d){d=e;best=n;}}
 return best;}
function nearestPrey(){const h=hero.root.position,p=ally.g.position;let best=null,d=1e9;
 for(let i=0;i<wildlife.length;i++){const w=wildlife[i];if(!live(w)||ally.skip.has(w)||flatDistance(w.g.position,h)>LEASH)continue;const e=flatDistance(w.g.position,p);if(e<d){d=e;best=w;}}
 return best;}
function campSpot(x,z){const a=Math.atan2(x-hero.root.position.x,z-hero.root.position.z),tx=x+Math.sin(a)*2.3,tz=z+Math.cos(a)*2.3;
 return walkable(x,z)&&spotFor(x,z,.85)&&spotFor(tx,tz,1.2)&&flatDistance(hero.root.position,{x,z})>1.3&&flatDistance(hero.root.position,{x:tx,z:tz})>1.8&&!campsites.some(c=>hyp(c.x-x,c.z-z)<7)?{x,z,a,build:true}:null;}
function findCampSpot(){const h=hero.root.position,a=hero.root.rotation.y;for(const r of [2.6,3.8,5,6.5])for(let i=0;i<10;i++){const t=a+(i%2?1:-1)*Math.ceil(i/2)*.62,s=campSpot(h.x+Math.sin(t)*r,h.z+Math.cos(t)*r);if(s)return s;}return null;}
// settles which fire to walk to, or where a new one may go
function planCamp(){const h=hero.root.position,here=campNear(8);if(here){ally.camp=here;return true;}
 if(campsites.length>=3){let c=campsites[0];for(const o of campsites)if(hyp(o.x-h.x,o.z-h.z)<hyp(c.x-h.x,c.z-h.z))c=o;ally.camp=c;notice('Three camps already stand. '+ally.name+' heads to the nearest.');return true;}
 if(resources.wood<3){notice('A camp takes 3 Wood.');return false;}
 const s=ally.spot&&ally.spot.build?ally.spot:findCampSpot();if(!s){notice('No clear ground for a camp here.');return false;}ally.spot=s;return true;}

function orderFollow(dt,h){const p=ally.g.position,a=hero.root.rotation.y,x=h.x-Math.sin(a)*1.5+Math.cos(a)*1.1,z=h.z-Math.cos(a)*1.5-Math.sin(a)*1.1,d=flatDistance(p,h);
 ally.task='Following';const open=walkable(x,z)&&!blockedAt(x,z,.4),gx=open?x:h.x,gz=open?z:h.z,gap=hyp(gx-p.x,gz-p.z);
 if(!ally.walking&&(d>2.7||(moving&&gap>.9)))ally.walking=true;else if(ally.walking&&!moving&&(gap<.45||d<1.6))ally.walking=false;
 if(!ally.walking){ally.stuck=0;ally.pace=0;faceAlly(h.x,h.z,dt*.3);return;}
 const top=Math.min(10,ally.cfg.base.speed+Math.max(0,d-4)*1.4)*(sneaking()?.6:1),want=Math.min(top,(moving?5*(sneaking()?.55:1):0)+Math.max(0,gap-(moving?.3:0))*2.4+(moving?0:.8));
 ally.pace+=(want-ally.pace)*Math.min(1,dt*7);
 allyWalk(gx,gz,.3,ally.pace,dt,'follow');if(ally.stuck>3.5&&d>4)catchUp();}
function orderGather(dt,type){
 let n=ally.node;if(!n||n.away>0||n.type!==type){n=ally.node=nearestNode(type);ally.work=0;}
 if(!n){backToFollow(ally.got?'brought back '+ally.got+'.':'no '+(type==='wood'?'wood':'herbs')+' close by.');return;}
 ally.task='Gathering '+(type==='wood'?'wood':'herbs')+' '+ally.got+'/'+GATHER_CAP;
 if(!allyWalk(n.x,n.z,type==='wood'?.95:.72,ally.cfg.base.speed,dt,n)){ally.work=0;if(ally.stuck>4){ally.skip.add(n);ally.node=null;}return;}
 faceAlly(n.x,n.z,dt);ally.work+=dt;
 if(ally.work>=2.4/ally.cfg.roles.gather){ally.work=0;ally.node=null;n.away=90;n.g.visible=false;gain(type);ally.got++;grantXp(minor(2));progress('gather',type,1,n);sfx('gather');number(n.g.position,'+1 '+(type==='wood'?'Wood':'Herbs'),false);
  if(ally.got>=GATHER_CAP)backToFollow('satchel full, '+GATHER_CAP+' gathered.');}}
function orderCamp(dt){
 if(!ally.camp&&!(ally.spot&&ally.spot.build)&&!planCamp()){backToFollow();return;}
 if(ally.camp){const c=ally.camp;if(!campsites.includes(c)){ally.camp=null;return;}
  // the spot beside the fire on the side away from the tent
  const x=c.x-Math.sin(c.a)*1.35,z=c.z-Math.cos(c.a)*1.35;ally.post.set(x,0,z);
  if(allyWalk(x,z,.45,ally.cfg.base.speed,dt,c)){ally.task='Resting by the fire';ally.sit=true;faceAlly(c.x,c.z,dt);}
  else{ally.task='Heading to camp';if(ally.stuck>5){ally.g.position.set(x,0,z);pushOut(ally.g.position,.4);}}return;}
 const s=ally.spot,x=s.x-Math.sin(s.a)*1.25,z=s.z-Math.cos(s.a)*1.25;
 ally.task='Pitching camp';if(!allyWalk(x,z,.5,ally.cfg.base.speed,dt,s)){ally.work=0;if(ally.stuck>5){ally.spot=null;backToFollow('could not reach the spot.');}return;}
 faceAlly(s.x,s.z,dt);ally.work+=dt;
 if(ally.work>=3.5/ally.cfg.roles.camp){ally.work=0;
  if(!spotFor(s.x,s.z,.85)||campsites.length>=3||resources.wood<3){ally.spot=null;if(!planCamp())backToFollow();return;}
  resources.wood-=3;ally.camp=pitchCamp(s.x,s.z,s.a);ally.camp.by='follower';ally.spot=null;sfx('camp');dust(ally.camp.fire.position,10,1.6);notice(ally.name+' pitched a camp.');progress('camp','any');saveGame();}}
function orderHunt(dt){
 ally.timer-=dt;
 // gather what the last kill dropped before heading back
 if(ally.work>0){ally.work-=dt;ally.task='Collecting the catch';
  let n=null,d=4;for(let i=0;i<loot.length;i++){const o=loot[i];if(!o.on||o.pull||(o.type!=='rawMeat'&&o.type!=='hide'))continue;const e=hyp(o.g.position.x-ally.post.x,o.g.position.z-ally.post.z);if(e<d){d=e;n=o;}}
  if(n){if(allyWalk(n.g.position.x,n.g.position.z,.7,ally.cfg.base.speed,dt,n))takeLoot(n);}
  if(!n||ally.work<=0)backToFollow('back from the hunt.');return;}
 if(ally.timer<=0){backToFollow('the hunt ran long.');return;}
 let w=ally.prey;if(!w||!live(w)){w=ally.prey=nearestPrey();}
 if(!w){backToFollow('no game close by.');return;}
 ally.task='Hunting';const q=w.g.position,d=flatDistance(q,ally.g.position),reach=ally.stats.range*(ally.stats.attackStyle==='melee'?1:.85);
 if(d>reach)allyWalk(q.x,q.z,reach,(ally.cfg.base.speed+.6)*ally.cfg.roles.hunt,dt,w);else{faceAlly(q.x,q.z,dt);attack(w);}
 if(!live(w)){ally.post.copy(q);ally.work=5;ally.prey=null;}
 else if(flatDistance(q,hero.root.position)>LEASH+6){ally.prey=null;ally.skip.add(w);}}
function attack(t){if(ally.cool>0)return;ally.cool=ally.stats.cooldown;ally.swing=.35;const q=t.g.position;
 if(ally.stats.attackStyle==='melee'){allyFrom.copy(ally.g.position);const a=Math.atan2(q.x-allyFrom.x,q.z-allyFrom.z);swipe(allyFrom,a-Math.PI/2,ally.stats.range*.8,0xbdf0ff);sfx('whoosh');allyStrike(t,ally.stats.atk);}
 else allyShoot(t);}

// ---- the threat layer sits above every order
const hostile=f=>live(f)&&f.state!=='spawn'&&f.state!=='return'&&(!f.boss||f.engaged)&&!inSafe(f.g.position.x,f.g.position.z);
const anchored=()=>ally.order==='stay'||(ally.order==='camp'&&!!ally.camp);
function findThreat(){if(ally.stance==='passive')return null;const a=ally.g.position,h=hero.root.position,post=anchored()?ally.post:null,bold=ally.stance==='aggressive';let best=null,score=1e9;
 for(let i=0;i<foes.length;i++){const f=foes[i];if(!hostile(f))continue;const q=f.g.position,da=flatDistance(q,a),dh=flatDistance(q,h),angry=f.boss||f.state!=='idle';
  if(post?flatDistance(q,post)>(bold?10:7):dh>18)continue;
  const near=ally.order==='follow'?Math.min(da,dh):da;
  if(!(bold?near<(f.kind==='warden'?14:10):(angry&&near<7)||da<3.2))continue;
  // Aggressive pushes through to the back line; Defensive takes whatever is coming at the keeper
  const coming=(f.state==='windup'||f.state==='lunge')&&f.kind!=='warden'&&Math.min(dh,da)<6;
  const s=(bold?da-(f.kind==='warden'?9:f.kind==='blossom'?4:0):dh+da*.3-(coming?5:0))-(f===ally.target?1.5:0);
  if(s<score){score=s;best=f;}}
 return best;}
// room the follower may actually stand in
const allyFits=(x,z)=>walkable(x,z)&&!blockedAt(x,z,.42)&&!inSafe(x,z)&&flatDistance({x,z},anchored()?ally.post:hero.root.position)<(anchored()?6:LEASH-6);
function clearShot(a,b){const dx=b.x-a.x,dz=b.z-a.z,n=Math.ceil(hyp(dx,dz)/.4);for(let i=2;i<n-1;i++)if(blockedAt(a.x+dx*i/n,a.z+dz*i/n,.08))return false;return true;}
const spotV=new THREE.Vector3();
// a foe close enough for Rook to step in and break its wind-up
function toCheck(){const p=ally.g.position;for(let i=0;i<foes.length;i++){const f=foes[i];if(hostile(f)&&checkable(f)&&flatDistance(f.g.position,p)<=ally.stats.range+f.rad-FR+1.4)return f;}return null;}
function fight(dt,t){
 // a guard does not hold a swing back when there is a wind-up to break
 const now=toCheck();if(now){t=now;ally.cool=0;}
 const q=t.g.position,p=ally.g.position,h=hero.root.position,d=flatDistance(q,p),ranged=ally.stats.attackStyle!=='melee',reach=ally.stats.range+t.rad-FR;
 ally.task='Fighting';
 if(now){if(d>reach)allyWalk(q.x,q.z,reach,ally.cfg.base.speed+2,dt,t);else{faceAlly(q.x,q.z,1);attack(t);}return;}
 if(ranged){const ideal=reach*.75,away=Math.atan2(p.x-q.x,p.z-q.z),seen=clearShot(p,q);
  if(d<ideal*.85||!seen){
   // back off when crowded, circle when something is in the line of the shot
   const turns=d<ideal*.85?[0,.6,-.6,1.2,-1.2,1.8,-1.8]:[1.5,-1.5,.8,-.8];
   for(const off of turns){const a=away+off,r=d<ideal*.85?Math.min(ideal,d+2):Math.max(d,3.5),x=q.x+Math.sin(a)*r,z=q.z+Math.cos(a)*r;if(!allyFits(x,z)||(!seen&&!clearShot(spotV.set(x,0,z),q)))continue;
    allyWalk(x,z,.25,ally.cfg.base.speed*.85,dt,'kite');break;}
   faceAlly(q.x,q.z,1);if(seen)attack(t);return;}
  if(d>reach)allyWalk(q.x,q.z,reach,ally.cfg.base.speed,dt,t);else{faceAlly(q.x,q.z,dt);attack(t);}return;}
 // melee: come in from the flank, out of the keeper's swing
 if(flatDistance(q,h)<6){const line=Math.atan2(q.x-h.x,q.z-h.z),rx=Math.cos(cam.yaw),rz=-Math.sin(cam.yaw);
  if(!ally.side||(ally.sideT-=dt)<=0){const off=(p.x-q.x)*Math.cos(line)-(p.z-q.z)*Math.sin(line);ally.side=off>=0?1:-1;ally.sideT=2;}
  for(const s of [ally.side,-ally.side]){const a=line+s*1.45,r=Math.max(1.1,t.rad+.75),x=q.x+Math.sin(a)*r,z=q.z+Math.cos(a)*r;
   if(!allyFits(x,z))continue;
   if(hyp(x-p.x,z-p.z)>.35){allyWalk(x,z,.3,ally.cfg.base.speed,dt,'flank');if(d<=reach){faceAlly(q.x,q.z,1);attack(t);}}else{faceAlly(q.x,q.z,dt);attack(t);}return;}}
 if(d>reach)allyWalk(q.x,q.z,reach,ally.cfg.base.speed,dt,t);else{faceAlly(q.x,q.z,dt);attack(t);}}

function updateAlly(dt){const A=ally,p=A.g.position,h=hero.root.position;if(A.stop>0){A.stop-=dt;return;}A.moving=false;A.sit=false;
 if(A.stats.level!==hero_.level){const share=A.hp/A.stats.hp;allyStats();A.hp=share*A.stats.hp;}
 A.cool=Math.max(0,A.cool-dt);A.checkT=Math.max(0,(A.checkT||0)-dt);A.hurtT=Math.max(0,A.hurtT-dt);A.hit=Math.max(0,A.hit-dt);A.swing=Math.max(0,A.swing-dt);
 if(over)return;
 if(A.down>0){A.down-=dt;const by=flatDistance(p,h)<2.2;A.revive=by?A.revive+dt:0;
  if(A.down<=0||A.revive>=2.5){A.down=0;A.hp=A.stats.hp*(by?.6:.4);A.hurtT=2.5;if(flatDistance(p,h)>LEASH&&!anchored())catchUp();chime('order');notice(A.name+' is back up.');saveGame();}
  A.task='Down';return;}
 // Passive keeps out of the fight and mends the keeper a little while close by
 if(A.stance==='passive'&&hp<maxHp()&&flatDistance(p,h)<5&&!inSafe(h.x,h.z)){A.mendT=(A.mendT||0)+dt;
  if(A.mendT>=2){A.mendT=0;const n=Math.min(maxHp()-hp,Math.max(1,maxHp()*.03));hp+=n;number(h,'+'+Math.max(1,Math.round(n)),false,'heal');shock(h,.8,0x9cffb0);}}else A.mendT=0;
 const hurting=A.hurtT>0;
 if(!hurting&&!A.fighting)A.hp=Math.min(A.stats.hp,A.hp+A.stats.hp*(inSafe(p.x,p.z)?.08:A.sit||campNear(6)?.05:.015)*dt);
 if(!anchored()&&flatDistance(p,h)>LEASH+4){catchUp();A.target=null;A.node=null;A.prey=null;}
 // interrupt: fight, or fall back when passive, then pick the order up where it was left
 const threat=!inSafe(p.x,p.z)?findThreat():null;
 if(threat){A.target=threat;A.fighting=true;A.calm=1;}
 else if(A.stance==='passive'&&hurting){A.fighting=true;A.calm=2.5;}
 if(A.fighting){
  if(!threat&&(A.calm-=dt)<=0){A.fighting=false;A.target=null;A.goalKey=null;}
  else{if(threat)fight(dt,threat);else if(A.stance==='passive'){A.task='Falling back';allyWalk(h.x,h.z,2,A.cfg.base.speed,dt,'retreat');}else A.task='Watching';}}
 if(!A.fighting){
  if(A.order==='follow')orderFollow(dt,h);
  else if(A.order==='stay'){A.task='Holding here';if(!allyWalk(A.post.x,A.post.z,.5,A.cfg.base.speed,dt,'post')&&A.stuck>5){p.copy(A.post);A.stuck=0;}}
  else if(A.order==='camp')orderCamp(dt);else if(A.order==='hunt')orderHunt(dt);else orderGather(dt,A.order);}
 // never share a spot with the keeper or a monster
 A.px=p.x;A.pz=p.z;let dx=p.x-h.x,dz=p.z-h.z,d=hyp(dx,dz),o=KR+.4-d;if(o>0){p.x+=(d?dx/d:1)*o;p.z+=(d?dz/d:0)*o;}
 for(let i=0;i<foes.length;i++){const f=foes[i];if(!live(f))continue;dx=p.x-f.g.position.x;dz=p.z-f.g.position.z;d=hyp(dx,dz);o=f.rad+.4-d;if(o>0){p.x+=(d?dx/d:1)*o;p.z+=(d?dz/d:0)*o;}}
 if(p.x!==A.px||p.z!==A.pz){pushOut(p,.4);dryStep(p,A.px,A.pz);}
 if(!walkable(p.x,p.z))catchUp();}

const allyTool={hatchet:makeProp('hatchet'),hammer:makeProp('hammer')};
for(const k in allyTool){allyTool[k].visible=false;ally.sockets.handR.add(allyTool[k]);}
const sprig=(()=>{const g=new THREE.Group(),m=toon(0x9ccf6a,false);for(let i=0;i<3;i++){const l=mesh(new THREE.ConeGeometry(.035,.16,4),m,(i-1)*.04,-.09,.03,g);l.rotation.z=(i-1)*.4;}g.visible=false;ally.sockets.handL.add(g);return g;})();
function poseAlly(dt){const A=ally,F=A.person,p=A.g.position,h=hero.root.position;A.g.visible=hyp(p.x-h.x,p.z-h.z)<55;if(!(dt>0)||A.stop>0)return;
 const moved=measureSpeed(F,dt),going=(A.moving&&F.speed>.2)||F.speed>.7,style=A.stats.attackStyle;
 const w=standPose(F,clock),bow=A.gear.weapon==='huntbow';let rate=12,tool=null,pluck=false,wx=.73,wz=.2,lean=0,lift=0;
 const working=!going&&A.work>0&&(A.order==='wood'||A.order==='herb'||A.order==='camp');
 // at ease with the weapon carried upright, as the keeper holds the staff
 if(!bow){w[Q.rsx]=-.18;w[Q.rsz]=-.2;w[Q.rex]=-.55;}
 if(A.down>0){lean=-1.45;lift=.2;w[Q.rsz]=-.5;w[Q.lsz]=.5;w[Q.rt]=-.15;w[Q.lk]=.5;rate=7;}
 else if(going){gaitPose(F,moved);rate=18;if(!bow){w[Q.rsx]=w[Q.rsx]*.3-.2;w[Q.rex]=-.75;wx=1.1;}}
 else if(A.sit){w[Q.rt]=-1.55;w[Q.rk]=.55;w[Q.lt]=-1.35;w[Q.lk]=2.1;w[Q.tx]=.16;w[Q.rsx]=-.75;w[Q.rex]=-.7;w[Q.lsx]=-.6;w[Q.lex]=-.9;w[Q.hx]=.08+Math.sin(clock*.7)*.06;wx=1.55;}
 else if(working&&A.order==='wood'){
  // two-fisted chop: lift, drop hard, settle
  const u=(A.work%.8)/.8,up=u<.62?u/.62:u<.76?1-(u-.62)/.14:0;rate=26;tool='hatchet';
  w[Q.rsx]=-.6-up*1.8;w[Q.rex]=-.35-up*.55;w[Q.lsx]=-.6-up*1.6;w[Q.lex]=-.6-up*.4;w[Q.lsz]=-.28;w[Q.tx]=.55-up*.55;w[Q.hx]=.15;w[Q.rt]=-.45;w[Q.rk]=.7;w[Q.lt]=.3;w[Q.lk]=.45;wx=2.1;wz=0;
  const beat=Math.floor((A.work+.19)/.8);if(beat>A.beat){sfx('thwack');dust(tmpA.set(p.x+Math.sin(A.g.rotation.y)*.8,0,p.z+Math.cos(A.g.rotation.y)*.8),4,.5);}A.beat=beat;}
 else if(working&&A.order==='herb'){
  // down on one knee, reach, pluck, tuck it away
  const u=(A.work%1.2)/1.2,reach=u<.6;rate=13;pluck=!reach;tool='stow';
  w[Q.rt]=-1.5;w[Q.rk]=1.5;w[Q.lt]=.05;w[Q.lk]=1.57;w[Q.tx]=reach?.75:.4;w[Q.hx]=.22;
  w[Q.lsx]=reach?-1.15:-.55;w[Q.lex]=reach?-.15:-1.35;w[Q.lsz]=reach?0:.2;w[Q.rsx]=-.6;w[Q.rex]=-.8;wx=1.5;}
 else if(working){const u=(A.work%.7)/.7,up=u<.7?u/.7:1-(u-.7)/.3;rate=24;tool='hammer';w[Q.rt]=-1.5;w[Q.rk]=1.5;w[Q.lt]=.05;w[Q.lk]=1.57;w[Q.tx]=.45;w[Q.hx]=.2;w[Q.rsx]=-.7-up*1.1;w[Q.rex]=-.5-up*.5;w[Q.lsx]=-.8;w[Q.lex]=-.6;wx=2.2;wz=0;}
 if(!working)A.beat=0;
 if(A.swing>0&&!A.down){const k=1-A.swing/.35;rate=32;
  if(style==='melee'){w[Q.ty]=k<.35?-.8:.65;w[Q.tx]=.16;w[Q.rsx]=-1.3;w[Q.rsz]=k<.35?-1.3:.6;w[Q.rex]=-.2;w[Q.lsx]=.35;w[Q.lsz]=.55;wx=2.75;wz=0;}
  else if(style==='bow'){w[Q.ty]=-.5;w[Q.lsx]=-1.55;w[Q.lex]=-.05;w[Q.rsx]=-1.45;w[Q.rex]=-1.7;w[Q.rsz]=-.35;}
  else{w[Q.rsx]=-2.1+k*.6;w[Q.rsz]=-.35;w[Q.rex]=-.2;w[Q.lsx]=-.9;w[Q.lsz]=.5;wx=2.1;}}
 // head turns to what matters: the task, the foe, or the keeper
 const look=A.target?A.target.g.position:!going&&!working&&A.order==='follow'?h:null;
 if(look){const d=Math.atan2(look.x-p.x,look.z-p.z)-A.g.rotation.y,a=Math.atan2(Math.sin(d),Math.cos(d));if(Math.abs(a)<1.4)w[Q.hy]=a*.8;}
 w[Q.lean]+=lean;w[Q.lift]+=lift;applyPose(F,dt,rate);
 F.torso.scale.z=1+Math.sin(clock*2+1)*.012;if(A.down>0){F.hips.position.y=1.06;F.body.position.y=.2;}else F.body.position.y=0;
 const k=1-Math.exp(-rate*dt),hand=ally.sockets[bow?'handL':'handR'];
 ally.sockets.handR.rotation.x+=((bow?0:wx)-ally.sockets.handR.rotation.x)*k;ally.sockets.handR.rotation.z+=((bow?0:wz)-ally.sockets.handR.rotation.z)*k;
 ally.sockets.handL.rotation.x=bow?.25-F.have[Q.lsx]*.15-F.have[Q.lex]*.2:0;
 if(allyWorn.handR)allyWorn.handR.visible=!tool;allyTool.hatchet.visible=tool==='hatchet';allyTool.hammer.visible=tool==='hammer';sprig.visible=pluck;
 if(allyWorn.handL&&bow)allyWorn.handL.visible=!tool;
 F.body.visible=true;}

// ---- HUD card, order wheel and gear panel
const allyBar=makeBar('mine'),allyCard=$('allyCard'),allyHpFill=$('allyHp'),allyTaskEl=$('allyTask');let allyHudKey='';
function updateAllyHud(){const A=ally,pct_=Math.round(A.hp/A.stats.hp*100),key=A.task+'|'+A.stance+'|'+pct_;
 if(key!==allyHudKey){allyHudKey=key;allyHpFill.style.width=pct_+'%';allyTaskEl.textContent=A.task+' · '+STANCE_NAME[A.stance];$('allyHpBar').setAttribute('aria-valuenow',String(pct_));}
 const show=!over&&A.g.visible&&pct_<100;if(allyBar.el.hidden===show)allyBar.el.hidden=!show;if(show){allyBar.i.style.width=pct_+'%';pin(allyBar.el,headPos.copy(A.g.position).setY(2.45));}}
const wheelEl=$('wheel');let wheelOpen=false,wheelHeld=false,wheelPick=-1;
const WHEEL=[...Object.entries(ORDERS).map(([k,v])=>({label:v,run:()=>setOrder(k)})),{label:'Stance',run:()=>setStance()}];
const wheelButtons=WHEEL.map((w,i)=>{const b=document.createElement('button');b.className='panel';const a=i/WHEEL.length*Math.PI*2-Math.PI/2;
 b.style.left=50+Math.cos(a)*38+'%';b.style.top=50+Math.sin(a)*38+'%';b.addEventListener('pointerenter',()=>pickWheel(i));b.addEventListener('click',()=>{closeWheel();w.run();});$('wheelRing').appendChild(b);return b;});
function pickWheel(i){wheelPick=i;wheelButtons.forEach((b,n)=>b.classList.toggle('pick',n===i));}
function openWheel(held){if(over||menu||talking)return false;wheelOpen=true;wheelHeld=held;pickWheel(-1);
 wheelButtons.forEach((b,i)=>b.textContent=i<6?WHEEL[i].label:STANCE_NAME[ally.stance]+' ⟳');wheelEl.hidden=false;return true;}
function closeWheel(){if(!wheelOpen)return;wheelOpen=false;wheelHeld=false;wheelEl.hidden=true;if(document.activeElement&&wheelEl.contains(document.activeElement))document.activeElement.blur();}
function releaseWheel(){if(!wheelOpen||!wheelHeld)return;const i=wheelPick;closeWheel();if(i>=0)WHEEL[i].run();}
wheelEl.addEventListener('pointerdown',e=>{if(e.target===wheelEl||e.target.id==='wheelRing'){e.preventDefault();closeWheel();}});
addEventListener('blur',closeWheel);
// aim at something and tap once: the order follows from what is there
function quickPing(point){if(over||frozen())return null;const h=hero.root.position,a=hero.root.rotation.y;
 const at_=point||(mouse.seen&&!touchUI()?cursorPoint(mouse.x,mouse.y):null),x=at_?at_.x:h.x+Math.sin(a)*4,z=at_?at_.z:h.z+Math.cos(a)*4;
 const close=(list,r,pos)=>{let best=null,d=r;for(const o of list){const q=pos(o);if(!q)continue;const e=hyp(q.x-x,q.z-z);if(e<d){d=e;best=o;}}return best;};
 shock({x,z},.9,0x9ffff0);
 const foe=close(foes,2.2,f=>hostile(f)?f.g.position:null);
 if(foe){ally.target=foe;if(ally.stance!=='aggressive')setStance('aggressive');setOrder('follow');return 'fight';}
 const beast=close(wildlife,2.6,w=>live(w)?w.g.position:null);if(beast){setOrder('hunt',beast);return 'hunt';}
 const node=close(RESOURCES,1.8,n=>n.away<=0?n:null);if(node){setOrder(node.type,node);return node.type;}
 if(close(trees,2.4,t=>t)||close(pines,2.4,t=>t)){setOrder('wood');return 'wood';}
 const s=campSpot(x,z);if(s&&flatDistance(h,s)<SEARCH){setOrder('camp',s);return 'camp';}
 setOrder('follow');return 'follow';}
const allyUI=$('allyUI'),allyList=$('allyList');
function openAlly(){if(over||talking)return false;closeWheel();if(menu)closeMenu();openMenu('ally');return true;}
function toggleAlly(){if(menu==='ally')closeMenu();else openAlly();}
function renderAlly(){const A=ally,s=A.stats,focus=document.activeElement&&document.activeElement.dataset.key,top=allyList.scrollTop;allyList.textContent='';
 $('allyTitle').textContent=A.name+' · '+A.cfg.role;
 $('allyStats').textContent='HP '+Math.ceil(A.hp)+'/'+s.hp+' · Attack '+s.atk+' · Blocks '+Math.round(s.def*100)+'% · '+({melee:'Melee',bow:'Bow',spell:'Spell'}[s.attackStyle])+', reach '+s.range+' · every '+s.cooldown+'s';
 const line=(name,text)=>{const el=document.createElement('div');el.className='item';el.innerHTML='<span><b></b><small></small></span>';el.querySelector('b').textContent=name;el.querySelector('small').textContent=text;allyList.appendChild(el);return el;};
 const head=text=>{const el=document.createElement('h3');el.textContent=text;allyList.appendChild(el);};head('Stance');
 for(const s of STANCES){const el=line(STANCE_NAME[s],STANCE_JOB[s]);if(A.stance===s){const em=document.createElement('em');em.textContent='In use';el.appendChild(em);}else button(el,'stance:'+s,'Use',()=>{setStance(s);changed();});}
 head('Gear');
 for(const slot of ['weapon','armour']){const [kind,table]=SLOT_TABLE[slot],id=A.gear[slot];
  const el=line(id?table[id].name:slot==='weapon'?A.cfg.kit.name:'Own road clothes',(slot==='weapon'?'Weapon':'Armour')+(id?', lent by you':', their own'));
  if(id)button(el,'take:'+slot,'Take back',()=>allyTake(slot));
  for(const other of owned[kind]){if(other===id||other===equipped[slot])continue;const o=line(table[other].name,'Spare '+slot);button(o,'give:'+other,'Give',()=>allyGive(slot,other));}}
 allyList.scrollTop=top;
 if(focus){const b=allyUI.querySelector('[data-key="'+focus+'"]:not(:disabled)')||$('allyClose');b.focus({preventScroll:true});}}
$('allyClose').addEventListener('click',closeMenu);
allyUI.addEventListener('pointerdown',e=>{if(e.target===allyUI){e.preventDefault();closeMenu();}});
$('allyOrders').addEventListener('click',e=>{if(wheelOpen)closeWheel();else openWheel(false);e.currentTarget.blur();});
$('allyGear').addEventListener('click',e=>{toggleAlly();if(e.detail&&!menu)e.currentTarget.blur();});
function resetAlly(){clearTask();closeWheel();ally.order='follow';ally.task='Following';ally.down=ally.hurtT=ally.hit=ally.cool=ally.swing=ally.calm=ally.checkT=ally.mendT=0;ally.fighting=false;ally.target=null;
 for(const b of allyShots){b.on=false;b.g.visible=false;}for(const f of foes)f.mark=false;
 dressAlly();ally.hp=ally.stats.hp;const [x,z]=safeBeside();ally.g.position.set(x,0,z);ally.post.copy(ally.g.position);familiar.root.position.set(x,1.8,z);familiar.zone=zone;allyHudKey='';}
function updateCompanions(dt){if(!frozen()){updateAlly(dt);updateAllyShots(dt);poseAlly(dt);}if(wheelOpen&&(over||menu||talking))closeWheel();updateFamiliar(dt);updateAllyHud();}
dressAlly();ally.hp=ally.stats.hp;

// ================= DEBUG HELPERS =================
const spawned=[];
function spawnEnemy(kind,x,z){if(!['sprout','shell','blossom','warden'].includes(kind))return null;const h=hero.root.position;x=Number.isFinite(x)?x:h.x+Math.sin(hero.root.rotation.y)*6;z=Number.isFinite(z)?z:h.z+Math.cos(hero.root.rotation.y)*6;
 let f=spawned.find(o=>!o.on&&(o.kind||'sprout')===kind);const camp={name:'Test spawn',x,z,tier:1,members:[]};
 if(!f){if(spawned.length>=12)return null;f=buildFoe(kind);armFoe(f,1);addFoe(f,camp,x,z);spawned.push(f);}else{f.camp=camp;f.home.set(x,0,z);}
 wake(f);return f;}
function bossPhase(n){if(!boss.on||boss.dead)wake(boss);n=Math.max(1,Math.min(3,n|0));boss.g.scale.setScalar(1);boss.state='chase';clearEncounter();bossReset(boss);
 const h=hero.root.position;if(hyp(h.x-ARENA.x,h.z-ARENA.z)>10){h.set(ARENA.x,0,ARENA.z+8);camPos.copy(h);motion.prev.copy(h);}
 boss.engaged=true;boss.phase_=n;boss.hp=Math.round(boss.max*[1,.66,.33][n-1]);boss.state='roar';boss.t=boss.invuln=1;
 bossAura.material.color.setHex([0x8dff7a,0xffa63d,0xff4f5e][n-1]);return n;}
function setLevel(n){hero_.level=Math.max(1,Math.min(MAX_LEVEL,n|0));hero_.xp=0;hp=maxHp();return hero_.level;}
mountWeapon();dressArmour();
// ================= SOUNDSCAPE: FOOTSTEPS AND AMBIENCE =================
let amb=null,stepAcc=.75,stillT=0,rushed=false,mixT=0,birdT=.5,cricketT=1,crackT=.2,steps=0,lastSurface='';
const stepPrev=new THREE.Vector3(SPAWN.x,0,SPAWN.z),STRIDE=1.5,PLAZA=12;
const FOUNTAIN={x:-5,z:38},FORGE={x:-12,z:42},MILL={x:7,z:16},STONE_PATHS=PATHS.filter(p=>p.stone);
const ZONE_MIX={
 'Oakhaven':        {breeze:.26,tone:1000,leaves:.034,draft:0,  air:0,  birds:1},
 'Fernhollow':      {breeze:.24,tone:950, leaves:.030,draft:0,  air:0,  birds:1},
 'Silverpond Lake': {breeze:.18,tone:1150,leaves:.014,draft:0,  air:.14,birds:.6},
 'Whispering Woods':{breeze:.18,tone:560, leaves:.095,draft:0,  air:0,  birds:1},
 'Northern Ruins':  {breeze:.17,tone:620, leaves:.012,draft:.24,air:0,  birds:.3},
 'Open meadow':     {breeze:.28,tone:1000,leaves:.034,draft:0,  air:0,  birds:.85}};
const zoneAt=(x,z)=>{for(const r of REGIONS)if(r.test(x,z))return r.name;return 'Open meadow';};
const vary=(v,by)=>v*(1+(Math.random()*2-1)*by);
const fall=(d,near,far)=>d<=near?1:d>=far?0:(1-(d-near)/(far-near))**2;

// short sounds that tear their own nodes down when they finish
function envelope(out,peak,t,attack,len){const g=ac.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,peak),t+attack);g.gain.exponentialRampToValueAtTime(.0001,t+len);g.connect(out);return g;}
function blip(out,type,f0,f1,len,peak,delay=0){const t=ac.currentTime+delay,o=ac.createOscillator(),g=envelope(out,peak,t,.006,len);o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+len);o.connect(g);o.onended=()=>{o.disconnect();g.disconnect();};o.start(t);o.stop(t+len+.02);}
function burst(out,kind,freq,q,len,peak,delay=0,attack=.004){const t=ac.currentTime+delay,n=ac.createBufferSource(),f=ac.createBiquadFilter(),g=envelope(out,peak,t,attack,len);n.buffer=noise;f.type=kind;f.frequency.value=freq;f.Q.value=q;n.connect(f);f.connect(g);n.onended=()=>{n.disconnect();f.disconnect();g.disconnect();};n.start(t,Math.random()*1.5);n.stop(t+len+.02);}

// ---- footsteps ----
const stoneAt=(x,z)=>hyp(x-SAFE.x,z-SAFE.z)<PLAZA||STONE_PATHS.some(p=>p.line.some(q=>hyp(x-q[0],z-q[1])<p.w/2));
function surfaceAt(x,z){return onDock(x,z)?'wood':stoneAt(x,z)?'stone':pathDist(x,z)<1.3?'dirt':lakeDist(x,z)<3?'sand':'grass';}
const STEP={
 wood: (v,p,c)=>{blip(sfxBus,'triangle',175*p,105*p,.11,.17*v);burst(sfxBus,'bandpass',560*c,3.5,.07,.34*v);},
 stone:(v,p,c)=>{burst(sfxBus,'highpass',2300*c,.7,.035,.15*v,0,.002);blip(sfxBus,'triangle',1350*p,800*p,.03,.055*v);},
 dirt: (v,p,c)=>{burst(sfxBus,'lowpass',950*c,.8,.09,.30*v);burst(sfxBus,'bandpass',2400*c,1.2,.04,.05*v,.018);},
 sand: (v,p,c)=>{burst(sfxBus,'bandpass',1500*c,.7,.15,.19*v,0,.03);},
 grass:(v,p,c)=>{burst(sfxBus,'bandpass',3300*c,.8,.11,.12*v,0,.014);burst(sfxBus,'lowpass',420*c,.7,.07,.16*v);}};
function footstep(){const p=hero.root.position;lastSurface=surfaceAt(p.x,p.z);steps++;
 if(!ac||muted||ac.state!=='running')return;
 STEP[lastSurface](vary(sneaking()?.4:1,.18),vary(1,.12),vary(1,.15));}
function updateSteps(raw){const p=hero.root.position,moved=hyp(p.x-stepPrev.x,p.z-stepPrev.z),rushing=dashT>0||galeT>0;stepPrev.copy(p);
 // a jump of more than a unit in one frame is a teleport, never a stride
 if(!over&&!frozen()&&!rushing&&!rushed&&moved>.008&&moved<1){stillT=0;stepAcc+=moved;if(stepAcc>=STRIDE){stepAcc-=STRIDE;footstep();}}
 else if((stillT+=raw)>.25)stepAcc=.75;
 rushed=rushing;}

// ---- ambience ----
function startAmbience(){if(amb||!ac||ac.state!=='running')return;
 const t=ac.currentTime,gate=ac.createGain(),bus=ac.createGain();bus.connect(gate);gate.connect(ambBus);gate.gain.value=document.hidden?0:1;
 bus.gain.setValueAtTime(0,t);bus.gain.setTargetAtTime(1,t,.9);
 const lfo=(rate,depth,param)=>{const o=ac.createOscillator(),g=ac.createGain();o.frequency.value=rate;g.gain.value=depth;o.connect(g);g.connect(param);o.start();};
 // noise -> filter -> swell -> level -> bus
 const layer=(kind,freq,q,speed,swellRate=0,swellDepth=0,sweep=0,sweepRate=.1)=>{const src=ac.createBufferSource(),f=ac.createBiquadFilter(),swell=ac.createGain(),g=ac.createGain();
  src.buffer=noise;src.loop=true;src.playbackRate.value=speed;f.type=kind;f.frequency.value=freq;f.Q.value=q;g.gain.value=0;swell.gain.value=1-swellDepth;
  if(swellRate)lfo(swellRate,swellDepth,swell.gain);if(sweep)lfo(sweepRate,sweep,f.frequency);
  src.connect(f);f.connect(swell);swell.connect(g);g.connect(bus);src.start(t,Math.random()*1.9);return {f,g,v:0};};
 amb={bus,gate,duck:1,layers:{
  breeze:layer('lowpass',700,.5,.87,.09,.25,140,.07),
  leaves:layer('bandpass',2900,.8,1.13,.23,.45,500,.17),
  draft: layer('bandpass',430,7,.93,.13,.4,120,.11),
  air:   layer('lowpass',1100,.5,1.07,.16,.35),
  lap:   layer('bandpass',620,.9,.79,.34,.75,200,.34),
  fountain:layer('bandpass',2500,1.1,1.21,7.3,.25,600,3.1),
  forge: layer('lowpass',130,1.2,.71,2.6,.3),
  mill:  layer('bandpass',480,1.6,.97,.5,.8,220,.5),
  fire:  layer('lowpass',340,.8,.83,5.1,.35)}};}
function aim(name,value,tc){const l=amb.layers[name];if(Math.abs(l.v-value)<.0008&&!(value===0&&l.v))return;l.v=value;l.g.gain.setTargetAtTime(value,ac.currentTime,tc);}
function updateAmbience(dt){if(!amb||muted||ac.state!=='running')return;
 const h=hero.root.position,zone=zoneAt(h.x,h.z),mix=ZONE_MIX[zone],night=now_.stars;
 const near=spot=>hyp(h.x-spot.x,h.z-spot.z);
 let camp=1e9,fireAt=null;for(const c of campsites){const d=near(c);if(d<camp){camp=d;fireAt=c;}}
 const fire=fireAt?fall(camp,1.2,11):0;
 if((mixT-=dt)<=0){mixT=.1;
  aim('breeze',mix.breeze*(1-.3*night),1.3);aim('leaves',mix.leaves,1.3);aim('draft',mix.draft,1.6);aim('air',mix.air,1.3);
  if(amb.tone!==mix.tone){amb.tone=mix.tone;amb.layers.breeze.f.frequency.setTargetAtTime(mix.tone,ac.currentTime,1.3);}
  aim('lap',.20*fall(Math.max(0,lakeDist(h.x,h.z)),1,16),.35);
  aim('fountain',.055*fall(near(FOUNTAIN),2.5,13),.25);
  aim('forge',.34*fall(near(FORGE),2,11),.25);
  aim('mill',.11*fall(near(MILL),3,18),.3);
  aim('fire',.20*fire,.25);
  // the outdoors steps back while there is a fight
  const duck=over?.5:boss.engaged||threatened()?.5:1;if(duck!==amb.duck){amb.duck=duck;amb.bus.gain.setTargetAtTime(duck,ac.currentTime,duck<1?.25:1.5);}}
 const out=amb.bus;
 if((birdT-=dt)<=0){birdT=4+Math.random()*7;const day=(1-night)*mix.birds;
  if(Math.random()<day){const base=3000+Math.random()*1500,n=4+(Math.random()*4|0),loud=vary(.032,.3)*day;let at=0;
   for(let i=0;i<n;i++){const f=vary(base,.12),up=i%2?.62:1.55;blip(out,'sine',f,f*up,.028+Math.random()*.022,loud,at);at+=.038+Math.random()*.04;}}}
 if((cricketT-=dt)<=0){cricketT=.55+Math.random()*.6;
  if(night>.05){const f=vary(4300,.05),n=3+(Math.random()*2|0);for(let i=0;i<n;i++)blip(out,'sine',f,f*.99,.038,.013*night,i*.056);}}
 if((crackT-=dt)<=0){crackT=.05+Math.random()*.3;
  if(fire>0){burst(out,'highpass',1500+Math.random()*2500,.8,.008+Math.random()*.016,vary(.09,.6)*fire,0,.001);
   if(Math.random()<.07){burst(out,'lowpass',950,.9,.07,.26*fire,.02,.002);blip(out,'sine',190,70,.08,.12*fire,.02);}}}}
function updateSound(dt,raw){updateSteps(raw);updateAmbience(raw);}
document.addEventListener('visibilitychange',()=>{if(master){const m=master.gain,n=ac.currentTime;m.cancelScheduledValues(n);m.setValueAtTime(m.value,n);m.setTargetAtTime(masterLevel(),n,.08);}if(!amb)return;const t=ac.currentTime,g=amb.gate.gain;g.cancelScheduledValues(t);g.setValueAtTime(g.value,t);g.setTargetAtTime(document.hidden?0:1,t,document.hidden?.08:.5);
 if(!document.hidden&&ac.state!=='running')ac.resume().catch(()=>{});});
const soundDebug={surfaceAt,footstep,get steps(){return steps;},get surface(){return lastSurface;},get levels(){return amb?Object.fromEntries(Object.entries(amb.layers).map(([k,l])=>[k,l.v])):null;},get duck(){return amb?amb.duck:null;}};
new ResizeObserver(()=>document.body.style.setProperty('--bar',$('bar').offsetHeight+'px')).observe($('bar'));
new ResizeObserver(()=>document.body.style.setProperty('--hud',$('hud').offsetHeight+'px')).observe($('hud'));
// ================= SAVE SYSTEM (schema version 1) =================
// One plain-JSON snapshot. Storage, import and migration all pass through readSave().
const SAVE_KEY='paleKeeperSave',BACKUP_KEY='paleKeeperSave.backup',LEGACY_KEY='paleKeeperSaveV1',SAVE_APP='pale-keeper',SAVE_VERSION=2,CAMP_CAP=3;
let loading=false,ready=false,holdSave=false,saveWarned=false,lastSave='';
const whole=(v,max)=>Number.isFinite(v)?Math.max(0,Math.min(max,Math.floor(v))):0;
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v),objOf=v=>isObj(v)?v:{},listOf=v=>Array.isArray(v)?v:[];
const within=(v,lo,hi,d)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):d;
const coord=(v,d)=>within(v,-BOUND+.5,BOUND-.5,d);
const r2=v=>Math.round(v*100)/100;
const pick=(v,list,d)=>list.includes(v)?v:d;
const talkers=()=>[...SPECIALISTS,...VILLAGERS];

// ---- snapshot: numbers, strings, arrays and plain objects only
function saveData(){const p=hero.root.position,A=ally,F=familiar.root.position,fallen=over;
 const names=map=>{const o={};for(const [who,n] of map)if(who&&who.name)o[who.name]=n;return o;};
 const campIndex=c=>c?campsites.indexOf(c):-1;
 return {app:SAVE_APP,version:SAVE_VERSION,savedAt:new Date().toISOString(),
  player:{x:r2(fallen?SPAWN.x:p.x),z:r2(fallen?SPAWN.z:p.z),facing:r2(fallen?SPAWN.facing:hero.root.rotation.y),hp:fallen?maxHp():Math.max(1,Math.round(hp)),level:hero_.level,xp:hero_.xp,bossKills:hero_.kills,best,sneak:!!sneakToggle,
   buffs:Object.fromEntries(Object.entries(activeBuffs).map(([k,v])=>[k,r2(Math.max(0,v))]))},
  gold,inventory:{...resources},owned:{weapons:[...owned.weapons],armour:[...owned.armour],spells:[...owned.spells]},
  equipped:{...equipped},spellSlots:[...spellSlots],
  quest:questData(),
  world:{time:tod.index,clock:r2(tod.t),zone:zoneAt(p.x,p.z),
   camps:campsites.map(c=>({x:r2(c.x),z:r2(c.z),a:r2(c.a),by:c.by||'keeper'})),
   nodes:RESOURCES.filter(n=>n.away>0).map(n=>({x:r2(n.x),z:r2(n.z),type:n.type,left:Math.ceil(n.away)})),
   foeCamps:CAMPS.map(c=>({name:c.name,timer:r2(Math.max(0,c.timer||0)),down:c.members.map((f,i)=>!f.on||f.dead?i:-1).filter(i=>i>=0)})).filter(c=>c.down.length),
   visits:names(visits),lines:names(lineNo)},
  follower:{id:ALLY_ID,stance:A.stance,order:A.order,x:r2(A.g.position.x),z:r2(A.g.position.z),facing:r2(A.g.rotation.y),
   hp:r2(Math.max(0,A.hp)),down:r2(Math.max(0,A.down)),revive:r2(Math.max(0,A.revive||0)),
   gear:{weapon:A.gear.weapon,armour:A.gear.armour},
   // gathered goods go straight into the keeper's pack; the satchel only tallies the current trip
   satchel:{count:A.got},
   post:{x:r2(A.post.x),z:r2(A.post.z)},
   task:{timer:r2(Math.max(0,A.timer)),collect:r2(Math.max(0,A.order==='hunt'?A.work:0)),camp:campIndex(A.camp),
    node:A.node?{x:r2(A.node.x),z:r2(A.node.z),type:A.node.type}:null,
    spot:A.spot?{x:r2(A.spot.x),z:r2(A.spot.z),a:r2(A.spot.a),build:!!A.spot.build}:null}},
  familiar:{x:r2(F.x),y:r2(F.y),z:r2(F.z)},
  lanterns:{lit:[...paleLit],seen:[...paleSeen]}};}

// ---- validation and migration: returns a complete, safe version-1 object or an error
function legacyToV1(d){const a=objOf(d.ally);
 return {app:SAVE_APP,version:1,player:{hp:d.hp,level:d.level,xp:d.xp,bossKills:d.bossKills,best:d.best},gold:d.gold,inventory:d.resources,owned:d.owned,equipped:d.equipped,spellSlots:d.slots,quest:d.quest,
  world:{time:d.time,camps:d.camps},follower:{stance:a.stance,gear:{weapon:a.weapon,armour:a.armour}}};}
function normalize(raw){
 const fail=error=>({ok:false,error});
 if(!isObj(raw))return fail('That is not a Pale Keeper save.');
 let from=SAVE_VERSION,d=raw;
 if(raw.app===undefined&&raw.version===undefined&&raw.v===1&&Number.isFinite(raw.gold)){d=legacyToV1(raw);from=0;}
 else if(raw.app!==SAVE_APP)return fail('That is not a Pale Keeper save.');
 else if(!Number.isInteger(raw.version)||raw.version<1)return fail('This save has no readable version number.');
 else if(raw.version>SAVE_VERSION)return {ok:false,newer:true,error:'This save comes from a newer build (version '+raw.version+').'};
 else from=raw.version;
 const P=objOf(d.player),W=objOf(d.world),F=objOf(d.follower),T=objOf(F.task);
 const level=Math.max(1,whole(P.level,MAX_LEVEL));
 const owns={};for(const [k,table,base] of [['weapons',WEAPONS,'lantern'],['armour',ARMOUR,'traveler'],['spells',SPELLS,'tornado']]){
  owns[k]=[base];for(const id of listOf(objOf(d.owned)[k]))if(typeof id==='string'&&has(table,id)&&!owns[k].includes(id))owns[k].push(id);}
 const E=objOf(d.equipped),weapon=owns.weapons.includes(E.weapon)&&!WEAPONS[E.weapon].allyOnly?E.weapon:'lantern',armour=owns.armour.includes(E.armour)?E.armour:'traveler';
 const S=listOf(d.spellSlots),slot0=owns.spells.includes(S[0])?S[0]:'tornado',slot1=owns.spells.includes(S[1])&&S[1]!==slot0?S[1]:null;
 const inv={},I=objOf(d.inventory);for(const k in resources)inv[k]=whole(I[k],9999);
 const buffs={},B=objOf(P.buffs);for(const k in activeBuffs)buffs[k]=within(B[k],0,120,0);
 const G=objOf(F.gear),gear={weapon:owns.weapons.includes(G.weapon)&&G.weapon!==weapon?G.weapon:null,armour:owns.armour.includes(G.armour)&&G.armour!==armour?G.armour:null};
 const point=o=>isObj(o)&&Number.isFinite(o.x)&&Number.isFinite(o.z)&&Math.abs(o.x)<BOUND&&Math.abs(o.z)<BOUND;
 const counts=map=>{const o={};for(const [k,v] of Object.entries(objOf(map)))if(talkers().some(t=>t.name===k))o[k]=whole(v,9999);return o;};
 const sx=coord(P.x,SPAWN.x),sz=coord(P.z,SPAWN.z);
 return {ok:true,from,data:{app:SAVE_APP,version:SAVE_VERSION,savedAt:typeof d.savedAt==='string'?d.savedAt:null,
  player:{x:sx,z:sz,facing:within(P.facing,-7,7,SPAWN.facing),hp:Number.isFinite(P.hp)&&P.hp>0?Math.min(P.hp,99999):null,level,
   xp:level>=MAX_LEVEL?0:whole(P.xp,xpNeed(level)-1),bossKills:whole(P.bossKills,99999),best:whole(P.best,999999),sneak:P.sneak===true,buffs},
  gold:whole(d.gold,999999),inventory:inv,owned:owns,equipped:{weapon,armour},spellSlots:[slot0,slot1],
  quest:questClean(d.quest),
  world:{time:whole(W.time,2),clock:within(W.clock,0,600,0),
   camps:listOf(W.camps).filter(c=>point(c)&&Number.isFinite(c.a)).slice(0,CAMP_CAP).map(c=>({x:c.x,z:c.z,a:c.a,by:pick(c.by,['keeper','follower'],'keeper')})),
   nodes:listOf(W.nodes).filter(point).slice(0,100).map(n=>({x:n.x,z:n.z,left:within(n.left,0,90,0)})),
   foeCamps:listOf(W.foeCamps).filter(c=>isObj(c)&&CAMPS.some(k=>k.name===c.name)).map(c=>({name:c.name,timer:within(c.timer,0,150,0),down:listOf(c.down).filter(i=>Number.isInteger(i)&&i>=0&&i<64)})),
   visits:counts(W.visits),lines:counts(W.lines)},
  follower:{id:ALLY_ID,stance:pick(F.stance,STANCES,'defensive'),order:pick(F.order,Object.keys(ORDERS),'follow'),
   x:coord(F.x,null),z:coord(F.z,null),facing:within(F.facing,-7,7,0),hp:Number.isFinite(F.hp)?Math.max(0,F.hp):null,
   down:within(F.down,0,DOWN_TIME,0),revive:within(F.revive,0,2.4,0),gear,satchel:{count:whole(objOf(F.satchel).count,GATHER_CAP)},
   post:point(F.post)?{x:F.post.x,z:F.post.z}:null,
   task:{timer:within(T.timer,0,HUNT_TIME,0),collect:within(T.collect,0,5,0),camp:Number.isInteger(T.camp)&&T.camp>=0&&T.camp<CAMP_CAP?T.camp:-1,
    node:point(T.node)&&(T.node.type==='wood'||T.node.type==='herb')?{x:T.node.x,z:T.node.z,type:T.node.type}:null,
    spot:point(T.spot)&&Number.isFinite(T.spot.a)?{x:T.spot.x,z:T.spot.z,a:T.spot.a,build:T.spot.build===true}:null}},
  familiar:point(d.familiar)?{x:d.familiar.x,y:within(d.familiar.y,.5,4,1.8),z:d.familiar.z}:null,
  lanterns:{lit:lanternIds(objOf(d.lanterns).lit),seen:lanternIds(objOf(d.lanterns).seen)}}};}
function lanternIds(list){return PALE.map(L=>L.id).filter(id=>listOf(list).includes(id));}
function readSave(text){if(typeof text!=='string'||!text.trim())return {ok:false,error:'There is no save text here.'};
 if(text.length>200000)return {ok:false,error:'That file is too large to be a save.'};
 let raw;try{raw=JSON.parse(text.replace(/^\uFEFF/,''));}catch{return {ok:false,error:'That is not valid JSON. It may be cut off or edited.'};}
 try{return normalize(raw);}catch(err){return {ok:false,error:'That save could not be read.'};}}

// ---- storage: every access may throw in a private window or a sandboxed preview
function storeGet(key){try{return {ok:true,text:localStorage.getItem(key)};}catch{return {ok:false,text:null};}}
function storeSet(key,text){try{localStorage.setItem(key,text);return true;}catch{return false;}}
function storeDrop(key){try{localStorage.removeItem(key);return true;}catch{return false;}}
let toastT=0;
function toast(text,bad){const el=$('toast');el.textContent=text;el.classList.toggle('bad',!!bad);el.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>{el.hidden=true;},bad?5000:2400);}
function saveGame(manual,reason){
 if(!ready||loading||(holdSave&&manual!==true))return false;
 let ok=false;try{ok=storeSet(SAVE_KEY,JSON.stringify(saveData()));}catch(err){console.warn('Save failed.',err);}
 if(ok){holdSave=false;saveWarned=false;lastSave=manual===true?'manual':reason||'auto';if(manual===true)toast('Game saved.');}
 else if(manual===true||!saveWarned){saveWarned=true;toast('Could not save: browser storage is blocked or full. Export keeps a copy.',true);}
 return ok;}
const autosave=reason=>saveGame(false,reason);

// ---- restore
function clearCamps(){for(const c of campsites){for(const o of c.obstacles)removeObstacle(o);c.obstacles=[];c.fire.visible=c.tent.visible=false;}campsites.length=0;}
const clearSpot=(x,z,r)=>walkable(x,z)&&!blockedAt(x,z,r);
function safeSpawn(x,z){if(clearSpot(x,z,KR))return [x,z];
 for(let r=.6;r<=6;r+=.6)for(let i=0;i<12;i++){const a=i/12*6.283,nx=clampB(x+Math.sin(a)*r),nz=clampB(z+Math.cos(a)*r);if(clearSpot(nx,nz,KR))return [nx,nz];}
 return [SPAWN.x,SPAWN.z];}
// drops everything in flight and puts the world back to a calm, freshly woken state
function clearWorld(){closeConfirm();cancelSpells();restart();queue.length=0;
 for(const n of coins){n.on=false;n.pull=false;n.g.visible=false;}for(const n of loot){n.on=false;n.pull=false;n.g.visible=false;}
 clearCamps();for(const c of CAMPS)c.timer=0;pale.reset();
 for(const f of foes){if(f.temp){dismiss(f);continue;}if(f.boss)continue;wake(f);f.state='idle';f.g.scale.setScalar(1);f.mark=false;}
 resetBoss();for(const b of foeBars)b.el.hidden=true;
 for(const n of RESOURCES){n.away=0;n.g.visible=true;}
 for(const w of wildlife){w.badge.hidden=true;w.on=false;w.g.visible=false;w.state='respawn';spawnBeast(w);}
 visits.clear();lineNo.clear();familiarThreat=false;}
function applyFollower(F,camps){const A=ally,p=A.g.position,h=hero.root.position;
 A.gear.weapon=F.gear.weapon;A.gear.armour=F.gear.armour;A.stance=F.stance;A.down=0;A.hp=A.stats.hp;dressAlly();clearTask();
 let order=F.order,lost=false;const T=F.task,post=F.post;
 let [x,z]=F.x===null||F.z===null?safeBeside():[F.x,F.z];
 const anchoredOrder=order==='stay'||order==='camp';
 if(!clearSpot(x,z,.4)||(!anchoredOrder&&!F.down&&hyp(x-h.x,z-h.z)>LEASH))[x,z]=safeBeside();
 p.set(x,0,z);A.g.rotation.y=F.facing;
 const held=post&&clearSpot(post.x,post.z,.4);A.post.set(held?post.x:x,0,held?post.z:z);
 if(order==='wood'||order==='herb'){if(T.node){const n=RESOURCES.find(o=>o.type===order&&o.away<=0&&hyp(o.x-T.node.x,o.z-T.node.z)<.6);if(n)A.node=n;else lost=true;}A.got=F.satchel.count;}
 else if(order==='hunt'){A.timer=T.timer||HUNT_TIME;A.got=F.satchel.count;if(T.collect>0)lost=true;}
 else if(order==='camp'){if(T.camp>=0){if(camps[T.camp])A.camp=camps[T.camp];else lost=true;}
  else if(T.spot&&T.spot.build){if(spotFor(T.spot.x,T.spot.z,.85)&&campsites.length<CAMP_CAP)A.spot={...T.spot};else lost=true;}}
 if(lost)order='follow';
 A.order=order;A.task=order==='stay'?'Holding here':'Following';
 A.down=F.down;A.revive=F.revive;A.hp=A.down>0?0:F.hp===null||F.hp<=0?A.stats.hp:Math.min(F.hp,A.stats.hp);
 if(A.down>0)A.task='Down';allyHudKey='';}
function applySave(d){loading=true;try{
 clearWorld();
 const P=d.player,W=d.world;
 paleLit.clear();paleSeen.clear();for(const id of d.lanterns.lit)paleLit.add(id);for(const id of d.lanterns.seen)paleSeen.add(id);
 gold=d.gold;best=P.best;hero_.level=P.level;hero_.xp=P.xp;hero_.kills=P.bossKills;loadQuests(d.quest);
 for(const k in resources)resources[k]=d.inventory[k];
 for(const k of ['weapons','armour','spells']){owned[k].clear();for(const id of d.owned[k])owned[k].add(id);}
 equipped.weapon=d.equipped.weapon;equipped.armour=d.equipped.armour;spellSlots[0]=d.spellSlots[0];spellSlots[1]=d.spellSlots[1];
 mountWeapon();dressArmour();hp=P.hp===null?maxHp():Math.min(maxHp(),Math.max(1,P.hp));
 for(const k in activeBuffs)activeBuffs[k]=P.buffs[k];sneakToggle=P.sneak;
 setTimeOfDay(W.time,true);tod.t=Math.min(W.clock,DAY[tod.index]-1);
 const camps=W.camps.map(c=>{const tx=c.x+Math.sin(c.a)*2.3,tz=c.z+Math.cos(c.a)*2.3;
  if(campsites.length>=CAMP_CAP||!spotFor(c.x,c.z,.85)||!spotFor(tx,tz,1.2))return null;const s=pitchCamp(c.x,c.z,c.a);s.by=c.by;return s;});
 for(const n of W.nodes){if(n.left<=0)continue;const node=RESOURCES.find(o=>o.away<=0&&hyp(o.x-n.x,o.z-n.z)<.6);if(node){node.away=n.left;node.g.visible=false;}}
 for(const k of W.foeCamps){const c=CAMPS.find(o=>o.name===k.name);if(!c)continue;for(const i of k.down)if(c.members[i])dismiss(c.members[i]);c.timer=k.timer;}
 for(const t of talkers()){if(t.name in W.visits)visits.set(t,W.visits[t.name]);if(t.name in W.lines)lineNo.set(t,W.lines[t.name]);}
 const [x,z]=safeSpawn(P.x,P.z),h=hero.root;h.position.set(x,0,z);h.rotation.y=P.facing;
 camPos.copy(h.position);motion.prev.copy(h.position);motion.facing=P.facing;
 // arriving is not walking, and arriving somewhere is not discovering it
 stepPrev.copy(h.position);stepAcc=.75;rushed=false;mixT=0;
 zone=pendingZone=zoneAt(x,z);zoneT=0;bannered.set(zone,bannerClock);$('banner').classList.remove('show');$('banner').textContent='';
 applyFollower(d.follower,camps);
 const F=d.familiar;familiar.root.position.set(F?F.x:x,F?F.y:1.8,F?F.z:z);familiar.prev.copy(familiar.root.position);familiar.zone=zone;familiar.lookT=0;
 // a short grace so nothing lands a blow on the first frame
 inv=1.5;
 }finally{loading=false;}}

// ---- boot, load, new game
function loadStored(){let got=storeGet(SAVE_KEY),legacy=false;
 if(!got.ok){toast('Browser storage is blocked here. Use Export to keep your progress.',true);saveWarned=true;return null;}
 if(got.text===null){got=storeGet(LEGACY_KEY);legacy=true;}
 if(got.text===null)return null;
 const r=readSave(got.text);
 if(!r.ok){
  // never write over something this build cannot read
  if(r.newer){holdSave=true;storeSet(BACKUP_KEY,got.text);toast(r.error+' It has been left untouched; autosave is off.',true);}
  else{const kept=storeSet(BACKUP_KEY,got.text);if(!kept)holdSave=true;toast('Your saved game could not be read.'+(kept?' A copy was set aside.':' It has been left untouched.'),true);}
  console.warn('Saved progress could not be read:',r.error);return null;}
 r.legacy=legacy||r.from===0;
 // keep the pre-upgrade text once, in case this build ever needs to be rolled back
 if(r.from<2&&storeGet(SAVE_KEY+'.v1').text===null)storeSet(SAVE_KEY+'.v1',got.text);return r;}
function loadGame(){const r=loadStored();if(!r)return false;
 try{applySave(r.data);}catch(err){holdSave=true;console.warn('Saved progress could not be applied.',err);toast('Your saved game could not be loaded. It has been left untouched.',true);return false;}
 return true;}
function freshData(){return normalize({app:SAVE_APP,version:SAVE_VERSION}).data;}
function resetSave(){const dropped=[SAVE_KEY,LEGACY_KEY].map(storeDrop).every(Boolean);
 const fresh=freshData();fresh.follower.x=fresh.follower.z=null;
 applySave(fresh);holdSave=false;best=0;closeConfirm();resetTips();notice('A fresh journey begins.');
 if(!dropped)toast('New game started, but the old save could not be erased.',true);return true;}

// ---- confirm dialog
const confirmEl=$('confirm');let armT=0,confirmFrom=null;
function askReset(){confirmFrom=document.activeElement;confirmEl.hidden=false;const b=$('eraseYes');b.disabled=true;clearTimeout(armT);armT=setTimeout(()=>{b.disabled=false;},600);$('eraseNo').focus();}
function closeConfirm(){if(confirmEl.hidden)return;clearTimeout(armT);confirmEl.hidden=true;if(confirmFrom&&confirmFrom.isConnected&&!confirmFrom.disabled&&confirmFrom.getClientRects().length)confirmFrom.focus();}
$('eraseNo').addEventListener('click',closeConfirm);$('eraseYes').addEventListener('click',resetSave);
for(const id of ['resetBag','resetOver'])$(id).addEventListener('click',askReset);

// ---- save menu
const saveUI=$('saveUI'),saveText=$('saveText'),saveMsg=$('saveMsg'),saveBox=$('saveBox'),saveFile=$('saveFile');
let saveMode='';
function saveSay(text,good){saveMsg.textContent=text;saveMsg.classList.toggle('good',!!good);}
function setSaveMode(mode){saveMode=mode;saveBox.hidden=!mode;const out_=mode==='export';
 $('saveCopy').hidden=$('saveDownload').hidden=!out_;$('saveApply').hidden=$('savePick').hidden=out_;saveText.readOnly=out_;
 saveText.placeholder=out_?'':'Paste save text here';if(!out_)saveText.value='';}
function renderSave(){const got=storeGet(SAVE_KEY),r=got.text?readSave(got.text):null;
 $('saveInfo').textContent=!got.ok?'Browser storage is blocked here. Export and Import still work.':!got.text?'No saved game yet.':r.ok?'Last saved '+(r.data.savedAt?new Date(r.data.savedAt).toLocaleString():'at an unknown time')+' · Level '+r.data.player.level+(holdSave?' · autosave off':''):'The stored save cannot be read.';
 $('saveLoad').disabled=!(r&&r.ok)&&!(got.ok&&got.text===null&&storeGet(LEGACY_KEY).text);}
function openSaves(){if(over||talking)return false;closeWheel();if(menu)closeMenu();openMenu('save',()=>{setSaveMode('');saveSay('');});return true;}
function fileName(){const d=new Date(),p=n=>String(n).padStart(2,'0');return 'pale-keeper-save-'+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'-'+p(d.getHours())+p(d.getMinutes())+p(d.getSeconds())+'.json';}
function download(){try{const url=URL.createObjectURL(new Blob([saveText.value],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=fileName();document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);return true;}catch{return false;}}
function exportSave(){setSaveMode('export');saveText.value=JSON.stringify(saveData(),null,1);
 saveSay(download()?'Download started. If no file appears, use Copy text.':'Downloads are blocked here. Use Copy text.',true);}
async function copySave(){let ok=false;try{await navigator.clipboard.writeText(saveText.value);ok=true;}catch{}
 if(!ok){saveText.focus();saveText.select();try{ok=document.execCommand('copy');}catch{}}
 saveSay(ok?'Save text copied.':'Copy is blocked. The text is selected: copy it by hand.',ok);}
function importSave(text){const r=readSave(text);
 if(!r.ok){saveSay(r.error+' Your current game is unchanged.');return false;}
 const before=saveData();
 try{if(menu)closeMenu();applySave(r.data);}catch(err){console.warn('Import failed.',err);applySave(normalize(before).data);openSaves();saveSay('That save could not be applied. Your current game is unchanged.');return false;}
 holdSave=false;const kept=autosave('import');toast(kept?'Save imported.':'Save imported, but it could not be stored here.',!kept);return true;}
$('bagSaves').addEventListener('click',openSaves);
$('saveNow').addEventListener('click',()=>{setSaveMode('');const ok=saveGame(true);renderSave();saveSay(ok?'Saved.':'Could not save here. Export keeps a copy.',ok);});
$('saveLoad').addEventListener('click',()=>{const r=loadStored();if(!r){saveSay('There is no readable save to load.');return;}closeMenu();applySave(r.data);toast('Save loaded.');});
$('saveExport').addEventListener('click',exportSave);
$('saveImport').addEventListener('click',()=>{setSaveMode('import');saveSay('Choose a file or paste the text. Loading replaces your current game.',true);saveText.focus();});
$('saveCopy').addEventListener('click',copySave);
$('saveDownload').addEventListener('click',()=>saveSay(download()?'Download started.':'Downloads are blocked here. Use Copy text.',true));
$('saveApply').addEventListener('click',()=>importSave(saveText.value));
$('savePick').addEventListener('click',()=>{saveFile.value='';saveFile.click();});
saveFile.addEventListener('change',()=>{const f=saveFile.files&&saveFile.files[0];if(!f)return;
 if(f.size>200000){saveSay('That file is too large to be a save. Your current game is unchanged.');return;}
 const rd=new FileReader();rd.onload=()=>{saveText.value=String(rd.result);importSave(saveText.value);};rd.onerror=()=>saveSay('That file could not be opened.');rd.readAsText(f);});
$('saveClose').addEventListener('click',closeMenu);
saveUI.addEventListener('pointerdown',e=>{if(e.target===saveUI){e.preventDefault();closeMenu();}});
addEventListener('pagehide',()=>autosave('pagehide'));addEventListener('beforeunload',()=>{autosave('unload');});
document.addEventListener('visibilitychange',()=>{if(document.hidden)autosave('hidden');});
// ================= COMBAT FEEL =================
const WIND={sprout:.55,shell:.6,blossom:.6,warden:.7},RECOVER={sprout:1,shell:1.4,blossom:1.1,warden:.5},STOP={crit:.06,heavy:.075,kill:.095},
 BUFFER=.13,DODGE_TIME=.32,FLASH_TIME=.1,FLASH_GAP=.51,AGGRO={spread:.18,margin:.25,hold:1.5};
let heroStop=0,bufSwipe=0,bufDash=0,slipAt=-9,hurtAt=-99;
function updateBuffers(raw){if(over||frozen()||wheelOpen||!confirmEl.hidden){bufSwipe=bufDash=0;return;}
 if(bufDash>0){const left=bufDash-raw;bufDash=0;doDash();if(!(dashT>0))bufDash=Math.max(0,left);}
 if(bufSwipe>0){const left=bufSwipe-raw,was_=swing;bufSwipe=0;if(cd.swipe<=0)doSwipe();if(swing===was_)bufSwipe=Math.max(0,left);}}

// ---- Combat Comfort
const COMFORT={full:{label:'Full',shake:1,flash:1},reduced:{label:'Reduced',shake:.4,flash:.4},off:{label:'Off',shake:0,flash:0}},COMFORT_KEY='paleKeeperComfort';
let comfort='full';try{const c=localStorage.getItem(COMFORT_KEY);if(Object.hasOwn(COMFORT,c))comfort=c;}catch{}
function setComfort(next){if(!Object.hasOwn(COMFORT,next))return comfort;comfort=next;$('comfort').textContent='Combat Comfort: '+COMFORT[next].label;try{localStorage.setItem(COMFORT_KEY,next);}catch{}return comfort;}
$('comfort').addEventListener('click',()=>{const k=Object.keys(COMFORT);setComfort(k[(k.indexOf(comfort)+1)%k.length]);});
setComfort(comfort);

// ---- camera kick: 0.2 to 0.5 seconds by weight, fading to nothing
let shakeAmp=0,shakeT=0,shakeDur=.3,shakeSeen=0;
function stepShake(raw){if(shake>shakeSeen){shakeAmp=shake;shakeDur=shakeT=Math.max(.2,Math.min(.5,.2+shake*.6));}
 shakeT=Math.max(0,shakeT-raw);shake=shakeSeen=shakeAmp*shakeT/shakeDur;return shake;}

// ---- hit flash and dodge tint. Each body owns its materials, so one flash never reaches another
function skinsOf(who){if(who.skins)return who.skins;const set=new Set(),skip=new Set(),root=who===hero?hero.body:who===ally?ally.g:who.b;
 if(who===hero)skip.add(hero.weaponSocket);if(who===ally){skip.add(ally.sockets.handR);skip.add(ally.sockets.handL);}
 const walk=o=>{if(skip.has(o))return;if(o.isMesh&&o.material.isMeshToonMaterial)set.add(o.material);for(const c of o.children)walk(c);};walk(root);
 return who.skins=[...set].map(m=>({m,base:m.emissive.clone()}));}
function flashOn(who){if(!COMFORT[comfort].flash||who.flashLock>0)return;who.flash=FLASH_TIME;who.flashLock=FLASH_GAP;who.flashes=(who.flashes||0)+1;}
function flashOff(who){who.flash=0;if(who.tinted){for(const s of who.skins)s.m.emissive.copy(s.base);who.tinted=false;}}
function tintSkins(who,r,g,b){for(const s of skinsOf(who))s.m.emissive.setRGB(r,g,b);who.tinted=true;}
function flashStep(who,raw){who.flashLock=Math.max(0,(who.flashLock||0)-raw);
 if(who.flash>0){who.flash-=raw;const k=.75*COMFORT[comfort].flash;if(who.flash>0){tintSkins(who,k,k*.95,k*.85);return;}}
 if(who===hero&&dodge>0&&!over){const k=Math.min(1,dodge/.12);tintSkins(who,.08*k,.3*k,.5*k);return;}
 if(who.tinted)flashOff(who);}

// ---- knockback, walked in small steps so nothing passes through a wall or into the lake
const heroPush=new THREE.Vector3(),allyPush=new THREE.Vector3();
function shove(v,p,fx,fz,power){if(!Number.isFinite(fx))return;v.set(p.x-fx,0,p.z-fz);if(v.lengthSq()<1e-4)return;v.normalize().multiplyScalar(power);}
function knock(p,v,dt,rad){if(v.lengthSq()<.01){v.set(0,0,0);return;}
 const n=Math.max(1,Math.ceil(v.length()*dt/.15));for(let i=0;i<n;i++){const px=p.x,pz=p.z;p.x+=v.x*dt/n;p.z+=v.z*dt/n;pushOut(p,rad);dryStep(p,px,pz);p.x=clampB(p.x);p.z=clampB(p.z);}
 v.multiplyScalar(Math.pow(.002,dt));}

// ---- telegraphs: pooled, and read straight from enemy state, so a stagger, death or load clears them
const glints=[];
{ const spark=new THREE.SpriteMaterial({map:softTex,color:0xfff2b0,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});spark.userData.outlineParameters={visible:false};
 for(let i=0;i<8;i++){const s=new THREE.Sprite(spark);s.visible=false;scene.add(s);glints.push(s);}}
let glintN=0;
function glint(f,up,ahead,k){const s=glints[glintN];if(!s||k<.55)return;glintN++;const a=f.g.rotation.y,p=f.g.position;s.visible=true;s.position.set(p.x+Math.sin(a)*ahead,p.y+up,p.z+Math.cos(a)*ahead);s.scale.setScalar(.14+Math.sin((k-.55)/.45*Math.PI)*.34);}
const WINDING={windup:1,slam:1,sweep:1,aim:1};
function telegraphs(){glintN=0;const h=hero.root.position,ha=hero.root.rotation.y;
 for(let i=0;i<foes.length;i++){const f=foes[i],w=live(f)&&f.g.visible&&!over&&WINDING[f.state];
  if(!w){f.told=false;if(f.b.rotation.x&&!f.boss)f.b.rotation.x=0;continue;}
  const p=f.g.position,a=f.g.rotation.y;
  if(!f.told){f.told=true;const dx=p.x-h.x,dz=p.z-h.z,d=hyp(dx,dz),off=Math.abs(Math.atan2(Math.sin(Math.atan2(dx,dz)-ha),Math.cos(Math.atan2(dx,dz)-ha)));
   if(d<16)sfx('tell');if((off>.9&&d<14)||(off>1.57&&d<5)){familiar.alert=1.4;familiar.alertAt=f;familiar.alerts=(familiar.alerts||0)+1;}}
  if(f.boss){glint(f,2.3,1,1-Math.max(0,f.t)/(f.span||1));continue;}
  const kind=f.kind||'sprout',k=Math.max(0,Math.min(1,1-f.t/WIND[kind]));
  // a rear-back of the whole body: there are no joints to cross
  f.b.rotation.x=-k*.2;
  if(kind==='sprout'){if(f.elder)glint(f,1.3,1,k);else glint(f,.6,.5,k);}
  else if(kind==='shell')glint(f,.5,.98,k);else if(kind==='warden')glint(f,2.2,.1,k);
  else glint(f,.66,.5,k);}
 for(let i=glintN;i<glints.length;i++)glints[i].visible=false;
 drawWards();}

// ---- the shoulder familiar's glance: a colour shift and one soft pulse, nothing more
const famWarn=new THREE.Color(0xffa63d);let famBase=null;
function familiarTint(F){if(!famBase)famBase={halo:F.halo.material.color.clone(),fur:F.fur.emissive.clone()};
 const on=F.alert>0?Math.min(1,F.alert/.5):0,flash=COMFORT[comfort].flash;
 F.halo.material.color.copy(famBase.halo).lerp(famWarn,on);F.fur.emissive.copy(famBase.fur).lerp(famWarn,on*.8);
 if(F.alert>.7&&flash){const p=Math.sin((1.4-F.alert)/.7*Math.PI);F.halo.material.opacity+=.22*p*flash;F.halo.scale.multiplyScalar(1+.3*p*flash);}}

function calmCombat(){heroStop=bufSwipe=bufDash=0;heroPush.set(0,0,0);allyPush.set(0,0,0);shake=shakeAmp=shakeT=shakeSeen=0;
 familiar.alert=0;familiar.alertAt=null;ally.stop=ally.side=0;
 for(const f of foes){f.wardBy=null;if(f.kind==='warden')dropWard(f);f.stop=0;f.flashLock=0;f.rh=f.ra=0;f.think=0;f.swapAt=-9;f.told=false;f.mark=false;f.v.set(0,0,0);if(f.skins)flashOff(f);if(!f.boss)f.b.rotation.x=0;}
 for(const who of [hero,ally]){who.flashLock=0;if(who.skins)flashOff(who);}
 for(const s of glints)s.visible=false;}

function combatFx(raw){if(!frozen()){
  knock(hero.root.position,heroPush,Math.min(raw,.05),KR);knock(ally.g.position,allyPush,Math.min(raw,.05),.4);
  flashStep(hero,raw);flashStep(ally,raw);for(let i=0;i<foes.length;i++){const f=foes[i];if(f.on)flashStep(f,raw);else if(f.tinted)flashOff(f);}}
 telegraphs();}

// ================= GROUND SEATING =================
// the meadow is flat; the dock planks are the one raised surface
const terrainHeight=(x,z)=>onDock(x,z)?.085:0;
for(const f of foes)seatFoe(f);
function seatActors(){const h=hero.root.position,a=ally.g.position;h.y=terrainHeight(h.x,h.z);a.y=terrainHeight(a.x,a.z);
 for(let i=0;i<foes.length;i++){const p=foes[i].g.position;if(foes[i].on)p.y=terrainHeight(p.x,p.z);}}
// ================= SUN SHADOWS =================
// only scenery casts, so the map is redrawn just when the view moves a step, the light turns or scenery changes
const SHADOW_HALF=48;
let SHADOW_STEP=1;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
sun.castShadow=true;sun.shadow.bias=-.001;sun.shadow.normalBias=.05;sun.shadow.intensity=.5;
{const c=sun.shadow.camera;c.left=c.bottom=-SHADOW_HALF;c.right=c.top=SHADOW_HALF;c.near=1;c.far=150;c.updateProjectionMatrix();}
scene.add(sun.target);
// scenery receives shade; characters keep their flat cel tones and blob shadows
{const actors=new Set([hero.root,ally.g,...foes.map(f=>f.g),...VILLAGERS.map(v=>v.p.root),...SPECIALISTS.map(v=>v.p.root)]);
 const shade=o=>{if(actors.has(o))return;if(o.isMesh&&o.material.isMeshToonMaterial&&!o.material.transparent)o.receiveShadow=true;for(const c of o.children)shade(c);};shade(scene);}
for(const c of campPool)c.tent.traverse(o=>{if(o.isMesh&&o.material.isMeshToonMaterial)o.castShadow=o.receiveShadow=true;});
const sunDir=new THREE.Vector3(),sunSide=new THREE.Vector3(),sunUp=new THREE.Vector3(),sunAt=new THREE.Vector3(),UP=new THREE.Vector3(0,1,0);let sunKey='';
function updateShadows(){const h=hero.root.position;sunDir.copy(now_.dir).normalize();sunSide.crossVectors(UP,sunDir).normalize();sunUp.crossVectors(sunDir,sunSide);
 const u=Math.round(h.dot(sunSide)/SHADOW_STEP),v=Math.round(h.dot(sunUp)/SHADOW_STEP),w=Math.round(h.dot(sunDir)/SHADOW_STEP);
 let scenery=0;for(let i=0;i<tall.length;i++)scenery+=tall[i].group.scale.y*(i+1);for(const c of campsites)scenery+=c.x*3+c.z;
 const key=u+','+v+','+w+','+Math.round(scenery*20)+','+Math.round(sunDir.x*200)+','+Math.round(sunDir.y*200)+','+Math.round(sunDir.z*200);
 if(key===sunKey)return;sunKey=key;
 sunAt.set(0,0,0).addScaledVector(sunSide,u*SHADOW_STEP).addScaledVector(sunUp,v*SHADOW_STEP).addScaledVector(sunDir,w*SHADOW_STEP);
 sun.target.position.copy(sunAt);sun.position.copy(sunAt).addScaledVector(sunDir,75);
 sun.updateMatrix();sun.updateMatrixWorld();sun.target.updateMatrix();sun.target.updateMatrixWorld();
 renderer.shadowMap.needsUpdate=true;}
// ================= PERFORMANCE: WELDED SCENERY, LAMPS, QUALITY PRESETS =================
// Static toon parts share one vertex-coloured material per look and are merged per footprint or map cell,
// so a draw call covers a whole patch of scenery and off-screen patches are still culled.
const WELD_CELL=48,weldMats=new Map();
function weldMat(src){const o=src.userData.outlineParameters,key=src.side+JSON.stringify(o||null);let m=weldMats.get(key);
 if(!m){m=new THREE.MeshToonMaterial({vertexColors:true,gradientMap:ramp,side:src.side});if(o)m.userData.outlineParameters=o;weldMats.set(key,m);}return m;}
const weldable=o=>{const m=o.material;return o.isMesh&&!o.isInstancedMesh&&!o.children.length&&o.visible&&!o.renderOrder&&!Array.isArray(m)&&m.isMeshToonMaterial&&!m.map&&!m.transparent&&!m.emissive.getHex();};
// concatenates meshes into one non-indexed geometry, in the space given by each matrix
function fuse(list,keepUv,paintIt){let total=0;const parts=list.map(([o,m])=>{const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();g.applyMatrix4(m);total+=g.attributes.position.count;return [o,g];});
 const pos=new Float32Array(total*3),nor=new Float32Array(total*3),col=paintIt?new Float32Array(total*3):null,srf=paintIt?new Float32Array(total):null,uv=keepUv?new Float32Array(total*2):null;let at=0;
 for(const [o,g] of parts){const n=g.attributes.position.count;pos.set(g.attributes.position.array,at*3);if(g.attributes.normal)nor.set(g.attributes.normal.array,at*3);
  if(uv&&g.attributes.uv)uv.set(g.attributes.uv.array,at*2);
  if(srf){const own=g.attributes.surf;for(let i=0;i<n;i++)srf[at+i]=own?own.array[i]:o.material.userData.surf||0;}
  if(col){const c=o.material.color,own=o.material.vertexColors?g.attributes.color:null;for(let i=0;i<n;i++){const k=(at+i)*3;col[k]=c.r*(own?own.getX(i):1);col[k+1]=c.g*(own?own.getY(i):1);col[k+2]=c.b*(own?own.getZ(i):1);}}
  at+=n;g.dispose();}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('normal',new THREE.BufferAttribute(nor,3));
 if(col)g.setAttribute('color',new THREE.BufferAttribute(col,3));if(srf)g.setAttribute('surf',new THREE.BufferAttribute(srf,1));if(uv)g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.computeBoundingBox();g.computeBoundingSphere();return g;}
const spent=new Set();
// merges every weldable mesh under the roots into `into`, grouped by look, shadow role and map cell
function weld(roots,into,skip,cell){scene.updateMatrixWorld(true);const groups=new Map(),at=new THREE.Vector3(),inv=new THREE.Matrix4().copy(into.matrixWorld).invert();
 const visit=o=>{if(skip.has(o)&&o!==into)return;
  if(weldable(o)&&o.matrixWorld.determinant()>0){if(!o.geometry.boundingSphere)o.geometry.computeBoundingSphere();at.copy(o.geometry.boundingSphere.center).applyMatrix4(o.matrixWorld);
   // only solid silhouettes cast: tufts, fittings and other clutter stay out of the shadow pass
   const casts=o.castShadow&&o.geometry.boundingSphere.radius*o.matrixWorld.getMaxScaleOnAxis()>.4,m=weldMat(o.material);
   const size=cell&&hyp(at.x,at.z)>110?cell*4:cell,key=(size?size+':'+Math.floor(at.x/size)+','+Math.floor(at.z/size):'')+'|'+m.uuid+'|'+casts+o.receiveShadow;let g=groups.get(key);
   if(!g)groups.set(key,g={m,casts,receive:o.receiveShadow,list:[]});g.list.push([o,new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld)]);return;}
  for(const c of o.children)visit(c);};
 for(const r of roots)visit(r);
 for(const g of groups.values()){const mesh_=new THREE.Mesh(fuse(g.list,false,true),g.m);mesh_.castShadow=g.casts;mesh_.receiveShadow=g.receive;into.add(mesh_);mesh_.updateMatrix();mesh_.matrixAutoUpdate=false;
  for(const [o] of g.list){o.removeFromParent();spent.add(o.geometry);}}}
// Moving figures keep their joints and their own materials: only sibling parts that share both are fused.
function meld(root,keep){const nodes=[];root.traverse(o=>nodes.push(o));
 for(const node of nodes){const sets=new Map();
  for(const o of node.children){const m=o.material;if(!o.isMesh||o.isInstancedMesh||o.children.length||!o.visible||keep.has(o)||Array.isArray(m)||m.transparent)continue;
   o.updateMatrix();if(o.matrix.determinant()<=0)continue;const key=m.uuid+'|'+(o.userData.hairPart||'')+'|'+o.renderOrder+'|'+o.castShadow+o.receiveShadow;let a=sets.get(key);if(!a)sets.set(key,a=[]);a.push(o);}
  for(const list of sets.values()){if(list.length<2)continue;const first=list[0],m=first.material;
   const one=new THREE.Mesh(fuse(list.map(o=>[o,o.matrix]),!!m.map,m.vertexColors&&list.every(o=>o.geometry.attributes.color)),m);
   // baked villager parts already carry their colours; copy them across untouched
   if(m.vertexColors){let n=0;const col=new Float32Array(one.geometry.attributes.position.count*3);for(const o of list){const g=o.geometry.index?o.geometry.toNonIndexed():o.geometry;col.set(g.attributes.color.array,n*3);n+=g.attributes.position.count;if(g!==o.geometry)g.dispose();}one.geometry.setAttribute('color',new THREE.BufferAttribute(col,3));}
   one.userData=Object.assign({},first.userData);one.renderOrder=first.renderOrder;one.castShadow=first.castShadow;one.receiveShadow=first.receiveShadow;node.add(one);
   for(const o of list){o.removeFromParent();spent.add(o.geometry);}}}}
// every mesh that code still points at must survive untouched
function heldMeshes(list){const keep=new Set(),seen=new Set();const scan=(v,d)=>{if(!v||typeof v!=='object'||seen.has(v))return;seen.add(v);
  if(v.isObject3D){if(v.isMesh)keep.add(v);return;}if(d>4||v.isMaterial||v.isBufferGeometry||v.isVector3||v instanceof Node||ArrayBuffer.isView(v))return;
  for(const k in v){const d_=Object.getOwnPropertyDescriptor(v,k);if(d_&&'value' in d_)scan(d_.value,d+1);}};
 for(const v of list)scan(v,0);return keep;}
{const towers=tall.map(b=>b.group),moving=new Set([...towers,...spinners,hero.root,ally.g,...foes.map(f=>f.g),...VILLAGERS.map(v=>v.p.root),...SPECIALISTS.map(v=>v.p.root),...smoke.flatMap(c=>c.puffs)]);
 weld(statics,scene,moving,WELD_CELL);
 // fountain spouts and other repeats of one unlit or water material become one mesh each
 {scene.updateMatrixWorld(true);const same=new Map();for(const o of statics)if(o.isMesh&&!o.isInstancedMesh&&o.parent===scene&&!o.children.length&&!o.material.isMeshToonMaterial&&!o.material.map&&!moving.has(o)){let a=same.get(o.material);if(!a)same.set(o.material,a=[]);a.push(o);}
  for(const [m,list] of same){if(list.length<2)continue;const one=new THREE.Mesh(fuse(list.map(o=>[o,o.matrixWorld]),false,false),m);one.renderOrder=list[0].renderOrder;scene.add(one);one.updateMatrix();one.matrixAutoUpdate=false;for(const o of list){o.removeFromParent();spent.add(o.geometry);}}}
 for(const t of towers){weld([t],t,moving,0);meld(t,new Set());}for(const h of spinners)weld([h],h,moving,0);
 const keep=heldMeshes([hero,ally,familiar,foes,wildlife,VILLAGERS,SPECIALISTS,RESOURCES,campPool,weaponRig,smoke]);
 for(const r of [hero.root,ally.g,familiar.root,...foes.map(f=>f.g),...wildlife.map(w=>w.g),...VILLAGERS.map(v=>v.p.root),...SPECIALISTS.map(v=>v.p.root),...campPool.flatMap(c=>[c.fire,c.tent])])meld(r,keep);
 // release source geometry that nothing draws any more
 scene.traverse(o=>{if(o.geometry)spent.delete(o.geometry);});for(const g of spent)g.dispose();spent.clear();statics.length=0;}

// ---- harvest nodes: every branch bundle and herb clump is identical, so each kind is instanced per map chunk.
// RESOURCES stays the source of truth: node i owns slot `at` of its chunk, and hiding it just zeroes that slot.
const nodeChunks=[],nodeSlots=[],GONE=new THREE.Matrix4().makeScale(0,0,0),slotM=new THREE.Matrix4(),pulseC=new THREE.Color();
{const chunks=new Map();
 for(const n of RESOURCES){const k=n.type+'|'+Math.floor(n.x/96)+','+Math.floor(n.z/96);let a=chunks.get(k);if(!a)chunks.set(k,a=[]);a.push(n);}
 const proto={};
 for(const n of RESOURCES){if(proto[n.type])continue;n.g.updateMatrixWorld(true);const inv=new THREE.Matrix4().copy(n.g.matrixWorld).invert(),solid=[],glowing=[];
  for(const o of n.g.children)if(o!==n.glow)(weldable(o)?solid:glowing).push([o,new THREE.Matrix4().multiplyMatrices(inv,o.matrixWorld)]);
  const m=n.glow.material.clone();m.color.setHex(0xffffff);m.opacity=1;m.userData=n.glow.material.userData;n.glow.updateMatrix();
  proto[n.type]={body:solid.length?[fuse(solid,false,true),weldMat(solid[0][0].material)]:null,buds:glowing.length?[fuse(glowing,false,false),glowing[0][0].material]:null,
   glow:[n.glow.geometry,m],glowM:n.glow.matrix.clone(),tint:n.glow.material.color.clone()};}
 for(const list of chunks.values()){const P=proto[list[0].type],parts=[];
  for(const key of ['body','buds','glow']){if(!P[key])continue;const im=new THREE.InstancedMesh(P[key][0],P[key][1],list.length);if(key==='body')im.receiveShadow=true;parts.push({im,key});scene.add(im);}
  const chunk={list,parts,proto:P};nodeChunks.push(chunk);
  list.forEach((n,at)=>{n.slot={chunk,at};nodeSlots.push(n);n.shown=null;for(const o of n.g.children.slice()){o.removeFromParent();if(o.geometry!==floorQuad)spent.add(o.geometry);}});
  for(const n of list)placeNode(n,true);
  // bounds are taken once, with every node grown, so culling stays right after harvesting
  for(const {im} of parts){im.computeBoundingBox();im.computeBoundingSphere();}}}
function placeNode(n,on){const {chunk,at}=n.slot;for(const {im,key} of chunk.parts){if(!on)slotM.copy(GONE);else{slotM.makeTranslation(n.x,0,n.z);if(key==='glow')slotM.multiply(chunk.proto.glowM);}im.setMatrixAt(at,slotM);im.instanceMatrix.needsUpdate=true;}n.shown=on;}
function updateNodes(){for(let i=0;i<nodeSlots.length;i++){const n=nodeSlots[i],on=n.g.visible;if(on!==n.shown)placeNode(n,on);}
 for(let c=0;c<nodeChunks.length;c++){const chunk=nodeChunks[c],glow=chunk.parts[chunk.parts.length-1].im;
  for(let i=0;i<chunk.list.length;i++){const n=chunk.list[i];glow.setColorAt(i,pulseC.copy(chunk.proto.tint).multiplyScalar(n.pulse||.5));}glow.instanceColor.needsUpdate=true;}}

// ---- lamps: three lights follow whichever campfires and lanterns are nearest
const lampSources=lampSpots.map(([x,arm,z])=>({x,y:arm-.34,z,camp:null}));
const campSources=new Map(),wantLamps=[],lampScore=[];let lampT=0;
function chooseLamps(){const h=hero.root.position;wantLamps.length=lampScore.length=0;
 const offer_=(src,d)=>{let i=lampScore.length;while(i>0&&lampScore[i-1]>d)i--;if(i>=lampPool.length)return;lampScore.splice(i,0,d);wantLamps.splice(i,0,src);if(lampScore.length>lampPool.length){lampScore.pop();wantLamps.pop();}};
 for(let i=0;i<campsites.length;i++){const c=campsites[i];let src=campSources.get(c);if(!src)campSources.set(c,src={x:0,y:1.2,z:0,camp:c});src.x=c.x;src.z=c.z;const d=hyp(h.x-c.x,h.z-c.z);if(d<40)offer_(src,d*.7);}
 if(now_.stars>.02)for(let i=0;i<lampSources.length;i++){const s=lampSources[i],d=hyp(h.x-s.x,h.z-s.z);if(d<26)offer_(s,d);}}
function updateLamps(dt){if((lampT-=dt)<=0){lampT=.2;chooseLamps();}
 for(let i=0;i<lampPool.length;i++){const L=lampPool[i];
  // a slot fades its old lamp out before it takes a new one, so nothing pops
  const wanted=L.src&&wantLamps.includes(L.src);L.k=Math.max(0,Math.min(1,L.k+(wanted?dt:-dt)*4));
  if(!wanted&&L.k===0){L.src=null;for(let j=0;j<wantLamps.length;j++){const s=wantLamps[j];if(!lampPool.some(o=>o.src===s)){L.src=s;break;}}}
  const s=L.src;if(!s){L.light.intensity=0;continue;}L.light.position.set(s.x,s.y,s.z);
  if(s.camp){const t=clock+s.x;L.light.color.setHex(0xff9a3c);L.light.intensity=campsites.includes(s.camp)?L.k*tod.fire*(.9+Math.sin(t*11)*.06+Math.sin(t*23)*.04):0;}
  else{const h=hero.root.position,near_=Math.max(0,Math.min(1,(26-hyp(h.x-s.x,h.z-s.z))/8));L.light.color.setHex(0xffc470);L.light.intensity=L.k*near_*now_.stars*3.2;}}}

// ---- Graphics Quality
const coarse=matchMedia('(pointer:coarse)').matches,GFX_KEY='paleKeeperGraphics';
const GFX={low:{label:'Low',ratio:1,shadow:coarse?768:1024,clutter:32,fx:80},
 balanced:{label:'Balanced',ratio:1.5,shadow:coarse?1024:1536,clutter:64,fx:140},
 high:{label:'High',ratio:2,shadow:2048,clutter:Infinity,fx:240}};
let gfx='balanced';
try{const v=localStorage.getItem(GFX_KEY);if(v&&Object.hasOwn(GFX,v))gfx=v;}catch{}
let clutterT=0;
function updateClutter(){const cut_=GFX[gfx].clutter;for(let i=0;i<clutter.length;i++){const m=clutter[i],b=m.boundingSphere;m.visible=hyp(b.center.x-camPos.x,b.center.z-camPos.z)-b.radius<cut_;}}
function setGraphics(next){if(!Object.hasOwn(GFX,next))return gfx;gfx=next;const q=GFX[next],ratio=Math.min(window.devicePixelRatio||1,q.ratio);
 if(renderer.getPixelRatio()!==ratio){renderer.setPixelRatio(ratio);resize();}
 if(sun.shadow.mapSize.x!==q.shadow){sun.shadow.mapSize.set(q.shadow,q.shadow);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}}
 SHADOW_STEP=SHADOW_HALF*2/q.shadow*Math.round(q.shadow/32);sunKey='';renderer.shadowMap.needsUpdate=true;
 fxCap=q.fx;trimFx(fxCap);updateClutter();surfUniforms.uSurfMix.value=next==='low'?0:SURF_STRENGTH;paintUni.uDetail.value=next==='low'?0:1;
 $('gfx').textContent='Graphics: '+q.label;try{localStorage.setItem(GFX_KEY,next);}catch{}return gfx;}
$('gfx').addEventListener('click',()=>{const k=Object.keys(GFX);setGraphics(k[(k.indexOf(gfx)+1)%k.length]);});
setGraphics(gfx);updateNodes();
function updatePerf(raw){updateNodes();updateLamps(raw);if((clutterT-=raw)<=0){clutterT=.2;updateClutter();}}
// ================= THE LANTERN SUPPER =================
// Each finished Fernhollow task adds its piece to the green. The pieces are built once, then switched on and off.
const feast=(()=>{
 const timber=toon(0x6d4634),wood=toon(0x9a6a45),cream=surfaced('cloth',toon(0xfff1d6)),rose=surfaced('cloth',toon(0xb65b4d)),crust=toon(0xd99a55),iron=toon(0x3a2f45),cord=toon(0x3a2f45,false);
 const box=(w,h,d,m,x,y,z,p)=>mesh(new THREE.BoxGeometry(w,h,d),m,x,y,z,p);
 const halos=(g,pts)=>{const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(pts.flat(),3));g.add(new THREE.Points(geo,lampHalo));};
 const POSTS=[[45.2,45.8],[54.8,45.8],[54.8,54.2],[45.2,54.2]],[NW,NE,SE,SW]=POSTS;
 // a line slung between two posts: where it is a share k of the distance across
 const along=(a,b,k,top=3.5)=>[a[0]+(b[0]-a[0])*k,top-1.8*k*(1-k),a[1]+(b[1]-a[1])*k];
 const slung=(g,a,b,top)=>{for(let i=0;i<8;i++){const p=along(a,b,i/8,top),q=along(a,b,(i+1)/8,top);box(.03,.03,Math.hypot(q[0]-p[0],q[1]-p[1],q[2]-p[2]),cord,(p[0]+q[0])/2,(p[1]+q[1])/2,(p[2]+q[2])/2,g).lookAt(q[0],q[1],q[2]);}};
 // posts, with lanterns strung all the way round
 const lamps=new THREE.Group(),hung=[];
 for(const [x,z] of POSTS){box(.14,3.6,.14,timber,x,1.8,z,lamps);mesh(new THREE.SphereGeometry(.12,8,6),wood,x,3.66,z,lamps);}
 for(const [a,b] of [[NW,NE],[NE,SE],[SE,SW],[SW,NW]]){slung(lamps,a,b);for(const k of [.2,.4,.6,.8]){const [x,y,z]=along(a,b,k);hung.push([x,y-.25,z]);mesh(new THREE.ConeGeometry(.18,.14,8),iron,x,y-.09,z,lamps);}}
 bake(lamps);const globe=new THREE.SphereGeometry(.15,8,6);lamps.add(new THREE.Mesh(joined(hung.map(p=>[globe,...p])),lit));halos(lamps,hung);
 // bunting below them on the near and far sides, where it faces the usual camera
 const flags=new THREE.Group(),pennant=new THREE.BufferGeometry();
 pennant.setAttribute('position',new THREE.Float32BufferAttribute([-.19,0,0,.19,0,0,0,-.42,0],3));pennant.setAttribute('normal',new THREE.Float32BufferAttribute([0,0,1,0,0,1,0,0,1],3));
 const hues=[0x5a7fd0,0xffd36b,0xf48ac0,0xfff1d6].map(c=>surfaced('cloth',sided(toon(c,false))));let n=0;
 for(const [a,b] of [[NW,NE],[SW,SE]]){slung(flags,a,b,2.8);for(let i=1;i<14;i++){const [x,y,z]=along(a,b,i/14,2.8);mesh(pennant,hues[n++%4],x,y-.02,z,flags);}}
 bake(flags);
 // the long table, its benches and the spread
 const table=new THREE.Group();
 box(4.2,.1,1.05,wood,50.4,.86,55.6,table);box(3.4,.03,.6,rose,50.4,.925,55.6,table);
 for(const x of [48.5,52.3])for(const z of [55.18,56.02])box(.12,.82,.12,timber,x,.41,z,table);
 for(const z of [54.65,56.55]){box(3.6,.09,.4,wood,50.4,.5,z,table);for(const x of [48.8,52])box(.1,.48,.34,timber,x,.24,z,table);}
 for(const [x,z] of [[48.8,55.5],[50,55.75],[51.9,55.55]])mesh(new THREE.SphereGeometry(.14,10,7),crust,x,1.02,z,table).scale.set(1.7,.75,1);
 for(const x of [49.2,50.4,51.6])for(const z of [55.27,55.93])mesh(new THREE.CylinderGeometry(.14,.09,.08,10),cream,x,.98,z,table);
 mesh(new THREE.SphereGeometry(.24,10,8),iron,51.1,1.12,55.6,table).scale.y=.8;
 bake(table);
 // candles, and a great lantern over the well
 const supper=new THREE.Group(),flames=[[49.4,1.2,55.55],[50.55,1.2,55.5],[52.3,1.2,55.6]],great=[50,3.16,50];
 for(const [x,,z] of flames)mesh(new THREE.CylinderGeometry(.04,.05,.22,8),cream,x,1.02,z,supper);
 mesh(new THREE.ConeGeometry(.44,.26,8),iron,50,3.56,50,supper);mesh(new THREE.CylinderGeometry(.3,.3,.08,8),iron,50,2.82,50,supper);
 bake(supper);const flame=new THREE.SphereGeometry(.05,6,5);
 supper.add(new THREE.Mesh(joined([...flames.map(p=>[flame,...p]),[new THREE.SphereGeometry(.32,12,10),...great]]),lit));halos(supper,[...flames,great]);
 // what each task switches on; `rise` is how far a piece climbs out of the ground when it is first earned
 const STAGES={
  fern_lamps:{g:lamps,solid:POSTS.map(([x,z])=>[x,z,.16]),lamps:[[50,3,45.8],[50,3,54.2]],rise:3.8,news:'Lanterns go up over the green. Hew and Maren have plans too.'},
  fern_table:{g:table,solid:[48.8,49.6,50.4,51.2,52].map(x=>[x,55.6,.45]),lamps:[],rise:1.5,news:'A long table now stands on the green.'},
  fern_flags:{g:flags,solid:[],lamps:[],rise:0,news:'Bunting flies over the green.'},
  fern_supper:{g:supper,solid:[],lamps:[great,[50.5,1.6,55.6]],rise:0,news:'The Lantern Supper is on. Fernhollow will eat together each evening.'}};
 for(const s of Object.values(STAGES)){Object.assign(s,{on:false,up:1,blocks:[],sources:[]});s.g.visible=false;
  s.g.traverse(o=>{if(o===s.g)return;if(o.isMesh&&o.material.isMeshToonMaterial){o.receiveShadow=true;o.castShadow=s.rise>0;}o.updateMatrix();o.matrixAutoUpdate=false;});scene.add(s.g);}
 const show=(s,on)=>{s.on=on;s.g.visible=on;s.g.position.y=0;s.up=1;
  if(on){s.blocks=s.solid.map(([x,z,r])=>addObstacle(x,z,r));s.sources=s.lamps.map(([x,y,z])=>({x,y,z,camp:null}));lampSources.push(...s.sources);}
  else{s.blocks.forEach(removeObstacle);for(const o of s.sources)lampSources.splice(lampSources.indexOf(o),1);s.blocks=[];s.sources=[];}
  sunKey='';};
 const sync=()=>{for(const id in STAGES){const on=quests.done.has(id);if(on!==STAGES[id].on)show(STAGES[id],on);}};
 let rev=-1,news='';
 return {get shown(){return Object.keys(STAGES).filter(id=>STAGES[id].on);},
  // called on a turn-in only, so loading a save shows the pieces without ceremony
  announce(id){const s=STAGES[id];if(!s)return;sync();if(s.rise)s.up=0,s.g.position.y=-s.rise;
   news=s.news+((id==='fern_table'||id==='fern_flags')&&quests.done.has('fern_table')&&quests.done.has('fern_flags')?' Orla has something to say.':'');
   if(id==='fern_supper')gatherNeighbours(false);},
  update(dt){if(rev!==quests.rev){rev=quests.rev;sync();}
   if(frozen())return;
   for(const id in STAGES){const s=STAGES[id];if(s.up<1){s.up=Math.min(1,s.up+dt/1.2);s.g.position.y=-s.rise*(1-s.up)**2;sunKey='';}}
   if(news){notice(news);noticeT=4.5;news='';sfx('camp');for(const [x,z] of [...POSTS,[50.4,55.6]])dust(new THREE.Vector3(x,.1,z),8,1.2);}}};})();
// ================= PALE LANTERNS =================
// Each dark lantern has one small puzzle. A lit one heals whoever stands beside it, and every one lit
// makes the keeper mend a little faster anywhere, once a few seconds have passed since the last blow.
const pale=(()=>{
 const iron=toon(0x3a2f45),rock=toon(0x9aa6b4),GLOW=0xbff6ff,BOWL_COLOURS=[0x9fd8ff,0xd3a6ff,0xffd98a];
 const halo=(color,size,opacity)=>{const s=new THREE.Sprite(new THREE.SpriteMaterial({map:softTex,color,transparent:true,opacity,depthWrite:false,blending:THREE.AdditiveBlending}));
  s.material.userData.outlineParameters={visible:false};s.scale.setScalar(size);return s;};
 const flameGeo=new THREE.OctahedronGeometry(.16).scale(1,1.5,1);
 const wisp=(color,size,parent)=>{const g=new THREE.Group();g.add(new THREE.Mesh(flameGeo,noLine(new THREE.MeshBasicMaterial({color}))),halo(color,1.5,.55));g.scale.setScalar(size);parent.add(g);return g;};
 const open=(x,z)=>walkable(x,z)&&!blockedAt(x,z,.75)&&Math.abs(x)<BOUND-2&&Math.abs(z)<BOUND-2;
 // clear places around a lantern, each given as a turn away from the direction of the map's middle and a distance
 const around=(L,list)=>{const inward=Math.atan2(-L.z,-L.x);return list.map(([turn,d])=>{for(let k=0;k<24;k++){const t=inward+turn+(k%2?1:-1)*Math.ceil(k/2)*.26,x=L.x+Math.cos(t)*d,z=L.z+Math.sin(t)*d;if(open(x,z))return {x,z};}
   return {x:L.x+Math.cos(inward)*2,z:L.z+Math.sin(inward)*2};});};
 const CLUES={ember:'Its flame has wandered off. Follow it.',shy:'Its flame is skittish. Turn Sneak on, then walk up to it.',
  bowls:'Watch the three bowls, then touch them in the same order.',plates:'Two plates must be held at once. Rook can stay on one.'};
 const say=(text,time=4.5)=>{notice(text);noticeT=time;};

 for(const L of PALE){const g=L.g=new THREE.Group();g.position.set(L.x,0,L.z);scene.add(g);
  const body=new THREE.Group();g.add(body);
  for(let i=0;i<9;i++){const a=i/9*6.283,s=mesh(new THREE.DodecahedronGeometry(.26,0),rock,Math.cos(a)*1.5,.08,Math.sin(a)*1.5,body);s.scale.set(1,.55,1);s.rotation.y=i*2.1;}
  mesh(new THREE.CylinderGeometry(.34,.46,.34,8),rock,0,.17,0,body);mesh(new THREE.CylinderGeometry(.09,.14,2.2,8),iron,0,1.4,0,body);
  mesh(new THREE.CylinderGeometry(.34,.27,.1,8),iron,0,2.52,0,body);
  for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;mesh(new THREE.BoxGeometry(.06,.56,.06),iron,Math.cos(a)*.27,2.84,Math.sin(a)*.27,body);}
  mesh(new THREE.ConeGeometry(.42,.3,8),iron,0,3.27,0,body);mesh(new THREE.TorusGeometry(.09,.028,6,12),iron,0,3.48,0,body);
  bake(body);shadow(3.4,g);
  L.flame=wisp(GLOW,1.15,g);L.flame.position.y=2.84;
  L.ring=mesh(floorQuad,flat(0x8fe8ff,.3,true,softTex),0,.07,0,g);L.ring.scale.set(7,1,7);
  // pale motes climb from a dark lantern, so it can be picked out from a distance
  L.motes=[0,1,2].map(()=>{const m=halo(GLOW,.45,.7);g.add(m);return m;});
  addObstacle(L.x,L.z,.45);L.node={lantern:L};}

 // ---- the puzzles' own pieces, placed once the lanterns are solid
 for(const L of PALE){const P=L.play={};
  if(L.puzzle==='ember')P.spots=around(L,[[-.9,4],[.7,7],[-.3,10],[.25,13]]);
  if(L.puzzle==='shy')P.spots=around(L,[[0,4.4],[2.1,4.4],[-2.1,4.4]]);
  if(L.puzzle==='ember'||L.puzzle==='shy'){P.wisp=wisp(0xffd9a0,1,scene);P.from=new THREE.Vector3();}
  if(L.puzzle==='bowls'){P.spots=around(L,[[0,3.4],[2.09,3.4],[-2.09,3.4]]);
   P.bowls=P.spots.map((s,i)=>{const g=new THREE.Group();g.position.set(s.x,0,s.z);scene.add(g);
    mesh(new THREE.CylinderGeometry(.16,.24,.6,8),rock,0,.3,0,g);mesh(new THREE.CylinderGeometry(.44,.24,.26,10),iron,0,.72,0,g);
    const f=wisp(BOWL_COLOURS[i],.4,g);f.position.y=1.02;addObstacle(s.x,s.z,.4);return {g,f,lit:0,node:{lantern:L,bowl:i}};});}
  if(L.puzzle==='plates'){P.spots=around(L,[[Math.PI/2,4.2],[-Math.PI/2,4.2]]);
   P.plates=P.spots.map(s=>{const g=new THREE.Group();g.position.set(s.x,0,s.z);scene.add(g);
    const top=mesh(new THREE.CylinderGeometry(1.15,1.25,.22,14),rock,0,.11,0,g),mark=mesh(floorQuad,flat(GLOW,.6,true,softTex),0,.25,0,g);mark.scale.set(2,1,2);return {g,top,mark};});}}

 // puts every unsolved puzzle back to its start
 function reset(){for(const L of PALE){const P=L.play;P.i=0;P.fly=0;P.rest=0;P.startled=0;P.got=0;P.show=-1;P.seq=null;P.t=0;P.told=false;if(P.bowls)for(const b of P.bowls)b.lit=0;
   if(P.wisp){const s=P.spots[0];P.wisp.position.set(s.x,1.1,s.z);}}}
 reset();

 function light(L){if(paleLit.has(L.id))return;paleLit.add(L.id);paleSeen.add(L.id);
  hp=maxHp();ally.down=0;ally.revive=0;ally.hp=ally.stats.hp;allyHudKey='';
  const p=new THREE.Vector3(L.x,0,L.z);shock(p,4.2,GLOW);shock(p,2.8,0xffffff,.12);dust(p,10,1.6);sfx('lantern');grantXp(minor(25));
  const n=paleLit.size,all=n===PALE.length;banner(all?'All lit!':'Lantern lit!');
  say((all?'Every pale lantern is lit. ':n+' of '+PALE.length+' pale lanterns. ')+'Out of a fight you now mend '+mendRate()+' of your health a second'+(all?', and sooner.':'.'),5.5);saveGame();}

 // ---- bowls: a run of four, never the same bowl twice together
 function showRun(P){if(!P.seq){P.seq=[];for(let i=0;i<4;i++){let n;do n=Math.random()*3|0;while(i&&n===P.seq[i-1]);P.seq.push(n);}}P.got=0;P.show=0;P.t=.6;}
 const flare=(P,i)=>{P.bowls[i].lit=.55;sfx('bowl'+i);};
 function touch(L,i){const P=L.play;if(paleLit.has(L.id)||P.show>=0)return;if(!P.seq){showRun(P);return;}
  flare(P,i);if(P.seq[P.got]===i){if(++P.got===P.seq.length)light(L);}else{sfx('miss');say('The flames gutter. Watch again.',2.6);showRun(P);P.t=1.1;}}
 function use(n){const L=n.lantern;if(n.bowl!==undefined){touch(L,n.bowl);return;}
  if(paleLit.has(L.id)){say('Stand in its light to mend quickly.');return;}
  say(CLUES[L.puzzle]);if(L.puzzle==='bowls')showRun(L.play);}
 function offers(h){for(const L of PALE){const lit=paleLit.has(L.id);consider(hyp(h.x-L.x,h.z-L.z),2.4,'Look',lit?'Pale Lantern':'Dark Lantern',null,L.node,L.x,L.z);
   if(!lit&&L.play.bowls)for(let i=0;i<3;i++){const s=L.play.spots[i];consider(hyp(h.x-s.x,h.z-s.z),1.8,'Touch','Bowl',null,L.play.bowls[i].node,s.x,s.z);}}}

 // a caught flame sails home to its lantern
 function sail(L,dt){const P=L.play;P.fly=Math.max(0,P.fly-dt);const k=1-P.fly/.9;P.wisp.position.set(P.from.x+(L.x-P.from.x)*k,P.from.y+(2.84-P.from.y)*k+Math.sin(k*3.14)*1.6,P.from.z+(L.z-P.from.z)*k);if(!P.fly)light(L);}
 const catchFlame=P=>{P.fly=.9;P.from.copy(P.wisp.position);sfx('gather');};
 function drift(P,dt){const s=P.spots[P.i],w=P.wisp.position,k=1-Math.exp(-5*dt);w.x+=(s.x-w.x)*k;w.z+=(s.z-w.z)*k;w.y=1.1+Math.sin(clock*3)*.16;}
 const PUZZLES={
  // follow it from perch to perch, then walk into it
  ember(L,dt,h,far){const P=L.play;if(far>34)P.i=0;drift(P,dt);const s=P.spots[P.i],near=hyp(h.x-s.x,h.z-s.z);
   if(P.i<P.spots.length-1){if(near<2.4&&P.rest<=0){P.i++;P.rest=.8;sfx('flit');}}else if(near<1.2&&P.rest<=0)catchFlame(P);},
  // it flees from anyone who comes at it loudly
  shy(L,dt,h){const P=L.play;drift(P,dt);const s=P.spots[P.i],near=hyp(h.x-s.x,h.z-s.z),loud=(moving&&!sneaking())||dashT>0||galeT>0;
   if(near<4&&loud&&P.rest<=0){let best=P.i,most=-1;for(let i=0;i<P.spots.length;i++){if(i===P.i)continue;const e=hyp(h.x-P.spots[i].x,h.z-P.spots[i].z);if(e>most){most=e;best=i;}}
     P.i=best;P.rest=.7;sfx('flit');if(++P.startled===2)say(CLUES.shy);}
   else if(near<1.2&&!loud&&P.rest<=0&&hyp(P.wisp.position.x-s.x,P.wisp.position.z-s.z)<.8)catchFlame(P);},
  bowls(L,dt,h,far){const P=L.play;
   if(far<7&&!P.seq)showRun(P);else if(far>16&&P.seq&&P.show<0){P.seq=null;P.got=0;}
   if(P.show>=0&&(P.t-=dt)<=0){if(P.show<P.seq.length){flare(P,P.seq[P.show++]);P.t=.75;}else P.show=-1;}},
  // one plate for the keeper and one for Rook, who steps on to the nearest when told to stay
  plates(L,dt,h){const P=L.play,A=ally,a=A.g.position,holding=A.order==='stay'&&!A.down;
   if(holding){let best=null,d=5;for(const s of P.spots){const e=hyp(A.post.x-s.x,A.post.z-s.z);if(e<d){d=e;best=s;}}if(best&&d>.05)A.post.set(best.x,0,best.z);}
   let mine=-1,his=-1;for(let i=0;i<2;i++){const s=P.spots[i];if(hyp(h.x-s.x,h.z-s.z)<1.4)mine=i;if(holding&&hyp(a.x-s.x,a.z-s.z)<1.4)his=i;}
   for(let i=0;i<2;i++){const m=P.plates[i],down=mine===i||his===i;m.top.position.y=down?.03:.11;m.mark.position.y=down?.17:.25;m.mark.material.opacity=down?.9:.3;}
   if(mine>=0&&his>=0&&mine!==his)light(L);else if(mine>=0&&his<0&&!P.told){P.told=true;say('One plate sinks. Rook can stay and hold the other.');}}};

 let fallen=false,glowing=false;
 function update(dt){const h=hero.root.position,halted=frozen()||over;
  if(over!==fallen){fallen=over;if(over)reset();}
  for(let n=0;n<PALE.length;n++){const L=PALE[n],P=L.play,lit=paleLit.has(L.id),far=hyp(h.x-L.x,h.z-L.z),near=far<70;
   L.g.visible=near;if(P.bowls)for(const b of P.bowls)b.g.visible=near;if(P.plates)for(const m of P.plates)m.g.visible=near;
   if(P.wisp)P.wisp.visible=near&&!lit;
   if(!halted&&far<26&&!paleSeen.has(L.id)){paleSeen.add(L.id);autosave('lantern');}
   if(near){L.flame.visible=L.ring.visible=lit;for(let i=0;i<3;i++){const m=L.motes[i],k=(clock*.24+i/3)%1;m.visible=!lit;m.position.set(Math.sin(clock+i*2.1)*.5,3.3+k*3,Math.cos(clock*.8+i*2.1)*.5);m.material.opacity=.75*(1-k);}
    if(lit){L.flame.scale.setScalar(1.15+Math.sin(clock*5+n)*.08);L.ring.material.opacity=.26+Math.sin(clock*2+n)*.07;}
    if(P.bowls)for(const b of P.bowls){b.lit=halted?b.lit:Math.max(0,b.lit-dt);b.f.scale.setScalar(lit?.9:b.lit>0?1.15:.4);}
    if(P.plates&&lit)for(const m of P.plates){m.mark.material.opacity=.9;}}
   if(halted)continue;
   P.rest=Math.max(0,P.rest-dt);
   if(lit){if(far<3.4)hp=Math.min(maxHp(),hp+maxHp()*.12*dt);
    if(!ally.down&&hyp(ally.g.position.x-L.x,ally.g.position.z-L.z)<3.4)ally.hp=Math.min(ally.stats.hp,ally.hp+ally.stats.hp*.12*dt);continue;}
   if(far<9&&!L.told){L.told=true;say(CLUES[L.puzzle]);}else if(far>30)L.told=false;
   if(P.fly>0)sail(L,dt);else if(far<40)PUZZLES[L.puzzle](L,dt,h,far);}
  // mending out of a fight: sooner once every lantern is lit
  const want=!halted&&paleLit.size>0&&hp<maxHp()&&clock-hurtAt>(paleLit.size===PALE.length?MEND_DELAY/2:MEND_DELAY)&&!threatened();
  if(want)hp=Math.min(maxHp(),hp+maxHp()*MEND*paleLit.size*dt);
  if(want!==glowing){glowing=want;hpMeter.classList.toggle('mending',want);}}
 return {update,offers,use,reset,light};})();
loadGame();ready=true;
// someone who was already playing before tips existed has no use for the basics
if(tipsFresh&&(hero_.xp>0||hero_.level>1||gold>0||quests.finished>0||Object.keys(quests.active).length)){for(const t of TIPS)tipsSeen.add(t.id);storeTips();}
let last=performance.now();
function tick(now){
 const raw=Math.max(0,Math.min(.05,(now-last)/1000));last=now;
 if(lost)return;
 let dt=raw;freeze=0;
 clock+=dt;
 if(!frozen())for(let i=queue.length-1;i>=0;i--){const q=queue[i];if(q&&(q.s-=dt)<=0){queue.splice(i,1);q.fn();}}
 if(!frozen())for(const k in cd)cd[k]=Math.max(0,cd[k]-dt*(activeBuffs.wind>0?1.4:1));
 if(!frozen()){chainT=Math.max(0,chainT-dt);inv=Math.max(0,inv-dt);dodge=Math.max(0,dodge-dt);}
 updateBuffers(raw);if(heroStop>0&&!frozen()){heroStop-=raw;}
 if(!frozen()&&comboT>0&&(comboT-=dt)<=0)combo=0;
 // movement
 const h=hero.root;let running=false;
 moving=false;
 if(!over&&(!menu||menu==='shop')){
  if(galeT>0){}
  else if(dashT>0){dashT-=dt;was.copy(h.position);h.position.addScaledVector(dashDir,16*dt);pushOut(h.position,KR);dryStep(h.position,was.x,was.z);}
  else{readMove(move);
   if(move.lengthSq()){target=null;cancelFishing();}else if(target){move.subVectors(target,h.position).setY(0);if(move.length()<.15){target=null;move.set(0,0,0);}}
   running=moving=move.lengthSq()>0;
   const pace=5*(activeBuffs.haste>0?1.25:1)*(activeBuffs.wind>0?1.2:1)*(sneaking()?.55:1)*dt;
   if(running){was.copy(h.position);move.normalize();h.position.addScaledVector(move,target?Math.min(pace,h.position.distanceTo(target)):pace);pushOut(h.position,KR);dryStep(h.position,was.x,was.z);
    if(!tipsSeen.has('move')&&(walked+=h.position.distanceTo(was))>4)did('move');
    // give up on a destination that an obstacle blocks
    if(target){stall=h.position.distanceTo(was)<pace*.24?stall+dt:0;if(stall>.25)target=null;}
    let d=Math.atan2(move.x,move.z)-h.rotation.y;d=Math.atan2(Math.sin(d),Math.cos(d));h.rotation.y+=d*Math.min(1,dt*16);}}}
 // action timers: these end the swipe and the tornado, and land the tornado's repeat hits
 if(swing>0&&!(heroStop>0))swing=Math.max(0,swing-dt);
 if(storm>0&&!frozen()){storm=Math.max(0,storm-dt);stormTick-=dt;if(stormTick<=0){stormTick=.32;melee(h.position,STORM_R,stormHit);spellVisual(()=>dust(h.position,4,2));}}
 // pose the rig
 if(!(heroStop>0))poseHero(dt,running);
 hero.body.visible=true;
 if(!over&&!frozen()&&inSafe(h.position.x,h.position.z))hp=Math.min(maxHp(),hp+maxHp()*.08*dt);
 pale.update(dt);
 if(!frozen()){updateCamps(dt);updateFoes(dt);}
 separate();
 updateCompanions(dt);
 updateTown(dt);updateResources(dt);updatePassThree(dt,raw);updateSound(dt,raw);updatePrompt();updateZone(raw);animateWater(clock);
 // effects
 for(let i=fx.length-1;i>=0;i--){const e=fx[i];if(!frozen())e.t+=dt;if(e.t<0)continue;const k=e.t/e.life;if(k>=1){freeFx(e);fx.splice(i,1);continue;}e.m.visible=true;e.step(e.m,k,e.t);}
 // camera
 camPos.lerp(h.position,Math.min(1,raw*5));
 const j=reduce.matches?0:stepShake(raw)*.3*COMFORT[comfort].shake,ck=1-Math.exp(-10*raw);
 cam.dist+=(cam.goal-cam.dist)*ck;cam.yaw+=(cam.yawGoal-cam.yaw)*ck;
 const far=cam.dist*(camera.aspect<1?1.1:1),near=Math.max(0,Math.min(1,(VIEW.dist-cam.dist)/(VIEW.dist-VIEW.min))),pitch=VIEW.pitch-(VIEW.pitch-VIEW.low)*near,flatDist=Math.cos(pitch)*far;
 camera.position.set(camPos.x+Math.sin(cam.yaw)*flatDist+(Math.random()-.5)*j,1.2+Math.sin(pitch)*far+(Math.random()-.5)*j,camPos.z+Math.cos(cam.yaw)*flatDist);
 const ahead=cam.dist*.27;camera.lookAt(camPos.x-Math.sin(cam.yaw)*ahead,1.5,camPos.z-Math.cos(cam.yaw)*ahead);camera.updateMatrixWorld();
 // the glow billboard turns to face the camera
 hero.glow.quaternion.copy(camera.quaternion).premultiply(hero.glow.parent.getWorldQuaternion(glowQ).invert());
 clearView(raw,flatDist);
 updateLabels();updateWildLabels();drawMap(raw);
 // overlays
 heroBar.el.hidden=over;heroBar.i.style.width=hp/maxHp()*100+'%';pin(heroBar.el,headPos.copy(h.position).setY(2.8));
 for(let i=0;i<foes.length;i++){const f=foes[i],b=foeBars[i],gap=hyp(f.g.position.x-h.position.x,f.g.position.z-h.position.z),show=live(f)&&!over&&gap<26&&!f.boss&&f.hp<f.max;if(b.el.hidden===show)b.el.hidden=!show;if(show){b.i.style.width=f.hp/f.max*100+'%';pin(b.el,headPos.copy(f.g.position).setY(f.kind?1.75:1.5));}}
 for(let i=nums.length-1;i>=0;i--){const n=nums[i];n.t+=dt;if(n.t>.9){n.el.remove();nums.splice(i,1);continue;}
  at.copy(n.p);at.y+=out(Math.min(1,n.t/.9))*1.3;at.project(camera);n.el.style.visibility=at.z<1?'':'hidden';
  const pop=n.t<.12?.5+n.t/.12*.9:Math.max(1,1.4-(n.t-.12)*3);
  n.el.style.opacity=Math.min(1,(.9-n.t)*4);n.el.style.transform=`translate(${(at.x+1)/2*stage.clientWidth}px,${(1-at.y)/2*stage.clientHeight}px) translate(-50%,-50%) scale(${pop})`;}
 for(const k in acts){if(k==='storm'||k==='spell2')continue;const cooling=cd[k]>0;acts[k].classList.toggle('cooling',cooling);meter[k].style.width=(1-cd[k]/CD[k])*100+'%';}
 if(zoneEl.textContent!==zone)zoneEl.textContent=zone;const cs=campStatus();if(campEl.textContent!==cs)campEl.textContent=cs;
  const c=combo>1?'Combo ×'+combo:'';if(comboEl.textContent!==c)comboEl.textContent=c;
 updateTips(raw);updateGuide(raw);
 combatFx(raw);seatActors();updateMarkers(raw);feast.update(raw);updatePerf(raw);updateShadows();
 outline.render(scene,camera);
}
renderer.setAnimationLoop(tick);
window.keeper={painted:paintUni,surfaces:{kinds:SURF,uniforms:surfUniforms},pale:{list:PALE,lit:paleLit,seen:paleSeen,mend:MEND},get feast(){return feast.shown;},clock:{lengths:DAY,get on(){return clockOn;},set on(v){setClock(v);},get t(){return tod.t;},set t(v){tod.t=+v||0;},get hour(){return tod.index;}},tips:{list:TIPS,get seen(){return [...tipsSeen];},get on(){return tipsOn;},get now(){return tipNow&&tipNow.id;},set:setTips,reset:resetTips,learn:did},settings:{open:openSettings,vol,setVolume,get buses(){return ac?{master,sfx:sfxBus,ambience:ambBus}:null;}},quests:{config:QUEST_CONFIG,state:quests,status:statusOf,accept:acceptQuest,turnIn:turnInQuest,pin:pinQuest,progress,open:openQuests,data:questData,clean:questClean,get error(){return turnInError;}},routines:{spots:SPOTS,schedules:SCHEDULES,list:SCHEDULED,spotAt,apply:applySchedules,markers},setGraphics,get graphics(){return gfx;},perf:{clutter,lampPool,nodes:RESOURCES,nodeChunks,sun,renderer,get fx(){return fx.length;}},combat:{setComfort,get comfort(){return comfort;},calm:()=>calmCombat(),glints,heroPush,get heroStop(){return heroStop;},get buffers(){return [bufSwipe,bufDash];},get shake(){return shake;},doSwipe,doDash,hurt,damage,aggro,skinsOf,get hero(){return hero;},get heroHp(){return hp;},set heroHp(v){hp=v;},get dodge(){return dodge;},get dashT(){return dashT;},get cd(){return cd;}},VILLAGERS,SPECIALISTS,HOLLOW,makeFigure,ally,familiar,setOrder,setStance,allyGive,allyTake,quickPing,openAlly,hurtAlly,allyStats,openWheel,closeWheel,ALLY_ROSTER,allyShots,sound:soundDebug,get level(){return hero_.level;},get xp(){return hero_.xp;},xpNeed,grantXp,setLevel,openBoard,boss,bossPhase,engageBoss:engage,spawnEnemy,adds,enemyBolts:ebolts,hazards:{rings,waves},get gold(){return gold;},set gold(v){gold=0;addGold(v);},WEAPONS,ARMOUR,SPELLS,POTIONS,equipped,owned,spellSlots,openShop,closeShop,buyItem,sellItem,equipWeapon,equipArmour,equipSpell,usePotion,castSpell,coins,saveGame,loadGame,resetSave,wildlife,loot,bolts,campsites,activeBuffs,get fishing(){return fishing&&fishing.state;},get timeOfDay(){return TIMES[tod.index].name;},setTimeOfDay,craftCamp,castFish,shootBolt,toggleInventory,cookMeal,scene,grid,CAMPS,SAFE,SPECIALISTS,VILLAGERS,RESOURCES,resources,interact,closeTalk,walkable,inSafe,get talking(){return !!talking;},get zone(){return zone;},get offer(){return offer.found?offer.verb:null;},cam,J,have,get audio(){return ac&&ac.state;},sfx,doSwipe,doStorm,doDash,restart,hurt,hero,foes,obstacles,damage,cd,renderer,goto:(x,z)=>{target=new THREE.Vector3(clampB(x),0,clampB(z));},get target(){return target;},get swing(){return swing;},get state(){return {hp,maxHp:maxHp(),combo,best,over,step,storm};}};
}
main().catch(e=>{console.error(e);$('err').hidden=false;});
