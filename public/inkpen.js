// Serialized into the isolated worker. No access to the host DOM or storage.
export function inkPen(ctx,s={},event={}){
  const marks=[];
  const segments=[],circles=[],labels=[],arrows=[];
  let total=0;
  const add=(weight,draw)=>{
    if(marks.length>=2500)throw Error("Too many marks. Simplify your illustration.");
    marks.push({weight,draw});
    total+=weight;
  };
  function poly(points,w=3,dashed=false){
    let length=0;
    const path=[];
    for(let i=0;i<points.length;i++){
      const [x,y]=points[i];
      if(!Number.isFinite(x+y))throw Error("Expected [x,y] points");
      if(i===0){path.push([x,y,0]);continue}
      const [a,b]=points[i-1],dx=x-a,dy=y-b;
      const d=Math.hypot(dx,dy),steps=Math.min(180,Math.max(1,Math.ceil(d/9)));
      for(let j=1;j<=steps;j++){
        const f=j/steps;
        const wobble=(Math.sin(i*5+j*.51)+.48*Math.sin(j*.91))*Math.sin(f*Math.PI)*.85;
        length+=d/steps;
        path.push([a+dx*f-wobble*dy/(d||1),b+dy*f+wobble*dx/(d||1),length]);
      }
    }
    if(!length)return;
    add(Math.min(700,length)+26,f=>{
      ctx.beginPath();ctx.lineWidth=Math.min(10,Math.max(1.8,w));
      ctx.setLineDash(dashed?[9,8]:[]);
      ctx.moveTo(path[0][0],path[0][1]);
      for(let i=1;i<path.length;i++){
        const [x,y,l]=path[i];
        if(l>f*length){
          const [a,b,k]=path[i-1],p=(f*length-k)/(l-k||1);
          ctx.lineTo(a+(x-a)*p,b+(y-b)*p);break;
        }
        ctx.lineTo(x,y);
      }
      ctx.stroke();
    });
  }
  function line(x,y,u,v,w=3,dash=false){
    segments.push({x,y,u,v,w});
    poly([[x,y],[u,v]],w,dash);
  }
  function arc(x,y,r,a,b,w=3){
    const n=Math.max(10,Math.min(240,Math.ceil(Math.abs(b-a)*r/5)));
    const pts=[];
    for(let i=0;i<=n;i++){
      const t=a+(b-a)*i/n,R=r+Math.min(.85,r/45)*Math.sin(5*t+.2);
      pts.push([x+R*Math.cos(t),y+R*Math.sin(t)]);
    }
    poly(pts,w);
  }
  function circle(x,y,r,w=3){circles.push({x,y,r});arc(x,y,r,0,2*Math.PI,w)}
  function checkProjection(s){
    const {sunX,sunY,rodX,rodH}=s;
    if(![sunX,sunY,rodX,rodH].every(Number.isFinite)||
       !circles.some(c=>c.x===sunX&&c.y===sunY&&c.r>=12))return;
    const pole=segments.find(l=>l.x===rodX&&l.u===rodX&&Math.abs(Math.abs(l.y-l.v)-rodH)<12);
    if(!pole)return;
    const ground=Math.max(pole.y,pole.v),top=ground-rodH;
    const shadow=segments.find(l=>l.y===ground&&l.v===ground&&l.w>=5&&(l.x===rodX||l.u===rodX));
    if(!shadow)return;
    const end=shadow.x===rodX?shadow.u:shadow.x;
    const expected=rodX+rodH*(rodX-sunX)/(top-sunY);
    if(sunY>=top||expected<10||expected>990||Math.abs(end-expected)>5){
      throw Error("Shadow error: use a ray from sun through rod TOP. End x="+Math.round(expected)+", drawn x="+Math.round(end)+". Place rod near center. Limit sun movement so sunY < top and endpoint stays on paper. Never clamp the output.");
    }
  }
  function dot(x,y,r=5){
    circles.push({x,y,r});
    add(25,()=>{ctx.beginPath();ctx.arc(x,y,Math.min(14,r),0,Math.PI*2);ctx.fill()});
  }
  function arrow(x,y,u,v,w=3){
    arrows.push([x,y,u,v]);
    line(x,y,u,v,w);
    const t=Math.atan2(v-y,u-x);
    poly([[u-15*Math.cos(t-.46),v-15*Math.sin(t-.46)],[u,v],[u-15*Math.cos(t+.46),v-15*Math.sin(t+.46)]],w);
  }
  function text(value,x,y,size=28,align="left"){
    const chars=Array.from(String(value)).slice(0,90);
    if(!chars.length)return;
    const font=Math.min(50,Math.max(22,size))+'px "Segoe Print", KaiTi, STKaiti, "Kaiti SC", cursive';
    ctx.font=font;
    const widths=chars.map(c=>ctx.measureText(c).width+1);
    const width=widths.reduce((a,b)=>a+b,0);
    let start=Math.max(10,Math.min(990-width,x-(align==="center"?width/2:align==="right"?width:0)));
    y=Math.max(25,Math.min(595,y));
    const h=Math.max(22,size)*.55;
    // Keep labels clear of other notes and small marks such as draggable handles.
    const free=(a,b)=>!labels.some(l=>Math.abs(l.y-b)<l.h+h+3&&l.x<a+width+4&&a<l.x+l.width+4)
      && !circles.some(c=>c.r<65&&Math.abs(c.y-b)<c.r+h+2&&c.x+c.r>a&&c.x-c.r<a+width);
    const centered=circles.find(c=>Math.abs(c.x-(start+width/2))<3&&Math.abs(c.y-y)<3);
    if(!centered||centered.r<width/2+2||centered.r<h+2){
      search:for(let step=0;step<=8;step++){
        for(const sign of [-1,1]){
          const b=y+step*sign*12;
          if(b>=23&&b<=597&&free(start,b)){y=b;break search}
        }
      }
    }
    labels.push({x:start,y,width,h,value:String(value).slice(0,90)});
    add(chars.length*65,f=>{
      ctx.font=font;ctx.textBaseline="middle";ctx.textAlign="left";
      let dx=start;
      for(let i=0;i<Math.ceil(chars.length*f);i++){
        ctx.save();ctx.translate(dx,Math.max(25,Math.min(595,y))+.95*Math.sin(4.1*i));
        ctx.rotate(.025*Math.sin(i*3.8));ctx.fillText(chars[i],0,0);ctx.restore();
        dx+=widths[i];
      }
    });
  }
  function wave(x,y,width,amplitude,cycles){
    if(!Number.isFinite(cycles)||cycles<0||cycles>40)throw Error("Expected 0 to 40 cycles");
    const n=Math.max(60,Math.ceil(cycles*48));
    poly(Array.from({length:n+1},(_,i)=>[x+width*i/n,y-amplitude*Math.sin(2*Math.PI*cycles*i/n)]));
  }
  function slider(key,left,right,y,initial){
    if(!Number.isFinite(s[key]))s[key]=initial;
    s[key]=Math.min(right,Math.max(left,s[key]));
    if(event.type==="down"&&Math.abs(event.y-y)<=36&&event.x>=left-20&&event.x<=right+20)s._held=key;
    if(s._held===key&&event.type!=="tick"){
      s[key]=Math.max(left,Math.min(right,event.x));
      if(event.type==="up")delete s._held;
    }
    line(left,y,right,y,2);
    circle(s[key],y,13);dot(s[key],y);
    return s[key];
  }
  function paint(f){
    ctx.reset();ctx.fillStyle="#fff";ctx.fillRect(0,0,1000,620);
    ctx.fillStyle=ctx.strokeStyle="#181818";ctx.lineCap=ctx.lineJoin="round";
    let left=f*total;
    for(const mark of marks){
      if(left<=0)break;
      mark.draw(Math.min(left/mark.weight,1));left-=mark.weight;
    }
  }
  function evidence(targets=false){
    return {
      ...(targets?{targets:circles.slice(0,40).map(c=>[c.x,c.y,c.r])}:{}),
      arrows:arrows.slice(0,16).map(a=>a.map(Math.round)),
      notes:labels.slice(0,20).map(l=>[l.value,Math.round(l.x),Math.round(l.y)])
    };
  }
  return {tools:{line,poly,circle,dot,arc,arrow,text,wave,slider},paint,checkProjection,evidence,count:()=>marks.length};
}
