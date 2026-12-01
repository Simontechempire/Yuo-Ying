// ⚡ YUE YING - CLONED FROM SIMON MD WORKING LINK ENGINE
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, makeCacheableSignalKeyStore, Browsers } = require('@whiskeysockets/baileys')
const pino = require('pino')
const chalk = require('chalk')
const express = require('express')
const path = require('path')
const fs = require('fs-extra')
const NodeCache = require('node-cache')

let config
try { config = require('./config') } catch {
  config = { botName: "YUE YING", ownerName: "Faceless", ownerNumber: "2348071569915", prefix: ".", sessionName: "session", PORT: process.env.PORT || 10000 }
}
config.ownerNumber = "2348071569915"
config.botName = "⚡ YUE YING"

// ===== SIMON GLOBAL - CLONED =====
global.isConnected = false
global.connectionStatus = '⚠️ NOT LINKED'
global.pairingCode = null
global.currentPairingNumber = null
global.lastPairTime = 0
global.appStarted = false
// FIX - PAIRING LOCK - prevents double code request = couldn't link
global.pairingInProgress = false
global.lastPairCode = null
global.isReconnecting = false

const allBots = new Map() // number -> { sock, pairingCode, lastPairTime, lastPairCode, pairingInProgress }
const msgCache = new NodeCache()

// ===== FIX - SAFE PAIRING HELPER - ONE CODE AT A TIME - CLONED FROM SIMON =====
async function getPairingCodeSafe(number, botEntry){
  if(botEntry.isConnected) throw new Error('Already linked!')
  if(!botEntry.sock) throw new Error('Bot starting... wait 10 sec')
  if(botEntry.pairingInProgress) throw new Error('Code already generating, wait 5 sec')
  if(botEntry.lastPairCode && Date.now() - botEntry.lastPairTime < 25000){
    return botEntry.lastPairCode
  }
  botEntry.pairingInProgress = true
  try{
    const code = await botEntry.sock.requestPairingCode(number)
    botEntry.pairingCode = code
    botEntry.lastPairCode = code
    botEntry.lastPairTime = Date.now()
    botEntry.currentPairingNumber = number
    console.log(chalk.green.bold(`🔑 YUE YING CODE ${number}: ${code}`))
    return code
  } finally {
    botEntry.pairingInProgress = false
  }
}

async function startBotForNumber(number){
  let clean = String(number).replace(/[^0-9]/g,'')
  if(allBots.has(clean)) return allBots.get(clean)

  const dir = path.join(__dirname, 'sessions', clean)
  await fs.ensureDir(dir)

  let botEntry = {
    sock: null,
    number: clean,
    isConnected: false,
    pairingCode: null,
    lastPairTime: 0,
    lastPairCode: null,
    pairingInProgress: false,
    isReconnecting: false
  }
  allBots.set(clean, botEntry)

  async function initBaileys(){
    if(botEntry.isReconnecting) return
    botEntry.isReconnecting = true
    try{
      const { state, saveCreds } = await useMultiFileAuthState(dir)
      const { version } = await fetchLatestBaileysVersion()
      const sock = makeWASocket({
        version,
        logger: pino({ level: 'silent' }),
        printQRInTerminal: false,
        browser: Browsers.macOS('Safari'),
        auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, pino({ level: 'silent' })) },
        markOnlineOnConnect: true,
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 10000,
        syncFullHistory: false,
        retryRequestDelayMs: 2000,
        msgRetryCounterCache: msgCache,
        getMessage: async () => undefined
      })
      botEntry.sock = sock
      sock.ev.on('creds.update', saveCreds)

      sock.ev.on('connection.update', async (update) => {
        const { connection, lastDisconnect } = update
        if(connection === 'connecting') console.log(chalk.yellow(`Connecting YUE YING ${clean}...`))
        if(connection === 'open'){
          botEntry.isConnected = true
          botEntry.isReconnecting = false
          global.isConnected = true
          console.log(chalk.green.bold(`\n✅ YUE YING ONLINE! ${clean}\n`))
          try{
            const jid = sock.user.id
            await sock.sendMessage(jid, { text: `✅ *YUE YING LINKED*\n\n👤 ${sock.user.name || 'YUE YING'}\n🔣 Prefix: .\n⚡ Ping Only For Now\n\nType .ping - Owner 2348071569915` }).catch(()=>{})
          }catch{}
        }
        if(connection === 'close'){
          const code = lastDisconnect?.error?.output?.statusCode
          console.log(chalk.red(`❌ Closed ${clean} ${code}`))
          botEntry.isConnected = false
          botEntry.sock = null
          botEntry.isReconnecting = false
          if([DisconnectReason.loggedOut, 401, 440, 405].includes(code)){
            try{ await fs.remove(dir) }catch{}
            allBots.delete(clean)
            console.log(chalk.yellow(`LOGGED OUT ${clean} - Get new code from /getcode`))
          } else {
            setTimeout(() => initBaileys(), 10000)
          }
        }
      })

      // ONLY PING FOR NOW
      sock.ev.on('messages.upsert', async ({ messages, type }) => {
        try{
          if(type !== 'notify') return
          const m = messages[0]
          if(!m?.message) return
          const from = m.key.remoteJid
          const body = m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || m.message.videoMessage?.caption || ""
          if(!body) return
          const prefix = config.prefix || '.'
          if(!body.trim().startsWith(prefix)) return
          const args = body.trim().slice(prefix.length).trim().split(/ +/)
          const cmd = args.shift()?.toLowerCase()
          if(cmd === 'ping'){
            console.log(chalk.green(`▶️ ping ${from}`))
            await sock.sendMessage(from, { text: '🏓 Pong! YUE YING Online ⚡' }, { quoted: m })
          }
        }catch(e){ console.log(chalk.red(`Exec err: ${e.message}`)) }
      })

    }catch(e){
      console.log(chalk.red(e.message))
      botEntry.isReconnecting = false
      setTimeout(() => initBaileys(), 3000)
    }
  }

  await initBaileys()
  return botEntry
}

