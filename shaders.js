const common = `
uniform float2 extent;
uniform float2 axis;
uniform float scale;
uniform float elapsed;
uniform float strength;
uniform float salt;
uniform float flavor;
uniform float progress;
uniform float opacity;

float sat(float x) { return clamp(x, 0.0, 1.0); }
float sq(float x) { return x * x; }
float falloff(float x, float w) { return exp(-sq(x / max(w, .001))); }
float gate(float a, float b, float t) { return smoothstep(a, b, t); }
float fade(float a, float b, float t) { return 1.0 - gate(a, b, t); }
float edge(float x, float w) { return 1.0 - gate(w * .62, w, x); }
float hash(float x) { return fract(sin(x * 31.71 + salt * 12.31) * 43758.5453); }
float hash2(float2 p) { return hash(dot(p, float2(12.9898, 78.233))); }

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  f = f*f*(3.0 - 2.0*f);
  return mix(mix(hash2(i), hash2(i + float2(1, 0)), f.x),
    mix(hash2(i + float2(0, 1)), hash2(i + float2(1, 1)), f.x), f.y);
}

float smoke(float2 p) {
  return noise(p) * .57 + noise(p * 2.13 + 2.3) * .28 + noise(p * 4.37 - 1.7) * .15;
}

float2 turn(float2 p, float a) {
  return float2(cos(a)*p.x - sin(a)*p.y, sin(a)*p.x + cos(a)*p.y);
}

float segment(float2 p, float2 a, float2 b) {
  float2 v = b - a;
  return length(p - a - v * sat(dot(p - a, v) / max(dot(v, v), .0001)));
}

float box(float2 p, float2 radii) {
  float2 q = abs(p) - radii;
  return length(max(q, float2(0))) + min(max(q.x, q.y), 0.0);
}

float4 pigment(float3 rgb, float a) {
  a = sat(a);
  return float4(rgb * a, a);
}

float4 over(float4 base, float4 top) { return base * (1.0 - top.a) + top; }

float4 glow(float4 base, float x, float3 core, float3 halo) {
  float v = max(0.0, x);
  base = over(base, pigment(halo, v * .39));
  return over(base, pigment(mix(core, float3(1.0, .98, .92), gate(.7, 1.9, v)), v * .87));
}

float3 tint(float s) {
  if (s < 1.5) return float3(.93, .69, .33);
  if (s < 2.5) return float3(.69, .55, .38);
  if (s < 3.5) return float3(.85, .76, .59);
  if (s < 5.5) return float3(1, .31, .045);
  if (s < 6.5) return float3(.65, .90, .30);
  if (s < 7.5) return float3(.47, .81, 1);
  if (s < 8.5) return float3(.47, .67, 1);
  if (s < 9.5) return float3(.44, .68, .26);
  if (s < 10.5) return float3(.68, .78, .86);
  if (s < 11.5) return float3(1, .78, .37);
  if (s < 12.5) return float3(.70, .48, .88);
  if (s < 13.5) return float3(.69, .62, 1);
  if (s < 14.5) return float3(.87, .67, .28);
  if (s < 17.5) return float3(1, .81, .48);
  if (s < 18.5) return float3(.68, .80, .77);
  if (s < 19.5) return float3(.65, .34, .90);
  if (s < 20.5) return float3(.65, .56, .34);
  if (s < 21.5) return float3(.53, .65, .38);
  if (s < 22.5) return float3(1, .42, .10);
  return float3(.72, .40, .86);
}

float flecks(float2 p, float t, float speed, float spread, float drift, float w) {
  float energy = 0.0;
  for (int i = 0; i < 12; i++) {
    float id = float(i) + 2.0;
    float a = (hash(id) - .49) * spread;
    float2 d = float2(cos(a), sin(a));
    float v = (hash(id + 27.0) * .75 + .25) * speed;
    float age = max(0.0, t - hash(id + 11.0) * .15);
    float length_ = v * (1.0 - exp(-age * 2.9));
    float2 head = d * length_ + float2(0.0, drift * age * age);
    float line = segment(p, head, head - d * v * (.09 + .2 * exp(-t * 3.0)));
    energy += edge(line, w * (.50 + .8 * hash(id + 48.0))) * fade(.18, .68 + hash(id + 4.0) * .25, t);
  }
  return energy;
}

float bolt(float2 p, float offset, float jitter, float width_) {
  float x = p.x;
  float n = noise(float2(x * 9.0 + offset, floor(elapsed * 29.0)));
  float n2 = noise(float2(x * 22.0 + offset * 2.0, floor(elapsed * 29.0)));
  float y = (n - .5) * jitter + (n2 - .5) * jitter * .32;
  return falloff(p.y - y, width_);
}

float4 cloud(float2 p, float t, float radius, float3 rgb, float density) {
  float n = smoke(p * 4.15 + float2(-t * .8, t * 1.30));
  float mask = fade(radius * .24, radius, length(p) + (.5 - n) * .39);
  return pigment(mix(rgb * .44, rgb * 1.24, n), mask * density * gate(.19, .71, n));
}
`;

