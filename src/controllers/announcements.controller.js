import { unlink } from 'fs/promises'
import { v2 as cloudinary } from 'cloudinary'
import createHttpError from 'http-errors'
import prisma from '../../prisma/client.js'
import { searchAnnouncements } from '../db/search.js'
import logger from '../logger.js'

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
})

async function uploadToCloudinary(filePath) {
  try {
    const result = await cloudinary.uploader.upload(filePath, { folder: 'announcements' })
    return result.secure_url
  } finally {
    await unlink(filePath).catch(() => {})
  }
}

const PER_PAGE = 10

export async function getAnnouncements(req, res) {
  const { search, sort, page } = req.query
  const currentPage = Number(page) || 1
  const offset = (currentPage - 1) * PER_PAGE
  const orderDir = sort === 'oldest' ? 'ASC' : 'DESC'

  let total, data

  if (search) {
    const result = searchAnnouncements(search, orderDir, PER_PAGE, offset)
    total = result.total
    data = result.rows
  } else {
    const orderBy = { createdAt: sort === 'oldest' ? 'asc' : 'desc' }
    ;[total, data] = await Promise.all([
      prisma.announcement.count(),
      prisma.announcement.findMany({ orderBy, skip: offset, take: PER_PAGE }),
    ])
  }

  res.json({
    data,
    pagination: {
      total,
      page: currentPage,
      totalPages: Math.ceil(total / PER_PAGE),
      perPage: PER_PAGE,
    },
  })
}

export async function getAnnouncementById(req, res) {
  const announcement = await prisma.announcement.findUniqueOrThrow({
    where: { id: Number(req.params.id) },
  })
  res.json(announcement)
}

export async function createAnnouncement(req, res) {
  let imageUrl = null

  if (req.file) {
    imageUrl = await uploadToCloudinary(req.file.path)
    logger.info({ imageUrl }, 'Photo uploaded to Cloudinary')
  }

  const announcement = await prisma.announcement.create({
    data: { ...req.body, price: Number(req.body.price), userId: req.user.id, imageUrl },
  })

  logger.info({ announcementId: announcement.id, userId: req.user.id }, 'Announcement created')

  res.status(201).json(announcement)
}

export async function updateAnnouncement(req, res) {
  const announcement = await prisma.announcement.findUniqueOrThrow({
    where: { id: Number(req.params.id) },
  })

  if (announcement.userId !== req.user.id) {
    if (req.file) await unlink(req.file.path).catch(() => {})
    throw createHttpError(403, 'Access denied')
  }

  const data = { ...req.body }
  if (data.price !== undefined) data.price = Number(data.price)

  if (req.file) {
    data.imageUrl = await uploadToCloudinary(req.file.path)
    logger.info({ imageUrl: data.imageUrl }, 'Photo uploaded to Cloudinary')
  }

  const updated = await prisma.announcement.update({
    where: { id: announcement.id },
    data,
  })
  res.json(updated)
}

export async function deleteAnnouncement(req, res) {
  const announcement = await prisma.announcement.findUniqueOrThrow({
    where: { id: Number(req.params.id) },
  })

  if (announcement.userId !== req.user.id) {
    throw createHttpError(403, 'Access denied')
  }

  await prisma.announcement.delete({ where: { id: announcement.id } })
  res.status(204).end()
}
