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
  float fire = step(0.5, style) * step(style, 1.5), bolt = step(1.5, style) * step(style, 2.5);
  float ice = step(2.5, style) * step(style, 3.5), arc = step(3.5, style) * step(style, 4.5);
  float holy = step(4.5, style) * step(style, 5.5), necro = step(5.5, style) * step(style, 6.5);
  float ring = mix(e, 1.0 - e, necro) * 0.82;
  float rough = (noise(ang * 9.0 + 3.0) - 0.5) * 0.07 * t;
  float wave = exp(-sq((r - ring - rough) / (0.012 + 0.035 * fade))) * fade;
  wave += exp(-sq((r - ring * 0.62) / 0.009)) * fade * fade * 0.7;
  wave += exp(-sq((r - ring + 0.08) / 0.09)) * fade * 0.25;
  float flash = exp(-r * r * 20.0) * max(0.0, 1.0 - t * 3.2);
  float core = exp(-r * r * 110.0) * max(0.0, 1.0 - t * 1.8);
  float flare = exp(-abs(uv.y) * 55.0) * exp(-abs(uv.x) * 2.6) * max(0.0, 1.0 - t * 2.6);
  float glow = exp(-r * 4.2) * fade * fade * 0.85;
  float sparks = 0.0;
  for (int i = 0; i < 44; i++) {
    float f = float(i);
    float a = hash(f) * 6.2832, speed = 0.25 + 0.72 * hash(f + 9.0);
    float2 d = float2(cos(a), sin(a));
    float2 head = d * speed * e;
    head.y += t * t * (0.24 * (1.0 - fire - holy - arc) - 0.2 * (fire + holy));
    float len = mix(0.24, 0.1, ice) * fade;
    float2 q = uv - head;
    float h = clamp(dot(q, -d) / max(len, 0.001), 0.0, 1.0);
    float w = mix(0.008, 0.024, ice) * (1.0 - h) * (0.5 + hash(f + 4.0));
    sparks += smoothstep(w + 0.007, w * 0.3, length(q + d * len * h)) * fade;
    float twinkle = 0.5 + 0.5 * sin(t * 30.0 + f * 2.3);
    float2 ember = uv - d.yx * speed * e * 0.6 - float2(0.0, -t * 0.12);
    sparks += exp(-dot(ember, ember) * 5000.0) * twinkle * sin(t * 3.14159) * 0.7;
  }
  float extra = 0.0;
  if (bolt > 0.5) {
    for (int k = 0; k < 8; k++) {
      float f = float(k);
      float bend = (noise(r * 12.0 + f * 7.0 + floor(t * 20.0) * 3.1) - 0.5) * 0.8;
      float da = abs(mod(ang - f * 0.785 - hash(f) * 0.6 - bend + 3.1416, 6.2832) - 3.1416);
      extra += (exp(-da * r * 80.0) + exp(-da * r * 18.0) * 0.3) * step(r, 0.15 + e * 0.75) * fade;
    }
  }
  if (holy > 0.5) extra = (pow(abs(cos(ang * 6.0 + t * 1.5)), 30.0) + 0.5 * pow(abs(cos(ang * 9.0 - t)), 60.0)) * exp(-r * 2.0) * fade;
  if (arc > 0.5) extra = (exp(-sq((r - ring * 0.62) / 0.02)) + exp(-sq((r - ring * 0.4) / 0.012))) * (0.55 + 0.45 * sin(ang * 14.0 - t * 22.0)) * fade;
  if (ice > 0.5) extra = step(r, (0.2 + 0.65 * hash(floor(ang * 3.8))) * min(1.0, t * 5.0)) * pow(abs(sin(ang * 11.94)), 9.0) * fade * fade;
  if (fire > 0.5) {
    float n = noise(ang * 6.0 + t * 5.0) * 0.6 + noise(ang * 13.0 - t * 9.0) * 0.4;
    extra = smoothstep(0.06, -0.12, r - e * (0.3 + 0.35 * n)) * smoothstep(0.0, 0.5, r / max(e, 0.01)) * fade * fade;
  }
  float smoke = 0.0;
  if (fire + necro > 0.5) {
    float n = noise(ang * 4.0 + 11.0) * 0.25 + noise(r * 9.0 - t * 4.0 + ang * 2.0) * 0.3;
    smoke = smoothstep(0.27, 0.0, abs(r - e * 0.55 - n * 0.3)) * sin(t * 3.14159) * 0.55;
  }
  float shade = exp(-r * r * 5.0) * 0.4 * sin(min(1.0, t * 1.6) * 3.14159) * (1.0 - holy);
  float light = (wave + flash + core + flare + glow + sparks + extra) * power;
  float white = clamp(core * 1.4 + flash * 0.8 + flare * 0.5 + sparks * 0.35 + wave * 0.25 + extra * 0.25, 0.0, 1.0);
  float a = clamp(light, 0.0, 1.0);
  float under = max(smoke, shade) * (1.0 - a);
  float3 deep = color * color * 0.9;
  float3 lit = mix(mix(deep, color, clamp(light, 0.0, 1.0)), float3(1.0), white);
  float3 base = mix(float3(0.07, 0.04, 0.05), color * 0.3, necro);
  float edge = smoothstep(1.0, 0.86, max(abs(uv.x), abs(uv.y)) * 0.4 + r * 0.6);
  return half4(half3(lit * a + base * under), a + under) * edge;
}`;
