import createHttpError from 'http-errors'
import prisma from '../../prisma/client.js'
import { searchAnnouncements } from '../db/search.js'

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
  const announcement = await prisma.announcement.create({
    data: { ...req.body, userId: req.user.id },
  })
  res.status(201).json(announcement)
}

export async function updateAnnouncement(req, res) {
  const announcement = await prisma.announcement.findUniqueOrThrow({
    where: { id: Number(req.params.id) },
  })

  if (announcement.userId !== req.user.id) {
    throw createHttpError(403, 'Access denied')
  }

  const updated = await prisma.announcement.update({
    where: { id: announcement.id },
    data: req.body,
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
