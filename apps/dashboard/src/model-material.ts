// SPDX-License-Identifier: AGPL-3.0-only
export type Surface={metal:number;rough:number;emissive:number[];unlit:boolean};

// A bounded, flat-shaded preview with one directional light. glTF supplies
// linear color factors. Convert to display RGB after applying the lighting.
export function shadeMaterial(base:number[],surface:Surface|null|undefined,normal:number[],light:number){
  const n=Math.hypot(...normal)||1;
  const half=Math.min(1,Math.abs((normal[0]*.2+normal[1]*.45+normal[2]*1.86)/n)/Math.hypot(.2,.45,1.86));
  const rough=surface?.rough??1,metal=surface?.metal??0;
  const highlight=Math.pow(half,2+96*(1-rough)**2)*(1-.75*rough);
  return base.slice(0,3).map((value,i)=>{
    const diffuse=value*(.23+.77*Math.min(1,light))*(1-.5*metal);
    const reflected=highlight*(.04*(1-metal)+value*metal);
    const linear=surface?.unlit?value:diffuse+reflected+(surface?.emissive[i]??0);
    return Math.round(255*Math.min(1,linear<=.0031308?12.92*linear:1.055*Math.pow(linear,1/2.4)-.055));
  });
}
