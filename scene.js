import * as THREE from "three";
/* 3D scene: five stacked page layers; the front layer carries the live feed. */
(function(){
"use strict";
var PAGES=["Dashboard","Charts","Positions","Alerts","Settings"],LAYER_GAP=1.1;
var container=document.getElementById("sceneWrap");
if(!container)return;
var statusEl=document.getElementById("engineStatus");
function say(t){if(statusEl)statusEl.textContent=t;}
var renderer=null;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}
catch(eGl){
  try{renderer=new THREE.WebGLRenderer({antialias:false,alpha:true,failIfMajorPerformanceCaveat:false});}
  catch(eGl2){
    var wf=document.getElementById("webglFail");
    if(wf){
      wf.hidden=false;
      var openLink=document.getElementById("webglOpen"),pageUrl=String(document.URL||"");
      if(openLink&&pageUrl.indexOf("http")===0){
        if(/Android/.test(navigator.userAgent)){
          openLink.href="intent://"+pageUrl.replace(/^[a-z]+:\/\//,"")+"#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url="+encodeURIComponent(pageUrl)+";end";
        }else{openLink.href=pageUrl;}
        openLink.style.display="inline-block";
      }
    }
    say("3D renderer unavailable in this browser or window.");
    return;
  }
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
renderer.setSize(container.clientWidth,container.clientHeight);
container.appendChild(renderer.domElement);
var scene=new THREE.Scene();
scene.background=new THREE.Color(0x0b0e14);
var camera=new THREE.PerspectiveCamera(50,container.clientWidth/container.clientHeight,0.1,100);
camera.position.set(0,0,9);
scene.add(new THREE.AmbientLight(0xffffff,0.9));
var key=new THREE.DirectionalLight(0xffffff,0.7);key.position.set(3,4,6);scene.add(key);
var deck=new THREE.Group();scene.add(deck);
function labelTexture(name){
  var c=document.createElement("canvas");c.width=1024;c.height=576;
  var ctx=c.getContext("2d");
  ctx.fillStyle="#131824";ctx.fillRect(0,0,c.width,c.height);
  ctx.strokeStyle="#232b3d";ctx.lineWidth=6;ctx.strokeRect(3,3,c.width-6,c.height-6);
  ctx.fillStyle="#e8ecf4";ctx.font="600 96px system-ui, sans-serif";ctx.fillText(name,48,300);
  ctx.fillStyle="#4f8cff";ctx.fillRect(48,340,260,10);
  var t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function slotY(slot){return slot*0.35-0.7;}
var layers=[],feedMaterial=null;
for(var i=0;i<PAGES.length;i++){
  var material;
  if(i===0){feedMaterial=new THREE.MeshBasicMaterial({color:0xffffff});material=feedMaterial;}
  else material=new THREE.MeshBasicMaterial({map:labelTexture(PAGES[i])});
  var mesh=new THREE.Mesh(new THREE.PlaneGeometry(6.4,3.6),material);
  mesh.position.set(0,slotY(i),-i*LAYER_GAP);
  mesh.userData={index:i,name:PAGES[i],targetZ:-i*LAYER_GAP,targetY:slotY(i)};
  deck.add(mesh);layers.push(mesh);
  var edge=new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry),new THREE.LineBasicMaterial({color:i===0?0x4f8cff:0x3a465e}));
  mesh.add(edge);
}
var capture=window.ScreenCaptureModule,feedVideo=capture&&capture.video,feedTexture=null;
function attachFeed(){
  if(!feedVideo||feedTexture)return;
  feedTexture=new THREE.VideoTexture(feedVideo);
  feedTexture.colorSpace=THREE.SRGBColorSpace;
  feedMaterial.map=feedTexture;feedMaterial.needsUpdate=true;
  say("Live screen feed is on the front layer. Drag to orbit, scroll to zoom, click a layer to bring it forward.");
}
attachFeed();
if(capture&&capture.video&&!feedTexture){
  var tries=0,poll=setInterval(function(){attachFeed();if(feedTexture||++tries>50)clearInterval(poll);},200);
}
var targetRotX=0,targetRotY=0,targetZoom=9,dragging=false,lastX=0,lastY=0;
function orbitBy(dx,dy){targetRotY=Math.max(-0.7,Math.min(0.7,targetRotY+dx));targetRotX=Math.max(-0.5,Math.min(0.5,targetRotX+dy));}
function zoomBy(d){targetZoom=Math.max(2.5,Math.min(16,targetZoom+d));}
container.addEventListener("pointerdown",function(e){dragging=true;lastX=e.clientX;lastY=e.clientY;container.setPointerCapture(e.pointerId);});
container.addEventListener("pointermove",function(e){if(!dragging)return;orbitBy((e.clientX-lastX)*0.004,(e.clientY-lastY)*0.004);lastX=e.clientX;lastY=e.clientY;});
container.addEventListener("pointerup",function(){dragging=false;});
container.addEventListener("wheel",function(e){e.preventDefault();zoomBy(e.deltaY*0.008);},{passive:false});
var raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
container.addEventListener("click",function(e){
  var rect=renderer.domElement.getBoundingClientRect();
  pointer.x=((e.clientX-rect.left)/rect.width)*2-1;
  pointer.y=-((e.clientY-rect.top)/rect.height)*2+1;
  raycaster.setFromCamera(pointer,camera);
  var hit=raycaster.intersectObjects(layers)[0];
  if(hit)focusLayer(hit.object.userData.index);
});
function focusLayer(index){
  if(index<0||index>=layers.length)return;
  if(index!==0){
    var a=layers[0],b=layers[index];
    var tmp=a.userData.index;a.userData.index=b.userData.index;b.userData.index=tmp;
  }
  layers.forEach(function(m){m.userData.targetZ=-m.userData.index*LAYER_GAP;m.userData.targetY=slotY(m.userData.index);});
  targetZoom=6;
  say("Front layer: "+layers.find(function(m){return m.userData.index===0;}).userData.name+". Scroll back out to see the whole deck.");
  markActive();
}
function focusLayerByName(name){
  for(var i=0;i<layers.length;i++){if(layers[i].userData.name===name&&layers[i].visible){focusLayer(i);return true;}}
  return false;
}
function pickLayer(nx,ny){
  pointer.x=nx;pointer.y=ny;
  raycaster.setFromCamera(pointer,camera);
  var hit=raycaster.intersectObjects(layers)[0];
  return hit?hit.object.userData.index:null;
}
var spinning=true,spinDir=1;
function tick(){
  if(spinning&&!dragging){
    targetRotY+=0.0012*spinDir;
    if(targetRotY>0.3){targetRotY=0.3;spinDir=-1;}
    if(targetRotY<-0.3){targetRotY=-0.3;spinDir=1;}
  }
  deck.rotation.x+=(targetRotX-deck.rotation.x)*0.12;
  deck.rotation.y+=(targetRotY-deck.rotation.y)*0.12;
  camera.position.z+=(targetZoom-camera.position.z)*0.12;
  layers.forEach(function(m){
    m.position.z+=(m.userData.targetZ-m.position.z)*0.14;
    m.position.y+=(m.userData.targetY-m.position.y)*0.14;
  });
  renderer.render(scene,camera);
  requestAnimationFrame(tick);
}
tick();
var prevBtn=document.getElementById("prevBtn"),nextBtn=document.getElementById("nextBtn"),resetBtn=document.getElementById("resetBtn"),spinBtn=document.getElementById("spinBtn"),layerButtonsEl=document.getElementById("layerButtons"),pageButtons={};
function frontName(){return layers.find(function(m){return m.userData.index===0;}).userData.name;}
function markActive(){
  if(!layerButtonsEl)return;
  PAGES.forEach(function(name){pageButtons[name].setAttribute("aria-pressed",name===frontName()?"true":"false");});
}
function stepLayer(dir){
  var pos=PAGES.indexOf(frontName());
  for(var s=1;s<=PAGES.length;s++){
    var name=PAGES[((pos+dir*s)%PAGES.length+PAGES.length)%PAGES.length];
    var mesh=layers.find(function(m){return m.userData.name===name;});
    if(mesh&&mesh.visible){focusLayerByName(name);return;}
  }
}
if(prevBtn)prevBtn.addEventListener("click",function(){stepLayer(-1);});
if(nextBtn)nextBtn.addEventListener("click",function(){stepLayer(1);});
if(resetBtn)resetBtn.addEventListener("click",function(){targetRotX=0;targetRotY=0;targetZoom=9;say("Whole deck. Click a layer, or use the buttons below, to bring one forward.");});
if(spinBtn)spinBtn.addEventListener("click",function(){spinning=!spinning;spinBtn.textContent=spinning?"Pause the slow spin":"Resume the slow spin";});
if(layerButtonsEl){
  PAGES.forEach(function(name){
    var b=document.createElement("button");b.className="secondary";b.textContent=name;
    b.addEventListener("click",function(){focusLayerByName(name);});
    layerButtonsEl.appendChild(b);pageButtons[name]=b;
  });
}
markActive();
window.addEventListener("resize",function(){
  var w=container.clientWidth,h=container.clientHeight;
  camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h);
});
function setDisplaysVisible(names){
  var shown=0;
  layers.forEach(function(m){
    var vis=m.userData.index===0||names.indexOf(m.userData.name)!==-1;
    m.visible=vis;
    if(pageButtons[m.userData.name])pageButtons[m.userData.name].style.display=vis?"":"none";
    if(vis)shown++;
  });
  markActive();
  return shown;
}
window.Scene3D={orbitBy:orbitBy,zoomBy:zoomBy,focusLayer:focusLayer,focusLayerByName:focusLayerByName,stepLayer:stepLayer,frontName:frontName,pickLayer:pickLayer,setDisplaysVisible:setDisplaysVisible,layerNames:PAGES.slice()};
})();
