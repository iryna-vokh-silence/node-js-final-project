import 'dotenv/config'
import Database from 'better-sqlite3'

const dbPath = (process.env.DATABASE_URL || 'file:./dev.db').replace('file:', '')

const db = new Database(dbPath)

// SQLite's LOWER() не підтримує Кирилицю — реєструємо JS-функцію
db.function('LOWER_U', (s) => (s ? s.toLowerCase() : s))

const stmtCount = db.prepare(
  `SELECT COUNT(*) AS count FROM "Announcement" WHERE LOWER_U(title) LIKE ? ESCAPE '\\'`
)

export function searchAnnouncements(search, orderDir, perPage, offset) {
  const escaped = search.toLowerCase().replace(/[%_\\]/g, '\\$&')
  const pattern = `%${escaped}%`

  const countRow = stmtCount.get(pattern)
  const total = Number(countRow.count)

  const stmt = db.prepare(
    `SELECT * FROM "Announcement" WHERE LOWER_U(title) LIKE ? ESCAPE '\\' ORDER BY createdAt ${orderDir} LIMIT ? OFFSET ?`
  )
  const rows = stmt.all(pattern, perPage, offset)

  return { total, rows }
}
