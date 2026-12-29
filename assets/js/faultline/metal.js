// A single perspective pass for the opaque enamel, brass and blade edges,
// then depth-tested emission volumes. All surfaces use the same camera.
export const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec3 pos;
layout(location=1) in vec3 normal;
layout(location=2) in float slot;
layout(location=3) in vec4 center;
layout(location=4) in vec4 size;
layout(location=5) in vec4 rotation;
layout(location=6) in vec4 pigment;
layout(location=7) in vec4 rim;
uniform vec2 view;
uniform float push;
out vec3 world, N, local;
flat out vec3 observer;
flat out int shape;
out float cavity;
flat out vec3 base, edge;
flat out float mat, opacity, time;

vec3 rotate(vec3 v) {
  return v + 2.0*cross(rotation.xyz, cross(rotation.xyz, v) + rotation.w*v);
}
void main() {
  vec3 mirror = vec3(size.w,1.,1.);
  local = pos/8192.;
  shape = int(rim.w);
  time = pigment.w;
  if (shape==1) {
    // Branches fork and reconnect along a bolt, with fixed contact points.
    float t = floor(time*27.)*.863;
    vec2 off = sin(local.x*83.+vec2(3.7,8.9)*t);
    local.yz += (.019*off+.017*cos(local.x*21.4+vec2(t*7.8,t)))*max(0.,1.-abs(local.x)*2.);
  }
  if (shape==2) {
    local.xz += sin(vec2(11.,7.)*local.y-time*17.)*(local.y+.7)*.068;
  }
  // Move the eye into the ellipsoid's own space for the volume integral.
  vec3 e = (vec3(0.,0.,5.-push)-center.xyz)*mirror;
  observer = (e+2.*cross(rotation.xyz,cross(rotation.xyz,e)-rotation.w*e)) / size.xyz;
  world = center.xyz + mirror*rotate(local * size.xyz);
  N = normalize(mirror*rotate(normal/size.xyz));
  mat = mod(slot,16.);
  cavity = floor(slot / 16.) / 15.;
  base = pigment.rgb;
  edge = rim.rgb;
  opacity = center.w;
  // Perspective projection, near .1 and far 20. The contact advances the
  // lens through the particles while the painted backplate stays still.
  float d = 5. - world.z - push;
  gl_Position = vec4(10.*world.xy / view, 1.01005*d - .201005, d);
}`;

export const surface = `#version 300 es
precision highp float;
in vec3 world, N, local;
flat in vec3 observer;
flat in int shape;
in float cavity;
flat in vec3 base, edge;
flat in float mat, opacity, time;
uniform vec3 lamp;
uniform highp sampler3D field;
uniform float pulse;
out vec4 colour;

// Integrate light and density through a moving ellipsoid. For each ray only
// march inside the sphere and skip its far surface. Number of steps is fixed.
vec4 plasma() {
  vec3 rd = normalize(local-observer);
  float dist = -dot(local,rd);
  if (dist <= 0.) discard;
  vec3 stepRay = rd*dist*.2;
  vec3 p = local + .5*stepRay;
  float depth = 0.;
  float hot = 0.;
  for(int i=0; i<10; ++i) {
    vec3 q = .127*p - vec3(.026,.116,.033)*time;
    float turbulence = textureLod(field,q,0.).r*.63 +
      textureLod(field,q*2.94+vec3(.271,.43,.66)*time,0.).r*.37;
    float fuel = .87-dot(p,p)+1.48*(turbulence-.56);
    float density = smoothstep(.01,.65,fuel);
    hot += density*max(0.,fuel-.16);
    depth += density;
    p += stepRay;
  }
  float core = smoothstep(.28,.9,hot/(depth+.03));
  float alpha = (1.-exp(-depth*dist*.28))*opacity;
  vec3 flame = mix(base*.55,mix(base,edge,core)*1.25,smoothstep(0.,4.6,depth));
  return vec4(mix(flame,vec3(1.),core*core*.67)*alpha,alpha);
}

