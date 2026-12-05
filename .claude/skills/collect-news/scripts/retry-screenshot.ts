/**
 * Retry screenshot for an existing news record and update it in place.
 *
 * Usage:
 *   deno run -A retry-screenshot.ts <id> <url>
 */
import "jsr:@std/dotenv@0.225.3/load";
import { S3Client, PutObjectCommand } from "npm:@aws-sdk/client-s3@3.787.0";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const S3_ACCOUNT_ID = Deno.env.get("S3_ACCOUNT_ID")!;
const S3_ACCESS_KEY_ID = Deno.env.get("S3_ACCESS_KEY_ID")!;
const S3_SECRET_ACCESS_KEY = Deno.env.get("S3_SECRET_ACCESS_KEY")!;
const CF_API_TOKEN = Deno.env.get("CF_API_TOKEN")!;
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_KEY")!;

const S3 = new S3Client({
  region: "auto",
  endpoint: `https://${S3_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: S3_ACCESS_KEY_ID, secretAccessKey: S3_SECRET_ACCESS_KEY },
});

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

function urlToImageName(url: string): string {
  const urlObj = new URL(url);
  let name = urlObj.hostname.replace(/^www\./, "");
  if (urlObj.pathname && urlObj.pathname !== "/") {
    const pathPart = urlObj.pathname.replace(/^\//, "").replace(/\//g, "-");
    name += "-" + pathPart;
  }
  return name
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") + ".png";
}

async function captureAndUploadScreenshot(url: string): Promise<string | null> {
  const imageName = urlToImageName(url);
  const addStyleTag = url.startsWith("https://github.com")
    ? [{
        content: `.header-wrapper,
          #repository-container-header,
          react-partial[partial-name="repos-overview"] div[data-target="react-partial.reactRoot"] div.Box-sc-g0xbh4-0.iNSVHo,
          table[aria-labelledby="folders-and-files"] { display: none; }
          .repository-content .container-xl { padding-left: 0 !important; padding-right: 0 !important; }
          .Box-sc-g0xbh4-0.iVEunk { margin-top: 0; }
          .vIPPs { gap: 0; }`,
      }]
    : [];

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${S3_ACCOUNT_ID}/browser-rendering/snapshot`,
    {
      method: "post",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${CF_API_TOKEN}`,
      },
      body: JSON.stringify({
        url,
        screenshotOptions: { fullPage: false },
        viewport: { width: 600, height: 600, deviceScaleFactor: 2, isMobile: true },
        addStyleTag,
        gotoOptions: { waitUntil: "networkidle0", timeout: 20_000 },
      }),
    }
  );

  const body = await res.json();
  if (!body.success) {
    console.error(`Screenshot failed: ${JSON.stringify(body)}`);
    return null;
  }

  const binary = atob(body.result.screenshot);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  await S3.send(
    new PutObjectCommand({
      Bucket: "koala-oss-app",
      Key: imageName,
      Body: bytes,
      ContentType: "image/png",
    })
  );

  return imageName;
}

const id = Deno.args[0];
const url = Deno.args[1];
if (!id || !url) {
  console.error("Usage: retry-screenshot.ts <id> <url>");
  Deno.exit(1);
}

const imageName = await captureAndUploadScreenshot(url);
if (!imageName) {
  console.error(`Screenshot still failed for id=${id}`);
  Deno.exit(1);
}

const { data, error } = await supabase
  .from("news")
  .update({ image: imageName })
  .eq("id", Number(id))
  .select()
  .single();

if (error) {
  console.error("Supabase error:", JSON.stringify(error));
  Deno.exit(1);
}

console.log(JSON.stringify({ id: data.id, image: data.image }));
