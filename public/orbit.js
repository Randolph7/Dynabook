// Length unit = launch radius. GM = 1, so circular speed = 1 and period = 2π.
// Screen coordinates point down. The mountain marks an idealized launch tower.
export const surface = .77;
export const penUnit = 202;
export const origin = [400,196];
export function velocity(points) {
  // A drawn arrowhead often returns towards the tail. Use the furthest point.
  const [x,y] = points[0];
  let dx=0, dy=0, length=0;
  for (const [a,b] of points) {
    const d = Math.hypot(a-x,b-y);
    if (d>length) { dx=a-x; dy=b-y; length=d; }
  }
  if (length<16) return null;
  const level = Math.abs(dy)<.065*length;
  let speed = Math.min(2,length/penUnit);
  if (level && Math.abs(speed-1)<.04) speed=1;
  return level ? [Math.sign(dx)*speed,0] : [dx*speed/length,dy*speed/length];
}

// Velocity Verlet with fixed time steps. Rendering speed never affects the orbit.
export function fly([vx,vy], gravity=true) {
  const path=[[0,-1]];
  const speed=Math.hypot(vx,vy);
  const energy=speed*speed/2-1;
  const period=energy<0 ? 2*Math.PI/Math.pow(-2*energy,1.5) : Infinity;
  const eccentricity=Math.sqrt(Math.max(0,1+2*energy*vx*vx));
  const periapsis=vx*vx/(1+eccentricity);
  const step=.004;
  let x=0,y=-1,r=1;
  for (let i=1;i<=20000;i++) {
    const dt=Math.min(step,gravity ? period-(i-1)*step : step);
    const kick=gravity ? dt/(2*r*r*r) : 0;
    vx-=kick*x; vy-=kick*y;
    x+=dt*vx; y+=dt*vy;
    r=Math.hypot(x,y);
    const next=gravity ? dt/(2*r*r*r) : 0;
    vx-=next*x; vy-=next*y;
    if (r<=surface) {
      path.push([x*surface/r,y*surface/r]);
      return {path,kind:"hit"};
    }
    path.push([x,y]);
    if (gravity && i*step>=period-1e-10) {
      return {path,kind:eccentricity<.001 ? "circle" : "ellipse"};
    }
    if (r>4.6) break;
  }
  const kind = !gravity ? "straight" : energy>=0 ? "escape" : periapsis<=surface ? "return" : "wide";
  return {path,kind};
}