void main() {
  if (shape==9) {
    colour = plasma();
    return;
  }
  vec3 eye = normalize(vec3(0.,0.,5.)-world);
  vec3 n = normalize(N);
  if (dot(n,eye)<0.) {
    if (shape > 0 && shape != 8) discard;
    n = -n;
  }
  vec3 ref = reflect(-eye,n);
  float glancing = pow(max(0.,1.-abs(dot(n,eye))),3.);
  float band = smoothstep(-.12,.04,ref.y) * (1.-smoothstep(.11,.52,ref.y));
  float sun = pow(max(0.,dot(ref,normalize(vec3(-.45,.43,.78)))),44.);
  float line = pow(max(0.,dot(ref,normalize(vec3(.6,.35,.35)))),13.);
  float light = max(0.,dot(n,normalize(vec3(-.48,.77,.59))));
  float back = max(0.,dot(n,normalize(vec3(.66,-.2,-.68))));
  float shine = .28*band + 1.02*sun + .66*line;
  float under = .184 + .55*light + .172*back;
  // Object-space, directional grain stays fixed on the rotating metal.
  float grain = texture(field,local*vec3(.98,3.8,1.6)).r;
  float scratch = texture(field,local*vec3(.21,6.1,.63)).r;
  under *= .853 + .184*grain + .071*scratch;
  shine *= .61+grain*.47;
  float occlusion = .83 + .17*smoothstep(-.6,.38,world.y);
  vec3 cold = vec3(.56,.74,1.);
  vec3 rgb;
  float alpha = opacity;
  int id = int(mat+.5);
  float flow = sin(12.*local.y + 4.*local.x - time*17.);
  if (id==4 || id==5) {
    float emission = id==5 ? .52 : .032;
    alpha *= id==5 ? .85 : .82;
    if (shape==1) {
      emission = id==5 ? .12 : .27;
      alpha *= .74+.14*flow;
    } else if (shape==2 || shape==4) {
      // The edge stays hot as the body of the trail cools and unravels.
      float d = shape==4 ? length(local.xy) : .8-.31*local.y;
      float burn = texture(field,local*.32 + vec3(0.,-.47*time,.13)).r;
      float streak = sin((d+.019*burn)*126. + 3.*flow);
      float coat = smoothstep(.71,.999,d-.119*(burn-.48));
      alpha *= .36+.52*coat+.09*streak+.2*(burn-.45);
      rgb = mix(base*.69,base,coat);
      emission = id==5 ? .63 : max(0.,.089*coat+.086*streak);
    } else if (shape==5) {
      emission = .39;
      alpha *= smoothstep(-1.,.26,local.y);
    } else if (shape==7) {
      emission = .58*pow(max(0.,dot(n,eye)),4.);
      alpha *= .81;
    }
    if (shape!=2 && shape!=4) rgb = base;
    rgb = mix(rgb,vec3(1.),emission+.13*glancing) * (.99+.055*flow);
    rgb += edge*.077*glancing;
  } else if (id==6) {
    // Inside and outside faces of the refracting spherical volume.
    float fresnel = pow(max(0.,1.-abs(dot(eye,n))),1.7);
    float filament = smoothstep(.71,1.,sin(n.y*21.+n.x*8.-time*11.));
    rgb = base*(.53+fresnel*.68)+edge*.25*filament + vec3(.34*sun);
    alpha *= .026 + .73*fresnel + .054*filament;
  } else {
    if (id==0) rgb = vec3(.092,.117,.178)*under + cold*shine*.32;
    if (id==1) rgb = vec3(.72,.798,.92)*under + cold*shine*.86 + edge*.048*band;
    if (id==2) rgb = vec3(1.,.513,.097)*under + vec3(1.,.792,.46)*shine;
    if (id==3) rgb = base*(.243 + .652*light) + cold*shine*.47;
    if (id==7) rgb = vec3(.269,.091,.059)*under + cold*shine*.09;
    if (id==8) rgb = edge;
    rgb *= occlusion;
    vec3 toLight = lamp - world;
    float key = max(0.,dot(n,normalize(toLight)))/(.27+dot(toLight,toLight));
    vec3 spark = mix(base,edge,.32);
    rgb += glancing*(base*.33 + edge*.52) + (.06 + pulse*.078)*spark*key;
    rgb += shine*shine*.28*vec3(1.,.86,.69);
    rgb += (.11*line+.23*glancing)*cold;
    rgb += back*base*.285 + .024*edge;
    rgb *= 1. - .78 * cavity;
  }
  colour = vec4(min(vec3(1.),rgb)*alpha, alpha);
}`;

export const quad = `#version 300 es
out vec2 uv;
void main(){
  uv = vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position = vec4(uv*2.-1.,0.,1.);
}`;

// Bright pass and two 9-tap Gaussian filters, using linear interpolation
// to sample neighbouring taps in pairs on a quarter-resolution target.
export const blur = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D img;
uniform vec2 stepUV;
uniform bool bright;
out vec4 colour;
void main(){
  vec3 c = texture(img,uv).rgb*.227027;
  c += (texture(img,uv-stepUV*1.384615).rgb+texture(img,uv+stepUV*1.384615).rgb)*.316216;
  c += (texture(img,uv-stepUV*3.230769).rgb+texture(img,uv+stepUV*3.230769).rgb)*.070270;
  if (bright) c *= smoothstep(.135,.71,max(max(c.r,c.g),c.b));
  colour=vec4(c,1.);
}`;

export const composite = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene;
uniform sampler2D bloom;
uniform float ambient, pulse;
uniform vec3 pigment, lamp;
uniform vec2 view;
out vec4 colour;
void main(){
  vec4 fg = texture(scene,uv);
  vec3 glow = texture(bloom,uv).rgb;
  vec3 delta = vec3((uv-.5)*view*1.12,-.6)-lamp;
  float falloff = pulse/(.9+dot(delta,delta)*4.2);
  vec3 light = glow*(.76+.13*pulse)*(1.-.81*fg.a) + pigment*(.58*falloff)*(1.-.69*fg.a);
  float a = fg.a + ambient*(1.-fg.a);
  colour = vec4(fg.rgb+light, a);
}`;
