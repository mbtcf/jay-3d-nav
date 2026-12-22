/* Capture module: screen share or test pattern -> <video> feed for the 3D scene. */
(function(){
"use strict";
var startBtn=document.getElementById("startBtn"),stopBtn=document.getElementById("stopBtn"),demoBtn=document.getElementById("demoBtn");
var surfaceSel=document.getElementById("surface"),preferTab=document.getElementById("preferCurrentTab");
var statusBox=document.getElementById("status"),statusText=document.getElementById("statusText");
var preview=document.getElementById("preview"),placeholder=document.getElementById("placeholder"),badge=document.getElementById("badge");
var statRes=document.getElementById("statRes"),statFps=document.getElementById("statFps"),statFrames=document.getElementById("statFrames"),statSource=document.getElementById("statSource");
var stream=null,frameCount=0,fpsFrames=0,fpsLast=0,statsTimer=null,demoRaf=null;
function setStatus(kind,text){statusBox.className="status "+kind;statusText.textContent=text;}
function resetStats(){frameCount=0;fpsFrames=0;fpsLast=performance.now();statRes.textContent="—";statFps.textContent="—";statFrames.textContent="0";}
function startStats(sourceLabel){
  statSource.textContent=sourceLabel;
  if(statsTimer)clearInterval(statsTimer);
  statsTimer=setInterval(function(){
    var now=performance.now(),measured=fpsFrames/((now-fpsLast)/1000);
    statFps.textContent=isFinite(measured)&&measured>0?measured.toFixed(0)+" fps":"—";
    fpsFrames=0;fpsLast=now;statFrames.textContent=String(frameCount);
    if(preview.videoWidth)statRes.textContent=preview.videoWidth+" × "+preview.videoHeight;
  },1000);
}
function showFeed(s){preview.style.display=s?"block":"none";badge.style.display=s?"block":"none";placeholder.style.display=s?"none":"block";}
function countFrame(){frameCount++;fpsFrames++;if(stream&&"requestVideoFrameCallback" in preview)preview.requestVideoFrameCallback(countFrame);}
function pollFrames(){(function tick(){if(stream&&!preview.paused){frameCount++;fpsFrames++;}if(stream)requestAnimationFrame(tick);})();}
function stopFeed(silent){
  if(demoRaf){cancelAnimationFrame(demoRaf);demoRaf=null;}
  if(stream){stream.getTracks().forEach(function(t){t.stop();});stream=null;}
  if(statsTimer){clearInterval(statsTimer);statsTimer=null;}
  preview.srcObject=null;showFeed(false);
  startBtn.disabled=false;stopBtn.disabled=true;surfaceSel.disabled=false;preferTab.disabled=false;
  badge.classList.remove("live");
  if(!silent)setStatus("stopped","Capture stopped. Press Start to share again.");
}
async function startCapture(){
  if(!navigator.mediaDevices||!navigator.mediaDevices.getDisplayMedia){
    setStatus("stopped","This browser can't share a screen (phones can't). The test pattern drives the same pipeline — open the demo on a computer to put your real screen on the front layer.");
    return;
  }
  if(stream)stopFeed(true);
  var useTab=preferTab.checked;
  var constraints={video:{displaySurface:surfaceSel.value,frameRate:{ideal:30}},audio:false};
  if(useTab)constraints.video.preferCurrentTab=true;
  try{
    setStatus("stopped","Waiting for you to pick a screen in the browser prompt…");
    var picked=await navigator.mediaDevices.getDisplayMedia(constraints);
    stopFeed(true);stream=picked;
  }catch(err){
    if(err&&err.name==="NotAllowedError")setStatus("stopped","Capture was cancelled. Press Start when you're ready.");
    else setStatus("stopped","Capture failed: "+((err&&err.name)||"unknown error")+". Try another source or browser.");
    return;
  }
  preview.srcObject=stream;showFeed(true);
  startBtn.disabled=true;stopBtn.disabled=false;surfaceSel.disabled=true;preferTab.disabled=true;
  badge.classList.add("live");resetStats();startStats(useTab?"This tab":surfaceSel.value);
  setStatus("live","Live. Your screen is streaming into the module and onto the front 3D layer.");
  var track=stream.getVideoTracks()[0];
  if(track){track.addEventListener("ended",function(){stopFeed(false);});var s=track.getSettings();if(s&&s.displaySurface)statSource.textContent=s.displaySurface;}
  if("requestVideoFrameCallback" in preview)preview.requestVideoFrameCallback(countFrame);else pollFrames();
}
function startDemo(){
  stopFeed(true);
  var canvas=document.createElement("canvas");canvas.width=1280;canvas.height=720;
  var ctx=canvas.getContext("2d"),t=0;
  function draw(){
    t+=0.016;
    ctx.fillStyle="#0b0e14";ctx.fillRect(0,0,canvas.width,canvas.height);
    for(var i=0;i<5;i++){
      var x=canvas.width/2+Math.sin(t+i*1.1)*380,y=canvas.height/2+Math.cos(t*0.8+i*0.9)*220;
      ctx.beginPath();ctx.arc(x,y,46+i*8,0,Math.PI*2);
      ctx.strokeStyle="hsl("+((t*40+i*60)%360)+",70%,60%)";ctx.lineWidth=4;ctx.stroke();
    }
    ctx.fillStyle="#e8ecf4";ctx.font="600 28px system-ui, sans-serif";
    ctx.fillText("Test pattern · frame feed is live",40,60);
    demoRaf=requestAnimationFrame(draw);
  }
  draw();
  stream=canvas.captureStream(30);
  preview.srcObject=stream;showFeed(true);
  stopBtn.disabled=false;badge.classList.add("live");resetStats();startStats("Test pattern");
  setStatus("live","Test pattern running through the same frame feed pipeline. Press Share your screen to put your real screen on the front layer.");
  if("requestVideoFrameCallback" in preview)preview.requestVideoFrameCallback(countFrame);else pollFrames();
}
startBtn.addEventListener("click",startCapture);
stopBtn.addEventListener("click",function(){stopFeed(false);});
demoBtn.addEventListener("click",startDemo);
startDemo();
window.ScreenCaptureModule={video:preview,stop:function(){stopFeed(true);},isLive:function(){return !!(stream&&stream.active);}};
})();
