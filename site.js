"use strict";

const byId = (id) => document.getElementById(id);
const cover = byId("cover");
const player = byId("player");
const canvas = byId("unity-canvas");
const status = byId("status");
const progress = byId("progress");
const build = new URL("Build/", document.baseURI);

function setProgress(value, message) {
  const percent = Math.max(progress.value, Math.min(100, Math.round(value)));
  progress.value = percent;
  status.textContent = message + (percent > 0 ? " " + percent + "%" : "");
}

async function request(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url.pathname.split("/").pop() + "（HTTP " + response.status + "）");
  return response;
}

async function loadGameData() {
  const manifest = await (await request(new URL("data-manifest.json", build))).json();
  let received = 0;
  const parts = await Promise.all(manifest.files.map(async (name) => {
    const response = await request(new URL(name, build));
    const reader = response.body.getReader();
    const buffers = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffers.push(value);
      received += value.byteLength;
      setProgress(78 * received / manifest.compressedBytes, "正在下载游戏");
    }
    return new Blob(buffers);
  }));
  if (received !== manifest.compressedBytes) throw new Error("游戏数据不完整，请核对上传的 Build 文件夹。");
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream("gzip"));
  const data = await new Response(stream).blob();
  if (data.size !== manifest.dataBytes) throw new Error("游戏数据解压后大小不正确。");
  return URL.createObjectURL(data);
}

function loadUnityScript() {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("Roommate_Simulator.loader.js", build).href;
    script.onload = resolve;
    script.onerror = () => reject(new Error("Unity 加载器文件无法读取。"));
    document.head.append(script);
  });
}

async function start() {
  if (cover.classList.contains("leave")) return;
  cover.classList.add("leave");
  cover.inert = true;
  player.inert = false;
  let dataUrl;
  let unityError;
  try {
    if (location.protocol === "file:") {
      throw new Error("请从 GitHub Pages 的 HTTPS 链接打开，或通过本地 HTTP 服务器试玩。");
    }
    if (typeof DecompressionStream !== "function") {
      throw new Error("当前浏览器无法解压游戏文件，请用新版 Chrome、Edge、Firefox 或 Safari。");
    }
    await loadUnityScript();
    dataUrl = await loadGameData();
    setProgress(79, "正在启动 Unity");
    const instance = await createUnityInstance(canvas, {
      dataUrl,
      frameworkUrl: new URL("Roommate_Simulator.framework.js", build).href,
      codeUrl: new URL("Roommate_Simulator.wasm", build).href,
      streamingAssetsUrl: new URL("StreamingAssets/", document.baseURI).href,
      companyName: "Love Triangle",
      productName: "Roommate Simulator",
      productVersion: "1.0",
      cacheControl: () => "no-store",
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      showBanner(message, type) {
        if (type !== "error") return;
        unityError = message;
        status.textContent = message;
        byId("retry").hidden = false;
      }
    }, (value) => {
      if (!unityError) setProgress(79 + 21 * value, "正在启动 Unity");
    });
    byId("load").hidden = true;
    byId("fullscreen").hidden = false;
    byId("fullscreen").onclick = () => instance.SetFullscreen(1);
    canvas.focus({ preventScroll: true });
  } catch (error) {
    status.textContent = "无法启动游戏。" + (unityError || error.message || String(error));
    progress.hidden = true;
    byId("retry").hidden = false;
    byId("retry").focus();
  } finally {
    if (dataUrl) URL.revokeObjectURL(dataUrl);
  }
}
byId("enter").addEventListener("click", start);
byId("retry").addEventListener("click", () => location.reload());
