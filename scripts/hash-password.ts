/**
 * パスワードのハッシュを作る（自分専用ログイン用）。
 *
 *   npm run hash-password
 *
 * パスワードは対話入力（画面に表示されない）で受け取り、シェルの履歴に残さない。
 * 出力された `APP_PASSWORD_HASH=...` を、.env.local と、デプロイ先（Vercel など）の環境変数に設定する。
 * bcrypt のハッシュは base64 に包んであるので、`$` のエスケープは不要でそのまま貼り付けられる。
 */
import { encodeHashForEnv, hashPassword } from "../src/lib/auth/password";
import { passwordSchema } from "../src/lib/auth/schemas";

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stdout.write(prompt);

    // 端末でない（パイプなど）場合は、1 行読むだけ
    if (!stdin.isTTY) {
      let buf = "";
      stdin.setEncoding("utf8");
      stdin.on("data", (d) => (buf += d));
      stdin.on("end", () => resolve(buf.split(/\r?\n/)[0] ?? ""));
      stdin.on("error", reject);
      return;
    }

    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (c === "\u0003") {
          // Ctrl+C
          stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (c === "\u007f" || c === "\b") value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const password = await readHidden("パスワード（10文字以上）: ");
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) {
    for (const i of parsed.error.issues) console.error(`- ${i.message}`);
    process.exit(1);
  }
  if (process.stdin.isTTY) {
    const again = await readHidden("もう一度入力: ");
    if (again !== password) {
      console.error("- 入力が一致しません");
      process.exit(1);
    }
  }

  const hash = await hashPassword(parsed.data);
  console.log("\n次の行を .env.local とデプロイ先の環境変数に設定してください：\n");
  console.log(`APP_PASSWORD_HASH=${encodeHashForEnv(hash)}\n`);
  console.log("あわせて APP_USERNAME（ユーザー名）も設定します。パスワードを変えたときは SESSION_SECRET も変えると、古いログインが無効になります。");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
