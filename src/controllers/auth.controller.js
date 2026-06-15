import { randomUUID } from 'crypto'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import createHttpError from 'http-errors'
import prisma from '../../prisma/client.js'
import logger from '../logger.js'

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 7 * 24 * 60 * 60 * 1000,
}

function generateTokens(userId) {
  const accessToken = jwt.sign({ id: userId, jti: randomUUID() }, process.env.JWT_SECRET, {
    expiresIn: '15m',
  })
  const refreshToken = jwt.sign({ id: userId, jti: randomUUID() }, process.env.JWT_REFRESH_SECRET, {
    expiresIn: '7d',
  })
  return { accessToken, refreshToken }
}

function safeUser(user) {
  return { id: user.id, username: user.username, name: user.name }
}

export async function register(req, res) {
  const { username, password, name } = req.body

  const existing = await prisma.user.findUnique({ where: { username } })
  if (existing) {
    throw createHttpError(409, 'User with this username already exists')
  }

  const hashedPassword = await bcrypt.hash(password, 10)
  const user = await prisma.user.create({
    data: { username, password: hashedPassword, name },
  })

  const { accessToken, refreshToken } = generateTokens(user.id)

  await prisma.refreshToken.create({ data: { token: refreshToken, userId: user.id } })

  res.cookie('refreshToken', refreshToken, COOKIE_OPTIONS)
  logger.info({ userId: user.id, username: user.username }, 'User registered')
  res.status(201).json({ user: safeUser(user), accessToken, refreshToken })
}

export async function login(req, res) {
  const { username, password } = req.body

  const user = await prisma.user.findUnique({ where: { username } })
  if (!user) throw createHttpError(401, 'Invalid credentials')

  const valid = await bcrypt.compare(password, user.password)
  if (!valid) throw createHttpError(401, 'Invalid credentials')

  const { accessToken, refreshToken } = generateTokens(user.id)

  await prisma.refreshToken.deleteMany({ where: { userId: user.id } })
  await prisma.refreshToken.create({ data: { token: refreshToken, userId: user.id } })

  logger.info({ userId: user.id, username: user.username }, 'User logged in')
  res.cookie('refreshToken', refreshToken, COOKIE_OPTIONS)
  res.json({ user: safeUser(user), accessToken, refreshToken })
}

export async function refresh(req, res) {
  const token = req.cookies?.refreshToken || req.body?.refreshToken

  if (!token) throw createHttpError(401, 'Refresh token required')

  let payload
  try {
    payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET)
  } catch {
    throw createHttpError(401, 'Invalid or expired token')
  }

  const stored = await prisma.refreshToken.findUnique({ where: { token } })
  if (!stored) throw createHttpError(401, 'Invalid or expired token')

  const { accessToken, refreshToken: newRefreshToken } = generateTokens(payload.id)

  await prisma.refreshToken.update({
    where: { token },
    data: { token: newRefreshToken },
  })

  res.cookie('refreshToken', newRefreshToken, COOKIE_OPTIONS)
  res.json({ accessToken, refreshToken: newRefreshToken })
}

export async function logout(req, res) {
  await prisma.refreshToken.deleteMany({ where: { userId: req.user.id } })
  res.clearCookie('refreshToken')
  res.json({ message: 'Logged out successfully' })
}

export async function getMe(req, res) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user.id } })
  res.json({ id: user.id, username: user.username, name: user.name, createdAt: user.createdAt })
}