const source = `
float4 shade(float2 p) {
  float t = elapsed;
  float r = length(p);
  float a = atan(p.y, p.x);
  float form = gate(0.0, .25, progress) * fade(.77, 1.0, progress);
  float3 color = tint(flavor);
  if (flavor < 2.5 || (flavor > 19.5 && flavor < 21.5)) {
    float dust = gate(.03, .18, progress);
    float2 ground = (p - float2(-.39, .38)) * float2(1.0, 1.95);
    float4 grit = cloud(ground + float2(t * .68, 0.0), t, .56 + t*.38, float3(.36, .30, .22), .7*dust);
    float embers = flecks(float2(-ground.x, ground.y), t, .67, 2.98, .57, .017);
    if (flavor > 20.5) return glow(grit, embers * dust * .16, float3(.72, .66, .47), color * .49);
    float ready = gate(.51,.73,progress) * fade(.95,1.0,progress);
    float2 q = turn(p - float2(-.11,-.26), (-.8 + progress)*2.8);
    float blade = segment(q,float2(-.27,0),float2(.40,-.035));
    float light = float(flavor < 1.5 || flavor > 19.5) * falloff(blade,.023) * .7;
    float metal = flavor > 1.5 && flavor < 2.5 ? falloff(length(q-float2(.31,0)),.11)*.57 : light;
    return glow(grit, embers * dust * .22 + metal * ready, float3(.94, .84, .65), color * .58);
  }
  if (flavor < 3.5) {
    float draw = gate(.07, .86, progress);
    float y = clamp(p.y, -.60, .60);
    float limb = .18 - .31 * sq(y / .62);
    float bow = length(float2(p.x - limb, p.y - y));
    float pull = -.11 - draw * .35;
    float string_ = min(segment(p, float2(-.11, -.6), float2(pull, 0)), segment(p, float2(pull, 0), float2(-.11, .6)));
    float shaft = segment(p, float2(pull - .09, 0.0), float2(pull + .66, 0.0));
    float4 wood = pigment(mix(float3(.32, .15, .05), float3(.87, .65, .36), falloff(bow - .013, .012)), edge(bow, .043));
    wood = over(wood, pigment(float3(.78, .69, .49), edge(string_, .010)));
    wood = over(wood, pigment(float3(.74, .64, .52), edge(shaft, .013)));
    float flash = falloff(length(p - float2(pull + .66, 0)), .06) * sq(draw);
    return glow(wood * gate(0.0, .22, progress), flash * .65, float3(1, .90, .61), color);
  }
  if (flavor > 18.5 && flavor < 19.5 || flavor > 22.5) {
    float curl = pow(.5 + .5 * sin(a * 8.0 - t * 7.0 + r * 7.0), 5.0);
    float pull = falloff(r - (.62 - .48 * progress), .12);
    float4 earth = cloud(p, t, .96, float3(.22, .075, .30), form * .82);
    return glow(earth, (pull * curl * .63 + falloff(r, .24)*.4) * form, color, color * .47);
  }
  if (flavor > 17.5 && flavor < 18.5) {
    float pulse = falloff(r - (.25 + .55 * progress), .10) * (.61 + .39*sin(a*6.0 + t*11.0));
    return glow(cloud(p, t, .8, float3(.29,.37,.35), form*.6), pulse*form*.63, color, color*.54);
  }
  float core = .15 + .19*gate(.04,.9,progress);
  float arms = pow(.5+.5*sin(a*3.0 + r*9.0 + t*9.0), 4.0);
  float n = smoke(p*5.2 + float2(0, -t*2.0));
  float material = (falloff(r - core*1.35, .085) * arms + falloff(r, core)*(.64 + n*.48));
  float4 mist = cloud(p, t, .84, color * .34, form * .62);
  float sparks = flecks(turn(p, -t * 4.0), .12 + .46*progress, .84, 6.28, -.20, .014);
  if (flavor > 7.5 && flavor < 8.5) material += bolt(turn(p, t*5.0), 2.4, .55, .019)*fade(.15,.78,r);
  if (flavor > 5.5 && flavor < 6.5 || flavor > 8.5 && flavor < 9.5) {
    mist = cloud(p, t, .86, color * .35, form * 1.07);
    material *= .48;
  }
  float bloom = falloff(r, core*.46)*.51;
  return glow(mist, (material + sparks*.28 + bloom) * form * .97, color, color * .57);
}
`;

