// Reads a resume file into plain text inside the browser.

async function pdfText(buffer) {
  const pdfjs = await import("./vendor/pdfjs/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;
  const task = pdfjs.getDocument({ data: buffer, isEvalSupported: false });
  try {
    const doc = await task.promise, pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, 15); n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      pages.push(items.map(i => (i.str || "") + (i.hasEOL ? "\n" : "")).join(""));
    }
    return pages.join("\n");
  } finally { await task.destroy(); }
}

/** Pull word/document.xml out of the .docx zip and strip its markup. */
export async function docxText(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  let at = view.getUint32(end + 16, true);
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (name === "word/document.xml") {
      const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), local = view.getUint32(at + 42, true);
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      let stream = new Blob([bytes.subarray(start, start + size)]).stream();
      if (method === 8) stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
      const xml = await new Response(stream).text();
      return xml.replace(/<w:tab\/>/g, " ").replace(/<\/w:p>|<w:br\/>/g, "\n").replace(/<[^>]+>/g, "")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  throw new Error("no document text");
}

/** Returns the resume's text, or throws an Error with a message to show. */
export async function readResume(file) {
  if (file.size > 10e6) throw new Error("That file is over 10 MB. Try a smaller one, or paste the text.");
  const type = file.name.split(".").pop().toLowerCase();
  if (!["pdf", "docx", "txt"].includes(type)) throw new Error("Use a PDF, .docx or .txt file, or paste the text.");
  let text;
  try {
    text = type === "txt" ? await file.text()
      : await (type === "pdf" ? pdfText : docxText)(await file.arrayBuffer());
  } catch (err) {
    console.error(err);
    throw new Error("Couldn't read that file. Paste the text instead.");
  }
  if (text.trim().length < 40) throw new Error("Found almost no text, so the file may be a scan. Paste the text instead.");
  return text.trim();
}
