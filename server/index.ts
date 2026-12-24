import { createServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { Server } from 'socket.io'
import { RoomManager } from './rooms.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT ?? 3001)
const isProd = process.env.NODE_ENV === 'production'

const app = express()
const httpServer = createServer(app)
const io = new Server(httpServer, {
  cors: {
    origin: isProd ? false : ['http://localhost:5173'],
  },
})

const rooms = new RoomManager(io)
io.on('connection', (socket) => {
  rooms.attach(socket)
})

if (isProd) {
  const dist = path.resolve(__dirname, '../dist')
  app.use(express.static(dist))
  app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(dist, 'index.html'))
  })
} else {
  app.get('/health', (_req, res) => {
    res.json({ ok: true })
  })
}

httpServer.listen(PORT, () => {
  console.log(`MathRush server listening on http://localhost:${PORT}`)
})
