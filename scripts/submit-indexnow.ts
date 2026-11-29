import {
  INDEXNOW_HOST,
  INDEXNOW_KEY,
  INDEXNOW_KEY_LOCATION,
  collectCoreAndRecentIndexNowUrls,
  submitUrlsToIndexNow,
} from "../src/lib/indexNow";
import { pool } from "../src/lib/db";

async function main() {
  const limitArg = process.argv.find((a) => a.startsWith("--recent="));
  const recentLimit = limitArg ? Number(limitArg.split("=")[1]) : 50;

  // 1. 실서버 키 파일 접근 검증
  console.log(`🔑 Checking IndexNow key file: ${INDEXNOW_KEY_LOCATION}`);
  const keyRes = await fetch(INDEXNOW_KEY_LOCATION, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
    cache: "no-store",
  });
  const keyBody = (await keyRes.text()).trim();
  if (keyRes.status !== 200 || keyBody !== INDEXNOW_KEY) {
    console.error(
      `❌ Key file verification failed! status=${keyRes.status}, bodyPreview=${keyBody.slice(0, 60)}`
    );
    await pool.end();
    process.exit(1);
  }
  console.log("✅ Key file verified on live host:", INDEXNOW_HOST);

  // 2. 핵심 페이지 + 최근 동기화 기업 제출
  const urls = await collectCoreAndRecentIndexNowUrls(
    Number.isFinite(recentLimit) ? recentLimit : 50
  );
  console.log(`🚀 Submitting ${urls.length} URLs to IndexNow...`);

  const result = await submitUrlsToIndexNow(urls, {
    source: "cli_initial_push",
    force: true,
    timeoutMs: 8000,
  });

  console.log("\n=== INDEXNOW SUBMIT RESULT ===");
  console.log(result);
  console.log("Sample URLs:", urls.slice(0, 6));

  await pool.end();
  if (!result.ok) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
