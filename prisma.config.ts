// Configuration du CLI Prisma (generate, migrate). L'adresse de la base est
// DATABASE_URL si elle est fournie, sinon le fichier DATA_DIR/app.db
// (DATA_DIR : ./data par défaut). Le serveur la passe explicitement quand il
// applique les migrations au démarrage (server/migrate.ts).
import path from 'node:path'
import { defineConfig } from 'prisma/config'

const dataDir = path.resolve(process.env.DATA_DIR || 'data')

export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: { path: path.join('prisma', 'migrations') },
  datasource: {
    url: process.env.DATABASE_URL || `file:${path.join(dataDir, 'app.db')}`,
  },
})
