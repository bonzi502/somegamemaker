import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {TransformControls} from 'three/addons/controls/TransformControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Install diagnostics immediately so initialization errors are visible in the editor.
window.addEventListener('error', e => {
  console.error(e.error || e.message);
  const h=document.querySelector('#hint');
  if(h) h.textContent='Editor error: '+(e.message||'unknown error');
});
window.addEventListener('unhandledrejection', e => {
  console.error(e.reason);
  const h=document.querySelector('#hint');
  if(h) h.textContent='A resource failed to load. Check CDN access and asset paths.';
});

const viewport=document.querySelector('#game'), status=document.querySelector('#status');
const scene=new THREE.Scene();scene.background=new THREE.Color(0x9aa8bb);
scene.fog=new THREE.Fog(0x9aa8bb,35,100);
const camera=new THREE.PerspectiveCamera(55,1,.1,300);camera.position.set(10,9,13);
const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.outputColorSpace=THREE.SRGBColorSpace;viewport.appendChild(renderer.domElement);
const orbit=new OrbitControls(camera,renderer.domElement);orbit.target.set(0,1,0);orbit.enableDamping=true;
scene.add(new THREE.HemisphereLight(0xffffff,0x667080,2));const sun=new THREE.DirectionalLight(0xffffff,2.3);sun.position.set(8,15,7);sun.castShadow=true;scene.add(sun);
const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),new THREE.MeshStandardMaterial({color:0x66736d,roughness:1}));floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;scene.add(floor);
const grid=new THREE.GridHelper(100,100,0x394b48,0x84918a);grid.position.y=.01;scene.add(grid);
let world,rapierReady=false,objects=[],selected=null,playing=false,player=null,playerBody=null,clock=new THREE.Clock(),keys={},joystick={x:0,z:0},attackCooldown=0;
const loader=new GLTFLoader(), models={};
const teamColors={blue:0x4d83ff,red:0xf04c58,green:0x46c77a,yellow:0xf0c84c};
const $=s=>document.querySelector(s);
function resize(){const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h)}
new ResizeObserver(resize).observe(viewport);resize();
// Keep the viewport rendering even if a later editor control fails to initialize.
(function renderViewport(){requestAnimationFrame(renderViewport);orbit.update();renderer.render(scene,camera)})();
// Rapier loads separately so a physics CDN problem cannot blank the Three.js editor.
let RAPIER=null;
(async()=>{
  try {
    const rapierModule = await import('https://cdn.jsdelivr.net/npm/@dimforge/rapier3d-compat@0.17.3/+esm');
    RAPIER = rapierModule.default || rapierModule;
    await RAPIER.init();
    world = new RAPIER.World({x:0,y:-9.81,z:0});
    world.createCollider(RAPIER.ColliderDesc.cuboid(50,.1,50).setTranslation(0,-.1,0));
    rapierReady = true;
    console.info('Rapier physics initialized');
    if (status) status.textContent = 'EDITOR';
  } catch (err) {
    console.error('Rapier unavailable; editor remains available.', err);
    if (status) status.textContent = 'EDITOR · PHYSICS OFFLINE';
    const hint = $('#hint');
    if (hint) hint.textContent = 'Editor ready. Physics is offline; check the Rapier CDN connection to play.';
  }
})();
const modelEntries = {guy:'./assets/guy.glb',male2:'./assets/male2.glb',building:'./assets/building.glb'};
const modelsReady = Promise.all(Object.entries(modelEntries).map(async ([k,url]) => {
  try { models[k] = await loader.loadAsync(url); }
  catch (e) { console.warn('Could not load model', url, e); }
}));

// Model loading runs in the background through modelsReady; do not block editor startup.

