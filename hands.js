/* Gesture control: MediaPipe Hand Landmarker in this tab; no video ever leaves it. */
function dist(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
function clamp01(v){return Math.max(0,Math.min(1,v));}
function handScale(lm){return dist(lm[0],lm[9])||1e-6;}
function palmCenter(lm){
  var ids=[0,5,9,13,17],x=0,y=0;
  for(var j=0;j<ids.length;j++){x+=lm[ids[j]].x;y+=lm[ids[j]].y;}
  return {x:x/ids.length,y:y/ids.length};
}
function pointScore(lm){
  var s=handScale(lm);
  var ext=dist(lm[0],lm[8])/s-dist(lm[0],lm[6])/s;
  var curl=(dist(lm[0],lm[12])/s-dist(lm[0],lm[9])/s)+(dist(lm[0],lm[16])/s-dist(lm[0],lm[13])/s)+(dist(lm[0],lm[20])/s-dist(lm[0],lm[17])/s);
  return ext+0.5*curl;
}
function pinchScore(lm){
  var s=handScale(lm);
  return 1-clamp01(dist(lm[4],lm[8])/s/0.6);
}
var swipeTrail=[];
function swipeScore(lm){
  var p=palmCenter(lm);
  var prev=swipeTrail.length?swipeTrail[swipeTrail.length-1]:null;
  swipeTrail.push(p);
  if(swipeTrail.length>36)swipeTrail.shift();
  if(!prev||swipeTrail.length<12)return 0;
  var first=swipeTrail[0];
  return clamp01((first.x-p.x)*6)-clamp01((p.x-first.x)*6);
}
class GestureRecognizer{
  constructor(opts={}){
    this.threshold=opts.threshold??0.72;
    this.cooldownMs=opts.cooldownMs??700;
    this.lastFire=new Map();
  }
  update(lm,nowMs){
    if(!lm||lm.length!==21)return null;
    var scores={point:pointScore(lm),pinch:pinchScore(lm),"swipe left":Math.max(0,swipeScore(lm)),"swipe right":Math.max(0,-swipeScore(lm))};
    var best=null,bestScore=-Infinity;
    for(const[name,s]of Object.entries(scores)){if(s>bestScore){bestScore=s;best=name;}}
    if(bestScore<this.threshold)return null;
    var last=this.lastFire.get(best)??-Infinity;
    if(nowMs-last<this.cooldownMs)return null;
    this.lastFire.set(best,nowMs);
    return {gesture:best,score:bestScore,at:nowMs};
  }
}
function demoHand(tMs){
  var lm=[],t=tMs/1000,phase=Math.floor(t/3)%4;
  var cx=0.5+0.25*Math.sin(t*0.9),cy=0.5+0.15*Math.cos(t*0.7);
  for(var i=0;i<21;i++)lm.push({x:cx+0.02*Math.sin(i*1.7+t),y:cy+0.02*Math.cos(i*2.3+t)});
  if(phase===0){lm[8]={x:cx+0.14,y:cy-0.18};lm[12]={x:cx,y:cy+0.05};}
  if(phase===1){lm[4]={x:cx+0.05,y:cy-0.05};lm[8]={x:cx+0.06,y:cy-0.04};}
  if(phase===2){lm.forEach(function(p){p.x+=Math.min(0.3,(t%3)*0.15);});}
  if(phase===3){lm.forEach(function(p){p.x-=Math.min(0.3,(t%3)*0.15);});}
  return lm;
}
var video=document.getElementById("gcam"),overlay=document.getElementById("goverlay"),octx=overlay.getContext("2d");
var gplaceholder=document.getElementById("gplaceholder"),gbadge=document.getElementById("gbadge");
var gstatus=document.getElementById("gstatus"),gstatusText=document.getElementById("gstatusText");
var logEl=document.getElementById("glog"),actionText=document.getElementById("actionText");
var startCamBtn=document.getElementById("gStartCam"),stopCamBtn=document.getElementById("gStopCam");
var runDemoBtn=document.getElementById("gRunDemo"),stopDemoBtn=document.getElementById("gStopDemo");
var recognizer=new GestureRecognizer();
var MODEL_URL="https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
var WASM_ROOT="https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
let landmarker=null,camStream=null,demoRaf=null,lastVideoTime=-1,lastDetectMs=0;
function setGStatus(kind,text){gstatus.className="status "+kind;gstatusText.textContent=text;}
function logLine(g,what){
  var row=document.createElement("div");
  var time=new Date().toLocaleTimeString([],{hour12:false});
  row.innerHTML="<b>"+g.gesture+"</b> → "+what+" · "+Math.round(g.score*100)+"% · "+time;
  logEl.prepend(row);
  while(logEl.children.length>12)logEl.removeChild(logEl.lastChild);
}
function showAction(g,what){actionText.textContent=g.gesture+" → "+what;logLine(g,what);}
function act(g,lm){
  var s=window.Scene3D;
  if(!s)return;
  var what="";
  if(g.gesture==="swipe left"){s.stepLayer(1);what="next layer: "+s.frontName();}
  else if(g.gesture==="swipe right"){s.stepLayer(-1);what="previous layer: "+s.frontName();}
  else if(g.gesture==="pinch"){s.zoomBy(-1.2);what="zoom in";}
  else if(g.gesture==="point"&&lm){
    var palm=palmCenter(lm),fx=1-palm.x;
    var hit=s.pickLayer(fx*2-1,-(palm.y*2-1));
    if(hit===null||hit===undefined)what="no layer under your hand";
    else{s.focusLayer(hit);what="focus: "+s.frontName();}
  }else what="(no action wired)";
  showAction(g,what);
}
function drawHand(lm){
  var w=overlay.width,h=overlay.height;
  octx.clearRect(0,0,w,h);
  if(!lm)return;
  octx.fillStyle="#4f8cff";
  for(var j=0;j<lm.length;j++){
    octx.beginPath();octx.arc(lm[j].x*w,lm[j].y*h,4,0,Math.PI*2);octx.fill();
  }
  octx.strokeStyle="rgba(232,236,244,.55)";octx.lineWidth=2;
  var BONES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
  octx.beginPath();
  for(var k=0;k<BONES.length;k++){
    octx.moveTo(lm[BONES[k][0]].x*w,lm[BONES[k][0]].y*h);
    octx.lineTo(lm[BONES[k][1]].x*w,lm[BONES[k][1]].y*h);
  }
  octx.stroke();
}
function clearOverlay(){octx.clearRect(0,0,overlay.width,overlay.height);}
async function loadModel(){
  var vision=await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14");
  var fileset=await vision.FilesetResolver.forVisionTasks(WASM_ROOT);
  landmarker=await vision.HandLandmarker.createFromOptions(fileset,{
    baseOptions:{modelAssetPath:MODEL_URL,delegate:"GPU"},
    runningMode:"VIDEO",numHands:2
  });
}
function loop(){
  if(!camStream||!landmarker)return;
  var tickMs=performance.now();
  if(video.currentTime!==lastVideoTime&&tickMs-lastDetectMs>66){
    lastDetectMs=tickMs;lastVideoTime=video.currentTime;
    var res=landmarker.detectForVideo(video,performance.now());
    var now=performance.now(),shown=false;
    if(res&&res.landmarks){
      for(var j=0;j<res.landmarks.length;j++){
        var lm=res.landmarks[j];
        drawHand(lm);shown=true;
        var g=recognizer.update(lm,now);
        if(g)act(g,lm);
      }
    }
    if(!shown)clearOverlay();
  }
  requestAnimationFrame(loop);
}
function demoLoop(){
  if(!demoRaf)return;
  var tMs=performance.now(),lm=demoHand(tMs);
  drawHand(lm);
  var g=recognizer.update(lm,tMs);
  if(g)act(g,lm);
  demoRaf=requestAnimationFrame(demoLoop);
}
function runDemo(){
  stopCamera(true);
  demoRaf=requestAnimationFrame(demoLoop);
  runDemoBtn.disabled=true;stopDemoBtn.disabled=false;
  gbadge.hidden=false;gplaceholder.style.display="none";
  setGStatus("live","Demo hands running: the scripted hand drives the real 3D deck, so you can see every gesture act.");
}
function stopDemo(){
  if(demoRaf){cancelAnimationFrame(demoRaf);demoRaf=null;}
  runDemoBtn.disabled=false;stopDemoBtn.disabled=true;
  clearOverlay();
}
async function startCamera(){
  stopDemo();
  try{
    setGStatus("stopped","Waiting for the camera permission prompt…");
    camStream=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480},audio:false});
  }catch(err){
    setGStatus("stopped","Camera unavailable ("+((err&&err.name)||"error")+"). Run demo hands to see the gestures anyway.");
    return;
  }
  if(!landmarker){
    setGStatus("stopped","Loading the hand-tracking model… (first camera start only)");
    try{await loadModel();}
    catch(e){setGStatus("stopped","Hand-tracking model failed to load ("+((e&&e.message)||e)+"). The demo hands still work.");return;}
  }
  video.srcObject=camStream;
  video.style.display="block";
  gbadge.hidden=false;gplaceholder.style.display="none";
  startCamBtn.disabled=true;stopCamBtn.disabled=false;
  overlay.width=video.videoWidth||640;
  overlay.height=video.videoHeight||480;
  setGStatus("live","Tracking. Swipe left/right flips pages, pinch zooms in, point at a layer to bring it forward.");
  loop();
}
function stopCamera(silent){
  if(camStream){camStream.getTracks().forEach(function(t){t.stop();});camStream=null;}
  video.srcObject=null;video.style.display="none";
  startCamBtn.disabled=false;stopCamBtn.disabled=true;
  gbadge.hidden=true;clearOverlay();
  if(!silent)setGStatus("stopped","Camera stopped.");
}
startCamBtn.addEventListener("click",startCamera);
stopCamBtn.addEventListener("click",function(){stopCamera(false);});
runDemoBtn.addEventListener("click",runDemo);
stopDemoBtn.addEventListener("click",function(){stopDemo();gplaceholder.style.display="";gbadge.hidden=true;setGStatus("stopped","Demo stopped.");});
setGStatus("stopped","Ready. The hand-tracking model loads when you start the camera, so the page opens light.");