const projectile = `
float4 shade(float2 p) {
  float t = elapsed;
  float3 color = tint(flavor);
  float front = fade(.08, .65, p.x);
  float decay = fade(.94, 1.0, progress) * gate(0.0, .07, progress);
  if (flavor < 3.5) {
    float shaft = segment(p, float2(-.72,0), float2(.25,0));
    float head = abs(p.y) - (.31 - p.x) * .37;
    float metal = edge(max(max(head, p.x - .30), -.005 - p.x), .015);
    float vane = edge(box(turn(p + float2(.58, .025), .35), float2(.14, .031)), .011);
    float4 c = pigment(float3(.75, .68, .51), edge(shaft, .018));
    c = over(c, pigment(mix(float3(.29,.32,.31), float3(.97,.94,.78), gate(-.035,.035,p.y)), metal));
    c = over(c, pigment(float3(.51,.43,.30), vane));
    float wake = falloff(p.y, .046) * fade(.43, 1.37, -p.x) * fade(-.18, .30, p.x);
    return glow(c, wake * .37 * decay, float3(.95,.85,.64), float3(.59,.55,.42));
  }
  if (flavor > 7.5 && flavor < 8.5) {
    float lens = fade(.02, .77, length(p*float2(.85,1.35)));
    float sparks = bolt(p, 2.0, .51, .027) + bolt(turn(p,.8), 4.0, .47, .018) * .55;
    return glow(pigment(color*.35, lens*.35*decay), (sparks + falloff(length(p),.20)) * lens * decay, float3(.81,.9,1), color);
  }
  if (flavor > 6.5 && flavor < 7.5) {
    float needle = edge(box(turn(p, .12), float2(.42,.061)), .02);
    float facets = .47 + .53*gate(-.034,.035,p.y - p.x*.07);
    float stragglers = flecks(-p, t+.14, 1.06, 1.25, -.38, .016) * front;
    return glow(cloud(p + float2(.57,0), t, .65, color*.57, .45*decay), (needle*facets + stragglers) * decay, color, color*.66);
  }
  if (flavor > 8.5 && flavor < 9.5) {
    float4 trailing = cloud((p + float2(.38,0))*float2(.79,1.05), t, .89, float3(.46,.57,.23), .99*decay);
    return over(trailing, cloud((p + float2(-.1,0))*float2(1.3,1.0), -t, .58, float3(.62,.74,.37), .91*decay));
  }
  if (flavor > 5.5 && flavor < 6.5) {
    float r = length(p * float2(.9,1.28));
    float w = falloff(r - .22 + noise(p * 10.0 + t) * .065, .072);
    float droplets = flecks(-p, t+.16, .92, 1.05, .69, .026) * front;
    return glow(pigment(float3(.29,.46,.075), fade(.15,.42,r)*decay), (w*.75 + droplets*.52)*decay, color, color*.7);
  }
  if (flavor > 9.5 && flavor < 10.5) {
    float a = atan(p.y, p.x);
    float frontWave = falloff(length(p) - .52, .045) * gate(-.18, .33, cos(a));
    float inner = falloff(length(p) - .31, .037) * gate(-.10, .60, cos(a));
    return glow(cloud(p + float2(.47,0), t, .51, color*.56, .57 * decay), (frontWave*.75 + inner*.43)*decay, color, color*.61);
  }
  if (flavor > 10.5 && flavor < 13.5 || flavor > 22.5) {
    float ribbons = falloff(p.y - .16*sin(p.x*6.5 - t*9.0), .043) + .65 * falloff(p.y + .13*sin(p.x*8.0 - t*7.0), .027);
    float ray = fade(.03, 1.12, abs(p.x+.26));
    float head = falloff(length(p), flavor < 11.5 ? .18 : .24);
    float4 halo = cloud(p + float2(.36,0), t, .62, color*.51, .54*decay);
    return glow(halo, (ribbons*ray*.75+head*1.37) * decay, color, color*.63);
  }
  float pock = smoke(p*5.0 + float2(t*7.5, -t*2.0));
  float ball = length((p + float2(pock*.19, 0)) * float2(.74,1.27));
  float flame = fade(.12, .73, ball + (.55-pock)*.44) * pock;
  float ember = flecks(-p, .27+t*.5, 1.12, 1.6, .64, .018);
  float4 ash = cloud((p+float2(.54,0))*float2(.91,1.17), t, .97, float3(.31,.18,.12), .90*decay);
  ash = glow(ash, (flame*1.42 + ember*.45)*decay, float3(1,.44,.07), float3(.99,.16,.02));
  return glow(ash, falloff(ball,.24)*decay*.89, float3(1,.90,.65), color);
}
`;