function renderModelPreview(kind,canvasId){
 const gltf=models[kind],canvas=document.getElementById(canvasId);if(!gltf||!canvas)return;
 const mini=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});mini.setPixelRatio(1);mini.setSize(canvas.width,canvas.height,false);
 const sc=new THREE.Scene();sc.background=new THREE.Color(0x202a40);sc.add(new THREE.HemisphereLight(0xffffff,0x667080,2));
 const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(3,5,4);sc.add(light);
 const model=gltf.scene.clone(true);const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());model.position.sub(center);sc.add(model);
 const cam=new THREE.PerspectiveCamera(35,canvas.width/canvas.height,.01,100);const max=Math.max(size.x,size.y,size.z,1);cam.position.set(max*1.8,max*1.2,max*2.1);cam.lookAt(0,0,0);mini.render(sc,cam);
}
modelsReady.then(()=>{for(const [kind,id] of [['guy','preview-guy'],['male2','preview-male2'],['building','preview-building']])renderModelPreview(kind,id);});
function makeBlock(kind){let geo=kind==='wedge'?new THREE.BufferGeometry():new THREE.BoxGeometry(1,1,1);if(kind==='wedge'){const v=[-.5,0,-.5,.5,0,-.5,.5,0,.5,-.5,0,.5,-.5,1,-.5,.5,1,-.5];geo.setAttribute('position',new THREE.Float32BufferAttribute(v,3));geo.setIndex([0,2,1,0,3,2,0,1,5,0,5,4,1,2,5,2,3,4,2,4,5,3,0,4]);geo.computeVertexNormals()}const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:0x6b8cff}));mesh.castShadow=true;mesh.receiveShadow=true;return mesh}
function tintModel(root,color){root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;if(o.material){o.material=o.material.clone();o.material.color?.set(color)}}})}
function add(kind){let root;if(kind==='block'||kind==='wedge')root=makeBlock(kind);else if(models[kind]){root=models[kind].scene.clone(true);if(kind!=='building')tintModel(root,teamColors.blue);const box=new THREE.Box3().setFromObject(root),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());const target=kind==='building'?5:2.1;const fit=target/Math.max(size.x,size.y,size.z,0.001);root.position.x-=center.x;root.position.z-=center.z;root.position.y-=box.min.y;root.scale.setScalar(fit)}else{root=new THREE.Group();const body=new THREE.Mesh(new THREE.CapsuleGeometry(.32,.8,4,8),new THREE.MeshStandardMaterial({color:teamColors.blue}));body.position.y=1;root.add(body)}
root.position.set((Math.random()-.5)*5,kind==='block'||kind==='wedge'?.5:0,(Math.random()-.5)*5);scene.add(root);
const o={id:crypto.randomUUID(),kind,name:kind==='male2'?'Male 2':kind==='building'?'Building':kind[0].toUpperCase()+kind.slice(1),root,team:'blue',mode:'npc',behavior:'wander',health:100,speed:2.5,dead:false,ragdoll:null,walkT:Math.random()*6,baseColor:kind==='block'||kind==='wedge'?0x6b8cff:teamColors.blue};objects.push(o);refreshList();select(o);return o}
function refreshList(){const box=$('#objectList');box.innerHTML='';objects.forEach(o=>{const b=document.createElement('button');b.className='list-item';b.textContent=(o.mode==='player'?'★ ':'')+o.name;b.onclick=()=>select(o);box.appendChild(b)})}
const gizmo=new TransformControls(camera,renderer.domElement);gizmo.addEventListener('dragging-changed',e=>orbit.enabled=!e.value);gizmo.addEventListener('objectChange',()=>syncInputs());scene.add(gizmo.getHelper());
function select(o){selected=o;gizmo.detach();if(o){gizmo.attach(o.root);$('#emptyProps').hidden=true;$('#props').hidden=false;$('#pName').value=o.name;$('#basicProps').hidden=!['block','wedge'].includes(o.kind);$('#charProps').hidden=!['guy','male2'].includes(o.kind);$('#pColor').value='#'+o.baseColor.toString(16).padStart(6,'0');$('#pTeam').value=o.team;$('#pMode').value=o.mode;$('#pBehavior').value=o.behavior;$('#pHealth').value=o.health;$('#pSpeed').value=o.speed;syncInputs()}else{$('#emptyProps').hidden=false;$('#props').hidden=true}}
function syncInputs(){if(!selected)return;const p=selected.root.position;$('#pX').value=p.x.toFixed(2);$('#pY').value=p.y.toFixed(2);$('#pZ').value=p.z.toFixed(2);$('#pRot').value=THREE.MathUtils.radToDeg(selected.root.rotation.y).toFixed(0);$('#pScale').value=selected.root.scale.x.toFixed(2)}
function applyTeam(o){o.team=$('#pTeam').value;const c=teamColors[o.team];o.root.traverse(n=>{if(n.isMesh&&n.material?.color){n.material=n.material.clone();n.material.color.set(c)}});o.baseColor=c}
$('#pName').onchange=()=>{if(selected){selected.name=$('#pName').value;refreshList()}};$('#pColor').oninput=()=>{if(selected){selected.baseColor=parseInt($('#pColor').value.slice(1),16);selected.root.material?.color.set(selected.baseColor)}};
$('#pTeam').onchange=()=>selected&&applyTeam(selected);$('#pMode').onchange=()=>{if(!selected)return;selected.mode=$('#pMode').value;if(selected.mode==='player'){objects.forEach(o=>{if(o!==selected)o.mode='npc'});player=selected}refreshList()};
$('#pBehavior').onchange=()=>selected&&(selected.behavior=$('#pBehavior').value);$('#pHealth').onchange=()=>selected&&(selected.health=Math.max(1,Math.min(100,+$('#pHealth').value||100)));$('#pSpeed').onchange=()=>selected&&(selected.speed=Math.max(.5,Math.min(8,+$('#pSpeed').value||2.5)));
for(const id of ['pX','pY','pZ','pRot','pScale'])$('#'+id).onchange=()=>{if(!selected)return;const o=selected,p=o.root.position;if(id==='pX')p.x=+$('#pX').value;if(id==='pY')p.y=+$('#pY').value;if(id==='pZ')p.z=+$('#pZ').value;if(id==='pRot')o.root.rotation.y=THREE.MathUtils.degToRad(+$('#pRot').value);if(id==='pScale')o.root.scale.setScalar(Math.max(.2,+$('#pScale').value));syncInputs()};
$('#deleteBtn').onclick=()=>{if(!selected)return;scene.remove(selected.root);objects=objects.filter(o=>o!==selected);if(player===selected)player=null;select(null);refreshList()};
$('#moveTool').onclick=()=>gizmo.setMode('translate');$('#rotateTool').onclick=()=>gizmo.setMode('rotate');$('#scaleTool').onclick=()=>gizmo.setMode('scale');
document.querySelectorAll('.object-btn').forEach(b=>b.onclick=()=>add(b.dataset.kind));
renderer.domElement.addEventListener('pointerdown',e=>{if(playing||gizmo.axis)return;const r=renderer.domElement.getBoundingClientRect(),m=new THREE.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),ray=new THREE.Raycaster();ray.setFromCamera(m,camera);const hits=ray.intersectObjects(objects.map(o=>o.root),true);if(hits.length){let obj=hits[0].object;let o=objects.find(x=>{let n=obj;while(n){if(n===x.root)return true;n=n.parent}return false});if(o)select(o)}});

