// Один GPU-шейдер рисует вспышку, ударную волну и частицы; стиль задаёт школу урона.
export const STYLES = { steel: [0, 1, .78, .45], fire: [1, 1, .42, .08], lightning: [2, .5, .72, 1], ice: [3, .6, .92, 1],
  arcane: [4, .72, .35, 1], holy: [5, 1, .82, .35], necro: [6, .5, .15, .75], nature: [7, .4, .9, .25] };
export const SKSL = `
uniform float t; uniform float half_; uniform float style; uniform float power; uniform float3 color;
float hash(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
float sq(float x) { return x * x; }
float noise(float x) { float i = floor(x); return mix(hash(i), hash(i + 1.0), fract(x)); }
half4 main(float2 p) {
  float2 uv = (p - half_) / half_;
  float r = length(uv), ang = atan(uv.y, uv.x), e = 1.0 - pow(1.0 - t, 3.0), fade = 1.0 - t;
  float necro = step(5.5, style) * step(style, 6.5);
  float ring = mix(e, 1.0 - e, necro) * 0.82;
  float wave = exp(-sq((r - ring) / (0.012 + 0.03 * fade))) * fade;
  float flash = exp(-r * r * 22.0) * max(0.0, 1.0 - t * 3.5);
  float glow = exp(-r * 5.0) * fade * fade * 0.8;
  float sparks = 0.0;
  for (int i = 0; i < 36; i++) {
    float f = float(i);
    float a = hash(f) * 6.2832, speed = 0.3 + 0.65 * hash(f + 9.0);
    float2 d = float2(cos(a), sin(a));
    float2 head = d * speed * e;
    if (style < 0.5 || style > 2.5 && style < 3.5 || style > 6.5) head.y += t * t * 0.22;
    float len = (style > 2.5 && style < 3.5 ? 0.09 : 0.2) * fade;
    float2 q = uv - head;
    float h = clamp(dot(q, -d) / max(len, 0.001), 0.0, 1.0);
    float w = (style > 2.5 && style < 3.5 ? 0.022 : 0.007) * (1.0 - h) * (0.5 + hash(f + 4.0));
    sparks += smoothstep(w + 0.006, w * 0.3, length(q + d * len * h)) * fade;
  }
  float extra = 0.0;
  if (style > 1.5 && style < 2.5) {
    for (int k = 0; k < 7; k++) {
      float f = float(k);
      float base = f * 0.8976 + hash(f) * 0.6;
      float bend = (noise(r * 11.0 + f * 7.0 + floor(t * 18.0) * 3.1) - 0.5) * 0.7;
      float da = abs(mod(ang - base - bend + 3.1416, 6.2832) - 3.1416);
      extra += exp(-da * r * 70.0) * step(r, 0.15 + e * 0.75) * fade;
    }
  }
  if (style > 4.5 && style < 5.5) extra = pow(abs(cos(ang * 6.0 + t * 1.5)), 30.0) * exp(-r * 2.2) * fade;
  if (style > 3.5 && style < 4.5) extra = exp(-sq((r - ring * 0.6) / 0.015)) * (0.6 + 0.4 * sin(ang * 12.0 - t * 20.0)) * fade;
  float smoke = 0.0;
  if (style > 0.5 && style < 1.5 || necro > 0.5) {
    float n = noise(ang * 4.0 + 11.0) * 0.25 + noise(r * 9.0 - t * 4.0 + ang * 2.0) * 0.3;
    smoke = smoothstep(0.25, 0.0, abs(r - e * 0.5 - n * 0.3)) * sin(t * 3.14159) * 0.55;
  }
  float light = (wave + flash + glow + sparks + extra) * power;
  float3 base = mix(float3(0.08, 0.05, 0.08), color, necro * 0.3);
  float white = clamp(flash + sparks * 0.5 + wave * 0.35 + extra * 0.4, 0.0, 1.0);
  float a = clamp(light, 0.0, 1.0);
  float sa = smoke * (1.0 - a);
  float edge = smoothstep(1.0, 0.85, r);
  return half4(half3(mix(color, float3(1.0), white) * a + base * sa), a + sa) * edge;
}`;
