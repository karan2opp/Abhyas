import http from "http";
import app from "./app.js";
import { env } from "./env.js";
import { applyNewMigrations } from "./common/db/migrate.js";
import { startWorkers } from "./common/queue/workers.js";


const start = async () => {
    // On the live server the database is brought up to date before any request is accepted. While developing it's done by hand
    // with `npm run db:migrate`.
    if (process.env.NODE_ENV === "production") await applyNewMigrations();

    const Server = http.createServer(app)
    const PORT: number = env.PORT;
    Server.listen(PORT, () => {
        console.log(`Server started on port ${PORT}`);
    });
    startWorkers();
}

start().catch((err) => {
    // The host then keeps the previous version running instead of this one.
    console.error("The server could not start:", err);
    process.exit(1);
});
