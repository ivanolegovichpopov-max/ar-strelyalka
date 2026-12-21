// Связь двух телефонов напрямую (WebRTC) через бесплатный открытый сервер PeerJS.
// Сервер только знакомит телефоны; данные игры идут между ними и нигде не хранятся.
// window.Peer подключается из vendor/peerjs/peerjs.min.js (MIT).
const PREFIX = "ar-strelyalka-room-";

// host: true — создаём комнату с кодом; false — входим по коду
export function openRoom({ code, host, onMessage, onStatus }){
  let peer = null, conn = null, closed = false, retry = null;
  const status = s => onStatus && onStatus(s);

  function attach(c){
    c.on("open", () => {
      if (host && conn && conn !== c && conn.open) { c.send({ t: "full" }); setTimeout(() => c.close(), 300); return; }
      conn = c; status("online");
    });
    c.on("data", d => { if (c === conn) onMessage(d); });
    c.on("close", () => { if (c === conn) { conn = null; status(host ? "waiting" : "lost"); if (!host) scheduleJoin(); } });
    c.on("error", () => {});
  }
  function scheduleJoin(){
    if (closed || host) return;
    clearTimeout(retry);
    retry = setTimeout(() => { if (!closed && !conn && peer && !peer.destroyed) attach(peer.connect(PREFIX + code, { reliable: true })); }, 2500);
  }
  function start(){
    peer = host ? new window.Peer(PREFIX + code, { debug: 0 }) : new window.Peer({ debug: 0 });
    status("connecting");
    peer.on("open", () => {
      if (host) status("waiting");
      else attach(peer.connect(PREFIX + code, { reliable: true }));
    });
    if (host) peer.on("connection", attach);
    peer.on("disconnected", () => { if (!closed) setTimeout(() => { try { peer.reconnect(); } catch (_) {} }, 1000); });
    peer.on("error", err => {
      const t = err && err.type;
      if (t === "unavailable-id") status("taken");
      else if (t === "peer-unavailable") { status("notfound"); scheduleJoin(); }
      else if (t === "network" || t === "server-error" || t === "socket-error" || t === "socket-closed") status("neterror");
    });
  }
  start();
  return {
    send(msg){ if (conn && conn.open) try { conn.send(msg); } catch (_) {} },
    close(){ closed = true; clearTimeout(retry); try { peer.destroy(); } catch (_) {} },
    get online(){ return !!(conn && conn.open); },
  };
}