const contact = `
float4 iron(float2 p, float t, float s) {
  float r = length(p);
  float3 color = tint(s);
  float n = smoke(p*6.2 + float2(t*2.9, t*.77));
  float4 dust = cloud((p - float2(t*.27,.17))*float2(.87,1.41), t, .42 + 1.14*t, float3(.52,.42,.30), .84*fade(.17,.94,t));
  if (s > 1.5 && s < 2.5) {
    float a = atan(p.y, p.x);
    float rays = pow(.5 + .5*cos(a*7.0 + n * 4.4 + r*.7), 17.0);
    float crack = rays*gate(.14,.24,r)*fade(.65+t*.2,1.11+t*.22,r)*fade(.35,.89,t);
    float edge_ = falloff(r - (.17 + 1.22*(1.0-exp(-t*4.7))), .042+n*.047) * fade(.11,.66,t);
    float shards = 0.0;
    for (int i = 0; i < 9; i++) {
      float f = float(i);
      float angle = f*.716 + hash(f+8.0)*.61;
      float velocity = .61 + hash(f+13.0)*.67;
      float travel = velocity*(1.0-exp(-t*4.3));
      float2 q = p - float2(cos(angle)*travel, sin(angle)*travel + sq(t)*.54);
      q = turn(q, angle + t*(1.0 + f*.83));
      float w = .019+.036*hash(f+20.0);
      shards += edge(box(q,float2(w,w*.54)), .010) * fade(.44,.98,t);
    }
    dust = over(dust, pigment(float3(.10,.070,.042), crack*.78));
    dust = over(dust, pigment(float3(.65,.51,.36),shards*.83));
    return glow(dust, (edge_*.85 + crack*.21 + flecks(p,t,1.24,6.28,.95,.024)*.61 + falloff(r,.26)*exp(-t*20.0)) * strength, color, color*.54);
  }
  if (s > 2.5 && s < 3.5) {
    float stick = segment(p, float2(-.57, .055), float2(.11, .006));
    float4 lodged = over(dust, pigment(float3(.61,.48,.31), edge(stick,.018)*fade(.30,.87,t)));
    float sting = flecks(p,t,.68,2.19,.48,.012) + falloff(r,.20)*exp(-t*27.0)*1.15;
    return glow(lodged, sting*strength, float3(1,.88,.60), color*.67);
  }
  if (s > 20.5) {
    float2 q = turn(p+float2(.20,.04),-.53);
    float grabA = segment(q,float2(-.48,-.27),float2(.47,.16));
    float grabB = segment(q,float2(-.42,-.07),float2(.36,.36));
    float hook = falloff(grabA,.053) + .71*falloff(grabB,.053);
    float life = fade(.13,.43,t)*fade(.38,.91,r);
    float pieces = flecks(p,t,.86,3.46,.64,.024);
    dust = over(dust, cloud(p+float2(-t*.47,.19),t,.64+t*.46,float3(.41,.38,.25),.57*fade(.29,.88,t)));
    return glow(dust, (hook*life*.83 + pieces*.58 + falloff(r,.29)*exp(-t*17.0)*.73) * strength,
      float3(.88,.81,.62), float3(.70,.63,.43));
  }
  bool shortBlade = s > 19.5;
  float2 q = p + (shortBlade ? float2(.41,-.10) : float2(.66,.04));
  float a = atan(q.y, q.x);
  float head = (shortBlade ? -.59 : -.91) + t*(shortBlade ? 5.32 : 7.26);
  float w = shortBlade ? .054 : .069;
  float cut = falloff(length(q) - (shortBlade ? .71 : .93) + .022*n, w);
  float trace = gate(-1.56,-.21,a-head)*fade(.13,.62,a-head)*fade(.14,.42,t);
  float sweep = trace * cut * (.50+.50*gate(.18,.74,n));
  float rim = trace * falloff(length(q)-(shortBlade ? .67 : .88), .031);
  float metal = flecks(p,t, shortBlade ? 1.03 : 1.44, shortBlade ? 3.5 : 2.42, .59, .023);
  float strike = falloff(r,.31)*exp(-t*17.0)*(shortBlade ? 1.08 : 1.46);
  return glow(dust, (sweep*1.76 + rim*.57 + strike + metal*.84) * strength,
    shortBlade ? float3(1,.86,.62) : float3(1,.95,.81), color*.83);
}

float4 combustion(float2 p, float t) {
  bool sphere = flavor > 4.5 && flavor < 5.5;
  bool breath = flavor > 21.5;
  float2 q = sphere ? p : (p + float2(t * .39, .11*t)) * float2(breath ? .77 : .82, breath ? 1.12 : 1.48);
  float r = length(q);
  float r0 = .17 + (sphere ? 1.22 : 1.02) * (1.0-exp(-t*(sphere ? 5.35 : 7.10)));
  float n = smoke(p*5.5 + float2(-t*.87, t*3.0));
  float tongues = falloff(r - r0 + (n-.52)*.59, .18 + n*.17);
  float flames = tongues*gate(.26,.78,n)*fade(.16,.71,t)*(sphere ? 1.0 : .37+.63*gate(-.54,.54,p.x));
  float inner = falloff(r,.33 + t*.49)*exp(-t*5.0);
  float glare = falloff(r,.25)*exp(-t*23.0);
  float4 plume = cloud((p+float2(-t*.29,t*.41))*float2(.86, 1.00), t, .82+t*.65, float3(.35,.26,.22), .91*fade(.40,.99,t));
  float chips = flecks(p,t,sphere ? 1.43 : 1.64,sphere ? 6.28 : 3.1,-.52,.023);
  if (sphere) {
    float pressure = falloff(r-r0*1.22,.048)*gate(.17,.34,t)*fade(.34,.66,t);
    plume = glow(plume, pressure*.58, float3(.96,.63,.31), float3(.63,.25,.08));
  }
  if (breath) {
    float wake = falloff(p.y - sin(p.x*5.6-t*10.0)*.17,.17)*gate(-.64,-.02,p.x)*fade(.60,1.37,p.x);
    flames += wake*gate(.06,.31,t)*fade(.67,.99,t)*n;
  }
  plume = glow(plume, (flames*1.5+chips*.58)*strength, sphere ? float3(1,.30,.04) : float3(1,.47,.09), float3(.94,.12,.016));
  return glow(plume, (inner*.95 + glare*1.8)*strength, float3(1,.84,.51), float3(1,.30,.057));
}

float4 cryo(float2 p, float t) {
  float2 d = p;
  float crystal = 0.0;
  for (int i = 0; i < 7; i++) {
    float f = float(i);
    float a = f*.8976 + hash(f+5.0)*.31;
    d = turn(p, a);
    float l = (.54+hash(f+2.0)*.68)*gate(0.0,.16+hash(f)*.09,t);
    float taper = .126*sat((l-d.x)/max(l,.01));
    float core = edge(max(abs(d.y)-taper, max(.06-d.x,d.x-l)), .028);
    float split = segment(d,float2(l*.45,0),float2(l*.78,taper*2.7));
    crystal += (core*(.41+.59*gate(-.02,.017,d.y))+.42*edge(split,.024))*fade(.48,.97,t);
  }
  float4 vapor = cloud(p,t, .68 + .69*t, float3(.51,.70,.78), .78*fade(.19,.93,t));
  float bits = flecks(p,t,1.20,6.28,.60,.017);
  return glow(vapor, (crystal*.86+bits*.58+falloff(length(p),.24)*exp(-t*17.0))*strength, float3(.77,.96,1), float3(.31,.62,.96));
}

float4 electric(float2 p, float t) {
  float r = length(p);
  float branches = 0.0;
  for (int i = 0; i < 6; i++) {
    float f = float(i);
    float2 q = turn(p, f*1.04+hash(f+7.0)*.57);
    float fork = bolt(q+float2(.17,.14), f+1.0, .59, .019);
    branches += (bolt(q,f,.30,.026) + fork*gate(.29,.60,q.x)*.67)
      * gate(-.06,.19,q.x)*fade(.64,.96+hash(f)*.35,q.x);
  }
  float pulse = (.68+.32*sin(floor(t*32.0)*7.2))*fade(.06,.64,t);
  float4 glow_ = pigment(float3(.21,.33,.78), falloff(r,.84)*pulse*.47);
  return glow(glow_, (branches*pulse + falloff(r,.26)*exp(-t*19.0)*1.25)*strength, float3(.79,.91,1), float3(.32,.52,1));
}

float4 spill(float2 p, float t, bool toxic) {
  if (toxic) {
    float4 base = cloud(p*float2(.72,1.25) + float2(-t*.38,t*.14), t, .67 + 1.19*t, float3(.37,.45,.19), .97*fade(.44,.99,t));
    float4 front = cloud(p + float2(.19,t*.49), t*.65, .61+.82*t, float3(.58,.64,.32), .76*fade(.35,.98,t));
    float spores = flecks(p,t,.80,6.28,-.45,.012)*fade(.42,.87,t);
    return glow(over(base,front), spores*.46, float3(.71,.78,.45), float3(.45,.55,.23));
  }
  float n = smoke(p*7.5);
  float r = length(p * float2(.79,1.23) - float2(.19, .08));
  float pool = fade(.34, .76, r + (.56-n)*.73 + .24*sq(t)) * gate(0.0,.17,t)*fade(.62,1.0,t);
  float rim = falloff(r-.57 + (.56-n)*.73,.063)*fade(.51,.95,t) * gate(0.0,.13,t);
  float spits = flecks(p,t,1.35,4.97,.66,.036);
  float4 wet = pigment(mix(float3(.15,.25,.036),float3(.56,.66,.17), n), pool*.83);
  wet = over(wet, cloud(p - float2(.08,-t*.54),t,.66,float3(.46,.54,.31),.53*t*fade(.77,1.0,t)));
  return glow(wet, (spits*.90+rim*.75+falloff(r,.22)*exp(-t*19.0))*strength, float3(.85,.95,.47), float3(.49,.74,.19));
}

float4 concussion(float2 p, float t, bool wind) {
  float r = length(p*float2(.76,1.18));
  float a = atan(p.y,p.x);
  float jag = noise(p*5.0 + t*2.0);
  float v = 1.0-exp(-t*5.0);
  float wave1 = falloff(r-.20-v*1.41,.046+jag*.028);
  float wave2 = falloff(r-.08-v*1.08,.049);
  float sweep = gate(-.50,.65,cos(a));
  float4 plumes = cloud(p+float2(-t*.39,.25),t,.53+1.33*t,float3(.48,.47,.38),.69*fade(.32,.9,t));
  float debris = flecks(p,t,.94,4.2,.48,.02);
  float hit = wind ? .14 : falloff(r,.27)*exp(-t*20.0)*.83;
  return glow(plumes, ((wave1+.46*wave2) * sweep * fade(.17,.77,t) + debris*.52 + hit)*strength,
    float3(.80,.88,.86), float3(.47,.56,.58));
}

float4 glyph(float2 p, float t, float s) {
  float a = atan(p.y,p.x);
  float r = length(p);
  float3 color = tint(s);
  float ends = fade(.63,.995,t);
  if (s > 13.5 && s < 14.5) {
    float rim = falloff(r-(.74+.12*exp(-t*14.0)),.024);
    float arcs = gate(.29,.48,abs(sin(a*2.0+.78)));
    float notches = pow(abs(cos(a*2.0)),130.0) * gate(.71,.75,r)*fade(.87,1.03,r);
    return glow(pigment(color*.6, falloff(r,.77)*ends*.19), (rim*arcs*.79+notches+falloff(r,.15)*exp(-t*22.0))*ends, color, color*.66);
  }
  if (s > 18.5 && s < 19.5 || s > 22.5) {
    float ring = .39 + .43 * sin(t*2.6);
    float knots = pow(.5+.5*sin(a*6.0 + t*8.0 + r*9.5),6.0);
    float edge_ = falloff(r - ring + .14*sin(a*3.0+t*6.0),.056);
    float4 fog = cloud(p,t,.87+t*.35,float3(.20,.088,.29),.92*ends);
    return glow(fog, (edge_*knots*.97 + falloff(r,.23)*exp(-t*12.0)) * ends*strength, color, color*.47);
  }
  if (s > 12.5 && s < 13.5) {
    float2 q = p*float2(.83,1.26);
    float w = .20 + .68*gate(0.0,.72,t);
    float lines = falloff(q.x + .22*cos(q.y*6.0 + t*14.0) - w,.043);
    lines += .52*falloff(q.x + .19*cos(q.y*6.0 + t*14.0) - w*.56,.04);
    float4 air = cloud(q-float2(.23,0),t,.76,float3(.28,.275,.42), .72*ends);
    return glow(air, lines*fade(.30,.87,abs(q.y))*ends*.89, color, color*.51);
  }
  if (s > 11.5 && s < 12.5) {
    float ring = .55+.47*t;
    float ribbon = falloff(r-ring-.20*sin(a*3.0 - t*7.3), .058) * (.52+.48*sin(a*2.0+t*7.0));
    float other = falloff(r-ring*.74+.16*cos(a*2.0 + t*8.8), .038);
    float4 fog = cloud(p,t,.84+t*.34,color*.29,.81*ends);
    return glow(fog, (ribbon*.88+other*.53+falloff(r,.28)*exp(-t*10.0))*ends*strength, color, color*.62);
  }
  if (s > 10.5 && s < 11.5) {
    float drawn = gate(.01,.36,p.x+.26)*fade(.61,1.27,p.x);
    float fan = falloff(p.y - p.x*.32,.043) + .72*falloff(p.y+p.x*.39,.055);
    float strobe = falloff(length(p),.23)*exp(-t*17.0)*1.4;
    float travel = flecks(p,t,1.39,2.46,.29,.021);
    return glow(cloud(p,t,.83,color*.41,.49*ends), (fan*drawn*fade(.22,.59,t)*.83+strobe+travel*.63)*strength,
      float3(1,.957,.79), color*.83);
  }
  if (s > 15.5 && s < 16.5) {
    float falling = length((p - float2(0,-.74 + .81*t))*float2(.91,1.4));
    float veil = falloff(falling-(.18 + .53*gate(.02,.58,t)),.038) * gate(-.18,.13,-p.y);
    float prism = pow(abs(cos(a*5.0 + t*.33)),10.0)*fade(.20,.83,r);
    return glow(cloud(p,t,.91,color*.44,.53*ends), (veil*1.08+prism*.55)*ends, float3(1,.92,.70), color*.66);
  }
  if (s > 16.5 && s < 17.5) {
    float shock = falloff(r - (.19 + 1.03*(1.0-exp(-t*5.0))),.046);
    float bits = flecks(float2(-p.y,p.x),t,1.22,3.31,-.38,.022);
    return glow(cloud(p,t,.91,color*.45,.48*ends), (shock*.85+bits*.77)*ends, color, color*.68);
  }
  float upward = .59 * gate(.02,.85,t);
  float2 q = (p + float2(0,upward))*float2(1.02,1.35);
  float curl = pow(.5+.5*cos(a*3.0 + r*8.0 - t*10.0),4.0);
  float crown = falloff(length(q)-(.60+.15*sin(t*3.14159)),.036);
  float fleck = flecks(float2(-p.y,p.x),t,1.15,3.54,.15,.017);
  float ray = pow(abs(cos(a*4.0+t*.85)),19.0)*fade(.23,1.16,r);
  float4 light = cloud(q,t,.85,color*.50,.58*ends);
  return glow(light, (crown*curl*1.18+fleck*.62+ray*.54+falloff(r,.36)*exp(-t*10.0)*.83)*ends*strength,
    mix(color,float3(1,.94,.72),.52), color*.66);
}

float4 shade(float2 p) {
  float s = flavor;
  float t = progress;
  if (s < 3.5 || s > 19.5 && s < 21.5) return iron(p,t,s);
  if (s < 5.5 || s > 21.5 && s < 22.5) return combustion(p,t);
  if (s < 6.5) return spill(p,t,false);
  if (s < 7.5) return cryo(p,t);
  if (s < 8.5) return electric(p,t);
  if (s < 9.5) return spill(p,t,true);
  if (s < 10.5 || s > 17.5 && s < 18.5) return concussion(p,t,s > 17.5);
  return glyph(p,t,s);
}
`;

