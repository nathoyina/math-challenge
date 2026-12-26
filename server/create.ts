import { createServer, type Server as HttpServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import { Server } from 'socket.io'
import { DictationRoomManager } from './dictationRooms.ts'
import { RoomManager } from './rooms.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export function createGameServer(options?: { serveClient?: boolean; socketPath?: string }): HttpServer {
  const isProd = process.env.NODE_ENV === 'production'
  const app = express()
  const httpServer = createServer(app)
  const io = new Server(httpServer, {
    path: options?.socketPath ?? '/socket.io',
    cors: {
      origin: isProd ? true : ['http://localhost:5173'],
    },
  })

  const rooms = new RoomManager(io)
  const dictationRooms = new DictationRoomManager(io)
  io.on('connection', (socket) => {
    rooms.attach(socket)
    dictationRooms.attach(socket)
  })

  app.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  if (options?.serveClient) {
    const dist = path.resolve(__dirname, '../dist')
    app.use(express.static(dist))
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(dist, 'index.html'))
    })
  }

  return httpServer
}
