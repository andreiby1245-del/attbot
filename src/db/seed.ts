import "dotenv/config";
import { runSeed } from "./seed-data";
import { pool } from "./index";

async function main() {
  await runSeed();
  console.log("Seed concluído com sucesso (Bmax 2.0 · attbot v3.0.0).");
  await pool.end();
}

main().catch((err) => {
  console.error("Erro ao executar seed:", err);
  process.exit(1);
});