const area = `
float4 shade(float2 p) {
  float r = length(p);
  float a = atan(p.y,p.x);
  float t = elapsed;
  float life = gate(.01,.20,progress)*fade(.70,.995,progress);
  float3 color = tint(flavor);
  if (flavor > 18.5 && flavor < 19.5) {
    float grow = gate(.22,.56,progress);
    float n = smoke(p*5.9+float2(t*.62,-t*.42));
    float iris = max(.24, .28 + .83*grow);
    float ribbons = 0.0;
    for (int i = 0; i < 7; i++) {
      float f = float(i);
      float2 q = turn(p, f*.8976 + hash(f)*.55);
      float x = sat(q.x / iris);
      float bend = sin(x*4.6 + t*5.1 + f*.70) * x * (.20 + hash(f+3.0)*.24);
      float w = .025 + .117*sq(1.0-x);
      float limb = edge(abs(q.y-bend), w) * gate(-.06,.13,q.x) * fade(iris*.74,iris,q.x);
      ribbons += limb * (.44+.56*hash(f+5.0));
    }
    float4 base = cloud(p,t,iris*1.21,float3(.245,.09,.33),.94*life);
    base = over(base,pigment(float3(.09,.04,.12),ribbons * grow * life));
    float veins = ribbons * n*.71*grow + falloff(r-iris*.71,.09)*n*.42;
    return glow(base, veins*life, color, float3(.41,.16,.57));
  }
  if (flavor > 17.5) {
    float wave = falloff(r-(.32+.75*progress),.08)*(.54+.46*cos(a*5.0+2.12*t));
    return glow(cloud(p*float2(.88,1.07),t,.74+t*.20,color*.43,.78*life), wave*life*.83, color, color*.74);
  }
  float inward = falloff(r - (1.02 - .52*progress), .051);
  float arc = pow(.5+.5*sin(a*4.0+t*4.1+r*6.2),5.0);
  float bead = flecks(turn(p,t*.6), t*.46+.17, .81, 6.28, -.34, .018);
  float4 base = cloud(p,t,.87,color*.46,.55*life);
  return glow(base,(inward*arc*.88+bead*.60)*life, color, color*.66);
}
`;

