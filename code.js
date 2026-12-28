figma.showUI(__html__, { width: 440, height: 560, themeColors: true });

function safeText(value) { return String(value ?? '').slice(0, 500); }
async function makeText(parent, value, x, y, size, color, bold) {
  const node = figma.createText();
  await figma.loadFontAsync({ family: 'Inter', style: bold ? 'Bold' : 'Regular' });
  node.fontName = { family: 'Inter', style: bold ? 'Bold' : 'Regular' };
  node.characters = safeText(value);
  node.fontSize = size;
  node.fills = [{ type: 'SOLID', color }];
  node.x = x; node.y = y; parent.appendChild(node); return node;
}
function rect(parent, x, y, w, h, fill, radius = 12) {
  const n = figma.createRectangle(); n.x=x; n.y=y; n.resize(w,h); n.cornerRadius=radius;
  n.fills=[{type:'SOLID',color:fill}]; parent.appendChild(n); return n;
}
function imageBytes(dataUrl) {
  const base64 = String(dataUrl).split(',')[1];
  if (!base64) throw new Error('Invalid embedded image data.');
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
function findMockup(spec, screen, index) {
  const list = Array.isArray(spec.mockup_images) ? spec.mockup_images : [];
  return list.find(item => item.screen_index === index && item.data_url)
    || list.find(item => item.screen_name === screen.name && item.data_url);
}

figma.ui.onmessage = async (msg) => {
  if (msg.type === 'create') {
    try {
      const spec = JSON.parse(msg.json);
      const screens = Array.isArray(spec.screens) ? spec.screens : [];
      if (!screens.length) throw new Error('No screens found in this JSON file.');
      let offsetX = 0;
      for (let index=0; index<screens.slice(0, 12).length; index++) {
        const screen = screens[index];
        const frame = figma.createFrame();
        frame.name = safeText(screen.name || 'Prototype screen');
        frame.resize(1440, 1540);
        frame.x = offsetX; frame.y = 0;
        frame.fills = [{type:'SOLID',color:{r:0.965,g:0.969,b:0.98}}];
        rect(frame, 0, 0, 1440, 76, {r:1,g:1,b:1}, 0);
        await makeText(frame, spec.project_name || 'Thought Frameworks', 48, 26, 20, {r:0.18,g:0.16,b:0.28}, true);
        await makeText(frame, screen.name || 'Screen', 64, 132, 32, {r:0.12,g:0.12,b:0.18}, true);
        await makeText(frame, screen.purpose || '', 64, 178, 15, {r:0.42,g:0.43,b:0.5}, false);

        // Keep the generated visual as an image layer, then add editable native Figma layers below.
        const mockup = findMockup(spec, screen, index);
        let contentY = 240;
        if (mockup) {
          try {
            const image = figma.createImage(imageBytes(mockup.data_url));
            const imageNode = figma.createRectangle();
            imageNode.name = `${safeText(screen.name)} · Generated visual`;
            imageNode.x = 64; imageNode.y = 240; imageNode.resize(1312, 720);
            imageNode.fills = [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FIT' }];
            imageNode.strokes = [{ type: 'SOLID', color: {r:0.88,g:0.88,b:0.91} }];
            imageNode.strokeWeight = 1; imageNode.cornerRadius = 12;
            frame.appendChild(imageNode);
            contentY = 1000;
          } catch (imageError) {
            await makeText(frame, `Visual image could not be embedded: ${imageError.message}`, 64, 230, 12, {r:0.7,g:0.2,b:0.2}, false);
          }
        }
        await makeText(frame, 'EDITABLE COMPONENTS', 64, contentY, 12, {r:0.42,g:0.35,b:0.68}, true);
        let x=64, y=contentY+32;
        for (const c of (screen.components || []).slice(0, 12)) {
          const isTable = c.type === 'table'; const w = isTable ? 1312 : 400; const h = isTable ? 250 : 150;
          rect(frame,x,y,w,h,{r:1,g:1,b:1});
          await makeText(frame,c.title || c.label || c.type || 'Content',x+22,y+20,16,{r:0.18,g:0.17,b:0.25},true);
          if (c.type === 'stat') await makeText(frame,c.value || '',x+22,y+62,30,{r:0.36,g:0.28,b:0.75},true);
          else if (c.type === 'form') {
            let fy=y+58;
            for (const field of (c.fields || []).slice(0,4)) {
              rect(frame,x+22,fy,w-44,34,{r:0.97,g:0.97,b:0.985},6);
              await makeText(frame,field,x+34,fy+9,12,{r:0.42,g:0.43,b:0.5},false); fy+=48;
            }
          } else if (c.type === 'table') {
            const cols=(c.columns||[]).slice(0,6); const colW=(w-44)/Math.max(cols.length,1);
            for(let i=0;i<cols.length;i++) await makeText(frame,cols[i],x+22+i*colW,y+62,12,{r:0.45,g:0.45,b:0.52},true);
            let ry=y+92;
            for(const row of (c.rows||[]).slice(0,4)){
              for(let i=0;i<Math.min(row.length,cols.length);i++) await makeText(frame,row[i],x+22+i*colW,ry,12,{r:0.2,g:0.2,b:0.27},false);
              ry+=32;
            }
          } else await makeText(frame,c.body || c.label || '',x+22,y+60,13,{r:0.42,g:0.43,b:0.5},false);
          if(isTable){x=64;y+=h+20;} else {x+=420;if(x>900){x=64;y+=180;}}
        }
        offsetX += 1500;
      }
      figma.viewport.scrollAndZoomIntoView(figma.currentPage.children.slice(-Math.min(screens.length,12)));
      figma.ui.postMessage({type:'done', message:`Created ${Math.min(screens.length,12)} editable screen frames${(spec.mockup_images||[]).length ? ' with generated visual image layers' : ''}.`});
    } catch (e) { figma.ui.postMessage({type:'error', message:e.message || 'Could not create frames.'}); }
  }
  if (msg.type === 'export') {
    const node = figma.currentPage.selection[0];
    if (!node) { figma.ui.postMessage({type:'error',message:'Select a frame before exporting.'}); return; }
    const textNodes = [];
    function collect(n) {
      if (n.type === 'TEXT' && n.characters.trim()) textNodes.push(n.characters.trim());
      if ('children' in n) n.children.forEach(collect);
    }
    collect(node);
    const components = textNodes.slice(0, 40).map((value, index) => ({ type:'text', title:index === 0 ? value : `Figma text ${index + 1}`, body:value }));
    const payload = { format:'thought-frameworks-figma-v2', project_name:node.name, screens:[{name:node.name,purpose:'Imported from Figma selection',type:'dashboard',navigation:[node.name],components}] };
    figma.ui.postMessage({type:'download', json:JSON.stringify(payload,null,2), filename:'figma-prototype-export.json'});
  }
};
