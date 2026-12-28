(() => {
  'use strict';
  const S=window.CULTIVATOR_STAGE, T=window.THREE;
  const $=id=>document.getElementById(id), canvas=$('stage'), view=$('viewport');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const state={rank:1,scope:'total',level:8,potential:5,aura:0,storm:false,orbit:false,paused:false};
  const chapters=['العوالم الفانية','بناء الأساس','الكوارث العظمى','الخالد المزيّف','عوالم الخالد'];
  const tiers=[...new Set(S.recipes.map(r=>r.tier))];
  const durations={breakthrough:2.8,upgrade:.95,refine:1.25,pill:.85,claim:.7};
  const controller=new AbortController();
  const on=(obj,type,fn)=>obj.addEventListener(type,fn,{signal:controller.signal});
  const click=(id,fn)=>on($(id),'click',fn);
  const pressed=(id,val)=>$(id).setAttribute('aria-pressed',String(val));
  const text=(id,content)=>$(id).textContent=content;
  function formatted(id,content) {
    const el=$(id);
    el.replaceChildren();
    for(const part of content.split(/(\d+|OPM)/)){
      if(!/^(\d+|OPM)$/.test(part)) el.append(part);
      else {
        const b=document.createElement('bdi');
        b.dir='ltr';
        b.textContent=part;
        el.append(b);
      }
    }
  }
  let rig, action=null, failed=false;
  for(const recipe of S.recipes){
    $('choose').add(new Option(recipe.rank+' · '+recipe.nameAr,recipe.rank));
    const tick=document.createElement('i');
    tick.style.left=((recipe.rank-1)/38*100)+'%';
    tick.classList.toggle('major',recipe.pivotal);
    $('marks').append(tick);
  }
  S.auras.forEach((name,i)=>$('aura').add(new Option(name,i)));

  function hud(){
    const r=state.rank, recipe=S.recipes[r-1], spectral=r===23;
    const level=spectral?state.level:state.potential, max=spectral?8:9;
    $('choose').value=$('rank').value=r;
    $('rank').setAttribute('aria-valuetext',recipe.nameAr);
    text('readRank',r+'/39');
    for(const id of ['title','caption']) formatted(id,recipe.nameAr);
    text('english',recipe.name_en);
    text('note',recipe.note);
    text('lore',recipe.lore);
    text('chapter',chapters[tiers.indexOf(recipe.tier)]);
    $('pivot').hidden=!recipe.pivotal;
    $('marks').style.setProperty('--pct',((r-1)/38*100)+'%');
    Array.from($('marks').children).forEach((tick,i)=>tick.classList.toggle('passed',i<r));
    $('prev').disabled=r===1;
    $('next').disabled=r===39;
    $('breakthrough').disabled=r===39 || !!action;
    $('skip').hidden=action?.kind!=='breakthrough';
    $('variant').hidden=!spectral && r!==33;
    $('level').max=max;
    $('level').value=level;
    text('levelTitle',spectral?'طيف الناشئ':'إمكانية الخالد');
    text('levelValue',level+'/'+max);
    const gate=spectral?S.FLEDGLING_SPECTRUM[level-1]:S.IMMORTAL_POTENTIALS[level-1];
    formatted('ceiling',(spectral?gate.nameAr+' · ':'')+'سقف المسار في المعاينة '+gate.maxRank);
    text('scopeNote',r<13?'الخلايا ساكنة حتى بناء الأساس.':r===39?'يهدأ المشهد في المرتبة الأسطورية.':
      state.scope==='cells'?'النجوم عيّنة تمثيلية من الخلايا الحاملة للفضاء.':
      state.scope==='primary'?'يخفت ضوء الخلايا لإبراز العالم الأصلي.':'تظهر عيّنة من الشبكة الخلوية مع العالم الأصلي.');
    pressed('orbit',state.orbit);
    pressed('storm',state.storm);
    $('storm').disabled=r===39;
    $('pause').title=state.paused?'متابعة الحركة':'إيقاف الحركة';
    $('pause').setAttribute('aria-label',$('pause').title);
    text('pause',state.paused?'▶':'Ⅱ');
  }
  function select(rank,keep=false){
    if(!keep) action=null;
    state.rank=Math.min(39,Math.max(1,rank));
    hud();
    rig?.rebuild();
  }
  function play(kind){
    if(action?.kind==='breakthrough' || (kind==='breakthrough' && state.rank===39)) return;
    if(!rig || (reduced.matches && state.paused)){
      if(kind==='breakthrough') select(state.rank+1);
      return;
    }
    action={kind,duration:durations[kind],age:0,from:state.rank,start:performance.now()};
    hud();
    rig.wake();
  }
  function orbit(){
    state.orbit=!state.orbit;
    rig?.reset();
    hud();
  }
  function storm(){
    if(state.rank===39) return;
    state.storm=!state.storm;
    hud();
    rig?.wake();
  }
  function cinema(){
    const full=document.body.classList.toggle('cinema');
    $('restore').hidden=!full;
    (full?$('restore'):$('hide')).focus({preventScroll:true});
  }
  click('fold',()=>{
    const folded=document.body.classList.toggle('fold');
    $('fold').setAttribute('aria-expanded',String(!folded));
  });
  click('prev',()=>select(state.rank-1));
  click('next',()=>select(state.rank+1));
  click('hide',cinema);
  click('restore',cinema);
  click('orbit',orbit);
  click('reset',()=>rig?.reset());
  click('storm',storm);
  click('breakthrough',()=>play('breakthrough'));
  click('skip',()=>select(action.from+1));
  click('pause',()=>{state.paused=!state.paused;hud();rig?.wake();});
  on(reduced,'change',()=>{state.paused=reduced.matches;hud();rig?.wake();});
  on($('choose'),'change',e=>select(+e.target.value));
  on($('rank'),'input',e=>select(+e.target.value));
  on($('scope'),'change',e=>{state.scope=e.target.value;select(state.rank);});
  on($('aura'),'change',e=>{state.aura=+e.target.value;rig?.equip();});
  on($('level'),'input',e=>{
    state[state.rank===23?'level':'potential']=+e.target.value;
    select(state.rank);
  });
  on($('quality'),'change',()=>rig?.resize());
  document.querySelectorAll('[data-action]').forEach(btn=>on(btn,'click',()=>play(btn.dataset.action)));
  on(document,'keydown',e=>{
    if(e.altKey || e.ctrlKey || e.metaKey || e.target.tagName==='SELECT') return;
    if(e.target.id==='level' && e.key.startsWith('Arrow')) return;
    const handlers={ArrowLeft:()=>select(state.rank-1),ArrowRight:()=>select(state.rank+1),
      Space:()=>play('breakthrough'),KeyO:orbit,KeyH:cinema,KeyT:storm};
    const fn=handlers[e.code];
    if(fn){e.preventDefault();if(!e.repeat || e.key.startsWith('Arrow')) fn();}
  });

  function init() {
    const {EffectComposer,RenderPass,UnrealBloomPass,OutputPass,RoomEnvironment,OrbitControls}=window.THREE_STAGE;
    const {v,seed,series,mesh,group,points,ring,basic,dispose}=S.geo, F=S.fx, U=F.shared;
    const context=canvas.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true,powerPreference:'high-performance'});
    if(!context) throw new Error('WebGL2 unavailable');
    const renderer=new T.WebGLRenderer({canvas,context,alpha:false});
    renderer.toneMapping=T.ACESFilmicToneMapping;
    renderer.toneMappingExposure=.96;
    renderer.outputColorSpace=T.SRGBColorSpace;
    renderer.info.autoReset=false;
    let shaderError=false;
    renderer.debug.onShaderError=(gl,program,vs,fs)=>{
      shaderError=true;
      console.error(gl.getProgramInfoLog(program),gl.getShaderInfoLog(vs),gl.getShaderInfoLog(fs));
    };
    const scene=new T.Scene(), camera=new T.PerspectiveCamera(34,1,.075,100);
    const pmrem=new T.PMREMGenerator(renderer), room=new RoomEnvironment();
    const env=pmrem.fromScene(room,.027);
    scene.environment=env.texture;
    scene.environmentIntensity=1.32;
    pmrem.dispose();
    room.dispose();
    const sky=mesh(scene,new T.SphereGeometry(49,48,32),F.sky());
    const mirror=new T.WebGLRenderTarget(256,128);
    const reflected=camera.clone(), transform=new T.Matrix4();
    const floor=mesh(scene,new T.PlaneGeometry(78,78),F.floor(mirror.texture,transform));
    floor.rotation.x=-Math.PI/2;
    const rig=group(scene);
    const stars=points(rig,series(2200,i=>[13*Math.cos(i),14*seed(i)-3,13*Math.sin(i)]),F.particles('#bcddff',.102));
    const wisps=points(rig,series(261,i=>[Math.cos(i)*(1.23+2*seed(i)),.35,Math.sin(i)*1.57]),F.particles('#8dffe1',.067,1));
    const shafts=group(rig);
    const coolShafts=[], goldShafts=[];
    for(let i=0;i<8;i++){
      const g=S.geo.xf(new T.CylinderGeometry(.19,.731,7,28,1,true),[(i-3.5)*.841,3.21,-1.99-.4*seed(i)],[0,0,.32]);
      (i%3?coolShafts:goldShafts).push(g);
    }
    mesh(shafts,S.geo.mergeGeos(coolShafts),F.shaft('#55a6cc'));
    mesh(shafts,S.geo.mergeGeos(goldShafts),F.shaft('#ffcd82'));
    const dial=group(rig,[0,2.234,-1.381]);
    for(let j=0;j<2;j++){
      const g=group(dial);
      const d=2.086+j*.174;
      const mat=basic(j?'#986e43':'#41777b');
      mesh(g,S.geo.mergeGeos([new T.TorusGeometry(d,.006,5,84),new T.TorusGeometry(d-.047,.004,5,84)]),mat);
      const ticks=series(144,i=>{
        const a=i*Math.PI/72,len=i%12?.043:.153;
        return [Math.cos(a)*(d-.073-len),Math.sin(a)*(d-.073-len),0];
      });
      points(g,ticks,F.particles(j?'#ffcd85':'#96d4fc',.059));
    }
    function directional(c,p,xyz){
      const light=new T.DirectionalLight(c,p);
      light.position.set(...xyz);
      scene.add(light);
      return light;
    }
    directional(0xffdfad,2.35,[-4,6,5]);
    directional(0x82c3ff,1.26,[4,3,2]);
    const rim=directional(0x6cffe5,3,[0,5,-3]);
    const core=new T.PointLight(0x57ffeb,.44,2.48);
    scene.add(core);
    const figure=S.buildCultivator(scene), effects=S.effects(scene);
    let realm=S.buildRealm(figure,state), outgoing=null;
    // Compress toward the sternum without shifting the subject away from the body.
    function morph(layer,amount) {
      const scale=1-.32*amount;
      layer.root.scale.setScalar(scale);
      layer.root.position.y=2.423*(1-scale);
      layer.root.position.z=.493*(1-scale);
    }
    const hdr=!!context.getExtension('EXT_color_buffer_float');
    const target=new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType});
    const composer=new EffectComposer(renderer,target);
    const renderPass=new RenderPass(scene,camera);
    const bloom=new UnrealBloomPass(new T.Vector2(1,1),.23,.22,.756);
    const output=new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(bloom);
    composer.addPass(output);
    const controls=new OrbitControls(camera,canvas);
    controls.enablePan=false;
    controls.minPolarAngle=.51;
    controls.maxPolarAngle=Math.PI*.526;
    controls.dampingFactor=.085;
    const center=v(0,2.21,0);
    let distance=8,quality='medium',yaw=0,pitch=0,px=0,py=0,autoLow=false;
    let raf=0,last=0,t=.57,frames=0,measure=0,disposed=false,dirty=true;
    const ease=x=>x*x*(3-2*x);
    const clamp=x=>Math.min(1,Math.max(0,x));
    function wake(){
      dirty=true;
      if(!disposed && !raf && !document.hidden && !failed) raf=requestAnimationFrame(frame);
    }
    function reset(){
      yaw=pitch=px=py=0;
      controls.enabled=state.orbit;
      controls.enableDamping=false;
      controls.update();
      controls.target.copy(center);
      camera.position.set(0,center.y+distance*.067,distance);
      camera.lookAt(center);
      controls.update();
      canvas.style.touchAction=state.orbit?'none':'pan-y';
      wake();
    }
    function resize(){
      const w=view.clientWidth,h=view.clientHeight;
      if(!w || !h) return;
      quality=$('quality').value;
      if(quality==='auto') quality=autoLow?'medium':w<660?'medium':'high';
      const ratio=Math.min(devicePixelRatio,quality==='high'?1.65:quality==='medium'?1.14:.78,
        Math.sqrt((quality==='high'?2200000:quality==='medium'?1000000:442000)/(w*h)));
      const rw=Math.round(w*ratio),rh=Math.round(h*ratio);
      renderer.setSize(rw,rh,false);
      composer.setSize(rw,rh);
      bloom.enabled=hdr && quality!=='low';
      mirror.setSize(Math.max(1,Math.floor(rw*.32)),Math.max(1,Math.floor(rh*.32)));
      U.viewport.value=rh;
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      distance=Math.max(9.52,8.89/camera.aspect);
      controls.minDistance=3.42;
      controls.maxDistance=Math.max(15,distance*1.52);
      stars.geometry.setDrawRange(0,quality==='low'?670:2200);
      reset();
    }
    function equip(){
      effects.equip(state.aura,state.rank);
      wake();
    }
    function rebuild(){
      if(outgoing) dispose(outgoing.root);
      outgoing=null;
      if(action?.kind==='breakthrough'){
        outgoing=realm;
        const materials=new Set();
        outgoing.root.traverse(o=>{if(o.material) materials.add(o.material);});
        const fades=[];
        for(const mat of materials){
          mat.transparent=true;
          mat.depthWrite=false;
          mat.needsUpdate=true;
          const alpha=mat.uniforms?.alpha, initial=alpha?alpha.value:mat.opacity;
          fades.push(f=>{if(alpha) alpha.value=initial*f;else mat.opacity=initial*f;});
        }
        outgoing.fade=f=>fades.forEach(fn=>fn(f));
      }else dispose(realm.root);
      realm=S.buildRealm(figure,state);
      equip();
    }
    const observer=new ResizeObserver(resize);
    observer.observe(view);
    on(controls.domElement,'wheel',wake);
    controls.addEventListener('change',wake);
    const ray=new T.Raycaster(), pointer=new T.Vector2();
    let down=null;
    function locate(e){
      const box=canvas.getBoundingClientRect();
      pointer.set((e.clientX-box.left)*2/box.width-1,1-(e.clientY-box.top)*2/box.height);
    }
    on(canvas,'pointermove',e=>{
      locate(e);
      if(!state.orbit){px=pointer.x;py=pointer.y;}
      if(down && Math.hypot(e.clientX-down.x,e.clientY-down.y)>=8) down=null;
    });
    on(canvas,'pointerleave',()=>{px=py=0;down=null;});
    on(canvas,'pointercancel',()=>{down=null;});
    on(canvas,'pointerdown',e=>{down=e.isPrimary?{x:e.clientX,y:e.clientY,t:e.timeStamp}:null;});
    on(canvas,'pointerup',e=>{
      if(!down || e.timeStamp-down.t>300) return;
      down=null;
      locate(e);
      ray.setFromCamera(pointer,camera);
      const objects=realm.barrier?[realm.barrier]:[figure.root,floor];
      const hit=ray.intersectObjects(objects,true)[0];
      const p=hit && hit.distance<distance+3?hit.point:ray.ray.at(camera.position.distanceTo(center),v());
      effects.tap(p,camera.quaternion.clone(),t);
      wake();
    });
    on(document,'visibilitychange',()=>{
      if(document.hidden){cancelAnimationFrame(raf);raf=0;last=0;}
      else wake();
    });
    function reflect(){
      reflected.copy(camera);
      reflected.position.y*=-1;
      reflected.up.set(0,-1,0);
      reflected.lookAt(center.x,-center.y,center.z);
      reflected.updateMatrixWorld();
      transform.multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse);
      // Skip distant sky particles & decorative rings in reflection pass to keep draw calls lean.
      const prevRig=rig.visible;
      floor.visible=false;
      rig.visible=false;
      renderer.setRenderTarget(mirror);
      renderer.render(scene,reflected);
      renderer.setRenderTarget(null);
      rig.visible=prevRig;
      floor.visible=true;
    }

    function frame(now){
      raf=0;
      if(disposed || document.hidden || failed) return;
      try {
        const delta=last?(now-last)*.001:0, dt=Math.min(1/30,delta);
        last=now;
        if(!state.paused) t+=Math.min(.12,delta);
        U.time.value=t;
        if(action){
          action.age=Math.max(0,(now-action.start)*.001);
          if(action.kind==='breakthrough' && action.age>=.65 && state.rank===action.from) select(action.from+1,true);
          if(action.age>=action.duration){action=null;hud();}
        }
        const age=action?.age??0, cinema=action?.kind==='breakthrough';
        const inhale=cinema?ease(clamp(age/.65)):0, settle=cinema?ease(clamp((age-1.55)/1.25)):0;
        const surge=cinema?Math.exp(-((age-.803)**2)/.069):0;
        const power=cinema?surge+inhale*(1-settle)*.27:action?Math.sin(Math.PI*age/action.duration)*.49:0;
        const r=state.rank, silent=r===39;
        U.power.value=power;
        U.storm.value=Number(state.storm && !silent);
        rim.color.set(U.storm.value?'#ff457f':silent?'#fff4d8':r>=33?'#ffdb91':'#6cffe5');
        core.color.set(silent?'#fff2cc':U.qi.value);
        core.intensity=silent?.24:.38+power*2.3;
        core.position.set(0,r===1?2.423:1.887,.88);
        bloom.strength=(silent?.15:r===31?.15:.25)+surge*1.12;
        rig.visible=!silent;
        if(silent) U.time.value=t*.18;
        wisps.visible=r!==31 && !state.paused;
        shafts.visible=quality!=='low';
        dial.visible=r!==5 && r!==16 && r!==19;
        dial.children.forEach((g,i)=>g.rotation.z=t*(i?.032:-.048));
        floor.visible=true;
        floor.material.uniforms.caustic.value=state.aura===5 && !action ? .16 : 0;
        figure.update(silent?t*.2:t,r);
        realm.update(t);
        effects.update(t,state,action,age);
        const release=ease(clamp((age-.65)/.9));
        if(outgoing){
          if(!cinema || release>=1){
            dispose(outgoing.root);
            outgoing=null;
          }else{
            outgoing.fade(1-ease(clamp(release*2.4)));
            morph(outgoing,.65+.35*release);
          }
        }
        morph(realm,cinema?(age<.65?.65*inhale:1-release):0);
        figure.root.scale.setScalar(1+surge*.048);
        controls.enableDamping=state.orbit && !state.paused;
        if(state.orbit) controls.update();
        else {
          const damp=1-Math.exp(-9*dt);
          yaw+=((state.paused?0:px*.1396)-yaw)*damp;
          pitch+=((state.paused?0:py*.0698)-pitch)*damp;
          const lift=silent?0:.046*Math.sin(t*.87);
          camera.position.set(distance*Math.sin(yaw),center.y+distance*(.067+pitch)+lift,distance*Math.cos(yaw));
          camera.lookAt(center);
        }
        const before=camera.position.clone();
        if(cinema){
          camera.position.lerp(center,.18*inhale*(1-settle));
          camera.position.x+=surge*.042*Math.sin(age*120);
          camera.position.y+=surge*.038*Math.cos(age*109);
        }
        renderer.info.reset();
        if(dirty || quality==='high' || frames%4===0) reflect();
        dirty=false;
        composer.render(dt);
        camera.position.copy(before);
        if(shaderError) throw new Error('Shader compilation failed');
        frames++;
        if(!measure) measure=now;
        if(now-measure>=1000 || state.paused){
          const fps=Math.round(frames*1000/Math.max(1,now-measure));
          text('readout',(state.paused?'PAUSED':fps+' FPS')+'  ·  '+renderer.info.render.calls+' CALLS');
          if(!autoLow && !state.paused && $('quality').value==='auto' && fps<24 && frames>2){
            autoLow=true;
            resize();
          }
          frames=0;
          measure=now;
        }
        if((!state.paused || action) && !raf) raf=requestAnimationFrame(frame);
        else if(!raf){last=0;measure=0;}
      }catch(err){fail(err);}
    }
    function destroy(){
      disposed=true;
      cancelAnimationFrame(raf);
      controls.removeEventListener('change',wake);
      controls.dispose();
      observer.disconnect();
      dispose(scene);
      for(const target of [env,mirror,bloom,renderPass,output,composer,renderer]) target.dispose();
    }
    resize();
    equip();
    return {wake,reset,resize,equip,rebuild,destroy};
  }

  function fail(err){
    failed=true;
    $('fallback').hidden=false;
    console.error(err);
    rig?.destroy();
    rig=null;
  }
  on(canvas,'webglcontextlost',e=>{e.preventDefault();fail('WebGL2 context lost');});
  on(canvas,'webglcontextrestored',()=>location.reload());
  on(window,'pagehide',e=>{
    if(e.persisted) return;
    controller.abort();
    rig?.destroy();
  });
  $('readout').hidden = !new URLSearchParams(location.search).has('debug');
  hud();
  try {rig=init();} catch(err){fail(err);}
})();
