// Usage: node make-admin.mjs you@example.com   (sign up on the site first)
import { pool, query } from "../lib/db.ts";

const email = (process.argv[2] ?? "").trim().toLowerCase();
const { rowCount } = await query("update users set is_admin = true where email = $1", [email]);
console.log(rowCount ? `${email} is now an admin.` : `No account found for "${email}". Sign up on the site first, then run this again.`);
await pool.end();
process.exitCode = rowCount ? 0 : 1;