window.addEventListener('keydown',e=>{keys[e.key.toLowerCase()]=true;if([' ','arrowup','arrowdown'].includes(e.key))e.preventDefault();if(e.key.toLowerCase()==='r'&&!playing)gizmo.setMode('rotate');if(e.key.toLowerCase()==='t'&&!playing)gizmo.setMode('translate');if(e.key.toLowerCase()==='s'&&!playing&&e.shiftKey)gizmo.setMode('scale');if(e.key.toLowerCase()==='y'&&playing)attack()});
window.addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
const stick=$('#stick'),knob=$('#stickKnob');let stickId=null;
stick.addEventListener('pointerdown',e=>{stickId=e.pointerId;stick.setPointerCapture(stickId);moveStick(e)});stick.addEventListener('pointermove',e=>{if(e.pointerId===stickId)moveStick(e)});stick.addEventListener('pointerup',()=>{stickId=null;joystick={x:0,z:0};knob.style.transform='translate(0,0)'});
function moveStick(e){const r=stick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.hypot(dx,dy),s=Math.min(1,48/(len||1));joystick={x:dx*s/48,z:dy*s/48};knob.style.transform=`translate(${dx*s}px,${dy*s}px)`}
$('#jumpBtn').onclick=()=>jump();$('#attackBtn').onclick=()=>attack();
function jump(){if(!playing||!playerBody||!rapierReady)return;const v=playerBody.linvel();if(Math.abs(v.y)<.15)playerBody.applyImpulse({x:0,y:5.5,z:0},true)}
function attack(){if(!playing||attackCooldown>0||!player)return;attackCooldown=.55;for(const o of objects){if(o!==player&&o.kind!=='block'&&o.kind!=='wedge'&&o.kind!=='building'&&!o.dead&&o.root.position.distanceTo(player.root.position)<2.1){o.health=Math.max(0,o.health-25);if(o.health===0)kill(o)}}}
function makePlayerBody(o){if(!rapierReady)return;if(o.body)world.removeRigidBody(o.body);o.body=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(o.root.position.x,Math.max(.9,o.root.position.y+1),o.root.position.z).lockRotations());o.collider=world.createCollider(RAPIER.ColliderDesc.capsule(.48,.34).setFriction(.8),o.body);if(o===player)playerBody=o.body}
function kill(o){if(o.dead)return;o.dead=true;if(o.body){world.removeRigidBody(o.body);o.body=null}createBoneRagdoll(o);if(o===player){playing=false;$('#loseScreen').classList.add('show');status.textContent='DEFEAT'}}
function createBoneRagdoll(o){
 if(!rapierReady){scene.remove(o.root);return;}
 // A physical articulated skeleton: separate rigid capsule bones connected by spherical joints.
 const g=new THREE.Group();g.position.copy(o.root.position);scene.add(g);const mat=new THREE.MeshStandardMaterial({color:teamColors[o.team]||0x8fa4c8});
 const parts=[['torso',[0,1.25,0],[0,1.85,0],.23],['head',[0,1.9,0],[0,2.25,0],.17],['upperL',[-.25,1.75,0],[-.48,1.35,0],.105],['lowerL',[-.48,1.35,0],[-.56,.95,0],.085],['upperR',[.25,1.75,0],[.48,1.35,0],.105],['lowerR',[.48,1.35,0],[.56,.95,0],.085],['thighL',[-.13,1.05,0],[-.16,.62,0],.13],['shinL',[-.16,.62,0],[-.16,.18,0],.095],['thighR',[.13,1.05,0],[.16,.62,0],.13],['shinR',[.16,.62,0],[.16,.18,0],.095]];
 const bodies={};for(const [name,a,b,r] of parts){const A=new THREE.Vector3(...a),B=new THREE.Vector3(...b),mid=A.clone().add(B).multiplyScalar(.5).add(g.position),len=A.distanceTo(B);const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(r,Math.max(.02,len-r*2),4,8),mat);mesh.position.copy(mid);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),B.clone().sub(A).normalize());mesh.castShadow=true;g.add(mesh);const rb=world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(mid.x,mid.y,mid.z).setLinearDamping(.4));world.createCollider(RAPIER.ColliderDesc.capsule(Math.max(.03,len/2-r),r).setDensity(1),rb);bodies[name]={rb,mesh}}
 const links=[['torso','head',[0,2.0,0]],['torso','upperL',[-.25,1.7,0]],['upperL','lowerL',[-.48,1.35,0]],['torso','upperR',[.25,1.7,0]],['upperR','lowerR',[.48,1.35,0]],['torso','thighL',[-.13,1.05,0]],['thighL','shinL',[-.16,.62,0]],['torso','thighR',[.13,1.05,0]],['thighR','shinR',[.16,.62,0]]];
 for(const [a,b,p] of links){const anchor=new THREE.Vector3(...p).add(g.position),localA=anchor.clone().sub(bodies[a].mesh.position),localB=anchor.clone().sub(bodies[b].mesh.position);world.createImpulseJoint(RAPIER.JointData.spherical({x:localA.x,y:localA.y,z:localA.z},{x:localB.x,y:localB.y,z:localB.z}),bodies[a].rb,bodies[b].rb,true)}
 o.ragdoll={g,bodies};scene.remove(o.root)
}
function updateRagdolls(){for(const o of objects){if(!o.ragdoll)continue;for(const p of Object.values(o.ragdoll.bodies)){const t=p.rb.translation(),q=p.rb.rotation();p.mesh.position.set(t.x,t.y,t.z);p.mesh.quaternion.set(q.x,q.y,q.z,q.w)}}}
function animateWalk(o,dt,moving){o.walkT+=dt*(moving?8:2);const sk=[];o.root.traverse(n=>{if(n.isSkinnedMesh&&n.skeleton)sk.push(...n.skeleton.bones)});for(const b of sk){const n=(b.name||'').toLowerCase();if(n.includes('upperleg'))b.rotation.x=Math.sin(o.walkT)*(moving?.48:.025)*(n.includes('_l')?-1:1);if(n.includes('lowerleg'))b.rotation.x=Math.max(0,Math.sin(o.walkT+.8))*(moving?.45:.02);if(n.includes('upperarm'))b.rotation.x=Math.sin(o.walkT+Math.PI)*(moving?.3:.02)*(n.includes('_l')?-1:1)}}
function moveChar(o,dir,dt){const moving=dir.lengthSq()>.01;if(moving){dir.normalize();o.root.position.addScaledVector(dir,o.speed*dt);o.root.rotation.y=Math.atan2(dir.x,dir.z)}animateWalk(o,dt,moving)}
function startGame(){if(!rapierReady){$('#hint').textContent='Physics is offline. Reload with an internet connection to play.';return;}if(!player){player=objects.find(o=>o.kind==='guy'||o.kind==='male2')||add('guy');player.mode='player';refreshList()}objects.forEach(o=>{if(o.kind==='guy'||o.kind==='male2')makePlayerBody(o)});playerBody=player.body;playing=true;$('#loseScreen').classList.remove('show');status.textContent='PLAYING';gizmo.detach();$('#hint').textContent='WASD / joystick · Space jump · Y / Attack hit nearby opponents';}
function stopGame(){playing=false;status.textContent='EDITOR';$('#loseScreen').classList.remove('show');if(player&&player.body){world.removeRigidBody(player.body);player.body=null}playerBody=null;$('#hint').textContent='Select an object • drag to move • T move · R rotate · Shift+S scale';}
$('#playBtn').onclick=startGame;$('#stopBtn').onclick=stopGame;$('#retryBtn').onclick=()=>{for(const o of objects){if(o.ragdoll){for(const p of Object.values(o.ragdoll.bodies))world.removeRigidBody(p.rb);scene.remove(o.ragdoll.g);o.ragdoll=null;o.root.visible=true;scene.add(o.root);o.dead=false;o.health=100}}stopGame();startGame()};
function frame(){requestAnimationFrame(frame);const dt=Math.min(clock.getDelta(),.04);orbit.update();if(playing){attackCooldown=Math.max(0,attackCooldown-dt);const forward=new THREE.Vector3(-Math.sin(camera.rotation.y),0,-Math.cos(camera.rotation.y));const right=new THREE.Vector3(forward.z,0,-forward.x);let dir=new THREE.Vector3();if(keys.w||keys.arrowup)dir.add(forward);if(keys.s||keys.arrowdown)dir.sub(forward);if(keys.d||keys.arrowright)dir.add(right);if(keys.a||keys.arrowleft)dir.sub(right);dir.x+=joystick.x;dir.z+=joystick.z;if(player&&!player.dead&&playerBody){const vel=playerBody.linvel();if(dir.lengthSq()>.01){dir.normalize();playerBody.setLinvel({x:dir.x*player.speed,y:vel.y,z:dir.z*player.speed},true);player.root.position.set(playerBody.translation().x,playerBody.translation().y-1,playerBody.translation().z);player.root.rotation.y=Math.atan2(dir.x,dir.z);animateWalk(player,dt,true)}else{playerBody.setLinvel({x:0,y:vel.y,z:0},true);player.root.position.set(playerBody.translation().x,playerBody.translation().y-1,playerBody.translation().z);animateWalk(player,dt,false)}}for(const o of objects){if(o===player||o.dead||!['guy','male2'].includes(o.kind))continue;let d=new THREE.Vector3();if(o.behavior==='wander'){o.walkT+=dt;if(!o.wanderTarget||o.root.position.distanceTo(o.wanderTarget)<.6)o.wanderTarget=new THREE.Vector3((Math.random()-.5)*18,0,(Math.random()-.5)*18);d.copy(o.wanderTarget).sub(o.root.position)}else if(o.behavior==='follow'&&player)d.copy(player.root.position).sub(o.root.position);else if(o.behavior==='chase'&&player&&o.team!==player.team)d.copy(player.root.position).sub(o.root.position);if(d.length()>1.2&&o.body){d.normalize();o.body.setLinvel({x:d.x*o.speed,y:o.body.linvel().y,z:d.z*o.speed},true);o.root.rotation.y=Math.atan2(d.x,d.z);animateWalk(o,dt,true)}else if(o.body){o.body.setLinvel({x:0,y:o.body.linvel().y,z:0},true);animateWalk(o,dt,false)}}if(rapierReady&&world)world.step();for(const o of objects){if(o.body&&o!==player){const t=o.body.translation();o.root.position.set(t.x,t.y-1,t.z)}}updateRagdolls()}
frame();

