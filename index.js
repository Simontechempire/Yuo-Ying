const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, makeCacheableSignalKeyStore, Browsers } = require('@whiskeysockets/baileys')
const pino = require('pino')
const fs = require('fs-extra')
const path = require('path')
const express = require('express')
const NodeCache = require('node-cache')
const config = require('./config')

const app = express()
app.use(express.json())
app.use(express.static(path.join(__dirname, 'public')))

const allBots = new Map()
const msgCache = new NodeCache()

async function startBotForNumber(number){
  let clean = String(number).replace(/[^0-9]/g,'')
  if(allBots.has(clean)) return allBots.get(clean).sock

  const dir = path.join(__dirname, 'sessions', clean)
  await fs.ensureDir(dir)
  const { state, saveCreds } = await useMultiFileAuthState(dir)
  const { version } = await fetchLatestBaileysVersion()

  const sock = makeWASocket({
    version,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' })) },
    browser: Browsers.macOS('Desktop'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    fireInitQueries: false,
    generateHighQualityLinkPreview: false,
    msgRetryCounterCache: msgCache,
    getMessage: async () => undefined,
    keepAliveIntervalMs: 10000
  })

  allBots.set(clean, { sock, number: clean })
  sock.ev.on('creds.update', saveCreds)

  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect } = u
    if(connection === 'open') console.log(`✅ YUE YING CONNECTED: ${clean}`)
    if(connection === 'close'){
      const rc = lastDisconnect?.error?.output?.statusCode
      if(rc !== DisconnectReason.loggedOut){
        setTimeout(() => startBotForNumber(clean), 3000)
      } else {
        await fs.remove(dir)
        allBots.delete(clean)
      }
    }
  })

  // ONLY PING FOR NOW
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for(let m of messages){
      if(!m.message || m.key.fromMe) continue
      const jid = m.key.remoteJid
      const text = m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || ''
      if(!text.startsWith(config.PREFIX)) continue
      const cmd = text.slice(config.PREFIX.length).trim().split(/ +/)[0].toLowerCase()

      if(cmd === 'ping'){
        await sock.sendMessage(jid, { text: '🏓 Pong! YUE YING Online ⚡' }, { quoted: m })
      }
    }
  })

  return sock
}

app.get('/code', async (req, res) => {
  const n = req.query.number?.replace(/[^0-9]/g,'')
  if(!n) return res.json({ code: null, message: 'Add ?number=234...' })
  try{
    let sock = await startBotForNumber(n)
    await new Promise(r => setTimeout(r, 1000))
    const code = await sock.requestPairingCode(n)
    res.json({ code, number: n })
  }catch(e){ res.json({ code: null, message: e.message }) }
})

app.get('/bots', (req,res) => {
  res.json({ total: allBots.size, numbers: [...allBots.keys()] })
})

app.get('/', (req,res) => res.sendFile(path.join(__dirname, 'public/index.html')))

app.listen(config.PORT, () => console.log('⚡ YUE YING Running on', config.PORT))
