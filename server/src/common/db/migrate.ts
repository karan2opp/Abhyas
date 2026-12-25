import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import db from "./index.js";

/**
 * Applies the migrations in drizzle/ that this database doesn't have yet, usually none. The same files and the same record
 * of what has run as `npm run db:migrate`, without starting that whole tool, which took most of the start-up time on the
 * live server.
 */
export const applyNewMigrations = async () => {
    const started = Date.now();
    await migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    console.log(`Database is up to date (${Date.now() - started}ms).`);
};
