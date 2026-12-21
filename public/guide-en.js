export const english={
 gravity:{
  title:"Gravity · Two stars",source:"Newton’s law of gravitation",question:"Twice as far apart. Half the pull?",
  facts:[{ref:"Acceleration",text:"The forces are equal in magnitude. At equal force, a larger mass has a smaller acceleration, a = F/m."}],
  steps:[
   {title:"Predict",prompt:"Two stars pull on each other. Double the distance between their centers without changing either mass. How much gravity is left?",choices:["Half","A quarter","All of it"],reply:["Half is a good guess. Let’s measure it.","Let’s test that prediction.","Let’s change just the distance."]},
   {title:"Change distance",prompt:"Drag the star on the right. Watch the force bar as the gap grows.",labels:["Start","Double","Triple"],observations:["At distance r, call the force F.","At 2r, only a quarter of the pull remains.","At 3r, the pull drops to F/9."],ask:"Triple the distance. What fraction is left?",choices:["One third","One ninth"],reply:["Look at the bar. The divisor is 3 × 3.","Exactly. Double gives 1/4. Triple gives 1/9."]},
   {title:"Change mass",prompt:"Return to the original distance. Now double the mass on the right.",labels:["Equal masses","Double one mass"],observations:["Both stars have mass m. The pull is F.","The pull doubles on both stars. The arrows point in opposite directions."],ask:"Does the lighter star feel a stronger pull?",choices:["Yes","No, the forces are equal"],reply:["Compare the two arrows again.","Equal forces, different accelerations. The lighter star accelerates more."]},
   {title:"Combine changes",prompt:"Double one mass and double the distance at the same time.",ask:"How strong is the pull now?",choices:["2F","F/2","F/4"],reply:["Distance matters too.","Twice the mass times a quarter of the pull gives one half.","Include the extra mass too."]}
  ],
  summary:"Gravity grows with the product of the masses and falls with the square of the distance between their centers.",
  reflect:"What if both masses AND the distance double?",answer:"The mass product grows fourfold. So does the squared distance. The force stays the same."
 },
 chemistry:{
  title:"Chemistry · Salt and oil",source:"Solubility · Particle model",question:"Why does salt dissolve while oil stays separate?",
  facts:[{ref:"Mixing",text:"Stirring breaks oil into tiny droplets. Without an emulsifier the drops can come together again."}],
  steps:[
   {title:"Predict",prompt:"Add a little salt to one glass of water and oil to another. Stir, then wait. What will you see?",choices:["Both dissolve","Salt dissolves. Oil separates.","Both sink"],reply:["Watch what happens after stirring.","Let’s see whether the oil stays mixed.","Watch where the oil ends up."]},
   {title:"Stir and wait",prompt:"Compare both glasses. The dots show dissolved ions. The circles show oil droplets.",labels:["Add","Stir","Wait"],observations:["Salt grains sink. Oil floats on top.","Stirring breaks the oil into little drops.","The oil forms a layer again. The salt stays dissolved."],ask:"Did the oil dissolve when we stirred?",choices:["Yes","No, it formed tiny drops"],reply:["Wait a moment. Does the oil return?","Right. Tiny droplets can look like a solution."]},
   {title:"Test density",prompt:"Imagine we could change only the density of a liquid that does not mix with water.",labels:["Lighter","Heavier"],observations:["The lighter liquid sits on top.","It sinks now, but the two layers remain."],ask:"What does density tell us here?",choices:["Which layer is on top","Whether it dissolves"],reply:["Yes. The layers changed places, but they stayed separate.","Did the two layers disappear?"]},
   {title:"Zoom in",prompt:"Oxygen carries a slight negative charge. Hydrogen carries a slight positive charge. Switch ions.",labels:["Sodium  Na⁺","Chloride  Cl⁻"],observations:["The oxygen ends face the positive sodium ion.","The hydrogen ends face the negative chloride ion."],ask:"Why do the water molecules turn?",choices:["Opposite charges attract","Chloride is heavier"],reply:["Water surrounds and stabilizes each ion.","Look at which end faces the ion."]}
  ],formula:"Mixing ≠ dissolving",summary:"Water stabilizes separated salt ions. Oil interacts weakly with water and forms a separate layer. Density tells us which layer floats.",
  reflect:"How would you show that floating and dissolving are different?",answer:"In the thought experiment, the heavier liquid sank and still formed a separate layer."
 },
 history:{
  title:"History · After Caesar",source:"Rome · Illustrated evidence",question:"Why didn’t Caesar’s death save the Republic?",
  steps:[
   {title:"Begin in Rome",prompt:"44 BCE. Caesar has been killed. Some conspirators hope to restore the Republic. What would you investigate first?",choices:["Who controls the army?","Who owns the land?","Who can stop the violence?"],reply:["Keep an eye on the soldiers. First, follow the transfer of power.","Watch for tensions over land.","Look at how leaders settled disputes."]},
   {title:"Follow the years",prompt:"Follow the timeline. In BCE, smaller dates come later.",labels:["44 BCE","43 BCE","31 BCE","27 BCE"],observations:["Caesar is killed. Will the Republic recover?","Octavian, Antony and Lepidus form the Second Triumvirate with extraordinary powers.","At Actium, Octavian’s forces defeat the fleet of Antony and Cleopatra.","Octavian becomes Augustus. Republican offices remain, but power is concentrated."],ask:"Which came first?",choices:["The Battle of Actium","The Second Triumvirate"],reply:["Check 43 BCE again.","Just one year after Caesar’s death, three men held extraordinary power."]},
   {title:"Look deeper",prompt:"Which pressures survived Caesar? Compare the three sketches.",labels:["Land","Conflict","Loyalty"],observations:["Land and wealth were concentrated. Small farmers faced growing pressure.","Political rivals increasingly used violence to settle disputes.","Soldiers often relied on generals for rewards and land after service."],ask:"Why could a general count on his troops?",choices:["He could secure their rewards","Caesar died in 44 BCE"],reply:["Personal loyalty could outweigh loyalty to the Republic.","A date tells us when, not why."]},
   {title:"Trace power",prompt:"Compare civil war with the new political settlement. Who could make decisions?",labels:["Civil wars","Principate"],observations:["Civil wars increased the influence of commanders.","The Senate survived. Much of the power now lay with Augustus."],ask:"Did a surviving Senate prove the Republic was restored?",choices:["Yes","No. Who held real power?"],reply:["Look beyond the titles.","The offices survived, but authority shifted."]}
  ],formula:"The Senate survived. Power shifted.",summary:"Political violence, inequality and personal military loyalties outlasted Caesar. Civil wars helped concentrate power. The outcome was not inevitable.",
  reflect:"Connect one event with one pressure that survived Caesar.",answer:"Military loyalty to individuals persisted. A year after the assassination, three men acquired extraordinary powers."
 }
};
for(const guide of Object.values(english))guide.match=/^$/;

export const captions={
"比较两颗星的中心间距":"Center to center","固定间距，改变质量":"Same distance, more mass","两个条件同时改变":"Two changes at once","引力大小":"Force","左右拖动":"Drag me","箭头只表示方向":"Arrows show direction","引力会变成原来的多少？":"How much pull remains?",
"同样多的水，分别加入两种物质":"Two glasses of water","刚加入":"Just added","刚搅拌":"Just stirred","静置之后":"After settling","食用油":"Oil","少量食盐":"Salt","观察杯底与水面":"Look at the surface and the bottom.","小点表示溶解的离子，实际肉眼看不到":"Dots represent ions too small to see.",
"思想实验  /  只改变密度":"What if we change density?","水":"Water","假想液体":"Test liquid","比水轻，浮在上层":"Lighter than water","比水重，沉到下层":"Heavier than water","水分子怎样围住离子？":"How does water surround an ion?","O  氧端  δ−":"O   Oxygen   δ−","H  氢端  δ+":"H   Hydrogen   δ+","δ 表示部分电荷":"δ = partial charge"
};
