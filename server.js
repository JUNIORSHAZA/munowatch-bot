import express from "express";
import cors from "cors";
import pino from "pino";
import makeWASocket, {
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
  DisconnectReason
} from "@whiskeysockets/baileys";

const PORT = process.env.PORT || 3000;
// Your blog origin. Use "*" to allow any site while testing.
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "https://vjjuniormovie.blogspot.com";

const app = express();
app.use(cors({ origin: ALLOWED_ORIGIN === "*" ? true : ALLOWED_ORIGIN }));
app.use(express.json());

const sockets = new Map(); // number -> socket

async function startSocket(number) {
  const { state, saveCreds } = await useMultiFileAuthState(`./sessions/${number}`);
  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
    browser: Browsers.ubuntu("Chrome")
  });
  sock.ev.on("creds.update", saveCreds);
  sock.ev.on("connection.update", ({ connection, lastDisconnect }) => {
    if (connection === "open") console.log(number, "linked");
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      sockets.delete(number);
      if (code !== DisconnectReason.loggedOut) startSocket(number).catch(console.error);
    }
  });
  // === Add your bot commands here, e.g. sock.ev.on("messages.upsert", ...) ===
  sockets.set(number, sock);
  return sock;
}

app.get("/", (_req, res) => res.json({ ok: true, service: "munowatch-bot" }));

app.post("/pair", async (req, res) => {
  try {
    const number = String(req.body?.number || "").replace(/\D/g, "");
    if (number.length < 8 || number.length > 15)
      return res.status(400).json({ error: "Invalid number. Use country code, digits only." });

    const old = sockets.get(number);
    if (old) { try { old.end(undefined); } catch {} sockets.delete(number); }

    const sock = await startSocket(number);
    if (sock.authState.creds.registered)
      return res.status(400).json({ error: "This number is already linked." });

    await new Promise(r => setTimeout(r, 3000)); // let the socket connect first
    const code = await sock.requestPairingCode(number);
    res.json({ code });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Could not generate a code. Try again in a moment." });
  }
});

app.listen(PORT, () => console.log("Bot server on port", PORT));
