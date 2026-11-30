import makeWASocket, { useMultiFileAuthState } from '../lib/index.js'

const { state, saveCreds } = await useMultiFileAuthState('./auth_info')
const sock = makeWASocket({ auth: state, printQRInTerminal: true })
sock.ev.on('creds.update', saveCreds)

await new Promise((resolve, reject) => {
  const onUpdate = ({ connection, lastDisconnect }) => {
    if (connection === 'open') {
      sock.ev.off('connection.update', onUpdate)
      resolve()
    } else if (connection === 'close') {
      sock.ev.off('connection.update', onUpdate)
      reject(lastDisconnect?.error || new Error('WhatsApp connection closed'))
    }
  }
  sock.ev.on('connection.update', onUpdate)
})

// Ganti JID dan path dengan tujuan serta file media milik Anda.
const jid = '6281234567890@s.whatsapp.net'
await sock.sendMessage(jid, {
  sticker: { url: './media/sticker.webp' },
  audio: { url: './media/sticker-sound.ogg' },
  emojis: '🎵', // metadata emoji opsional
})

console.log('Sound Sticker terkirim')
await sock.end(undefined)
