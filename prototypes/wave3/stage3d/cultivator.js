(() => {
  'use strict';
  const S = window.CULTIVATOR_STAGE, T = window.THREE, F = S.fx;
  const { sin, cos, PI, exp, pow } = Math, tau = PI * 2;
  const v = (x, y, z) => new T.Vector3(x, y, z);
  const seed = i => (sin(i * 73.71 + 4) * 43758.54 % 1 + 1) % 1;
  const series = (n, fn) => Array.from({length:n}, (_, i) => fn(i, i / (n-1)));
  function put(parent, obj, xyz = [0,0,0]) {
    parent.add(obj);
    obj.position.set(...xyz);
    return obj;
  }
  const group = (parent, xyz) => put(parent, new T.Group(), xyz);
  const mesh = (parent, geo, mat, xyz) => put(parent, new T.Mesh(geo, mat), xyz);
  function basic(c, gain = 1) {
    return new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(gain), side:T.DoubleSide});
  }
  function ball(parent, xyz, scale, mat) {
    const obj = mesh(parent, new T.SphereGeometry(1,28,18),mat,xyz);
    if (Array.isArray(scale)) obj.scale.set(...scale);
    else obj.scale.setScalar(scale);
    return obj;
  }
  function ring(parent, xyz, r, w, mat, tilt = 0, sides = 96) {
    const obj = mesh(parent,new T.TorusGeometry(r,w,6,sides),mat,xyz);
    obj.rotation.x = tilt;
    return obj;
  }
  const curve = pts => new T.CatmullRomCurve3(pts.map(p=>v(...p)));
  const tubeGeo = (pts, width, n = 36, rSeg = 7) =>
    new T.TubeGeometry(Array.isArray(pts) ? curve(pts) : pts, n, width, rSeg);
  const tube = (parent, pts, width, mat, n = 40) => mesh(parent, tubeGeo(pts, width, n), mat);

  function surface(nx, ny, fn) {
    const pos = [], uv = [], idx = [];
    for (let j=0; j<=ny; j++) for (let i=0; i<=nx; i++) {
      const u=i/nx, w=j/ny, a=j*(nx+1)+i, b=a+nx+1;
      pos.push(...fn(u,w));
      uv.push(u,w);
      if (i<nx && j<ny) idx.push(a,a+1,b,b,a+1,b+1);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // Merge same-material BufferGeometries into a single draw call (cuts 120+ meshes down to ~10).
  function mergeGeos(list) {
    const valid = list.filter(Boolean);
    let totalV = 0, totalI = 0;
    const prepared = valid.map(raw => {
      const g = raw.index ? raw : raw.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      const vc = g.attributes.position.count;
      const ic = g.index ? g.index.count : vc;
      totalV += vc;
      totalI += ic;
      return g;
    });
    const pos = new Float32Array(totalV * 3);
    const norm = new Float32Array(totalV * 3);
    const uv = new Float32Array(totalV * 2);
    const idx = new Uint32Array(totalI);
    let vOff = 0, iOff = 0;
    for (const g of prepared) {
      const vc = g.attributes.position.count;
      pos.set(g.attributes.position.array, vOff * 3);
      norm.set(g.attributes.normal.array, vOff * 3);
      uv.set(g.attributes.uv.array, vOff * 2);
      if (g.index) {
        const arr = g.index.array;
        for (let i = 0; i < arr.length; i++) idx[iOff + i] = arr[i] + vOff;
        iOff += arr.length;
      } else {
        for (let i = 0; i < vc; i++) idx[iOff + i] = vOff + i;
        iOff += vc;
      }
      vOff += vc;
      g.dispose();
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(pos, 3));
    out.setAttribute('normal', new T.BufferAttribute(norm, 3));
    out.setAttribute('uv', new T.BufferAttribute(uv, 2));
    out.setIndex(new T.BufferAttribute(idx, 1));
    return out;
  }

  function xf(geo, pos, rot, scl) {
    const m = new T.Matrix4();
    const q = new T.Quaternion().setFromEuler(new T.Euler(...(rot || [0,0,0])));
    const s = Array.isArray(scl) ? v(...scl) : v(scl ?? 1, scl ?? 1, scl ?? 1);
    m.compose(v(...(pos || [0,0,0])), q, s);
    geo.applyMatrix4(m);
    return geo;
  }

  function points(parent, coords, mat) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(coords.flat(),3));
    geo.setAttribute('seed',new T.Float32BufferAttribute(series(coords.length,i=>seed(i+19)),1));
    const cloud=put(parent,new T.Points(geo,mat));
    cloud.frustumCulled=false;
    return cloud;
  }
  function dispose(root) {
    const resources = new Set();
    root.traverse(obj=>{
      if (obj.geometry) resources.add(obj.geometry);
      if (obj.material) resources.add(obj.material);
      if (obj.isInstancedMesh) obj.dispose();
    });
    resources.forEach(r=>r.dispose());
    root.removeFromParent();
  }

  function profile(rows, t) {
    const k=t*(rows.length-1), i=Math.floor(k), f=k-i;
    const at=j=>rows[Math.max(0,Math.min(rows.length-1,i+j))];
    return at(0).map((b,l)=>{
      const a=at(-1)[l], c=at(1)[l], d=at(2)[l];
      return b+.5*f*(c-a+f*(2*a-5*b+4*c-d+f*(3*b-a-3*c+d)));
    });
  }
  function loftGeo(rows, fn, n = 48) {
    const shape=(u,t)=>{
      const [y,rx,rz,z=0,x=0]=profile(rows,t), a=(u-.5)*tau;
      const p=[x+rx*sin(a), y, z+rz*cos(a)];
      return fn ? fn(p,a,t) : p;
    };
    const g = surface(n, rows.length * 4, shape);
    g.sample = shape;
    return g;
  }
  function lockGeo(pts, width, taper = 1, segs = 24) {
    const path=curve(pts), frames=path.computeFrenetFrames(segs,false);
    return surface(8, segs, (u,t)=>{
      const i=Math.round(segs*t), r=width*(1-taper*t*t), a=tau*u;
      return path.getPointAt(t).addScaledVector(frames.normals[i],r*cos(a))
        .addScaledVector(frames.binormals[i],r*.72*sin(a)).toArray();
    });
  }
  function crystal(parent, xyz, size, mat) {
    const obj=mesh(parent,new T.OctahedronGeometry(1),mat,xyz);
    obj.scale.set(...size);
    return obj;
  }
  S.geo={v,seed,series,put,group,mesh,basic,ball,ring,curve,tube,tubeGeo,surface,mergeGeos,xf,points,dispose,crystal};

  function sculptHead(root, m) {
    const {skin, hair, strand, gold, jade, glow} = m;
    const head = group(root, [0, 3.31, .025]);
    head.rotation.x = .075;
    const skinParts = [], hairParts = [], strandParts = [], goldParts = [], jadeParts = [], lashParts = [];
    const profileRows = [
      [-.385,.022,.028,.175],[-.355,.098,.112,.118],[-.305,.166,.170,.062],
      [-.230,.226,.226,.008],[-.122,.270,.274,-.012],[-.035,.289,.296,-.025],
      [.102,.302,.315,-.036],[.244,.264,.268,-.040],[.326,.182,.188,-.042],[.388,.005,.006,-.048]
    ];
    const bump = (x,y,w,h) => exp(-x*x/(w*w)-y*y/(h*h));
    const faceGeo = loftGeo(profileRows, ([x,y,z],a)=>{
      const u = Math.abs(x);
      const relief = .042*bump(x,y+.065,.034,.105) + .056*bump(x,y+.144,.041,.036)
        + .018*bump(u-.039,y+.155,.021,.018) - .019*bump(u-.116,y+.046,.066,.040)
        + .016*bump(u-.120,y-.008,.092,.024) + .020*bump(u-.154,y+.108,.065,.050)
        + .017*bump(x,y+.220,.086,.038) + .013*bump(x,y+.254,.052,.016)
        + .020*bump(x,y+.322,.082,.042);
      return [x, y, z + relief * Math.max(0, cos(a))];
    }, 88);
    skinParts.push(faceGeo);

    // Serene closed meditative eyelids (gentle downward crescent), soft brows & composed lips.
    const traceGeo = (s, coords, w) => lockGeo(coords.map(([x,t]) => {
      const p = faceGeo.sample(.5 + s * x, t);
      return [p[0], p[1], p[2] + .004];
    }), w, .35, 16);

    const lipParts = [];
    for (const s of [-1, 1]) {
      hairParts.push(traceGeo(s, [[.024,.568],[.056,.582],[.086,.590],[.120,.586]], .011));
      // Gentle downward-curved closed meditation lashes (serene, never uncanny wide slits).
      lashParts.push(traceGeo(s, [[.030,.528],[.056,.514],[.082,.514],[.106,.527]], .0062));
      lipParts.push(traceGeo(s, [[0,.328],[.018,.329],[.040,.334],[.050,.339]], .0048));
      skinParts.push(xf(new T.SphereGeometry(1, 16, 12), [s*.274,-.082,-.010], [0,0,-s*.24], [.043,.082,.048]));
      goldParts.push(xf(new T.TorusGeometry(.025,.0055,6,20), [s*.300,-.162,.016]));
      jadeParts.push(xf(new T.OctahedronGeometry(1), [s*.302,-.218,.020], null, [.012,.040,.012]));
    }
    goldParts.push(xf(new T.OctahedronGeometry(1), [0,.096,.282], null, [.034,.078,.014]));
    crystal(head, [0,.095,.297], [.016,.048,.008], glow);

    // Swept sculpted hair cap + layered flowing locks over temples & back (natural volume in 3/4 view).
    const cap = (u,t) => {
      const a=(u-.5)*tau, f=cos(a), b=a-.28*sin(t*PI);
      const base=.205+.235*(f-1)-.042*exp(-a*a*30)-.06*pow(sin(a),4);
      const h=base+(.448-base)*t;
      const r=Math.sqrt(Math.max(.002,1-pow((h-.034)/.426,2)))+.018*sin(24*b);
      return [.332*sin(b)*r, h, -.064+.364*cos(b)*r-.042*t];
    };
    hairParts.push(surface(84, 28, cap));
    for (let i = 0; i < 20; i++) strandParts.push(tubeGeo(series(10, (_,t)=>cap(i/20,.96*t)), .0034, 14, 5));
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const k = i * .018;
        hairParts.push(lockGeo([
          [s*(.018+k),.176+k,.258],[s*.164,.112+k,.255-k],[s*(.268+k),.036+k,.154-k],
          [s*(.286+k),-.138,.112-k],[s*(.258+k),-.35,.152],[s*(.35+k),-.54,.235],[s*(.56+k),-.67,.102]
        ], .025, .62, 20));
      }
      strandParts.push(lockGeo([
        [s*.276,.024,.154],[s*.308,-.21,.152],[s*.288,-.38,.188],[s*.408,-.59,.238],[s*.60,-.66,.12]
      ], .010, .7, 18));
      // Layered tapered back hair locks for natural 3/4 silhouette instead of a rigid hood.
      for (let i = 0; i < 7; i++) {
        const x = s * (.038 + i * .045), spread = 1.2 + i * .09;
        hairParts.push(lockGeo([
          [x*.55,.30,-.22],[x,.02,-.322],[x*1.08,-.42,-.315],
          [x*spread,-.82,-.44],[x*spread*1.08,-1.28,-.49],[x*spread*1.12,-1.78+i*.07,-.39]
        ], .064 - i * .003, .68, 22));
      }
    }
    // High noble topknot + triple jade/gold hairband + brushed gold hairpin + jade finial.
    hairParts.push(loftGeo([
      [.386,.108,.108,-.102],[.478,.124,.112,-.104],[.562,.158,.150,-.108],
      [.656,.112,.118,-.132],[.694,.002,.002,-.138]
    ], null, 32));
    for (let i = 0; i < 3; i++) {
      const g = xf(new T.TorusGeometry(.122 + i*.006, .014, 6, 36), [0,.416+i*.036,-.102], [PI/2,0,0]);
      (i === 1 ? jadeParts : goldParts).push(g);
    }
    goldParts.push(tubeGeo([[-.34,.44,-.035],[0,.508,-.070],[.35,.582,-.090]], .015, 24, 7));
    jadeParts.push(xf(new T.OctahedronGeometry(1), [.345,.582,-.088], [0,0,.22], [.088,.035,.035]));
    for (const x of [-.115, 0, .115]) {
      goldParts.push(xf(new T.OctahedronGeometry(1), [x,.504,-.002], [0,0,-x*3], [.035,.098-Math.abs(x)*.26,.020]));
    }

    mesh(head, mergeGeos(skinParts), skin);
    mesh(head, mergeGeos(hairParts), hair);
    mesh(head, mergeGeos(strandParts), strand);
    mesh(head, mergeGeos(goldParts), gold);
    mesh(head, mergeGeos(jadeParts), jade);
    mesh(head, mergeGeos(lashParts), basic('#2a1d1c'));
    mesh(head, mergeGeos(lipParts), basic('#8e5a55'));
    return head;
  }

  function buildBodyAndRobes(root, m) {
    const {navy, lining, jade, cuff, gold, silver, skin} = m;
    const skinParts = [], navyParts = [], liningParts = [], jadeParts = [], goldParts = [], silverParts = [], cuffParts = [];

    // Tapered neck seamlessly tucked into high inner jade collar.
    skinParts.push(loftGeo([
      [2.64,.24,.20],[2.79,.168,.156],[2.97,.152,.158],[3.15,.186,.182]
    ], null, 32));
    jadeParts.push(loftGeo([
      [2.68,.245,.208],[2.78,.205,.188],[2.86,.182,.178]
    ], null, 36));

    // Separate translucent-capable torso mesh (so Rank 1 can reveal internal branching meridians!).
    const torso = mesh(root, loftGeo([
      [.90,.62,.42],[1.32,.64,.43],[1.66,.51,.36],[1.92,.51,.37],
      [2.24,.58,.396],[2.50,.65,.380],[2.63,.68,.292],[2.74,.45,.236],[2.82,.20,.174]
    ], ([x,y,z],a,t)=>[x,y,z+.018*sin(a*15+t*4)*sin(t*PI)], 48), F.silk('#12355c'));
    torso.material.transparent = true;
    torso.renderOrder = -1;

    // Sculpted waist sash & flush gold belt bands.
    liningParts.push(loftGeo([
      [1.42,.568,.406],[1.51,.556,.400],[1.67,.542,.386],[1.73,.534,.386]
    ], null, 40));
    for (const y of [1.465, 1.505, 1.695]) {
      goldParts.push(xf(new T.TorusGeometry(.552,.0105,6,56), [0,y,0], [PI/2,0,0], [1,.735,1]));
    }

    for (const s of [-1, 1]) {
      // Flush crossed V-collar lapels (jiaoling) with embroidered gold brocade trim hugging cloth cleanly.
      const lapel = (u,t) => {
        const [x,y,z,w] = profile([
          [.025,2.850,-.210,.122],[.205,2.846,-.055,.132],[.258,2.772,.176,.150],
          [.274,2.574,.378,.175],[.158,2.345,.450,.175],[-.014,2.104,.455,.166],
          [-.204,1.900,.392,.148],[-.424,1.698,.238,.108]
        ], t);
        return [s*(x+(u-.5)*w), y-(u-.5)*w*.55, z+.020*sin(u*PI)+s*.018];
      };
      jadeParts.push(surface(14, 42, lapel));
      for (const u of [0, .14, .92, 1]) {
        const g = tubeGeo(series(22, (_,t)=>lapel(u,t)), u===0 ? .011 : .0055, 22, 6);
        (u === .14 ? silverParts : goldParts).push(g);
      }

      // Softly draped upper sleeve transitioning down into gravity-draped silk wide cuff (NO boxy upright blocks!).
      const sleeveGeo = loftGeo([
        [1.18,.08,.08,.35,.72],[1.26,.24,.24,.34,.79],[1.42,.30,.32,.27,.83],
        [1.68,.32,.34,.11,.85],[2.02,.26,.29,.02,.80],[2.34,.245,.285,0,.72],
        [2.55,.22,.235,0,.63],[2.67,.14,.145,0,.57],[2.71,.045,.045,0,.51]
      ], ([x,y,z],a,t)=>{
        const fold = .032*sin(a*10+t*7)*sin(t*PI);
        return [s*(x+fold*sin(a)), y, z+fold*cos(a)];
      }, 36);
      navyParts.push(sleeveGeo);
      for (const u of [.46, .64, .74]) {
        const g = tubeGeo(series(20, (_,t)=>sleeveGeo.sample(u+.045*sin(4*t), .14+t*.68)), .0065, 20, 5);
        (u === .64 ? goldParts : liningParts).push(g);
      }

      // Layered shoulder mantle with sleek scalloped brocade edge.
      const mantle = (u,t) => {
        const a = (u-.5)*3.75;
        return [s*(.34+.33*t+(.10+t*.20)*cos(a)), 2.72-.095*t-.23*t*t-.08*cos(3*a)*t*t,
          (.23+.09*t)*sin(a)+.048];
      };
      liningParts.push(surface(32, 12, mantle));
      goldParts.push(tubeGeo(series(28, (_,u)=>mantle(u, 1)), .0095, 28, 6));

      // Gravity-draped wide silk forearm cuffs hanging softly downward over thighs & lotus (zero vertical shields!).
      const cuffFn = (u,t) => {
        const a = tau * u;
        const topBias = cos(a) > 0 ? .42 : 1.18;
        const r = (.125 + .145 * sin(t * PI * .86)) * topBias + .012 * sin(8 * a + 5 * t);
        const sag = -(.18 * t * t) * (1 - cos(a)) * .5;
        return [s*(.90 - .44*t), 1.44 - .05*t + r*cos(a) + sag, .28 + .54*t + r*sin(a)*.82];
      };
      cuffParts.push(surface(36, 22, cuffFn));
      for (const t of [.86, .99]) {
        const g = tubeGeo(series(34, (_,u)=>cuffFn(u,t)), .009, 34, 6);
        (t === .86 ? silverParts : goldParts).push(g);
      }

      // Refined sculpted meditation hands resting naturally palm-up in lap beneath Dantian.
      const hx = s * .46, hy = 1.385, hz = .86;
      skinParts.push(xf(new T.SphereGeometry(1, 18, 12), [hx - s*.135, hy, hz + .01], [0,0,s*.05], [.225,.072,.115]));
      for (let i = 0; i < 4; i++) {
        const fx = -.42 + .022 * Math.abs(i - 1), fz = .102 - i * .050;
        skinParts.push(lockGeo([
          [hx - s*.205, hy, hz + fz], [hx - s*.305, hy - .002, hz + fz + .012],
          [hx + s*(fx + .03), hy + .016, hz + fz + .006], [hx + s*fx, hy + .035, hz + fz]
        ], .027, .42, 14));
      }
      skinParts.push(lockGeo([
        [hx - s*.14, hy + .02, hz - .05], [hx - s*.19, hy + .085, hz - .068],
        [hx - s*.25, hy + .135, hz - .058], [hx - s*.31, hy + .132, hz - .05]
      ], .038, .48, 14));
    }

    // Unified gracefully draped lotus-seated robe skirt wrapping crossed knees smoothly onto lotus petals
    // (replaces stacked inner-tube sausages and removes the floating center bowtie flap).
    const skirtGeo = loftGeo([
      [.63, 1.38, 1.06, .18], [.74, 1.36, 1.08, .20], [.90, 1.24, 1.04, .24],
      [1.06, 1.04, .92, .22], [1.24, .78, .66, .12], [1.43, .58, .43, .02]
    ], ([x,y,z], a, t) => {
      const kneeBulge = .16 * exp(-pow(Math.abs(a) - 1.12, 2) * 3.8) * sin(t * PI);
      const lapDip = -.08 * exp(-a * a * 4.5) * sin(t * PI);
      const pleat = (.042 * cos(11 * a + t * 5) + .018 * sin(19 * a - t * 8)) * (1 - t * .68);
      return [x * (1 + kneeBulge + pleat), y + lapDip * .4, z * (1 + kneeBulge * .7 + pleat)];
    }, 64);
    navyParts.push(skirtGeo);
    // Flowing inner-lap silk drape & inlaid gold hem trim hugging the lotus cushion.
    liningParts.push(loftGeo([
      [.66, 1.26, .96, .20], [.82, 1.12, .94, .26], [1.04, .88, .78, .22], [1.34, .59, .45, .06]
    ], ([x,y,z], a, t) => [x, y + .035 * cos(a * 2) * (1 - t), z + .05 * cos(a) * (1 - t)], 48));
    goldParts.push(tubeGeo(series(56, (_,u)=>skirtGeo.sample(u, .06)), .011, 56, 6));
    silverParts.push(tubeGeo(series(48, (_,u)=>skirtGeo.sample(u, .14)), .0065, 48, 5));

    mesh(root, mergeGeos(skinParts), skin);
    mesh(root, mergeGeos(navyParts), navy);
    mesh(root, mergeGeos(liningParts), lining);
    mesh(root, mergeGeos(jadeParts), jade);
    mesh(root, mergeGeos(cuffParts), cuff);
    mesh(root, mergeGeos(goldParts), gold);
    mesh(root, mergeGeos(silverParts), silver);
    return torso;
  }

  function pedestal(parent) {
    const lotus = group(parent), discs = [];
    for (let j = 0; j < 3; j++) {
      const n = 18 - j * 3, material = F.silk(['#104562','#156779','#249a8c'][j], 'petal');
      const geo = surface(20, 26, (u,t) => {
        const a = u * 2 - 1, span = pow(Math.max(0, sin(PI * t)), .73);
        const r = .214 + (1.92 - .31 * j) * t;
        return [a * span * (.46 - .032 * j), .31 + .112 * j - .124 * sin(PI * t) +
          (.195 + .102 * j) * t * t + .137 * a * a * span + .052 * cos(5 * a) * span + .02 * cos(a * 18) * span, r];
      });
      const petals = put(lotus, new T.InstancedMesh(geo, material, n));
      const petal = new T.Object3D();
      for (let i = 0; i < n; i++) {
        petal.rotation.y = (i + j * .51) * tau / n;
        petal.scale.z = 1 + .036 * cos(i * 4);
        petal.updateMatrix();
        petals.setMatrixAt(i, petal.matrix);
      }
    }
    ball(lotus, [0,.52,0], [1.26,.22,1.10], F.silk('#0d4856'));
    for (const j of [0, 1]) {
      const disc = group(parent, [0, .134 + j * .081, 0]);
      discs.push(disc);
      disc.rotation.x = -PI / 2;
      const r = 2.273 - .333 * j, metal = basic(j ? '#55d6cf' : '#f8bc67', .89);
      const ringGeos = [r, r - .048, r - .203].map(w => new T.TorusGeometry(w, .006, 6, 84));
      mesh(disc, mergeGeos(ringGeos), metal);
      const ticks = new T.InstancedMesh(new T.BoxGeometry(.009, 1, .009), metal, 144);
      const dummy = new T.Object3D();
      for (let i = 0; i < 144; i++) {
        const a = i * tau / 144, len = i % 12 ? i % 3 ? .043 : .082 : .151;
        dummy.rotation.z = -a;
        dummy.position.set(sin(a) * (r - .05 - len / 2), cos(a) * (r - .05 - len / 2), 0);
        dummy.scale.y = len;
        dummy.updateMatrix();
        ticks.setMatrixAt(i, dummy.matrix);
      }
      disc.add(ticks);
    }
    return {lotus, discs};
  }

  function meridians(parent) {
    const net = group(parent), nodes = [], paths = [];
    const coreGeos = [], haloGeos = [];
    for (const s of [-1, 1]) {
      const routes = [
        [[0,2.423,.482],[.285,2.515,.440],[.585,2.495,.395],[.85,2.30,.312],
          [.91,1.97,.352],[.91,1.70,.552],[.72,1.58,.83],[.44,1.50,1.01],[.24,1.44,.98]],
        [[.285,2.515,.440],[.465,2.32,.318],[.555,2.20,.276],[.675,1.95,.345],[.72,1.58,.83]],
        [[.585,2.495,.395],[.775,2.57,.268],[.94,2.33,.202],[1.04,2.02,.152],[.91,1.70,.552]],
        [[0,2.423,.482],[.132,2.648,.355],[.130,2.905,.148],[.195,3.08,.205],
          [.245,3.33,.184],[.152,3.418,.252],[0,3.405,.322]]
      ];
      routes.forEach((pts, i) => {
        const arr = pts.map(([x,y,z]) => [x * s, y, z]);
        paths.push(arr);
        coreGeos.push(tubeGeo(arr, i === 0 ? .011 : .0065, 44, 6));
        haloGeos.push(tubeGeo(arr, i === 0 ? .032 : .020, 34, 6));
        nodes.push(...arr);
      });
    }
    const coreMat = F.flow('#38fcdc', .44, 0);
    coreMat.uniforms.ink = F.shared.qi;
    mesh(net, mergeGeos(coreGeos), coreMat);
    const haloMat = F.flow('#39e8ff', .44, 0);
    haloMat.uniforms.ink = F.shared.qi;
    haloMat.uniforms.alpha.value = .09;
    mesh(net, mergeGeos(haloGeos), haloMat);
    const stars = points(net, nodes, F.particles('#adfff9', .125));
    stars.material.uniforms.ink = F.shared.qi;
    return {net, paths};
  }

  S.buildCultivator = scene => {
    const root = group(scene), body = group(root), floating = group(root);
    const m = {
      navy: F.silk('#12355c'), lining: F.silk('#174561'), jade: F.silk('#147871'),
      cuff: F.silk('#165a6d', 'cuff'), hair: F.silk('#0a1529', 'hair'),
      strand: F.silk('#2d4a66', 'hair'), skin: F.silk('#cfa990', 'skin'),
      gold: new T.MeshStandardMaterial({color:0xffcb78, metalness:.85, roughness:.25, emissive:0x4a2406}),
      silver: basic('#a8fddf', .78), glow: basic('#ffdc7a', 3.6)
    };
    const torso = buildBodyAndRobes(body, m);
    sculptHead(body, m);
    const {lotus, discs} = pedestal(scene), {net, paths} = meridians(body);

    // Graceful floating silk celestial sashes merged into 2 draw calls (jade + gold).
    const jadeSashes = [], goldSashes = [];
    for (const s of [-1, 1]) {
      for (const j of [0, 1]) {
        const path = curve([
          [s*.27,2.75,-.30],[s*.92,2.34,-.58],[s*1.56,2.87-j*.15,-.51],
          [s*(1.86+j*.09),2.56-j*.17,-.19],[s*1.54,1.87-j*.18,.18],
          [s*1.85,1.44-j*.15,.33],[s*2.20,1.64-j*.22,.05]
        ]);
        const g = surface(10, 56, (u,t) => {
          const p = path.getPointAt(t), a = t * 9 + .4, w = (u - .5) * (j ? .062 : .168) * (1 - t ** 6);
          return [p.x + s * w * sin(a), p.y + w * cos(a), p.z + w * sin(t * 12) + .018 * sin(u * PI)];
        });
        (j ? goldSashes : jadeSashes).push(g);
      }
    }
    mesh(floating, mergeGeos(jadeSashes), F.silk('#18a596', 'ribbon'));
    mesh(floating, mergeGeos(goldSashes), F.silk('#de9d46', 'ribbon'));

    const anchors = {
      head:[0,3.31,.025], brow:[0,3.405,.322], sternum:[0,2.423,.482],
      abdomen:[0,1.887,.72], leftPalm:[.26,1.44,.95], rightPalm:[-.26,1.44,.95]
    };
    for (const [name, xyz] of Object.entries(anchors)) {
      anchors[name] = group(body, xyz);
      anchors[name].name = name;
    }
    function update(t, rank) {
      const silent = rank === 39, breath = sin(t * tau / 5.6);
      body.scale.y = 1 + breath * .009;
      body.position.y = -breath * .012;
      root.position.y = .024 * sin(t * tau / 7);
      torso.material.uniforms.alpha.value = rank === 1 ? .66 : .98;
      // Keep the serene pearlescent lotus pedestal visible at Rank 39 OPM so the cultivator stays grounded.
      lotus.visible = true;
      floating.visible = !silent && rank !== 23;
      discs.forEach((d,i) => { d.visible = !silent; d.rotation.z = t * (i ? .087 : -.062); });
      net.visible = rank === 1 || rank === 12 || rank === 24 || rank === 29 || (rank >= 33 && rank < 39);
    }
    return {root, body, lotus, anchors, paths, update};
  };
})();
