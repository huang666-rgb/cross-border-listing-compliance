import { createPool } from 'mysql2/promise'

try {
  process.loadEnvFile()
} catch {}

const pool = createPool({
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 3306),
  user: process.env.DB_USER ?? 'root',
  password: process.env.DB_PASSWORD ?? '',
  database: process.env.DB_NAME ?? 'cross_copy',
  charset: 'utf8mb4',
  flags: ['FOUND_ROWS'],
})

const targets = ['copies', 'product', 'products']
const allTables = [...targets, 'users']

async function count(table) {
  const [rows] = await pool.query(`SELECT COUNT(*) AS n FROM \`${table}\``)
  return Number(rows[0].n)
}

const before = {}
for (const t of allTables) before[t] = await count(t)

for (const t of targets) {
  try {
    const [result] = await pool.query(`DELETE FROM \`${t}\``)
    await pool.query(`ALTER TABLE \`${t}\` AUTO_INCREMENT = 1`)
    console.log(`${t}: 已清空（删除 ${result.affectedRows} 行，自增已重置）`)
  } catch (err) {
    console.log(`${t}: 跳过（${err.code ?? err.message}）`)
  }
}

const after = {}
for (const t of allTables) after[t] = await count(t)

console.log('\n清理结果（清理前 -> 清理后）：')
for (const t of allTables) {
  console.log(`  ${t}: ${before[t]} -> ${after[t]}`)
}

await pool.end()