const beam = `
float4 shade(float2 p) {
  float x = p.x * .5 + .5;
  float t = elapsed;
  float3 color = tint(flavor);
  float front = gate(-.05, .08, progress - x);
  float endFade = gate(-.03,.08,x) * fade(.92,1.04,x);
  if (flavor > 21.5 && flavor < 22.5) {
    float w = .14 + .61 * sat(x);
    float n = smoke(float2(x*12.0 - t*7.2,p.y*5.5 - t*2.7));
    float flame = fade(w*.34,w,abs(p.y)+(n-.52)*.42) * gate(.22,.80,n);
    float core = falloff(p.y,w*.29) * (.54 + .46*cos(x*20.0 - t*17.0));
    float4 smoke_ = pigment(float3(.36,.20,.12), flame*front*.68*endFade);
    return glow(smoke_, (flame*1.40+core*.79) * front * endFade, float3(1,.67,.22), float3(.94,.22,.027));
  }
  if (flavor > 7.5 && flavor < 8.5) {
    float q = bolt(p*float2(2.45,1.0),2.0,.65,.033);
    float branch = bolt(p*float2(2.2,1.0)+float2(.12,-.23),5.1,.65,.019);
    return glow(pigment(color*.38,falloff(p.y,.32)*front*.41), (q*1.6+branch*.73)*front*endFade, float3(.83,.94,1), color);
  }
  float curl = sin(x*22.0 - t*15.0)*(.10+.33*sin(x*3.14159));
  float silk = falloff(p.y - curl,.059) + .62*falloff(p.y+curl,.032);
  float fog = falloff(p.y,.41)*smoke(float2(x*12.0 - t*3.0,p.y*6.0));
  float4 veil = pigment(color*.39, fog*front*.76*endFade);
  return glow(veil,(silk*.82+fog*.43)*front*endFade,color,color*.62);
}
`;

