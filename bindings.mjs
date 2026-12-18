// Same names and physical keys in the game profile and client.
export const orders = {
  iron: ['WALLONIA','iron_mine'],
  wood: ['FLANDERS','logging_camp'],
  engines: ['FLANDERS','motor_industry'],
  construction: ['WALLONIA','construction_sector']
}
export const bindings = Object.fromEntries(
  ['probe','snapshot','start','event','pause','resume',...Object.keys(orders),'cancel']
    .map((name,i)=>[name,{key:'Control_L+F'+(i+1),scan:58+i,ctrl:true}]))
bindings.commit={key:'Insert',scan:73}
bindings.selftest={key:'Shift_L+F9',scan:66,shift:true}
export const letters=['a','b','c','d','e','f']
for(const [i,name] of [...letters.map(c=>'choose_'+c),'arm_event'].entries())
  bindings[name]={key:'Shift_L+F'+(i+2),scan:59+i,shift:true}

