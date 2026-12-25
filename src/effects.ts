import * as T from "three";
// Billboard particles keep wisps soft at close range. Solid rubble has its own depth pass.
export function plume() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
 varying vec2 point;
 varying vec3 tint;
 void main(){
 vec4 center=modelViewMatrix*instanceMatrix[3];
 vec2 shift=position.xy*length(instanceMatrix[0].xyz);
 center.xy+=shift;
 gl_Position=projectionMatrix*center;
 point=uv*2.-1.;
 tint=instanceColor;
 }`,
    fragmentShader: `
 varying vec2 point;
 varying vec3 tint;
 void main(){
 float r=length(point);
 float variation=sin(point.x*8.+point.y*3.)*sin(point.y*11.-point.x*4.);
 float mask=1.-smoothstep(.18,1.,r+.095*variation);
 vec3 col=tint;
 if(tint.r>.9&&tint.b<.25)col+=vec3(.8,.18,.013)*mask*mask;
 gl_FragColor=vec4(col,mask*.86);
 #include <colorspace_fragment>
 }`,
  });
  const mesh = new T.InstancedMesh(
    new T.PlaneGeometry(3.6, 3.6),
    material,
    650,
  );
  mesh.setColorAt(0, new T.Color());
  mesh.frustumCulled = false;
  return mesh;
}