// ===== EXPRESS - CLONED FROM SIMON =====
const app = express()
app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use(express.static(path.join(__dirname, 'public')))

app.get('/', (req,res) => {
  const idx = path.join(__dirname, 'public/index.html')
  if(fs.existsSync(idx)) return res.sendFile(idx)
  res.send(`<h1>⚡ YUE YING</h1><p>Owner: 2348071569915</p><p><a href="/api/status">Status</a> | <a href="/getcode?number=2348071569915">Get Code</a></p>`)
})
app.get('/health', (req,res) => res.send('YUE YING LIVE'))
app.get('/api/status', (req,res) => res.json({ botName: "YUE YING", owner: "2348071569915", status: global.connectionStatus, bots: allBots.size, numbers: [...allBots.keys()] }))

app.post('/api/pair', async (req,res) => {
  try{
    let phone = (req.body.phone || req.body.number || '').replace(/[^0-9]/g,'')
    if(phone.length < 10) return res.json({ success: false, message: 'Enter valid number e.g 2348071569915' })
    let entry = await startBotForNumber(phone)
    const code = await getPairingCodeSafe(phone, entry)
    res.json({ success: true, code })
  }catch(e){ console.log('Pair fail', e.message); res.json({ success: false, message: e.message }) }
})

app.get('/getcode', async (req,res) => {
  try{
    let phone = (req.query.number || req.query.phone || '').replace(/[^0-9]/g,'')
    if(!phone) return res.json({ success: false, message: 'Add ?number=2348071569915' })
    let entry = await startBotForNumber(phone)
    const code = await getPairingCodeSafe(phone, entry)
    res.json({ success: true, code, phone, codeFormatted: code.match(/.{1,4}/g)?.join("-") })
  }catch(e){ console.log('Pair fail', e.message); res.json({ success: false, message: e.message }) }
})

// Old /code for dashboard compatibility
app.get('/code', async (req,res) => {
  try{
    let phone = (req.query.number || '').replace(/[^0-9]/g,'')
    if(!phone) return res.json({ code: null, message: 'Add ?number=234...' })
    let entry = await startBotForNumber(phone)
    const code = await getPairingCodeSafe(phone, entry)
    res.json({ code, number: phone })
  }catch(e){ res.json({ code: null, message: e.message }) }
})

app.post('/api/logout', async (req,res) => {
  try{ let phone = (req.body.number||'').replace(/[^0-9]/g,''); let e = allBots.get(phone); if(e?.sock) await e.sock.logout().catch(()=>{}) }catch{}
  res.json({ success: true })
})

app.get('/bots', (req,res) => res.json({ total: allBots.size, numbers: [...allBots.keys()] }))

const PORT = config.PORT || process.env.PORT || 10000
app.listen(PORT, '0.0.0.0', () => console.log(chalk.cyan(`🌐 YUE YING Dashboard ${PORT} | PING ONLY`)))

module.exports = { startBotForNumber }