const footer = `
half4 main(float2 coord) {
  float2 q = coord - extent * .5;
  float2 p = float2(dot(q, axis), dot(q, float2(-axis.y,axis.x))) / max(scale,1.0);
  float2 safe = abs(q)/max(extent*.5,float2(1));
  float feather = fade(.90,1.0,max(safe.x,safe.y));
  return half4(shade(p)*feather);
}
`;

const beamFooter = `
half4 main(float2 coord) {
  float2 q = coord - extent * .5;
  float u = dot(q,axis) / max(strength,1.0);
  float v = dot(q,float2(-axis.y,axis.x)) / max(scale,1.0);
  return half4(shade(float2(u,v)) * fade(1.03,1.08,abs(u)) * opacity);
}
`;

export const SHADERS = Object.freeze({
  source: common + source + footer,
  projectile: common + projectile + footer,
  contact: common + contact + footer,
  area: common + area + footer,
  beam: common + beam + beamFooter,
});

export const CAMERA = `
uniform shader scene;
uniform float2 size;
uniform float3x3 view;
uniform float elapsed;
uniform float offset;
uniform float flash;
uniform float2 axis;

half4 main(float2 coord) {
  float2 uv = (float3(coord, 1.0) * view).xy;
  float decay = exp(-elapsed * 17.0);
  float2 perp = float2(-axis.y, axis.x);
  float2 shift = (axis * cos(elapsed * 63.0) + perp * sin(elapsed * 93.0) * .30)
    * offset * decay * smoothstep(0.0, .012, elapsed);
  half4 c = scene.eval(clamp(uv + shift, float2(0), size - 1.0));
  float edge_ = length(uv / max(size,float2(1.0)) - .5);
  float luma = dot(float3(c.rgb), float3(.2126,.7152,.0722));
  float3 rgb = mix(float3(c.rgb), float3(luma), flash * decay * .51);
  rgb *= 1.0 - smoothstep(.23, .73, edge_) * decay * (.04 + flash * .10);
  return half4(half3(rgb), c.a);
}`;
