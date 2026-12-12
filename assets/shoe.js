// Simple product illustrations for the demo
window.shoeSVG=function(c,kind,w,h){
  w=w||44;h=h||44;c=c||'#1F2937';
  const paths={
    loafer:'<path d="M6 30c2-7 9-10 16-11l6-6c2-2 5-2 6 0l4 4c4 1 11 2 16 4 4 2 5 6 4 8-1 2-2 2-4 2H10c-3 0-5-1-4-1z" fill="'+c+'"/><path d="M6 32h52" stroke="#0B0F17" stroke-width="3" stroke-linecap="round"/>',
    sneaker:'<path d="M6 28c1-6 4-12 10-13l8 6c6 1 14 2 22 6 6 3 9 6 9 9H8c-2 0-3-3-2-8z" fill="'+c+'"/><path d="M6 36h50" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M20 20l4 4M24 18l4 4" stroke="#fff" stroke-width="2"/>',
    flat:'<path d="M8 32c0-5 6-8 12-8h14c8 0 16 2 20 5 3 2 2 5-1 5H11c-2 0-3-1-3-2z" fill="'+c+'"/><path d="M22 25c4-3 10-3 14 0" stroke="#00000033" stroke-width="2" fill="none"/>',
    sandal:'<path d="M8 34h48c2 0 3-3 0-4l-6-2H10c-3 0-4 4-2 6z" fill="#7C4A2D"/><path d="M18 30c2-9 8-12 14-12s10 6 12 12" stroke="'+c+'" stroke-width="5" fill="none"/><path d="M26 30l8-11" stroke="'+c+'" stroke-width="4"/>'
  };
  return '<svg viewBox="0 0 64 44" width="'+w+'" height="'+h+'">'+(paths[kind]||paths.loafer)+'</svg>';
};
document.querySelectorAll('[data-shoe]').forEach(el=>{const [c,k]=el.dataset.shoe.split('|');el.innerHTML=shoeSVG(c,k,'82%','82%');});
