figma.showUI(__html__, { width: 370, height: 600, themeColors: true });

function decodeDataUrl(dataUrl) {
  const match = String(dataUrl || "").match(/^data:image\/png;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error("The bridge received an unsupported image. Expected PNG.");
  const binary = atob(match[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function frameSyncName(screenName, prototypeId, screenIndex) {
  return `${screenName} · TF:${prototypeId}:${screenIndex}`;
}

function getTaggedFrame(node) {
  let current = node;
  while (current && current.type !== "PAGE" && current.type !== "DOCUMENT") {
    if (current.type === "FRAME" &&
        / · TF:prototype-[a-f0-9]{8}:\d+$/.test(current.name)) {
      return current;
    }
    current = current.parent;
  }
  return null;
}

figma.ui.onmessage = async (message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "import-job") {
    const job = message.job;
    const created = [];
    const skipped = [];
    try {
      if (!job || !job.prototype_id || !Array.isArray(job.screens)) {
        throw new Error("The queued prototype job is incomplete.");
      }

      const page = figma.currentPage;
      let cursorX = page.children.reduce(
        (right, node) => Math.max(right, node.x + node.width), 0
      ) + 120;
      let cursorY = 80;
      let rowHeight = 0;
      let column = 0;
      const rowStartX = cursorX;
      const rowMaxWidth = 2;

      for (const screen of job.screens) {
        const index = Number(screen.screen_index);
        const name = String(screen.screen_name || `Screen ${index + 1}`);
        const taggedName = frameSyncName(name, job.prototype_id, index);

        const stableSuffix = ` · TF:${job.prototype_id}:${index}`;
        const existing = page.findOne(
          node => node.type === "FRAME" && node.name.endsWith(stableSuffix)
        );
        if (existing) {
          skipped.push(name);
          continue;
        }

        const image = figma.createImage(decodeDataUrl(screen.data_url));
        const size = await image.getSizeAsync();
        const frame = figma.createFrame();
        frame.name = taggedName;
        frame.resize(size.width, size.height);
        frame.fills = [];
        frame.clipsContent = true;

        const imageLayer = figma.createRectangle();
        imageLayer.name = `${name} image`;
        imageLayer.resize(size.width, size.height);
        imageLayer.fills = [{
          type: "IMAGE",
          imageHash: image.hash,
          scaleMode: "FILL"
        }];
        imageLayer.strokes = [];
        frame.appendChild(imageLayer);

        if (column >= rowMaxWidth) {
          cursorX = rowStartX;
          cursorY += rowHeight + 120;
          rowHeight = 0;
          column = 0;
        }
        frame.x = cursorX;
        frame.y = cursorY;
        cursorX += size.width + 120;
        rowHeight = Math.max(rowHeight, size.height);
        column += 1;
        created.push(frame);
      }

      if (created.length) {
        figma.currentPage.selection = created;
        figma.viewport.scrollAndZoomIntoView(created);
      }
      figma.ui.postMessage({
        type: "import-result",
        jobId: job.id,
        success: true,
        createdCount: created.length,
        skippedNames: skipped,
        message: created.length
          ? `Added ${created.length} screen image layer(s) to “${figma.root.name}”.`
          : "All matching screen frames already exist; nothing was duplicated."
      });
    } catch (error) {
      figma.ui.postMessage({
        type: "import-result",
        jobId: job && job.id,
        success: false,
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }

  if (message.type === "sync-selected") {
    try {
      const frames = Array.from(new Set(
        figma.currentPage.selection.map(getTaggedFrame).filter(Boolean)
      ));
      if (!frames.length) {
        figma.ui.postMessage({
          type: "sync-exported",
          success: false,
          message: "Select one or more Thought Frameworks screen frames first."
        });
        return;
      }

      const images = [];
      const seenScreenKeys = new Set();
      for (const frame of frames) {
        const match = frame.name.match(
          /^(.*?) · TF:(prototype-[a-f0-9]{8}):(\d+)$/
        );
        if (!match) continue;
        const screenIndex = Number(match[3]);
        const stableKey = `${match[2]}:${screenIndex}`;
        if (seenScreenKeys.has(stableKey)) continue;
        seenScreenKeys.add(stableKey);
        const bytes = await frame.exportAsync({ format: "PNG" });
        images.push({
          prototype_id: match[2],
          screen_index: screenIndex,
          screen_name: match[1] || `Screen ${screenIndex + 1}`,
          bytes: Array.from(bytes)
        });
      }

      if (!images.length) {
        throw new Error("The selection does not contain linked Thought Frameworks screens.");
      }
      const prototypeIds = Array.from(new Set(images.map(item => item.prototype_id)));
      if (prototypeIds.length !== 1) {
        throw new Error("Select screens from one prototype at a time.");
      }
      figma.ui.postMessage({
        type: "sync-exported",
        success: true,
        prototypeId: prototypeIds[0],
        images,
        message: `Prepared ${images.length} edited screen(s) for Thought Frameworks.`
      });
    } catch (error) {
      figma.ui.postMessage({
        type: "sync-exported",
        success: false,
        message: error instanceof Error ? error.message : String(error)
      });
    }
  }
};

figma.ui.postMessage({
  type: "ready",
  fileName: figma.root.name,
  pageName: figma.currentPage.name
});
