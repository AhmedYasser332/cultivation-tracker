(() => {
  'use strict';
  const S=window.CULTIVATOR_STAGE, T=window.THREE, F=S.fx, U=F.shared;
  const {v,seed,series,put,group,mesh,basic,ball,ring,curve,tube,tubeGeo,surface,mergeGeos,xf,points,dispose,crystal}=S.geo;
  const {sin,cos,PI,exp}=Math, tau=PI*2, origin=[0,0,0];
  const ice='#71eaff', jade='#50ffc4', gold='#ffb74d', violet='#b989ff', red='#ff3344';
  const spectrum=S.FLEDGLING_SPECTRUM.map(s=>s.hex);
  const at=(a,r,z=0)=>[r*cos(a),r*sin(a),z];
  const clamp=x=>Math.max(0,Math.min(1,x));
  const metal=c=>new T.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.24,
    roughness:.17,metalness:.74,flatShading:true});
  const orb=(p,xyz,r,c,gain)=>ball(p,xyz,r,basic(c,gain));
  function gleam(p,xyz,r,c,gain=1) {
    const cloud=points(p,[xyz],F.particles(c,r));
    cloud.material.uniforms.alpha.value=gain;
    return cloud;
  }
  function lines(p,coords,c,opacity) {
    const geo=new T.BufferGeometry().setFromPoints(coords.map(a=>v(...a)));
    return put(p,new T.LineSegments(geo,new T.LineBasicMaterial({
      color:c,transparent:true,opacity,blending:T.AdditiveBlending,depthWrite:false
    })));
  }

  // Internal 50T Cellular Starlight Constellation: strictly masked OFF head, face, hair, and hands.
  function cellNetwork(parent,rank,scope,animate) {
    const net=group(parent), vertices=[], links=[];
    const color=rank>=33?gold:rank===29?red:ice;
    // Strictly torso, upper arms, forearms & lotus skirt — NEVER head/face/hands.
    const zones=[
      [0,2.06,.04,.50,.56,.36],
      [.78,2.06,.09,.25,.46,.30],
      [.72,1.50,.56,.26,.22,.28],
      [.76,.98,.46,.56,.26,.46]
    ];
    zones.forEach(([x,y,z,rx,ry,rz],j)=>{
      for(const s of x?[-1,1]:[1]){
        const count=j===0?140:64;
        const cloud=series(count,(i,t)=>{
          const h=2*t-1, a=i*2.39996, r=Math.sqrt(1-h*h);
          return [s*x+rx*cos(a)*r,y+h*ry,z+rz*sin(a)*r];
        });
        cloud.forEach((pt,i)=>{
          vertices.push(pt);
          // Sparse organic constellation chords only (no jagged triangle debug wireframe!).
          if(i>=13 && i%3===0) links.push(pt,cloud[i-13]);
        });
      }
    });
    const dots=points(net,vertices,F.particles(color,scope==='cells'?.125:.078,rank===22?7:0));
    const web=lines(net,links,color,.095);
    const gain=rank===12?.18:scope==='primary'?.09:scope==='cells'?1.3:rank<=14||rank===22?.85:.30;
    dots.material.uniforms.alpha.value=gain;
    web.material.opacity=(rank===12?0:.095)*gain;
    if(rank===22) animate(t=>{
      const phase=exp(-9*(1+cos(t*2.3)));
      dots.material.uniforms.phase.value=phase;
      web.material.opacity=gain*(.07+.36*phase);
    });
    // Luminous translucent indigo-cyan micro-nebula void pockets (never pasted flat black dots).
    if(rank===13 || rank===14){
      const shellGeos=[], seedGeos=[];
      for(const [x,y,z] of [[.76,2.16,.38],[.96,1.02,.88],[.54,1.62,.78],[.36,2.38,.36]]){
        for(const s of [-1,1]){
          const p=[s*x,y,z];
          shellGeos.push(xf(new T.SphereGeometry(.092,16,12),p));
          if(rank===14) seedGeos.push(xf(new T.IcosahedronGeometry(.064,1),[p[0],p[1],p[2]+.025]));
          else gleam(net,p,.32,ice,.72);
        }
      }
      mesh(net,mergeGeos(shellGeos),F.shell('#5ce8ff',1.08));
      if(seedGeos.length) mesh(net,mergeGeos(seedGeos),metal('#db8941'));
    }
  }

  function landscape(p,rank,animate) {
    const radius=.455;
    ball(p,origin,radius,F.shell(ice,.94));
    for(let i=0;i<3;i++){
      const y=-.075-i*.072, r=Math.sqrt(radius**2-(Math.abs(y)+.07)**2);
      const wave=mesh(p,new T.RingGeometry(.0001,r,64,24),F.ocean(false),[0,y,0]);
      wave.rotation.x=-PI/2;
    }
    if(rank<7) return;
    const land=group(p);
    const geo=surface(64,28,(u,t)=>{
      const a=u*tau, r=t*(.31+.038*sin(a*5)+.026*sin(9*a));
      const x=r*cos(a),z=r*sin(a);
      const ridge=rank>=8 ? .175*Math.abs(sin(x*20+z*12))+.05*cos(z*42):.042*sin(x*26+z*12);
      return [x,-.095+(1-t*t)*(.13+ridge+.025*seed(101*u+35*t)),z];
    });
    const stone=metal('#3ad692');
    stone.side=T.DoubleSide;
    mesh(land,geo,stone);
    animate(t=>{land.rotation.y=.31*sin(t*.46); land.position.y=.02*sin(t);});
    if(rank!==8) return;
    const clouds=group(p), cGeos=[];
    for(let i=0;i<10;i++){
      const a=i*tau/10;
      cGeos.push(xf(new T.SphereGeometry(1,14,10),[.18*sin(a),.23+.025*sin(3*a),.18*cos(a)],null,[.11,.045,.085]));
    }
    mesh(clouds,mergeGeos(cGeos),F.shell('#cde6ff',.82));
    const rain=lines(p,series(110,i=>{
      const a=13*i,r=.28*seed(i),x=r*cos(a),z=r*sin(a),y=seed(i+4)*.27-.02;
      return [[x,y,z],[x+.016,y-.068,z]];
    }).flat(),'#b8f4ff',.88);
    // Crisp internal sheet lightning arcs strictly inside the inner-world cloud deck.
    const bolts=lines(p,[
      [.08,.24,.06],[.03,.17,.08],[.03,.17,.08],[.09,.10,.05],[.09,.10,.05],[.04,.01,.06],
      [-.11,.22,.05],[-.06,.14,.09],[-.06,.14,.09],[-.12,.06,.04]
    ],'#e4f8ff',.95);
    const flash=put(p,new T.PointLight(0xb8e6ff,0,.55),[.10,.20,.10]);
    animate(t=>{
      clouds.rotation.y=t*.45;
      rain.position.y=-.08*(t*7%1);
      const pulse=exp(-40*(1-cos(t*2.6)));
      flash.intensity=.85*pulse;
      bolts.material.opacity=.18+.82*pulse;
    });
  }

  function seal(parent,pos,r,c,animate,layers=3) {
    const g=group(parent,pos);
    for(let i=0;i<layers;i++){
      const band=ring(g,[0,0,-i*.048],r*(1-i*.16),.012,basic(i%2?gold:c,2),0,i%2?4:6);
      animate(t=>{band.rotation.z=i*.74+t*(i%2?-.36:.27);band.rotation.y=.34*sin(t+i);});
    }
    crystal(g,origin,[.171*r,.613*r,.19*r],metal(c));
    return g;
  }
  function solar(p,r,animate) {
    orb(p,origin,r*.18,gold,3);
    gleam(p,origin,r*2,gold);
    for(let j=0;j<3;j++){
      const lane=group(p), d=r*(.46+.252*j);
      lane.rotation.set(.8-j*.19,j*.34,.25*j);
      ring(lane,origin,d,.004,basic('#719ac1'));
      const planet=orb(lane,origin,r*.079,[jade,ice,red][j],1.7);
      animate(t=>planet.position.set(...at(t*(1.32-.27*j)+j*2,d)));
    }
  }
  function galaxy(p,r,n,animate) {
    const disc=group(p);
    disc.rotation.set(.93,.2,-.21);
    for(let j=0;j<3;j++){
      const coords=series(Math.round(n/3),(i,t)=>{
        const d=.035+.95*t**1.31, a=4.13*Math.log(d)+i%4*PI*.5+seed(i+j*97)*.54;
        return [r*(d*cos(a)+.086*(seed(i*5+j)-.5)),r*(d*sin(a)+.091*(seed(i*8*j)-.5)),
          r*.133*(seed(i+9)-.5)*(1.2-d)];
      });
      points(disc,coords,F.particles([violet,ice,gold][j],r*(j===2?.024:.042)));
    }
    // Tuned core radiance so spiral arms read crisply without blowing out to white over the lapel.
    gleam(disc,origin,1.15*r,violet,.48);
    gleam(disc,origin,r*.58,gold,.82);
    animate(t=>disc.rotation.z=.18*t);
    return disc;
  }

  S.buildRealm=(figure,state)=>{
    const {rank:r,scope,level,potential}=state;
    const root=group(figure.body), tasks=[], animate=fn=>tasks.push(fn);
    root.name=S.recipes[r-1].signature;
    const focus=scope==='primary'?1.16:scope==='cells'&&r>=13?.7:1;
    const c=r>=33?gold:r===29?red:r>=13?ice:jade;
    U.qi.value.set(c);
    U.silent.value=+(r===39);
    U.immortal.value=+(r>=33);
    let barrier=null;
    const place=(x,y,z)=>group(root,[x,y,z]);
    if(r>=12 && r<39) cellNetwork(root,r,scope,animate);

    const world=()=>{
      const g=group(root,figure.anchors.abdomen.position.toArray());
      g.scale.setScalar(focus);
      g.name='inner-world';
      if([6,7,8,9,25,31,32,35].includes(r)){
        ball(g,[0,0,-.158],[.441,.441,.089],basic('#050e24'));
      }
      return g;
    };

    if(r===2 || r===3){
      const basin=world();
      const shape=series(27,(_,t)=>new T.Vector2(.451*t,-.268+.408*t*t));
      mesh(basin,new T.LatheGeometry(shape,64),F.shell(ice,1.42));
      ring(basin,[0,.14,0],.45,.008,basic(ice,1.43),PI/2);
      if(r===2){
        for(let i=0;i<9;i++){
          const layer=mesh(basin,new T.CircleGeometry(1,48),F.ocean(true));
          layer.rotation.x=-PI/2;
          animate(t=>{
            const h=(.283+.038*sin(t*1.2))*(i+1)/9;
            layer.position.y=h-.265;
            layer.scale.setScalar(.445*Math.sqrt(h/.408));
          });
        }
      }else{
        const sGeos=[];
        for(let i=0;i<5;i++){
          const path=series(34,(_,t)=>{
            const a=4.6*t+i*tau/5,d=.186+.21*t;
            return [d*cos(a),-.143+.256*t,d*sin(a)];
          });
          sGeos.push(tubeGeo(path,.013,34,6));
        }
        mesh(basin,mergeGeos(sGeos),F.flow(jade,.43));
        animate(t=>basin.rotation.y=t*.73);
      }
    }
    if(r===4){
      const g=world(), core=mesh(g,new T.IcosahedronGeometry(.217,1),metal('#67efea'));
      ball(g,origin,.221,F.shell(jade));
      tube(g,series(96,(_,t)=>at(t*18,.48-.345*t,.13*sin(t*18))),.009,F.flow(ice,.69),96);
      animate(t=>{core.rotation.y=t*2;g.rotation.z=-t*.93;});
    }
    // Rank 5: 9 Rebirth Rings in 3 glowing calligraphy-energy triads (Body / Dantian / Head) + forge embers.
    if(r===5){
      const triads=[[2.155,1.27,.745,red],[1.89,1.24,.245,gold],[3.34,.395,.315,'#ffeb9b']];
      triads.forEach(([y,z,d,col],j)=>{
        const g=place(0,y,z);
        for(let i=0;i<3;i++){
          const rad=d+i*.082;
          const obj=ring(g,origin,rad,.013,F.flow(col,.36,i/3),0,72);
          obj.name='rebirth-ring';
          // Outer soft energy ribbon halo so rings feel luminous & mystical, not bare torus hoops.
          const halo=mesh(g,new T.RingGeometry(rad-.032,rad+.032,64),F.shell(col,.48));
          animate(t=>{
            const p=.75+.32*sin(t*3+j);
            obj.material.uniforms.alpha.value=p;
            halo.rotation.z=t*(i%2?-.4:.35);
          });
        }
        animate(t=>g.scale.setScalar(1+.035*sin(t*3)));
      });
      points(root,series(340,i=>[1.45*cos(i)*seed(i),.40,.96*sin(i)]),F.particles('#ff7b33',.105,1));
    }
    if(r>=6 && r<=9) landscape(world(),r,animate);
    if(r===9){
      const tGeos=[], cGeos=[], gPts=[];
      for(const s of [-1,1]) for(let j=0;j<3;j++){
        const end=[s*(1.84-.27*j),1.893+j*.687,-.28+j*.29];
        const path=new T.CubicBezierCurve3(v(s*.318,1.832,.72),v(s*.87,2.21,.964),
          v(s*1.548,end[1]-.46,.283),v(...end));
        tGeos.push(tubeGeo(path,.012,32,6));
        cGeos.push(xf(new T.OctahedronGeometry(1),end,null,[.084,.147,.084]));
        gPts.push(end);
      }
      mesh(root,mergeGeos(tGeos),F.flow(gold,.44));
      mesh(root,mergeGeos(cGeos),metal(gold));
      points(root,gPts,F.particles(gold,.58));
    }
    // Rank 10: Noble Xianxia Celestial Law Dome (geometric meridian/latitude arcs + golden astrolabe bands).
    if(r===10){
      barrier=mesh(root,new T.SphereGeometry(2.16,48,32),F.dome(ice),[0,2.13,0]);
      const bandA=ring(root,[0,2.13,0],2.19,.011,F.flow(gold,.28),PI/2.15,84);
      const bandB=ring(root,[0,2.13,0],2.19,.011,F.flow(jade,.34),PI/3.4,84);
      animate(t=>{
        barrier.rotation.y=.045*t;
        bandA.rotation.z=t*.16;
        bandB.rotation.y=-t*.21;
      });
    }
    if(r===11) seal(root,[0,3.788,-.776],.777,gold,animate,4);
    if(r===12 || r===22){
      [red,jade,gold].forEach((color,i)=>{
        const g=place(0,2.15,-.23);
        ring(g,origin,1.52,.013,F.flow(color));
        if(r===22) tube(g,[[0,-1.71,.11],[0,0,.11],[0,1.71,.11]],.018,F.flow(color));
        animate(t=>{
          const a=(i-1)*(r===22?.47:.68)*(1+cos(t*2.3));
          g.rotation.set(a,.147*sin(t+i),a);
          g.scale.x=.61;
        });
      });
    }
    if(r===14){
      const g=world();
      mesh(g,new T.DodecahedronGeometry(.233,1),metal('#c98441'));
      for(const s of [-1,1]){
        tube(g,series(64,(_,t)=>[.33*s*cos(13*t),t*.779-.389,.33*s*sin(13*t)]),.018,F.flow(s>0?gold:jade));
      }
      animate(t=>g.rotation.y=t);
    }
    if(r===15){
      solar(world(),.543,animate);
      for(const s of [-1,1]){
        const g=place(s*1.38,2.184,.67);
        ball(g,origin,.315,F.shell(ice));
        solar(g,.303,animate);
      }
    }
    if(r===16){
      const g=place(0,2.127,.467);
      const orbs=new T.InstancedMesh(new T.SphereGeometry(.036,12,10),basic(ice,2.4),36);
      const rings=new T.InstancedMesh(new T.TorusGeometry(.087,.004,5,24),basic(ice),36);
      const dummy=new T.Object3D(), pts=[];
      for(let i=0;i<36;i++){
        const a=i*tau/36;
        pts.push(at(a,1.564,.28*sin(3*a)));
      }
      g.add(orbs,rings);
      points(g,pts,F.particles(gold,.30));
      animate(t=>{
        g.rotation.z=.042*t;
        for(let i=0;i<36;i++){
          const a=i*tau/36, sc=.96+.42*sin(4*a-t*3);
          dummy.position.set(...pts[i]);
          dummy.rotation.set(.77,0,0);
          dummy.scale.setScalar(sc);
          dummy.updateMatrix();
          orbs.setMatrixAt(i,dummy.matrix);
          rings.setMatrixAt(i,dummy.matrix);
        }
        orbs.instanceMatrix.needsUpdate=true;
        rings.instanceMatrix.needsUpdate=true;
      });
    }
    if(r===17) galaxy(world(),1.59,5000,animate);
    if(r===18){
      const centers=[[-1.421,2.786,.28],[-1.12,1.51,.762],[.04,1.887,.824],[1.47,2.03,.54],[1.218,3.033,-.26]];
      const fGeos=[];
      centers.forEach((p,i)=>{
        const g=group(root,p);
        galaxy(g,.415,440,animate);
        galaxy(group(g,[.21,.18,.106]),.21,220,animate);
        if(i){
          const a=centers[i-1], mid=a.map((n,j)=>(n+p[j])*.5);
          mid[2]+=.3;
          fGeos.push(tubeGeo([a,mid,p],.008,26,5));
        }
      });
      const web=mesh(root,mergeGeos(fGeos),F.flow(violet));
      animate(t=>web.position.y=.04*sin(t));
    }
    // Rank 19: 1 Central Universe + EXACTLY 9 countable orbiting Satellite Universes with delicate law threads.
    if(r===19 || r===20){
      const count=r===19?1:3;
      for(let j=0;j<count;j++){
        const g=place((j-(count-1)/2)*1.09,1.926+.37*(j%2),1.32);
        g.scale.setScalar(r===19?1:.49);
        orb(g,origin,.15,gold,3.2).name='central-universe';
        gleam(g,origin,.85,gold,1.55);
        for(let i=0;i<9;i++){
          const d=i===8?.989:.711+.053*(i%2);
          const sat=group(g);
          sat.name='satellite-universe';
          orb(sat,origin,.075,ice,i===8?.49:2.55);
          ball(sat,origin,.094,F.shell(ice,i===8?.34:1));
          gleam(sat,origin,.36,ice,i===8?.11:.82);
          animate(t=>{
            const a=i*tau/9+t*.24, radius=d+(r===20?.13*sin(2*t+i)*exp(-2*(t%3)):0);
            sat.position.set(...at(a,radius,.159*sin(a*2)));
          });
        }
        if(r===20){
          for(const k of [-1,1]) ring(g,origin,1.28,.024,F.flow(gold),k*.68);
          animate(t=>g.rotation.z=sin(t+j));
        }else {
          const orbits=mergeGeos([.735,.989].map(d=>new T.TorusGeometry(d,.0045,5,72)));
          mesh(g,orbits,basic('#66a9c6'));
        }
      }
    }
    if(r===21){
      tube(root,[[0,3.41,.322],[0,4.47,.322]],.022,F.flow(ice));
      for(let i=0;i<6;i++){
        const plane=place(0,2.66+i*.276,-.44);
        ring(plane,origin,1.69-i*.159,.014,F.flow(i%2?ice:violet),0,4);
        galaxy(plane,.68,280,animate);
        animate(t=>plane.rotation.set(1.22+.41*cos(t+i*.33),.31*sin(t),t*.19));
      }
    }

    // Rank 23: 8 Volumetric Double-Layered Feathered-Flame Spectral Wings (sculptural in 360° orbit!).
    if(r===23){
      const spineGeos=[];
      spectrum.forEach((hex,i)=>{
        const s=i<4?-1:1, k=i<4?i:7-i, y=3.96-.84*k;
        const path=curve([
          [s*.40,2.42,-.44],[s*(.96+.20*k),2.36-.22*k,-.74],
          [s*(1.32+.26*k),y-.40,-.38],[s*(1.82+.14*k),y,.14],[s*(2.02+.12*k),y+.34,.32]
        ]);
        // Paired V-ridged curved surfaces give genuine 3D volumetric thickness from 3/4 and side views!
        const wingLayers=[];
        for(const depthSign of [-1, 1]){
          wingLayers.push(surface(22, 54, (u,t)=>{
            const p=path.getPointAt(t), dir=path.getTangentAt(t);
            const env=sin(t*PI)**.62;
            const w=(u-.5)*(.48+.12*sin(t*11))*env;
            const ridge=(1-Math.abs(u-.5)*2)*.14*env*depthSign;
            return [p.x-w*dir.y, p.y+w*dir.x, p.z+ridge+.08*sin(u*PI)*env];
          }));
        }
        const wing=mesh(root,mergeGeos(wingLayers),F.tail(hex,i<level));
        wing.name='spectral-tail';
        if(i<level) spineGeos.push(tubeGeo(path,.012,32,5));
      });
      if(spineGeos.length) mesh(root,mergeGeos(spineGeos),F.flow('#fff4d4',.45));
    }
    if(r===24 || r===29){
      const byColor=new Map();
      figure.paths.forEach((pts,i)=>{
        const path=curve(pts);
        for(let j=0;j<3;j++){
          const stroke=series(44,(_,t)=>{
            const pt=path.getPointAt(t), a=22*t+j*2.094, w=.052*sin(t*PI);
            return [pt.x+w*cos(a),pt.y+w*sin(a),pt.z+.03];
          });
          const col=r===24?spectrum[(i+j)%8]:j%2?red:gold;
          if(!byColor.has(col)) byColor.set(col,[]);
          byColor.get(col).push(tubeGeo(stroke,j===0?.013:.0075,44,5));
        }
      });
      for(const [col,geos] of byColor) mesh(root,mergeGeos(geos),F.flow(col,.38));
      if(r===29){
        const rGeos=[], gGeos=[];
        for(const s of [-1,1]) for(let i=0;i<7;i++){
          const x=s*(.131+.148*i), y=2.067-.143*i;
          const tg=tubeGeo([[x,y+.32,.56],[x+s*.14,y+.13,.74],[x-s*.04,y,.88],[x+s*.025,y-.14,1.15],[x+s*.13,y-.085,1.20]],.011,24,5);
          (i%2?rGeos:gGeos).push(tg);
        }
        mesh(root,mergeGeos(rGeos),F.flow(red,.38));
        mesh(root,mergeGeos(gGeos),F.flow(gold,.38));
        crystal(root,[0,3.41,.338],[.046,.11,.022],basic(red,3.8));
      }
    }
    if(r===25 || r===35){
      const g=world();
      if(r===35) ball(g,origin,.47,F.shell(gold,1.25));
      seal(g,origin,.371,r===25?violet:gold,animate,r===25?3:5);
      if(r===25) spectrum.forEach((hex,i)=>{
        const path=tube(g,[at(i*tau/8,.88),at(i*tau/8+.33,.498,.14),origin],.012,F.flow(hex));
        animate(t=>path.scale.setScalar(.51+.38*(.5+.5*cos(t*2))));
      });
    }
    if(r===26){
      const g=place(0,3.997,-.06);
      const glass=new T.MeshPhysicalMaterial({color:0xbbefff,roughness:.06,transmission:.84,ior:1.67,flatShading:true});
      mesh(g,new T.IcosahedronGeometry(.411,0),glass).scale.y=.76;
      ball(g,origin,[.408,.313,.408],F.shell(violet));
      for(let i=0;i<3;i++) ring(g,origin,.491+.134*i,.012,F.flow(ice),1.28-i*.14);
      animate(t=>g.rotation.y=t*.47);
    }
    if(r===27){
      const jGeos=[], gGeos=[];
      for(let i=0;i<17;i++){
        const a=i*tau/17;
        const tg=tubeGeo(series(28,(_,t)=>{
          const d=.358+t*1.76+.123*sin(t*12+i), b=a+.46*sin(t*6);
          return [d*cos(b),2.147*(1-t)**1.58+.036,d*sin(b)];
        }),i%2?.014:.026,28,6);
        (i%3?jGeos:gGeos).push(tg);
      }
      mesh(root,mergeGeos(jGeos),F.flow(jade,.33));
      mesh(root,mergeGeos(gGeos),F.flow(gold,.33));
    }
    if(r===28 || r===34){
      const roof=place(0,3.378,-.37);
      const cap=mesh(roof,new T.SphereGeometry(2.49,48,20,0,tau,0,PI/2),F.dome(c));
      cap.scale.y=.41;
      const rGeos=[], pGeos=[];
      for(let i=0;i<(r===34?5:1);i++){
        rGeos.push(xf(new T.TorusGeometry(2.48-.154*i,.014,6,72),[0,.2*i,0],[PI/2,0,0]));
      }
      for(let i=0;i<12;i++){
        const a=tau*i/12;
        pGeos.push(tubeGeo(series(24,(_,t)=>{
          const d=r===28?3.45-t:.63+1.85*t;
          return [d*cos(a+t),1.84+1.531*t,d*sin(a+t)-.37];
        }),.013,24,5));
      }
      mesh(roof,mergeGeos(rGeos),F.flow(c));
      mesh(root,mergeGeos(pGeos),F.flow(c,.356));
      animate(t=>roof.rotation.y=t*.146);
    }
    if(r===30){
      const motes=points(root,series(477,i=>[2.81*cos(i)*seed(i),0,2.61*sin(i)*seed(i)]),F.particles(ice,.109,6));
      const g=place(0,1.75,0);
      const shock=ring(g,origin,1,.015,basic(ice,2),PI/2);
      const shell=ball(g,origin,1,F.shell(ice));
      animate(t=>{
        const phase=t*.47%1;
        g.scale.setScalar(.1+phase*3);
        shell.material.uniforms.alpha.value=(1-phase)*.51;
        shock.material.color.set(ice).multiplyScalar(3*(1-phase));
        motes.material.uniforms.phase.value=phase;
      });
    }
    // Rank 32: Razor-fine ethereal blazing Golden Immortal Qi Strand winding through mixed spectral core.
    if(r===31 || r===32){
      const g=world();
      ball(g,origin,.447,F.shell(violet));
      if(r===31){
        const core=mesh(g,new T.DodecahedronGeometry(.243),metal(ice));
        gleam(g,[0,0,.237],.86,ice);
        animate(t=>core.scale.setScalar(1+.18*sin(t*3)));
      }else{
        for(const s of [-1,1]) ring(g,origin,.391,.009,F.flow(s>0?violet:ice),s*.95).material.uniforms.alpha.value=.36;
        const pts=series(110,(_,t)=>[.255*cos(t*15.5),.62*(t-.5),.255*sin(t*15.5)]);
        const coil=group(g);
        coil.name='immortal-thread';
        tube(coil,pts,.0055,basic('#fff3b0',6),120);
        const sheath=F.flow('#ffb732',.65);
        sheath.uniforms.alpha.value=.46;
        tube(coil,pts,.019,sheath,100);
        animate(t=>coil.rotation.y=-t*.57);
      }
    }
    if(r===33){
      const crown=place(0,4.235,.106);
      S.IMMORTAL_POTENTIALS.forEach(({tier})=>{
        const t=(tier-5)/4, lit=tier<=potential;
        const g=group(crown,[1.12*t,-.347*t*t,-.497*t*t]);
        g.name='potential-segment';
        g.rotation.z=-t*.43;
        const mat=lit?basic(gold,2.43):basic('#546674');
        ring(g,origin,.113,.009,mat,0,4).scale.y=1.42;
        if(lit){
          crystal(g,origin,[.051,.147,.057],mat);
          crystal(g,origin,[.101,.036,.044],mat);
          gleam(g,origin,.41,gold);
        }
      });
    }
    // Rank 36: Regal Sculpted 3D Imperial Celestial Law Throne (curved carved-jade & gold arch + 3 stepped halo planes).
    if(r===36){
      const throne=place(0,0,-.92);
      // Concave carved imperial jade-gold throne backrest arch.
      const backGeo=surface(40,32,(u,t)=>{
        const a=(u-.5)*2.05;
        const w=1.48*(1-.14*t*t)*sin(t*PI*.88+.12);
        const h=.62+3.72*t+.28*cos(a*1.4)*sin(t*PI);
        const curveZ=-.34*cos(a)+.08*sin(t*PI);
        return [w*sin(a), h, curveZ];
      });
      mesh(throne,backGeo,F.silk('#112432'));
      // Ornate sculpted golden filigree border arch + crown finial + floating curved armrests.
      const frameGeos=[];
      frameGeos.push(tubeGeo(series(44,(_,u)=>{
        const a=(u-.5)*2.08;
        return [1.46*sin(a), .72+3.68*cos(a*.62), -.32*cos(a)+.08];
      }),.042,44,8));
      frameGeos.push(tubeGeo(series(36,(_,u)=>{
        const a=(u-.5)*1.82;
        return [1.14*sin(a), 1.05+3.02*cos(a*.65), -.22*cos(a)+.14];
      }),.022,36,7));
      frameGeos.push(xf(new T.OctahedronGeometry(1),[0,4.55,-.18],null,[.19,.36,.12]));
      for(const s of [-1,1]){
        // Sculpted sweeping golden armrests flanking the lotus pedestal.
        frameGeos.push(tubeGeo([
          [s*1.38,1.56,.05],[s*1.64,1.42,.48],[s*1.76,1.24,.94],[s*1.58,1.16,1.22]
        ],.055,24,8));
        frameGeos.push(xf(new T.OctahedronGeometry(1),[s*1.58,1.24,1.26],null,[.09,.15,.09]));
      }
      mesh(throne,mergeGeos(frameGeos),metal('#e5a94c'));
      // 3 stepped concentric golden Law Halo planes aligned in depth behind the shoulders.
      for(let j=0;j<3;j++){
        const halo=group(throne,[0,2.58,-.35-j*.28]);
        const rH=1.78+j*.32;
        const hGeo=mergeGeos([
          new T.TorusGeometry(rH,.016,6,64),
          new T.TorusGeometry(rH-.12,.008,5,48),
          new T.TorusGeometry(rH-.06,.010,5,12)
        ]);
        mesh(halo,hGeo,F.flow(gold,.22+j*.05));
        animate(t=>{halo.rotation.z=t*(j%2?-.14:.11);});
      }
    }
    if(r===37){
      const legion=place(0,2.223,0);
      const rGeos=[], cGeos=[];
      for(let j=0;j<3;j++) for(let i=0;i<12;i++){
        const a=i*tau/12, p=[1.973*cos(a),.787*(j-1),1.974*sin(a)];
        rGeos.push(xf(new T.TorusGeometry(.162,.01,5,5),p));
        cGeos.push(xf(new T.OctahedronGeometry(1),p,null,[.048,.112,.043]));
      }
      mesh(legion,mergeGeos(rGeos),basic(gold,1.86));
      mesh(legion,mergeGeos(cGeos),metal(gold));
      animate(t=>{
        const u=clamp(t%2.8/1.88);
        legion.rotation.y=(Math.floor(t/2.8)+u*u*(3-2*u))*PI/3;
      });
    }
    if(r===38){
      const heart=place(0,2.422,.585);
      crystal(heart,origin,[.142,.216,.103],basic('#ffdf96',2.49));
      gleam(heart,origin,.74,gold);
      for(const s of [-1,1]){
        const cycle=ring(heart,origin,1.31+s*.26,.009,F.flow(gold,.11),s*1.17);
        animate(t=>cycle.rotation.y=s*t*.14);
      }
    }
    // Rank 39 OPM: Serene luminous white-gold minimalist transcendence (single whisper halo & stillness).
    if(r===39){
      const plane=place(0,2.34,-.64);
      const film=basic('#fff6d8');
      film.transparent=true;
      film.depthWrite=false;
      film.opacity=.055;
      mesh(plane,new T.PlaneGeometry(3.0,3.0),film).rotation.z=PI/4;
      const haloGeo=mergeGeos([
        new T.TorusGeometry(2.12,.008,6,96),
        new T.TorusGeometry(2.26,.004,6,96),
        new T.TorusGeometry(2.12,.005,4,4)
      ]);
      mesh(plane,haloGeo,basic('#f6e2b4',1.25));
      // Subtle quiet white-gold dust motes floating in serene stillness.
      const motes=points(root,series(72,i=>[
        (seed(i)-.5)*5.2, .6+seed(i+17)*3.8, (seed(i+31)-.5)*3.2-.4
      ]),F.particles('#fff0c8',.075));
      motes.material.uniforms.alpha.value=.42;
    }
    return {root,barrier,update:t=>tasks.forEach(fn=>fn(t))};
  };

  S.effects=scene=>{
    const groupFX=group(scene), storm=group(groupFX), bursts=group(groupFX);
    const bolts=[];
    for(const s of [-1,1]){
      const bolt=group(storm);
      const pts=series(24,(i,t)=>[s*(2.29+.48*(seed(i*s)-.5)),4.95-t*4.31,.44*sin(16*t)]);
      const coreGeos=[tubeGeo(pts,.019,64,6)];
      const auraGeos=[tubeGeo(pts,.060,48,6)];
      for(const i of [6,14,19]){
        const [x,y,z]=pts[i];
        coreGeos.push(tubeGeo([pts[i],[x+s*.17,y-.16,z],[x+s*.137,y-.34,z],[x+s*.33,y-.51,z]],.009,18,5));
      }
      mesh(bolt,mergeGeos(coreGeos),F.flow('#f0e5ff'));
      const aMat=F.flow('#862aff');
      aMat.uniforms.alpha.value=.26;
      mesh(bolt,mergeGeos(auraGeos),aMat);
      bolts.push(bolt);
    }

    const waves=series(3,()=>mesh(groupFX,new T.PlaneGeometry(1,1),F.shock(ice)));
    // Breakthrough climax assets: Heaven-Piercing Light Pillar + Dual Water Shockwaves + Shells + 1,600 Starburst!
    const pillarOuter=mesh(bursts,new T.CylinderGeometry(.42,1.65,13,36,1,true),F.pillar('#5cf7dc'),[0,4.2,0]);
    const pillarInner=mesh(bursts,new T.CylinderGeometry(.16,.58,13,28,1,true),F.pillar('#ffe094'),[0,4.2,0]);
    const waterShockA=mesh(bursts,new T.PlaneGeometry(1,1),F.shock(gold),[0,-1.65,0]);
    waterShockA.rotation.x=-PI/2;
    const waterShockB=mesh(bursts,new T.PlaneGeometry(1,1),F.shock(jade),[0,-1.62,0]);
    waterShockB.rotation.x=-PI/2;
    const shells=series(2,i=>ball(bursts,origin,1,F.shell(i?gold:jade,1.35)));
    const vortex=points(bursts,series(1050,i=>[cos(i)*2.9,(seed(i)-.5)*3.9,sin(i)*2.9]),F.particles(jade,.145,2));
    const explosion=points(bursts,series(1600,i=>[cos(i)*2.8,(seed(i)-.5)*4.5,sin(i)*2.8]),F.particles(gold,.195,3));
    const claim=points(bursts,series(260,i=>[cos(i)*1.95,-1.92,sin(i)*1.95]),F.particles(gold,.175,4));
    const facets=series(16,i=>crystal(bursts,origin,[.082,.24,.078],metal(i%2?gold:spectrum[i%8])));
    const arc=tube(bursts,[[-1.81,-1.64,0],[-1.671,.57,.37],[-.921,.99,.672],[0,0,0]],.034,F.flow(gold,1));
    const pill=orb(bursts,origin,.078,gold,4.5);
    const rings=series(2,i=>ring(bursts,origin,1,.018,F.flow(i?jade:gold),PI/2));
    let taps=[], aura=group(groupFX);

    function equip(n,r) {
      dispose(aura);
      aura=group(groupFX);
      const alpha=r===39?.045:.21;
      if(r===39 && n) ball(aura,[0,2.148,0],[1.54,1.967,.61],F.shell(gold,alpha));
      else if(n===1 || n===4){
        const geos=[];
        for(const s of [-1,1]) for(let i=0;i<3;i++){
          geos.push(tubeGeo(series(38,(_,t)=>[s*(n===1?1.478:2.18)+.23*sin(t*8+i),
            .733+t*(n===1?1.84:3.2),.671*cos(8*t+i)]),.012,38,5));
        }
        const mat=F.flow(n===1?jade:violet,.32);
        mat.uniforms.alpha.value=alpha;
        mesh(aura,mergeGeos(geos),mat);
      }else if(n===2 || n===3){
        const mat=F.particles(n===2?'#ff6e28':'#dbebff',.115,n===2?1:5);
        mat.uniforms.alpha.value=alpha;
        points(aura,series(125,i=>n===2?[cos(i)*1.91,.295,sin(i)*1.91]:[6*seed(i)-3,4.5,-1.74]),mat);
      }
    }
    function tap(point,q,t){
      taps.push({point,q,t});
      taps=taps.slice(-3);
      U.ripple.value.copy(point);
      U.elapsed.value=0;
    }
    function update(t,state,action,age){
      const quiet=state.rank===39;
      storm.visible=state.storm && !quiet;
      bolts.forEach((obj,i)=>obj.visible=Math.floor(t/2.71)%2===i && t%2.71<.31 && sin(t*66)<.626);
      waves.forEach((w,i)=>{
        const tap=taps[i], u=tap?(t-tap.t)/.65:1;
        w.visible=u<1;
        if(!w.visible) return;
        w.position.copy(tap.point);
        w.quaternion.copy(tap.q);
        w.scale.setScalar(.12+2.23*(1-(1-u)**3));
        w.material.uniforms.alpha.value=(1-u)**2;
      });
      U.elapsed.value=t-(taps.at(-1)?.t??-1);
      aura.visible=!action;
      bursts.visible=!!action;
      if(!action) return;
      const coreY=state.rank===1?2.423:1.887;
      bursts.position.set(0,coreY,.72);
      const u=age/action.duration, kind=action.kind, release=clamp((age-.65)/1.45);
      bursts.children.forEach(obj=>obj.visible=false);
      function emit(obj,phase,gain){
        obj.visible=true;
        obj.material.uniforms.phase.value=phase;
        obj.material.uniforms.alpha.value=gain;
      }
      if(kind==='breakthrough'){
        if(age<.65){
          emit(vortex,age/.65,1.25);
          pillarInner.visible=true;
          pillarInner.position.set(0,3.6-coreY,-.72);
          pillarInner.scale.set(.25+.4*(age/.65),1,.25+.4*(age/.65));
          pillarInner.material.uniforms.alpha.value=(age/.65)*.55;
        }else{
          const burstCurve=Math.sin(Math.min(1,release)*PI)**.55;
          emit(explosion,release,1.35*(1-release*.85));
          // Heaven-piercing volumetric light pillar erupting straight into the sky!
          pillarOuter.visible=pillarInner.visible=true;
          pillarOuter.position.set(0,3.9-coreY,-.72);
          pillarInner.position.set(0,3.9-coreY,-.72);
          const pScale=.85+1.35*release;
          pillarOuter.scale.set(pScale,1,pScale);
          pillarInner.scale.set(.75+.55*(1-release),1,.75+.55*(1-release));
          pillarOuter.material.uniforms.alpha.value=.92*(1-release)**1.2;
          pillarInner.material.uniforms.alpha.value=1.15*(1-release)**1.35;
          // Expanding luminous shockwave rings across the mirror lake!
          [waterShockA,waterShockB].forEach((ws,idx)=>{
            const wPhase=clamp((release-idx*.09)*1.18);
            ws.visible=wPhase>0 && wPhase<1;
            ws.position.set(0,.18-coreY,-.72);
            ws.scale.setScalar(.8+wPhase*8.8);
            ws.material.uniforms.alpha.value=1.1*(1-wPhase)**1.4;
          });
          shells.forEach((o,i)=>{
            o.visible=true;
            o.scale.setScalar(.18+release*(4.2-i*.9));
            o.material.uniforms.alpha.value=1.25*burstCurve*(1-release);
          });
        }
      }
      if(kind==='claim') emit(claim,u,1.2*sin(PI*u));
      if(kind==='refine') facets.forEach((o,i)=>{
        const a=i*tau/16+u*4;
        o.visible=true;
        o.position.set(...at(a,2*(1-u)+.46,-1.04+.51*cos(a*3)));
        o.rotation.z=a;
        o.scale.y=.38*sin(PI*u);
      });
      if(kind==='upgrade'){
        arc.visible=true;
        arc.geometry.setDrawRange(0,Math.floor(clamp(u*2)*40)*42);
        rings.forEach((o,i)=>{
          const p=clamp((u-.20-i*.15)*1.6);
          o.visible=p>0;
          o.scale.setScalar(.12+p*3.1);
          o.material.uniforms.alpha.value=1.15*(1-p);
        });
      }
      if(kind==='pill'){
        pill.visible=true;
        const dy=state.rank===1?-.951:-.416;
        pill.position.set(-.28*(1-u)-.371*sin(PI*u),dy*(1-u),.354*(1-u));
        pill.scale.setScalar(.078*(1-u**4));
      }
    }
    return {tap,update,equip};
  };
})();
