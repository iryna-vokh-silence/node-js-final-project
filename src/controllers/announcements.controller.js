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
    // Кастомний пошук через better-sqlite3 для Unicode case-insensitive LIKE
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
  const announcement = await prisma.announcement.create({ data: req.body })
  res.status(201).json(announcement)
}

export async function updateAnnouncement(req, res) {
  const announcement = await prisma.announcement.update({
    where: { id: Number(req.params.id) },
    data: req.body,
  })
  res.json(announcement)
}

export async function deleteAnnouncement(req, res) {
  await prisma.announcement.delete({
    where: { id: Number(req.params.id) },
  })
  res.status(204).end()
}
