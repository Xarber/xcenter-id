// SPDX-License-Identifier: AGPL-3.0-only
// Positive deltas move content up. Rotation can leave an input entirely
// above the visible frame, so check both edges before moving the viewport.
export function editorShift(top:number,bottom:number,y:number,height:number){
  if(height<=0||bottom<=top||![top,bottom,y,height].every(Number.isFinite))return 0;
  const room=bottom-top;
  const padding=Math.max(0,Math.min(12,(room-height)/2));
  if(height>room&&y<=top&&y+height>=bottom)return 0;
  if(y<top+padding)return y-top-padding;
  return Math.max(0,Math.min(y-top-padding,y+height+padding-bottom));
}

// Keep a line of context above the field and the next action row below it
// whenever the docked keyboard leaves enough room. A short landscape view
// gives the text itself priority.
export function directoryShift(visible:number,y:number,height:number){
  const extra=visible-height;
  const label=extra>=44?20:0;
  const action=extra>=120?56:0;
  return editorShift(label,visible-action,y,height);
}
