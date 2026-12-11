// Thin disk around a Schwarzschild black hole. Units: GM/c² = 1.
// Precompute the orbit once, independent of screen size and viewing angle.
// Column = impact parameter b, row = first crossing angle, RG/BA = inverse
// radii at the first two disk crossings, separated by pi. Bilinear filtering
// interpolates the packed components before linear decoding.
(() => {
  const N = 2048,
    H = 256,
    critical = 3 * Math.sqrt(3);
  let table;
  function orbits() {
    if (table) return table;
    table = new Uint8Array(N * H * 4);
    const step = Math.PI / (H - 1) / 2;
    for (let j = 1; j < N; j++) {
      const b = (40 * j) / (N - 1);
      let u = 0,
        v = 1 / b;
      // Velocity Verlet for u''=3u²-u. End at the horizon or infinity.
      for (let k = 0; k <= 4 * (H - 1); k++) {
        if (!(k % 2)) {
          const t = k / 2,
            z = Math.round(u * 131070);
          if (t < H) {
            const i = (t * N + j) * 4;
            table[i] = z >> 8;
            table[i + 1] = z & 255;
          }
          if (t >= H - 1) {
            const i = ((t - H + 1) * N + j) * 4 + 2;
            table[i] = z >> 8;
            table[i + 1] = z & 255;
          }
        }
        v += step * 0.5 * u * (3 * u - 1);
        u += step * v;
        if (u <= 0) break;
        if (u >= 0.5) {
          u = 0.5;
          v = 0;
        }
        v += step * 0.5 * u * (3 * u - 1);
      }
    }
    return table;
  }
  // Seamless, differentially rotating streaks of plasma. Each angular
  // frequency is an integer so the texture closes at the angle discontinuity.
  function plasma() {
    const a = new Uint8Array(512 * 512);
    for (let y = 0; y < 512; y++) {
      const r = y / 512;
      for (let x = 0; x < 512; x++) {
        const t = (x * Math.PI) / 256 + 8 * r;
        const ripple = Math.sin(3 * t + 38 * r) + 0.38 * Math.cos(8 * t - 75 * r);
        const bands =
          0.29 * Math.sin(r * 243 + ripple) +
          0.23 * Math.sin(91 * r - 2 * t + ripple) +
          0.15 * Math.sin(681 * r + 4 * t + ripple * 3) +
          0.19 * Math.sin(1310 * r - 7 * t + 2 * ripple) +
          0.12 * Math.cos(18 * t + r * 440 + ripple * 4) +
          0.09 * Math.sin(42 * t - r * 700 + 3 * ripple);
        a[y * 512 + x] = Math.min(255, Math.max(0, 128 + 135 * bands));
      }
    }
    return a;
  }
  const vertexSource = 'attribute vec2 a_position; void main(){gl_Position=vec4(a_position,0.,1.);}';
  const fragmentSource = `
    precision highp float;
    uniform vec2 u_resolution;
    uniform float u_time,u_mass,u_inclination,u_rays;
    uniform sampler2D u_path,u_gas;
    float hash(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.11369,.13787));
      q+=dot(q,q.yzx+19.19);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p) {
      vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
    }
    float gauss(float x){return exp(-x*x);}
    float stars(vec2 p,float scale,float sz){
      vec2 q=p*scale,id=floor(q);
      float a=hash(id);
      vec2 s=fract(q)-.15-.7*vec2(hash(id+32.1),hash(id-7.4));
      return step(.67,a)*(.13+.9*pow(a,24.))*gauss(length(s)/sz);
    }
    vec3 disk(float u,float ang,float projected,float blur) {
      if(u<.025||u>.167) return vec3(0);
      float r=1./u, d=log(r/6.);
      float intensity=smoothstep(6.,6.55,r)*(1.-smoothstep(18.,33.,r))*pow(6.*u,2.4);
      float speed=pow(6.*u,1.5);
      float phase=ang*.159155-.085*u_time*speed;
      // A time-periodic blend keeps shear from winding up indefinitely.
      float t=fract(u_time/14.);
      vec2 st=vec2(ang*.159155,d*.53);
      float tex=mix(texture2D(u_gas,st-vec2((t-.5)*speed,0)).r,
        texture2D(u_gas,st-vec2((fract(t+.5)-.5)*speed,0)).r,abs(2.*t-1.));
      float fine=texture2D(u_gas,vec2(phase*3.,d*.37)).r;
      float flow=mix(.17+2.55*tex*tex+.42*fine,1.,max(blur,.22));
      float doppler=clamp(1.-projected*pow(u,1.5),.55,1.55);
      float g=sqrt(1.-3.*u)/doppler;
      float heat=clamp(1.04-.58*d+(g-1.)*.72+tex*.29,0.,1.);
      vec3 flame=mix(vec3(.72,.12,.038),vec3(1.,.37,.078),smoothstep(.0,.68,heat));
      flame=mix(flame,vec3(1.,.80,.49),smoothstep(.64,1.,heat));
      return flame*intensity*flow*(.83+2.65*g*g*g);
    }
    void main(){
      vec2 uv=(gl_FragCoord.xy-u_resolution*.5)/u_resolution.x;
      float scale=min(1.,1.55*u_resolution.y/u_resolution.x);
      float unit=scale*(.009+.00028*u_mass);
      vec2 p=mat2(.9928,-.1197,.1197,.9928)*uv/unit;
      float b=max(.00001,length(p)),a=sin(u_inclination),c=cos(u_inclination);
      float pix=1./(unit*u_resolution.x);
      float edge=b-5.19615;
      vec2 sky=uv*(1.-.84*27./max(27.,b*b));
      float n=noise(sky*7.)*.6+noise(sky*20.)*.25+noise(sky*58.)*.15;
      vec3 color=vec3(.012,.024,.062)+vec3(.059,.14,.31)*n*n;
      color+=vec3(.15,.16,.34)*pow(n,3.)*gauss((sky.y-.5*sky.x+.06)*7.);
      color+=vec3(.81,.88,1.)*(stars(sky,65.,.068)*.85+stars(sky+5.,26.,.042)*1.65);
      color*=smoothstep(-pix,pix,edge);
      float phi=atan(c,-a*p.y/b);
      vec4 pair=texture2D(u_path,(vec2(min(b,40.)*2047./40.,phi*255./3.14159265)+.5)/vec2(2048,256));
      vec2 inv=vec2(dot(pair.rg,vec2(256,1)),dot(pair.ba,vec2(256,1)))/514.;
      float az=atan(p.y/c,p.x+.00001);
      vec3 front=disk(inv.x,az,-p.x*a,0.);
      vec3 back=disk(inv.y,az+3.141593,-p.x*a,.6);
      float glow=.9-.5*p.x/b;
      color+=front+back*.81;
      float bloom=gauss((edge-1.6)/2.8)*smoothstep(4.,8.,b);
      color+=vec3(.62,.27,.11)*bloom*(1.-.6*p.x/b);
      color+=vec3(.49,.19,.075)*gauss((p.y+1.15)/1.4)*gauss(p.x/14.)*smoothstep(.0,4.,b);
      color+=vec3(.5,.3,.2)*gauss((p.y+1.)/.12)*gauss(p.x/20.)*.19;
      color+=vec3(.86,.34,.102)*glow*(.21*gauss(edge/1.6)+.40*gauss(edge/.32)+2.3*gauss(edge/max(.055,pix*.80)));
      color+=vec3(.26,.41,.76)*(.10*gauss(edge/2.5)+.32*gauss(edge/.15));
      color+=vec3(1.,.39,.12)*.19*gauss(p.y/(.62+abs(p.x)*c*.8))*gauss(p.x/19.)*smoothstep(4.,7.,b);
      if(u_rays>.5){
        for(int i=0;i<3;i++){
          float q=7.+float(i)*3.;
          float y=q-.22*q*gauss((p.x+2.)/8.)+.10*p.x;
          color+=vec3(.26,.71,1.)*.8*gauss((abs(p.y)-y)/pix);
        }
      }
      color*=1.-.55*smoothstep(.35,.68,length(uv));
      gl_FragColor=vec4(pow(1.-exp(-color),vec3(.87)),1.);
    }`;
  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
    gl.deleteShader(shader);
    return null;
  }

  window.createBlackHoleShader = (canvas) => {
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
    });
    if (!gl || gl.isContextLost() || gl.getParameter(gl.MAX_TEXTURE_SIZE) < N) return null;
    const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertex || !fragment) {
      if (vertex) gl.deleteShader(vertex);
      if (fragment) gl.deleteShader(fragment);
      return null;
    }
    const program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    gl.useProgram(program);
    function texture(index, name, w, h, format, data, wrap) {
      gl.activeTexture(gl.TEXTURE0 + index);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, format, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(program, name), index);
    }
    texture(0, 'u_path', N, H, gl.RGBA, orbits(), gl.CLAMP_TO_EDGE);
    texture(1, 'u_gas', 512, 512, gl.LUMINANCE, plasma(), gl.REPEAT);
    const triangle = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, triangle);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uniforms = Object.fromEntries(
      ['resolution', 'time', 'mass', 'inclination', 'rays'].map((name) => [
        name,
        gl.getUniformLocation(program, 'u_' + name),
      ]),
    );

    return {
      resize(width, height) {
        const scale = Math.min(
          window.devicePixelRatio || 1,
          1.5,
          1440 / width,
          1440 / height,
          Math.sqrt(1200000 / (width * height)),
        );
        canvas.width = Math.max(1, Math.round(width * scale));
        canvas.height = Math.max(1, Math.round(height * scale));
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
        gl.uniform2f(uniforms.resolution, gl.drawingBufferWidth, gl.drawingBufferHeight);
      },
      draw(time, mass, inclination, showRays) {
        gl.uniform1f(uniforms.time, time);
        gl.uniform1f(uniforms.mass, mass);
        gl.uniform1f(uniforms.inclination, inclination);
        gl.uniform1f(uniforms.rays, Number(showRays));
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  };
  // Canvas 2D uses the same orbit table. Cache projection and weights so
  // animation only needs to shift rows of the gas texture, not trace rays.
  window.createDiskFallback = (canvas) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const orbit = orbits(),
      gas = plasma();
    let w,
      h,
      staticImage,
      image,
      offsets,
      base,
      speeds,
      tints,
      size = 0,
      key = '';
    function project(mass, tilt, rays) {
      const unit = Math.min(w, 1.55 * h) * (0.009 + 0.00028 * mass),
        a = Math.sin(tilt),
        c = Math.cos(tilt);
      const n = w * h;
      offsets = new Int32Array(n);
      base = new Int32Array(n);
      speeds = new Float32Array(n);
      tints = new Float32Array(n * 3);
      staticImage = ctx.createImageData(w, h);
      image = ctx.createImageData(w, h);
      const data = staticImage.data;
      size = 0;
      let seed = 87;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const dx = (x - w / 2) / unit,
            dy = (h / 2 - y) / unit;
          const X = 0.9928 * dx + 0.1197 * dy,
            Y = -0.1197 * dx + 0.9928 * dy;
          const b = Math.sqrt(X * X + Y * Y) || 0.00001,
            q = b - critical,
            ratio = X / b;
          const i = (y * w + x) * 4;
          seed = (seed * 16807) % 2147483647;
          const star = seed > 2140000000 ? 30 + (seed % 150) : 0;
          const light = q > 0 ? 1 : 0;
          const bloom = Math.exp(-q * q * 0.24) * (0.9 - 0.42 * ratio);
          const ring = Math.exp(-q * q * unit * unit) * (0.9 - 0.5 * ratio);
          const glow = Math.exp(-0.32 * (Y + 1) * (Y + 1) - (X * X) / 150);
          data[i] = 4 + (7 + star) * light + 69 * bloom + 250 * ring + 50 * glow;
          data[i + 1] = 6 + (16 + star) * light + 35 * bloom + 184 * ring + 19 * glow;
          data[i + 2] = 13 + (34 + star) * light + 25 * bloom + 140 * ring + 5 * glow;
          data[i + 3] = 255;
          const phi = Math.atan2(c, (-a * Y) / b);
          const index =
            (Math.round((phi * (H - 1)) / Math.PI) * N + Math.min(N - 1, Math.round((b / 40) * (N - 1)))) *
            4;
          const u = (orbit[index] * 256 + orbit[index + 1]) / 131070;
          const v = (orbit[index + 2] * 256 + orbit[index + 3]) / 131070;
          const arc = v <= 1 / 6 && v > 1 / 33 ? Math.pow(v * 6, 2.4) * Math.min(1, (1 / v - 6) * 2) : 0;
          data[i] += arc * 305;
          data[i + 1] += arc * 155;
          data[i + 2] += arc * 70;
          if (u > 1 / 33 && u < 1 / 6) {
            const d = Math.log(1 / (6 * u)),
              t = Math.min(1, (1 / u - 6) * 2);
            const boost = Math.sqrt(1 - 3 * u) / Math.max(0.55, 1 + X * a * u ** 1.5);
            const power =
              Math.exp(-2.2 * d) * t * (0.9 + 2.6 * boost ** 3) * Math.min(1, (33 - 1 / u) / 10);
            offsets[size] = i;
            base[size] =
              Math.floor(d * 270) * 512 + (Math.floor((Math.atan2(Y / c, X) * 256) / Math.PI) & 511);
            speeds[size] = 42 * Math.pow(u * 6, 1.5);
            tints[size * 3] = power;
            tints[size * 3 + 1] = power * Math.max(0.24, 0.76 - 0.45 * d);
            tints[size * 3 + 2] = power * Math.max(0.075, 0.42 - 0.37 * d);
            size++;
          }
        }
    }
    function draw(time, mass, tilt, rays) {
      const state = [w, h, mass, tilt].join(',');
      if (key !== state) {
        project(mass, tilt, rays);
        key = state;
      }
      const bytes = image.data;
      bytes.set(staticImage.data);
      for (let j = 0; j < size; j++) {
        const tex = gas[(base[j] & ~511) + ((base[j] - Math.floor(time * speeds[j])) & 511)];
        const power = 58 + tex * 0.92;
        for (let k = 0; k < 3; k++) {
          const v = power * tints[j * 3 + k];
          bytes[offsets[j] + k] += (285 * v) / (220 + v);
        }
      }
      ctx.putImageData(image, 0, 0);
      if (rays) {
        ctx.strokeStyle = '#84ddffbd';
        ctx.lineWidth = 1;
        const unit = Math.min(w, 1.55 * h) * (0.009 + 0.00028 * mass);
        for (const sign of [-1, 1])
          for (const offset of [7, 10, 13]) {
            const y = h / 2 + sign * unit * offset;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.bezierCurveTo(w * 0.37, y, w * 0.41, h / 2 + sign * offset * unit * 0.44, w, y);
            ctx.stroke();
          }
      }
    }
    return {
      draw,
      resize(width, height) {
        const scale = Math.min(1.3, 680 / width, 720 / height);
        w = canvas.width = Math.max(1, Math.round(width * scale));
        h = canvas.height = Math.max(1, Math.round(height * scale));
        key = '';
      },
    };
  };
})();
